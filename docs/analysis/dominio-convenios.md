# Dominio de convenios — diseño para revisión

**Fecha:** 2026-10-30
**Estado:** Borrador para revisión. **No se toca código hasta aprobarlo.**
**Contexto:** paso 2 de la hoja de ruta de [`replanteamiento-2026-10.md`](./replanteamiento-2026-10.md).
**Sustituye a:** §2.1-§2.3 de [`indexer-refactor-analysis.md`](./indexer-refactor-analysis.md) (schema de importes, año actual y `codigo_familia`).

---

## 0. Objetivo y alcance

Definir **qué es un convenio para WorkRules** antes de reescribir el indexer, la BD y el chat: cómo se identifica, cómo cambia en el tiempo, qué datos aporta cada publicación y cómo se obtiene lo que está vigente en una fecha.

**Incluye:** identidad del convenio, publicaciones y sus tipos, tablas salariales, reglas de incremento, categorías y equivalencias, condiciones (jornada, vacaciones, horas extra, período de prueba), composición del estado vigente, persistencia, golden set.

**No incluye:** implementación del Watchdog, UX del chat, pagos, motor de nómina real (IRPF, Seguridad Social).

**Principio rector:** *el indexer transcribe, el dominio calcula*. Ningún LLM elige año, suma componentes, divide entre pagas, aplica porcentajes ni decide qué publicación prevalece. Todo eso es código determinista y testeado.

---

## 1. Evidencias de los PDFs reales

Todo lo de este documento sale de leer los 8 PDFs de `indexer/evals/golden/`:

| # | Hallazgo | Fuente |
|---|---|---|
| E1 | El **código de convenio es estable** entre versiones: Málaga 2018, 2020 y 2023 llevan `29000945011981`. | Cabecera de las tres resoluciones |
| E2 | Lo que cambia en cada publicación es el **nº de expediente REGCON**: `29/01/0200/2018`, `29/01/0165/2020`, `29/01/0364/2023`. | Ídem |
| E3 | Málaga 2020 (3 págs.) es una **modificación**: amplía vigencia a 2025, suspende la subida de 2021 y fija subidas para 2022-2025 **como porcentajes**, algunas ligadas al IPC con tope. *"…permaneciendo en vigor aquellos artículos que no hayan sido modificados."* | BOP Málaga 6-4-2021 |
| E4 | Málaga 2023 (18 págs.) es **modificación + revisión**: amplía vigencia a 2027, **publica las tablas de 2022** y fija subidas 2023-2027 en %, con revisión por IPC de diciembre, tope y efecto retroactivo. El salario de 2026 **no aparece en ninguna tabla**. | BOP Málaga 2-2-2024 |
| E5 | En el acta de Málaga 2020 el código aparece con una errata (`290000945011981`, 15 dígitos). | Acta, pág. 35 |
| E6 | TIC publica **tres años a la vez** (2025, 2026, 2027), salario base + plus convenio, **anuales**, por Área × Grupo × Nivel. | BOE-A-2025-7766, Anexo I, pág. 39 |
| E7 | TIC: el período de prueba va por **Área y Grupo** (A y B 6 meses, C 4, D y E 3 en áreas 1-2). Las horas extra se compensan con **descanso** +75 %; el límite remite a la ley. | Arts. 10 y 29 |
| E8 | Hostelería Madrid: tablas **por año** (2023-2025), **por sección** de establecimiento y **por categoría** (Lujo, Primera… Cuarta); columnas *inicial* y *garantizado*; plus convenio **de 11 meses**; manutención; algunos importes **diarios**. | BOCM 6-4-2024 |
| E9 | Hostelería Madrid: **"gobernanta" no aparece**. Las tablas usan ocupaciones antiguas y equivalencias con el Acuerdo Laboral Estatal de Hostelería. | Ídem |
| E10 | Al extraer el texto, las columnas de las tablas de Madrid **quedan descolocadas**. | `pdftotext -layout` |
| E11 | Oficinas Madrid: Anexo I = tablas 2025, Anexo II = tablas 2026 (+2,7 %), y **cláusula de SMI**: si el SMI supera el salario anual, el nivel se actualiza al SMI. | BOCM 9-8-2025, art. salarios |
| E12 | Financiera El Corte Inglés: salario base **anual**; reglas de **absorción y compensación**; gratificación única para mandos. | BOE-A-2025-8348 |
| E13 | Grandes almacenes: **jornada distinta por año** (1.798 h en 2017, 1.770 h en 2018). | BOE-A-2017-11522, art. 25 |
| E14 | Los 8 PDFs tienen capa de texto (no son escaneados). | `pdftotext` |

