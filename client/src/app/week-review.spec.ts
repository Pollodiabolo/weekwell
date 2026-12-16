import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { DateTime } from 'luxon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './app.routes';
import { Entry, STORAGE_KEY, TimetableState } from './timetable';

describe('routed weekly review', () => {
  const week = DateTime.local().startOf('week').minus({ weeks: 4 });
  const iso = week.toISODate()!;
  const entry: Entry = { id: 'saved', date: iso, projectId: 'alpha', activity: 'Meeting', hours: 4, comment: 'Client review' };
  const inactive: Entry = { ...entry, id: 'inactive', date: week.plus({ days: 5 }).toISODate()!, projectId: 'omega', hours: 2 };
  const unfinished: Entry = { ...entry, id: 'draft', date: week.plus({ days: 1 }).toISODate()!, projectId: '', activity: '', hours: 0 };
  const state: TimetableState = {
    entries: [entry, inactive, { ...entry, id: 'another-week', date: week.minus({ weeks: 1 }).toISODate()! }],
    drafts: [
      { entry, values: { ...entry, hours: 25, comment: 'Hours to correct' } },
      { entry: unfinished, values: { ...unfinished, hours: null, comment: 'Hours to check' } },
    ],
    locks: { rows: ['inactive'], days: [], weeks: [] },
  };

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await TestBed.configureTestingModule({ providers: [provideRouter(routes)] }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('navigates from the selected week to a condensed read-only review and back without changing drafts or locks', async () => {
    const stored = localStorage.getItem(STORAGE_KEY);
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const harness = await RouterTestingHarness.create(`/?week=${iso}`);
    const button = [...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Review week'))!;
    button.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe(`/review/${iso}`);
    const review = harness.routeNativeElement!;
    expect(review.querySelectorAll('.review-entry')).toHaveLength(5);
    expect(review.querySelectorAll('.review-table tbody')).toHaveLength(6);
    expect(review.querySelector('input, select, form')).toBeNull();
    expect(review.querySelector('.review-week-total')!.textContent).toBe('6.33 h');
    expect(review.querySelector('[data-entry-id="saved"] .review-hours')!.textContent).toContain('25.00 *');
    expect(review.querySelector('[data-entry-id="draft"] .review-hours')!.textContent).toContain('- *');
    expect(review.querySelector('[data-entry-id="saved"] .status-error')).not.toBeNull();
    expect(review.querySelector('[data-entry-id="draft"] .status-warning')).not.toBeNull();
    expect(review.querySelector('[data-entry-id="inactive"] [role="tooltip"]')!.textContent).toContain('Inactive project');
    expect(review.querySelector('.review-week-status.status-error')).not.toBeNull();
    expect(review.querySelectorAll('[aria-label="Automatic allowance"]')).toHaveLength(2);
    expect(review.querySelector(`[data-entry-id="time-entry:${inactive.date}"]`)!.textContent).toContain('0.17');
    expect(review.querySelector(`[data-entry-id="time-entry:${unfinished.date}"]`)).toBeNull();
    expect(review.querySelector('[data-summary="project"] [data-group="admin"] td')!.textContent).toBe('0.33');
    expect(review.querySelector('[data-summary="activity"] [data-group="Time entry"] td')!.textContent).toBe('0.33');
    review.querySelector<HTMLAnchorElement>('.review-back')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe(`/?week=${iso}`);
    const editor = harness.routeNativeElement!;
    expect(editor.querySelector<HTMLInputElement>('[formControlName="hours"]')!.value).toBe('25.00');
    expect(editor.querySelector(`[aria-labelledby="day-${unfinished.date}"]`)!.textContent).toContain('draft');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(stored);
    expect(writes).not.toHaveBeenCalled();
  });

  it('opens a review deep link directly and preserves the week on Back', async () => {
    const harness = await RouterTestingHarness.create(`/review/${iso}`);
    expect(harness.routeNativeElement!.querySelector('.review-week-total')!.textContent).toBe('6.33 h');
    expect(harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.review-back')!.getAttribute('href')).toBe(`/?week=${iso}`);
    await harness.navigateByUrl('/review/not-a-date');
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')!.textContent).toContain('invalid date');
    expect(harness.routeNativeElement!.querySelector('table')).toBeNull();
  });

  it('summarizes projects and tasks from last valid saved values, including weekends but excluding new drafts and other weeks', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...state,
      entries: [...state.entries, { ...entry, id: 'extra', date: week.plus({ days: 2 }).toISODate()!, activity: 'Consulting', hours: 0.5 }],
      drafts: [
        { entry, values: { ...entry, projectId: 'beta', activity: 'Testing', hours: 25 } },
        { entry: unfinished, values: { ...unfinished, projectId: 'gamma', activity: 'Travel', hours: null } },
      ],
    }));
    const harness = await RouterTestingHarness.create(`/review/${iso}`);
    const root = harness.routeNativeElement!;
    const projects = root.querySelector('[data-summary="project"]')!;
    const tasks = root.querySelector('[data-summary="activity"]')!;
    expect(projects.querySelector('[data-group="alpha"] td')!.textContent).toBe('4.50');
    expect(projects.querySelector('[data-group="omega"] td')!.textContent).toBe('2.00');
    expect(projects.querySelector('[data-group="beta"], [data-group="gamma"]')).toBeNull();
    expect(tasks.querySelector('[data-group="Meeting"] td')!.textContent).toBe('6.00');
    expect(tasks.querySelector('[data-group="Consulting"] td')!.textContent).toBe('0.50');
    expect(tasks.querySelector('[data-group="Testing"], [data-group="Travel"]')).toBeNull();
    expect(projects.querySelector('[data-group="admin"] td')!.textContent).toBe('0.50');
    expect(tasks.querySelector('[data-group="Time entry"] td')!.textContent).toBe('0.50');
    for (const summary of [projects, tasks]) {
      expect(summary.querySelector('tfoot td')!.textContent).toBe('7.00');
      const sum = [...summary.querySelectorAll('tbody td')].reduce((total, cell) => total + Number(cell.textContent), 0);
      expect(sum).toBe(7);
    }
    expect(projects.querySelector('tbody tr')!.getAttribute('data-group')).toBe('alpha');
    expect(root.querySelector('.review-week-total')!.textContent).toBe('7.00 h');
  });

  it('shows empty breakdowns without importing totals from another week', async () => {
    const harness = await RouterTestingHarness.create(`/review/${week.minus({ weeks: 8 }).toISODate()!}`);
    const root = harness.routeNativeElement!;
    expect(root.querySelectorAll('.breakdown-empty')).toHaveLength(2);
    expect([...root.querySelectorAll('.breakdown-table tfoot td')].map((cell) => cell.textContent)).toEqual(['0.00', '0.00']);
    expect(root.querySelector('.review-week-total')!.textContent).toBe('0.00 h');
  });

  it('reports storage failure instead of an empty successful review and can retry', async () => {
    localStorage.setItem(STORAGE_KEY, '{');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = await RouterTestingHarness.create(`/review/${iso}`);
    const review = harness.routeNativeElement!;
    expect(review.querySelector('[role="alert"]')!.textContent).toContain('could not be loaded');
    expect(review.querySelector('table, .review-week-total')).toBeNull();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    review.querySelector<HTMLButtonElement>('.error-state button')!.click();
    harness.detectChanges();
    expect(review.querySelector('[role="alert"]')).toBeNull();
    expect(review.querySelector('.review-week-total')!.textContent).toBe('6.33 h');
  });

  it('keeps unsaved edits on screen instead of discarding them when opening review', async () => {
    const harness = await RouterTestingHarness.create(`/?week=${iso}`);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    const editor = harness.routeNativeElement!;
    const hours = editor.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    hours.value = '2';
    hours.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    [...editor.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Review week'))!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe(`/?week=${iso}`);
    expect(hours.value).toBe('2');
    expect(editor.querySelector('.notice')!.textContent).toContain('Save your edits before opening the review');
  });
});
