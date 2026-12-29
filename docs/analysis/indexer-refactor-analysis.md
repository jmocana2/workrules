# Refactor del Indexer — Análisis inicial

**Fecha:** 2026-08-13
**Última revisión:** 2026-08-14 (decisiones pendientes cerradas)
**Autor:** Análisis técnico previo al refactor
**Estado:** Decisiones §6 cerradas. Listo para arrancar Fase 0 (golden set).

---

## 0. Resumen ejecutivo

Sustituir n8n por un indexer **nativo del repo, en TypeScript/Deno**, escrito con arquitectura hexagonal (misma que ya usan `supabase/functions/_shared/`). Recomendación principal: **no adoptar Google ADK ni LangChain para esto**; **sí evaluar Genkit** como capa fina de orquestación + evals + tracing (o construir una capa propia mínima si Genkit no aporta lo suficiente).

Los 4 fallos funcionales detectados (mensual vs anual, multi-año, multi-vigencia REGCON/id, y perfil sólido con modelo barato) **son problemas de dominio, no de framework**. Ningún framework los resuelve solo; los resuelven un **schema de salida rediseñado + un pipeline de extracción bien dividido + evals con golden set**. Elegir framework es una decisión secundaria a esa.

Este documento cubre:

1. Diagnóstico del estado actual (n8n + baseline vs local).
2. Cambios de dominio necesarios (schema, BD, multi-vigencia).
3. Arquitectura propuesta del indexer en el repo.
4. Comparativa Genkit vs Google ADK vs LangChain vs "sin framework".
5. Recomendación y plan por fases.

---

## 1. Estado actual y diagnóstico

### 1.1 Flujo actual (n8n)

Basado en `n8n/Workrules-Indexer.json` y `docs/analysis/indexer-cost-optimization.md`:

```
Webhook → LlamaParse (PDF → markdown) → HTTP Claude Classifier (Haiku 4.5, gating)
      → HTTP Claude API (Sonnet 4.5, extracción perfil JSON)
      → Validate Perfil JSON
      → Chunks + OpenAI Embeddings → Upsert Supabase
```

- Coste histórico: ~**0.25-0.50 €/convenio**, dominado por la llamada de extracción con Sonnet 4.5 (system prompt ~5KB, input ~50k tokens, output ~6k tokens).
- Ya hay un plan avanzado (`indexer-cost-optimization-plan.md`) para Fase A (Haiku + fallback Sonnet) y Fase B (filtrado del markdown). Según memoria del proyecto, **Fase A está validada en 1/5 convenios con Haiku 4.5 a ~0.08 €** (-66% vs Sonnet).

### 1.2 Problemas con n8n como plataforma

Confirmados por experiencia:

- **Desarrollo lento y frágil**: el workflow vive en un JSON monolítico difícil de leer, versionar y refactorizar. La IA (yo) tiene que trabajar sobre ese JSON, lo que es caro en tokens y frágil.
- **Sin tests**: no hay forma limpia de escribir tests unitarios/e2e sobre nodos individuales. Todo se prueba manualmente subiendo PDFs.
- **Ejecución opaca**: los `Code` nodes son JavaScript embebido; no se pueden compartir helpers con `supabase/functions/_shared/`.
- **Deploy fuera del repo**: el workflow vive en un VPS separado. Cualquier cambio requiere export/import manual del JSON.
- **Escalabilidad económica**: pagar VPS + n8n + mantenimiento para un solo pipeline es peor que hacerlo serverless en Supabase Edge Functions o Cloud Run.

Conclusión: **la decisión de salir de n8n está justificada, no es sobreingeniería**.

### 1.3 Diagnóstico funcional del perfil actual

Comparando `baseline_perfiles/consultoria_ti.json` (prod, Sonnet) vs `baseline_perfiles_local/consultoria_ti.json` (local, ¿Haiku?):

| Aspecto | Baseline prod (Sonnet) | Local (Haiku actual) | Verdad del convenio |
|---|---|---|---|
| Salarios | Mensuales (dividió anual/14) — dice "salario base mensual = anual/14" en notas | Mensuales — dice lo mismo | El convenio publica **tablas anuales**. Los "mensuales" son inferidos. |
| Año de tablas | 2025 (ano_referencia) | 2026 | El convenio publica tablas 2025, 2026 y 2027 — **no elige uno**. |
| Sinónimos | Rellenos ("Grupo A Area 1 BPO", "A1GAN1") | Vacíos `[]` | El convenio no los define; son inventados. |
| Detalle de complementos | 3 complementos | 6 (dieta, kilometraje, bolsa estudios) | Local recoge más — mejor recall. |
| REGCON / id familia | `codigo_convenio` idéntico en ambos | Idéntico | **El sistema no distingue entre REGCON único y ID de familia** — no hay campo separado. |

