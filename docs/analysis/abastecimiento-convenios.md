# Abastecimiento de convenios: cómo llegan, se guardan y se mantienen

> **Estado:** en verificación (última actualización: 2026-12-29). Q1 y Q2 verificadas; Q3, en parte; el resto, pendiente. Ver [Resultados de las pruebas](#resultados-de-las-pruebas-2026-12-29).
> **Orden:** va **antes** de [`dominio-convenios.md`](./dominio-convenios.md). Ni dominio, ni indexer, ni chat, ni Watchdog se tocan hasta cerrar este documento.

## Por qué va primero

Para el TFM bastaban 5 o 6 convenios subidos a mano. Un producto público necesita saber de dónde salen los convenios. Si no hay fuente automatizable, rediseñar el dominio y el indexer no sirve de nada.

## Requisitos

Este documento tiene que dejar dos cosas:
1. **Definido**: el flujo completo, de dónde llega cada convenio hasta cómo se actualiza.
2. **Verificado**: pruebas reales que demuestren que cada fuente funciona. Nada se da por bueno solo porque esté documentado.

## Restricciones

- **Una sola persona.** Jose puede subir y revisar a mano entre 10 y 100 convenios, no miles. Todo lo que pase de ahí tiene que ser automático.
- **Verificación sin revisión humana a escala.** Con 5.000 convenios, "verificado" no puede querer decir "revisado por Jose". Hay que definir qué verifica la máquina, por ejemplo cotejando cada cifra con el texto literal del PDF, y qué se reserva para revisión humana, como el top de los más consultados o los casos que la máquina marque como dudosos.
- **Presupuesto** de referencia: 100 €/mes (ver [`replanteamiento-2026-10.md`](./replanteamiento-2026-10.md) §4).

## Preguntas a responder

| # | Pregunta | Cómo se verifica |
|---|---|---|
| Q1 | ¿Funciona la API de datos abiertos del BOE? ¿Qué devuelve? | El 2026-10-30 dio error 500 (código 101). Hacer una carga de prueba de un mes y contar los convenios que salen. |
| Q2 | ¿Se puede consultar REGCON de forma automática? ¿Por código o por nombre? ¿Da acceso a los PDFs de todas las publicaciones? ¿Qué condiciones de uso tiene? | Prueba manual en la web, inspeccionando las peticiones que hace, y lectura del aviso legal. |
| Q3 | ¿Qué boletines provinciales y autonómicos tienen API o datos abiertos? | Empezar por los de los convenios del golden: BOCM (Madrid) y BOP Málaga. |
| Q4 | ¿Quién da de alta un convenio en el catálogo: un proceso automático, el usuario al preguntar o Jose? | Se decide con Q1–Q3. |
| Q5 | ¿Cómo se detectan las actualizaciones (modificaciones, revisiones salariales, corrección de errores)? | Watchdog por fuente. |
| Q6 | **Almacenamiento**: qué se guarda (PDF, texto, extracciones), dónde (Supabase Storage o solo el enlace al boletín), cuánto ocupa y cuánto cuesta. | Estimarlo con la carga de prueba de Q1. |
| Q7 | Verificación: niveles (automático, dudoso, revisado), qué ve el usuario en cada uno y cuánto trabajo manual supone. | Probar la verificación literal con el golden. |
| Q8 | Huecos: qué pasa con un convenio que ninguna fuente cubre. | Subida por Jose o por el usuario, y cola de "pide tu convenio". |

## Punto de partida

Lo ya hablado, pendiente de verificar:
- **Catálogo** (metadatos y enlaces, gratis) frente a **indexado** (texto y tablas extraídas, unos 0,03 € por publicación con Haiku 5.5).
- El catálogo se llenaría con procesos automáticos: una carga inicial hacia atrás y un Watchdog diario. El indexado se haría de forma perezosa, cuando alguien pregunte, más una precarga de los más consultados.
- La API del BOE va por fechas (sumario diario), no tiene buscador y solo cubre convenios estatales. REGCON sí tiene buscador y cubre todos los ámbitos, pero no consta que tenga API.

## Resultados de las pruebas (2026-12-29)

### Qué aporta cada fuente

REGCON es el **índice** (qué publicaciones existen); los boletines son el **contenido** (el texto).

| Fuente | Ámbito | Qué da | Acceso |
|---|---|---|---|
| **BOE** | Estatal y supraautonómico, incluidos los de empresa | Texto completo en PDF y XML | API oficial por fecha |
| **REGCON** | Todos | Ficha: código, trámite, vigencia, expediente y enlace al boletín | Web pública con exportación a Excel; sin API localizada |
| **Boletines autonómicos y provinciales** | Su territorio | Texto completo | Distinto en cada uno |
| **CIDO** (Diputación de Barcelona) | Cataluña: BOE, DOGC y boletines provinciales | Listados en RSS y XML, licencia CC BY 4.0 | Visto en datos.gob.es, sin probar |
| **Mapa de la Negociación Colectiva** (CCNCC) | Todos | Convenios aplicables según CNAE, sin textos | Web, sin probar |

### Q1. BOE: verificada

La API funciona. El error 500 del 2026-10-30 no se ha reproducido y no se conoce su causa.

**Cómo se usa**
- Sumario: `https://www.boe.es/datosabiertos/api/boe/sumario/AAAAMMDD`, con cabecera `Accept: application/json`.
- Filtro: epígrafe **"Convenios colectivos de trabajo"**. En noviembre, buscar por palabras fuera del epígrafe solo añadía ruido (procesos selectivos de personal laboral).
- Documento: `https://www.boe.es/diario_boe/xml.php?id=<BOE-A-…>`.
- Los domingos no hay boletín y la API devuelve 404: no es un error.

**Un mes completo (noviembre de 2026), con el XML de cada documento**
- 14 documentos en 6 días: 10 convenios, 2 modificaciones o prórrogas y 2 de otro tipo.
- El **código de convenio** de 14 dígitos se extrajo del texto en los 14, con una expresión regular.
- 12 de 14 traen tablas estructuradas en el XML. Los otros 2 son un acuerdo derivado y una adenda, sin tablas.
- 2 documentos llevan imágenes: son **fórmulas** (horas extra y nocturnidad) que se pierden si solo se lee el texto.
- 13 de 14 códigos empiezan por `90` y corresponden a convenios de empresa o grupo; solo 1 es sectorial (`99`).

**Un año de sumarios (2025-12-01 a 2026-11-30)**
- 313 boletines consultados sin fallos, en 17 segundos.
- **281 documentos**, de 14 a 49 al mes (máximo en marzo). Noviembre fue de los meses más bajos.
- Clasificación aproximada por título: 117 convenios, 71 salariales, 55 modificaciones o prórrogas, 10 correcciones de errores y 28 de otro tipo (sentencias, actas, laudos).

**Conclusiones**
- La carga inicial y el Watchdog del BOE son viables y sencillos.
- El XML puede evitar LlamaParse y la lectura del PDF en los convenios del BOE. Falta comparar sus tablas con el PDF.
- El 42 % de los documentos son convenios; el resto modifica o complementa. Confirma que hace falta el modelo de publicaciones.
- El BOE solo **no basta**: no cubre los provinciales, que son los más consultados.

### Q2. REGCON: verificada

**Conclusión: es viable como catálogo y como detector de novedades de todos los ámbitos.** Una sola exportación trae el enlace al boletín, sin abrir fichas.

**Cómo se usa**
- Consulta pública: `https://expinterweb.mites.gob.es/regcon/pub/consultaPublica`. Es un formulario con sesión y token, sin certificado ni captcha. Un script puede enviarlo.
- Filtros: código, denominación, trámite, vigencia, naturaleza, ámbito funcional, fechas, autoridad laboral y CNAE.
- **Exportar Excel** devuelve todos los resultados en un XML de Excel, con código, denominación, trámite, autoridad laboral, fecha, vigencia desde y hasta, y **URL del boletín**. No incluye el expediente, que solo está en la ficha.
- La exportación más grande probada (5.393 filas, 3,2 MB) tardó 5 segundos.
- Al filtrar hay que incluir `NUEVO ACUERDO` (primer convenio) y `ACUERDO PARCIAL`: sin ellos se pierden convenios.
- Las promociones de negociación, las denuncias y las revisiones salariales **automáticas** no enlazan a ningún boletín.

**Volumen** (naturaleza "convenio colectivo")

| Medida | Sectoriales | De empresa o grupo |
|---|---|---|
| Publicaciones con enlace, 2025-12-01 a 2026-11-30 | 976 | 1.757 |
| Códigos con algún texto de convenio (desde finales de 2010) | 1.576 | Sin medir |
| De ellos, último texto con vigencia no vencida | **1.058** | Sin medir |

- Los 1.058 sectoriales tienen enlace al boletín, repartidos en 95 dominios web.
- No se cuentan los de vigencia vencida que puedan seguir aplicándose por ultraactividad.
- Extraer los 1.058 costaría unos 32 € con la estimación de 0,03 € por publicación, contando solo el último texto y no sus modificaciones y tablas.

**Fiabilidad.** Cruce con el BOE en el mismo año: REGCON recoge 259 de sus 281 documentos. Los 22 que faltan son 11 sentencias o resoluciones judiciales, 10 correcciones de errores y 1 acuerdo marco (otra naturaleza en el filtro). Para no perder correcciones y sentencias hace falta también el BOE.

**Condiciones de uso** (lectura propia, no asesoramiento legal)
- El [aviso legal del Ministerio](https://www.mites.gob.es/es/extras/avisolegal.htm) cubre todos sus subdominios y autoriza la reproducción total o parcial de los contenidos **citando su origen público**.
- El [aviso de datos abiertos](https://www.mites.gob.es/ficheros/ministerio/datosabiertos/AVISO_LEGAL.pdf) permite el uso comercial de los documentos sometidos a él, citando la fuente y la fecha de actualización y sin sugerir apoyo del Ministerio. No menciona REGCON.
- No se ha encontrado ninguna prohibición ni límite para consultas automáticas. No hay `robots.txt` en el dominio (404).
- **Recomendado antes de publicar**: escribir a `cauregcon@mites.gob.es` para confirmar el uso comercial y la frecuencia admisible.
- Uso prudente: una exportación al día, no abrir fichas en masa e identificarse con un nombre de cliente genérico.
- **RGPD**: las fichas muestran nombre, correo y teléfono de quien tramitó el expediente. La exportación no los incluye: otro motivo para usarla en vez de las fichas.

**Hallazgo que afecta al dominio y al golden.** REGCON registra **tablas salariales de Hostelería Málaga** publicadas el 2024-08-19, el 2025-05-14 y el 2026-04-14 (expediente `29/01/0076/2026`), que no están en el golden. Contradice que el salario de 2026 "no aparece en ninguna tabla" ([`replanteamiento-2026-10.md`](./replanteamiento-2026-10.md) §1 y [`dominio-convenios.md`](./dominio-convenios.md) E4).

**Confirmado con el PDF de 2026** (BOP Málaga n.º 70, 2026-04-14, CVE `20260414-01187-2026`). Aprueba las tablas **definitivas de 2025** y **provisionales de 2026**; las de 2024-08-19 y 2025-05-14 siguen sin abrir.

- **El salario de 2026 sí está publicado**, como provisional: lleva solo el 2 % fijo. La revisión por IPC, con tope total del 3 %, se conocerá tras el IPC de diciembre de 2026.
- **La regla pactada en 2023 se cumple**: al comparar los importes de 2025 y 2026, casi todos (unos 920 por año) son el de 2025 × 1,02, con 1 céntimo de margen. El céntimo sugiere que la comisión calcula sobre importes sin redondear.
- **El boletín parece contener erratas**: `449,42` pasa a `158,41` (se esperaba `458,41`) y `1.598,56` pasa a `1.621,35` (cuadra con `1.589,56`). Otros dos importes pasan de `1.419,61` a `1.480,00` en vez de a `1.448,00`. La verificación literal contra el PDF no detecta esto; la comprobación con la regla de subida, sí.
- El texto extraído descoloca filas y columnas: no basta para asignar cada importe a su categoría.

**Consecuencias propuestas**: añadir esta publicación al golden; cambiar T4 (Málaga 2026 pasa a ser importe publicado, provisional); y replantear D1: el motor de IPC deja de ser imprescindible para 2026, pero la regla de subida es útil para **validar** tablas y cubrir los meses en que aún no se han publicado.

### Q3. Boletines: verificada en parte

Prueba de una descarga por dominio, desde la URL de REGCON, en los 25 dominios con más convenios sectoriales no vencidos (606 de 1.058):

- **PDF directo**: la mayoría, incluidos BOE, BOCM (Madrid), Alicante, Valencia, Cantabria, Extremadura, Burgos, Cádiz, Zaragoza y Guipúzcoa.
- **Página HTML** en vez de PDF: Barcelona, Sevilla, Pontevedra, Navarra, DOGC (Cataluña), Toledo y Baleares. Hará falta localizar el PDF o leer el texto de la página; Toledo enlaza al resumen del día, no al anuncio.
- **Murcia (BORM)**: dio el PDF en dos intentos y un captcha en otro. Hay que descargar despacio, comprobar siempre que lo recibido es un PDF y, si aparece el captcha, parar y dejarlo para descarga manual.
- **Málaga (BOP)**: 403 por protección antibots. No se intenta saltar: descarga manual o pedir una vía autorizada.
- Algunos enlaces apuntan al **boletín completo del día**, no solo al convenio (por el nombre del archivo, en Lugo, Palencia y Cádiz): habrá que recortar las páginas.
- Pendiente: los otros 70 dominios (452 convenios), los enlaces antiguos y las condiciones de uso de cada boletín.

### Q6. Almacenamiento: primera estimación (solo BOE)

- PDFs de un año: **145 MB** (281 documentos, unos 0,5 MB de media).
- XML del mes de prueba: 3,1 MB (14 documentos).
- Guardar PDF y XML del BOE no es un problema de espacio. Falta estimar los boletines provinciales.

### Propuesta (por decidir, Q4 y Q5)

1. **Catálogo**: carga inicial con la exportación de REGCON, sectoriales primero.
2. **Watchdog**: exportación diaria de REGCON con unos días de solape, más el sumario del BOE para correcciones y sentencias.
3. **Descarga**: por la URL de REGCON, con un descargador genérico de PDF y adaptadores solo para los boletines que lo necesiten.
4. **Indexado**: perezoso, como estaba previsto, con precarga de los más consultados.
5. **Subida manual**: para Málaga y lo que no se pueda descargar de forma automática.

### Siguientes pruebas

1. Comparar las tablas del XML del BOE con el PDF en los convenios del golden publicados en el BOE.
2. Probar la descarga en los 70 dominios restantes y con enlaces antiguos.
3. Medir el retraso entre la publicación en el boletín y su aparición en REGCON.
4. Conseguir las tablas de Hostelería Málaga de 2024-08-19 y 2025-05-14 (la de 2026 ya está confirmada).
5. Consultar a REGCON el uso comercial y la frecuencia admisible.
