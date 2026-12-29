# Análisis de costes del indexador de convenios

**Fecha:** 2026-08-11
**Objetivo:** reducir de ~0.5 €/convenio a **≤ 0.1 €/convenio** (ideal < 0.05 €).
**Fuente:** `n8n/Workrules-Indexer.json`

---

## 1. Mapa de llamadas a modelos por convenio

El flujo hace **3 llamadas a proveedores de IA por convenio**:

| # | Nodo n8n | Proveedor | Modelo | Función |
|---|----------|-----------|--------|---------|
| 1 | `HTTP Claude Classifier` | Anthropic | `claude-haiku-4-5-20251001` | Capa 2: clasifica si el documento es convenio/BOE/no laboral (gating) |
| 2 | `HTTP Claude API` | Anthropic | **`claude-sonnet-4-5`** | Extrae el **perfil JSON estructurado** del convenio (categorías, salarios, complementos, jornada, etc.) |
| 3 | `HTTP Request OpenAI Embeddings` | OpenAI | `text-embedding-3-small` | Embeddings de los chunks para RAG |

Además hay una llamada externa a **LlamaParse** (parsing PDF → markdown) que tiene su propio coste, pero queda fuera de este análisis (no es LLM Anthropic).

---

## 2. Desglose de coste por llamada

Tarifas por 1M tokens (Anthropic + OpenAI, agosto 2026):

| Modelo | Input | Output |
|--------|-------|--------|
| Haiku 4.5 | $0.80 | $4.00 |
| Sonnet 4.5 | $3.00 | $15.00 |
| Opus 4.7 | $15.00 | $75.00 |
| text-embedding-3-small | $0.02 | — |

### 2.1 Clasificador (Haiku 4.5) — **NO es el problema**

Configuración actual (`Prepare Classifier Request`):
- `max_tokens: 256`
- `temperature: 0`
- Input truncado a **12.000 chars ≈ 3.000 tokens**
- System prompt con `cache_control: ephemeral`

**Coste por convenio:**
- Input: 3.000 × $0.80/M ≈ **$0.0024**
- Output: 100 × $4.00/M ≈ **$0.0004**
- **Total: ~$0.003 ≈ 0,003 €**

→ Este nodo es despreciable. **No tocar.**

### 2.2 Embeddings OpenAI — **NO es el problema**

- `text-embedding-3-small` a $0.02/M tokens.
- Un convenio típico ronda 20k-60k tokens de contenido total en chunks.
- **Coste: ~$0.0004 – $0.0012 por convenio.**

→ Despreciable. **No tocar.**

### 2.3 Extracción del perfil (Sonnet 4.5) — **AQUÍ está el 95%+ del gasto**

Configuración actual (`Prepare Claude Request`):
```js
const MODEL = 'claude-sonnet-4-5';
const MAX_OUTPUT_TOKENS = 16384;
const TEMPERATURE = 0;
const MAX_INPUT_CHARS = 250000;   // ~62.500 tokens de input
```

Además:
- **System prompt enorme** (~4-5 KB con muchísimos ejemplos "few-shot": 4 ejemplos de categorías, ejemplo largo de salto de página BOCM, ejemplo de `valores_posibles`, formato JSON detallado…). Va con `cache_control: ephemeral` — bien, pero la caché ephemeral solo dura 5 min y **cada convenio nuevo escribe caché sin reutilizar la lectura**, salvo que se suban varios convenios seguidos.
- **User prompt**: repite instrucciones y añade el markdown completo del convenio (hasta 250k chars).
- **Output**: el JSON puede fácilmente pasar de 4k-10k tokens con muchas categorías + sinónimos + complementos + valores posibles + notas de extracción.

**Coste típico por convenio (escenario medio):**
- Input: 50.000 tokens × $3/M = **$0.15**
- Output: 6.000 tokens × $15/M = **$0.09**
- **Total: ~$0.24 (~0.22 €)**

**Coste caso peor (convenio largo, muchas categorías):**
- Input: 62.500 tokens × $3/M = **$0.19**
- Output: 12.000 tokens × $15/M = **$0.18**
- **Total: ~$0.37 (~0.35 €)**