---

## 2. Lenguaje del dominio

| Término | Definición |
|---|---|
| **Convenio** | Unidad de negociación estable en el tiempo. Se identifica por su **código de convenio** REGCON (14 dígitos). Un convenio privado subido por un usuario puede no tener código. |
| **Publicación** | Acto inscrito y publicado que afecta a un convenio: el texto completo, una modificación, una revisión salarial, unas tablas definitivas, una corrección de errores… Se identifica por su **expediente REGCON** y/o su **id de boletín** (p. ej. `BOE-A-2025-7766`). |
| **Aportación** | Cada hecho concreto que una publicación establece, con su período de efectos y su página de origen: una tabla, una regla de subida, una nueva vigencia, una cláusula de jornada… |
| **Estado vigente** | Resultado de **componer** todas las aportaciones de las publicaciones de un convenio para una **fecha** dada. Es lo que consume el chat. |
| **Importe publicado** | Cifra que aparece literalmente en una publicación. |
| **Importe calculado** | Cifra que no aparece en ninguna publicación y se obtiene aplicando reglas (% de subida, IPC, SMI) a importes publicados. Siempre lleva su cadena de cálculo. |
| **Dimensión** | Variable de la que depende un importe: área, grupo, nivel, sección, categoría de establecimiento, antigüedad, turno… **Las dimensiones de una tabla son las preguntas que el chat debe hacer.** |
| **Ocupación** | Nombre literal de la fila de una tabla ("Encargada/o de lencería"). |
| **Equivalencia** | Relación entre ocupaciones o nombres comunes y una ocupación de la tabla ("gobernanta" → ?). Tiene origen: *convenio* (lo dice el texto) o *curada* (la decide una persona). |

---

## 3. Modelo propuesto

### 3.1 Identidad del convenio

- `codigo_regcon`: string de **14 dígitos**, validado. Se extrae de la **cabecera de la resolución**, no del acta (por E5). Una fila de `convenios` por código.
- Convenios privados: `codigo_regcon` opcional; se identifican por id interno + propietario.
- **Se elimina `codigo_familia`**: el código ya es la familia (E1).
- `tipo`: `sectorial` | `empresa` (separado del ámbito territorial).
- `ambito_territorial`: `estatal` | `autonomico` | `provincial` | `local`, más la comunidad o provincia cuando aplique.

### 3.2 Publicaciones

| Campo | Notas |
|---|---|
| `convenio_id` | |
| `tipo` | `texto_completo` · `modificacion` · `revision_salarial` · `tablas` (p. ej. definitivas de la comisión paritaria) · `correccion_errores` · `otro` |
| `expediente_regcon` | `29/01/0364/2023` |
| `boletin` + `boletin_id` | `BOE` + `BOE-A-2025-7766`, `BOPMA` + CVE… |
| `fecha_firma`, `fecha_registro`, `fecha_publicacion` | Las subidas pueden tener efectos desde la firma (E4) |
| `pdf_path`, `pdf_hash`, `num_paginas` | |
| `texto` | Texto extraído; lo usa el chat para preguntas generales |
| `estado_extraccion` | `pendiente` · `extraida` · `verificada_auto` · `verificada_humano` · `error` |
| `extractor_version` | Para poder reprocesar cuando cambie el indexer |

Una publicación de tipo `texto_completo` también puede traer tablas y reglas de subida. El tipo describe el documento, no limita lo que aporta.

### 3.3 Aportaciones

Cada publicación aporta una lista de hechos tipados. Todos llevan `efectos_desde`, `efectos_hasta` (opcional) y `fuente` (`publicacion_id` + página).

| Tipo de aportación | Contenido | Ejemplo |
|---|---|---|
| `vigencia` | Inicio y fin del convenio, prórroga | Málaga 2023: 2018-01-01 → 2027-12-31 |
| `tabla_salarial` | Año, dimensiones declaradas, filas de importes (§3.6) | TIC Anexo I 2025 |
| `regla_incremento` | Año, % fijo, base ("tablas definitivas del año N-1"), conceptos afectados, cláusula IPC opcional (§3.5) | Málaga 2026: 2 % + IPC dic. 2026, tope 3 % |
| `regla_suelo` | Mínimo aplicable (SMI) y cómo se aplica | Oficinas Madrid, E11 |
| `jornada` | Horas anuales/semanales por año y colectivo | Grandes almacenes, E13 |
| `vacaciones` | Días naturales/laborables, variantes condicionadas | TIC: 23 o 22 laborables |
| `horas_extra` | Compensación, recargos, límite (o "remite a la ley") | TIC: descanso +75 %, E7 |
| `periodo_prueba` | Matriz por dimensiones (grupo, área…) en días o meses | TIC, E7 |
| `complemento` | Nombre literal, importe o fórmula, condiciones, unidad, nº de meses | Plus convenio 11 meses, E8 |
| `clasificacion` | Ocupaciones, grupos, niveles y equivalencias declaradas | Madrid, E9 |

