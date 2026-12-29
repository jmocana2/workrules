// indexer/evals/schema.ts
//
// Fuente de verdad del formato esperado por el golden set.
// Cada expected.yaml se valida contra este schema al construirse a JSON.
//
// Diseño: enfoque "subset crítico" — no se transcriben TODAS las categorías
// de cada convenio. Se transcriben 3-5 representativas + agregados que
// permiten medir precisión sin explotar el trabajo manual.

import { z } from "zod";

// ─── Unidades y enums ────────────────────────────────────────────────

export const Unidad = z.enum(["mensual", "anual", "diario", "hora"]);
export type Unidad = z.infer<typeof Unidad>;

export const Concepto = z.enum([
  "salario_base",
  "plus_convenio",
  "plus_asistencia",
  "plus_transporte",
  "plus_nocturnidad",
  "antiguedad",
  "dieta",
  "kilometraje",
  "otro",
]);
export type Concepto = z.infer<typeof Concepto>;

// ─── Importe individual ──────────────────────────────────────────────

export const Importe = z.object({
  ano: z.number().int().min(2000).max(2100),
  unidad: Unidad,
  valor: z.number().positive(),
  concepto: Concepto,
  // Comentario libre para trazabilidad: "pág. 34, tabla III, columna 2026"
  fuente: z.string().optional(),
});
export type Importe = z.infer<typeof Importe>;

// ─── Categoría profesional ───────────────────────────────────────────

export const Categoria = z.object({
  nombre: z.string().min(1),
  grupo: z.string().optional(),
  nivel: z.string().optional(),
  area_funcional: z.string().optional(),
  importes: z.array(Importe).min(1),
});
export type Categoria = z.infer<typeof Categoria>;

// ─── Jornada / vacaciones / extras ───────────────────────────────────

export const Jornada = z.object({
  horas_semanales: z.number().positive().optional(),
  horas_anuales: z.number().positive().optional(),
  distribucion: z.string().optional(), // "40h L-V", "36h con turnos", etc.
});

export const Vacaciones = z.object({
  dias_naturales: z.number().int().positive().optional(),
  dias_laborables: z.number().int().positive().optional(),
  observaciones: z.string().optional(),
});

export const HorasExtra = z.object({
  limite_anual: z.number().int().nonnegative().optional(),
  incremento_pct: z.number().nonnegative().optional(),
  compensacion: z.enum(["retribucion", "descanso", "ambas"]).optional(),
});

export const PeriodoPrueba = z.object({
  meses_tecnicos: z.number().nonnegative().optional(),
  meses_cualificados: z.number().nonnegative().optional(),
  meses_resto: z.number().nonnegative().optional(),
});

// ─── Metadatos del convenio ──────────────────────────────────────────

export const Metadatos = z.object({
  nombre: z.string().min(1),
  codigo_regcon: z.string().min(1),
  // null explícito si el PDF no lo declara; NO se inventa
  codigo_familia: z.string().nullable(),
  ambito_geografico: z.enum(["estatal", "autonomico", "provincial", "empresa"]),
  ambito_funcional: z.string().min(1), // "hostelería", "consultoría TIC", ...
  vigente_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // ISO date
  vigente_hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  es_version_actual: z.boolean(),
  anos_publicados: z.array(z.number().int()).min(1),
  num_pagas: z.number().int().min(12).max(16).default(14),
});

// ─── Agregados verificables (siempre obligatorios) ───────────────────

export const Agregados = z.object({
  // Nº TOTAL de categorías que declara el convenio, aunque el subset
  // crítico solo transcriba 3-5. El indexer debe detectar el total exacto.
  num_categorias_total: z.number().int().nonnegative(),
  num_areas_funcionales: z.number().int().nonnegative(),
  num_grupos_profesionales: z.number().int().nonnegative(),
  tiene_complementos: z.boolean(),
  tiene_pluses_transporte: z.boolean(),
  tiene_dietas: z.boolean(),
});

// ─── Expected completo ───────────────────────────────────────────────

export const Expected = z.object({
  metadatos: Metadatos,
  jornada: Jornada,
  vacaciones: Vacaciones,
  horas_extra: HorasExtra.optional(),
  periodo_prueba: PeriodoPrueba.optional(),
  agregados: Agregados,
  // Subset crítico: 3-5 categorías representativas transcritas al detalle
  categorias_criticas: z.array(Categoria).min(1).max(10),
  // Notas libres del transcriptor para futura referencia
  notas: z.array(z.string()).optional(),
});
export type Expected = z.infer<typeof Expected>;