Los 4 fallos que describes son **consistentes con esta comparativa**:

#### F1 — No detectar si los salarios son mensuales/anuales

Actualmente el modelo **decide silenciosamente** dividir el anual entre 14 y devolverlo como mensual. Ese cálculo:
- Se hace en el LLM (frágil, con riesgo de error aritmético).
- Pierde la información original de "qué publicó el convenio literalmente".
- Rompe cálculos posteriores: en un convenio que publica mensual, dividir por 14 daría un valor cinco veces menor.

**Fix estructural**: el schema debe forzar al indexer a transcribir la tabla **tal cual aparece en el PDF** (importe + unidad `mensual|anual` + año), no a "normalizar" a mensual.

#### F2 — Múltiples años/tablas en el mismo convenio

El convenio de consultoría publica tablas 2025, 2026 y 2027 en un único anexo. El modelo actual elige uno y descarta el resto. Fix: el schema debe permitir un array `importes[]` con `{año, unidad, valor}` por categoría.

#### F3 — Perfil sólido con modelo barato

Objetivo: pasar de Sonnet a **Haiku 4.5** manteniendo calidad. La única forma real de lograrlo:
- **Dividir la tarea**: no pedirle a Haiku "extráelo TODO en un JSON". Dividirla en pases más pequeños y verificables.
- **Rediseñar el schema** para que el output sea más denso en datos y menos denso en decisiones (mensual vs anual, sinónimos, valores_posibles inventados).
- **Evals**: un golden set de N convenios con perfil verificado a mano, y un test que ejecute el indexer nuevo contra ese golden y mida diff (nº categorías, salarios exactos, complementos, jornada). Sin esto es imposible saber si Haiku "es suficiente".

#### F4 — Multi-vigencia (varios convenios activos con distinto REGCON)

**Este es el más profundo** porque toca BD:

- Actualmente `convenios.codigo_regcon` es UNIQUE. Si dos convenios del mismo sector (mismo "código de familia") coexisten con REGCONs distintos porque han cambiado versiones, o si un convenio provincial coexiste con uno de empresa, el modelo actual no lo soporta.
- **Propuesta de cambio de schema** (ver §2.3): separar `codigo_familia` (agrupador estable, ej. "99001355011983" para consultoría estatal) de `codigo_regcon` (identificador único de esa versión concreta). Añadir `vigente_desde`, `vigente_hasta`, y un campo `es_vigente_actual` calculado.

---

## 2. Cambios de dominio necesarios (independientes del framework)

Estos cambios hay que hacerlos **incluso si mantenemos n8n**. Ninguno es responsabilidad del framework de agentes.

### 2.1 Nuevo schema de tablas salariales

Diseño propuesto para el `perfil_data`:

```jsonc
{
  "categorias_profesionales": [
    {
      "nombre": "Area 1 Grupo A Nivel 1",
      "area_funcional": "Area 1",
      "grupo": "A",
      "nivel": "1",
      "importes": [
        { "ano": 2025, "unidad": "anual", "valor": 21851.83, "concepto": "salario_base" },
        { "ano": 2026, "unidad": "anual", "valor": 22398.63, "concepto": "salario_base" },
        { "ano": 2027, "unidad": "anual", "valor": 22958.60, "concepto": "salario_base" },
        { "ano": 2025, "unidad": "anual", "valor": 1234.56, "concepto": "plus_convenio" }
      ]
    }
  ],
  "tablas_salariales": {
    "num_pagas": 14,
    "pagas_extra": 2,
    "anos_publicados": [2025, 2026, 2027]
  }
}
```

**Clave**: el indexer **transcribe** la tabla tal cual (unidad + año + concepto). El chat, en tiempo de consulta, es quien decide qué año usar y cómo prorratear a mensual si el usuario lo pide. Esto:

- Elimina el fallo F1 y F2 en origen.
- Traslada la lógica de negocio (elegir año, dividir por 14, sumar plus) al backend, donde es determinista y testeable.
- Fuerza al LLM a una tarea más simple: "leer tabla, escribir cada celda".

**Ojo**: rompe compatibilidad con el schema viejo. Según la memoria del proyecto, ya has decidido borrar convenios indexados y reindexar todo — perfecto.

### 2.2 Fuente de verdad para "año actual"

El system prompt actual pasa el "año en curso según el sistema" y el modelo elige tabla. Elimina eso: **guarda todas las tablas** y decide en tiempo de consulta.

### 2.3 Cambios en BD para multi-vigencia (F4)

Migración propuesta (borrador):

