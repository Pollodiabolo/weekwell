import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DateTime } from 'luxon';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { Entry, loadEntries, loadTimetable, STORAGE_KEY } from './timetable';

describe('autosaved day entries', () => {
  const monday = DateTime.local().startOf('week');
  const date = (day: number) => monday.plus({ days: day }).toISODate()!;
  const seed: Entry[] = [{
    id: 'existing', date: date(0), projectId: 'alpha', activity: 'Meeting', hours: 4, comment: '',
  }];

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function setValue(form: Element, field: string, value: string): void {
    const element = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[formControlName="${field}"]`)!;
    element.value = value;
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    element.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: form.querySelector('[formControlName="comment"]') }));
  }

  function savedEntries(): Entry[] {
    return loadEntries(localStorage);
  }

  function copyDayTo(fixture: ComponentFixture<App>, source: number, targetDate: string): HTMLElement {
    const root: HTMLElement = fixture.nativeElement;
    if (!root.querySelector('.day-copy-panel')) {
      root.querySelector<HTMLButtonElement>(`#copy-day-${date(source)}`)!.click();
      fixture.detectChanges();
    }
    const panel = root.querySelector<HTMLElement>('.day-copy-panel')!;
    const input = panel.querySelector<HTMLInputElement>('input')!;
    input.value = targetDate;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    return panel;
  }

  it('adds one read-only allowance only after saving, retains it for invalid edits and removes it with the last entry', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[data-date="${date(2)}"]`)!;
    const form = day.querySelector('form')!;
    expect(root.querySelectorAll('.time-entry-allowance')).toHaveLength(1);
    expect(day.querySelector('.time-entry-allowance')).toBeNull();
    setValue(form, 'projectId', 'alpha');
    setValue(form, 'activity', 'Meeting');
    fixture.detectChanges();
    expect(day.querySelector('.time-entry-allowance')).toBeNull();
    setValue(form, 'hours', '2');
    fixture.detectChanges();
    const allowance = day.querySelector('.time-entry-allowance')!;
    expect(allowance.textContent).toContain('Internal – Administration');
    expect(allowance.textContent).toContain('Time entry');
    expect(allowance.textContent).toContain('0.17 h');
    expect(allowance.querySelector('input, select, button')).toBeNull();
    expect(day.querySelector('.day-total strong')!.textContent).toContain('2.17');
    setValue(form, 'hours', '25');
    fixture.detectChanges();
    expect(day.querySelector('.day-total strong')!.textContent).toContain('2.17');
    expect(day.querySelectorAll('.time-entry-allowance')).toHaveLength(1);
    form.querySelector<HTMLButtonElement>('[aria-label="Delete entry"]')!.click();
    fixture.detectChanges();
    expect(day.querySelector('.time-entry-allowance')).toBeNull();
    expect(day.querySelector('.day-total strong')!.textContent).toContain('0.00');
    expect(savedEntries()).toEqual(seed);
  });

  it('opens and closes a mobile Add entry without creating a draft or writing storage', () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const form: HTMLFormElement = fixture.nativeElement.querySelector(`[data-date="${date(2)}"] form`);
    const toggle = form.querySelector<HTMLButtonElement>('.mobile-entry-toggle')!;
    expect(toggle.textContent).toContain('Add entry');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(form.classList.contains('mobile-expanded')).toBe(true);
    form.querySelector<HTMLButtonElement>('.mobile-done')!.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    expect(loadTimetable(localStorage).drafts).toEqual([]);
    expect(writes).not.toHaveBeenCalled();
  });

  it('keeps a mobile draft when collapsed, leaves the next Add entry closed and updates the same summary on save', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const day: HTMLElement = fixture.nativeElement.querySelector(`[data-date="${date(2)}"]`);
    const form = day.querySelector('form')!;
    const toggle = form.querySelector<HTMLButtonElement>('.mobile-entry-toggle')!;
    toggle.click();
    setValue(form, 'projectId', 'alpha');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(2);
    const next = day.querySelectorAll('form')[1];
    expect(next.querySelector('.mobile-entry-toggle')!.getAttribute('aria-expanded')).toBe('false');
    expect(next.textContent).toContain('Add entry');
    form.querySelector<HTMLButtonElement>('.mobile-done')!.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(loadTimetable(localStorage).drafts[0].values).toMatchObject({ projectId: 'alpha', hours: null });
    toggle.click();
    fixture.detectChanges();
    expect(form.querySelector<HTMLSelectElement>('[formControlName="projectId"]')!.value).toBe('alpha');
    expect(form.querySelector('.mobile-feedback')!.textContent).toContain('Draft saved');
    setValue(form, 'activity', 'Consulting');
    setValue(form, 'hours', '2.5');
    form.querySelector<HTMLButtonElement>('.mobile-done')!.click();
    fixture.detectChanges();
    expect(toggle.textContent).toContain('Alpha');
    expect(toggle.textContent).toContain('2.50 h');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(day.querySelectorAll('form')).toHaveLength(2);
    expect(savedEntries()).toHaveLength(2);
    expect(loadTimetable(localStorage).drafts).toEqual([]);
  });

  it('keeps the mobile editor open if Done cannot save, and closes after a successful retry', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    form.querySelector<HTMLButtonElement>('.mobile-entry-toggle')!.click();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    setValue(form, 'hours', '2');
    form.querySelector<HTMLButtonElement>('.mobile-done')!.click();
    fixture.detectChanges();
    expect(form.classList.contains('mobile-expanded')).toBe(true);
    expect(form.querySelector('.mobile-feedback.mobile-error')!.textContent).toContain('Could not save your changes');
    expect(savedEntries()[0].hours).toBe(4);
    storage.mockRestore();
    form.querySelector<HTMLButtonElement>('.mobile-done')!.click();
    fixture.detectChanges();
    expect(form.classList.contains('mobile-expanded')).toBe(false);
    expect(savedEntries()[0].hours).toBe(2);
  });

  it('shows locked mobile details and copies without unlocking, focusing the destination summary', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 700px)' }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [], locks: { rows: [], days: [date(0)], weeks: [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const source = root.querySelector('form')!;
    source.querySelector<HTMLButtonElement>('.mobile-entry-toggle')!.click();
    fixture.detectChanges();
    expect(source.querySelector('.mobile-locked-details dd')!.textContent).toContain('Alpha');
    expect(source.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    source.querySelector<HTMLButtonElement>('[aria-label="Copy to another day"]')!.click();
    fixture.detectChanges();
    const target = source.querySelector<HTMLInputElement>('input[type="date"]')!;
    target.value = date(2);
    target.dispatchEvent(new Event('input'));
    target.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    vi.runAllTimers();
    const copied = savedEntries().find((entry) => entry.id !== seed[0].id)!;
    expect(copied.date).toBe(date(2));
    expect(document.activeElement?.id).toBe(`entry-toggle-${copied.id}`);
    expect(loadTimetable(localStorage).locks.days).toEqual([date(0)]);
  });

  it.each([
    { source: 0, target: 1, key: 'ArrowDown' },
    { source: 1, target: 0, key: 'ArrowUp' },
    { source: 4, target: 5, key: 'ArrowDown' },
    { source: 0, target: -1, key: 'ArrowUp' },
  ])('jumps from day $source to $target with Alt+Shift+$key, revealing weekends and crossing weeks', ({ source, target, key }) => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const before = localStorage.getItem(STORAGE_KEY);
    const field = root.querySelector<HTMLElement>(`[data-date="${date(source)}"] [formControlName="projectId"]`)!;
    field.focus();
    const event = new KeyboardEvent('keydown', { key, altKey: true, shiftKey: true, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    fixture.detectChanges();
    vi.runAllTimers();
    const day = root.querySelector(`[data-date="${date(target)}"]`)!;
    expect(event.defaultPrevented).toBe(true);
    expect(day.querySelector('.date-tile.selected')).not.toBeNull();
    expect(document.activeElement).toBe([...day.querySelectorAll('[formControlName="projectId"]')].at(-1));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it('jumps to the missing field of a destination draft without losing it', () => {
    vi.useFakeTimers();
    const entry = { ...seed[0], id: 'unfinished', date: date(1), hours: 0 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [{ entry, values: { ...entry, hours: null } }], locks: { rows: [], days: [], weeks: [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const before = localStorage.getItem(STORAGE_KEY);
    root.querySelector('[data-date="' + date(0) + '"] input')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    vi.runAllTimers();
    expect(document.activeElement?.id).toBe('hours-unfinished');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it('lets the day shortcut leave an open row menu instead of navigating its items', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const source = root.querySelector('form')!;
    source.querySelector<HTMLButtonElement>('.menu-trigger')!.click();
    fixture.detectChanges();
    vi.runAllTimers();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown', altKey: true, shiftKey: true, bubbles: true,
    }));
    fixture.detectChanges();
    vi.runAllTimers();
    fixture.detectChanges();
    expect(source.querySelector<HTMLElement>('[role="menu"]')!.hidden).toBe(true);
    expect(document.activeElement).toBe(root.querySelector(`[data-date="${date(1)}"] [formControlName="projectId"]`));
  });

  it.each(['day', 'week'])('focuses the relevant unlock control when jumping to a locked %s', (scope) => {
    vi.useFakeTimers();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [], locks: { rows: [], days: scope === 'day' ? [date(1)] : [], weeks: scope === 'week' ? [date(0)] : [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector('[data-date="' + date(0) + '"] .mobile-entry-toggle')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    vi.runAllTimers();
    expect(document.activeElement?.id).toBe(scope === 'week' ? 'lock-week' : `lock-day-${date(1)}`);
  });

  it('lets several unfinished rows coexist while keeping a fresh blank row and stable focus', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[aria-labelledby="day-${date(2)}"]`)!;
    const first = day.querySelector('form')!;
    const project = first.querySelector<HTMLSelectElement>('[formControlName="projectId"]')!;
    project.focus();
    setValue(first, 'projectId', 'alpha');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(2);
    expect(document.activeElement).toBe(project);
    const second = day.querySelectorAll('form')[1];
    setValue(second, 'comment', 'Hours to check later');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(3);
    expect(day.querySelectorAll('form')[0]).toBe(first);
    expect(day.querySelectorAll('form')[1]).toBe(second);
    expect(savedEntries()).toEqual(seed);
    expect(loadTimetable(localStorage).drafts).toHaveLength(2);
    fixture.destroy();
    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    const restored = refreshed.nativeElement.querySelector(`[aria-labelledby="day-${date(2)}"]`)!;
    expect(restored.querySelectorAll('form')).toHaveLength(3);
    expect(restored.querySelectorAll('[formControlName="hours"]')[0].value).toBe('');
    expect(restored.querySelectorAll('[formControlName="comment"]')[1].value).toBe('Hours to check later');
  });

  it('aggregates day and week issues, prioritizes errors and clears them when corrected', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.scope-status')).toBeNull();
    const tuesday = root.querySelector(`[aria-labelledby="day-${date(1)}"]`)!;
    const wednesday = root.querySelector(`[aria-labelledby="day-${date(2)}"]`)!;
    const unfinished = tuesday.querySelector('form')!;
    const invalid = wednesday.querySelector('form')!;
    setValue(unfinished, 'projectId', 'alpha');
    setValue(invalid, 'hours', '25');
    fixture.detectChanges();
    expect(tuesday.querySelector('.day-status.status-warning')).not.toBeNull();
    expect(wednesday.querySelector('.day-status.status-error')).not.toBeNull();
    expect(root.querySelector('.week-status.status-error [role="tooltip"]')!.textContent).toContain('2 rows need attention');
    expect(root.querySelector('.week-status button')!.getAttribute('tabindex')).toBe('-1');
    setValue(invalid, 'projectId', 'beta');
    setValue(invalid, 'activity', 'Meeting');
    setValue(invalid, 'hours', '0.5');
    fixture.detectChanges();
    expect(wednesday.querySelector('.day-status')).toBeNull();
    expect(root.querySelector('.week-status.status-warning')).not.toBeNull();
    setValue(unfinished, 'activity', 'Consulting');
    setValue(unfinished, 'hours', '2');
    fixture.detectChanges();
    expect(root.querySelector('.scope-status')).toBeNull();
  });

  it('includes inactive projects and scopes week indicators to the displayed week', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([
      ...seed, { ...seed[0], id: 'inactive', date: date(4), projectId: 'omega' },
      { ...seed[0], id: 'old-invalid', date: date(-7), hours: 25 },
    ]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.week-status.status-warning [role="tooltip"]')!.textContent).toContain('Inactive project');
    expect(root.querySelector(`[aria-labelledby="day-${date(4)}"] .day-status.status-warning`)).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[aria-label="Previous week"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.week-status.status-error [role="tooltip"]')!.textContent).toContain('cannot exceed 24 hours');
    expect(root.querySelectorAll('.day-status')).toHaveLength(1);
  });

  it.each(['jump', 'day', 'row'])('dismisses the %s date popup with Escape, outside click or focus leaving, without changes', (type) => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const trigger = root.querySelector<HTMLButtonElement>(type === 'jump' ? '#jump-date-button'
      : type === 'day' ? `#copy-day-${date(0)}` : '[aria-label="Move to another day"]')!;
    const original = localStorage.getItem(STORAGE_KEY);
    for (const dismissal of ['Escape', 'outside', 'focus']) {
      trigger.click();
      fixture.detectChanges();
      vi.runAllTimers();
      const popup = root.querySelector<HTMLElement>('.date-popup')!;
      expect(popup.getAttribute('role')).toBe('dialog');
      expect(popup.querySelector('button')).toBeNull();
      const input = popup.querySelector<HTMLInputElement>('input')!;
      expect(document.activeElement).toBe(input);
      if (dismissal === 'Escape') {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } else if (dismissal === 'outside') {
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      } else {
        root.querySelector<HTMLAnchorElement>('.brand')!.focus();
      }
      fixture.detectChanges();
      expect(root.querySelector('.date-popup')).toBeNull();
      expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
      if (dismissal === 'focus') {
        expect(document.activeElement).toBe(root.querySelector('.brand'));
      }
    }
  });

  it('moves an incomplete draft on date selection without a stale focusout restoring its old date', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const source = root.querySelector(`[aria-labelledby="day-${date(1)}"] form`)!;
    setValue(source, 'projectId', 'beta');
    fixture.detectChanges();
    source.querySelector<HTMLButtonElement>('[aria-label="Move to another day"]')!.click();
    fixture.detectChanges();
    const target = source.querySelector<HTMLInputElement>('input[type="date"]')!;
    target.value = date(2);
    target.dispatchEvent(new Event('input'));
    target.dispatchEvent(new Event('change'));
    source.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();
    const drafts = loadTimetable(localStorage).drafts;
    expect(drafts).toHaveLength(1);
    expect(drafts[0].entry.date).toBe(date(2));
    expect(drafts[0].values).toMatchObject({ date: date(2), projectId: 'beta', hours: null });
    expect(root.querySelectorAll(`[aria-labelledby="day-${date(1)}"] form`)).toHaveLength(1);
    expect(root.querySelectorAll(`[aria-labelledby="day-${date(2)}"] form`)).toHaveLength(2);
  });

  it.each([-26, -22])('jumps directly four weeks back to a weekday or empty weekend (%s), preserving drafts', (offset) => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    setValue(root.querySelector(`[aria-labelledby="day-${date(3)}"] form`)!, 'comment', 'Keep this draft');
    fixture.detectChanges();
    const before = loadTimetable(localStorage);
    root.querySelector<HTMLButtonElement>('[aria-label="Jump to date"]')!.click();
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    const panel = root.querySelector<HTMLElement>('#date-jump-panel')!;
    const input = panel.querySelector<HTMLInputElement>('input')!;
    expect(document.activeElement).toBe(input);
    input.value = date(offset);
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    const heading = root.querySelector<HTMLElement>(`#day-${date(offset)}`)!;
    expect(heading).not.toBeNull();
    expect(document.activeElement).toBe(heading);
    expect(root.querySelector(`[aria-labelledby="day-${date(offset)}"] .date-tile.selected`)).not.toBeNull();
    expect(root.querySelector('#date-jump-panel')).toBeNull();
    expect(root.querySelector('.week-nav span')!.textContent).toContain(monday.plus({ days: offset }).startOf('week').toFormat('d LLL'));
    expect(loadTimetable(localStorage)).toEqual(before);
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Back to this week')!.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>(`[aria-labelledby="day-${date(3)}"] [formControlName="comment"]`)!.value).toBe('Keep this draft');
  });

  it('keeps an invalid date jump open and restores focus on Escape without navigating', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const trigger = root.querySelector<HTMLButtonElement>('[aria-label="Jump to date"]')!;
    trigger.click();
    fixture.detectChanges();
    const panel = root.querySelector<HTMLElement>('#date-jump-panel')!;
    const input = panel.querySelector<HTMLInputElement>('input')!;
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')!.textContent).toBe('Choose a valid date.');
    expect(root.querySelector(`#day-${date(0)}`)).not.toBeNull();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('#date-jump-panel')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(savedEntries()).toEqual(seed);
  });

  it('uses compact saved, warning and error icons with details in tooltips', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('form .status-saved [aria-label="Saved"]')).not.toBeNull();
    const row = root.querySelector(`[aria-labelledby="day-${date(2)}"] form`)!;
    expect(row.querySelector('.status-indicator')).toBeNull();
    setValue(row, 'projectId', 'alpha');
    fixture.detectChanges();
    expect(row.querySelector('.status-warning')).not.toBeNull();
    expect(row.querySelector('[role="tooltip"]')!.textContent).toContain('Choose an activity.');
    expect(row.querySelector('.form-error')).toBeNull();
    setValue(row, 'activity', 'Meeting');
    setValue(row, 'hours', '25');
    fixture.detectChanges();
    expect(row.querySelector('.status-error')).not.toBeNull();
    expect(row.querySelector('[role="tooltip"]')!.textContent).toContain('cannot exceed 24 hours');
    expect(row.querySelector<HTMLButtonElement>('.status-indicator')!.tabIndex).toBe(-1);
    expect(savedEntries()).toEqual(seed);
    setValue(row, 'hours', '0.5');
    fixture.detectChanges();
    expect(row.querySelector('.status-saved')).not.toBeNull();
    expect(row.querySelector('[role="tooltip"]')!.textContent).toBe('Saved');
  });

  it('warns about inactive projects and exposes status by keyboard without adding Tab stops', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ ...seed[0], projectId: 'omega' }]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector('form')!;
    const project = row.querySelector<HTMLSelectElement>('select')!;
    const status = row.querySelector<HTMLButtonElement>('.status-warning .status-indicator')!;
    expect(row.querySelector('[role="tooltip"]')!.textContent).toContain('Inactive project');
    project.focus();
    project.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', altKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(status);
    expect(status.getAttribute('aria-describedby')).toBe(row.querySelector('[role="tooltip"]')!.id);
    status.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(project);
    setValue(row, 'projectId', 'alpha');
    fixture.detectChanges();
    expect(row.querySelector('.status-saved')).not.toBeNull();
    expect(row.querySelector('.status-warning')).toBeNull();
  });

  it.each(['row', 'day', 'week'])('copies a row locked by its %s without changing or unlocking the source', (scope) => {
    const locks = {
      rows: scope === 'row' ? ['existing'] : [],
      days: scope === 'day' ? [date(0)] : [],
      weeks: scope === 'week' ? [date(0)] : [],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ entries: seed, drafts: [], locks }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector('form')!;
    expect(row.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    expect(row.querySelector<HTMLButtonElement>('[aria-label="Move to another day"]')!.disabled).toBe(true);
    expect(row.querySelector<HTMLButtonElement>('[aria-label="Copy to another day"]')!.disabled).toBe(false);
    row.querySelector<HTMLButtonElement>('[aria-label="Copy to another day"]')!.click();
    fixture.detectChanges();
    const target = row.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(target.disabled).toBe(false);
    target.value = scope === 'week' ? date(7) : date(2);
    target.dispatchEvent(new Event('input'));
    target.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const state = loadTimetable(localStorage);
    expect(state.entries).toHaveLength(2);
    expect(state.entries[0]).toEqual(seed[0]);
    expect(state.entries[1]).toMatchObject({ date: target.value, hours: 4, projectId: 'alpha' });
    expect(state.entries[1].id).not.toBe(seed[0].id);
    expect(state.locks).toEqual(locks);
  });

  it('copies a whole locked day atomically with fresh unlocked IDs and preserves destination entries', () => {
    const originals: Entry[] = [
      ...seed, { ...seed[0], id: 'second', projectId: 'beta', hours: 2, comment: 'Planning' },
      { ...seed[0], id: 'destination', date: date(2), projectId: 'gamma', hours: 3 },
    ];
    const locks = { rows: ['existing'], days: [date(0)], weeks: [] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ entries: originals, drafts: [], locks }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    copyDayTo(fixture, 0, date(2));
    const state = loadTimetable(localStorage);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(state.entries.slice(0, 3)).toEqual(originals);
    expect(state.entries.slice(3).map(({ id, date: copiedDate, ...values }) => ({ ...values, date: copiedDate })))
      .toEqual(originals.slice(0, 2).map(({ id, ...values }) => ({ ...values, date: date(2) })));
    expect(new Set(state.entries.map((entry) => entry.id)).size).toBe(5);
    expect(state.locks).toEqual(locks);
    expect(state.drafts).toEqual([]);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.time-entry-allowance')).toHaveLength(2);
    expect(root.querySelector(`[data-date="${date(2)}"] .day-total strong`)!.textContent).toContain('9.17');
    fixture.destroy();
    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    expect(loadTimetable(localStorage)).toEqual(state);
    expect(refreshed.nativeElement.querySelectorAll('.time-entry-allowance')).toHaveLength(2);
  });

  it('copies current draft values once and retains incomplete or over-limit day copies as drafts', () => {
    const extra = { ...seed[0], id: 'second', hours: 6, comment: 'Six hours' };
    const unfinished = { ...seed[0], id: 'unfinished', projectId: '', activity: '', hours: 0 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: [...seed, extra, { ...seed[0], id: 'destination', date: date(2), hours: 22 }],
      drafts: [
        { entry: seed[0], values: { ...seed[0], hours: null, comment: 'Incomplete edit' } },
        { entry: unfinished, values: { ...unfinished, projectId: 'beta', hours: 2 } },
      ],
      locks: { rows: [], days: [], weeks: [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    copyDayTo(fixture, 0, date(2));
    const state = loadTimetable(localStorage);
    expect(state.entries).toHaveLength(3);
    expect(state.drafts).toHaveLength(5);
    const copies = state.drafts.filter((row) => row.entry.date === date(2));
    expect(copies).toHaveLength(3);
    expect(copies.map((row) => row.values)).toEqual(expect.arrayContaining([
      expect.objectContaining({ comment: 'Incomplete edit', hours: null, date: date(2) }),
      expect.objectContaining({ comment: 'Six hours', hours: 6, date: date(2) }),
      expect.objectContaining({ projectId: 'beta', activity: '', hours: 2, date: date(2) }),
    ]));
    expect(new Set(copies.map((row) => row.entry.id)).size).toBe(3);
    expect(state.entries.filter((row) => row.date === date(2)).reduce((sum, row) => sum + row.hours, 0)).toBe(22);
  });

  it.each(['day', 'week'])('rejects a whole-day copy to a locked %s without copying any rows', (scope) => {
    const target = scope === 'day' ? date(2) : date(7);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [],
      locks: { rows: [], days: scope === 'day' ? [target] : [], weeks: scope === 'week' ? [target] : [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const before = loadTimetable(localStorage);
    const panel = copyDayTo(fixture, 0, target);
    expect(panel.querySelector('[role="alert"]')!.textContent).toContain(`destination ${scope} is locked`);
    expect(panel.querySelector('input')!.value).toBe(target);
    expect(loadTimetable(localStorage)).toEqual(before);
  });

  it('rejects an empty or same-day destination and keeps the day-copy picker open', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    for (const target of ['', date(0)]) {
      const panel = copyDayTo(fixture, 0, target);
      expect(panel.isConnected).toBe(true);
      expect(panel.querySelector('[role="alert"]')!.textContent).toContain(target ? 'different day' : 'valid destination');
      expect(savedEntries()).toEqual(seed);
    }
  });

  it('opens whole-day copying from the day shortcut, not from row menus', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector('form')!;
    expect(row.querySelector('[aria-label="Copy whole day"]')).toBeNull();
    const hours = row.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    hours.focus();
    hours.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', altKey: true, shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    const panel = root.querySelector<HTMLElement>('.day-copy-panel')!;
    expect(panel.getAttribute('aria-label')).toBe('Copy Monday entries');
    expect(document.activeElement).toBe(panel.querySelector('input'));
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('.day-copy-panel')).toBeNull();
    expect(document.activeElement).toBe(root.querySelector(`#copy-day-${date(0)}`));
  });

  it('keeps whole-day copies atomic on storage failure and retries without duplicates', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...seed, { ...seed[0], id: 'second', hours: 2 }]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    const panel = copyDayTo(fixture, 0, date(2));
    expect(panel.querySelector('[role="alert"]')!.textContent).toContain('Could not save your changes');
    expect(panel.querySelector('input')!.value).toBe(date(2));
    expect(savedEntries()).toHaveLength(2);
    storage.mockRestore();
    panel.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    const state = loadTimetable(localStorage);
    expect(state.entries).toHaveLength(4);
    expect(new Set(state.entries.map((entry) => entry.id)).size).toBe(4);
    expect(state.drafts).toEqual([]);
  });

  it('displays two decimal hours without interrupting typing or treating decimals as minutes', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector('form')!;
    const hours = form.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    expect(hours.value).toBe('4.00');
    hours.value = '0.5';
    hours.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(hours.value).toBe('0.5');
    expect(savedEntries()[0].hours).toBe(0.5);
    hours.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(hours.value).toBe('0.50');
    expect(root.querySelector('.day-total strong')!.textContent).toContain('0.67');
    fixture.destroy();
    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    expect(refreshed.nativeElement.querySelector('[formControlName="hours"]').value).toBe('0.50');
  });

  it('keeps row actions out of Tab order and supports keyboard menu navigation', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector('form')!;
    const project = form.querySelector<HTMLSelectElement>('[formControlName="projectId"]')!;
    const trigger = form.querySelector<HTMLButtonElement>('[aria-label="Row actions"]')!;
    const menu = form.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.hidden).toBe(true);
    expect([...form.querySelectorAll<HTMLButtonElement>('.row-menu-anchor button, .status-cell button')].every((button) => button.tabIndex === -1)).toBe(true);
    project.focus();
    project.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    expect(menu.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move to another day');
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Copy to another day');
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Delete entry');
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move to another day');
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(project);
  });

  it('closes row actions on Tab or outside interaction without stealing focus', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector('form')!;
    const hours = form.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    const menu = form.querySelector<HTMLElement>('[role="menu"]')!;
    const open = () => {
      hours.focus();
      hours.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
      fixture.detectChanges();
      vi.runOnlyPendingTimers();
    };
    open();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    menu.dispatchEvent(tab);
    fixture.detectChanges();
    expect(menu.hidden).toBe(true);
    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(hours);
    open();
    const outside = root.querySelector<HTMLAnchorElement>('a')!;
    outside.focus();
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(outside);
  });

  it('keeps day/week actions out of row menus and locks a day using its own shortcut', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(2)}"] form`)!;
    const project = form.querySelector<HTMLSelectElement>('select')!;
    project.focus();
    const menu = form.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.querySelector('[aria-label="Lock day"]')).toBeNull();
    expect(menu.querySelector('[aria-label="Lock week"]')).toBeNull();
    expect(menu.textContent).toContain('Complete this row before locking.');
    expect(root.querySelector<HTMLButtonElement>(`#lock-day-${date(2)}`)!.tabIndex).toBe(-1);
    project.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', altKey: true, shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    expect(root.querySelector('[role="menu"]:not([hidden])')).toBeNull();
    expect(loadTimetable(localStorage).locks.days).toContain(date(2));
    const unlock = root.querySelector<HTMLButtonElement>(`#lock-day-${date(2)}`)!;
    expect(unlock.tabIndex).toBe(0);
    expect(document.activeElement).toBe(unlock);
    unlock.click();
    fixture.detectChanges();
    expect(loadTimetable(localStorage).locks.days).toEqual([]);
    expect(unlock.tabIndex).toBe(-1);
  });

  it('does not label unchanged entries or untouched blank rows as drafts', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed,
      drafts: [
        { entry: seed[0], values: { ...seed[0] } },
        { entry: { id: 'empty', date: date(2), projectId: '', activity: '', hours: 0, comment: '' },
          values: { date: date(2), projectId: '', activity: '', hours: null, comment: '' } },
      ],
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelectorAll('input, select').forEach((control) => {
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
    });
    fixture.detectChanges();
    expect(loadTimetable(localStorage).drafts).toHaveLength(0);
    expect(root.textContent).not.toContain('Draft saved');
    expect(root.querySelector('[aria-labelledby="day-' + date(0) + '"] [role="status"]')!.textContent).toBe('Saved');
  });

  it('starts blank, saves only complete entries and updates the same row without duplicates', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[aria-labelledby="day-${date(2)}"]`)!;
    const form = day.querySelector('form')!;
    expect(form.querySelector<HTMLSelectElement>('[formControlName="projectId"]')!.value).toBe('');
    expect(form.querySelector<HTMLSelectElement>('[formControlName="activity"]')!.value).toBe('');
    expect(form.querySelector<HTMLInputElement>('[formControlName="hours"]')!.value).toBe('');
    expect(root.querySelector('button[type="submit"]')).toBeNull();

    setValue(form, 'projectId', 'gamma');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(2);
    expect(day.querySelector('form')).toBe(form);
    setValue(form, 'activity', 'Consulting');
    expect(savedEntries()).toHaveLength(1);
    setValue(form, 'hours', '1');
    fixture.detectChanges();
    expect(savedEntries()).toContainEqual(expect.objectContaining({ date: date(2), projectId: 'gamma', activity: 'Consulting', hours: 1 }));
    expect(day.querySelectorAll('form')).toHaveLength(2);
    expect(day.querySelector('form')).toBe(form);
    setValue(form, 'comment', 'Customer meeting');
    setValue(form, 'hours', '2.5');
    fixture.detectChanges();
    expect(savedEntries()).toHaveLength(2);
    expect(savedEntries()[1]).toMatchObject({ hours: 2.5, comment: 'Customer meeting' });
    expect(day.querySelector('form')!.textContent).toContain('Saved');
  });

  it('saves valid rows and shows Saved without requiring blur or a button', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(2)}"] form`)!;
    setValue(form, 'projectId', 'alpha');
    setValue(form, 'activity', 'Meeting');
    const hours = form.querySelector<HTMLInputElement>('[formControlName="hours"]')!;
    hours.value = '2.5';
    hours.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(savedEntries()).toHaveLength(2);
    expect(savedEntries()[1].hours).toBe(2.5);
    expect(form.querySelector('[role="status"]')!.textContent).toBe('Saved');
    expect(loadTimetable(localStorage).drafts).toHaveLength(0);
  });

  it('reuses a cleared draft instead of adding a second empty entry row', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[aria-labelledby="day-${date(1)}"]`)!;
    const form = day.querySelector('form')!;
    const project = form.querySelector<HTMLSelectElement>('[formControlName="projectId"]')!;
    project.focus();
    setValue(form, 'projectId', 'alpha');
    fixture.detectChanges();
    expect(loadTimetable(localStorage).drafts).toHaveLength(1);
    setValue(form, 'projectId', '');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(1);
    expect(day.querySelector('form')).toBe(form);
    expect(document.activeElement).toBe(project);
    expect(form.textContent).toContain('Draft saved');

    setValue(form, 'projectId', 'alpha');
    setValue(form, 'activity', 'Meeting');
    setValue(form, 'hours', '2');
    fixture.detectChanges();
    expect(day.querySelectorAll('form')).toHaveLength(2);
    expect(day.querySelector('form')).toBe(form);
    expect(loadTimetable(localStorage).drafts).toHaveLength(0);
  });

  it('does not recreate a deleted draft when its old form loses focus', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[aria-labelledby="day-${date(1)}"]`)!;
    const form = day.querySelector('form')!;
    setValue(form, 'projectId', 'alpha');
    fixture.detectChanges();
    form.querySelector<HTMLButtonElement>('[aria-label="Delete draft"]')!.click();
    form.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();
    expect(loadTimetable(localStorage).drafts).toHaveLength(0);
    expect(day.querySelectorAll('form')).toHaveLength(1);
    expect(day.querySelector('form')).not.toBe(form);
    expect(day.textContent).toContain('New entry');
  });

  it('persists incomplete drafts across refreshes and week navigation without counting them', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(3)}"] form`)!;
    setValue(form, 'comment', 'Draft for Thursday');
    expect(loadTimetable(localStorage).drafts[0].values.comment).toBe('Draft for Thursday');
    root.querySelector<HTMLButtonElement>('[aria-label="Previous week"]')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[aria-label="Next week"]')!.click();
    fixture.detectChanges();
    const restored = root.querySelector<HTMLInputElement>(`[aria-labelledby="day-${date(3)}"] [formControlName="comment"]`)!;
    expect(restored.value).toBe('Draft for Thursday');
    expect(savedEntries()).toHaveLength(1);
    fixture.destroy();
    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    const refreshedRoot: HTMLElement = refreshed.nativeElement;
    expect(refreshedRoot.querySelectorAll(`[aria-labelledby="day-${date(3)}"] form`)).toHaveLength(2);
    expect(refreshedRoot.querySelector<HTMLInputElement>(`[aria-labelledby="day-${date(3)}"] [formControlName="comment"]`)!.value).toBe('Draft for Thursday');
    const message = refreshedRoot.querySelector(`[aria-labelledby="day-${date(3)}"] form [role="tooltip"]`)!.textContent;
    expect(message).toContain('Choose a project.');
    expect(message).toContain('Choose an activity.');
    expect(message).toContain('Enter hours greater than zero.');
    expect(message).not.toContain('date');
    expect(message).not.toContain('saved as a draft');
  });

  it('keeps entered values and previously saved totals after validation and storage failures, then retries', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    setValue(form, 'hours', '25');
    fixture.detectChanges();
    expect(form.textContent).toContain('cannot exceed 24 hours');
    expect(savedEntries()[0].hours).toBe(4);
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setValue(form, 'hours', '2');
    fixture.detectChanges();
    expect(form.textContent).toContain('Could not save your changes');
    expect(form.querySelector('.status-error [aria-label="Not saved"]')).not.toBeNull();
    expect(root.querySelector('.week-status.status-error [role="tooltip"]')!.textContent).toContain('Could not save your changes');
    expect(form.querySelector('[role="tooltip"]')!.textContent).toContain('Your input is kept on screen');
    expect(form.querySelector<HTMLInputElement>('[formControlName="hours"]')!.value).toBe('2');
    expect(savedEntries()[0].hours).toBe(4);
    storage.mockRestore();
    form.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();
    expect(savedEntries()[0].hours).toBe(2);
    expect(form.querySelector('[role="alert"]')).toBeNull();
    expect(form.querySelector('.status-saved')).not.toBeNull();
    expect(root.querySelector('.scope-status')).toBeNull();
  });

  it('autosaves project corrections and moves rows only through an explicit action', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ ...seed[0], projectId: 'omega' }]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    expect(form.textContent).toContain('Inactive project');
    setValue(form, 'projectId', 'beta');
    fixture.detectChanges();
    expect(savedEntries()[0].projectId).toBe('beta');
    expect(form.querySelector('option[value="omega"]')).toBeNull();
    expect(form.querySelector('input[type="date"]')).toBeNull();
    const move = form.querySelector<HTMLButtonElement>('[aria-label="Move to another day"]')!;
    move.click();
    fixture.detectChanges();
    const target = form.querySelector<HTMLInputElement>('input[type="date"]')!;
    target.value = date(2);
    target.dispatchEvent(new Event('input'));
    target.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(savedEntries()[0].date).toBe(date(2));
    expect(root.querySelectorAll(`[aria-labelledby="day-${date(2)}"] form`)).toHaveLength(2);
    expect(root.querySelector(`[data-allowance-date="${date(0)}"]`)).toBeNull();
    expect(root.querySelectorAll(`[data-allowance-date="${date(2)}"]`)).toHaveLength(1);
  });

  it('restores invalid hours after a refresh, flags them, and keeps last valid totals', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    setValue(form, 'hours', '25');
    fixture.detectChanges();
    expect(loadTimetable(localStorage).drafts[0].values.hours).toBe(25);
    fixture.destroy();
    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    const refreshedRoot: HTMLElement = refreshed.nativeElement;
    const restored = refreshedRoot.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    expect(restored.querySelector<HTMLInputElement>('[formControlName="hours"]')!.value).toBe('25.00');
    expect(restored.textContent).toContain('cannot exceed 24 hours');
    expect(restored.textContent).toContain('Draft saved');
    expect(savedEntries()[0].hours).toBe(4);
    setValue(restored, 'hours', '5');
    refreshed.detectChanges();
    expect(savedEntries()[0].hours).toBe(5);
    expect(loadTimetable(localStorage).drafts).toHaveLength(0);
  });

  it('copies a row with a new identity and retains over-limit copies as drafts', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const copy = () => {
      const form = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
      form.querySelector<HTMLButtonElement>('[aria-label="Copy to another day"]')!.click();
      fixture.detectChanges();
      const target = form.querySelector<HTMLInputElement>('input[type="date"]')!;
      target.value = date(0);
      target.dispatchEvent(new Event('input'));
      target.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    copy();
    expect(savedEntries()).toHaveLength(2);
    expect(new Set(savedEntries().map((entry) => entry.id)).size).toBe(2);
    for (let i = 0; i < 5; i++) {
      copy();
    }
    expect(savedEntries().reduce((sum, entry) => sum + entry.hours, 0)).toBe(20);
    expect(loadTimetable(localStorage).drafts).toHaveLength(2);
    expect(loadTimetable(localStorage).drafts[0].values.hours).toBe(4);
    expect(root.textContent).toContain('cannot exceed 24 hours');
  });

  it('persists inherited locks and preserves individual locks when parents are unlocked', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    row.querySelector<HTMLButtonElement>('[aria-label="Lock row"]')!.click();
    fixture.detectChanges();
    expect(row.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    expect(row.querySelector<HTMLButtonElement>('[aria-label="Delete entry"]')!.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[aria-label="Lock Monday"]')!.click();
    fixture.detectChanges();
    expect(root.querySelectorAll(`[aria-labelledby="day-${date(0)}"] form`)).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('[aria-label="Lock week"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLButtonElement>('[aria-label="Unlock Monday"]')!.disabled).toBe(true);
    fixture.destroy();

    const refreshed = TestBed.createComponent(App);
    refreshed.detectChanges();
    const refreshedRoot: HTMLElement = refreshed.nativeElement;
    expect(refreshedRoot.querySelector<HTMLButtonElement>('[aria-label="Unlock week"]')).not.toBeNull();
    expect(refreshedRoot.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    refreshedRoot.querySelector<HTMLButtonElement>('[aria-label="Unlock week"]')!.click();
    refreshed.detectChanges();
    expect(refreshedRoot.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    refreshedRoot.querySelector<HTMLButtonElement>('[aria-label="Unlock Monday"]')!.click();
    refreshed.detectChanges();
    const restored = refreshedRoot.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    expect(restored.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(true);
    restored.querySelector<HTMLButtonElement>('[aria-label="Unlock row"]')!.click();
    refreshed.detectChanges();
    expect(restored.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(false);
    expect(loadTimetable(localStorage).locks).toEqual({ rows: [], days: [], weeks: [] });
  });

  it.each(['day', 'week'])('rejects moves and copies into a locked %s without losing the source', (scope) => {
    const targetDate = scope === 'day' ? date(1) : date(7);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [],
      locks: { rows: [], days: scope === 'day' ? [targetDate] : [], weeks: scope === 'week' ? [date(7)] : [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector(`[aria-labelledby="day-${date(0)}"] form`)!;
    for (const action of ['Move', 'Copy']) {
      row.querySelector<HTMLButtonElement>(`[aria-label="${action} to another day"]`)!.click();
      fixture.detectChanges();
      const target = row.querySelector<HTMLInputElement>('input[type="date"]')!;
      target.value = targetDate;
      target.dispatchEvent(new Event('input'));
      target.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(row.querySelector('.transfer-panel [role="alert"]')!.textContent).toContain(`destination ${scope} is locked`);
      expect(row.querySelector('.status-error')).not.toBeNull();
      expect(savedEntries()).toEqual(seed);
    }
    row.querySelector<HTMLInputElement>('input[type="date"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(row.querySelector('.status-saved')).not.toBeNull();
  });

  it.each([
    { field: 'activity', invalid: '', valid: 'Meeting' },
    { field: 'hours', invalid: '25', valid: '4' },
  ])('blocks row/day/week locks for an invalid $field until corrected', ({ field, invalid, valid }) => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const day = root.querySelector(`[aria-labelledby="day-${date(0)}"]`)!;
    const row = day.querySelector('form')!;
    const blank = day.querySelectorAll('form')[1];
    expect(blank.querySelector<HTMLButtonElement>('[aria-label="Lock row"]')!.disabled).toBe(true);

    setValue(row, field, invalid);
    fixture.detectChanges();
    const buttons = [
      row.querySelector<HTMLButtonElement>('[aria-label="Lock row"]')!,
      root.querySelector<HTMLButtonElement>('[aria-label="Lock Monday"]')!,
      root.querySelector<HTMLButtonElement>('[aria-label="Lock week"]')!,
    ];
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      expect(button.dataset['tooltip']).toContain('drafts');
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
    expect(loadTimetable(localStorage).locks).toEqual({ rows: [], days: [], weeks: [] });
    expect(root.querySelector<HTMLButtonElement>('[aria-label="Lock Tuesday"]')!.disabled).toBe(false);
    expect(savedEntries()[0].hours).toBe(4);

    setValue(row, field, valid);
    fixture.detectChanges();
    expect(buttons.every((button) => !button.disabled)).toBe(true);
    buttons[2].click();
    fixture.detectChanges();
    const unlock = root.querySelector<HTMLButtonElement>('[aria-label="Unlock week"]')!;
    expect(unlock.disabled).toBe(false);
    unlock.click();
    fixture.detectChanges();
    expect(loadTimetable(localStorage).locks.weeks).toEqual([]);
    expect(row.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(false);
  });

  it.each([
    { projectId: 'omega', hours: 4, correction: 'projectId', value: 'alpha', reason: 'active project' },
    { projectId: 'alpha', hours: 25, correction: 'hours', value: '4', reason: 'invalid entries' },
  ])('blocks locking saved entries with $reason until corrected', ({ projectId, hours, correction, value, reason }) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ ...seed[0], projectId, hours }]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const buttons = [
      root.querySelector<HTMLButtonElement>('[aria-label="Lock row"]')!,
      root.querySelector<HTMLButtonElement>('[aria-label="Lock Monday"]')!,
      root.querySelector<HTMLButtonElement>('[aria-label="Lock week"]')!,
    ];
    expect(buttons.every((button) => button.disabled && button.dataset['tooltip']?.includes(reason))).toBe(true);
    setValue(root.querySelector('form')!, correction, value);
    fixture.detectChanges();
    expect(buttons.every((button) => !button.disabled)).toBe(true);
  });

  it('allows unlocking previously locked invalid rows', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: [{ ...seed[0], projectId: 'omega' }], drafts: [],
      locks: { rows: ['existing'], days: [], weeks: [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const unlock = root.querySelector<HTMLButtonElement>('[aria-label="Unlock row"]')!;
    expect(unlock.disabled).toBe(false);
    unlock.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('[formControlName="hours"]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[aria-label="Lock row"]')!.disabled).toBe(true);
  });

  function desktopFocus(): void {
    vi.useFakeTimers();
    vi.setSystemTime(monday.plus({ days: 2, hours: 12 }).toMillis());
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  }

  it.each([
    { projectId: '', activity: 'Meeting', hours: 2, field: 'project' },
    { projectId: 'alpha', activity: '', hours: 2, field: 'activity' },
    { projectId: 'alpha', activity: 'Meeting', hours: 25, field: 'hours' },
  ])('focuses the first editable draft at its $field field, skipping locked drafts', (values) => {
    desktopFocus();
    const locked = { id: 'locked-draft', date: date(0), projectId: '', activity: '', hours: 0, comment: '' };
    const editable = { ...locked, id: 'editable-draft', date: date(1) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed,
      drafts: [
        { entry: locked, values: { ...locked, hours: 0 } },
        { entry: editable, values: { date: date(1), projectId: values.projectId, activity: values.activity, hours: values.hours, comment: '' } },
      ],
      locks: { rows: ['locked-draft'], days: [], weeks: [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    expect(document.activeElement?.id).toBe(`${values.field}-editable-draft`);
  });

  it('focuses today’s blank row rather than an earlier day missing hours', () => {
    desktopFocus();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    vi.runOnlyPendingTimers();
    const project = root.querySelector(`[aria-labelledby="day-${date(2)}"] select[formControlName="projectId"]`);
    expect(document.activeElement).toBe(project);
  });

  it('shows and focuses today’s blank row on weekends too', () => {
    desktopFocus();
    vi.setSystemTime(monday.plus({ days: 6, hours: 12 }).toMillis());
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    const root: HTMLElement = fixture.nativeElement;
    const project = root.querySelector(`[aria-labelledby="day-${date(6)}"] select[formControlName="projectId"]`);
    expect(project).not.toBeNull();
    expect(document.activeElement).toBe(project);
  });

  it.each(['day', 'week'])('focuses the unlock control when today is locked by its %s', (scope) => {
    desktopFocus();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries: seed, drafts: [],
      locks: { rows: [], days: scope === 'day' ? [date(2)] : [], weeks: scope === 'week' ? [date(0)] : [] },
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    expect(document.activeElement?.id).toBe(scope === 'day' ? `lock-day-${date(2)}` : 'lock-week');
  });

  it('does not steal focus after the user starts interacting', () => {
    desktopFocus();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const navigation = root.querySelector<HTMLButtonElement>('[aria-label="Previous week"]')!;
    navigation.focus();
    vi.runOnlyPendingTimers();
    expect(document.activeElement).toBe(navigation);
  });

  it('does not automatically focus a form on mobile', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    vi.runOnlyPendingTimers();
    expect(document.activeElement).toBe(document.body);
  });
});
