/**
 * Géométrie des quadrilatères, calculée par le code (règle 4 : le modèle choisit la figure, le
 * code sait quels côtés sont parallèles, quels angles sont droits et quels noms lui vont).
 * Coordonnées entières dans un cadre de 360 × 260 (y vers le bas, comme en SVG) : les produits
 * scalaires et vectoriels sont exacts, sans erreur d'arrondi.
 *
 * Vocabulaire du programme (PDA, géométrie, C, p. 15) : quadrilatère, parallélogramme, trapèze,
 * carré, rectangle, losange, côté, angle droit, aigu, obtus, parallèle, perpendiculaire.
 */

export const QUAD_FIGURES = ["carre", "rectangle", "losange", "parallelogramme", "trapeze", "quelconque"] as const;
export type QuadFigure = (typeof QUAD_FIGURES)[number];

/** Nombre de formes dessinées pour chaque figure (`variante` 0 à 2). */
export const QUAD_VARIANTS = 3;

/** Nom le plus précis de chaque figure, tel qu'on le dit à l'enfant. */
export const QUAD_NAMES: Record<QuadFigure, string> = {
  carre: "carré",
  rectangle: "rectangle",
  losange: "losange",
  parallelogramme: "parallélogramme",
  trapeze: "trapèze",
  quelconque: "quadrilatère",
};

export const QUAD_FRAME = { width: 360, height: 260 } as const;

export type Point = readonly [number, number];

/**
 * Sommets de chaque figure, dans l'ordre des aiguilles d'une montre. Variante 0 : la forme
 * classique, bien droite ; 1 : une autre forme ; 2 : une forme penchée ou tournée (un carré sur
 * la pointe reste un carré).
 */
const SHAPES: Record<QuadFigure, readonly (readonly Point[])[]> = {
  carre: [
    [[110, 60], [250, 60], [250, 200], [110, 200]],
    [[100, 40], [260, 40], [260, 200], [100, 200]],
    [[180, 30], [280, 130], [180, 230], [80, 130]],
  ],
  rectangle: [
    [[70, 70], [290, 70], [290, 190], [70, 190]],
    [[120, 30], [240, 30], [240, 230], [120, 230]],
    [[120, 60], [270, 110], [240, 200], [90, 150]],
  ],
  losange: [
    [[180, 30], [270, 130], [180, 230], [90, 130]],
    [[180, 50], [300, 130], [180, 210], [60, 130]],
    [[84, 82], [204, 82], [276, 178], [156, 178]],
  ],
  parallelogramme: [
    [[110, 70], [300, 70], [250, 190], [60, 190]],
    [[60, 70], [250, 70], [300, 190], [110, 190]],
    [[130, 40], [250, 40], [230, 220], [110, 220]],
  ],
  trapeze: [
    [[130, 60], [230, 60], [290, 190], [70, 190]],
    [[90, 60], [220, 60], [290, 190], [90, 190]],
    [[120, 60], [250, 60], [300, 190], [50, 190]],
  ],
  quelconque: [
    [[100, 70], [260, 40], [300, 200], [70, 180]],
    [[120, 50], [250, 80], [280, 210], [60, 170]],
    [[180, 30], [250, 120], [180, 230], [110, 120]],
  ],
};

export function quadPoints(figure: QuadFigure, variante = 0): readonly Point[] {
  const shapes = SHAPES[figure];
  return shapes[Math.max(0, Math.min(shapes.length - 1, variante))] ?? shapes[0] ?? [];
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];

/** Côté i : du sommet i au sommet i + 1. */
export function sideVector(points: readonly Point[], i: number): Point {
  const a = points[i % 4] ?? [0, 0];
  const b = points[(i + 1) % 4] ?? [0, 0];
  return sub(b, a);
}

function centroid(points: readonly Point[]): Point {
  return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
}

/** Direction d'un point vu du centre de la figure, en huit secteurs (y vers le bas). */
type Direction = "haut" | "haut_droite" | "droite" | "bas_droite" | "bas" | "bas_gauche" | "gauche" | "haut_gauche";
const DIRECTIONS: readonly Direction[] = ["droite", "bas_droite", "bas", "bas_gauche", "gauche", "haut_gauche", "haut", "haut_droite"];