```sql
ALTER TABLE convenios
  ADD COLUMN codigo_familia VARCHAR(100),     -- agrupador estable
  ADD COLUMN vigente_desde DATE,
  ADD COLUMN vigente_hasta DATE,
  ADD COLUMN es_version_actual BOOLEAN DEFAULT false;

-- Quitar UNIQUE de codigo_regcon (ya lo era, pero conviene revisar semántica):
-- codigo_regcon sigue UNIQUE porque identifica una publicación concreta en el registro.
-- codigo_familia NO es único: varias filas comparten la misma familia.

CREATE INDEX idx_convenios_familia ON convenios(codigo_familia);
CREATE UNIQUE INDEX idx_convenios_familia_vigente
  ON convenios(codigo_familia) WHERE es_version_actual = true;
```

**Interpretación práctica** (a validar con normativa real, no soy experto en REGCON):

- `codigo_regcon`: identificador único de cada publicación en el registro oficial (ej. la resolución concreta que publica el XIX convenio de consultoría en 2025).
- `codigo_familia`: agrupador conceptual estable a lo largo de versiones (ej. "convenio estatal de consultoría"). Puede coincidir con parte del REGCON o ser derivado de "denominación normalizada + ámbito".
- El **retriever** en tiempo de consulta filtra por `codigo_familia` + `es_version_actual = true` para no mezclar versiones caducadas.

**Decisión (2026-08-14)**: `codigo_familia` se **extrae del PDF** cuando el convenio lo declara (típicamente en la resolución de publicación: *"código de convenio nº 99001355011983"*). Si no aparece en el PDF, **se deja `NULL`** y ese convenio se trata como versión única identificada por `codigo_regcon`. **No se inventa por regla ni por LLM**.

Consecuencia en el retriever: cuando `codigo_familia IS NULL`, la clave de agrupación cae en `codigo_regcon`. `es_version_actual` sigue siendo relevante para futuras reindexaciones del mismo REGCON.

### 2.4 Baseline / golden set para evals

Antes de tocar nada de código:

- Elegir **8-10 convenios** de referencia (variados: estatal simple, hostelería multi-nivel, con saltos de página BOCM, con multi-año publicado, con multi-establecimiento).
- Para cada uno, un JSON `expected.json` **verificado a mano** con: nº categorías, salarios exactos (con año + unidad), complementos, jornada, período de prueba.
- Este golden set vive en el repo (`docs/analysis/golden/`) y sirve para **CI**: un test que ejecuta el indexer nuevo contra los PDFs de referencia y compara con `expected.json` con métricas de diff.

Sin esto, "Haiku vs Sonnet" es opinión, no dato.

---

## 3. Arquitectura propuesta del indexer en el repo

### 3.1 Dónde vive

Tres opciones:

| Opción | Pros | Contras |
|---|---|---|
| **A. Carpeta hermana `indexer/`** al nivel de `src/`, `supabase/` | Aislamiento, puede correr como servicio independiente (Cloud Run, script node) | Duplicación de tooling (tsconfig, tests). Menos cohesión con Edge Functions. |
| **B. Dentro de `supabase/functions/indexer/`** como Edge Function | Reutiliza `_shared/` (adapters Anthropic/OpenAI/Supabase, hexagonal). Deploy trivial. | Timeout de Edge Functions (150s). Un convenio grande puede tardar más si LlamaParse tarda. |
| **C. `src/indexer/`** ejecutable con `pnpm indexer:run <pdf>` | Corre en CI, en Cloud Run, o local. Reutiliza tooling frontend (Vitest, ESLint). | Comparte proceso con frontend (raro). Requiere elegir runtime (Node vs Deno). |

**Recomendación: híbrido A+B**:

- La **lógica pura** (casos de uso, puertos, schema) vive en `indexer/core/` como carpeta hermana → reutilizable desde cualquier runtime.
- El **entry point productivo** es una Edge Function `supabase/functions/indexer/index.ts` que consume esa lógica (o un job de Cloud Run si supera el timeout).
- Un **CLI local** `indexer/cli.ts` (Node o Deno) que reindexa un PDF concreto — imprescindible para desarrollo y evals.

Estructura propuesta:

