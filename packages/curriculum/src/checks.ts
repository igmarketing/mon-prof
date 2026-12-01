import { createHash } from "node:crypto";
import type { Curriculum } from "./load";
import type { WordEntry } from "./schema";

/** Ligne canonique d'une entrée de liste orthographique, telle qu'affichée par Usito (sert à l'empreinte). */
export function canonicalWordLine(e: WordEntry): string {
  return [e.mot, e.ro ? "RO" : "", e.classe, e.genre ?? "", e.nombre ?? ""].join("|");
}

export function canonicalWordListSha256(entries: WordEntry[]): string {
  return createHash("sha256").update(entries.map(canonicalWordLine).join("\n"), "utf8").digest("hex");
}

/** Numéro du parent : « 2.2.3 » → « 2.2 », « A.1.a » → « A.1 », « 1 » → null. */
export function parentNumero(numero: string): string | null {
  const i = numero.lastIndexOf(".");
  return i === -1 ? null : numero.slice(0, i);
}

/**
 * Vérifications entre fichiers, au-delà du schéma : documents et légendes connus, pages existantes,
 * identifiants uniques, parents présents, notes définies, empreintes des listes de mots.
 * Renvoie la liste des problèmes (vide si tout est cohérent).
 */
export function checkCurriculum(c: Curriculum): string[] {
  const problems: string[] = [];
  const docs = new Map(c.sources.documents.map((d) => [d.id, d]));
  const legends = new Map(c.sources.legendes.map((l) => [l.id, l]));

  if (docs.size !== c.sources.documents.length) problems.push("sources.yaml : identifiant de document en double");
  if (legends.size !== c.sources.legendes.length) problems.push("sources.yaml : identifiant de légende en double");
  for (const l of c.sources.legendes) {
    if (!docs.has(l.document)) problems.push(`sources.yaml : légende ${l.id} : document inconnu ${l.document}`);
  }

  const ids = new Set<string>();
  const checkPage = (file: string, documentId: string, page: number, what: string) => {
    const doc = docs.get(documentId);
    if (doc?.pages && page > doc.pages) problems.push(`${file} : ${what} : page ${page} > ${doc.pages} pages`);
  };

  for (const f of c.files) {
    const doc = docs.get(f.data.document);
    if (!doc) {
      problems.push(`${f.path} : document inconnu ${f.data.document}`);
      continue;
    }

    if (f.kind === "francais" || f.kind === "mathematique") {
      const legend = legends.get(f.data.legende);
      if (!legend) {
        problems.push(`${f.path} : légende inconnue ${f.data.legende}`);
        continue;
      }
      if (legend.document !== f.data.document) problems.push(`${f.path} : la légende ne vient pas du même document`);
      const statuses = new Set(legend.statuts.map((s) => s.statut));
      const competenceCodes = new Set((legend.competences ?? []).map((k) => k.code));
      const prefix = f.kind === "francais" ? "fr." : "ma.";
      const fileNotes = f.data.notes ?? {};
      const seenNumeros = new Set<string>();

      for (const e of f.data.elements) {
        if (ids.has(e.id)) problems.push(`${f.path} : identifiant en double ${e.id}`);
        ids.add(e.id);
        if (!e.id.startsWith(prefix)) problems.push(`${f.path} : ${e.id} devrait commencer par ${prefix}`);
        checkPage(f.path, f.data.document, e.page, e.id);
        for (const n of e.notes ?? []) {
          if (!fileNotes[n]) problems.push(`${f.path} : ${e.id} : note ${n} absente de « notes »`);
        }

        const scope = "domaine" in e ? `${e.domaine}|${e.tableau}` : e.tableau;
        if (e.numero) {
          const key = `${scope}|${e.numero}`;
          const parent = parentNumero(e.numero);
          if (parent && !seenNumeros.has(`${scope}|${parent}`)) {
            problems.push(`${f.path} : ${e.id} : parent ${parent} absent (ou placé après)`);
          }
          seenNumeros.add(key);
        }

        for (const [grade, cell] of Object.entries(e.progression ?? {})) {
          const statut = typeof cell === "string" ? cell : cell.statut;
          if (!statuses.has(statut)) problems.push(`${f.path} : ${e.id} : statut ${statut} absent de la légende`);
          if (typeof cell !== "string") {
            for (const k of cell.competences ?? []) {
              if (!competenceCodes.has(k)) problems.push(`${f.path} : ${e.id} : compétence ${k} absente de la légende`);
            }
            if (cell.statut === "reutilisation" && cell.competences?.length) {
              problems.push(`${f.path} : ${e.id} : ${grade} : réutilisation avec compétences`);
            }
          }
        }
      }
    } else if (f.kind === "verbes-temps") {
      checkPage(f.path, f.data.document, f.data.page, "tableau des verbes");
    } else {
      for (const [grade, list] of Object.entries(f.data.annees)) {
        if (!list) continue;
        const expectedCode = `MEQ_LISTE_PRIMAIRE_0${grade[0]}`;
        if (list.liste_meq !== expectedCode) problems.push(`${f.path} : ${grade} : liste ${list.liste_meq} ≠ ${expectedCode}`);
        if (list.entrees.length !== list.nombre_entrees) {
          problems.push(`${f.path} : ${grade} : ${list.entrees.length} entrées, ${list.nombre_entrees} attendues`);
        }
        const sha = canonicalWordListSha256(list.entrees);
        if (sha !== list.sha256_canonique) problems.push(`${f.path} : ${grade} : empreinte de la liste modifiée (${sha})`);
      }
    }
  }
  return problems;
}
