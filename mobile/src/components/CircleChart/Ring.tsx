import React from 'react';
import { G } from 'react-native-svg';
import { Segment } from './Segment';
import { daysInMonth, startAngleForDay, segmentAngle } from '../../utils/dateUtils';

const GAP_DEGREES = 1.5;
const STROKE_WIDTH = 18;
const TODAY_EXTRA_WIDTH = 2;

interface RingProps {
  cx: number;
  cy: number;
  r: number;
  color: string;
  habitType: 'binary' | 'quantified';
  goal?: number;
  completions: Record<string, number>; // dateStr -> value for this habit
  year: number;
  month: number;
  onTodayPress: () => void;
}

export function Ring({ cx, cy, r, color, habitType, goal, completions, year, month, onTodayPress }: RingProps) {
  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDay = now.getDate();
  const days = daysInMonth(year, month);
  const segAngle = segmentAngle(year, month);
  const isCurrentMonth = year === todayYear && month === todayMonth;

  return (
    <G>
      {Array.from({ length: days }, (_, i) => {
        const day = i + 1;
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const value = completions[dateStr] ?? 0;
        const startAngle = startAngleForDay(i, year, month);
        const endAngle = startAngle + segAngle - GAP_DEGREES;

        const isToday = isCurrentMonth && day === todayDay;
        const isFuture = isCurrentMonth && day > todayDay;

        let opacity: number;
        if (isFuture) {
          opacity = 0.08;
        } else if (habitType === 'binary') {
          opacity = value >= 1 ? 1.0 : 0.2;
        } else {
          const pct = goal && goal > 0 ? Math.min(value / goal, 1) : 0;
          opacity = pct > 0 ? Math.max(pct, 0.2) : 0.2;
        }

        return (
          <Segment
            key={day}
            cx={cx}
            cy={cy}
            r={r}
            startAngle={startAngle}
            endAngle={endAngle}
            color={color}
            opacity={opacity}
            strokeWidth={isToday ? STROKE_WIDTH + TODAY_EXTRA_WIDTH : STROKE_WIDTH}
            onPress={isToday ? onTodayPress : undefined}
          />
        );
      })}
    </G>
  );
}
