# Replanteamiento de WorkRules — octubre 2026

**Fecha:** 2026-10-30
**Estado:** Propuesta para revisión. No hay código asociado todavía. El paso 3 de la hoja de ruta (indexer) queda condicionado a la prueba de [ADR-004](../adr/004-catalogo-bajo-demanda-sin-rag.md) (diciembre de 2026).
**Documentos relacionados:**
- [`dominio-convenios.md`](./dominio-convenios.md) — diseño del dominio (convenio, publicaciones, tablas), primer paso de esta hoja de ruta.
- [`indexer-refactor-analysis.md`](./indexer-refactor-analysis.md) — análisis del refactor del indexer (agosto 2026). Sus decisiones de runtime (Deno), ubicación (`indexer/`) y "sin framework" se mantienen; las de modelo, coste, `codigo_familia` y pipeline quedan revisadas aquí.
- [`indexer-cost-optimization.md`](./indexer-cost-optimization.md) y [`indexer-cost-optimization-plan.md`](./indexer-cost-optimization-plan.md) — **histórico**. Ver §4.

---

## 0. Contexto

WorkRules nació como TFM (entregado y aprobado en junio de 2026). La nueva fase es convertirlo en un producto publicable. Entre agosto y octubre de 2026 han cambiado tres cosas que obligan a revisar las premisas del proyecto:

1. **Modelos y precios.** Claude Haiku 5.5 cuesta $0,10 / $0,50 por millón de tokens (entrada/salida, prompts ≤100K), 10 veces menos que Haiku 4.5. Todos los modelos actuales tienen 1M de contexto.
2. **Capacidades de la API.** PDF como entrada directa (texto + imagen de cada página), salida estructurada validada contra schema, citas con número de página, caché de prompt con lecturas al 5-10 % del precio, Batch API al 50 %.
3. **Lo que hemos aprendido de los PDFs reales** al preparar el golden set (ver [`dominio-convenios.md`](./dominio-convenios.md) §1): el problema principal no es leer el PDF sino saber **qué documento y qué dato están vigentes**.

---

## 1. ¿Un chat generativo general ya resuelve el problema?

Pregunta de control: *"¿Cuánto cobra una gobernanta en hostelería de Madrid?"*.

**Lo que ya no es problema** (y el brief daba como argumento principal):
- Leer un convenio entero: cabe completo en contexto (60-100K tokens).
- Calcular: los modelos ejecutan código; la aritmética es exacta.

**Lo que sigue fallando**, comprobado con el PDF real del convenio de Hostelería de Madrid (BOCM 2024):
- La palabra **"gobernanta" no aparece en el convenio**. Las tablas usan ocupaciones antiguas más equivalencias con el Acuerdo Laboral Estatal de Hostelería. Alguien tiene que decidir a qué fila corresponde.
- La respuesta depende de **año** (tablas 2023, 2024, 2025), **sección** de establecimiento y **categoría** (Lujo, Primera… Cuarta), más un plus de convenio de 11 meses, manutención e importes diarios. La respuesta correcta empieza por preguntar, no por dar una cifra.
- **Vigencia**: ese convenio cubre 2023-2025 y estamos en octubre de 2026. Un chat con búsqueda web usa lo primero que encuentra.
- **La tabla engaña**: al extraer el texto del PDF, las columnas de "Personal de comedor" quedan descolocadas.
- En Málaga el salario de 2026 **no aparece en ninguna tabla**: se publica la tabla de 2022 y porcentajes de subida con revisión por IPC y tope. Hay que calcularlo.
- Cuando falla, **no avisa**: da un número plausible, sin trazabilidad.

**Conclusión.** Un chat general acierta algunas veces. Para RRHH o una ETT eso no es usable. El valor de WorkRules ya no es "una IA que lee convenios" (eso es una commodity), sino:

1. El documento correcto y su **estado vigente** (convenio + modificaciones + revisiones).
2. **Datos verificados** contra el PDF, con página.
3. Hacer las **preguntas que faltan** (las dimensiones de la tabla).
4. **Cálculo determinista**, incluidas subidas porcentuales, IPC y SMI.
5. **Trazabilidad**: cada cifra enlaza a su publicación y página.

**Medición propuesta** (en vez de opinión): pasar el golden de preguntas (§9, paso 2) por ChatGPT, Claude.ai y Gemini con búsqueda web y puntuar. Sirve como validación y como argumento comercial.

---

## 2. Premisas del brief revisadas

