/**
 * Notation québécoise des nombres (CLAUDE.md, règle 3) : espace pour les milliers,
 * virgule décimale. Les nombres sont manipulés en centièmes entiers pour éviter les
 * erreurs d'arrondi (0,1 + 0,2).
 */

/** Espace insécable fine : les milliers ne se séparent jamais en fin de ligne. */
export const THOUSANDS_SEPARATOR = " ";

/** Nombre → centièmes entiers (ex. 3,5 → 350). */
export function toHundredths(x: number): number {
  return Math.round(x * 100);
}

/** Centièmes entiers → nombre. */
export function fromHundredths(h: number): number {
  return h / 100;
}

/** Nombre de décimales utiles (0, 1 ou 2). */
export function decimalsOf(x: number): 0 | 1 | 2 {
  const h = Math.abs(toHundredths(x));
  if (h % 100 === 0) return 0;
  if (h % 10 === 0) return 1;
  return 2;
}

function groupThousands(digits: string, separator: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/**
 * « 12 450 », « 3,5 », « 0,07 ». `decimals` force le nombre de décimales (ex. 2,50 pour l'argent).
 * @param separator espace des milliers (fine insécable par défaut ; espace ordinaire pour le texte parlé)
 */
export function formatNumber(x: number, options: { decimals?: 0 | 1 | 2; separator?: string } = {}): string {
  const decimals = options.decimals ?? decimalsOf(x);
  const negative = x < 0;
  const h = Math.abs(toHundredths(x));
  const whole = Math.floor(h / 100).toString();
  const frac = (h % 100).toString().padStart(2, "0").slice(0, decimals);
  const text = groupThousands(whole, options.separator ?? THOUSANDS_SEPARATOR) + (decimals > 0 ? `,${frac}` : "");
  return negative ? `−${text}` : text;
}