```
indexer/
├── core/                          # Lógica pura, sin I/O
│   ├── domain/                    # Value Objects: Tabla, Importe, Categoria, Vigencia
│   ├── application/
│   │   ├── ports/                 # ILlmExtractor, IPdfParser, IEmbedder, IConvenioRepo
│   │   ├── pipeline/              # Pipeline de extracción (composición de pases)
│   │   ├── pases/
│   │   │   ├── clasificador.ts    # Pase 1: ¿es convenio?
│   │   │   ├── metadatos.ts       # Pase 2: ámbito, vigencia, familia, REGCON
│   │   │   ├── estructura.ts      # Pase 3: jornada, vacaciones, extras, período prueba
│   │   │   ├── categorias.ts      # Pase 4: categorías profesionales (sin salarios)
│   │   │   ├── tablas.ts          # Pase 5: tablas salariales (importes crudos)
│   │   │   └── complementos.ts    # Pase 6: complementos y pluses
│   │   ├── validator.ts           # Validación post-extracción (schema + reglas)
│   │   └── indexar.ts             # Use case principal
│   └── prompts/                   # Prompts en .md o .ts, versionados y testeables
├── infrastructure/                # Adapters concretos
│   ├── llamaparse/
│   ├── anthropic/                 # Reutilizable con supabase/functions/_shared/lib
│   ├── openai/                    # Idem
│   └── supabase/
├── cli.ts                         # Entry local: `pnpm indexer <pdf-path>`
├── evals/
│   ├── golden/                    # PDFs + expected.json
│   ├── runner.ts                  # Ejecuta indexer contra golden y produce diff
│   └── evals.test.ts              # Vitest / Deno test
└── README.md

supabase/functions/indexer/        # Edge Function productiva (opcional)
└── index.ts                       # Delgado: llama a indexer/core/application/indexar
```

**Reutilización con `supabase/functions/_shared/`**: los adapters de Anthropic/OpenAI/Supabase pueden **compartirse** si el runtime lo permite. Deno + Node comparten TS pero difieren en imports; conviene decidir un runtime único.

**Decisión (2026-08-14)**: **Deno**. Reutilización total con `_shared/lib/`. CLI local con `deno task indexer <pdf>`. Tests con `deno test`.

### 3.2 Pipeline por pases (no un LLM monstruo)

En vez de una sola llamada Sonnet con un prompt de 5KB, dividir en **6 pases pequeños** cada uno con Haiku 4.5:

| Pase | Input | Output | Modelo | Coste esperado |
|---|---|---|---|---|
| 1. Clasificador | Primeras 4k chars del markdown | `{ es_convenio: bool, es_boe: bool }` | Haiku | ~$0.003 |
| 2. Metadatos | Preámbulo + sección "Ámbito" filtrada | `{ nombre, regcon, familia, ambito, vigencia }` | Haiku | ~$0.01 |
| 3. Estructura | Secciones "Jornada", "Vacaciones", "Extras", "Prueba" filtradas | `{ jornada, vacaciones, horas_extra, periodo_prueba }` | Haiku | ~$0.01 |
| 4. Categorías | Sección "Clasificación profesional" | `[{ nombre, grupo, nivel, area }]` (sin salarios) | Haiku | ~$0.02 |
| 5. Tablas salariales | Solo el anexo con tablas + lista de categorías del pase 4 | `importes[]` por categoría, tal cual, con año y unidad | Haiku | ~$0.02-0.04 |
| 6. Complementos | Sección "Complementos"/"Pluses" | `complementos[]` | Haiku | ~$0.01 |

**Coste estimado total**: ~**$0.07-0.10 por convenio** (0.06-0.09 €).

**Ventajas frente al "one-shot Sonnet"**:

- Cada pase es **testeable** con un fragmento de markdown de ejemplo — se pueden escribir tests unitarios con Vitest/deno test.
- Cada pase es **evaluable** independientemente contra el golden set.
- Si un pase falla, se reintenta solo ese, no todo.
- El fallback a Sonnet se activa **solo** por pase que falle (típicamente el 5: tablas complejas con celdas combinadas).
- El prompt de cada pase es de <500 chars, no de 5KB.
- La compresión de input es natural (cada pase solo ve la sección que le corresponde).

**Manejo de `max_tokens` (aprendizaje del intento anterior con Haiku)**:

En pruebas previas con Haiku en el indexer actual, el pase de "extractor de variables" reventaba al validar el JSON porque el output superaba `max_tokens`. Con el pipeline dividido esto se mitiga estructuralmente, pero el **Pase 5 (tablas salariales)** sigue siendo el candidato con más riesgo. Reglas para todos los pases:

- `max_tokens` explícito por pase: Haiku 4.5 soporta hasta **8192** de output; Sonnet hasta 64K. Fijar el valor máximo por pase.
- Detectar `stop_reason === "max_tokens"` en el adapter → **no** parsear el JSON; disparar fallback:
  - **Opción A (rechunk)**: subdividir el input del Pase 5 por rangos de categorías (ej. grupos A-C, D-F, G+) y componer los `importes[]` al final.
  - **Opción B (upgrade)**: reintentar solo ese pase con Sonnet 4.5 (mayor `max_tokens`).
- Log de coste y decisión (rechunk vs upgrade) por convenio, para observabilidad.