| Premisa del brief (2025-2026) | Estado en octubre 2026 |
|---|---|
| "Las IAs no son calculadoras" | Superada: ejecución de código. Mantenemos cálculo determinista por trazabilidad, no por incapacidad. |
| "La trampa del PDF" (tablas complejas) | **Sigue vigente** para extracción de texto; mejora mucho leyendo la página como imagen. |
| "Corte de conocimiento" | **Sigue vigente** y es el núcleo: vigencia, modificaciones, revisiones. |
| "Ambigüedad legal si/entonces" | **Sigue vigente**. Requiere el texto completo, no fragmentos. |
| RAG con embeddings como diferenciador | Revisado: ver §3. |
| Indexar los 100 convenios más usados | Se mantiene como objetivo de cobertura **verificada**; el resto, bajo demanda (§6). |
| Presupuesto 100 €/mes | Se mantiene como restricción. Ver §4. |

---

## 3. Embeddings y RAG: qué ha cambiado

### 3.1 Qué es realmente un embedding

Un embedding es una **representación numérica para buscar por significado**. En un sistema RAG, los vectores **no los lee el modelo**: los usa el buscador para decidir qué trozos de texto se meten en el prompt. Claude siempre recibe texto (o imágenes). La idea de que "a la IA le va mejor si todo está vectorizado" mezcla el buscador con el generador.

### 3.2 Por qué RAG con embeddings fue el estándar (2023-2024)

| Motivo | Entonces | Ahora |
|---|---|---|
| **Límite físico** | Contextos de 4K-32K, luego 100-200K. Un convenio de 75K no cabía o lo llenaba. | 1M de contexto. Un convenio ocupa el 7-10 %. |
| **Coste** | GPT-4 a ~$30/M de entrada. Mandar el documento entero en cada pregunta era prohibitivo. | Haiku 5.5 a $0,10/M; caché de prompt al 5-10 %. |
| **Calidad con contexto largo** | Degradación conocida ("lost in the middle"). | Mejorada sustancialmente en los modelos actuales. |
| **Latencia** | Prompts largos, lentos. | Con caché, el prefijo cacheado apenas añade latencia. |

Es decir: era **sobre todo por límite y coste**, y en parte por calidad.

### 3.3 Qué sigue siendo verdad

- **Si el corpus no cabe, hace falta buscar.** Miles de convenios no caben en un prompt. Elegir *qué convenio* sigue siendo un problema de recuperación.
- **Coste por pregunta a escala.** RAG manda 5-10K tokens por pregunta; contexto completo, 60-100K. La caché compensa solo si las preguntas sobre el mismo convenio llegan dentro de la ventana de caché.
- **Embeddings siguen siendo útiles** para buscar por significado entre muchos documentos ("¿qué convenios de hostelería tienen plus de idiomas?").

### 3.4 Qué significa para WorkRules

Las consultas **siempre se hacen sobre un convenio concreto**, y un convenio cabe entero. Dentro de un convenio, trocear tiene costes de precisión:
- Rompe tablas.
- Separa condiciones que viven en artículos distintos (el plus en el art. 31, la excepción en el art. 45, el importe en el anexo).
- Un fallo de recuperación produce una respuesta segura y equivocada.

| Pieza actual | Propuesta |
|---|---|
| Trozos + embeddings para preguntas generales | **Candidato a desaparecer**: texto completo del convenio vigente en contexto, con caché y citas por página. Decisión condicionada a medirlo (§9). |
| Perfil estructurado + cálculo | **Núcleo del producto**. Se rediseña en [`dominio-convenios.md`](./dominio-convenios.md). |
| Elegir convenio y versión | Metadatos (código, ámbito, provincia, sector, fechas) + búsqueda de texto de Postgres. Embeddings de resúmenes solo si hace falta. |
| Caché semántica (umbral 0,95) | **Riesgo de precisión**: dos preguntas casi iguales con variables distintas (4 vs 5 estrellas) pueden superar el umbral. Ya se mitigó metiendo las variables en la clave (`rag/cache-key.ts`), pero sigue siendo una similitud aproximada aplicada a un dato exacto. Para cálculos: caché **exacta** por (convenio, fecha de vigencia, parámetros normalizados). Además tiene un problema de permisos (§7). |

Si el texto completo gana en las mediciones, **OpenAI deja de ser necesario** (solo se usa para embeddings) y **LlamaParse probablemente también** (§4.1).

---

## 4. Costes

