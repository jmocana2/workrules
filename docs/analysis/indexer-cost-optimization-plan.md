# Plan de ejecución — Reducción de coste del indexer (Fases 4.1 + 4.2)

**Alcance:** solo puntos 4.1 (cambio de modelo Sonnet → Haiku con fallback) y 4.2 (filtrado del markdown enviado a Claude).
**Fuera de alcance (aplazado al refactor mayor del indexer):** 4.3 (reducir output), 4.4 (split en dos pases), 4.5 (caching avanzado), 4.6 (recortar system prompt), 4.7 (modo cheap local).
**Objetivo de coste:** ≤ 0.10 €/convenio, idealmente ~0.05 €.
**Fichero a modificar:** `n8n/Workrules-Indexer.json` (nodos `Prepare Claude Request`, `HTTP Claude API`, `Validate Perfil JSON`, y nuevos nodos añadidos).

---

## Paso 0 — Preparación (antes de tocar nada)

- [ ] **0.1** Elegir un conjunto de **3-5 convenios de referencia** ya indexados con Sonnet en local. Deben cubrir:
  - Un convenio corto y sencillo (empresa pequeña o sector simple).
  - Un convenio de hostelería/comercio con muchas categorías profesionales.
  - Un convenio con **saltos de página BOCM** que fragmenten tablas (caso conocido en el system prompt).
  - Idealmente uno largo (>200k chars de markdown).
- [ ] **0.2** Exportar de Supabase local el `perfil_data` actual de esos convenios como *baseline* (JSON en `docs/analysis/baseline-perfiles/`). Servirá para comparar diff antes/después.
- [ ] **0.3** Confirmar que existe rama nueva `feature/indexer-cost-reduction` desde `feature/optimize_indexer` (o desde `main` según Git Flow del proyecto).

---

## Fase A — Cambio de modelo a Haiku con fallback (punto 4.1)

Estrategia: primer intento siempre con **Haiku 4.5**; si el validador marca `is_valid = false` o el resultado es sospechoso, reintentar automáticamente con **Sonnet 4.5**. Así el coste medio queda cerca del de Haiku puro y solo pagamos Sonnet en los casos difíciles.

### A.1 Parametrizar el modelo en `Prepare Claude Request`
- [ ] **A.1.1** Extraer `MODEL` como parámetro leído del `$json` del item de entrada (por defecto `claude-haiku-4-5-20251001`). El nodo actual lo tiene hardcoded a `claude-sonnet-4-5`.
- [ ] **A.1.2** Añadir en el mismo nodo una variable `ATTEMPT` (1 o 2) para saber si es primer intento o reintento. En primer intento usa Haiku; en reintento usa Sonnet.
- [ ] **A.1.3** Ajustar `MAX_OUTPUT_TOKENS` a **8192** en el intento con Haiku (el output rara vez pasa de 6k y así forzamos concisión). En el reintento con Sonnet dejar 16384.
- [ ] **A.1.4** No tocar todavía el system prompt, el `temperature`, ni la truncación de input (`MAX_INPUT_CHARS`). Se cambian en Fase B.

### A.2 Ampliar el validador para detectar necesidad de reintento
- [ ] **A.2.1** En `Validate Perfil JSON`, añadir una señal booleana `needs_retry` en el output basada en criterios explícitos:
  - `validation.is_valid === false` (campos requeridos faltantes).
  - `stats.categorias === 0` (extracción vacía).
  - `stats.categorias < 3` **y** el markdown original tiene más de 50k chars (probable fallo de recall).
  - `stats.tiene_jornada === false` **y** el markdown menciona "jornada" o "horas anuales".
  - Excepción de parseo JSON incluso tras brace-matching.
- [ ] **A.2.2** Añadir `attempt` al output (viene del input, se propaga) para que el nodo condicional decida si ya se reintentó.

### A.3 Rama de reintento con Sonnet
- [ ] **A.3.1** Añadir nodo `If Needs Retry` tras `Validate Perfil JSON`:
  - Condición: `needs_retry === true && attempt === 1`.