Criterio de aceptación del Pase 5 en Fase 3 (evals): cero truncados silenciosos sobre el golden set.

### 3.3 Editabilidad de prompts

Uno de tus objetivos declarados. Opciones:

1. **Prompts en archivos `.md`** dentro de `indexer/core/prompts/`, cargados en runtime con `Deno.readTextFile`. Editables sin tocar código. Versionables en git.
2. **Prompts en archivos `.ts` como constantes exportadas**. Ventaja: type-safety, tests directos. Desventaja: menos amigable para editar.
3. **Prompts en la BD** (`prompts` table). Ventaja: cambio sin deploy. Desventaja: pierdes git history, pierdes revisión por PR.

**Recomendación**: opción 1. Cada pase tiene un `pases/tablas.prompt.md` con `{{placeholders}}` que el código rellena. Editar prompt = editar markdown = commit. Los evals corren en CI en cada PR y detectan regresiones.

### 3.4 Cambio de modelo

Con puertos hexagonales bien definidos:

```typescript
// indexer/core/application/ports/ILlmExtractor.ts
export interface ILlmExtractor {
  extract<T>(prompt: string, schema: JSONSchema, opts?: LlmOpts): Promise<T>;
}

// indexer/infrastructure/anthropic/AnthropicExtractor.ts
export class AnthropicExtractor implements ILlmExtractor { ... }

// indexer/infrastructure/openai/OpenAIExtractor.ts (futuro)
export class OpenAIExtractor implements ILlmExtractor { ... }
```

Cambiar modelo = variable de entorno + inyección en `wireIndexer.ts`. Los evals validan que el cambio no rompe nada.

---

## 4. Frameworks: Genkit vs Google ADK vs LangChain vs "sin framework"

Lo primero: **ninguno de estos frameworks es imprescindible para resolver los 4 fallos**. Todos son capa de orquestación. La calidad viene del schema, los prompts y los evals.

### 4.1 Google ADK

Google ADK (`@iqai/adk` para TS, o `google-adk` para Python/Go) es un **framework code-first para agentes**. Modelo mental: defines `LlmAgent`s con instrucciones y herramientas, los compones en `SequentialAgent` / `ParallelAgent` / `LoopAgent`, y ADK gestiona el runtime, sesiones, y evaluación.

**Fortalezas para tu caso**:
- Evaluación integrada (`AgentEvaluator.evaluate(pipeline, "./tests")`) con eval sets y métricas.
- Composición de agentes secuenciales (encaja con el pipeline de 6 pases).
- Gestión de sesiones y tracing.

**Debilidades para tu caso**:
- **Sesgado a Google/Gemini** — funciona con otros modelos pero el mejor soporte es Gemini. Tú usas Anthropic Claude.
- Pensado para **agentes conversacionales con tools**, no para **pipelines ETL de extracción**. Meter un pipeline determinista de extracción como "agentes" es una capa de abstracción innecesaria (herramienta equivocada).
- **Complejidad**: introduce conceptos (Runtime, Sessions, Runners, Agents) que no aportan valor a un pipeline offline de indexación.
- La versión TypeScript (`@iqai/adk`) es **third-party de IQAI**, no oficial de Google. La oficial de Google es Python y Go.

**Veredicto**: **no lo recomiendo aquí**. Es sobreingeniería para un pipeline ETL. Sí tendría sentido si el chat del usuario fuera un agente multi-step con tools (retrieval, cálculo, búsqueda BOE), pero eso es otra parte del sistema.

### 4.2 Genkit

Genkit (de Google, open source, `genkit`) es un framework **JS/Go/Python/Dart** para AI apps. Modelo mental: defines `flows` (funciones tipadas con schemas Zod de entrada/salida), llamas a `ai.generate({ prompt, output: { schema } })` y Genkit se encarga del structured output, streaming, tracing y evaluaciones.

**Fortalezas para tu caso**:
- **Structured output nativo con Zod** — Genkit augmenta el prompt, parsea la salida y valida contra Zod. Encaja perfecto con lo que necesitas por pase.
- **Multi-provider real**: plugins oficiales para Anthropic, OpenAI, Google, Vertex. Cambiar modelo = cambiar 1 línea.
- **Flows** son funciones TS normales tipadas — testeables con Vitest sin magia.
- **Dev UI + trazas**: puedes ver cada llamada al LLM, tokens, coste. Útil para debug.
- **Evals nativos** con datasets y métricas.
- Ligero: no impone runtime de agentes ni sesiones si no las quieres.