const AXES: readonly Direction[] = ["droite", "bas", "gauche", "haut"];
const DIAGONALS: readonly Direction[] = ["bas_droite", "bas_gauche", "haut_gauche", "haut_droite"];

const angleOf = (v: Point) => (((Math.atan2(v[1], v[0]) * 180) / Math.PI) % 360 + 360) % 360;

/**
 * Nomme quatre directions (en degrés, y vers le bas) avec des mots distincts : d'abord par les
 * quatre directions données (`first`, centres à `offset` + 90° × k), sinon par les quatre autres,
 * sinon par huit secteurs. Une direction trop loin du centre de son secteur (plus de 40°) est
 * ambiguë : on essaie l'autre jeu de mots.
 */
function nameDirections(angles: readonly number[], first: "axes" | "diagonales"): Direction[] {
  const attempt = (words: readonly Direction[], offset: number): Direction[] | null => {
    const picked = angles.map((a) => {
      const k = Math.round((((a - offset) % 360) + 360) % 360 / 90) % 4;
      const center = offset + k * 90;
      const distance = Math.abs(((a - center + 540) % 360) - 180);
      return distance <= 40 ? (words[k] ?? null) : null;
    });
    return picked.every((p) => p !== null) && new Set(picked).size === angles.length ? (picked as Direction[]) : null;
  };
  const axes = () => attempt(AXES, 0);
  const diagonals = () => attempt(DIAGONALS, 45);
  return (
    (first === "axes" ? (axes() ?? diagonals()) : (diagonals() ?? axes())) ??
    angles.map((a) => DIRECTIONS[Math.round(a / 45) % 8] ?? "droite")
  );
}

const SIDE_LABELS: Record<Direction, string> = {
  haut: "côté du haut",
  haut_droite: "côté en haut à droite",
  droite: "côté de droite",
  bas_droite: "côté en bas à droite",
  bas: "côté du bas",
  bas_gauche: "côté en bas à gauche",
  gauche: "côté de gauche",
  haut_gauche: "côté en haut à gauche",
};

const ANGLE_LABELS: Record<Direction, string> = {
  haut: "angle du haut",
  haut_droite: "angle en haut à droite",
  droite: "angle de droite",
  bas_droite: "angle en bas à droite",
  bas: "angle du bas",
  bas_gauche: "angle en bas à gauche",
  gauche: "angle de gauche",
  haut_gauche: "angle en haut à gauche",
};

export type AngleKind = "droit" | "aigu" | "obtus";

export interface QuadFacts {
  points: readonly Point[];
  /** Nom de chaque côté selon sa place (« côté du haut »), dans l'ordre des côtés. */
  sides: string[];
  /** Nom de chaque angle selon sa place (« angle en haut à gauche »), dans l'ordre des sommets. */
  angles: string[];
  /** Paires de côtés parallèles (indices de côtés opposés). */
  parallelPairs: [number, number][];
  /** Paires de côtés perpendiculaires (côtés qui se touchent à angle droit). */
  perpendicularPairs: [number, number][];
  /** Sorte de chaque angle, au sommet i. */
  angleKinds: AngleKind[];
  /** Groupes de côtés de même longueur (deux côtés ou plus). */
  equalSides: number[][];
  /** Tous les noms qui conviennent (un carré est aussi un rectangle, un losange…). */
  names: QuadFigure[];
  /** Le nom le plus précis. */
  mostPrecise: QuadFigure;
}

