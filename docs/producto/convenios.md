# Cómo funciona un convenio colectivo

## En un minuto

- Un convenio es un **acuerdo entre sindicatos y empresarios** que fija salarios, jornada, vacaciones y otras condiciones. Obliga a todas las empresas y personas de su ámbito, no solo a quienes lo firman.
- **No es un documento: es una historia.** Hay un texto inicial y, después, modificaciones y tablas salariales publicadas aparte.
- Lo que une todos esos documentos es el **código de convenio**, que no cambia de un año a otro.
- Para responder "¿cuánto cobra esta persona?" hay que saber **qué convenio** le toca, **qué está vigente** en esa fecha y **qué fila de la tabla** le corresponde.

## Dónde encaja

```mermaid
flowchart TD
  A["Ley<br/>Estatuto de los Trabajadores, SMI"] --> B["Convenio colectivo"]
  B --> C["Contrato de trabajo"]
  A -. "pone los mínimos" .-> C
```

El convenio desarrolla la ley y no puede bajar de sus mínimos. El contrato puede mejorar lo que dicen la ley y el convenio, pero no empeorarlo.

## Qué tipos hay

Se clasifican con dos preguntas.

**1. ¿A qué empresas afecta?**

| Tipo | A quién se aplica | Ejemplo |
|---|---|---|
| **Sectorial** | A todas las empresas de una actividad | Hostelería de Málaga |
| **De empresa** | A una empresa o a alguno de sus centros | Financiera El Corte Inglés |
| **De grupo** | A varias empresas vinculadas | Grupo EDP España |
| **De franja** | Solo a un colectivo profesional | — |

**2. ¿En qué territorio?** Estatal, autonómico, provincial o más pequeño (comarcal, local).

Se combinan: Consultoría TIC es sectorial y estatal; Hostelería de Málaga, sectorial y provincial.

Además existen los **acuerdos marco**, que ordenan un sector entero sin fijar necesariamente salarios. El de hostelería (ALEH) define, entre otras cosas, las categorías profesionales, y los convenios provinciales se remiten a él. Por eso "gobernanta" no aparece en el convenio de Madrid: hay que buscar su equivalencia.

## Si hay varios, ¿cuál se aplica?

Una misma empresa puede estar dentro de un convenio estatal, uno provincial y uno propio. A esto se le llama **concurrencia**. Simplificando el artículo 84 del Estatuto:

1. **Regla general**: un convenio vigente no puede verse afectado por otro de distinto ámbito, salvo pacto que lo permita.
2. **El de empresa tiene prioridad en algunas materias**: horarios, turnos, compensación de horas extra, planificación de vacaciones, adaptación de la clasificación profesional o conciliación. **El salario no está en esa lista.**
3. **El autonómico puede tener prioridad sobre el estatal** si es más favorable. El provincial también, cuando un acuerdo autonómico lo prevé. Hay materias excluidas, como la jornada máxima anual o el período de prueba.

> **Para el producto**: elegir convenio no es solo filtrar por provincia y sector. WorkRules puede proponer candidatos, pero debe pedir confirmación y avisar si puede haber más de uno.

## Cómo se identifica

Hay dos números, y confundirlos fue uno de los problemas del primer indexer.

| | Código de convenio | Número de expediente |
|---|---|---|
| **Qué identifica** | El convenio | Un trámite concreto |
| **¿Cambia?** | No: es el mismo en todas las versiones | Sí: uno nuevo por trámite |
| **Ejemplo** | `29000945011981` | `29/01/0076/2026` |
| **Se parece a** | El DNI de una persona | El número de cada gestión que hace |

### Qué dice el código

El código de Hostelería de Málaga, leído por partes:

| Dígitos | Valor | Significado |
|---|---|---|
| 1-2 | `29` | Autoridad laboral: Málaga |
| 3-7 | `00094` | Número de orden |
| 8 | `5` | Alcance: sector igual o superior a la provincia |
| 9-10 | `01` | Naturaleza: convenio colectivo |
| 11-14 | `1981` | Año en que se dio de alta **por primera vez** |

- Los dos primeros dígitos valen `90` en los estatales de empresa y `99` en los estatales de sector.
- El octavo distingue franja (`0`), centros de una empresa (`1`), empresa (`2`), grupo (`3`), sector inferior a la provincia (`4`) y sector provincial o mayor (`5`).
- **El año final no es el del convenio vigente.** El de Málaga acaba en 1981 y tiene tablas de 2026. En algunos aparece `1900`, que no parece un año real.

## Cómo cambia con el tiempo: Hostelería de Málaga

**El "convenio de 2026" y el "de 2027" no son dos convenios.** Son dos años de salarios dentro del mismo convenio, que hoy llega hasta el 31 de diciembre de 2027.

```mermaid
flowchart TD
  C["CÓDIGO 29000945011981<br/>Hostelería de Málaga"]
  C --> A["Convenio anterior<br/>vigencia 2014-2017"]
  C --> B["Texto completo, 2018<br/>vigencia inicial 2018-2022"]
  B --> M1["Modificación, abril 2021<br/>amplía hasta 2025"]
  M1 --> M2["Modificación, febrero 2024<br/>amplía hasta 2027 y fija subidas"]
  M2 --> T1["Tablas, agosto 2024"]
  T1 --> T2["Tablas, mayo 2025"]
  T2 --> T3["Tablas, abril 2026<br/>2025 definitivas, 2026 provisionales"]
```