Si además hay reintentos por JSON inválido (el flujo tiene brace-matching en `Validate Perfil JSON`, señal de que a veces la respuesta viene rota) se puede llegar fácilmente a los **0.5 €/convenio** observados.

**Conclusión clara: el 90-95 % del coste está en la llamada de extracción de perfil con Sonnet 4.5.**

---

## 3. Por qué el coste se ha disparado

Cuatro factores multiplicativos:

1. **Modelo caro para la tarea**: Sonnet 4.5 a $3/$15 por millón. La extracción JSON estructurada NO requiere razonamiento de frontera; es una tarea de "leer y mapear a esquema". Haiku la haría razonablemente bien.
2. **Input muy largo (hasta 62k tokens)**: se está mandando el markdown *completo* del convenio, incluidos anexos administrativos, disposiciones transitorias, firmas y páginas de BOCM ya limpiadas parcialmente pero aún ruidosas.
3. **Output muy largo (max 16k tokens)**: el esquema pide TODO — categorías con sinónimos exhaustivos, mapeo de establecimientos, complementos, valores_posibles, notas… Cada convenio genera miles de tokens de salida.
4. **Prompt caching mal aprovechado**: solo hay 1 breakpoint de caché en el system prompt. En pruebas (subidas espaciadas), la caché ephemeral (5 min TTL) expira antes de la siguiente subida y **no aporta nada**. La escritura de caché incluso es *más cara* que el input normal (+25%).

---

## 4. Palancas de reducción de coste

Ordenadas por impacto/riesgo:

### 4.1 Cambiar Sonnet 4.5 → Haiku 4.5 en la extracción de perfil ⭐⭐⭐

**Ahorro directo: ~3.75x** (Sonnet input $3 → Haiku input $0.80; output $15 → $4).
- Coste esperado: **~$0.06-$0.09 por convenio (~0.06-0.08 €)**. Ya cumple el objetivo por sí solo.

**Riesgo de calidad**: medio.
- Haiku 4.5 es competente en extracción estructurada JSON.
- Puede tener más problemas con:
  - Detección de saltos de página BOCM que fragmentan tablas (el system prompt tiene un ejemplo específico para esto).
  - Reconciliación semántica de categorías profesionales entre secciones separadas.
  - Convenios muy largos con jerarquías complejas de grupos/niveles.
- **Mitigación**: mantener Sonnet como fallback si Haiku falla la validación (el flujo ya tiene `Validate Perfil JSON` con `is_valid`). Se puede añadir un branch de reintento con Sonnet solo cuando Haiku produce un perfil con `missing_fields` o menos de N categorías.

**Recomendación**: probar Haiku con 5-10 convenios ya indexados con Sonnet y comparar los JSON resultantes (categorías extraídas, salarios, precisión). Si la calidad es aceptable, migrar.

### 4.2 Reducir el input enviado ⭐⭐⭐

Ahora se envía el markdown completo (hasta 250k chars). Muchísimo de ese contenido **no aporta** a la extracción del perfil:
- Preámbulos, exposiciones de motivos.
- Disposiciones transitorias, finales, derogatorias.
- Firmas, anexos administrativos (procedimientos de mediación, textos legales referenciados).
- Encabezados/pies de página BOCM/BOE ya extraídos por LlamaParse.

**Estrategia**: antes de mandar a Claude, filtrar el markdown a las secciones relevantes para el perfil:
- Clasificación profesional / grupos / niveles
- Tablas salariales
- Jornada
- Complementos salariales / retribución
- Horas extra
- Periodo de prueba
- Vacaciones

Se puede hacer con un nodo Code adicional que use heurística de headings (`## Retribución`, `## Jornada`, `## Anexo I - Tablas`, etc.) y descarte el resto o lo colapse. Reducciones típicas: **50-70% del input**.

