import { DateTime } from 'luxon';

export interface Project {
  id: string;
  name: string;
  customer: string;
  active: boolean;
}

export interface Entry {
  id: string;
  date: string;
  projectId: string;
  activity: string;
  hours: number;
  comment: string;
}

export type EntryDraft = Omit<Entry, 'id' | 'hours'> & { hours: number | null };

export interface SavedDraft {
  entry: Entry;
  values: EntryDraft;
}

export interface TimetableState {
  entries: Entry[];
  drafts: SavedDraft[];
  locks: TimetableLocks;
}

export interface TimetableLocks {
  rows: string[];
  days: string[];
  weeks: string[];
}

export const PROJECTS: Project[] = [
  { id: 'alpha', name: 'Alpha – Intranet Relaunch', customer: 'Contoso AG', active: true },
  { id: 'beta', name: 'Beta – CRM Integration', customer: 'Fabrikam Ltd', active: true },
  { id: 'gamma', name: 'Gamma – Cloud Migration', customer: 'Northwind', active: true },
  { id: 'delta', name: 'Delta – Data Platform', customer: 'Tailwind Traders', active: true },
  { id: 'training', name: 'Internal – Training', customer: 'isolutions', active: true },
  { id: 'admin', name: 'Internal – Administration', customer: 'isolutions', active: true },
  { id: 'omega', name: 'Omega – Legacy Support', customer: 'Adventure Works', active: false },
];

export const ACTIVITIES = [
  'Development', 'Meeting', 'Consulting', 'Requirements Engineering',
  'Testing', 'Project Management', 'Travel',
];

export const STORAGE_KEY = 'weekwell.entries.v1';
export const TIME_ENTRY_HOURS = 10 / 60;

export function timeEntryAllowances(entries: readonly Entry[]): Entry[] {
  return [...new Set(entries.map((entry) => entry.date))].map((date) => ({
    id: `time-entry:${date}`, date, projectId: 'admin', activity: 'Time entry',
    hours: TIME_ENTRY_HOURS, comment: 'Automatic daily allowance: 10 minutes for entering time.',
  }));
}

export function newEntryId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('');
}

export function seedEntries(now: DateTime = DateTime.local()): Entry[] {
  const monday = now.startOf('week');
  const entries: Entry[] = [];
  const add = (date: DateTime, projectId: string, activity: string, hours: number) => {
    entries.push({ id: newEntryId(), date: date.toISODate()!, projectId, activity, hours, comment: '' });
  };

  for (let week = 3; week >= 1; week--) {
    for (let day = 0; day < 5; day++) {
      const date = monday.minus({ weeks: week }).plus({ days: day });
      add(date, ['alpha', 'beta', 'gamma', 'delta', 'training'][day], 'Development', 4.4);
      add(date, ['beta', 'gamma', 'delta', 'alpha', 'admin'][day], 'Meeting', 4);
    }
  }

  add(monday, 'alpha', 'Development', 4.4);
  add(monday, 'gamma', 'Consulting', 4);
  add(monday.plus({ days: 1 }), 'alpha', 'Meeting', 4);
  add(monday.plus({ days: 1 }), 'omega', 'Development', 6);
  return entries;
}

export function validateEntry(entry: Entry, entries: Entry[]): string | null {
  if (!DateTime.fromISO(entry.date).isValid || DateTime.fromISO(entry.date).toISODate() !== entry.date) {
    return 'Choose a valid date.';
  }
  const project = PROJECTS.find((item) => item.id === entry.projectId);
  const previous = entries.find((item) => item.id === entry.id);
  if (!project || (!project.active && previous?.projectId !== project.id)) {
    return 'Choose an active project.';
  }
  if (!ACTIVITIES.includes(entry.activity)) {
    return 'Choose an activity.';
  }
  if (!Number.isFinite(entry.hours) || entry.hours <= 0) {
    return 'Hours must be greater than zero.';
  }
  const otherHours = entries
    .filter((item) => item.date === entry.date && item.id !== entry.id)
    .reduce((sum, item) => sum + item.hours, 0);
  if (otherHours + entry.hours > 24 - TIME_ENTRY_HOURS) {
    return `A day cannot exceed 24 hours, including the automatic 10-minute time-entry allowance. ${formatHours(otherHours)} h already logged on this date.`;
  }
  return null;
}