> Todas las cifras son **estimaciones** con precios de octubre de 2026 y tamaños calculados a partir del texto real de los 8 PDFs del golden. Se deben confirmar con `count_tokens` (gratuito) en cuanto haya clave de API en el entorno. 1 $ ≈ 1 €.

### 4.1 Tamaño de un convenio

| Convenio | Páginas | Solo texto | PDF directo (texto + imagen/página) |
|---|---|---|---|
| Consultoría TIC | 46 | ~73K tokens | ~146K tokens |
| Financiera El Corte Inglés | 44 | ~70K | ~140K |
| Hostelería Madrid | 57 | ~83K | ~175K |
| Hostelería Málaga 2018 | 77 | ~97K | ~221K |
| Oficinas Madrid | 36 | ~62K | ~119K |

La imagen por página se ha estimado en ~1.600 tokens; es la cifra menos fiable de la tabla. Un convenio típico: **~75K tokens como texto, ~150K como PDF**.

Haiku 5.5 cobra $0,50 / $2,50 (5 veces más) si el prompt supera 100K tokens. Por eso **mandar el PDF entero con Haiku encarece 5×**; mandar texto + solo las páginas de tablas como PDF no.

### 4.2 Indexar un convenio (una vez por publicación)

Indexar = extraer metadatos, tablas y condiciones en formato estructurado, y verificar cada importe contra el texto del PDF (verificación en código, gratis). Salida estimada: ~20K tokens (tablas completas + razonamiento a esfuerzo bajo).

| Estrategia | Coste aprox. |
|---|---|
| **Texto + páginas de tablas como PDF, Haiku 5.5** (recomendada a validar) | **~0,03 €** |
| Solo texto, Haiku 5.5 | ~0,02 € (riesgo: tablas descolocadas) |
| PDF entero, Haiku 5.5 (>100K) | ~0,13 € |
| Solo texto, Sonnet 5.5 | ~0,35 € |
| PDF entero, Sonnet 5.5 | ~0,50 € |
| PDF entero, Opus 5.5 | ~1,00 € |
| Embeddings OpenAI del convenio (actual) | ~0,002 € (irrelevante en coste) |

- Ejecución completa del golden set (8 PDFs) con la estrategia recomendada: **~0,25 €**, ~0,12 € con Batch API.
- Un convenio privado subido por un usuario cuesta lo mismo que uno público: **~0,03 €** con Haiku 5.5, hasta ~0,50 € si la calidad obliga a Sonnet.
- El coste real lo decide el golden: se usa el modelo más barato que pase los umbrales.

### 4.3 Una consulta de chat con el convenio completo en contexto

Supuestos: ~75K tokens de convenio (texto), ~4K de pregunta + historial + instrucciones, ~4K de salida (respuesta + razonamiento). Caché de 5 minutos.

| Modelo | 1.ª pregunta (escribe caché) | Siguientes (<5 min) | Sesión de 5 preguntas |
|---|---|---|---|
| **Opus 5.5** | ~0,46 € | ~0,10 € | **~0,86 €** |
| Opus 5.5 con PDF entero (~150K) | ~0,83 € | ~0,11 € | ~1,27 € |
| **Sonnet 5.5** | ~0,23 € | ~0,06 € | **~0,45 €** |
| **Haiku 5.5** | ~0,01 € | ~0,003 € | **~0,03 €** |
| Referencia: RAG actual (Sonnet 4.5, ~10K tokens) | ~0,05 € | ~0,05 € | ~0,25 € |

Notas importantes:
- **El modelo no tiene el PDF "en disco" ni memoria.** Cada pregunta reenvía el convenio completo y se cobra. La Files API evita re-subir los bytes, pero los tokens se cobran igual. Lo que abarata es la **caché**.
- La caché es por prefijo idéntico **a nivel de organización**: si dos usuarios preguntan por el mismo convenio en la misma ventana, el segundo lee de caché. Los convenios populares se mantienen "calientes".
- Con Opus, **la salida pesa más que la entrada cacheada** ($20/M de salida).
- **El cálculo de salario no necesita el convenio completo**: usa las tablas estructuradas (unos pocos K tokens) y cálculo en código. Coste ≈ 0,002 € con Haiku, ≈ 0,03 € con Sonnet.

### 4.4 Viabilidad con 100 €/mes

