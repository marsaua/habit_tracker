// mobile/src/screens/HomeScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  ActivityIndicator, Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { getHabits } from '../api/habits';
import { logCompletion, getMonthCompletions } from '../api/completions';
import { CircleChart } from '../components/CircleChart/CircleChart';
import { HabitLegend } from '../components/HabitLegend';
import { LogValueSheet } from '../components/LogValueSheet';
import { Habit } from '../types';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits, completions, viewYear, viewMonth, setHabits, setCompletions, upsertCompletion } = useAppStore();
  const [loading, setLoading] = useState(true);
  const [activeHabit, setActiveHabit] = useState<Habit | null>(null);
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

  const todayCompletions: Record<string, number> = {};
  for (const h of habits) {
    todayCompletions[h.id] = completions[h.id]?.[todayStr] ?? 0;
  }

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [{ habits: fetchedHabits }, fetchedCompletions] = await Promise.all([
        getHabits(token),
        getMonthCompletions(token, viewYear, viewMonth),
      ]);
      setHabits(fetchedHabits);
      setCompletions(fetchedCompletions);
    } catch (e: any) {
      Alert.alert('Failed to load', e.message);
    } finally {
      setLoading(false);
    }
  }, [token, viewYear, viewMonth]);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleHabitPress(habitId: string) {
    const habit = habits.find(h => h.id === habitId);
    if (!habit) return;
    if (habit.type === 'binary') {
      const currentVal = todayCompletions[habitId] ?? 0;
      const newVal = currentVal >= 1 ? 0 : 1;
      upsertCompletion(habitId, todayStr, newVal);
      try {
        await logCompletion(token!, { habit_id: habitId, date: todayStr, value: newVal });
      } catch {
        upsertCompletion(habitId, todayStr, currentVal); // rollback optimistic update
      }
    } else {
      setActiveHabit(habit);
    }
  }

  async function handleQuantifiedLog(value: number) {
    if (!activeHabit || !token) return;
    const prevValue = todayCompletions[activeHabit.id] ?? 0;
    upsertCompletion(activeHabit.id, todayStr, value);
    try {
      await logCompletion(token!, { habit_id: activeHabit.id, date: todayStr, value });
    } catch {
      upsertCompletion(activeHabit.id, todayStr, prevValue); // rollback
    }
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <Text style={s.header}>
        {MONTH_NAMES[viewMonth]} {viewYear}
        {'  '}<Text style={s.today}>· {today.getDate()} ·</Text>
      </Text>
      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} color="#6C63FF" size="large" />
      ) : (
        <ScrollView contentContainerStyle={s.scroll}>
          <View style={s.chartWrap}>
            <CircleChart
              habits={habits}
              completions={completions}
              year={viewYear}
              month={viewMonth}
              onHabitTodayPress={handleHabitPress}
            />
          </View>
          <HabitLegend habits={habits} completions={todayCompletions} />
        </ScrollView>
      )}
      <LogValueSheet
        habit={activeHabit}
        currentValue={activeHabit ? (todayCompletions[activeHabit.id] ?? 0) : 0}
        onConfirm={handleQuantifiedLog}
        onClose={() => setActiveHabit(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d' },
  header: { color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center', paddingVertical: 16 },
  today: { color: '#6C63FF' },
  scroll: { alignItems: 'center', paddingBottom: 32 },
  chartWrap: { marginVertical: 16 },
});
