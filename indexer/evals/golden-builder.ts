// indexer/evals/golden-builder.ts
//
// Recorre indexer/evals/golden/**/expected.yaml, valida contra Expected
// (schema.ts) y genera el expected.json canónico junto a cada .yaml.
//
// Uso:
//   deno task golden:build          # valida + escribe expected.json
//   deno task golden:check          # solo valida (para CI), no escribe
//
// Los archivos que empiezan por "_" (ej. _template, _example) se ignoran.

import { walk } from "@std/fs";
import { parse as parseYaml } from "@std/yaml";
import { dirname, fromFileUrl, join, relative } from "@std/path";
import { Expected } from "./schema.ts";

const CHECK_ONLY = Deno.args.includes("--check");
const GOLDEN_ROOT = fromFileUrl(new URL("./golden/", import.meta.url));

type Report = {
  file: string;
  status: "ok" | "invalid_yaml" | "invalid_schema";
  message?: string;
};

async function processFile(path: string): Promise<Report> {
  const rel = relative(GOLDEN_ROOT, path);
  const raw = await Deno.readTextFile(path);

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (e) {
    return {
      file: rel,
      status: "invalid_yaml",
      message: (e as Error).message,
    };
  }

  const result = Expected.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  · ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    return {
      file: rel,
      status: "invalid_schema",
      message: "\n" + issues,
    };
  }

  if (!CHECK_ONLY) {
    const outPath = join(dirname(path), "expected.json");
    const json = JSON.stringify(result.data, null, 2) + "\n";
    await Deno.writeTextFile(outPath, json);
  }

  return { file: rel, status: "ok" };
}

async function main() {
  const reports: Report[] = [];
  for await (
    const entry of walk(GOLDEN_ROOT, {
      exts: [".yaml", ".yml"],
      includeDirs: false,
    })
  ) {
    const base = entry.name;
    if (base.startsWith("_")) continue; // _template, _example
    if (!base.endsWith("expected.yaml") && !base.endsWith("expected.yml")) {
      continue;
    }
    reports.push(await processFile(entry.path));
  }

  const ok = reports.filter((r) => r.status === "ok");
  const failed = reports.filter((r) => r.status !== "ok");

  for (const r of ok) console.log(`  OK   ${r.file}`);
  for (const r of failed) {
    console.error(`  FAIL ${r.file}  [${r.status}]${r.message ?? ""}`);
  }

  console.log(
    `\n${ok.length} ok, ${failed.length} failed, ${reports.length} total${
      CHECK_ONLY ? " (check-only)" : ""
    }`,
  );

  if (failed.length > 0) Deno.exit(1);
  if (reports.length === 0) {
    console.warn("no expected.yaml files found under evals/golden/");
  }
}

if (import.meta.main) await main();
