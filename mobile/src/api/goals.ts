// Lectura REST de los objetivos para la tarjeta "Progreso de objetivos" de la Agenda. La pantalla
// Objetivos no pasa por aquí: lee y escribe en SQLite (ver src/db/goalsRepo.ts).
import { api } from "./client";
import { ServerGoal } from "../types";

export type Goal = ServerGoal;

export async function listGoalsOfYear(year: number): Promise<Goal[]> {
  const res = await api.get<{ goals: Goal[] }>(`/goals?status=all&year=${year}&limit=100`);
  return res.goals;
}
