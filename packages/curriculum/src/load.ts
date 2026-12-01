import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { z } from "zod";
import {
  ConjugationFile,
  FrenchProgressionFile,
  MathProgressionFile,
  SourcesFile,
  SpellingListFile,
  VerbTenseFile,
} from "./schema";

export type CurriculumFile =
  | { path: string; kind: "francais"; data: FrenchProgressionFile }
  | { path: string; kind: "mathematique"; data: MathProgressionFile }
  | { path: string; kind: "verbes-temps"; data: VerbTenseFile }
  | { path: string; kind: "liste-orthographique"; data: SpellingListFile }
  | { path: string; kind: "conjugaisons"; data: ConjugationFile };

export type Curriculum = {
  root: string;
  sources: SourcesFile;
  files: CurriculumFile[];
};

export class CurriculumError extends Error {
  constructor(readonly problems: string[]) {
    super(`Programme invalide :\n- ${problems.join("\n- ")}`);
  }
}

/** Dossier curriculum/ du dépôt (à côté de packages/). */
export function defaultCurriculumRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../../curriculum");
}

function listYaml(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listYaml(full);
    return entry.name.endsWith(".yaml") ? [full] : [];
  });
}

function formatIssues(file: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `${file} : ${i.path.join(".") || "(racine)"} : ${i.message}`);
}

function readYaml(path: string): unknown {
  return parse(readFileSync(path, "utf8"));
}

/** Lit et valide (Zod) sources.yaml et tous les fichiers de données. Lève CurriculumError en cas de problème. */
export function loadCurriculum(root: string = defaultCurriculumRoot()): Curriculum {
  const problems: string[] = [];
  const sourcesPath = join(root, "sources.yaml");
  const sourcesResult = SourcesFile.safeParse(readYaml(sourcesPath));
  if (!sourcesResult.success) {
    throw new CurriculumError(formatIssues("sources.yaml", sourcesResult.error));
  }

  const files: CurriculumFile[] = [];
  for (const path of listYaml(join(root, "qc")).sort()) {
    const rel = relative(root, path).split(sep).join("/");
    const raw = readYaml(path) as { type?: unknown; matiere?: unknown } | null;
    const type = raw?.type;
    if (type === "progression" && raw?.matiere === "francais") {
      const r = FrenchProgressionFile.safeParse(raw);
      if (r.success) files.push({ path: rel, kind: "francais", data: r.data });
      else problems.push(...formatIssues(rel, r.error));
    } else if (type === "progression" && raw?.matiere === "mathematique") {
      const r = MathProgressionFile.safeParse(raw);
      if (r.success) files.push({ path: rel, kind: "mathematique", data: r.data });
      else problems.push(...formatIssues(rel, r.error));
    } else if (type === "verbes-temps") {
      const r = VerbTenseFile.safeParse(raw);
      if (r.success) files.push({ path: rel, kind: "verbes-temps", data: r.data });
      else problems.push(...formatIssues(rel, r.error));
    } else if (type === "liste-orthographique") {
      const r = SpellingListFile.safeParse(raw);
      if (r.success) files.push({ path: rel, kind: "liste-orthographique", data: r.data });
      else problems.push(...formatIssues(rel, r.error));
    } else if (type === "conjugaisons") {
      const r = ConjugationFile.safeParse(raw);
      if (r.success) files.push({ path: rel, kind: "conjugaisons", data: r.data });
      else problems.push(...formatIssues(rel, r.error));
    } else {
      problems.push(`${rel} : type de fichier inconnu (${String(type)}, ${String(raw?.matiere)})`);
    }
  }
  if (problems.length) throw new CurriculumError(problems);
  return { root, sources: sourcesResult.data, files };
}
