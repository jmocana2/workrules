# De dónde salen los convenios

Antes conviene leer [Cómo funciona un convenio](./convenios.md).

## En un minuto

- **REGCON es el índice**: dice qué convenios existen y qué se ha publicado de cada uno.
- **Los boletines oficiales son el contenido**: ahí está el texto. El **BOE** es el boletín estatal; hay otros autonómicos y provinciales.
- Es como una biblioteca: REGCON es el **catálogo** y los boletines, las **estanterías**, repartidas por toda España.

## Del acuerdo a la publicación

```mermaid
flowchart LR
  A["Sindicatos y patronal<br/>firman"] --> B["Lo presentan en<br/>REGCON"]
  B --> C["La autoridad laboral<br/>lo revisa y registra"]
  C --> D["Ordena publicarlo<br/>en el boletín"]
  D --> E["BOE, autonómico<br/>o provincial"]
```

La ley da 15 días para presentarlo desde la firma y un máximo de 20 desde la presentación para que se ordene publicarlo.

**Ejemplo real**, las tablas de 2026 de Hostelería de Málaga:

| Paso | Fecha |
|---|---|
| Firma | 4 de marzo de 2026 |
| Presentación en REGCON | 19 de marzo |
| Orden de publicación | 24 de marzo |
| Publicación en el BOP de Málaga | 14 de abril |

> **Para el producto**: pasaron 41 días entre la firma y la publicación, y las tablas valen desde el 1 de enero. Durante los primeros meses del año, el salario correcto puede no estar publicado todavía.

## En qué boletín se publica

Depende del territorio del convenio:

```mermaid
flowchart TD
  Q{"¿Qué territorio<br/>cubre?"}
  Q -->|"Todo el país o varias comunidades"| BOE["BOE"]
  Q -->|"Una comunidad"| AUT["Boletín autonómico<br/>DOGC, BOJA, BOCM"]
  Q -->|"Una provincia o menos"| PRO["Boletín provincial<br/>BOP de Málaga, BOP de Sevilla"]
```

En las comunidades de una sola provincia, como Madrid o Murcia, el boletín autonómico hace también de provincial.

## Cada fuente

### REGCON

**Qué es.** El Registro de Convenios Colectivos. Lo ofrece el Ministerio de Trabajo y reúne lo que inscriben todas las autoridades laborales.

**Para qué existe.** Para que los convenios queden registrados oficialmente. No está pensado para resolver dudas de salarios.

**Qué da.** Código, nombre, tipo de trámite, territorio, fechas y **enlace al boletín**.

**Qué no da.** Respuestas ni salarios en forma de datos: para eso hay que abrir el documento enlazado.

### BOE

**Qué es.** El Boletín Oficial del Estado: el diario donde se publican leyes, nombramientos, oposiciones y, entre otras muchas cosas, convenios.

**Qué convenios trae.** Solo los estatales o que abarcan varias comunidades. Muchos son de una sola empresa grande.

**Qué tiene de bueno.** Es la fuente más cómoda para un programa: tiene una vía de acceso oficial y publica el texto con las tablas ya estructuradas.

**Qué le falta.** Los provinciales, como la hostelería o el comercio de cada provincia.

### Boletines autonómicos y provinciales

**Qué son.** El equivalente del BOE en cada comunidad o provincia.

**Qué convenios traen.** Los de su territorio.

**El problema.** Cada uno tiene su web y su formato. La mayoría da un PDF directo; otros, una página web, y alguno bloquea a los programas.

### Otras

- **Mapa de la Negociación Colectiva** (Ministerio): dada una actividad (CNAE), muestra qué convenios podrían aplicarse. Útil para la pregunta "¿cuál es el mío?".
- **CIDO** (Diputación de Barcelona): recopila los de Cataluña, con datos reutilizables.
- **Subida manual**: el usuario aporta el PDF, por ejemplo de un convenio privado.

## Comparativa

| | REGCON | BOE | Autonómicos y provinciales |
|---|---|---|---|
| **¿Todos los territorios?** | Sí | No | Cada uno, el suyo |
| **¿Tiene el texto?** | No, enlaza | Sí | Sí |
| **¿Se busca por convenio?** | Sí | No, por día | Según la web |
| **¿Fácil de automatizar?** | Bastante | Mucho | Depende |
| **Papel en WorkRules** | Catálogo y avisos | Texto de los estatales | Texto del resto |

## De qué volumen hablamos

Medido el 2026-12-29 en REGCON:

| | Cantidad |
|---|---|
| Convenios sectoriales con vigencia no vencida | 1.058 |
| Publicaciones sectoriales en un año | 976 |
| Publicaciones de empresa o grupo en un año | 1.757 |
| Webs de boletines a las que enlazan esos 1.058 | 95 |

> **Para el producto**: el grueso de lo que cambia no son convenios nuevos, sino tablas y modificaciones. Mantenerse al día es una parte central del servicio.

## Cómo se usan juntas

```mermaid
flowchart LR
  U["Pregunta:<br/>camarera de pisos, Málaga, 2026"] --> R["REGCON<br/>¿qué convenio y qué documentos?"]
  R --> B["Boletín<br/>texto y tablas"]
  B --> V["Reunir lo vigente<br/>en esa fecha"]
  V --> P["Respuesta<br/>con enlace a la fuente"]
```

## Fuentes

- [Estatuto de los Trabajadores](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430), art. 90: registro y publicación.
- [Real Decreto 713/2010](https://www.boe.es/buscar/act.php?id=BOE-A-2010-9274): funcionamiento de los registros.
- [Consulta pública de REGCON](https://expinterweb.mites.gob.es/regcon/pub/consultaPublica).
- Pruebas y cifras: [`abastecimiento-convenios.md`](../analysis/abastecimiento-convenios.md).
