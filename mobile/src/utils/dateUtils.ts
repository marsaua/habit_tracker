export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function segmentAngle(year: number, month: number): number {
  return 360 / daysInMonth(year, month);
}

export function dayIndex(date: Date): number {
  return date.getDate() - 1;
}

export function startAngleForDay(index: number, year: number, month: number): number {
  return -90 + index * segmentAngle(year, month);
}
