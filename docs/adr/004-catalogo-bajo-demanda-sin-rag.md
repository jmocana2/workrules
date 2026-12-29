# ADR-004: Catálogo y documentos bajo demanda, sin RAG

**Fecha:** Diciembre 2026
**Estado:** Aceptado (pendiente de implementar)
**Decisores:** Solo-dev

---

## Contexto

El MVP indexa cada convenio con n8n: PDF a markdown, extracción de un perfil con un LLM, troceado y embeddings. Se eligió en el TFM, y al replantear el producto las premisas han cambiado:

- Un convenio cabe entero en el contexto de los modelos actuales. Trocearlo rompe tablas y separa condiciones que van juntas.
- Las consultas se hacen sobre **un** convenio concreto. El problema es saber cuál y qué está vigente, no buscar entre fragmentos.
- REGCON da el índice de convenios y publicaciones con enlace al boletín ([pruebas](../analysis/abastecimiento-convenios.md)).
- Algunos boletines bloquean las descargas automáticas o piden captcha, así que no se puede depender de ellos en cada pregunta.

---

## Decisión

| Pieza | Decisión |
|---|---|
| **Catálogo** de convenios y publicaciones | **Sí.** Se llena desde REGCON y se completa con el BOE. |
| **Copia del documento** (PDF y texto) | **Sí, bajo demanda.** Se guarda la primera vez que se necesita. |
| **Chunks y embeddings** | **No** en el diseño nuevo. Las preguntas generales usan el texto completo de las publicaciones vigentes. |
| **Indexado masivo** previo | **No.** Como mucho, precarga de los más consultados. |
| **Tablas salariales como datos** | **Por decidir** con la prueba siguiente. |
| **n8n** | Congelado. Sigue sirviendo al MVP hasta que haya sustituto. |

### Prueba para decidir sobre las tablas

1. Reunir unas **20 preguntas reales** con su respuesta comprobada a mano contra el documento oficial.
2. Responderlas de dos formas: **A)** con los documentos enteros en contexto; **B)** con las tablas extraídas a datos y el cálculo en código.
3. Hacer cada pregunta **3 veces**, para medir si la respuesta cambia.
4. Medir: importe exacto, estabilidad, si pide los datos que faltan, si cita la fuente correcta, coste y tiempo.

**Criterio:** la referencia del producto es un error de 0 €. Si A acierta todas las preguntas y da siempre la misma respuesta, no se construye la extracción. Si falla en importes o cambia de respuesta y B no, se construye, solo para tablas salariales. Si fallan las dos, se revisa el planteamiento.

Para B basta con extraer a mano, o con ayuda de un LLM y revisión, las tablas de los convenios de la prueba. No hace falta construir un indexer para decidir.

---

## Alternativas Consideradas

### 1. Mantener el RAG y migrarlo de n8n a Deno

| Aspecto | Evaluación |
|---------|------------|
| **Pros** | Conserva el diseño actual; envía menos tokens por pregunta |
| **Contras** | Rompe tablas; un fallo de búsqueda da una respuesta segura y equivocada |
| **Descartado porque** | Resuelve un límite de contexto que ya no existe para un solo convenio |

### 2. Leer siempre los boletines al vuelo, sin guardar nada

| Aspecto | Evaluación |
|---------|------------|
| **Pros** | Sin almacenamiento ni sincronización |
| **Contras** | Depende de webs externas que bloquean, cambian o tardan; no permite revisar cifras antes de mostrarlas |
| **Descartado porque** | El producto dejaría de responder cuando falle un boletín |

### 3. Indexar los convenios sectoriales vigentes por adelantado

| Aspecto | Evaluación |
|---------|------------|
| **Pros** | Respuesta rápida desde la primera consulta |
| **Contras** | Más de 1.000 convenios que mantener y verificar por una sola persona |
| **Descartado porque** | Trabajo previo sobre convenios que quizá nadie consulte |

---

## Consecuencias

### Positivas

- Menos piezas: sin troceado ni embeddings, OpenAI deja de ser necesario. LlamaParse, probablemente también.
- La cobertura crece con la demanda.
- La decisión más cara, extraer tablas, se toma con datos.

### Negativas

- La primera consulta de un convenio nuevo será más lenta.
- Cada pregunta general envía más texto al modelo. Depende de la caché de prompt y de que un modelo barato dé la calidad necesaria.
- Buscar por significado entre muchos convenios no estará disponible.
- El MVP actual sigue con el diseño antiguo hasta que se sustituya.

---

## Referencias

- [Replanteamiento, octubre 2026](../analysis/replanteamiento-2026-10.md): costes estimados y análisis de embeddings
- [Abastecimiento de convenios](../analysis/abastecimiento-convenios.md): pruebas de BOE, REGCON y boletines
- [Cómo funciona un convenio](../producto/convenios.md)
- [ADR-001](./001-n8n-rag-indexer.md): decisión a la que sustituye