**Ahorro estimado**: 40-60% adicional sobre lo que ya ahorre el cambio de modelo.
**Riesgo de calidad**: bajo si la heurística es conservadora (mejor incluir de más que de menos). Añadir tests con convenios reales.

### 4.3 Reducir el output pedido ⭐⭐

El JSON actual pide muchas cosas *"por si acaso"* que quizá no se están usando en el frontend/backend:
- `sinonimos` exhaustivos por categoría (variaciones de género + sinónimos + variaciones singular/plural). En convenios grandes puede ocupar 30-40% del JSON output. **Verificar cuánto se usa realmente en `_shared/application/chat/`.**
- `notas_extraccion`.
- `valores_posibles` con arrays largos por variable.
- `complementos` con `excepcion` detallada.

**Acciones**:
- Bajar `MAX_OUTPUT_TOKENS` de 16384 a **6000-8000** como límite duro (fuerza a Claude a ser más conciso).
- Recortar el system prompt eliminando ejemplos redundantes (los 4 ejemplos de categorías podrían ser 1-2). Eso también baja el input.
- Considerar quitar `sinonimos` del prompt si el matching en query time se hace por embedding o fuzzy match; si sí se usan, considerar generarlos con un segundo pase con Haiku barato solo sobre los `nombre` extraídos.

**Ahorro estimado**: 20-40% del output.
**Riesgo**: bajo si se auditan los consumidores del `perfil_data`.

### 4.4 Split en dos pases (Haiku doble) ⭐⭐

En lugar de "una llamada monstruo con Sonnet" hacer dos llamadas pequeñas con Haiku:
1. **Pase 1 (metadatos + estructura)**: convenio, ámbito, vigencia, jornada, vacaciones, horas extra, periodo de prueba, complementos. Input: ~15k tokens filtrados, output: ~1.5k tokens.
2. **Pase 2 (categorías + salarios)**: solo la sección de clasificación profesional y tablas salariales. Input: ~10k tokens, output: ~3k tokens.

**Coste estimado combinado**: **~$0.04-$0.06 (~0.04-0.05 €)**.
**Ventaja añadida**: cada pase es más focalizado → menos alucinaciones, menos errores de parseo JSON, menos reintentos.
**Riesgo**: complejidad del workflow. Requiere refactor de n8n y del validador.

### 4.5 Prompt caching mejor aprovechado ⭐

- Añadir **breakpoint de caché también en el user prompt** hasta el marcador `TEXTO DEL CONVENIO:`. Todo el bloque de instrucciones repetido del user prompt (párrafos 1-12 + ejemplos + formato de salida) es idéntico entre convenios.
- Al subir varios convenios seguidos en pruebas, la 2ª+ llamada leería la caché (10% del coste input) en vez de escribirla.
- Considerar `cache_control: { type: '1h' }` en lugar de `ephemeral` si Anthropic lo tiene disponible en la cuenta (extended cache, TTL 1h). En modo desarrollo con tests, esto es clave.

**Ahorro estimado**: 20-40% del input **si hay agrupación temporal** de subidas. Cero si son subidas espaciadas > 5 min.

### 4.6 Simplificar / acortar el system prompt

El system prompt actual tiene ~4-5 KB con:
- 11 reglas
- 4 ejemplos completos de categorías (uno con salto de página BOCM largo)
- Formato JSON con anotaciones
- Ejemplos de valores_posibles

Se puede recortar 30-50% sin perder mucha calidad. Cada 1000 tokens de system prompt que quitas es ~$3 por millón de convenios ahorrados en Sonnet, o ~$0.80/M en Haiku. Con caching, poco impacto; sin caching, es notable.

### 4.7 Modo "borrador" para pruebas locales ⭐

Añadir una variable de entorno `INDEXER_MODE=cheap` que:
- Fuerce Haiku en ambos nodos.
- Reduzca `MAX_INPUT_CHARS` a 50.000.
- Reduzca `MAX_OUTPUT_TOKENS` a 4000.
- Omita la generación de embeddings (o los haga de un subconjunto).

Para las pruebas locales que solo quieren verificar que el pipeline funciona, esto puede bajar a **~$0.01/convenio (~0.01 €)**.

