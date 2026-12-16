import { AfterViewInit, Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { map } from 'rxjs';
import { openDatePicker } from './date-picker';
import { ACTIVITIES, Entry, EntryDraft, entryIssueKind, formatHours, PROJECTS } from './timetable';

@Component({
  selector: 'app-entry-row',
  imports: [ReactiveFormsModule],
  templateUrl: './entry-row.html',
  styleUrl: './entry-row.css',
})
export class EntryRow implements OnInit, AfterViewInit {
  readonly entry = input.required<Entry>();
  readonly draft = input<EntryDraft | null>();
  readonly saveEntry = input.required<(entry: Entry) => string | null>();
  readonly saveDraft = input.required<(entry: Entry, values: EntryDraft) => string | null>();
  readonly validateEntry = input.required<(entry: Entry) => string | null>();
  readonly transferEntry = input.required<(entry: Entry, values: EntryDraft, date: string, copy: boolean) => string | null>();
  readonly locked = input(false);
  readonly inheritedLock = input('');
  readonly lockDisabledReason = input('');
  readonly lockToggled = output<Entry>();
  readonly removed = output<Entry>();
  protected readonly projects = PROJECTS;
  protected readonly activities = ACTIVITIES;
  protected readonly saved = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal('');
  protected readonly draftSaved = signal(false);
  protected readonly transferMode = signal<'move' | 'copy' | null>(null);
  protected readonly transferDate = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly transferError = signal('');
  protected readonly actionsOpen = signal(false);
  protected readonly mobileExpanded = signal(false);
  protected readonly form = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    projectId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    activity: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    hours: new FormControl<number | null>(null, [Validators.required, Validators.min(Number.MIN_VALUE)]),
    comment: new FormControl('', { nonNullable: true }),
  });
  private readonly formValues = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });
  protected readonly mobileSummary = computed(() => {
    const values = this.formValues();
    return {
      project: this.projects.find((project) => project.id === values.projectId)?.name
        ?? (values.projectId ? 'Unknown project' : 'Project not set'),
      activity: values.activity || 'Activity not set',
      hours: values.hours === null ? 'Hours not set' : `${formatHours(values.hours)} h`,
      comment: values.comment,
    };
  });
  protected readonly status = computed<{ kind: 'new' | 'saved' | 'warning' | 'error'; label: string; message: string }>(() => {
    const values = this.formValues();
    const lock = this.locked() ? ` ${this.inheritedLock() || 'Row locked'}. Unlock to edit.` : '';
    if (this.pending() && !this.draftSaved()) {
      return {
        kind: 'error', label: 'Not saved',
        message: `${this.error()} Your input is kept on screen. Leave a field again to retry saving.`,
      };
    }
    if (this.transferError()) {
      return { kind: 'error', label: 'Transfer failed', message: this.transferError() };
    }
    if (!this.pending() && !this.saved()) {
      return { kind: 'new', label: 'New entry', message: 'New entry · saves automatically' };
    }
    const inactive = this.projects.some((project) => project.id === values.projectId && !project.active);
    const validation = this.error() || this.validationMessage()
      || this.validateEntry()({ ...values, id: this.entry().id, hours: Number(values.hours) });
    const kind = entryIssueKind(values, validation || null) ?? (this.pending() ? 'warning' : 'saved');
    const summary = this.pending()
      ? this.saved() ? 'Draft saved · totals use last valid values' : 'Draft saved · not counted in totals'
      : 'Saved';
    const details = [summary, validation, inactive ? 'Inactive project · choose an active project to correct it' : '']
      .filter(Boolean).join('. ');
    return { kind, label: kind === 'saved' ? 'Saved' : kind === 'warning' ? 'Warning' : 'Invalid entry', message: details + lock };
  });
  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private returnFocus: HTMLElement | null = null;
  private originalProjectId = '';
  private lastSaved: Entry | null = null;
  private moved = false;

  constructor() {
    effect(() => {
      if (this.locked()) {
        this.form.disable({ emitEvent: false });
        if (this.transferMode() === 'move') {
          this.transferMode.set(null);
          this.transferError.set('');
        }
      } else {
        this.form.enable({ emitEvent: false });
      }
    });
  }

  ngOnInit(): void {
    const entry = this.entry();
    this.originalProjectId = entry.projectId;
    if (entry.hours > 0) {
      this.lastSaved = entry;
      this.saved.set(true);
    }
    const draft = this.draft();
    this.form.reset(draft ?? { ...entry, hours: entry.hours || null });
    this.pending.set(draft != null);
    this.draftSaved.set(draft != null);
    if (draft) {
      this.error.set(this.form.invalid
        ? this.validationMessage()
        : this.validateEntry()({ ...draft, id: entry.id, hours: Number(draft.hours) }) ?? '');
    }
    let previousValues = JSON.stringify(this.form.getRawValue());
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const currentValues = JSON.stringify(this.form.getRawValue());
      if (currentValues === previousValues) {
        return;
      }
      previousValues = currentValues;
      this.pending.set(true);
      if (this.form.valid) {
        this.autoSave();
      } else {
        this.persistDraft();
      }
    });
  }

  ngAfterViewInit(): void {
    this.formatHoursInput();
  }

  protected toggleMobileEditor(): void {
    if (this.mobileExpanded()) {
      this.autoSave();
      if (this.pending() && !this.draftSaved()) {
        return;
      }
      this.cancelTransfer(false);
    }
    this.mobileExpanded.update((expanded) => !expanded);
    this.returnFocus = document.getElementById(`entry-toggle-${this.entry().id}`);
    this.returnFocus?.focus();
  }

  protected formatHoursInput(): void {
    const value = this.form.controls.hours.value;
    const input = this.element.nativeElement.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    if (value !== null && Number.isFinite(value)) {
      input.value = formatHours(value);
    }
  }

  focusFirstIssue(): void {
    if (this.locked() || this.moved) {
      return;
    }
    const controls = this.form.controls;
    const project = this.projects.find((item) => item.id === controls.projectId.value);
    const field = !project || !project.active ? 'project'
      : !this.activities.includes(controls.activity.value) ? 'activity'
      : controls.hours.invalid || this.validateEntry()({
        ...this.form.getRawValue(), id: this.entry().id, hours: Number(controls.hours.value),
      }) ? 'hours' : 'comment';
    document.getElementById(`${field}-${this.entry().id}`)?.focus();
  }

  protected canSelectProject(id: string): boolean {
    return this.projects.some((project) => project.id === id
      && (project.active || id === this.originalProjectId || id === this.form.controls.projectId.value));
  }

  protected inactiveProject(): boolean {
    return this.projects.some((project) => project.id === this.form.controls.projectId.value && !project.active);
  }

  protected autoSave(): void {
    if (this.locked() || this.moved) {
      return;
    }
    if (!this.pending() && !this.error()) {
      return;
    }
    if (!this.persistDraft()) {
      return;
    }
    if (this.form.invalid) {
      this.error.set(this.validationMessage());
      return;
    }
    const value = this.form.getRawValue();
    const entry: Entry = { ...value, id: this.entry().id, hours: Number(value.hours), comment: value.comment.trim() };
    const error = this.saveEntry()(entry);
    if (error) {
      this.error.set(error);
      return;
    }
    this.lastSaved = entry;
    this.originalProjectId = entry.projectId;
    this.saved.set(true);
    this.pending.set(false);
    this.error.set('');
  }

  protected onFocusOut(event: FocusEvent): void {
    this.autoSave();
    const anchor = this.element.nativeElement.querySelector('.row-menu-anchor');
    if (this.transferMode() && event.relatedTarget instanceof Node && !anchor?.contains(event.relatedTarget)) {
      this.cancelTransfer(false);
    }
    if (event.relatedTarget instanceof Node && !this.element.nativeElement.contains(event.relatedTarget)) {
      this.closeActions(false);
    }
  }

  protected onRowKeyDown(event: KeyboardEvent): void {
    if (event.altKey && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      this.showStatus();
      return;
    }
    if (event.key === 'Escape' && event.target instanceof HTMLElement && event.target.classList.contains('status-indicator')) {
      event.preventDefault();
      this.closeActions();
      return;
    }
    if (event.key === 'Escape' && this.transferMode()) {
      event.preventDefault();
      this.cancelTransfer();
      return;
    }
    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.actionsOpen()) {
        this.openActions();
      }
    }
  }

  protected showStatus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.classList.contains('status-indicator')) {
      this.returnFocus = active;
    }
    this.element.nativeElement.querySelector<HTMLButtonElement>('.status-indicator')?.focus();
  }

  protected toggleActions(): void {
    if (this.actionsOpen()) {
      this.closeActions();
    } else {
      this.openActions();
    }
  }

  private openActions(): void {
    this.cancelTransfer(false);
    const active = document.activeElement;
    this.returnFocus = active instanceof HTMLElement && this.element.nativeElement.contains(active) ? active : null;
    this.actionsOpen.set(true);
    setTimeout(() => {
      if (!this.actionsOpen() || this.destroyRef.destroyed) {
        return;
      }
      const menu = this.element.nativeElement.querySelector<HTMLElement>('[role="menu"]')!;
      (menu.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? menu).focus();
    }, 0);
  }

  protected closeActions(restoreFocus = true): void {
    this.actionsOpen.set(false);
    if (restoreFocus) {
      const target = this.returnFocus;
      if (target?.isConnected && !target.matches(':disabled')) {
        target.focus();
      } else {
        this.element.nativeElement.querySelector<HTMLButtonElement>('.menu-trigger')?.focus();
      }
    }
  }

  protected onMenuKeyDown(event: KeyboardEvent): void {
    if (event.altKey && event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      return;
    }
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
      }
      event.stopPropagation();
      this.closeActions();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const items = [...this.element.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
    if (!items.length) {
      return;
    }
    const index = items.findIndex((item) => item === document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  @HostListener('document:click', ['$event'])
  protected onOutsideClick(event: MouseEvent): void {
    const anchor = this.element.nativeElement.querySelector('.row-menu-anchor');
    if (event.target instanceof Node && !anchor?.contains(event.target)) {
      this.closeActions(false);
      this.cancelTransfer(false);
    }
  }

  protected toggleRowLock(): void {
    this.closeActions(false);
    this.lockToggled.emit(this.entry());
    this.element.nativeElement.querySelector<HTMLButtonElement>('.menu-trigger')?.focus();
  }

  protected onEnter(event: Event): void {
    if (event instanceof KeyboardEvent && event.target instanceof HTMLInputElement && !event.isComposing) {
      event.preventDefault();
      this.autoSave();
    }
  }

  protected deleteEntry(): void {
    this.closeActions();
    this.removed.emit(this.lastSaved ?? this.entry());
  }

  protected cancelTransfer(restoreFocus = true): void {
    this.transferMode.set(null);
    this.transferError.set('');
    this.closeActions(restoreFocus);
  }

  protected startTransfer(mode: 'move' | 'copy'): void {
    if (this.locked() && mode === 'move') {
      return;
    }
    this.closeActions(false);
    this.transferMode.set(mode);
    this.transferDate.setValue('');
    this.transferError.set('');
    setTimeout(() => {
      if (!this.destroyRef.destroyed && this.transferMode() === mode) {
        openDatePicker(`transfer-${this.entry().id}`);
      }
    }, 0);
  }

  protected finishTransfer(): void {
    const mode = this.transferMode();
    if (!mode) {
      return;
    }
    const date = this.transferDate.value;
    if (!date) {
      this.transferError.set('Choose a destination date.');
      return;
    }
    if (mode === 'move' && date === this.form.controls.date.value) {
      this.transferError.set('Choose a different day to move this row.');
      return;
    }
    const error = this.transferEntry()(this.lastSaved ?? this.entry(), this.form.getRawValue(), date, mode === 'copy');
    this.transferError.set(error ?? '');
    if (!error) {
      this.moved = mode === 'move';
      this.transferMode.set(null);
    }
  }

  private persistDraft(): boolean {
    const error = this.saveDraft()(this.lastSaved ?? this.entry(), this.form.getRawValue());
    this.draftSaved.set(error === null);
    this.error.set(error ?? '');
    return error === null;
  }

  private validationMessage(): string {
    const controls = this.form.controls;
    const messages: string[] = [];
    if (controls.projectId.invalid) {
      messages.push('Choose a project.');
    }
    if (controls.activity.invalid) {
      messages.push('Choose an activity.');
    }
    if (controls.hours.invalid) {
      messages.push('Enter hours greater than zero.');
    }
    if (controls.date.invalid) {
      messages.push('This row has an invalid day. Use Move to another day to correct it.');
    }
    return messages.join(' ');
  }
}
