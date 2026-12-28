import { ReactNode, useCallback, useRef, useState } from "react";
import { View, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView } from "react-native";
import { Text, TextInput } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { runSync } from "../sync";
import { listGoalsOfYear, createGoalLocal, updateGoalLocal, deleteGoalLocal, ParsedGoal } from "../db/goalsRepo";
import { addSubgoal, newYearGoal, removeSubgoal, toggleSubgoal } from "../utils/goals";
import { Subgoal } from "../types";
import { colors, fonts, radius, shadow, themedStyles } from "../theme";
import { useSidebar, SIDEBAR_CLIP_CLEARANCE } from "../navigation/SidebarContext";

// Puerto de dashboard/src/pages/MetasPage.tsx: lista de objetivos del año, marcables, con
// subobjetivos. Offline-first, igual que Agenda/Planificador: lee/escribe en SQLite (goalsRepo) y
// sincroniza con el backend vía runSync() — ver src/sync/.

type Checklist = { completed: boolean; subgoals: Subgoal[] };

export function ObjetivosScreen() {
  const { collapsed } = useSidebar();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [goals, setGoals] = useState<ParsedGoal[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Año en pantalla: descarta una lectura que termine después de haber cambiado de año.
  const yearRef = useRef(year);
  yearRef.current = year;

  const reload = useCallback(async () => {
    const wanted = yearRef.current;
    const list = await listGoalsOfYear(wanted);
    if (yearRef.current === wanted) setGoals(list);
  }, []);

  // Marcar varias casillas seguidas no lanza un sync por cada una: si ya hay uno en marcha, se
  // repite al terminar para subir lo que haya cambiado mientras tanto.
  const running = useRef(false);
  const dirty = useRef(false);
  const sync = useCallback(async () => {
    dirty.current = true;
    if (running.current) return;
    running.current = true;
    setSyncing(true);
    setSyncError(null);
    let error: string | undefined;
    while (dirty.current && !error) {
      dirty.current = false;
      const result = await runSync();
      if (!result.success) error = result.error ?? "No se pudo sincronizar";
      else await reload();
    }
    running.current = false;
    setSyncing(false);
    if (error) setSyncError(error);
  }, [reload]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      void sync();
    }, [reload, sync])
  );

  const changeYear = (delta: number) => {
    yearRef.current = year + delta;
    setYear(year + delta);
    setGoals(null);
    void reload();
  };

  const apply = async (change: Promise<unknown>) => {
    await change;
    await reload();
    void sync();
  };

  const create = (title: string) => apply(createGoalLocal({ ...newYearGoal(title, year), description: null, bonusPoints: 10 }));

  const done = goals?.filter((g) => g.completed).length ?? 0;

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, collapsed && { paddingLeft: SIDEBAR_CLIP_CLEARANCE }]}>
        <Text style={styles.title}>Objetivos</Text>
        <View style={styles.yearSwitcher}>
          <Pressable style={styles.yearButton} onPress={() => changeYear(-1)} accessibilityRole="button" accessibilityLabel="Año anterior">
            <Text style={styles.yearArrow}>‹</Text>
          </Pressable>
          <Text style={styles.yearText}>{year}</Text>
          <Pressable style={styles.yearButton} onPress={() => changeYear(1)} accessibilityRole="button" accessibilityLabel="Año siguiente">
            <Text style={styles.yearArrow}>›</Text>
          </Pressable>
        </View>
      </View>

      {syncError && <Text style={styles.errorBanner}>{syncError} — se reintentará solo</Text>}
      {syncing && (
        <View style={styles.syncBar}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.syncText}>Sincronizando…</Text>
        </View>
      )}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {goals === null ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
          ) : (
            <>
              {goals.length > 0 && (
                <View style={styles.card}>
                  <View style={styles.counterRow}>
                    <Text style={styles.counterNumber}>{done}</Text>
                    <Text style={styles.counterText}>
                      de {goals.length} {goals.length === 1 ? "objetivo hecho" : "objetivos hechos"}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${(done / goals.length) * 100}%` }]} />
                  </View>
                </View>
              )}

              <AddForm key={year} placeholder={`Nuevo objetivo para ${year}`} onAdd={create} />

              {goals.length === 0 && <Text style={styles.emptyText}>Todavía no tienes objetivos para {year}.</Text>}
              {goals.map((goal) => (
                <GoalItem
                  key={goal.id}
                  goal={goal}
                  onChange={(next) => apply(updateGoalLocal(goal.id, next))}
                  onRemove={() => apply(deleteGoalLocal(goal.id))}
                />
              ))}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function GoalItem({ goal, onChange, onRemove }: { goal: ParsedGoal; onChange: (next: Checklist) => Promise<void>; onRemove: () => void }) {
  const [adding, setAdding] = useState(false);
  const subDone = goal.subgoals.filter((s) => s.completed).length;

  return (
    <View style={styles.card}>
      <CheckRow
        title={goal.title}
        checked={goal.completed}
        onToggle={() => onChange({ completed: !goal.completed, subgoals: goal.subgoals })}
        onRemove={onRemove}
        large
      >
        {goal.subgoals.length > 0 && (
          <Text style={styles.subCount}>
            {subDone}/{goal.subgoals.length}
          </Text>
        )}
      </CheckRow>
      {goal.description ? <Text style={styles.description}>{goal.description}</Text> : null}

      <View style={styles.subList}>
        {goal.subgoals.map((sub) => (
          <CheckRow
            key={sub.id}
            title={sub.title}
            checked={sub.completed}
            onToggle={() => onChange(toggleSubgoal(goal, sub.id))}
            onRemove={() => onChange(removeSubgoal(goal, sub.id))}
          />
        ))}
        {adding ? (
          <AddForm placeholder="Nuevo subobjetivo" onAdd={(title) => onChange(addSubgoal(goal, title))} onClose={() => setAdding(false)} />
        ) : (
          <Pressable style={styles.addSub} onPress={() => setAdding(true)} accessibilityRole="button">
            <Text style={styles.addSubText}>+ Añadir subobjetivo</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function CheckRow({
  title,
  checked,
  onToggle,
  onRemove,
  large = false,
  children,
}: {
  title: string;
  checked: boolean;
  onToggle: () => void;
  onRemove: () => void;
  large?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={styles.checkRow}>
      <Pressable
        style={styles.checkPress}
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={title}
      >
        <View style={[styles.checkbox, large && styles.checkboxLarge, checked && styles.checkboxChecked]}>
          {checked && <Text style={[styles.checkMark, large && { fontSize: 14, lineHeight: 18 }]}>✓</Text>}
        </View>
        <Text style={[large ? styles.goalTitle : styles.subTitle, checked && styles.doneText]}>{title}</Text>
      </Pressable>
      {children}
      <Pressable style={styles.removeButton} onPress={onRemove} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Eliminar ${title}`}>
        <Text style={styles.removeText}>×</Text>
      </Pressable>
    </View>
  );
}