| Configuración | Sesiones de 5 preguntas al mes |
|---|---|
| Opus 5.5 con convenio completo | ~115 |
| Sonnet 5.5 con convenio completo | ~220 |
| Haiku 5.5 con convenio completo | ~3.300 |
| Enrutado: cálculo con tablas (Haiku) + preguntas generales con Haiku, escalado a Sonnet solo si hace falta | del orden de 2.000-3.000 |

**Conclusión:** Opus 5.5 sobre el convenio completo en cada consulta **no es viable** para un producto abierto con este presupuesto; sí puede serlo como opción premium o para casos difíciles. La viabilidad depende de que **Haiku 5.5 dé la calidad necesaria**, y eso se mide con el golden de preguntas, no se supone.

---

## 5. Arquitectura objetivo

```mermaid
flowchart LR
  subgraph Fuentes
    BOE[BOE API datos abiertos]
    BOP[Boletines provinciales<br/>bajo demanda]
    UP[Subida privada<br/>del usuario]
  end

  subgraph Ingesta["Indexer (Deno)"]
    REG[Registrar publicación<br/>código + expediente + fecha]
    EXT[Extraer datos estructurados<br/>Haiku 5.5 + salida con schema]
    VER[Verificar importes<br/>contra el texto del PDF]
  end

  subgraph Dominio["Dominio (código, sin LLM)"]
    COMP[Componer estado vigente<br/>convenio + modificaciones]
    CALC[Motor de cálculo<br/>tablas, % , IPC, SMI]
  end

  subgraph Chat
    SEL[Elegir convenio<br/>metadatos + FTS]
    QA[Preguntas generales<br/>texto completo + caché + citas]
    SAL[Cálculo salarial<br/>tablas + motor]
  end

  BOE --> REG
  BOP --> REG
  UP --> REG
  REG --> EXT --> VER --> COMP
  COMP --> CALC
  SEL --> QA
  SEL --> SAL
  COMP --> QA
  CALC --> SAL
```

- **Indexación en dos niveles**: registrar una publicación (metadatos + texto) es casi gratis y basta para preguntas generales; la extracción verificada de tablas habilita el cálculo exacto.
- **Niveles de confianza visibles al usuario**: *verificado* (revisado por humano, como el golden) y *extraído automáticamente* (pasa la verificación literal contra el PDF).

---

## 6. Fuentes y Watchdog

> **Sustituido por [`abastecimiento-convenios.md`](./abastecimiento-convenios.md)**, que se cierra antes del dominio. Lo que sigue es la versión inicial, sin verificar.

| Fuente | Qué cubre | Automatización |
|---|---|---|
| **BOE** | Estatales y empresas de ámbito supraautonómico | API de datos abiertos con sumario diario. En la prueba del 2026-10-30 el servicio respondió con su formato de error (500, código 101) para tres fechas; hay que verificar la ruta y si interfiere el proxy. El código de convenio se extrae con expresión regular de la resolución. |
| **Boletines provinciales/autonómicos** | Hostelería, comercio, construcción, oficinas… provinciales: lo más consultado | ~50 boletines con formatos distintos. Un adaptador por boletín, priorizado por demanda. |
| **REGCON** (Ministerio de Trabajo) | Todos los ámbitos, con código y expedientes | Consulta pública web. No consta API documentada; revisar si se puede automatizar y en qué condiciones. |

Estrategia de cobertura:
- **No indexar todo.** Registrar metadatos de todo lo que llegue (barato) y extraer tablas de forma **perezosa**: cuando alguien lo pida o para los ~100 más usados.
- **Cola de "pide tu convenio"** para priorizar.
- El Watchdog será sobre todo un detector de **modificaciones y revisiones salariales**, no de convenios completos. Por eso el modelo de dominio de publicaciones es prerrequisito.
- Se implementa como tarea programada del indexer en Deno, **no en n8n**.

---

## 7. Seguridad antes de publicar

### 7.1 Hallazgo pendiente de verificar: lectura de `semantic_cache`

La política RLS `"Caché legible por todos los usuarios autenticados"` (migración inicial) permite a cualquier usuario autenticado leer **toda la tabla** con su sesión, vía la API REST de Supabase. Las búsquedas del chat filtran por convenio, pero la lectura directa no. Si se cachean respuestas sobre convenios privados, otro usuario podría leerlas.

Acciones: comprobar si se cachean respuestas de convenios privados; en cualquier caso, restringir la lectura a `service_role` (la caché solo la usa la Edge Function).

### 7.2 Subida de PDFs por usuarios

