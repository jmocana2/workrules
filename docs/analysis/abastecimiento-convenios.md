# Abastecimiento de convenios: cómo llegan, se guardan y se mantienen

> **Estado:** borrador de requisitos (2026-10-30). Falta el análisis y la verificación.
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
