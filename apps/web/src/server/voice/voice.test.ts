import { describe, expect, it } from "vitest";
import {
  AZURE_VISEME_TO_MOUTH,
  CLOSED_MOUTH,
  mouthTargetAt,
  smoothMouth,
  visemeAt,
  wordIndexAt,
} from "@/lib/avatar/lip-sync";
import { cleanForSpeech, SentenceSplitter } from "./sentence-splitter";
import { alignWords, buildSsml, escapeXml, playbackRateFor } from "./ssml";

describe("SentenceSplitter", () => {
  it("rend chaque phrase dès qu'elle est complète", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Regarde bien les dizaines")).toEqual([]);
    expect(splitter.push(". Combien en vois-tu ? Pre")).toEqual([
      "Regarde bien les dizaines.",
      "Combien en vois-tu ?",
    ]);
    expect(splitter.flush()).toEqual(["Pre"]);
  });

  it("regroupe une phrase trop courte avec la suivante", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Bravo ! Tu as trouvé la bonne réponse. ")).toEqual([
      "Bravo ! Tu as trouvé la bonne réponse.",
    ]);
  });

  it("ne coupe pas les nombres décimaux ni l'argent", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Ça coûte 2,50 $ en tout. ")).toEqual(["Ça coûte 2,50 $ en tout."]);
    expect(splitter.push("Le résultat est 3.5 environ")).toEqual([]);
  });

  it("coupe aux sauts de ligne et retire les puces", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("- Première idée importante\n- Deuxième idée importante\n")).toEqual([
      "Première idée importante",
      "Deuxième idée importante",
    ]);
  });
});

describe("cleanForSpeech", () => {
  it("retire le Markdown", () => {
    expect(cleanForSpeech("**Bravo** pour ton _travail_ !")).toBe("Bravo pour ton travail !");
  });
});

describe("SSML", () => {
  it("échappe le texte et applique le débit pour une voix standard", () => {
    const ssml = buildSsml("Toi & moi <3", "fr-CA-SylvieNeural", -8);
    expect(ssml).toContain('xml:lang="fr-CA"');
    expect(ssml).toContain('<prosody rate="-8%">Toi &amp; moi &lt;3</prosody>');
  });

  it("n'applique pas le débit SSML à une voix HD : c'est le navigateur qui ralentit", () => {
    const voice = "fr-CA-Sylvie:DragonHDLatestNeural";
    expect(buildSsml("Allô", voice, -10)).not.toContain("prosody");
    expect(playbackRateFor(voice, -10)).toBeCloseTo(0.9);
    expect(playbackRateFor("fr-CA-SylvieNeural", -10)).toBe(1);
  });

  it("ajoute une pause après une question", () => {
    expect(buildSsml("Tu es prêt ?", "fr-CA-ThierryNeural", 0)).toContain('<break time="300ms"/>');
  });

  it("escapeXml échappe les apostrophes", () => {
    expect(escapeXml("l'école")).toBe("l&apos;école");
  });
});

describe("alignWords", () => {
  it("retrouve la position des mots, apostrophes comprises", () => {
    const words = alignWords("Aujourd’hui, on compte.", [
      { t: 0, d: 400, text: "Aujourd'hui" },
      { t: 450, d: 100, text: "on" },
      { t: 600, d: 300, text: "compte" },
    ]);
    expect(words.map((w) => [w.start, w.end])).toEqual([
      [0, 11],
      [13, 15],
      [16, 22],
    ]);
  });

  it("marque -1 un mot introuvable sans bloquer les suivants", () => {
    const words = alignWords("Il a 12 ans.", [
      { t: 0, d: 1, text: "Il" },
      { t: 1, d: 1, text: "douze" },
      { t: 2, d: 1, text: "ans" },
    ]);
    expect(words.map((w) => w.start)).toEqual([0, -1, 8]);
  });
});

describe("synchro des lèvres", () => {
  const cues = [
    { t: 0, id: 0 },
    { t: 100, id: 2 },
    { t: 200, id: 21 },
  ];

  it("couvre les 22 visèmes d'Azure", () => {
    expect(AZURE_VISEME_TO_MOUTH).toHaveLength(22);
  });

  it("trouve le visème actif", () => {
    expect(visemeAt(cues, -5)).toBe(0);
    expect(visemeAt(cues, 150)).toBe(2);
    expect(visemeAt(cues, 999)).toBe(21);
  });

  it("ouvre la bouche sur « a » et la ferme sur « p b m »", () => {
    expect(mouthTargetAt(cues, 150, 1).aa).toBe(1);
    expect(mouthTargetAt(cues, 250, 1)).toEqual(CLOSED_MOUTH);
  });

  it("lisse sans dépasser la cible", () => {
    const target = { ...CLOSED_MOUTH, aa: 1 };
    const step = smoothMouth(CLOSED_MOUTH, target, 16);
    expect(step.aa).toBeGreaterThan(0);
    expect(step.aa).toBeLessThan(1);
    expect(smoothMouth(step, target, 10_000).aa).toBeCloseTo(1);
  });

  it("suit le mot en cours", () => {
    const words = [{ t: 0 }, { t: 300 }, { t: 700 }];
    expect(wordIndexAt(words, -1)).toBe(-1);
    expect(wordIndexAt(words, 350)).toBe(1);
    expect(wordIndexAt(words, 9000)).toBe(2);
  });
});