**Debilidades**:
- Ecosistema todavía en crecimiento. Menos madurez que LangChain.
- Node/JS-first — para Deno hay que verificar compatibilidad (Genkit-JS corre en Node y en Cloud Functions; para Edge Functions Deno hay que confirmar). Si el indexer va a Node/Cloud Run esto no importa.
- Otra dependencia. Puedes replicar el 80% de lo que hace con ~200 líneas propias (structured output con Zod + un wrapper de retry + un logger de coste).

**Veredicto**: **candidato principal si vamos a usar framework**. Es el que menos abstracción impone y el que mejor encaja con "flujo tipado, structured output, evals".

### 4.3 LangChain / LangGraph

LangChain (JS/TS) es el más maduro y el más grande. Con `withStructuredOutput` + LangGraph puedes montar el pipeline.

**Fortalezas**:
- Ecosistema masivo, integraciones con casi todo.
- LangSmith para tracing y evals (SaaS de pago).
- `withStructuredOutput` maneja Anthropic tool-use nativo.
- LangGraph modela pipelines como grafos de estados — encaja con el pipeline de 6 pases.

**Debilidades**:
- **Peso y complejidad**: importar LangChain implica arrastrar mucho. Para un pipeline pequeño de 6 llamadas al LLM es matar moscas a cañonazos.
- **Curva de abstracción**: hay que aprender su modelo mental (Runnables, LCEL, Graphs). Añade fricción a "editar prompts".
- **Historial de breaking changes**: LangChain ha reescrito su API varias veces. Riesgo de mantenimiento.
- LangSmith cuesta dinero en cuanto pasas de free tier.

**Veredicto**: **no lo recomiendo aquí**. Demasiado grande para lo que necesitas. Es más razonable si en el futuro montas un agente conversacional complejo con tools + memoria + RAG multi-fuente.

### 4.4 Sin framework (rolled-your-own)

Escribir un mini-framework propio: un `runPase(schema, prompt, input) → T` con Zod, retry, y logging. ~300 líneas.

**Fortalezas**:
- Cero dependencias extra.
- Control total, código legible por ti y por mí.
- Encaja con la arquitectura hexagonal existente (los puertos `ILlmExtractor` ya son ese "mini-framework").
- Los "evals" son un test Vitest / deno test que llama al pipeline con PDFs del golden y compara con `expected.json`. No necesitas un runtime de evals.
- Cambiar modelo = cambiar el adapter Anthropic por otro.

**Debilidades**:
- Reinventas tracing/observabilidad si algún día lo necesitas.
- Sin dashboard de evals bonito (pero un HTML generado por CI resuelve).

**Veredicto**: **realista y recomendado como camino inicial**. El coste de sacar Genkit después, si aporta, es bajo (los puertos hexagonales lo hacen intercambiable).

### 4.5 Tabla comparativa

| Criterio | Sin framework | Genkit | Google ADK | LangChain |
|---|---|---|---|---|
| Adecuación a pipeline ETL (no chat) | 5/5 | 4/5 | 2/5 | 3/5 |
| Soporte Anthropic Claude | 5/5 | 5/5 | 3/5 | 5/5 |
| Structured output tipado | 5/5 (Zod + adapter) | 5/5 | 4/5 | 5/5 |
| Editar prompts fácil | 5/5 | 5/5 | 3/5 | 3/5 |
| Evals integrados | 3/5 (Vitest custom) | 4/5 | 5/5 | 4/5 (LangSmith €) |
| Peso / dependencias | 5/5 | 4/5 | 2/5 | 2/5 |
| Curva de aprendizaje | 5/5 | 4/5 | 2/5 | 2/5 |
| Compatibilidad Deno | 5/5 | 3/5 (verificar) | 3/5 | 3/5 |
| Multi-provider switching | 4/5 (adapter) | 5/5 | 4/5 | 5/5 |
| Riesgo de sobreingeniería | 5/5 | 4/5 | 1/5 | 2/5 |

### 4.6 Recomendación de framework

**Camino recomendado**:

1. **Fase inicial**: sin framework. Adapters hexagonales + Zod + Vitest para evals. Es lo que mejor encaja con vuestra arquitectura y objetivos declarados (editar prompts, cambiar modelo, tests).
2. **Fase de estabilización**: si el pipeline crece a >10 pases, o quieres tracing/observabilidad, o el equipo crece → **evaluar Genkit** como capa fina. La arquitectura hexagonal permite migrar sin dolor.
3. **Nunca**: Google ADK o LangChain para este caso. Solo si en el futuro el chat se vuelve un agente multi-step con tools complejos.

---

## 5. Plan por fases

### Fase 0 — Golden set (bloqueante) — 1 día

- Elegir 8-10 convenios reales (variados).
- Escribir a mano `expected.json` con lo que un humano considera correcto.
- Ubicación: `indexer/evals/golden/<convenio>/pdf.pdf` + `expected.json`.
- **Sin esto, todo lo siguiente es opinión.**