| Pregunta en 2026 | Dónde está la respuesta |
|---|---|
| ¿Cuántas vacaciones tengo? | Texto de 2018, si nada posterior lo ha cambiado |
| ¿Hasta cuándo dura el convenio? | Modificación publicada en 2024 |
| ¿Cuánto cobro? | Tablas publicadas en abril de 2026 |
| ¿Cuánto subirá en 2027? | Regla de la modificación publicada en 2024: 2 %, con ajuste por IPC hasta un total del 3 % |

Quien lea solo el PDF de 2018 dará un salario equivocado. Quien lea solo el de 2026 no sabrá nada de vacaciones. **Hay que leer la serie completa.**

> Las tablas de 2024 y 2025 constan en REGCON, pero aún no las hemos abierto.

### Tipos de documento de la serie

| Documento | Qué aporta |
|---|---|
| **Texto completo** | El convenio entero. Sustituye al anterior, salvo lo que se mantenga expresamente. |
| **Modificación** | Cambia algunos puntos. El resto sigue igual. |
| **Prórroga** | Alarga la duración. |
| **Tablas o revisión salarial** | Los importes de uno o varios años. |
| **Acuerdo parcial** | Un pacto sobre algunas materias mientras se negocia el resto. |
| **Acuerdo de comisión paritaria** | Aclara cómo se interpreta una cláusula. |
| **Corrección de errores** | Arregla fallos del texto publicado. |
| **Sentencia** | Puede anular o interpretar una parte. |

## Cuándo caduca

```mermaid
stateDiagram-v2
  [*] --> Vigente
  Vigente --> Prorrogado: vence y nadie lo denuncia
  Prorrogado --> Prorrogado: otro año
  Vigente --> Negociacion: denuncia y vencimiento
  Prorrogado --> Negociacion: denuncia
  Negociacion --> Sustituido: se firma uno nuevo
  Sustituido --> [*]
  state "En negociación, sigue aplicándose" as Negociacion
```

- Si vence y nadie lo denuncia, **se prorroga de año en año**, salvo que se haya pactado otra cosa.
- Si se denuncia, por regla general **sigue aplicándose mientras se negocia**, a falta de un pacto distinto. Es la ultraactividad.

> **Para el producto**: "fecha de fin superada" no significa "ya no vale". Hay que avisar, no ocultarlo.

## Qué lleva dentro

La ley exige un mínimo: quién lo firma, a quién se aplica, cómo se denuncia y una comisión paritaria, entre otros puntos. El resto varía mucho. Lo habitual, con el de Málaga como ejemplo:

| Bloque | Qué se encuentra | ¿Para calcular el salario? |
|---|---|---|
| **Ámbito** | Actividad, territorio, personas y fechas | Sí: decide si se aplica |
| **Clasificación profesional** | Grupos, niveles y categorías | Sí: decide la fila |
| **Salario** | Tablas, pagas extra, antigüedad, nocturnidad, manutención | Sí |
| **Tiempo de trabajo** | Jornada, horas extra, festivos, vacaciones | Sí |
| **Contratación** | Período de prueba, tipos de contrato, preaviso | A veces |
| **Derechos sociales** | Permisos, excedencias, seguros | No |
| **Derechos sindicales** | Asambleas, representantes | No |
| **Anexos** | Casi siempre, las tablas salariales | Sí |

### De qué depende un salario

No hay "el salario de un camarero". Según el convenio, depende de:

- **La categoría o el nivel** de la persona.
- **El tipo de establecimiento**: en Málaga, hotel o restaurante, estrellas y si está en costa o interior.
- **El año**, y si la tabla es provisional o definitiva.
- **La jornada**, la antigüedad, los turnos de noche y otros pluses.
- **La unidad**: anual, mensual, diaria o por hora, y en cuántas pagas.

Esos datos son justo **las preguntas que WorkRules tiene que hacer** antes de dar una cifra.

## Por qué importa a una ETT

La persona cedida por una ETT tiene derecho a las mismas condiciones esenciales que si la contratara directamente la empresa donde trabaja: salario, jornada, horas extra, descansos, nocturnidad, vacaciones y festivos. En la remuneración, la referencia es **el convenio de la empresa usuaria**.

Una ETT trabaja a la vez con hoteles, almacenes, oficinas y fábricas de varias provincias, así que necesita consultar **muchos convenios distintos**. Ahí está el problema que describe el [brief](../brief.md).

## Resumen para el producto

1. La unidad es el **convenio** (código), no el PDF.
2. Cada convenio es una **serie de publicaciones** que hay que leer en conjunto.
3. Toda respuesta necesita una **fecha**.
4. Antes de calcular hay que **preguntar** lo que decide la fila de la tabla.
5. Hay que distinguir provisional de definitivo, y vencido de no aplicable.
6. Cada cifra debe enlazar a **su publicación**.

## Fuentes

- [Estatuto de los Trabajadores](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430): arts. 3 (jerarquía), 82-92 (convenios).
- [Real Decreto 713/2010](https://www.boe.es/buscar/act.php?id=BOE-A-2010-9274): registro; anexo 3, formato del código.
- [Ley 14/1994](https://www.boe.es/buscar/act.php?id=BOE-A-1994-12554): art. 11, derechos de las personas cedidas por ETT.
- PDFs de Hostelería de Málaga (2018, 2020 y 2023 en `indexer/evals/golden/`; BOP n.º 70 de 14-04-2026) y consulta pública de REGCON, 2026-12-29.