- [ ] **A.3.2** Rama TRUE → nodo Code `Prepare Retry Request` que reconstruye el mismo payload pero con `MODEL = 'claude-sonnet-4-5'` y `attempt = 2`. Reutiliza el markdown original (leído de `Extract and clean md1`, no del intento previo).
- [ ] **A.3.3** Conectar `Prepare Retry Request` → nodo HTTP (puede reutilizar `HTTP Claude API` o crear `HTTP Claude API Retry` para mantener flujos limpios) → `Extract Perfil Claude` → `Validate Perfil JSON` (segunda pasada, ya sin más reintentos porque `attempt === 2`).
- [ ] **A.3.4** Merge de ramas: nodo `Merge Perfil Result` que toma el resultado del reintento si hubo, o el original si no. Alimenta a `Prepare Supabase Request`.

### A.4 Logging de coste y modelo usado
- [ ] **A.4.1** En `Extract Perfil Claude`, ya existe cálculo de `estimated_cost_usd` con `ratesByModel`. Confirmar que `claude-haiku-4-5-20251001` está en la tabla (ya está `claude-3-5-haiku-20241022` a $0.80/$4 — añadir la entrada para Haiku 4.5 con las mismas tarifas).
- [ ] **A.4.2** En el `perfil_data` guardado en Supabase (o en la tabla de logs si existe), incluir metadata `{ model_used, attempt_count, total_cost_usd }` para auditar coste real por convenio en producción.

### A.5 Validación Fase A
- [ ] **A.5.1** Reindexar los 3-5 convenios de referencia.
- [ ] **A.5.2** Comparar `perfil_data` nuevo vs baseline: número de categorías, salarios coincidentes, complementos, jornada. Documentar diffs relevantes.
- [ ] **A.5.3** Comprobar cuántos convenios activaron el reintento a Sonnet. Si son >30%, revisar si los criterios de `needs_retry` son demasiado agresivos.
- [ ] **A.5.4** Anotar coste real por convenio (leyendo `claude_usage.estimated_cost_usd` sumado si hubo reintento).
- [ ] **A.5.5** Criterio de éxito Fase A: coste medio ≤ 0.10 €/convenio y no se pierden categorías críticas en ninguno de los convenios de referencia.

---

## Fase B — Filtrado del markdown antes de enviarlo a Claude (punto 4.2)

Estrategia: nuevo nodo Code entre `Extract and clean md1` y `Prepare Claude Request` que reduce el markdown a solo las secciones útiles para el perfil. Conservador por defecto (mejor mandar de más que de menos).

### B.1 Diseño del filtro
- [ ] **B.1.1** Definir la lista de **secciones a incluir** (por keywords en headings `##` / `###`, case-insensitive, sin tildes):
  - Clasificación profesional / grupos profesionales / niveles retributivos / categorías profesionales.
  - Retribución / salario / tabla salarial / percepciones económicas.
  - Jornada / horario / tiempo de trabajo.
  - Complementos salariales / pluses.
  - Horas extraordinarias / horas extra.
  - Periodo de prueba.
  - Vacaciones.
  - Anexos que contengan "tabla" o "salari" en el título.
  - **Ámbito** funcional/territorial/temporal + **vigencia** (para el campo `ambito` y `vigencia`).
- [ ] **B.1.2** Definir **secciones a descartar** explícitamente:
  - Preámbulo / exposición de motivos.
  - Disposiciones adicionales / transitorias / finales / derogatorias (salvo que contengan "salari" o "retribuc").
  - Firmas, sellos, comisión negociadora (listado de firmantes).
  - Anexos administrativos que no sean tablas (procedimientos de mediación, textos legales referenciados, códigos éticos genéricos).
- [ ] **B.1.3** Criterio de segmentación: dividir por headings `#`, `##`, `###`. Para cada sección decidir keep/drop según su título y (opcionalmente) primeras 200 palabras del contenido.
- [ ] **B.1.4** Mantener siempre las primeras N líneas del markdown (títulos del convenio, código REGCON) para no perder metadatos básicos.

