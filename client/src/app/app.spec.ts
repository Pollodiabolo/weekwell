import { DateTime } from 'luxon';
import { describe, expect, it, vi } from 'vitest';
import { Entry, loadEntries, seedEntries, STORAGE_KEY, validateEntry } from './timetable';

describe('time entries', () => {
  const date = '2026-12-15';
  const entry: Entry = { id: 'one', date, projectId: 'alpha', activity: 'Meeting', hours: 4, comment: '' };

  it('seeds three complete weeks and the current week with the inactive-project mistake', () => {
    const seed = seedEntries(DateTime.fromISO('2026-12-16'));
    for (let week = 1; week <= 3; week++) {
      for (let day = 0; day < 5; day++) {
        const iso = DateTime.fromISO('2026-12-14').minus({ weeks: week }).plus({ days: day }).toISODate();
        const entries = seed.filter((item) => item.date === iso);
        expect(entries.length).toBeGreaterThanOrEqual(2);
        expect(entries.reduce((sum, item) => sum + item.hours, 0)).toBeCloseTo(8.4);
      }
    }
    expect(seed.filter((item) => item.date === '2026-12-14').reduce((sum, item) => sum + item.hours, 0)).toBeCloseTo(8.4);
    expect(seed.filter((item) => item.date === date).reduce((sum, item) => sum + item.hours, 0)).toBe(10);
    expect(seed.find((item) => item.date === date && item.projectId === 'omega')?.hours).toBe(6);
  });

  it('enforces positive hours and the daily maximum, including edits and date changes', () => {
    expect(validateEntry({ ...entry, hours: 0 }, [])).toContain('greater than zero');
    expect(validateEntry({ ...entry, hours: 0.0001 }, [])).toBeNull();
    expect(validateEntry({ ...entry, id: 'two', hours: 20 }, [entry])).toBeNull();
    expect(validateEntry({ ...entry, id: 'two', hours: 20.01 }, [entry])).toContain('24 hours');
    expect(validateEntry({ ...entry, hours: 24 }, [entry])).toBeNull();
    expect(validateEntry({ ...entry, date: '2026-12-16', hours: 21 }, [{ ...entry, id: 'other', date: '2026-12-16' }])).toContain('24 hours');
  });

  it('allows existing inactive entries to be corrected but not newly assigned', () => {
    const inactive = { ...entry, projectId: 'omega' };
    expect(validateEntry(inactive, [])).toContain('active project');
    expect(validateEntry(inactive, [inactive])).toBeNull();
    expect(validateEntry({ ...inactive, projectId: 'beta' }, [inactive])).toBeNull();
    expect(validateEntry(inactive, [entry])).toContain('active project');
  });

  it('keeps saved data and reports corrupt or unavailable storage', () => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry]));
    expect(loadEntries(localStorage)).toEqual([entry]);
    localStorage.setItem(STORAGE_KEY, '{');
    expect(() => loadEntries(localStorage)).toThrow();
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    expect(() => loadEntries(localStorage)).toThrow('Storage unavailable');
    getItem.mockRestore();
    localStorage.clear();
  });
});