### Fase 1 — Cambios de dominio / BD (F1, F2, F4) — 2-3 días

- Migración añadiendo `codigo_familia`, `vigente_desde`, `vigente_hasta`, `es_version_actual`.
- Nuevo schema `perfil_data` con `importes[]` por categoría.
- Actualizar el retriever del chat (`_shared/application/chat/`) para consumir el nuevo schema (elegir año, unidad).
- Actualizar `calculate-salary` para usar los nuevos `importes`.
- Purgar BD local, borrar convenios ya indexados con schema viejo.

### Fase 2 — Indexer nativo (esqueleto) — 3-5 días

- Crear estructura `indexer/` con hexagonal.
- Portar/reescribir el pipeline como los 6 pases en Deno.
- Adapters Anthropic (Haiku por defecto), OpenAI (embeddings), Supabase.
- CLI local `deno task indexer <pdf>` que reindexa un convenio.
- Fallback a Sonnet automático por pase que falle validación.

### Fase 3 — Evals + CI — 2 días

- Runner que ejecuta el indexer contra el golden set y produce diff métrico.
- Test en `deno test` que falla si el diff supera umbrales por convenio.
- Job de CI que ejecuta evals en cada PR (con secretos de API key en el runner).

### Fase 4 — Entry productivo — 2 días

- Edge Function `supabase/functions/indexer/index.ts` que consume `indexer/core/`.
- Trigger desde `upload-convenio` o similar.
- Retirar workflow n8n.
- Documentar en `docs/indexer/README.md`.

### Fase 5 — (Opcional, después) — Genkit o similar

- Solo si aparecen razones concretas: tracing, dashboards, multi-provider en producción, >10 pases.

---

## 6. Decisiones tomadas (cerradas 2026-08-14)

1. **Runtime del indexer**: **Deno**. Reutiliza `supabase/functions/_shared/lib/`. CLI con `deno task indexer <pdf>`.
2. **Ubicación**: **`indexer/` hermana de `src/`**. Lógica pura en `indexer/core/`, adapters en `indexer/infrastructure/`. Entry HTTP productivo delgado en `supabase/functions/indexer/index.ts`.
3. **`codigo_familia`**: **extracción del PDF** cuando el convenio lo declara. Si no aparece → `NULL` y se trata como versión única por `codigo_regcon`. Sin heurísticas ni LLM de fallback.
4. **Framework**: **sin framework**. Puertos hexagonales + Zod + `deno test`. Reevaluar Genkit en Fase 5 solo si aparecen razones concretas (tracing/dashboards).
5. **Deploy productivo**: **Edge Function síncrona (opción A)**. Se acepta el riesgo del timeout de 150s para v1. Si los datos reales muestran >20% de convenios que lo superan, se migra a Cloud Run.
6. **LlamaParse**: **se mantiene** como proveedor de parsing PDF → markdown. Adapter en `indexer/infrastructure/llamaparse/`.

---

## 7. CI/CD del indexer

Alinear el ciclo del indexer con el del frontend, que ya despliega en Vercel por tag (`.github/workflows/release.yml`). El indexer necesita **dos flujos separados**: uno de PR (evals, sin coste real) y otro de release (deploy Edge Function por tag).

### 7.1 Estado actual del repo

- `release.yml` — dispara en `push` de tag `v*`: typecheck, build, deploy a Vercel, crea GitHub Release. **Solo cubre frontend**.
- `playwright.yml` — e2e tests en PR.
- `security.yml` — revisión de seguridad.

No hay deploy automático de Supabase Edge Functions hoy. Los deploys de funciones se hacen manualmente con `supabase functions deploy`.

### 7.2 Nuevo workflow: `indexer-ci.yml` (PR)

Dispara en PRs que toquen `indexer/**` o `supabase/functions/_shared/**`:

```yaml
name: Indexer CI
on:
  pull_request:
    paths:
      - 'indexer/**'
      - 'supabase/functions/_shared/**'
      - '.github/workflows/indexer-ci.yml'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with: { deno-version: v2.x }
      - run: deno task lint
      - run: deno task typecheck
      - run: deno task test          # tests unitarios de cada pase
      - run: deno task evals:smoke   # evals sobre 1-2 convenios del golden (rápido, ~1€)
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
          LLAMAPARSE_API_KEY: ${{ secrets.LLAMAPARSE_API_KEY }}
```

**Nota sobre coste de evals en CI**: los evals completos (10 convenios × Haiku + fallback) cuestan ~1€ por run. Para no dispararlo en cada PR:
- **`evals:smoke`** — 1-2 convenios representativos, siempre en PR (~0.10-0.20€ por PR).
- **`evals:full`** — 10 convenios, solo antes de release o mediante label `run-full-evals` en el PR.

