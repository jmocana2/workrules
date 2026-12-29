# Refactor del Indexer — próximos pasos

**Última sesión:** 2026-08-14
**Estado:** golden set con esqueleto listo; falta transcribir a mano los 8 `expected.yaml`.

---

## Dónde lo dejamos

- Documento de decisiones cerrado: [`docs/analysis/indexer-refactor-analysis.md`](./indexer-refactor-analysis.md).
- Golden set con toolchain funcionando en `indexer/`:
  - `indexer/deno.json` — tasks `golden:build` y `golden:check`.
  - `indexer/evals/schema.ts` — schema Zod (`Expected`).
  - `indexer/evals/golden-builder.ts` — YAML → valida → `expected.json` canónico.
  - `indexer/evals/golden/_template.expected.yaml` — plantilla anotada.
  - `indexer/evals/golden/_example.expected.yaml` — ejemplo relleno (datos ficticios).
  - `indexer/evals/golden/README.md` — flujo de trabajo detallado.
- 6 carpetas de convenios con PDFs dentro; `hosteleria-malaga/` tiene 3 subcarpetas (2018, 2020, 2023) para probar multi-vigencia.
- Builder verificado end-to-end (copié `_example`, generó JSON, limpié).

---

## Tarea pendiente para la próxima sesión

**Rellenar 8 `expected.yaml`** — uno por PDF:

- `consultoria-TIC-estatal/expected.yaml`
- `corte-ingles-empresa/expected.yaml`
- `grandes-almacenes-estatal/expected.yaml`
- `hosteleria-madrid/expected.yaml`
- `hosteleria-malaga/2018/expected.yaml` → `es_version_actual: false`
- `hosteleria-malaga/2020/expected.yaml` → `es_version_actual: false`
- `hosteleria-malaga/2023/expected.yaml` → `es_version_actual: true`, misma `codigo_familia` que las anteriores
- `oficinas-despachos-madrid/expected.yaml`

### Flujo por convenio (~15-20 min cada uno)

1. Copiar la plantilla:
   ```bash
   cp indexer/evals/golden/_template.expected.yaml indexer/evals/golden/<carpeta>/expected.yaml
   ```
2. Abrir PDF a la izquierda + `expected.yaml` a la derecha.
3. Rellenar en este orden (desbloquea eval grueso en 5 min):
   1. `metadatos` (nombre, REGCON, familia, ámbito, vigencia)
   2. `agregados` (contar nº total de categorías, áreas, grupos)
   3. `jornada` + `vacaciones`
   4. Opcionales: `horas_extra`, `periodo_prueba`
   5. **Al final**: 3-5 `categorias_criticas` (alta, media, baja + una rara)
4. Cada 5 min validar:
   ```bash
   cd indexer && deno task golden:check
   ```
5. Al terminar todos, generar los JSON:
   ```bash
   cd indexer && deno task golden:build
   ```
6. Commit YAML + JSON juntos.

### Reglas de oro (no negociables)

- **Transcribir literal**: si el PDF publica anual, `unidad: anual`. No dividir por 14.
- **`codigo_familia: null`** si el PDF no lo declara. Nada de inventar.
- **Datos faltantes = borrar la línea**, nunca dejar `""` ni `0`.
- **`fuente: "pág. X, tabla Y"`** en cada importe → trazabilidad.
- **Solo 3-5 categorías críticas** por convenio. El total va en `agregados.num_categorias_total`.

### Comandos útiles

```bash
# Si es la primera vez y el proxy corporativo da SSL error:
cd indexer && deno cache --unsafely-ignore-certificate-errors evals/golden-builder.ts

# Validación rápida (no escribe)
cd indexer && deno task golden:check

# Genera todos los expected.json
cd indexer && deno task golden:build
```

---

## Después del golden set (Fase 1 en adelante)

Cuando los 8 `expected.yaml` estén rellenos y validados, seguir el plan por fases de `indexer-refactor-analysis.md`:

- **Fase 1** — cambios de dominio + BD: migración `codigo_familia` / `vigente_desde` / `vigente_hasta` / `es_version_actual`; nuevo schema `perfil_data` con `importes[]`; actualizar retriever y `calculate-salary`; purgar convenios ya indexados.
- **Fase 2** — indexer nativo Deno con hexagonal: 6 pases, adapters Anthropic/OpenAI/Supabase, CLI local.
- **Fase 3** — evals + CI: runner contra golden set + `indexer-ci.yml` en PR.
- **Fase 4** — Edge Function productiva + retirada de n8n.

---

## Riesgos abiertos que recordar

- **Pase 5 y `max_tokens` en Haiku** — el bug que reventó en pruebas anteriores. Adapter debe detectar `stop_reason === "max_tokens"` y hacer rechunk o upgrade a Sonnet solo ese pase.
- **Edge Function timeout 150s** — aceptado para v1; migrar a Cloud Run solo si datos reales lo exigen.
- **SSL en corporativo** — Deno necesita `--unsafely-ignore-certificate-errors` al primer cache.