---

## 5. Calidad vs coste — ¿es viable perder algo?

Análisis honesto:

| Palanca | Riesgo real de degradación | Impacto en producto |
|---------|---------------------------|---------------------|
| Sonnet → Haiku | Medio en categorías profesionales complejas y saltos BOCM | Podría afectar precisión de cálculo salarial en 5-15% de casos borde |
| Filtrar input a secciones relevantes | Bajo si es conservador; alto si se pasa | Puede omitir un complemento que estaba en una disposición adicional |
| Reducir output/sinónimos | Bajo si sinónimos no se usan en RAG; alto si sí | Peor recall en búsquedas por categoría |
| Split en dos pases Haiku | Bajo (más focalizado suele mejorar) | Añade fragilidad al workflow |
| Prompt caching | Cero | Ninguno |

**Recomendación de compromiso viable:**
- **En producción** (subidas de convenios reales): Haiku + filtrado conservador de input + reducir max_output_tokens. Objetivo ~0.06-0.08 €/convenio. Añadir fallback a Sonnet si validación falla.
- **En local/pruebas**: modo `cheap` (Haiku + input recortado + sin sinónimos). Objetivo ~0.01-0.02 €/convenio.

---

## 6. Plan de acción propuesto (por fases)

### Fase 1 — Quick win (1-2h de trabajo, sin refactor)
1. Cambiar `MODEL` en `Prepare Claude Request` a `claude-haiku-4-5-20251001`.
2. Bajar `MAX_OUTPUT_TOKENS` de 16384 a 8000.
3. Añadir breakpoint de `cache_control` en el user prompt (bloque de instrucciones, antes de `TEXTO DEL CONVENIO:`).
4. Reindexar 5 convenios de prueba con Haiku y comparar `perfil_data` con la versión Sonnet (categorías, salarios, complementos).
- **Coste esperado tras Fase 1: ~0.06-0.10 €/convenio.**

### Fase 2 — Si Fase 1 pierde calidad aceptable, añadir fallback (2-4h)
5. Añadir nodo condicional tras `Validate Perfil JSON`: si `is_valid = false` o `stats.categorias < N`, reintentar con Sonnet.
- Coste esperado: ~0.06 € en el 85% + ~0.25 € en el 15% que reintenta = **~0.09 €/convenio promedio.**

### Fase 3 — Filtrado de input (4-8h)
6. Añadir nodo `Filter Markdown for Profile` que descarte secciones no relevantes (preámbulo, disposiciones finales, anexos administrativos).
7. Meter en el prompt un marcador de "documento pre-filtrado" para que Claude no espere el texto completo.
- **Coste esperado tras Fase 3: ~0.03-0.05 €/convenio.**

### Fase 4 — Modo local barato (2h)
8. Variable `INDEXER_MODE=cheap` con overrides agresivos para pruebas.
- **Coste local: ~0.01 €/convenio.**

### Fase 5 — Split en dos pases (opcional, refactor mayor)
9. Solo si Fases 1-4 no cumplen objetivo o la calidad con Haiku es insuficiente.

---

## 7. TL;DR

- **95%+ del coste está en el nodo `HTTP Claude API` (extracción de perfil con Sonnet 4.5)**. Los otros dos son despreciables.
- **Causa raíz**: modelo muy caro (Sonnet) + input muy largo (hasta 62k tokens) + output muy largo (hasta 16k tokens).
- **Solución más rentable**: cambiar a **Haiku 4.5** en ese nodo. Solo con eso se pasa de ~0.25-0.50 €/convenio a ~0.06-0.10 €/convenio — objetivo cumplido.
- **Con Haiku + filtrado de input + max_output menor**: alcanzable **~0.03-0.05 €/convenio** en producción.
- **Con modo cheap local**: **~0.01 €/convenio** para pruebas.
- **Riesgo asumido**: posible degradación menor en categorías profesionales con tablas fragmentadas por saltos de página BOCM. Mitigable con fallback a Sonnet cuando la validación falle.