### 7.3 Deploy por tag: extender `release.yml` o crear `indexer-release.yml`

**Opción A (recomendada)**: crear workflow separado `indexer-release.yml` con el mismo trigger `v*` pero desacoplado del frontend. Ventaja: si el deploy de Vercel falla, el del indexer no se ve afectado (y viceversa). Los tags `v*` disparan ambos en paralelo.

```yaml
name: Release Indexer (Supabase)
on:
  push:
    tags:
      - 'v*'

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with: { deno-version: v2.x }

      - name: Typecheck & tests
        run: |
          deno task typecheck
          deno task test

      - name: Evals full (golden set completo)
        run: deno task evals:full
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
          LLAMAPARSE_API_KEY: ${{ secrets.LLAMAPARSE_API_KEY }}

      - name: Setup Supabase CLI
        uses: supabase/setup-cli@v1
        with: { version: latest }

      - name: Deploy Edge Function (indexer)
        run: |
          supabase functions deploy indexer \
            --project-ref ${{ secrets.SUPABASE_PROJECT_REF }} \
            --no-verify-jwt   # o con JWT, según diseño de auth
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
```

### 7.4 Deploy de otras Edge Functions (chat, etc.)

Actualmente `supabase/functions/chat/` se despliega a mano. Aprovechando este refactor tiene sentido incluirlas en el mismo `indexer-release.yml` (o renombrarlo `supabase-release.yml`) y desplegar todas las funciones que hayan cambiado desde el tag anterior. Fuera del scope del refactor del indexer, pero mencionarlo aquí para no perderlo.

### 7.5 Secretos nuevos requeridos en GitHub

- `SUPABASE_ACCESS_TOKEN` — token personal del CLI de Supabase.
- `SUPABASE_PROJECT_REF` — ref del proyecto de producción.
- `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LLAMAPARSE_API_KEY` — para evals en CI (usar cuenta con límite bajo).

---

## 8. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Haiku no da la calidad esperada | Alto | Golden set + fallback Sonnet por pase. Métricas objetivas antes de decidir. |
| Pipeline por pases más lento que one-shot | Medio | Paralelizar pases independientes (metadatos + estructura + categorías). Latencia total probable: 8-15s vs 20-30s actual. |
| Edge Function timeout (150s) | Medio | Aceptado para v1. Si >20% de convenios lo superan → migrar Pase 1-6 a Cloud Run job. |
| Pase 5 desborda `max_tokens` en Haiku | Medio | Detección de `stop_reason` + rechunk por rangos de categorías o upgrade a Sonnet solo ese pase. |
| Schema nuevo rompe el chat | Alto | Fase 1 incluye actualizar retriever y calculate-salary **antes** de reindexar. |
| Convenios sin `codigo_familia` en el PDF | Bajo | Se guarda `NULL` y se agrupa por `codigo_regcon`. No se inventa. |
| Cambios de BD sin migración limpia | Alto | Migraciones aditivas, purga controlada de BD dev, seed nuevo. |
| Deploy Supabase por tag inexistente hoy | Medio | Nuevo workflow `indexer-release.yml` (§7.3) con Supabase CLI + secretos. |

---

## 9. TL;DR

- **Salir de n8n**: sí, justificado.
- **Google ADK / LangChain**: no.
- **Genkit**: no en v1; reevaluar en Fase 5.
- **Framework recomendado**: **ninguno**; puertos hexagonales + Zod + `deno test` bastan.
- **Ubicación**: `indexer/` hermana de `src/` en **Deno**.
- **Deploy**: **Edge Function síncrona** (opción A). Cloud Run solo si datos reales lo exigen.
- **CI/CD**: nuevo `indexer-ci.yml` (PR + evals smoke) y `indexer-release.yml` (tag `v*` + evals full + `supabase functions deploy`). Alineado con `release.yml` del frontend.
- **`codigo_familia`**: solo si el PDF lo declara; si no, `NULL` y agrupación por `codigo_regcon`.
- **`max_tokens`**: `stop_reason` monitorizado en cada pase; rechunk o upgrade a Sonnet solo el pase que trunque.
- **Cambio principal de valor**: rediseñar el schema (`importes[]` con año+unidad) y BD (multi-vigencia). Es lo que resuelve los 4 fallos, no el framework.
- **Cambio principal de coste**: 6 pases Haiku 4.5 en lugar de 1 llamada Sonnet monstruo. Objetivo: ~$0.07-0.10/convenio con calidad medible.
- **Prerequisito no negociable**: golden set con `expected.json` verificado a mano antes de tocar código.
