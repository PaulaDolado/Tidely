import { describe, expect, it, vi } from "vitest";
import { addSubgoal, goalPercent, goalYear, newYearGoal, removeSubgoal, toggleSubgoal } from "../goals";

vi.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));

const sub = (id: string, completed: boolean) => ({ id, title: id, completed });
const goal = (completed: boolean, subgoals: ReturnType<typeof sub>[] = [], currentValue = 0, targetValue = 1) => ({
  completed,
  subgoals,
  currentValue,
  targetValue,
});

describe("goalPercent", () => {
  it("es 100 si está hecho, aunque queden subobjetivos", () => {
    expect(goalPercent(goal(true, [sub("a", false)]))).toBe(100);
  });
  it("cuenta los subobjetivos hechos", () => {
    expect(goalPercent(goal(false, [sub("a", true), sub("b", false), sub("c", false)]))).toBe(33);
  });
  it("sin subobjetivos usa el avance numérico antiguo", () => {
    expect(goalPercent(goal(false, [], 3, 5))).toBe(60);
    expect(goalPercent(goal(false))).toBe(0);
  });
});

describe("subobjetivos", () => {
  it("marcar el último completa el objetivo y desmarcarlo lo reabre", () => {
    const done = toggleSubgoal(goal(false, [sub("a", true), sub("b", false)]), "b");
    expect(done.completed).toBe(true);
    expect(toggleSubgoal(done, "a")).toEqual({ completed: false, subgoals: [sub("a", false), sub("b", true)] });
  });
  it("marcar uno que no es el último no completa el objetivo", () => {
    expect(toggleSubgoal(goal(false, [sub("a", false), sub("b", false)]), "a").completed).toBe(false);
  });
  it("añadir uno reabre el objetivo; borrar uno no lo cambia", () => {
    const added = addSubgoal(goal(true, [sub("a", true)]), "nuevo");
    expect(added.completed).toBe(false);
    expect(added.subgoals[1]).toMatchObject({ title: "nuevo", completed: false });
    expect(removeSubgoal(goal(false, [sub("a", true), sub("b", false)]), "b").completed).toBe(false);
  });
});

describe("goalYear", () => {
  it("un objetivo nuevo pertenece al año para el que se crea", () => {
    expect(goalYear(newYearGoal("Leer", 2027))).toBe(2027);
  });
  it("aguanta un fin de año guardado en hora local", () => {
    expect(goalYear({ period: "annual", periodStart: "2026-03-01T10:00:00.000Z", periodEnd: "2026-12-31T22:59:59.999Z" })).toBe(2026);
    expect(goalYear({ period: "annual", periodStart: "2026-03-01T10:00:00.000Z", periodEnd: "2027-01-01T04:59:59.999Z" })).toBe(2026);
  });
  it("los semanales antiguos cuentan en el año en que empiezan", () => {
    expect(goalYear({ period: "weekly", periodStart: "2026-12-28T10:00:00.000Z", periodEnd: "2027-01-03T22:59:59.999Z" })).toBe(2026);
  });
});
