// `pnpm curriculum:validate` : valide les données du programme (schéma + cohérence) et,
// si les PDF sont présents dans curriculum/pdf/, vérifie leur empreinte SHA-256.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkCurriculum } from "./checks";
import { CurriculumError, defaultCurriculumRoot, loadCurriculum, type CurriculumFile } from "./load";
import { GRADES } from "./schema";

function countItems(f: CurriculumFile): string {
  switch (f.kind) {
    case "francais":
    case "mathematique":
      return `${f.data.elements.length} éléments`;
    case "verbes-temps":
      return `${f.data.verbes.length} verbes`;
    case "liste-orthographique":
      return Object.entries(f.data.annees)
        .map(([g, l]) => `${g} : ${l?.entrees.length ?? 0} entrées`)
        .join(", ");
    case "conjugaisons":
      return `${f.data.verbes.length} verbes conjugués`;
  }
}

function main(): number {
  const root = process.argv[2] ?? defaultCurriculumRoot();
  let curriculum;
  try {
    curriculum = loadCurriculum(root);
  } catch (e) {
    if (e instanceof CurriculumError) {
      console.error(e.message);
      return 1;
    }
    throw e;
  }

  const problems = checkCurriculum(curriculum);

  // Empreintes des PDF, seulement s'ils ont été téléchargés localement (ils ne sont pas dans le dépôt).
  let pdfChecked = 0;
  for (const d of curriculum.sources.documents) {
    if (d.type !== "pdf" || !d.fichier_local || !d.sha256) continue;
    const path = join(root, "pdf", d.fichier_local);
    if (!existsSync(path)) continue;
    const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
    pdfChecked++;
    if (sha !== d.sha256) {
      problems.push(`${d.id} : le PDF local a changé (${sha}) : nouvelle version du ministère ? Les données qui en viennent doivent repasser en validation.`);
    }
  }

  for (const f of curriculum.files) {
    const states = GRADES.filter((g) => f.data.validation[g]).map((g) => `${g} ${f.data.validation[g]}`).join(", ");
    console.log(`✓ ${f.path} : ${countItems(f)} (${states})`);
  }
  console.log(`PDF vérifiés : ${pdfChecked} (déposer les PDF dans ${join(root, "pdf")} pour vérifier les empreintes)`);

  if (problems.length) {
    console.error(`\n${problems.length} problème(s) :\n- ${problems.join("\n- ")}`);
    return 1;
  }
  console.log("Programme valide.");
  return 0;
}

process.exitCode = main();
