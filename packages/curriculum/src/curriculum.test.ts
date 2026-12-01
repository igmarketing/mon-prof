import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  CurriculumError,
  checkCurriculum,
  defaultCurriculumRoot,
  elementsForGrade,
  frenchDataForGrade,
  loadCurriculum,
  objectivesForGrade,
  parentNumero,
  type Curriculum,
  type FrenchProgressionFile,
  type MathProgressionFile,
} from "./index";

const curriculum: Curriculum = loadCurriculum();

function frenchFile(name: string): FrenchProgressionFile {
  const f = curriculum.files.find((x) => x.path.endsWith(`/${name}.yaml`));
  if (f?.kind !== "francais") throw new Error(`fichier ${name} introuvable`);
  return f.data;
}

function mathFile(name: string): MathProgressionFile {
  const f = curriculum.files.find((x) => x.path.endsWith(`/${name}.yaml`));
  if (f?.kind !== "mathematique") throw new Error(`fichier ${name} introuvable`);
  return f.data;
}

describe("données du programme", () => {
  it("passent le schéma et les vérifications de cohérence", () => {
    expect(checkCurriculum(curriculum)).toEqual([]);
  });

  it("contiennent les fichiers attendus", () => {
    const paths = curriculum.files.map((f) => f.path).sort();
    expect(paths).toContain("qc/primaire/francais-actualise-2026/grammaire-phrase.yaml");
    expect(paths).toContain("qc/primaire/francais-actualise-2026/orthographe.yaml");
    expect(paths).toContain("qc/primaire/francais-actualise-2026/verbes-temps.yaml");
    expect(paths).toContain("qc/primaire/francais-actualise-2026/conjugaisons.yaml");
    expect(paths).toContain("qc/primaire/mathematique-pda/arithmetique.yaml");
    expect(paths).toHaveLength(16);
  });

  it("sont validées pour la 3e et la 4e année dans chaque fichier, et seulement pour ces années", () => {
    for (const f of curriculum.files) {
      expect(f.data.validation, f.path).toEqual({ "3e": "valide", "4e": "valide" });
    }
  });

  it("gardent les statuts lus dans le PDF (français, p. 84 : phrase graphique)", () => {
    const el = frenchFile("grammaire-phrase").elements.find((e) => e.id === "fr.grammaire-phrase.phrase.2.2.3");
    expect(el?.enonce).toBe(
      "Elle peut être formée de phrases syntaxiques liées par une virgule (juxtaposition) ou une conjonction comme et ou ou (coordination) (ex. : J’ai mangé un sandwich et j’ai bu du lait.)",
    );
    expect(el?.page).toBe(84);
    expect(el?.progression?.["3e"]).toEqual({ statut: "appropriation", competences: ["L"] });
    expect(el?.progression?.["4e"]).toEqual({ statut: "consolidation", competences: ["L"] });
    expect(el?.progression?.["5e"]).toEqual({ statut: "appropriation_et_consolidation", competences: ["L", "É"] });
  });

  it("gardent les statuts lus dans le PDF (mathématique, p. 6 : nombre pair ou impair)", () => {
    const el = mathFile("arithmetique").elements.find((e) => e.id === "ma.arithmetique.sens-et-ecriture-des-nombres.A.11.a");
    expect(el?.enonce).toBe("nombre pair ou impair");
    expect(el?.progression).toEqual({
      "1re": "avec_intervention",
      "2e": "seul_fin_annee",
      "3e": "reutilisation",
      "4e": "reutilisation",
      "5e": "reutilisation",
      "6e": "reutilisation",
    });
    const section = mathFile("arithmetique").elements.find((e) => e.id === "ma.arithmetique.sens-et-ecriture-des-nombres.A");
    expect(section?.bornes_par_cycle).toEqual({ "1er": "1000", "2e": "100 000", "3e": "1 000 000" });
  });

  it("gardent la liste orthographique complète de 3e et de 4e année", () => {
    const f = curriculum.files.find((x) => x.kind === "liste-orthographique");
    if (f?.kind !== "liste-orthographique") throw new Error("liste absente");
    expect(f.data.annees["3e"]?.entrees).toHaveLength(454);
    expect(f.data.annees["4e"]?.entrees).toHaveLength(555);
    expect(f.data.annees["3e"]?.entrees).toContainEqual({ mot: "boite", classe: "nom", genre: "féminin", nombre: "singulier", ro: true });
  });

  it("gardent le tableau des verbes de l'annexe 8", () => {
    const f = curriculum.files.find((x) => x.kind === "verbes-temps");
    if (f?.kind !== "verbes-temps") throw new Error("annexe 8 absente");
    expect(f.data.verbes).toHaveLength(21);
    const aimer = f.data.verbes.find((v) => v.verbe === "Aimer");
    expect(aimer?.annees["indicatif-present-passe-compose"]).toBe("3e-4e");
    const pouvoir = f.data.verbes.find((v) => v.verbe === "Pouvoir");
    expect(pouvoir?.annees["imperatif-present"]).toBeNull();
  });

  it("gardent les formes conjuguées d'Usito des verbes de 3e et de 4e année", () => {
    const f = curriculum.files.find((x) => x.kind === "conjugaisons");
    if (f?.kind !== "conjugaisons") throw new Error("conjugaisons absentes");
    expect(f.data.verbes.map((v) => v.verbe)).toEqual(["Avoir", "Être", "Aimer", "Manger", "Commencer"]);
    const avoir = f.data.verbes.find((v) => v.verbe === "Avoir");
    expect(avoir?.temps["indicatif-present"]?.formes).toEqual(["ai", "as", "a", "avons", "avez", "ont"]);
    const commencer = f.data.verbes.find((v) => v.verbe === "Commencer");
    expect(commencer?.temps["indicatif-present"]?.formes[3]).toBe("commençons");
    expect(commencer?.temps["indicatif-imparfait"]?.formes[0]).toBe("commençais");
    const manger = f.data.verbes.find((v) => v.verbe === "Manger");
    expect(manger?.temps["indicatif-present"]?.formes[3]).toBe("mangeons");
  });
});