/** Campo de una línea que se queda abierto tras añadir, para apuntar varios seguidos. */
function AddForm({ placeholder, onAdd, onClose }: { placeholder: string; onAdd: (title: string) => Promise<void>; onClose?: () => void }) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onAdd(trimmed);
      setTitle("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.addForm}>
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        value={title}
        onChangeText={setTitle}
        onSubmitEditing={submit}
        submitBehavior="submit"
        maxLength={200}
        autoFocus={!!onClose}
      />
      <Pressable style={[styles.addButton, !title.trim() && { opacity: 0.5 }]} onPress={submit} disabled={saving || !title.trim()}>
        <Text style={styles.addButtonText}>Añadir</Text>
      </Pressable>
      {onClose && (
        <Pressable style={styles.removeButton} onPress={onClose} hitSlop={6} accessibilityRole="button" accessibilityLabel="Cerrar">
          <Text style={styles.removeText}>×</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, paddingBottom: 8 },
  title: { fontFamily: fonts.serif, fontSize: 30, color: colors.foreground },
  yearSwitcher: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  yearButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  yearArrow: { fontFamily: fonts.sans, fontSize: 20, color: colors.mutedForeground },
  yearText: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.foreground },
  content: { padding: 20, paddingTop: 8, gap: 16, paddingBottom: 40 },
  errorBanner: { fontFamily: fonts.sans, fontSize: 12, color: colors.destructive, paddingHorizontal: 20, paddingBottom: 8 },
  syncBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 8, gap: 8 },
  syncText: { fontFamily: fonts.sans, fontSize: 11, color: colors.mutedForeground },
  emptyText: { fontFamily: fonts.sans, fontSize: 14, color: colors.mutedForeground, fontStyle: "italic" },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    ...shadow,
  },
  counterRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 10 },
  counterNumber: { fontFamily: fonts.serif, fontSize: 44, color: colors.foreground },
  counterText: { fontFamily: fonts.sans, fontSize: 14, color: colors.mutedForeground },
  progressTrack: { height: 10, borderRadius: radius.full, backgroundColor: colors.muted, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.full, backgroundColor: colors.primary },

  checkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkPress: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.mutedForeground,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxLarge: { width: 26, height: 26, borderRadius: 8 },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { fontFamily: fonts.sansBold, fontSize: 11, lineHeight: 14, color: colors.primaryForeground },
  goalTitle: { flex: 1, fontFamily: fonts.serif, fontSize: 22, color: colors.foreground },
  subTitle: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  doneText: { color: colors.mutedForeground, textDecorationLine: "line-through" },
  subCount: { fontFamily: fonts.sans, fontSize: 12, color: colors.mutedForeground },
  description: { fontFamily: fonts.sans, fontSize: 13, color: colors.mutedForeground, marginLeft: 38 },
  subList: { marginLeft: 38 },
  addSub: { minHeight: 36, justifyContent: "center" },
  addSubText: { fontFamily: fonts.sans, fontSize: 13, color: colors.mutedForeground },
  removeButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  removeText: { fontFamily: fonts.sans, fontSize: 18, color: colors.mutedForeground },

  addForm: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.input,
    padding: 12,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
    backgroundColor: colors.card,
  },
  addButton: { backgroundColor: colors.primary, borderRadius: radius.full, paddingHorizontal: 16, paddingVertical: 12 },
  addButtonText: { fontFamily: fonts.sansMedium, color: colors.primaryForeground, fontSize: 13 },
}));
