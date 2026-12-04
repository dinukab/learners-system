import { describe, expect, it } from 'vitest';
import { formatDay, formatLkr, formatWhen, isoWeek } from './format';

describe('notification formatting', () => {
  it('shows times in the school time zone', () => {
    // 03:30 UTC = 09:00 in Colombo
    expect(formatWhen(new Date('2026-01-05T03:30:00Z'), 'Asia/Colombo')).toBe('Mon 5 Jan, 9:00 am');
    expect(formatWhen(new Date('2026-01-05T09:00:00Z'), 'Asia/Colombo')).toBe('Mon 5 Jan, 2:30 pm');
  });

  it('formats dates and money', () => {
    expect(formatDay('2026-11-28')).toBe('Sat 28 Nov 2026');
    expect(formatLkr(4_500_050)).toBe('Rs 45,000.50');
  });

  it('labels ISO weeks', () => {
    expect(isoWeek('2026-12-02')).toBe('2026-W49');
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
  });
});
