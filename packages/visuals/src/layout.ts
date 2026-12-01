import { decimalsOf, toHundredths } from "./format";

/**
 * Calculs de mise en page des visuels, faits par le code (jamais par le modèle) :
 * colonnes d'une opération posée avec ses retenues, cases d'un tableau de numération.
 */

export const PLACE_NAMES = [
  "dizaines de mille",
  "unités de mille",
  "centaines",
  "dizaines",
  "unités",
  "dixièmes",
  "centièmes",
] as const;
export type PlaceName = (typeof PLACE_NAMES)[number];

/** Abréviations du tableau de numération (comme en classe). */
export const PLACE_SHORT: Record<PlaceName, string> = {
  "dizaines de mille": "DM",
  "unités de mille": "UM",
  centaines: "C",
  dizaines: "D",
  unités: "U",
  dixièmes: "d",
  centièmes: "c",
};

/** Chiffre de chaque position (index 0 = dizaines de mille … 6 = centièmes) pour un nombre de 0 à 99 999,99. */
export function digitsByPlace(x: number): number[] {
  const h = toHundredths(x);
  const out: number[] = [];
  for (let p = 6; p >= 0; p--) {
    out.push(Math.floor(h / 10 ** p) % 10);
  }
  return out;
}

/** Positions à montrer : de la plus haute utile jusqu'aux unités (ou aux décimales demandées). */
export function placesFor(numbers: readonly number[]): { first: number; last: number } {
  const maxWhole = Math.max(...numbers.map((n) => Math.floor(Math.abs(toHundredths(n)) / 100)));
  const wholeDigits = Math.max(1, maxWhole.toString().length);
  const decimals = Math.max(...numbers.map(decimalsOf));
  return { first: 5 - wholeDigits, last: 4 + decimals };
}

export interface ColumnLayout {
  /** Index des positions affichées (0 = dizaines de mille … 6 = centièmes). */
  places: number[];
  /** Chiffres de chaque ligne par position ; null = case vide (zéro de tête). */
  top: (number | null)[];
  bottom: (number | null)[];
  result: (number | null)[];
  /**
   * Au-dessus de chaque colonne : retenue (addition, « 1 ») ou chiffre du haut après
   * emprunt (soustraction, ex. « 4 » puis « 12 »). null = rien.
   */
  marks: (string | null)[];
  /** Position de la virgule : après cette colonne (index dans `places`), ou null. */
  commaAfter: number | null;
}

/** Colonnes d'une addition ou d'une soustraction posée, retenues calculées. */
export function columnLayout(operation: "+" | "-", a: number, b: number): ColumnLayout {
  const result = operation === "+" ? (toHundredths(a) + toHundredths(b)) / 100 : (toHundredths(a) - toHundredths(b)) / 100;
  const { first, last } = placesFor([a, b, result]);
  const places = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const da = digitsByPlace(a);
  const db = digitsByPlace(b);
  const dr = digitsByPlace(result);
  const lead = (digits: number[], x: number) => {
    const { first: own } = placesFor([x]);
    return places.map((p) => (p < own ? null : (digits[p] ?? 0)));
  };
  const marks: (string | null)[] = places.map(() => null);

  if (operation === "+") {
    let carry = 0;
    for (let i = places.length - 1; i >= 0; i--) {
      const p = places[i] ?? 0;
      const sum = (da[p] ?? 0) + (db[p] ?? 0) + carry;
      carry = sum >= 10 ? 1 : 0;
      if (carry === 1 && i > 0) marks[i - 1] = "1";
    }
  } else {
    const work = places.map((p) => da[p] ?? 0);
    const changed = places.map(() => false);
    for (let i = places.length - 1; i >= 0; i--) {
      const p = places[i] ?? 0;
      if ((work[i] ?? 0) < (db[p] ?? 0)) {
        // Emprunt : on prend une unité à la première colonne de gauche qui en a.
        let j = i - 1;
        while (j >= 0 && (work[j] ?? 0) === 0) {
          work[j] = 9;
          changed[j] = true;
          j--;
        }
        if (j >= 0) {
          work[j] = (work[j] ?? 0) - 1;
          changed[j] = true;
        }
        work[i] = (work[i] ?? 0) + 10;
        changed[i] = true;
      }
    }
    for (let i = 0; i < places.length; i++) if (changed[i]) marks[i] = String(work[i]);
  }

  const unitsIndex = places.indexOf(4);
  return {
    places,
    top: lead(da, a),
    bottom: lead(db, b),
    result: lead(dr, result),
    marks,
    commaAfter: places.length - 1 > unitsIndex ? unitsIndex : null,
  };
}