### 3.4 Composición del estado vigente

El estado vigente de un convenio en una fecha `D` se obtiene en código:

1. Tomar las publicaciones del convenio con `fecha_publicacion` (o fecha de efectos) ≤ `D`, ordenadas.
2. Para cada tipo de aportación, **la más reciente que cubra `D` prevalece**; lo no modificado sigue en vigor (literal en E3 y E4).
3. Las tablas de un año se resuelven así: **publicada** si existe una tabla de ese año; si no, **calculada** a partir de la última publicada y las reglas de incremento (§3.5).
4. El resultado lleva, para cada dato, de qué publicación y página viene.

Es una función pura y testeable: `componerEstado(publicaciones, fecha, datosExternos) → EstadoVigente`.

### 3.5 Importes calculados, IPC y SMI

- Una `regla_incremento` define: año, `porcentaje_fijo`, `base` (tabla del año anterior: provisional o definitiva) y opcionalmente `revision_ipc` { índice (IPC interanual de diciembre), umbral, tope del incremento total, fecha límite de abono, retroactividad }.
- Para aplicar `revision_ipc` hace falta un **dato externo**: el IPC publicado por el INE. Se guarda en una tabla de datos externos con fecha y fuente.
- Estados de un importe calculado:
  - `provisional`: aplicada solo la parte fija; el IPC del año aún no se conoce (Málaga 2026 hoy).
  - `definitivo`: aplicada también la revisión por IPC.
  - `pendiente`: falta un dato externo necesario.
- `regla_suelo` (SMI): también usa un dato externo (SMI por año, BOE).
- **Redondeo**: no está definido en los convenios revisados. Se valida empíricamente (ver test T3 en §6).
- El chat **siempre** indica si una cifra es publicada, provisional o definitiva, y muestra la cadena: *tabla 2022 publicada (pág. X) → +2,5 % 2023 → +IPC (3,1 %, tope 3,7 %) → …*

### 3.6 Importe

```jsonc
{
  "anio": 2026,
  "componente": "salario_base",          // enum conocido (ver abajo)
  "componente_literal": "Salario Base",  // tal cual en el PDF
  "unidad": "anual",                     // anual | mensual | diario | hora
  "meses": null,                         // p. ej. 11 para "plus convenio durante 11 meses"
  "valor": 19997.34,
  "dimensiones": { "area": "1", "grupo": "A", "nivel": "1" },
  "origen": "publicado",                 // publicado | calculado
  "fuente": { "publicacion_id": "...", "pagina": 39 }
}
```

- `componente`: enum abierto con los habituales (`salario_base`, `plus_convenio`, `plus_transporte`, `plus_nocturnidad`, `antiguedad`, `manutencion`, `dieta`, `kilometraje`, `otro`) **más `componente_literal` siempre**, para no perder nada en `otro`.
- `dimensiones`: mapa abierto, pero **cada tabla declara sus claves** (`["area", "grupo", "nivel"]`, `["seccion", "categoria_establecimiento", "ocupacion"]`). Esas claves alimentan las preguntas del chat (las "variables críticas" del brief).
- Convenciones de nombres: `anio` en vez de `año` y `ano` (evita la ñ en claves y la ambigüedad de `ano`). **Pendiente de confirmar** (§8).
- Si el PDF publica *inicial* y *garantizado* (E8), son dos componentes distintos.

### 3.7 Ocupaciones y equivalencias

- El indexer transcribe **solo** las ocupaciones y equivalencias que **dice el convenio** (origen `convenio`).
- Los nombres comunes que no aparecen ("gobernanta") se gestionan aparte, con origen `curada`: los añade una persona, o los propone el chat y **el usuario confirma**.
- El indexer **nunca** inventa sinónimos (el baseline de Sonnet lo hacía: "A1GAN1").