describe("frenchDataForGrade", () => {
  it("donne les mots de la liste de l'année et les verbes que l'annexe 8 associe à l'année", () => {
    const third = frenchDataForGrade(curriculum, "3e");
    const fourth = frenchDataForGrade(curriculum, "4e");
    expect(third.mots).toHaveLength(454);
    expect(fourth.mots).toHaveLength(555);
    expect(third.verbes.map((v) => v.infinitif)).toEqual(["avoir", "être", "aimer"]);
    expect(fourth.verbes.map((v) => v.infinitif)).toEqual(["avoir", "être", "aimer", "manger", "commencer"]);
    expect(Object.keys(third.verbes[0]?.temps ?? {})).toHaveLength(8);
    expect(third.verbes[0]?.participePasse).toEqual(["eu", "eus", "eue", "eues"]);
  });

  it("ne donne rien pour une année non validée", () => {
    expect(frenchDataForGrade(curriculum, "5e")).toEqual({ mots: [], verbes: [] });
  });
});

describe("elementsForGrade", () => {
  /** Copie du programme où plus rien n'est validé pour cette année. */
  function unvalidated(grade: "3e" | "4e"): Curriculum {
    const copy = structuredClone(curriculum);
    for (const f of copy.files) f.data.validation[grade] = "a_valider";
    return copy;
  }

  it("renvoie les éléments validés de l'année, en français et en mathématique", () => {
    const out = elementsForGrade(curriculum, "4e");
    expect(out.length).toBeGreaterThan(300);
    expect(out.every((x) => x.element.progression?.["4e"] && x.validation === "valide")).toBe(true);
    expect(out.some((x) => x.matiere === "mathematique")).toBe(true);
    expect(out.some((x) => x.matiere === "francais")).toBe(true);
  });

  it("ne renvoie rien pour une année non validée", () => {
    expect(elementsForGrade(curriculum, "5e")).toEqual([]);
    expect(elementsForGrade(unvalidated("4e"), "4e")).toEqual([]);
  });

  it("renvoie les éléments non validés seulement sur demande explicite", () => {
    const all = elementsForGrade(unvalidated("4e"), "4e", { includeUnvalidated: true });
    expect(all).toHaveLength(elementsForGrade(curriculum, "4e").length);
  });

  it("ne garde que les fichiers validés", () => {
    const copy = unvalidated("4e");
    const f = copy.files.find((x) => x.path.endsWith("/grammaire-phrase.yaml"));
    if (!f) throw new Error("fichier absent");
    f.data.validation["4e"] = "valide";
    const out = elementsForGrade(copy, "4e");
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((x) => x.file === f.path)).toBe(true);
  });
});

