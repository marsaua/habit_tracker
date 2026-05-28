export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

const _segmentAngleCache = new Map<string, number>();

export function segmentAngle(year: number, month: number): number {
  const key = `${year}-${month}`;
  if (!_segmentAngleCache.has(key)) {
    _segmentAngleCache.set(key, 360 / daysInMonth(year, month));
  }
  return _segmentAngleCache.get(key)!;
}

export function dayIndex(date: Date): number {
  return date.getDate() - 1;
}

export function startAngleForDay(index: number, year: number, month: number): number {
  return -90 + index * segmentAngle(year, month);
}