### 3.8 Convenios privados

- Mismo modelo; `visibilidad = privado`; `owner_id` obligatorio.
- Un PDF privado **nunca** se mezcla con las publicaciones de un convenio público, aunque comparta código. Si coincide, se puede sugerir al usuario usar el público.
- Borrado completo bajo petición (texto, aportaciones, cachés).

---

## 4. Persistencia (propuesta de migración)

Cambio conceptual: hoy **una fila de `convenios` = un PDF subido**. Pasa a ser **una fila = un convenio** (identidad), y los PDFs son publicaciones.

| Tabla | Cambio |
|---|---|
| `convenios` | Queda como identidad: código, nombre, tipo, ámbito, visibilidad, propietario. El índice único `idx_convenios_codigo_regcon_unique` **sigue siendo correcto** con esta semántica (un convenio por código), restringido a convenios públicos. Se mueven a publicaciones: `markdown_completo`, `pdf_hash`, `url_pdf`, `fecha_vigencia`. |
| `convenio_publicaciones` | **Nueva** (§3.2). Sustituye a `convenio_versiones`, que hoy no se usa. |
| `publicacion_aportaciones` | **Nueva**: JSONB validado con Zod por tipo de aportación, una fila por aportación, con `publicacion_id`, `tipo`, `efectos_desde`, `efectos_hasta`, `estado_verificacion`. |
| `datos_externos` | **Nueva**: IPC (INE) y SMI (BOE) por período, con fuente. |
| `convenio_estado_vigente` | **Nueva, derivada**: estado compuesto cacheado por (convenio, fecha de cálculo); se invalida al llegar una publicación o un dato externo. Sustituye a `convenio_perfiles`. |
| `convenio_chunks` | Se mantiene hasta que el paso 4 de la hoja de ruta decida sobre embeddings. |
| `semantic_cache` | Restringir lectura a `service_role` (replanteamiento §7.1). Para cálculos, caché exacta por parámetros. |

**Migración**: aditiva (`supabase migration up`, sin `db reset`). Los convenios de desarrollo con el esquema viejo se borran y se reindexan; no hay compatibilidad hacia atrás (decisión ya tomada).

---

## 5. Qué consume el chat

- **Selección**: lista de convenios por metadatos (código, nombre, ámbito, sector) para elegir convenio y, si procede, fecha.
- **Cálculo**: `EstadoVigente` en la fecha pedida (por defecto, hoy): tablas con sus dimensiones, reglas aplicadas, origen de cada cifra, complementos y condiciones.
- **Preguntas generales**: texto de las publicaciones vigentes, en orden, para meterlo completo en contexto.
- **Avisos obligatorios**: cifra calculada o provisional; año sin tabla publicada; vigencia vencida (ultraactividad); equivalencia curada, no del convenio.

---

## 6. Golden set — cambios

### 6.1 Estructura

```
golden/
└── hosteleria-malaga/                 # un directorio por convenio (código)
    ├── convenio.yaml                  # identidad
    ├── publicaciones/
    │   ├── 2018-texto-completo/  { pdf, expected.yaml }   # aportaciones de esa publicación
    │   ├── 2020-modificacion/    { pdf, expected.yaml }
    │   └── 2023-modificacion/    { pdf, expected.yaml }
    └── estados.yaml                   # estado vigente esperado en fechas concretas
```

- `expected.yaml` de una publicación = sus aportaciones (lo que **ese PDF** dice). Evalúa al **indexer**.
- `estados.yaml` = qué debe salir en fechas concretas (p. ej. Málaga a 2022-06-01, a 2026-06-01). Evalúa al **motor de composición**.

### 6.2 Cambios al schema actual (`indexer/evals/schema.ts`)

| Problema actual | Cambio |
|---|---|
| `codigo_familia`, `es_version_actual` | Se eliminan. `es_version_actual` no es una propiedad del PDF. |
| `ambito_geografico` mezcla "empresa" | `tipo` + `ambito_territorial` |
| `Importe` sin dimensiones; `ano`, `concepto` | `Importe` de §3.6 |
| `Concepto` cerrado | Enum + `componente_literal` |
| `periodo_prueba` fijo (técnicos/cualificados/resto) | Matriz por dimensiones |
| `horas_extra.limite_anual` obligatorio en la práctica | Admitir `remite_a_ley` |
| `jornada` sin año | Por año (E13) |
| `num_categorias_total` sin definir | Se sustituye por **número de filas por tabla** con definición explícita: una fila = una combinación de dimensiones con importe. |
| Subset de 3-5 categorías | **Todas las filas** de cada tabla: transcribirlas ya no es el cuello de botella. |

