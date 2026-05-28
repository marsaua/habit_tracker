// mobile/src/screens/HabitsScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, StyleSheet,
  Alert, Modal, ScrollView, Switch
} from 'react-native';
import DraggableFlatList, { RenderItemParams } from 'react-native-draggable-flatlist';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { createHabit, updateHabit, deleteHabit, getHabits } from '../api/habits';
import { Habit } from '../types';

const COLORS = ['#6C63FF','#FF6584','#43BCCD','#F9C74F','#90BE6D','#F8961E','#277DA1'];

function HabitForm({ initial, onSave, onCancel }: {
  initial?: Partial<Habit>;
  onSave: (data: Omit<Habit, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [isQuantified, setIsQuantified] = useState(initial?.type === 'quantified');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [goal, setGoal] = useState(String(initial?.goal ?? ''));
  const [color, setColor] = useState(initial?.color ?? COLORS[0]);

  function handleSave() {
    if (!name.trim()) { Alert.alert('Name required'); return; }
    onSave({
      name: name.trim(),
      type: isQuantified ? 'quantified' : 'binary',
      unit: isQuantified ? unit.trim() || undefined : undefined,
      goal: isQuantified && goal ? parseFloat(goal) : undefined,
      color,
      ring_order: initial?.ring_order ?? 1,
    });
  }

  return (
    <ScrollView style={f.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={f.label}>Name</Text>
      <TextInput style={f.input} value={name} onChangeText={setName} placeholder="Habit name"
        placeholderTextColor="#555" />
      <View style={f.row}>
        <Text style={f.label}>Quantified</Text>
        <Switch value={isQuantified} onValueChange={setIsQuantified} trackColor={{ true: '#6C63FF' }} />
      </View>
      {isQuantified && (
        <>
          <Text style={f.label}>Unit (optional)</Text>
          <TextInput style={f.input} value={unit} onChangeText={setUnit} placeholder="e.g. glasses, km"
            placeholderTextColor="#555" />
          <Text style={f.label}>Daily Goal (optional)</Text>
          <TextInput style={f.input} value={goal} onChangeText={setGoal}
            keyboardType="decimal-pad" placeholder="e.g. 8" placeholderTextColor="#555" />
        </>
      )}
      <Text style={f.label}>Color</Text>
      <View style={f.colors}>
        {COLORS.map(c => (
          <TouchableOpacity key={c} style={[f.swatch, { backgroundColor: c },
            color === c && f.swatchSelected]} onPress={() => setColor(c)} />
        ))}
      </View>
      <TouchableOpacity style={f.btn} onPress={handleSave}>
        <Text style={f.btnText}>Save</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onCancel}><Text style={f.cancel}>Cancel</Text></TouchableOpacity>
    </ScrollView>
  );
}

export function HabitsScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits, setHabits } = useAppStore();
  const [showForm, setShowForm] = useState(false);
  const [editHabit, setEditHabit] = useState<Habit | null>(null);

  async function refreshHabits() {
    if (!token) return;
    const { habits: h } = await getHabits(token);
    setHabits(h);
  }

  async function handleCreate(data: Omit<Habit, 'id'>) {
    if (!token) return;
    const newOrder = habits.length + 1;
    try {
      await createHabit(token, { ...data, ring_order: newOrder });
      setShowForm(false);
      await refreshHabits();
    } catch (e: any) {
      Alert.alert('Failed to create habit', e.message);
    }
  }

  async function handleUpdate(data: Omit<Habit, 'id'>) {
    if (!token || !editHabit) return;
    try {
      await updateHabit(token, editHabit.id, data);
      setEditHabit(null);
      await refreshHabits();
    } catch (e: any) {
      Alert.alert('Failed to update habit', e.message);
    }
  }

  async function handleDelete(id: string) {
    Alert.alert('Delete habit?', 'This removes all its completions too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (!token) return;
        try {
          await deleteHabit(token, id);
          await refreshHabits();
        } catch (e: any) {
          Alert.alert('Failed to delete habit', e.message);
        }
      }},
    ]);
  }

  async function handleReorder(data: Habit[]) {
    if (!token) return;
    setHabits(data);
    try {
      await Promise.all(data.map((h, idx) =>
        updateHabit(token, h.id, { ring_order: idx + 1 })
      ));
    } catch {
      await refreshHabits(); // revert on failure
    }
  }

  function renderItem({ item, drag, isActive }: RenderItemParams<Habit>) {
    return (
      <View style={[i.row, isActive && { opacity: 0.7 }]}>
        <View style={[i.dot, { backgroundColor: item.color }]} />
        <View style={{ flex: 1 }}>
          <Text style={i.name}>{item.name}</Text>
          <Text style={i.sub}>
            {item.type}{item.unit ? ` · ${item.unit}` : ''}{item.goal ? ` · ${item.goal}` : ''}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setEditHabit(item)} style={i.action}>
          <Text style={i.actionText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => handleDelete(item.id)} style={i.action}>
          <Text style={[i.actionText, { color: '#f87171' }]}>Del</Text>
        </TouchableOpacity>
        <TouchableOpacity onLongPress={drag} style={i.handle}>
          <Text style={i.handleText}>⋮⋮</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Text style={s.title}>Habits</Text>
        <TouchableOpacity onPress={() => setShowForm(true)} style={s.addBtn}>
          <Text style={s.addText}>+ Add</Text>
        </TouchableOpacity>
      </View>
      <DraggableFlatList
        data={habits}
        keyExtractor={h => h.id}
        renderItem={renderItem}
        onDragEnd={({ data }) => handleReorder(data)}
      />
      <Modal visible={showForm || !!editHabit} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#0d0d0d', paddingTop: insets.top }}>
          <HabitForm
            initial={editHabit ?? undefined}
            onSave={editHabit ? handleUpdate : handleCreate}
            onCancel={() => { setShowForm(false); setEditHabit(null); }}
          />
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700' },
  addBtn: { backgroundColor: '#6C63FF', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  addText: { color: '#fff', fontWeight: '600' },
});
const i = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', padding: 16,
    borderBottomWidth: 1, borderBottomColor: '#1c1c1c' },
  dot: { width: 14, height: 14, borderRadius: 7, marginRight: 12 },
  name: { color: '#fff', fontSize: 15, fontWeight: '500' },
  sub: { color: '#888', fontSize: 12, marginTop: 2 },
  action: { paddingHorizontal: 10 },
  actionText: { color: '#6C63FF', fontSize: 13 },
  handle: { paddingLeft: 8 },
  handleText: { color: '#555', fontSize: 18 },
});
const f = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', padding: 24 },
  label: { color: '#aaa', fontSize: 13, marginBottom: 6, marginTop: 16 },
  input: { backgroundColor: '#1c1c1c', color: '#fff', borderRadius: 12, padding: 14, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  colors: { flexDirection: 'row', gap: 12, marginTop: 8, flexWrap: 'wrap' },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  swatchSelected: { borderWidth: 3, borderColor: '#fff' },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 32 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cancel: { color: '#888', textAlign: 'center', marginTop: 16 },
});
