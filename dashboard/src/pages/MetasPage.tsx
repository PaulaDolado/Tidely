import { FormEvent, useEffect, useRef, useState } from "react";
import { PageHeader } from "../components/AppShell";
import { api, ApiError } from "../api/client";
import { useFetch } from "../hooks/useFetch";
import { Loading, ErrorMessage, EmptyState } from "../components/Feedback";
import { Goal } from "../types";
import { addSubgoal, newYearGoal, removeSubgoal, toggleSubgoal } from "../utils/goals";

type GoalChanges = Partial<Pick<Goal, "completed" | "subgoals">>;

/** Lista de objetivos del año: se marcan como hechos, y cada uno puede llevar subobjetivos marcables. */
export function MetasPage() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [goals, setGoals] = useState<Goal[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data, loading, error, reload } = useFetch(
    () => api.get<{ goals: Goal[] }>(`/goals?status=all&year=${year}&limit=100`),
    [year]
  );
  useEffect(() => setGoals(data?.goals ?? []), [data]);

  // Los cambios se ven al momento y se guardan en orden, de uno en uno: cada guardado manda la lista
  // entera de subobjetivos, así que dos marcas seguidas que llegaran cruzadas se pisarían.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const save = (request: () => Promise<unknown>) => {
    setSaveError(null);
    queue.current = queue.current.then(async () => {
      try {
        await request();
      } catch (err) {
        setSaveError(err instanceof ApiError ? err.message : "Error de red");
        await reload();
      }
    });
  };

  const update = (goal: Goal, changes: GoalChanges) => {
    setGoals((list) => list.map((g) => (g.id === goal.id ? { ...g, ...changes } : g)));
    save(() => api.put(`/goals/${goal.id}`, changes));
  };

  const remove = (goal: Goal) => {
    setGoals((list) => list.filter((g) => g.id !== goal.id));
    save(() => api.delete(`/goals/${goal.id}`));
  };

  const create = async (title: string) => {
    const goal = await api.post<Goal>("/goals", newYearGoal(title, year));
    setGoals((list) => [...list, goal]);
  };

  const done = goals.filter((g) => g.completed).length;

  return (
    <>
      <PageHeader
        title="Objetivos"
        subtitle={`Lo que quieres conseguir en ${year}`}
        action={
          <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
            <YearButton label="Año anterior" onClick={() => setYear((y) => y - 1)}>
              ‹
            </YearButton>
            <span className="min-w-14 text-center text-sm font-medium" aria-live="polite">
              {year}
            </span>
            <YearButton label="Año siguiente" onClick={() => setYear((y) => y + 1)}>
              ›
            </YearButton>
          </div>
        }
      />

      {saveError && <ErrorMessage message={saveError} />}
      {error ? (
        <ErrorMessage message={error} />
      ) : loading ? (
        <Loading label="Cargando objetivos..." />
      ) : (
        <>
          {goals.length > 0 && (
            <section className="card-soft mb-6">
              <p className="mb-3 flex items-baseline gap-2">
                <span className="font-serif text-5xl">{done}</span>
                <span className="text-sm text-muted-foreground">
                  de {goals.length} {goals.length === 1 ? "objetivo hecho" : "objetivos hechos"}
                </span>
              </p>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${(done / goals.length) * 100}%` }} />
              </div>
            </section>
          )}

          <AddForm key={year} placeholder={`Nuevo objetivo para ${year}`} onAdd={create} className="mb-6" />

          {goals.length === 0 ? (
            <EmptyState message={`Todavía no tienes objetivos para ${year}.`} />
          ) : (
            <ul className="grid gap-4">
              {goals.map((goal) => (
                <GoalItem key={goal.id} goal={goal} onChange={(changes) => update(goal, changes)} onRemove={() => remove(goal)} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function YearButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-8 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-muted-foreground hover:bg-muted"
    >
      {children}
    </button>
  );
}

function GoalItem({ goal, onChange, onRemove }: { goal: Goal; onChange: (changes: GoalChanges) => void; onRemove: () => void }) {
  const [adding, setAdding] = useState(false);
  const subDone = goal.subgoals.filter((s) => s.completed).length;

  return (
    <li className="card-soft">
      <CheckRow
        title={goal.title}
        checked={goal.completed}
        onToggle={() => onChange({ completed: !goal.completed })}
        onRemove={onRemove}
        large
      >
        {goal.subgoals.length > 0 && (
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
            {subDone}/{goal.subgoals.length}
          </span>
        )}
      </CheckRow>
      {goal.description && <p className="ml-9 mt-1 text-sm text-muted-foreground">{goal.description}</p>}

      <div className="ml-9 mt-2">
        {goal.subgoals.length > 0 && (
          <ul className="mb-2 grid gap-1 border-l border-border pl-4">
            {goal.subgoals.map((sub) => (
              <li key={sub.id}>
                <CheckRow
                  title={sub.title}
                  checked={sub.completed}
                  onToggle={() => onChange(toggleSubgoal(goal, sub.id))}
                  onRemove={() => onChange(removeSubgoal(goal, sub.id))}
                />
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <AddForm
            placeholder="Nuevo subobjetivo"
            onAdd={async (title) => onChange(addSubgoal(goal, title))}
            onClose={() => setAdding(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
          >
            + Añadir subobjetivo
          </button>
        )}
      </div>
    </li>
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
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
        {/* Casilla propia y no la nativa: esa sale blanca en los temas oscuros. */}
        <span className={`relative shrink-0 ${large ? "size-6" : "size-4"}`}>
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="peer size-full cursor-pointer appearance-none rounded-md border-2 border-muted-foreground checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className="pointer-events-none absolute inset-0 hidden size-full p-[15%] text-primary-foreground peer-checked:block"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        </span>
        <span
          className={`min-w-0 break-words ${large ? "font-serif text-2xl" : "text-sm"} ${
            checked ? "text-muted-foreground line-through" : ""
          }`}
        >
          {title}
        </span>
      </label>
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Eliminar ${title}`}
        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-destructive"
      >
        ×
      </button>
    </div>
  );
}

/** Campo de una línea que se queda abierto tras añadir, para apuntar varios seguidos. */
function AddForm({
  placeholder,
  onAdd,
  onClose,
  className = "",
}: {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
  onClose?: () => void;
  className?: string;
}) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onAdd(trimmed);
      setTitle("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error de red");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          autoFocus={!!onClose}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose?.()}
          maxLength={200}
          placeholder={placeholder}
          aria-label={placeholder}
          className="field-input min-w-0 flex-1"
        />
        <button type="submit" disabled={saving || !title.trim()} className="btn-primary disabled:opacity-50">
          Añadir
        </button>
        {onClose && (
          <button type="button" onClick={onClose} className="cursor-pointer px-2 text-xs text-muted-foreground hover:text-foreground">
            Cerrar
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}
