import * as Crypto from "expo-crypto";
import { ServerGoal, Subgoal } from "../types";

// Lógica de la lista de objetivos del año. Mismo contenido que dashboard/src/utils/goals.ts: marcar algo
// en la web y en el móvil tiene que dar el mismo resultado.

type Progress = Pick<ServerGoal, "completed" | "subgoals" | "currentValue" | "targetValue">;
type Checklist = Pick<ServerGoal, "completed" | "subgoals">;

/** Hecho = 100%; si no, la parte de subobjetivos hechos. Sin subobjetivos cuenta el avance numérico
 * que ya tuvieran los objetivos antiguos ("3 de 5"). */
export function goalPercent(goal: Progress): number {
  if (goal.completed) return 100;
  if (goal.subgoals.length > 0) {
    return Math.round((goal.subgoals.filter((s) => s.completed).length / goal.subgoals.length) * 100);
  }
  return goal.targetValue > 0 ? Math.max(0, Math.min(100, Math.round((goal.currentValue / goal.targetValue) * 100))) : 0;
}

/** Marcar el último subobjetivo pendiente completa el objetivo; desmarcar uno lo reabre. */
export function toggleSubgoal(goal: Checklist, id: string): Checklist {
  const subgoals = goal.subgoals.map((s) => (s.id === id ? { ...s, completed: !s.completed } : s));
  return { subgoals, completed: subgoals.every((s) => s.completed) };
}

/** Un subobjetivo nuevo está pendiente, así que reabre el objetivo si ya estaba hecho. */
export function addSubgoal(goal: Checklist, title: string): Checklist {
  const subgoal: Subgoal = { id: Crypto.randomUUID(), title, completed: false };
  return { subgoals: [...goal.subgoals, subgoal], completed: false };
}

/** Borrar un subobjetivo no cambia si el objetivo está hecho o no. */
export function removeSubgoal(goal: Checklist, id: string): Checklist {
  return { subgoals: goal.subgoals.filter((s) => s.id !== id), completed: goal.completed };
}

/** Datos de un objetivo nuevo de ese año. A mediodía UTC para que el año sea el mismo en cualquier zona horaria. */
export function newYearGoal(title: string, year: number) {
  return {
    title,
    period: "annual" as const,
    targetValue: 1,
    autoRenew: false,
    periodStart: new Date(Date.UTC(year, 0, 1, 12)).toISOString(),
    periodEnd: new Date(Date.UTC(year, 11, 31, 12)).toISOString(),
  };
}

/** Año al que pertenece un objetivo — mismo criterio que goalsService.goalsOfYear en el backend. */
export function goalYear(goal: { period: string; periodStart: string; periodEnd: string }): number {
  if (goal.period !== "annual") return new Date(goal.periodStart).getUTCFullYear();
  const end = new Date(goal.periodEnd);
  end.setUTCDate(end.getUTCDate() - 1);
  return end.getUTCFullYear();
}
