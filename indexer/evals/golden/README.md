# Golden set del indexer

Colección de convenios reales con su `expected.yaml` transcrito a mano. Es la fuente de verdad contra la que se miden los evals del indexer.

## Estructura

```
golden/
├── _template.expected.yaml          # plantilla vacía anotada (copiar y renombrar)
├── _example.expected.yaml           # ejemplo relleno con datos ficticios
├── README.md
│
├── consultoria-TIC-estatal/
│   ├── convenio_TIC_2025_2027.pdf
│   ├── expected.yaml                ← rellenar a mano
│   └── expected.json                ← generado por `deno task golden:build`
│
├── corte-ingles-empresa/
├── grandes-almacenes-estatal/
├── hosteleria-madrid/
├── hosteleria-malaga/
│   ├── 2018/                        ← misma familia, 3 vigencias
│   │   ├── hosteleria-malaga-2018.pdf
│   │   └── expected.yaml
│   ├── 2020/
│   │   ├── hosteleria-malaga-2020.pdf
│   │   └── expected.yaml            (es_version_actual: false)
│   └── 2023/
│       ├── hosteleria-malaga-2023.pdf
│       └── expected.yaml            (es_version_actual: true)
└── oficinas-despachos-madrid/
```

## Flujo de trabajo

### 1. Rellenar un convenio

```bash
# Copia la plantilla al directorio del convenio
cp _template.expected.yaml consultoria-TIC-estatal/expected.yaml
```

Abre el PDF al lado del `expected.yaml`. Rellena SOLO lo que el PDF dice literal:

- **Salarios**: transcribe `anual` si el convenio publica anual. **No dividas por 14**. No inventes valores mensuales.
- **`codigo_familia`**: solo si el PDF lo declara explícitamente (típico: *"código de convenio nº 99001355011983"*). Si no aparece → `null`.
- **`fuente`** en cada importe: `"pág. X, tabla Y"` — permite verificar años después.
- **Categorías**: solo 3-5 en `categorias_criticas`. El total va en `agregados.num_categorias_total`. No transcribas las 40, no aporta al eval.
- **Datos faltantes**: **borra la línea**, no la dejes con valor vacío. Un dato ausente no es un dato = 0.

### 2. Validar

Desde `indexer/`:

```bash
deno task golden:check         # solo valida, no escribe
```

Errores típicos:
- `codigo_regcon: String must contain at least 1 character(s)` → olvidaste rellenar.
- `importes.0.valor: Number must be greater than 0` → dejaste `0.00`.
- `vigente_desde: Invalid` → formato debe ser `"AAAA-MM-DD"` con comillas.

### 3. Generar los `expected.json`

```bash
deno task golden:build         # valida + escribe expected.json junto a cada yaml
```

El `expected.json` es el que consumen los evals del indexer. **No editar a mano**; se regenera desde el YAML.

### 4. Commit

Se commitean tanto `expected.yaml` como `expected.json`. El YAML es la fuente humana; el JSON es lo que consumen los tests. CI ejecutará `deno task golden:check` para asegurar que no se olvide regenerar el JSON.

## Convenios seleccionados

| Directorio | Por qué está en el golden |
|---|---|
| `consultoria-TIC-estatal/` | Multi-año publicado (2025-2027), tablas complejas. Convenio de referencia estatal. |
| `corte-ingles-empresa/` | Convenio de empresa (no sectorial). Estructura distinta. |
| `grandes-almacenes-estatal/` | BOE estatal grande. Muchas categorías, muchas provincias. |
| `hosteleria-madrid/` | Provincial con multi-establecimiento. |
| `hosteleria-malaga/` | **Multi-vigencia**: 2018 base + 2020 extensión + 2023 extensión. Prueba `codigo_familia` + `es_version_actual`. |
| `oficinas-despachos-madrid/` | BOCM con formato de tablas peculiar. |

## Multi-vigencia (hosteleria-malaga)

Los tres años comparten `codigo_familia`. Solo uno tiene `es_version_actual: true`:

- `2018/expected.yaml` → `es_version_actual: false`, `vigente_hasta: "2019-12-31"` (o cuando terminó su vigencia inicial).
- `2020/expected.yaml` → `es_version_actual: false`, `vigente_hasta: "2022-12-31"`.
- `2023/expected.yaml` → `es_version_actual: true`, `vigente_hasta: null` o fecha real.

El eval verificará que el retriever solo devuelva la versión actual cuando el usuario pregunte por "hostelería Málaga" sin más contexto.

## Recomendaciones para transcribir rápido y sin errores

1. **Un convenio por sesión**. No intentes rellenar 8 seguidos, el ojo se cansa y aparecen typos.
2. **Split de pantalla**: PDF a la izquierda, `expected.yaml` a la derecha.
3. **Empieza por metadatos + agregados + jornada**. Son 5 minutos y desbloquean el eval "grueso" incluso sin categorías.
4. **Categorías críticas al final**. Elige 3-5 y transcríbelas con `fuente` completa.
5. **Ejecuta `golden:check` cada 5 minutos** para cazar typos temprano.
6. **Duda entre `mensual` y `anual`**: **transcribe lo que ponga el PDF**, aunque parezca "raro". Si el convenio publica "3200 €", así lo pones. La distinción es exactamente lo que queremos evaluar.