/** Ce que le code sait d'un quadrilatère convexe donné par ses quatre sommets. */
export function quadFacts(points: readonly Point[]): QuadFacts {
  const center = centroid(points);
  const v = [0, 1, 2, 3].map((i) => sideVector(points, i));
  // Un côté est nommé par la direction vers laquelle il regarde (sa normale vers l'extérieur) :
  // le côté du haut d'un parallélogramme reste « du haut », même si la figure penche.
  const normals = [0, 1, 2, 3].map((i) => {
    const a = points[i] ?? [0, 0];
    const s = v[i] ?? [0, 0];
    const n: Point = [s[1], -s[0]];
    const mid: Point = [a[0] + s[0] / 2 - center[0], a[1] + s[1] / 2 - center[1]];
    return angleOf(dot(n, mid) >= 0 ? n : [-n[0], -n[1]]);
  });
  const sides = nameDirections(normals, "axes").map((d) => SIDE_LABELS[d]);
  const angles = nameDirections(
    points.map((p) => angleOf([p[0] - center[0], p[1] - center[1]])),
    "diagonales",
  ).map((d) => ANGLE_LABELS[d]);
  const parallelPairs: [number, number][] = ([[0, 2], [1, 3]] as [number, number][]).filter(([i, j]) => cross(v[i] ?? [0, 0], v[j] ?? [0, 0]) === 0);
  const angleKinds = [0, 1, 2, 3].map((i): AngleKind => {
    const p = points[i] ?? [0, 0];
    const before = points[(i + 3) % 4] ?? [0, 0];
    const after = points[(i + 1) % 4] ?? [0, 0];
    const d = dot(sub(before, p), sub(after, p));
    return d === 0 ? "droit" : d > 0 ? "aigu" : "obtus";
  });
  // Au sommet i se touchent le côté i − 1 et le côté i.
  const perpendicularPairs = [0, 1, 2, 3]
    .filter((i) => angleKinds[i] === "droit")
    .map((i): [number, number] => [Math.min((i + 3) % 4, i), Math.max((i + 3) % 4, i)]);
  const lengths = v.map((s) => dot(s, s));
  const groups = new Map<number, number[]>();
  lengths.forEach((l, i) => groups.set(l, [...(groups.get(l) ?? []), i]));
  const equalSides = [...groups.values()].filter((g) => g.length >= 2);
  const rightAngles = angleKinds.filter((k) => k === "droit").length;
  const allEqual = equalSides.some((g) => g.length === 4);
  const names: QuadFigure[] = ["quelconque"];
  if (parallelPairs.length >= 1) names.push("trapeze");
  if (parallelPairs.length === 2) names.push("parallelogramme");
  if (parallelPairs.length === 2 && allEqual) names.push("losange");
  if (parallelPairs.length === 2 && rightAngles === 4) names.push("rectangle");
  if (names.includes("losange") && names.includes("rectangle")) names.push("carre");
  const order: QuadFigure[] = ["carre", "rectangle", "losange", "parallelogramme", "trapeze", "quelconque"];
  const mostPrecise = order.find((n) => names.includes(n)) ?? "quelconque";
  return { points, sides, angles, parallelPairs, perpendicularPairs, angleKinds, equalSides, names, mostPrecise };
}

export function figureFacts(figure: QuadFigure, variante = 0): QuadFacts {
  return quadFacts(quadPoints(figure, variante));
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

// ------------------------------------------------------------------ polygones du dessin libre

/** Les segments [a, b] et [c, d] se croisent-ils (en dehors de leurs bouts communs) ? */
function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(sub(b, a), sub(c, a));
  const d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c));
  const d4 = cross(sub(d, c), sub(b, c));
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (p: Point, q: Point, r: Point) =>
    cross(sub(q, p), sub(r, p)) === 0 && Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return (d1 === 0 && on(a, b, c)) || (d2 === 0 && on(a, b, d)) || (d3 === 0 && on(c, d, a)) || (d4 === 0 && on(c, d, b));
}

/**
 * Un polygone dessinable : des sommets distincts, pas trois sommets de suite alignés, aucun
 * côté qui en croise un autre. Rend le problème, ou null.
 */
