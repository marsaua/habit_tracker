import {
  daysInMonth,
  segmentAngle,
  dayIndex,
  startAngleForDay,
} from '../../src/utils/dateUtils';

describe('daysInMonth', () => {
  it('returns 31 for January', () => expect(daysInMonth(2026, 0)).toBe(31));
  it('returns 28 for February non-leap', () => expect(daysInMonth(2025, 1)).toBe(28));
  it('returns 29 for February leap year', () => expect(daysInMonth(2024, 1)).toBe(29));
  it('returns 30 for April', () => expect(daysInMonth(2026, 3)).toBe(30));
  it('returns 31 for May', () => expect(daysInMonth(2026, 4)).toBe(31));
});

describe('segmentAngle', () => {
  it('divides 360 by days in month', () => {
    expect(segmentAngle(2026, 4)).toBeCloseTo(360 / 31, 5); // May
    expect(segmentAngle(2026, 3)).toBeCloseTo(360 / 30, 5); // April
  });
});

describe('dayIndex', () => {
  it('returns 0 for the 1st', () => {
    expect(dayIndex(new Date('2026-05-01'))).toBe(0);
  });
  it('returns 27 for the 28th', () => {
    expect(dayIndex(new Date('2026-05-28'))).toBe(27);
  });
});

describe('startAngleForDay', () => {
  it('day 0 starts at -90 (12 o clock)', () => {
    expect(startAngleForDay(0, 2026, 4)).toBeCloseTo(-90, 5);
  });
  it('day 1 starts at -90 + segmentAngle', () => {
    const angle = segmentAngle(2026, 4);
    expect(startAngleForDay(1, 2026, 4)).toBeCloseTo(-90 + angle, 5);
  });
});
