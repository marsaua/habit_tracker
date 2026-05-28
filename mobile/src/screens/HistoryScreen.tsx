// mobile/src/screens/HistoryScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { getMonthCompletions } from '../api/completions';
import { CircleChart } from '../components/CircleChart/CircleChart';
import { CompletionMap } from '../types';

const MONTH_NAMES = ['January','February','March','April','May','June',
  'July','August','September','October','November','December'];

export function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits } = useAppStore();
  const now = new Date();
  // Start one month back from current month
  const initMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
  const initYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const [month, setMonth] = useState(initMonth);
  const [year, setYear] = useState(initYear);
  const [completions, setCompletions] = useState<CompletionMap>({});
  const [loading, setLoading] = useState(true);

  const loadMonth = useCallback(async (y: number, m: number) => {
    if (!token) return;
    setLoading(true);
    try {
      const map = await getMonthCompletions(token, y, m);
      setCompletions(map);
    } catch (e: any) {
      Alert.alert('Failed to load history', e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadMonth(year, month); }, [year, month, loadMonth]);

  function prevMonth() {
    if (month === 0) { setMonth(11); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  }

  function nextMonth() {
    const realNow = new Date(); // fresh date at call time to avoid stale midnight bug
    if (year === realNow.getFullYear() && month === realNow.getMonth()) return;
    if (month === 11) { setMonth(0); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  }

  const isCurrent = (() => {
    const realNow = new Date();
    return year === realNow.getFullYear() && month === realNow.getMonth();
  })();

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.nav}>
        <TouchableOpacity onPress={prevMonth} style={s.navBtn}>
          <Text style={s.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={s.monthLabel}>{MONTH_NAMES[month]} {year}</Text>
        <TouchableOpacity onPress={nextMonth} style={s.navBtn} disabled={isCurrent}>
          <Text style={[s.navText, isCurrent && { color: '#333' }]}>›</Text>
        </TouchableOpacity>
      </View>
      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} color="#6C63FF" size="large" />
      ) : (
        <View style={s.chartWrap}>
          <CircleChart
            habits={habits}
            completions={completions}
            year={year}
            month={month}
            onHabitTodayPress={() => {}}
          />
          <Text style={s.hint}>Past months — read only</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', alignItems: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 24, width: '100%' },
  navBtn: { padding: 12 },
  navText: { color: '#fff', fontSize: 28, fontWeight: '300' },
  monthLabel: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center' },
  chartWrap: { alignItems: 'center', marginTop: 8 },
  hint: { color: '#555', fontSize: 12, marginTop: 16 },
});
