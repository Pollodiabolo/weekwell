import { Component, computed, DestroyRef, HostListener, inject, OnInit, signal, viewChildren } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { DateTime } from 'luxon';
import { openDatePicker } from './date-picker';
import { EntryRow } from './entry-row';
import { Entry, EntryDraft, entryIssueKind, formatHours, loadTimetable, newEntryId, PROJECTS, SavedDraft, STORAGE_KEY, timeEntryAllowances, TimetableLocks, validateEntry } from './timetable';

@Component({
  selector: 'app-timetable',
  imports: [EntryRow, ReactiveFormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  protected readonly formatHours = formatHours;
  protected readonly today = DateTime.local().toISODate()!;
  protected readonly weekStart = signal<DateTime>(DateTime.local().startOf('week'));
  protected readonly entries = signal<Entry[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly notice = signal('');
  protected readonly rowDrafts = signal(new Map<string, SavedDraft>());
  protected readonly locks = signal<TimetableLocks>({ rows: [], days: [], weeks: [] });
  protected readonly dayCopySource = signal<string | null>(null);
  protected readonly dayCopyDate = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly dayCopyError = signal('');
  protected readonly dateJumpOpen = signal(false);
  protected readonly jumpDate = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly dateJumpError = signal('');
  protected readonly selectedDate = signal<string | null>(null);
  private readonly unsavedRows = signal(new Set<string>());
  private readonly entryIssues = computed(() => {
    const entries = this.entries();
    const drafts = this.rowDrafts();
    const rows = new Map<string, EntryDraft>(entries.map((entry) => [entry.id, entry]));
    drafts.forEach((draft, id) => rows.set(id, draft.values));
    return [...rows].flatMap(([id, values]) => {
      const validation = validateEntry({ ...values, id, hours: Number(values.hours) }, entries);
      const unsaved = this.unsavedRows().has(id);
      const kind = unsaved ? 'error' : entryIssueKind(values, validation) ?? (drafts.has(id) ? 'warning' : null);
      if (!kind) {
        return [];
      }
      const message = unsaved ? this.storageError
        : validation || (PROJECTS.some((project) => project.id === values.projectId && !project.active)
          ? 'Inactive project. Choose an active project.' : 'Unfinished entry.');
      return [{ date: values.date, kind, message: `${DateTime.fromISO(values.date).toFormat('cccc')}: ${message}` }];
    });
  });
  protected readonly weekLocked = computed(() => this.locks().weeks.includes(this.weekStart().toISODate()!));
  protected readonly weekDays = computed(() => {
    const start = this.weekStart();
    const entries = this.entries();
    const allowances = timeEntryAllowances(entries);
    return Array.from({ length: 7 }, (_, index) => {
      const date = start.plus({ days: index });
      const iso = date.toISODate()!;
      const dayEntries = entries.filter((entry) => entry.date === iso);
      const allowance = allowances.find((entry) => entry.date === iso);
      return {
        date, iso, entries: dayEntries, allowance,
        hours: dayEntries.reduce((sum, entry) => sum + entry.hours, 0) + (allowance?.hours ?? 0),
        weekend: index > 4,
      };
    }).filter((day) => !day.weekend || day.iso === this.today || day.iso === this.selectedDate() || day.entries.length > 0
      || [...this.rowDrafts().values()].some((draft) => draft.entry.date === day.iso));
  });
  protected readonly weekTotal = computed(() => this.weekDays().reduce((sum, day) => sum + day.hours, 0));
  protected readonly weekDifference = computed(() => this.weekTotal() - 42);
  protected readonly isCurrentWeek = computed(() => this.weekStart().hasSame(DateTime.local(), 'week'));
  protected readonly weekLabel = computed(() => {
    const start = this.weekStart();
    return `${start.toFormat('d LLL')} – ${start.plus({ days: 6 }).toFormat('d LLL yyyy')}`;
  });

  protected readonly checkEntry = (entry: Entry): string | null => validateEntry(entry, this.entries());
  protected readonly saveEntry = (entry: Entry): string | null => {
    if (this.rowLocked(entry) || this.dateLockReason(entry.date)) {
      return 'This row or its destination is locked. Unlock it before editing.';
    }
    const validationError = this.checkEntry(entry);
    if (validationError) {
      return validationError;
    }
    const previous = this.entries().find((item) => item.id === entry.id);
    const updated = previous
      ? this.entries().map((item) => item.id === entry.id ? entry : item)
      : [...this.entries(), entry];
    const drafts = new Map(this.rowDrafts());
    drafts.delete(entry.id);
    if (!this.persist(updated, drafts)) {
      this.unsavedRows.update((rows) => new Set([...rows, entry.id]));
      return this.storageError;
    }
    if (this.drafts.get(entry.date)?.id === entry.id) {
      this.drafts.delete(entry.date);
    }
    if (previous && previous.date !== entry.date) {
      this.notice.set(`Entry moved to ${DateTime.fromISO(entry.date).toFormat('cccc, d LLLL')}.`);
    }
    return null;
  };
  protected readonly saveDraft = (entry: Entry, values: EntryDraft): string | null => {
    if (!this.entries().some((item) => item.id === entry.id)
      && !this.rowDrafts().has(entry.id) && this.drafts.get(entry.date)?.id !== entry.id) {
      return 'This row no longer exists. Use the current entry row instead.';
    }
    if (this.rowLocked(entry)) {
      return 'This row is locked. Unlock it before editing.';
    }
    const drafts = new Map(this.rowDrafts());
    drafts.set(entry.id, { entry, values });
    const stored = this.persist(this.entries(), drafts);
    if (!stored) {
      this.rowDrafts.set(drafts);
      this.unsavedRows.update((rows) => new Set([...rows, entry.id]));
    }
    if (this.drafts.get(entry.date)?.id === entry.id) {
      this.drafts.delete(entry.date);
    }
    return stored ? null : this.storageError;
  };
  protected readonly transferEntry = (entry: Entry, values: EntryDraft, date: string, copy: boolean): string | null => {
    if (!copy && this.rowLocked(entry)) {
      return 'The source is locked. Unlock it before moving.';
    }
    const destinationError = this.destinationError(date);
    if (destinationError) {
      return destinationError;
    }
    const candidate: Entry = { ...values, id: copy ? newEntryId() : entry.id, date, hours: Number(values.hours) };
    const entries = copy ? [...this.entries()] : this.entries().filter((item) => item.id !== entry.id);
    const drafts = new Map(this.rowDrafts());
    if (!copy) {
      drafts.delete(entry.id);
    }
    const problem = this.appendTransferredEntry(candidate, values, entries, drafts);
    if (!this.persist(entries, drafts)) {
      return this.storageError;
    }
    this.showWeek(DateTime.fromISO(date));
    this.notice.set(`Row ${copy ? 'copied' : 'moved'} to ${DateTime.fromISO(date).toFormat('cccc, d LLLL')}${problem ? ' as a draft. It needs attention before counting towards totals.' : '.'}`);
    this.focusRow(candidate.id);
    return null;
  };
  private readonly drafts = new Map<string, Entry>();
  private readonly entryRows = viewChildren(EntryRow);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly storageError = 'Could not save your changes in this browser. Check your storage settings and try again.';

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const requested = params.get('week');
      const date = requested ? DateTime.fromISO(requested) : DateTime.local();
      if (!date.isValid || requested && date.toISODate() !== requested) {
        this.notice.set('Invalid week in the URL. Showing the current week.');
        this.weekStart.set(DateTime.local().startOf('week'));
      } else if (date.startOf('week').toISODate() !== this.weekStart().toISODate()) {
        this.cancelDayCopy(false);
        this.cancelDateJump(false);
        this.selectedDate.set(null);
        this.weekStart.set(date.startOf('week'));
      }
    });
    this.load();
  }

  protected reviewWeek(): void {
    if (this.unsavedRows().size) {
      this.notice.set(`${this.storageError} Save your edits before opening the review.`);
      return;
    }
    void this.router.navigate(['/review', this.weekStart().toISODate()!]);
  }

  private showWeek(date: DateTime): void {
    const start = date.startOf('week');
    this.weekStart.set(start);
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { week: start.toISODate() }, queryParamsHandling: 'merge', replaceUrl: true,
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const state = loadTimetable(localStorage);
      this.entries.set(state.entries);
      this.rowDrafts.set(new Map(state.drafts.map((draft) => [draft.entry.id, draft])));
      this.locks.set(state.locks);
      this.focusOnLoad();
    } catch (error) {
      console.error('Could not load time entries', error);
      this.loadError.set('Your entries could not be loaded from this browser. Check your storage settings and try again.');
    } finally {
      this.loading.set(false);
    }
  }

  protected moveWeek(weeks: number): void {
    this.cancelDayCopy(false);
    this.cancelDateJump(false);
    this.selectedDate.set(null);
    this.showWeek(this.weekStart().plus({ weeks }));
    this.notice.set('');
  }

  protected currentWeek(): void {
    this.cancelDayCopy(false);
    this.cancelDateJump(false);
    this.selectedDate.set(null);
    this.showWeek(DateTime.local());
    this.notice.set('');
  }

  protected jumpDay(event: Event, direction: 1 | -1): void {
    event.preventDefault();
    event.stopPropagation();
    const source = event.target instanceof Element
      ? event.target.closest('.day-card')?.getAttribute('data-date') : null;
    const date = DateTime.fromISO(source ?? this.selectedDate()
      ?? (this.isCurrentWeek() ? this.today : this.weekStart().toISODate()!)).plus({ days: direction });
    const iso = date.toISODate()!;
    this.cancelDayCopy(false);
    this.cancelDateJump(false);
    this.showWeek(date);
    this.selectedDate.set(iso);
    setTimeout(() => {
      if (this.destroyRef.destroyed) {
        return;
      }
      const editable = this.entryRows().filter((row) => row.entry().date === iso && !row.locked());
      const row = editable.find((row) => row.draft() != null) ?? editable.at(-1);
      if (row) {
        if (window.matchMedia('(max-width: 700px)').matches) {
          this.focusRow(row.entry().id);
        } else {
          row.focusFirstIssue();
        }
      } else {
        document.getElementById(this.dateLockReason(iso) === 'Week locked' ? 'lock-week' : `lock-day-${iso}`)?.focus();
      }
    }, 0);
  }

  protected rows(date: string): Entry[] {
    const entries = this.entries().filter((entry) => entry.date === date);
    const draftRows = [...this.rowDrafts().values()]
      .filter((row) => row.entry.date === date && !entries.some((entry) => entry.id === row.entry.id));
    const unfinished = draftRows.map((row) => row.entry);
    const emptyDraft = draftRows.some(({ entry, values }) => !this.rowLocked(entry)
      && !values.projectId && !values.activity && values.hours === null && !values.comment);
    if (this.dateLockReason(date) || emptyDraft) {
      return [...entries, ...unfinished];
    }
    let draft = this.drafts.get(date);
    if (!draft) {
      draft = { id: newEntryId(), date, projectId: '', activity: '', hours: 0, comment: '' };
      this.drafts.set(date, draft);
    }
    return [...entries, ...unfinished, draft];
  }

  protected draftCount(date: string): number {
    return [...this.rowDrafts().values()].filter((row) => row.entry.date === date).length;
  }

  protected scopeStatus(date?: string): { kind: string; message: string } | null {
    const start = this.weekStart().toISODate()!;
    const end = this.weekStart().plus({ days: 6 }).toISODate()!;
    const issues = this.entryIssues().filter((issue) => date ? issue.date === date : issue.date >= start && issue.date <= end);
    if (!issues.length) {
      return null;
    }
    return {
      kind: issues.some((issue) => issue.kind === 'error') ? 'error' : 'warning',
      message: `${issues.length} ${issues.length === 1 ? 'row needs' : 'rows need'} attention. ${[...new Set(issues.map((issue) => issue.message))].join(' ')}`,
    };
  }

  protected startDateJump(): void {
    if (this.dateJumpOpen()) {
      this.cancelDateJump();
      return;
    }
    this.cancelDayCopy(false);
    this.jumpDate.setValue(this.isCurrentWeek() ? this.today : this.weekStart().toISODate()!);
    this.dateJumpError.set('');
    this.dateJumpOpen.set(true);
    setTimeout(() => {
      if (!this.destroyRef.destroyed && this.dateJumpOpen()) {
        openDatePicker('jump-date');
      }
    }, 0);
  }

  protected cancelDateJump(restoreFocus = true): void {
    this.dateJumpOpen.set(false);
    this.dateJumpError.set('');
    if (restoreFocus) {
      document.getElementById('jump-date-button')?.focus();
    }
  }

  protected jumpToDate(): void {
    const date = DateTime.fromISO(this.jumpDate.value);
    if (!date.isValid || date.toISODate() !== this.jumpDate.value) {
      this.dateJumpError.set('Choose a valid date.');
      return;
    }
    const iso = date.toISODate()!;
    this.cancelDayCopy(false);
    this.showWeek(date);
    this.selectedDate.set(iso);
    this.notice.set('');
    this.cancelDateJump(false);
    setTimeout(() => {
      if (!this.destroyRef.destroyed) {
        document.getElementById(`day-${iso}`)?.focus();
      }
    }, 0);
  }

  protected startDayCopy(date: string): void {
    if (!this.entries().some((entry) => entry.date === date) && !this.draftCount(date)) {
      this.notice.set('There are no entries to copy from this day.');
      return;
    }
    if (this.dayCopySource() === date) {
      this.cancelDayCopy();
      return;
    }
    this.cancelDateJump(false);
    this.dayCopySource.set(date);
    this.dayCopyDate.setValue('');
    this.dayCopyError.set('');
    setTimeout(() => {
      if (!this.destroyRef.destroyed && this.dayCopySource() === date) {
        openDatePicker(`copy-date-${date}`);
      }
    }, 0);
  }

  protected cancelDayCopy(restoreFocus = true): void {
    const source = this.dayCopySource();
    this.dayCopySource.set(null);
    this.dayCopyError.set('');
    if (source && restoreFocus) {
      document.getElementById(`copy-day-${source}`)?.focus();
    }
  }

  protected finishDayCopy(): void {
    const source = this.dayCopySource();
    if (!source) {
      return;
    }
    const error = this.copyDay(source, this.dayCopyDate.value);
    this.dayCopyError.set(error ?? '');
    if (!error) {
      this.dayCopySource.set(null);
    }
  }

  @HostListener('document:click', ['$event'])
  protected dismissDatePickers(event: MouseEvent): void {
    if (!(event.target instanceof Element)) {
      return;
    }
    if (this.dateJumpOpen() && !event.target.closest('.date-jump-anchor')) {
      this.cancelDateJump(false);
    }
    if (this.dayCopySource() && !event.target.closest('.day-copy-anchor')) {
      this.cancelDayCopy(false);
    }
  }

  protected onDatePickerFocusOut(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && event.currentTarget instanceof HTMLElement
      && !event.currentTarget.contains(event.relatedTarget)) {
      if (event.currentTarget.classList.contains('date-jump-anchor')) {
        this.cancelDateJump(false);
      } else {
        this.cancelDayCopy(false);
      }
    }
  }

  private copyDay(source: string, date: string): string | null {
    const destinationError = this.destinationError(date);
    if (destinationError) {
      return destinationError;
    }
    if (source === date) {
      return 'Choose a different day to copy to.';
    }
    const saved = this.entries().filter((entry) => entry.date === source);
    const sourceDrafts = [...this.rowDrafts().values()].filter((row) => row.entry.date === source);
    const rows = [
      ...saved.map((entry) => {
        const { id, ...values } = entry;
        return { entry, values: this.rowDrafts().get(id)?.values ?? values };
      }),
      ...sourceDrafts.filter((row) => !saved.some((entry) => entry.id === row.entry.id)),
    ];
    if (!rows.length) {
      return 'There are no entries to copy from this day.';
    }
    const entries = [...this.entries()];
    const drafts = new Map(this.rowDrafts());
    let firstId = '';
    let draftCount = 0;
    for (const row of rows) {
      const candidate: Entry = { ...row.values, id: newEntryId(), date, hours: Number(row.values.hours) };
      firstId ||= candidate.id;
      if (this.appendTransferredEntry(candidate, row.values, entries, drafts)) {
        draftCount++;
      }
    }
    if (!this.persist(entries, drafts)) {
      return this.storageError;
    }
    this.showWeek(DateTime.fromISO(date));
    this.notice.set(`${rows.length} ${rows.length === 1 ? 'row' : 'rows'} copied to ${DateTime.fromISO(date).toFormat('cccc, d LLLL')}.${draftCount ? ` ${draftCount} saved as ${draftCount === 1 ? 'a draft' : 'drafts'} needing attention.` : ''}`);
    this.focusRow(firstId);
    return null;
  }

  private destinationError(date: string): string | null {
    const parsed = DateTime.fromISO(date);
    if (!parsed.isValid || parsed.toISODate() !== date) {
      return 'Choose a valid destination date.';
    }
    const reason = this.dateLockReason(date);
    return reason ? `The destination ${reason === 'Week locked' ? 'week' : 'day'} is locked. Choose an unlocked day.` : null;
  }

  private appendTransferredEntry(entry: Entry, values: EntryDraft, entries: Entry[], drafts: Map<string, SavedDraft>): string | null {
    const problem = validateEntry(entry, entries);
    if (problem) {
      drafts.set(entry.id, {
        entry: { id: entry.id, date: entry.date, projectId: '', activity: '', hours: 0, comment: '' },
        values: { ...values, date: entry.date },
      });
    } else {
      entries.push(entry);
    }
    return problem;
  }

  private focusRow(id: string, onlyWhenUnfocused = false): void {
    setTimeout(() => {
      if (!this.destroyRef.destroyed && (!onlyWhenUnfocused || document.activeElement === document.body)) {
        const field = window.matchMedia('(max-width: 700px)').matches ? 'entry-toggle' : 'project';
        document.getElementById(`${field}-${id}`)?.focus();
      }
    }, 0);
  }

  protected dateLockReason(date: string): string {
    const week = DateTime.fromISO(date).startOf('week').toISODate();
    if (week && this.locks().weeks.includes(week)) {
      return 'Week locked';
    }
    return this.locks().days.includes(date) ? 'Day locked' : '';
  }

  protected rowLocked(entry: Entry): boolean {
    const original = this.entries().find((item) => item.id === entry.id) ?? this.rowDrafts().get(entry.id)?.entry ?? entry;
    return this.locks().rows.includes(entry.id) || !!this.dateLockReason(original.date);
  }

  protected lockDisabledReason(scope: keyof TimetableLocks, id: string, entry?: Entry): string {
    if (scope === 'rows' && entry && this.dateLockReason(entry.date)
      || scope === 'days' && this.locks().weeks.includes(DateTime.fromISO(id).startOf('week').toISODate()!)) {
      return 'Unlock the containing day or week first.';
    }
    if (this.locks()[scope].includes(id)) {
      return '';
    }
    const inScope = (item: Entry) => scope === 'rows' ? item.id === id
      : scope === 'days' ? item.date === id
      : DateTime.fromISO(item.date).startOf('week').toISODate() === id;
    const label = scope === 'rows' ? 'row' : scope === 'days' ? 'day' : 'week';
    if ([...this.rowDrafts().values()].some((draft) => inScope(draft.entry))) {
      return `Finish or correct drafts before locking this ${label}.`;
    }
    const entries = this.entries().filter(inScope);
    if (scope === 'rows' && !entries.length) {
      return 'Complete this row before locking.';
    }
    if (entries.some((item) => PROJECTS.some((project) => project.id === item.projectId && !project.active))) {
      return `Choose an active project before locking this ${label}.`;
    }
    return entries.some((item) => this.checkEntry(item))
      ? `Correct invalid entries before locking this ${label}.` : '';
  }

  protected toggleLock(scope: keyof TimetableLocks, id: string, entry?: Entry): void {
    const reason = this.lockDisabledReason(scope, id, entry);
    if (reason) {
      this.notice.set(reason);
      return;
    }
    const values = this.locks()[scope];
    const locked = !values.includes(id);
    const locks = { ...this.locks(), [scope]: locked ? [...values, id] : values.filter((value) => value !== id) };
    if (!this.persist(this.entries(), this.rowDrafts(), locks)) {
      this.notice.set(this.storageError);
      return;
    }
    if (entry && this.drafts.get(entry.date)?.id === id) {
      this.drafts.delete(entry.date);
    }
    this.notice.set(`${scope === 'rows' ? 'Row' : scope === 'days' ? 'Day' : 'Week'} ${locked ? 'locked. Unlock to edit.' : 'unlocked.'}`);
    if (scope !== 'rows') {
      setTimeout(() => {
        if (!this.destroyRef.destroyed) {
          document.getElementById(scope === 'weeks' ? 'lock-week' : `lock-day-${id}`)?.focus();
        }
      }, 0);
    }
  }

  protected remove(entry: Entry): void {
    if (this.rowLocked(entry)) {
      this.notice.set('This row is locked. Unlock it before deleting.');
      return;
    }
    if (!window.confirm('Delete this time entry? This cannot be undone.')) {
      return;
    }
    const drafts = new Map(this.rowDrafts());
    drafts.delete(entry.id);
    const locks = { ...this.locks(), rows: this.locks().rows.filter((id) => id !== entry.id) };
    if (this.persist(this.entries().filter((item) => item.id !== entry.id), drafts, locks)) {
      this.notice.set('Row deleted.');
      const next = this.rows(entry.date).at(-1);
      if (next) {
        this.focusRow(next.id, true);
      }
    } else {
      this.notice.set(this.storageError);
    }
  }

  private focusOnLoad(): void {
    if (!window.matchMedia('(min-width: 701px) and (hover: hover) and (pointer: fine)').matches) {
      return;
    }
    setTimeout(() => {
      if (this.destroyRef.destroyed || document.activeElement !== document.body) {
        return;
      }
      const draft = this.entryRows().find((row) => row.draft() != null && !row.locked());
      if (draft) {
        draft.focusFirstIssue();
        return;
      }
      if (this.weekLocked()) {
        document.getElementById('lock-week')?.focus();
        return;
      }
      if (this.dateLockReason(this.today)) {
        document.getElementById(`lock-day-${this.today}`)?.focus();
        return;
      }
      const row = this.rows(this.today).at(-1);
      if (row) {
        document.getElementById(`project-${row.id}`)?.focus();
      }
    }, 0);
  }

  private persist(entries: Entry[], drafts = this.rowDrafts(), locks = this.locks()): boolean {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ entries, drafts: [...drafts.values()], locks }));
      this.entries.set(entries);
      this.rowDrafts.set(drafts);
      this.locks.set(locks);
      this.unsavedRows.set(new Set());
      return true;
    } catch (error) {
      console.error('Could not save time entries', error);
      return false;
    }
  }
}
