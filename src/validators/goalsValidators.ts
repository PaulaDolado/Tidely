import Joi from "joi";
import { paginationQuerySchema } from "./pagination";

const PERIODS = ["weekly", "monthly", "annual"];

// Subobjetivos: la lista entera viaja y se guarda con su objetivo (ver Goal.subgoals en schema.prisma).
const subgoalsSchema = Joi.array()
  .items(
    Joi.object({
      id: Joi.string().min(1).max(64).required(),
      title: Joi.string().trim().min(1).max(200).required(),
      completed: Joi.boolean().required(),
    })
  )
  .unique("id")
  .max(100);

export const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required(),
});

export const listGoalsQuerySchema = Joi.object({
  status: Joi.string().valid("active", "completed", "expired", "all").default("active"),
  // Objetivos de un año concreto (ver goalsService.goalsOfYear).
  year: Joi.number().integer().min(1970).max(9999),
}).concat(paginationQuerySchema);

export const createGoalSchema = Joi.object({
  title: Joi.string().min(1).max(200).required(),
  description: Joi.string().max(1000).allow(null, ""),
  period: Joi.string()
    .valid(...PERIODS)
    .required(),
  targetValue: Joi.number().integer().positive().required(),
  bonusPoints: Joi.number().integer().min(0).default(10),
  periodStart: Joi.date().iso(),
  periodEnd: Joi.date().iso().greater(Joi.ref("periodStart")).messages({
    "date.greater": "periodEnd debe ser posterior a periodStart",
  }),
  // Sin efecto: se sigue aceptando por las apps móviles ya instaladas.
  autoRenew: Joi.boolean().default(true),
  // Un objetivo creado offline puede llegar ya marcado y con subobjetivos.
  completed: Joi.boolean(),
  subgoals: subgoalsSchema,
}).options({ stripUnknown: true });

export const updateGoalSchema = Joi.object({
  title: Joi.string().min(1).max(200),
  description: Joi.string().max(1000).allow(null, ""),
  targetValue: Joi.number().integer().positive(),
  bonusPoints: Joi.number().integer().min(0),
  periodStart: Joi.date().iso(),
  periodEnd: Joi.date().iso(),
  autoRenew: Joi.boolean(),
  completed: Joi.boolean(),
  subgoals: subgoalsSchema,
}).min(1);

export const registerProgressSchema = Joi.object({
  value: Joi.number().integer().required(),
  note: Joi.string().max(500).allow(null, ""),
  date: Joi.date().iso(),
});

export const progressParamSchema = Joi.object({
  id: Joi.number().integer().positive().required(),
  progressId: Joi.number().integer().positive().required(),
});

export const updateProgressSchema = Joi.object({
  value: Joi.number().integer(),
  note: Joi.string().max(500).allow(null, ""),
  date: Joi.date().iso(),
}).min(1);