describe("objectivesForGrade", () => {
  it("a un objectif par élément validé de l'année, sans les données à valider", () => {
    expect(objectivesForGrade(curriculum, "4e")).toHaveLength(elementsForGrade(curriculum, "4e").length);
    expect(objectivesForGrade(curriculum, "5e")).toEqual([]);
  });

  it("donne le contexte des titres parents et le texte de la légende", () => {
    const o = objectivesForGrade(curriculum, "4e").find((x) => x.id === "ma.arithmetique.sens-et-ecriture-des-nombres.A.1.c");
    expect(o).toMatchObject({
      enonce: "par bonds",
      contexte: ["Nombres naturels inférieurs à… (2e cycle : 100 000)", "Compter ou réciter la comptine des nombres naturels"],
      statut: "seul_fin_annee",
      statutTexte: "L’élève le fait par lui-même à la fin de l’année scolaire.",
    });
    const fr = objectivesForGrade(curriculum, "3e").find((x) => x.id === "fr.grammaire-phrase.phrase.2.2.3");
    expect(fr?.contexte).toEqual([
      "Reconnaît et utilise des caractéristiques d’une phrase graphique",
      "Une phrase graphique peut être formée de plus d’une phrase syntaxique",
    ]);
    expect(fr).toMatchObject({ statut: "appropriation", competences: ["L"], page: 84 });
  });

  it("présente un bloc de vocabulaire comme sa liste officielle", () => {
    const o = objectivesForGrade(curriculum, "4e").find((x) => x.id === "ma.arithmetique.sens-et-ecriture-des-nombres.A.vocabulaire-2");
    expect(o?.enonce).toMatch(/^Vocabulaire : Base dix, position/);
    expect(o?.numero).toBeNull();
  });
});

describe("parentNumero", () => {
  it("remonte d'un niveau", () => {
    expect(parentNumero("2.2.3")).toBe("2.2");
    expect(parentNumero("A.1.a")).toBe("A.1");
    expect(parentNumero("1")).toBeNull();
  });
});

describe("détection des erreurs", () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

  function tempCopy(): string {
    const dir = mkdtempSync(join(tmpdir(), "curriculum-"));
    dirs.push(dir);
    cpSync(join(defaultCurriculumRoot(), "sources.yaml"), join(dir, "sources.yaml"));
    mkdirSync(join(dir, "qc"), { recursive: true });
    return dir;
  }

  it("refuse un statut inventé", () => {
    const dir = tempCopy();
    const src = readFileSync(join(defaultCurriculumRoot(), "qc/primaire/francais-actualise-2026/lexique.yaml"), "utf8");
    writeFileSync(join(dir, "qc/lexique.yaml"), src.replace("statut: consolidation", "statut: maitrise"));
    expect(() => loadCurriculum(dir)).toThrow(CurriculumError);
  });

  it("repère une liste de mots modifiée", () => {
    const dir = tempCopy();
    const src = readFileSync(join(defaultCurriculumRoot(), "qc/primaire/francais-actualise-2026/orthographe.yaml"), "utf8");
    writeFileSync(join(dir, "qc/orthographe.yaml"), src.replace('{mot: "achat"', '{mot: "achats"'));
    expect(checkCurriculum(loadCurriculum(dir)).join("\n")).toMatch(/empreinte de la liste modifiée/);
  });

  it("repère une forme conjuguée modifiée", () => {
    const dir = tempCopy();
    const root = join(defaultCurriculumRoot(), "qc/primaire/francais-actualise-2026");
    cpSync(join(root, "verbes-temps.yaml"), join(dir, "qc/verbes-temps.yaml"));
    const src = readFileSync(join(root, "conjugaisons.yaml"), "utf8");
    writeFileSync(join(dir, "qc/conjugaisons.yaml"), src.replace('"avons", "avez"', '"avont", "avez"'));
    expect(checkCurriculum(loadCurriculum(dir)).join("\n")).toMatch(/Avoir : empreinte des formes modifiée/);
  });

  it("repère une page qui n'existe pas dans le document", () => {
    const dir = tempCopy();
    const src = readFileSync(join(defaultCurriculumRoot(), "qc/primaire/mathematique-pda/geometrie.yaml"), "utf8");
    writeFileSync(join(dir, "qc/geometrie.yaml"), src.replace("page: 14", "page: 99"));
    expect(checkCurriculum(loadCurriculum(dir)).join("\n")).toMatch(/page 99 > 24 pages/);
  });

  it("repère un élément dont le parent manque", () => {
    const dir = tempCopy();
    // fins de ligne normalisées : le dépôt peut être extrait en CRLF (core.autocrlf)
    const src = readFileSync(join(defaultCurriculumRoot(), "qc/primaire/francais-actualise-2026/grammaire-texte.yaml"), "utf8").replace(/\r\n/g, "\n");
    const broken = src.replace(/  - id: fr\.grammaire-texte\.organisation-et-progression-de-l-information\.1\.2\n(    .*\n)+?(?=  - id:)/, "");
    expect(broken).not.toBe(src);
    writeFileSync(join(dir, "qc/grammaire-texte.yaml"), broken);
    expect(checkCurriculum(loadCurriculum(dir)).join("\n")).toMatch(/parent 1\.2 absent/);
  });
});