| Riesgo | Mitigación |
|---|---|
| **Inyección de instrucciones** en el PDF (texto oculto, instrucciones al modelo) | Documento tratado como datos; salida con schema; verificación de cada importe contra el PDF; ni indexer ni chat tienen herramientas con efectos; lo subido nunca pasa a público sin revisión; PDF malicioso de prueba en el golden. |
| **Abuso de coste** (PDF enorme, subidas masivas) | Límite de tamaño y de páginas; comprobar que es un PDF real (cabecera, no extensión); cuota diaria por plan (hoy solo 5 subidas cada 5 min). |
| **Datos personales (RGPD)** | Anthropic, LlamaParse y OpenAI son encargados del tratamiento: contrato de encargo, política de privacidad, retención, y borrado completo (texto, extracciones, embeddings y caché). |
| **Contenido malicioso en respuestas** (enlaces, HTML) | Sanear el markdown que se renderiza; no convertir en enlace URLs que vengan del documento sin validar. |
| **Mezcla de datos privados y públicos** | Un PDF privado nunca alimenta el estado vigente de un convenio público, aunque tenga el mismo código. |

Pendientes ya documentados en [`../seguridad.md`](../seguridad.md) que siguen abiertos: CORS por allowlist, cabeceras de seguridad.

---

## 8. n8n y documentos anteriores

- **n8n queda congelado**: sigue funcionando para el MVP actual hasta que el indexer en Deno lo sustituya, pero **no se invierte más trabajo** en él (ni Fase A ni Fase B del plan de costes).
- `indexer-cost-optimization*.md`: histórico. Su análisis (el 95 % del coste estaba en la extracción con Sonnet) era correcto, pero las tarifas de Haiku 4.5 que usa están mal ($1/$5, no $0,80/$4) y su límite de salida no era 8.192 sino 64K: el error de `max_tokens` lo provocó el límite configurado en n8n.
- `indexer-refactor-analysis.md`: se mantiene Deno, `indexer/`, sin framework, golden set y CI por tag. Se revisan: modelo (Haiku 5.5), pipeline (2-3 llamadas en vez de 6 pases), LlamaParse (a comparar con PDF directo y texto), y `codigo_familia` (se elimina, ver dominio).

---

## 9. Hoja de ruta

| Paso | Contenido | Salida |
|---|---|---|
| 1 | **Visión**: reescribir el brief con el posicionamiento de §1 | `docs/brief.md` v3 |
| 1b | **Abastecimiento**: fuentes (BOE, REGCON, boletines), alta en catálogo, actualizaciones, almacenamiento y verificación a escala con una sola persona. **Definido y verificado** con pruebas reales | [`abastecimiento-convenios.md`](./abastecimiento-convenios.md) cerrado |
| 2 | **Dominio**: convenio → publicaciones → estado vigente; schema del golden; golden de extracción (lo transcribe Claude con verificación literal, lo revisa Jose); **golden de preguntas** con respuesta esperada | [`dominio-convenios.md`](./dominio-convenios.md) aprobado, golden completo |
| 3 | **Indexer en Deno**: registro de publicación + extracción verificada; comparar LlamaParse vs PDF directo vs texto | Indexer + informe de evals |
| 4 | **Chat**: contexto completo + caché + citas para preguntas generales; tablas + motor para cálculo; comparar Haiku 5.5 / Sonnet 5.5 / RAG actual con el golden de preguntas | Decisión con datos sobre embeddings y modelo |
| 5 | **Watchdog BOE** (estatales) con indexación perezosa | Cron + cola |
| 6 | **Endurecer subida privada** (§7) | Checklist de seguridad cerrada |
| 7 | **Negocio** (pagos, planes): solo cuando los datos sean fiables | — |

---

## 10. Riesgos y preguntas abiertas

| Riesgo | Mitigación |
|---|---|
| Haiku 5.5 no da la calidad necesaria | Golden de extracción y de preguntas; escalar a Sonnet solo donde falle. |
| Los costes reales difieren de las estimaciones | Medir con `count_tokens` y con el `usage` de las primeras ejecuciones antes de decidir. |
| Revisiones condicionadas al IPC (Málaga) | Motor de cálculo con datos externos (INE) y estado "provisional"; ver dominio §3.5. |
| Fuentes provinciales sin API | Cobertura por demanda; subida manual como vía permanente. |
| Responsabilidad legal | Disclaimer (brief §5.1) + nivel de confianza visible + enlace a la página exacta. |
