// mobile/src/components/HabitLegend.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Habit } from '../types';

interface Props {
  habits: Habit[];
  completions: Record<string, number>; // habitId -> today's value
}

export function HabitLegend({ habits, completions }: Props) {
  return (
    <View style={s.container}>
      {habits.map((h) => {
        const value = completions[h.id] ?? 0;
        const done = h.type === 'binary' ? value >= 1 : h.goal ? value >= h.goal : false;
        const label = h.type === 'binary'
          ? (done ? 'Done' : 'Pending')
          : `${value}${h.unit ? ` ${h.unit}` : ''}${h.goal ? ` / ${h.goal}` : ''}`;
        return (
          <View key={h.id} style={s.row}>
            <View style={[s.dot, { backgroundColor: h.color }]} />
            <Text style={s.name}>{h.name}</Text>
            <Text style={[s.status, done && s.done]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  container: { paddingHorizontal: 24, paddingTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, marginRight: 10 },
  name: { color: '#fff', fontSize: 14, flex: 1 },
  status: { color: '#888', fontSize: 13 },
  done: { color: '#4ade80' },
});