### B.2 Implementación del nodo `Filter Markdown for Profile`
- [ ] **B.2.1** Añadir nodo Code tras `Extract and clean md1`, antes de `Prepare Claude Request`.
- [ ] **B.2.2** Input: `markdown_completo` del convenio. Output: `markdown_filtrado` + `markdown_original_length` + `markdown_filtered_length` + `sections_kept` + `sections_dropped`.
- [ ] **B.2.3** Función de normalización de títulos: lowercase, sin tildes, sin puntuación.
- [ ] **B.2.4** Regex/match por keyword list de B.1.1 y B.1.2. En caso de duda (título ambiguo), **incluir por defecto** (conservador).
- [ ] **B.2.5** Log de la reducción: `console.log('Filtrado: X chars → Y chars (Z% reducción, kept N secciones, dropped M)')`.
- [ ] **B.2.6** Salvaguarda: si el filtrado deja menos del **30% del markdown original** o menos de **5000 chars**, **descartar el filtrado y pasar el markdown completo** (probable falso positivo en la detección de secciones).

### B.3 Integración con `Prepare Claude Request`
- [ ] **B.3.1** Cambiar el nodo `Prepare Claude Request` para leer `markdown_filtrado` en lugar de `markdown_completo`.
- [ ] **B.3.2** Bajar `MAX_INPUT_CHARS` de 250.000 a **120.000** (con filtrado, un convenio grande debería quedar bien por debajo).
- [ ] **B.3.3** Añadir al user prompt una línea al principio del bloque de texto:
  > `NOTA: Este documento ha sido pre-filtrado para incluir solo las secciones relevantes para el perfil (clasificación profesional, salarios, jornada, complementos, etc.). No esperes el texto completo del convenio.`
- [ ] **B.3.4** Propagar `markdown_original_length` y `markdown_filtered_length` al output para logging.

### B.4 Validación Fase B
- [ ] **B.4.1** Con los mismos 3-5 convenios de referencia, reindexar con filtrado activo + Haiku (Fase A ya aplicada).
- [ ] **B.4.2** Comparar `perfil_data`:
  - **Categorías profesionales**: número y salarios deben coincidir con baseline dentro de ±5%.
  - **Complementos**: no debe perderse ninguno que estuviera en el baseline (si se pierde alguno, revisar si estaba en una sección descartada por error).
  - **Jornada, vacaciones, horas extra**: valores exactos.
- [ ] **B.4.3** Medir reducción media de input (chars enviados a Claude). Objetivo: **50-70% de reducción**.
- [ ] **B.4.4** Medir coste medio por convenio tras Fase A + Fase B combinadas. Objetivo: **≤ 0.05 €/convenio**.
- [ ] **B.4.5** Verificar que la salvaguarda de B.2.6 no se dispara en ningún convenio de referencia (si se dispara, ajustar keyword list).

---

## Paso final — Cierre

- [ ] **F.1** Actualizar `docs/analysis/indexer-cost-optimization.md` con los resultados reales medidos (coste antes/después, % reintentos, % reducción input).
- [ ] **F.2** Actualizar el nombre del workflow en `n8n/Workrules-Indexer.json` a algo tipo `Workrules Convenios - I1.10 (Haiku + Filter + Fallback)` para dejar trazabilidad.
- [ ] **F.3** Commit + PR desde `feature/indexer-cost-reduction` a `main` (o rama que corresponda según Git Flow).
- [ ] **F.4** Nota para el refactor mayor pendiente: dejar TODOs en el workflow marcando dónde aplicar los puntos 4.3-4.7 cuando llegue el refactor completo.

---

## Rollback

Si algo va mal en producción:
- El cambio está confinado al workflow n8n; **rollback = restaurar el JSON anterior** desde git y reimportarlo en n8n.
- Los convenios ya indexados con el nuevo pipeline mantienen su `perfil_data` — si se detecta pérdida de calidad, se pueden **re-indexar individualmente** con el flujo antiguo restaurado.
- No hay cambios de esquema en Supabase, ni en el frontend, ni en las Edge Functions. Riesgo aislado.
