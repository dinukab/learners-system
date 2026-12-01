import { addDays, utcToZoned, weekdayOf, zonedToUtc } from './zoned-time';

describe('zoned time', () => {
  it('converts Colombo school time (+05:30) to UTC and back', () => {
    const utc = zonedToUtc('2026-12-01', 8 * 60, 'Asia/Colombo');
    expect(utc.toISOString()).toBe('2026-12-01T02:30:00.000Z');
    expect(utcToZoned(utc, 'Asia/Colombo')).toEqual({ date: '2026-12-01', weekday: 2, minuteOfDay: 480 });
  });

  it('handles the date boundary', () => {
    const utc = zonedToUtc('2026-12-01', 2 * 60, 'Asia/Colombo');
    expect(utc.toISOString()).toBe('2026-11-30T20:30:00.000Z');
  });

  it('handles DST zones', () => {
    // 1 July 2026 09:00 in London (BST, +01:00).
    expect(zonedToUtc('2026-07-01', 540, 'Europe/London').toISOString()).toBe('2026-07-01T08:00:00.000Z');
  });

  it('date helpers', () => {
    expect(weekdayOf('2026-12-06')).toBe(0);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