export function polygonProblem(points: readonly Point[]): string | null {
  const n = points.length;
  const at = (i: number) => points[((i % n) + n) % n] ?? [0, 0];
  for (let i = 0; i < n; i += 1) {
    if (at(i)[0] === at(i + 1)[0] && at(i)[1] === at(i + 1)[1]) return "deux sommets de suite au même endroit";
    if (cross(sub(at(i), at(i - 1)), sub(at(i + 1), at(i))) === 0) return "trois sommets de suite sont alignés";
  }
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(at(i), at(i + 1), at(j), at(j + 1))) return "des côtés du polygone se croisent";
    }
  }
  return null;
}

/** Ce que le code voit d'un polygone du dessin libre (3 à 8 côtés), dit simplement pour le prof. */
export function describePolygon(points: readonly Point[]): string {
  const n = points.length;
  const at = (i: number) => points[((i % n) + n) % n] ?? [0, 0];
  const turns = points.map((_, i) => cross(sub(at(i), at(i - 1)), sub(at(i + 1), at(i))));
  const convex = turns.every((t) => t > 0) || turns.every((t) => t < 0);
  if (n === 4 && convex) {
    const facts = quadFacts(points);
    return describeQuadFacts(facts);
  }
  const sides = points.map((_, i) => sub(at(i + 1), at(i)));
  let parallel = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (cross(sides[i] ?? [0, 0], sides[j] ?? [0, 0]) === 0) parallel += 1;
    }
  }
  const lengths = sides.map((s) => dot(s, s));
  const allEqual = lengths.every((l) => l === lengths[0]);
  const parts = [n === 3 ? "Triangle" : n === 4 ? "Quadrilatère" : `Polygone à ${n} côtés`, convex ? "convexe" : "non convexe"];
  parts.push(parallel === 0 ? "aucune paire de côtés parallèles" : `${plural(parallel, "paire", "paires")} de côtés parallèles`);
  if (convex) {
    const kinds = points.map((p, i) => dot(sub(at(i - 1), p), sub(at(i + 1), p)));
    const right = kinds.filter((d) => d === 0).length;
    parts.push(right === 0 ? "aucun angle droit" : plural(right, "angle droit", "angles droits"));
  }
  parts.push(allEqual ? "tous ses côtés ont la même longueur" : "ses côtés n'ont pas tous la même longueur");
  return `${parts.join(" ; ")}.`;
}

/**
 * Ce que le code sait de la figure, dit simplement (résultat d'`afficher_visuel` pour le prof) :
 * le prof s'appuie dessus au lieu de deviner.
 */
export function describeQuadFacts(facts: QuadFacts): string {
  const parts = [`Nom le plus précis : ${QUAD_NAMES[facts.mostPrecise]}`];
  const others = facts.names.filter((n) => n !== facts.mostPrecise).map((n) => QUAD_NAMES[n]);
  if (others.length > 0) parts.push(`c'est aussi un ${others.join(", un ")}`);
  parts.push(
    facts.parallelPairs.length === 0
      ? "aucune paire de côtés parallèles"
      : `${plural(facts.parallelPairs.length, "paire", "paires")} de côtés parallèles (${facts.parallelPairs
          .map(([i, j]) => `${facts.sides[i]} et ${facts.sides[j]}`)
          .join(" ; ")})`,
  );
  const right = facts.angleKinds.filter((k) => k === "droit").length;
  const acute = facts.angleKinds.filter((k) => k === "aigu").length;
  const obtuse = facts.angleKinds.filter((k) => k === "obtus").length;
  parts.push(
    [right > 0 ? plural(right, "angle droit", "angles droits") : "aucun angle droit", acute > 0 ? plural(acute, "angle aigu", "angles aigus") : null, obtuse > 0 ? plural(obtuse, "angle obtus", "angles obtus") : null]
      .filter((x) => x !== null)
      .join(", "),
  );
  const fours = facts.equalSides.find((g) => g.length === 4);
  parts.push(
    fours !== undefined
      ? "4 côtés de même longueur"
      : facts.equalSides.length > 0
        ? `côtés de même longueur : ${facts.equalSides.map((g) => g.map((i) => facts.sides[i]).join(" et ")).join(" ; ")}`
        : "4 côtés de longueurs différentes",
  );
  return `${parts.join(" ; ")}.`;
}
