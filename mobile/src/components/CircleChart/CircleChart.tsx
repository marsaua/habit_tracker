import React from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { Ring } from './Ring';
import { Habit, CompletionMap } from '../../types';

const BASE_RADIUS = 60;
const RADIUS_STEP = 28;

interface CircleChartProps {
  habits: Habit[];
  completions: CompletionMap;
  year: number;
  month: number;
  onHabitTodayPress: (habitId: string) => void;
}

export function CircleChart({ habits, completions, year, month, onHabitTodayPress }: CircleChartProps) {
  const today = React.useMemo(() => new Date(), []);  // stable reference per mount
  const sorted = [...habits].sort((a, b) => a.ring_order - b.ring_order);
  const maxRadius = BASE_RADIUS + RADIUS_STEP * Math.max(sorted.length - 1, 0) + 30;
  const size = maxRadius * 2 + 40;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <View>
      <Svg width={size} height={size}>
        {sorted.map((habit, idx) => (
          <Ring
            key={habit.id}
            cx={cx}
            cy={cy}
            r={BASE_RADIUS + idx * RADIUS_STEP}
            color={habit.color}
            habitType={habit.type}
            goal={habit.goal}
            completions={completions[habit.id] ?? {}}
            year={year}
            month={month}
            onTodayPress={() => onHabitTodayPress(habit.id)}
            todayDate={today}
          />
        ))}
      </Svg>
    </View>
  );
}