### 6.3 Verificación

- `golden:verify`: comprueba que **cada importe con `origen: publicado` aparece literalmente** (formato español, `19.414,89`) en el texto de la página citada. Detecta valores inventados o mal copiados.
- Revisión humana (Jose) **solo** de los campos interpretativos: dimensiones, equivalencias, tipo de publicación, vigencia.
- El `expected.yaml` actual de consultoría TIC se rehace: no valida (`codigo_regcon` vacío, `codigo_familia` sin comillas) y tiene restos de la plantilla que no coinciden con el PDF (E7).

### 6.4 Tests de dominio derivados de los PDFs

| Test | Qué comprueba |
|---|---|
| T1 | Málaga a 2019-06-01: vigente = 2018 completo, sin modificaciones. |
| T2 | Málaga a 2021-06-01: tablas = las de 2020 (subida de 2021 suspendida, E3). |
| T3 | **Tablas 2022 de Málaga calculadas** (tablas 2018 + reglas de 2018 y 2020) **= tablas 2022 publicadas en 2023** (E4). Valida el motor y el redondeo con datos reales. |
| T4 | Málaga a 2026-06-01: importes `provisional` (2 % fijo) y cadena de cálculo completa. |
| T5 | TIC 2026: importe publicado directamente (sin cálculo). |
| T6 | Oficinas 2026 con SMI superior a un nivel: se aplica el suelo. |
| T7 | Grandes almacenes: jornada 2017 = 1.798 h, 2018 = 1.770 h. |

> T3 depende de que las reglas de 2018-2020 sean porcentajes sin IPC o de que tengamos el IPC real de esos años; se confirmará al transcribir el PDF de 2018.

---

## 7. Fuera de alcance (por ahora)

- **Concurrencia de convenios**: qué prevalece entre un convenio de empresa y uno sectorial.
- **Ultraactividad** en detalle: se avisa de vigencia vencida, sin más lógica.
- **Correcciones de errores**: el tipo existe; su aplicación (sustituir una aportación concreta) se diseña cuando aparezca un caso real.
- **Absorción y compensación** (E12) y **gratificaciones únicas**: se transcriben como texto; no entran en el cálculo de v1.
- Fuentes automáticas (Watchdog) e IPC automático desde el INE: se cargan a mano en v1.

---

## 8. Decisiones abiertas

| # | Pregunta | Propuesta |
|---|---|---|
| D1 | ¿Motor de incrementos con revisión por IPC en v1, o solo tablas publicadas + % fijos? | v1 con % fijos **y** revisión por IPC con datos introducidos a mano; marcar provisional/definitivo. Sin esto, Málaga 2026 no tiene respuesta. |
| D2 | Equivalencias como "gobernanta": ¿curación manual por convenio o propuesta del chat confirmada por el usuario? | Ambas: lista curada para los convenios verificados y, si no hay, el chat propone y el usuario confirma. Nunca en el indexer. |
| D3 | Nombre de claves: `anio` / `año` / `ano` | `anio`. |
| D4 | ¿Las modificaciones de Málaga entran en el golden de la v1? | Sí: son el caso que justifica este modelo y el test T3 es la mejor validación disponible. |
| D5 | ¿Se sustituye `convenio_perfiles` en esta fase o conviven? | Sustituir; no hay compatibilidad hacia atrás. |
| D6 | Convenio privado con el mismo código que uno público | Se guarda separado; se sugiere el público. |

---

## 9. Plan de trabajo tras la aprobación

1. Ajustar este documento con la revisión de Jose y cerrar §8.
2. Reescribir `indexer/evals/schema.ts`, la plantilla y el README del golden según §6; añadir `golden:verify`.
3. Reorganizar `indexer/evals/golden/` en convenio → publicaciones.
4. Transcribir los 8 `expected.yaml` (Claude) + `estados.yaml`; pasar `golden:verify`; revisión de Jose de los campos interpretativos.
5. Diseñar en código el dominio (`componerEstado`, motor de incrementos) con los tests T1-T7, **antes** del indexer.
6. Migración de BD (§4).
7. Después: indexer (paso 3 de la hoja de ruta).

Recomendado para el paso 4: instalar poppler (`scoop install poppler`) para que Claude pueda leer las páginas de tablas como imagen y resolver celdas combinadas (E10).