export function formatHours(value: number): string {
  return value.toFixed(2);
}

export function entryIssueKind(values: EntryDraft, validation: string | null): 'warning' | 'error' | null {
  const incomplete = !values.date || !values.projectId || !values.activity || values.hours === null;
  const invalidHours = values.hours !== null && (!Number.isFinite(values.hours) || values.hours <= 0 || values.hours > 24);
  if (invalidHours || validation && !incomplete && validation !== 'Choose an active project.') {
    return 'error';
  }
  return validation || PROJECTS.some((project) => project.id === values.projectId && !project.active)
    ? 'warning' : null;
}

export function loadEntries(storage: Storage): Entry[] {
  return loadTimetable(storage).entries;
}

export function loadTimetable(storage: Storage): TimetableState {
  const stored = storage.getItem(STORAGE_KEY);
  if (stored === null) {
    const entries = seedEntries();
    storage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return { entries, drafts: [], locks: { rows: [], days: [], weeks: [] } };
  }
  const parsed: unknown = JSON.parse(stored);
  if (Array.isArray(parsed) && parsed.every(isEntry)) {
    return { entries: parsed, drafts: [], locks: { rows: [], days: [], weeks: [] } };
  }
  if (typeof parsed === 'object' && parsed !== null && 'entries' in parsed && 'drafts' in parsed
    && Array.isArray(parsed.entries) && parsed.entries.every(isEntry)
    && Array.isArray(parsed.drafts) && parsed.drafts.every(isSavedDraft)) {
    const entries: Entry[] = parsed.entries;
    const drafts: SavedDraft[] = parsed.drafts;
    const locks = 'locks' in parsed ? parsed.locks : { rows: [], days: [], weeks: [] };
    if (!isLocks(locks)) {
      throw new Error('Saved locks are not in the expected format.');
    }
    return { entries, drafts: drafts.filter((draft) => draftHasChanges(draft, entries) || locks.rows.includes(draft.entry.id)), locks };
  }
  throw new Error('Saved entries or drafts are not in the expected format.');
}

function isLocks(value: unknown): value is TimetableLocks {
  return typeof value === 'object' && value !== null
    && 'rows' in value && Array.isArray(value.rows) && value.rows.every((id: unknown) => typeof id === 'string')
    && 'days' in value && Array.isArray(value.days) && value.days.every((id: unknown) => typeof id === 'string')
    && 'weeks' in value && Array.isArray(value.weeks) && value.weeks.every((id: unknown) => typeof id === 'string');
}

function draftHasChanges(draft: SavedDraft, entries: Entry[]): boolean {
  const saved = entries.find((entry) => entry.id === draft.entry.id);
  const baseline: EntryDraft = saved ?? {
    date: draft.entry.date, projectId: '', activity: '', hours: null, comment: '',
  };
  const values = draft.values;
  return values.date !== baseline.date || values.projectId !== baseline.projectId
    || values.activity !== baseline.activity || values.hours !== baseline.hours || values.comment !== baseline.comment;
}

function isSavedDraft(value: unknown): value is SavedDraft {
  if (typeof value !== 'object' || value === null || !('entry' in value) || !('values' in value) || !isEntry(value.entry)) {
    return false;
  }
  const draft = value.values;
  return typeof draft === 'object' && draft !== null
    && 'hours' in draft && (draft.hours === null || typeof draft.hours === 'number' && Number.isFinite(draft.hours))
    && isEntry({ ...draft, id: value.entry.id, hours: 0 });
}

function isEntry(value: unknown): value is Entry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return typeof entry['id'] === 'string' && typeof entry['date'] === 'string'
    && typeof entry['projectId'] === 'string' && typeof entry['activity'] === 'string'
    && typeof entry['hours'] === 'number' && Number.isFinite(entry['hours'])
    && typeof entry['comment'] === 'string';
}
