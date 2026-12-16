import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DateTime } from 'luxon';
import { EntryDraft, entryIssueKind, formatHours, loadTimetable, PROJECTS, timeEntryAllowances, TimetableState, validateEntry } from './timetable';

interface ReviewRow extends EntryDraft {
  id: string;
  projectName: string;
  isDraft: boolean;
  automatic: boolean;
  kind: 'saved' | 'warning' | 'error';
  message: string;
}

@Component({
  selector: 'app-week-review',
  imports: [RouterLink],
  templateUrl: './week-review.html',
  styleUrls: ['./app.css', './week-review.css'],
})
export class WeekReview implements OnInit {
  protected readonly formatHours = formatHours;
  protected readonly weekStart = signal(DateTime.local().startOf('week'));
  protected readonly error = signal('');
  private readonly state = signal<TimetableState | null>(null);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly countedEntries = computed(() => {
    const start = this.weekStart().toISODate()!;
    const end = this.weekStart().plus({ days: 6 }).toISODate()!;
    const entries = this.state()?.entries ?? [];
    return [...entries, ...timeEntryAllowances(entries)].filter((entry) => entry.date >= start && entry.date <= end);
  });
  protected readonly summaries = computed(() => [
    { key: 'project', title: 'Time per project', column: 'Project', rows: this.groupHours('projectId') },
    { key: 'activity', title: 'Time per task', column: 'Activity', rows: this.groupHours('activity') },
  ]);
  protected readonly rows = computed<ReviewRow[]>(() => {
    const state = this.state();
    if (!state) {
      return [];
    }
    const drafts = new Map(state.drafts.map((draft) => [draft.entry.id, draft]));
    const allowances = timeEntryAllowances(state.entries);
    const automaticIds = new Set(allowances.map((entry) => entry.id));
    const rows = new Map<string, EntryDraft>([...state.entries, ...allowances].map((entry) => [entry.id, entry]));
    drafts.forEach((draft, id) => rows.set(id, draft.values));
    const start = this.weekStart().toISODate()!;
    const end = this.weekStart().plus({ days: 6 }).toISODate()!;
    return [...rows].filter(([, values]) => values.date >= start && values.date <= end).map(([id, values]) => {
      const project = PROJECTS.find((item) => item.id === values.projectId);
      const automatic = automaticIds.has(id);
      const validation = automatic ? null : validateEntry({ ...values, id, hours: Number(values.hours) }, state.entries);
      const isDraft = drafts.has(id);
      const kind = entryIssueKind(values, validation) ?? (isDraft ? 'warning' : 'saved');
      const summary = isDraft
        ? state.entries.some((entry) => entry.id === id) ? 'Draft values shown; totals use last valid values.' : 'Draft; not counted in totals.'
        : automatic ? 'Automatic daily allowance: exactly 10 minutes, included in totals.' : 'Saved.';
      return {
        ...values, id, projectName: project?.name ?? (values.projectId ? 'Unknown project' : 'Project not set'),
        isDraft, automatic, kind,
        message: [summary, validation, project && !project.active ? 'Inactive project. Choose an active project.' : ''].filter(Boolean).join(' '),
      };
    });
  });
  protected readonly days = computed(() => Array.from({ length: 7 }, (_, index) => {
    const date = this.weekStart().plus({ days: index });
    const iso = date.toISODate()!;
    const rows = this.rows().filter((row) => row.date === iso);
    const issues = rows.filter((row) => row.kind !== 'saved');
    return {
      iso, label: date.toFormat('cccc, d LLL'), rows,
      hours: this.countedEntries().filter((entry) => entry.date === iso).reduce((sum, entry) => sum + entry.hours, 0),
      issueCount: issues.length, kind: issues.some((row) => row.kind === 'error') ? 'error' : 'warning',
      message: [...new Set(issues.map((row) => row.message))].join(' '),
    };
  }).filter((day, index) => index < 5 || day.rows.length || day.hours > 0));
  protected readonly total = computed(() => this.countedEntries().reduce((sum, entry) => sum + entry.hours, 0));
  protected readonly issues = computed(() => this.rows().filter((row) => row.kind !== 'saved'));
  protected readonly weekKind = computed(() => this.issues().some((row) => row.kind === 'error') ? 'error' : 'warning');
  protected readonly weekMessage = computed(() => [...new Set(this.issues().map((row) =>
    `${DateTime.fromISO(row.date).toFormat('cccc')}: ${row.message}`))].join(' '));
  protected readonly draftCount = computed(() => this.rows().filter((row) => row.isDraft).length);

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
  }

  private groupHours(field: 'projectId' | 'activity'): { id: string; label: string; hours: number }[] {
    const groups = new Map<string, number>();
    for (const entry of this.countedEntries()) {
      groups.set(entry[field], (groups.get(entry[field]) ?? 0) + entry.hours);
    }
    return [...groups].map(([id, hours]) => ({
      id, hours, label: field === 'projectId' ? PROJECTS.find((project) => project.id === id)?.name ?? 'Unknown project' : id,
    })).sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label));
  }

  protected load(): void {
    this.error.set('');
    this.state.set(null);
    const requested = this.route.snapshot.paramMap.get('week') ?? '';
    const date = DateTime.fromISO(requested);
    if (!date.isValid || date.toISODate() !== requested) {
      this.error.set('This review link has an invalid date. Return to your timetable to choose a week.');
      return;
    }
    this.weekStart.set(date.startOf('week'));
    try {
      this.state.set(loadTimetable(localStorage));
    } catch (error) {
      console.error('Could not load weekly review', error);
      this.error.set('Your entries could not be loaded from this browser. Check your storage settings and try again.');
    }
    setTimeout(() => {
      if (!this.destroyRef.destroyed) {
        document.getElementById('review-heading')?.focus();
      }
    }, 0);
  }
}
