import type { CSSProperties, ReactElement, ReactNode, SVGAttributes } from "react";
import { describeVisual } from "./describe";
import { formatNumber } from "./format";
import { columnLayout, digitsByPlace, PLACE_NAMES, PLACE_SHORT, placesFor } from "./layout";
import { figureFacts, QUAD_FRAME, QUAD_NAMES, quadPoints } from "./geometry";
import type { VisualSpec } from "./schema";
import { blockPlaces, conjugationStem, type QuadStepPart, quadStepParts } from "./steps";

/**
 * Dessins SVG des visuels du tableau. Couleurs tirées des jetons de l'app (variables CSS),
 * gros éléments, aucune animation continue.
 *
 * Étapes (phase 4, étape 4) : avec `step`, seules les parties des étapes atteintes sont montrées,
 * et la nouvelle apparaît en fondu (durée `--visual-anim`, 0 en mode calme ; `prefers-reduced-motion`
 * coupe aussi les transitions). Sans `step`, tout est montré d'un coup.
 */

export const C = {
  ink: "var(--ink, #1f2933)",
  soft: "var(--ink-soft, #52606d)",
  line: "var(--ink-soft, #52606d)",
  a: "var(--primary, #3b7dd8)",
  b: "var(--almost, #e8833a)",
  /** Texte orange lisible sur blanc (contraste 4,5:1, direction « Lumière douce »). */
  bInk: "var(--almost-ink, #9a4708)",
  fill: "var(--reward, #f5b83d)",
  paper: "var(--surface, #ffffff)",
};

const FONT = "inherit";

/** Étape d'un visuel : un nombre (0 = rien des étapes encore), ou null / absent = tout montrer. */
export type VisualStep = number | null | undefined;

/** L'étape k est-elle atteinte ? */
const reached = (step: VisualStep, k: number) => step === null || step === undefined || step >= k;
/** L'étape k est-elle celle qui vient d'apparaître ? */
const isCurrent = (step: VisualStep, k: number) => typeof step === "number" && step === k;
const ANIM = "var(--visual-anim, 450ms)";
const fade = (shown: boolean, visible = 1): CSSProperties => ({ opacity: shown ? visible : 0, transition: `opacity ${ANIM} ease` });
/** Trait qui se dessine (chemin avec `pathLength={1}`). */
const drawn = (shown: boolean): CSSProperties => ({
  strokeDasharray: 1,
  strokeDashoffset: shown ? 0 : 1,
  transition: `stroke-dashoffset ${ANIM} ease`,
});
const fillTo = (color: string): CSSProperties => ({ fill: color, transition: `fill ${ANIM} ease` });

export function Frame({ width, height, label, children }: { width: number; height: number; label: string; children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      // Hauteur maximale réglable par la page (variable CSS `--visual-max-h`), 320 px par défaut.
      style={{ width: "100%", height: "auto", maxHeight: "var(--visual-max-h, 320px)", fontFamily: FONT }}
    >
      <title>{label}</title>
      {children}
    </svg>
  );
}

const fmt = (x: number) => formatNumber(x);

type Props<T extends VisualSpec["type"]> = { v: Extract<VisualSpec, { type: T }>; step?: VisualStep };

function CadresDix({ v, step }: Props<"cadres_dix">) {
  const cell = 40;
  const frameW = cell * 5;
  const gap = 36;
  const frames = v.groupes.map((g) => Math.max(1, Math.ceil(g.nombre / 10)));
  const width = v.groupes.length * frameW + (v.groupes.length - 1) * gap + 8;
  const height = Math.max(...frames) * (cell * 2 + 16) + 8;
  const crossing = reached(step, v.groupes.length + 1);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {v.groupes.map((g, gi) => {
        const x0 = 4 + gi * (frameW + gap);
        const color = g.couleur === "a" ? C.a : C.b;
        const shown = reached(step, gi + 1);
        return (
          <g key={gi}>
            {Array.from({ length: frames[gi] ?? 1 }, (_, f) =>
              Array.from({ length: 10 }, (_, k) => {
                const idx = f * 10 + k;
                const x = x0 + (k % 5) * cell;
                const y = 4 + f * (cell * 2 + 16) + Math.floor(k / 5) * cell;
                const filled = idx < g.nombre;
                const crossed = filled && idx >= g.nombre - g.barres;
                return (
                  <g key={`${f}-${k}`}>
                    <rect x={x} y={y} width={cell} height={cell} fill={C.paper} stroke={C.line} strokeWidth={2} />
                    {filled && (
                      <circle
                        cx={x + cell / 2}
                        cy={y + cell / 2}
                        r={cell * 0.34}
                        fill={color}
                        style={fade(shown, crossed && crossing ? 0.35 : 1)}
                      />
                    )}
                    {crossed && (
                      <path
                        d={`M${x + 8} ${y + 8} L${x + cell - 8} ${y + cell - 8} M${x + cell - 8} ${y + 8} L${x + 8} ${y + cell - 8}`}
                        stroke={C.ink}
                        strokeWidth={3}
                        strokeLinecap="round"
                        style={fade(crossing)}
                      />
                    )}
                  </g>
                );
              }),
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function DroiteNumerique({ v, step }: Props<"droite_numerique">) {
  const width = 680;
  const height = 170;
  const x0 = 30;
  const x1 = width - 30;
  const y = 115;
  const xOf = (value: number) => x0 + ((value - v.min) / (v.max - v.min)) * (x1 - x0);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      <NumberLineAxis v={v} />
      {v.bonds.map((b, i) => {
        const xa = xOf(b.de);
        const xb = xOf(b.a);
        const top = y - 18 - Math.min(70, Math.abs(xb - xa) / 2);
        const shown = reached(step, i + 1);
        return (
          <g key={i}>
            <path d={`M${xa} ${y - 8} Q${(xa + xb) / 2} ${top} ${xb} ${y - 8}`} fill="none" stroke={C.b} strokeWidth={3} pathLength={1} style={drawn(shown)} />
            <path
              d={`M${xb} ${y - 8} l${xb > xa ? -9 : 9} -6 M${xb} ${y - 8} l${xb > xa ? -3 : 3} -11`}
              stroke={C.b}
              strokeWidth={3}
              style={fade(shown)}
            />
            {b.etiquette && (
              <text x={(xa + xb) / 2} y={top + 6} textAnchor="middle" fontSize={18} fontWeight={700} fill={C.bInk} style={fade(shown)}>
                {b.etiquette}
              </text>
            )}
          </g>
        );
      })}
      {v.points.map((p, i) => (
        <g key={i}>
          <circle cx={xOf(p.valeur)} cy={y} r={9} fill={C.a} />
          {p.etiquette && (
            <text x={xOf(p.valeur)} y={y + 58} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.a}>
              {p.etiquette}
            </text>
          )}
        </g>
      ))}
    </Frame>
  );
}

/** Axe gradué d'une droite numérique (sans points ni bonds), aussi utilisé pour placer un nombre. */
export function NumberLineAxis({ v }: { v: { min: number; max: number; pas: number; etiquetteChaque: number } }) {
  const width = 680;
  const x0 = 30;
  const x1 = width - 30;
  const y = 115;
  const ticks = Math.round((v.max - v.min) / v.pas);
  const xOf = (value: number) => x0 + ((value - v.min) / (v.max - v.min)) * (x1 - x0);
  return (
    <g>
      <line x1={x0 - 12} y1={y} x2={x1 + 12} y2={y} stroke={C.ink} strokeWidth={3} />
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const value = v.min + i * v.pas;
        const labeled = i % v.etiquetteChaque === 0 || i === ticks;
        return (
          <g key={i}>
            <line x1={xOf(value)} y1={y - (labeled ? 12 : 7)} x2={xOf(value)} y2={y + (labeled ? 12 : 7)} stroke={C.ink} strokeWidth={2} />
            {labeled && (
              <text x={xOf(value)} y={y + 34} textAnchor="middle" fontSize={18} fill={C.soft}>
                {fmt(Math.round(value * 100) / 100)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** Blocs base 10 à partir du nombre de blocs de chaque sorte (milliers, centaines, dizaines, unités). */
export function blockItems(counts: readonly number[], shownPlace: (place: number) => boolean = () => true): { items: ReactElement[]; width: number; height: number } {
  const u = 7;
  const items: ReactElement[] = [];
  let x = 6;
  const baseY = 8;
  const group = (place: number, key: string, children: ReactNode) => (
    <g key={key} style={fade(shownPlace(place))}>
      {children}
    </g>
  );
  // Milliers : gros cubes (carré avec un dessus et un côté).
  for (let i = 0; i < (counts[0] ?? 0); i++) {
    const s = 10 * u;
    items.push(
      group(
        0,
        `m${i}`,
        <>
          <path d={`M${x} ${baseY + 14} h${s} v${s} h-${s} Z`} fill={C.a} stroke={C.ink} strokeWidth={1.5} />
          <path d={`M${x} ${baseY + 14} l14 -14 h${s} l-14 14 Z`} fill={C.a} opacity={0.7} stroke={C.ink} strokeWidth={1.5} />
          <path d={`M${x + s} ${baseY + 14} l14 -14 v${s} l-14 14 Z`} fill={C.a} opacity={0.5} stroke={C.ink} strokeWidth={1.5} />
        </>,
      ),
    );
    x += s + 22;
  }
  if ((counts[0] ?? 0) > 0) x += 8;
  // Centaines : plaques de 10 × 10.
  for (let i = 0; i < (counts[1] ?? 0); i++) {
    items.push(
      group(
        1,
        `c${i}`,
        <>
          <rect x={x} y={baseY + 14} width={10 * u} height={10 * u} fill={C.fill} stroke={C.ink} strokeWidth={1.5} />
          {Array.from({ length: 9 }, (_, k) => (
            <g key={k}>
              <line x1={x + (k + 1) * u} y1={baseY + 14} x2={x + (k + 1) * u} y2={baseY + 14 + 10 * u} stroke={C.ink} strokeWidth={0.5} />
              <line x1={x} y1={baseY + 14 + (k + 1) * u} x2={x + 10 * u} y2={baseY + 14 + (k + 1) * u} stroke={C.ink} strokeWidth={0.5} />
            </g>
          ))}
        </>,
      ),
    );
    x += 10 * u + 8;
  }
  if ((counts[1] ?? 0) > 0) x += 8;
  // Dizaines : bâtonnets de 10.
  for (let i = 0; i < (counts[2] ?? 0); i++) {
    items.push(
      group(
        2,
        `d${i}`,
        <>
          <rect x={x} y={baseY + 14} width={u} height={10 * u} fill={C.b} stroke={C.ink} strokeWidth={1.5} />
          {Array.from({ length: 9 }, (_, k) => (
            <line key={k} x1={x} y1={baseY + 14 + (k + 1) * u} x2={x + u} y2={baseY + 14 + (k + 1) * u} stroke={C.ink} strokeWidth={0.5} />
          ))}
        </>,
      ),
    );
    x += u + 6;
  }
  if ((counts[2] ?? 0) > 0) x += 10;
  // Unités : petits cubes, en colonnes de 5.
  const units = counts[3] ?? 0;
  for (let i = 0; i < units; i++) {
    items.push(
      group(
        3,
        `u${i}`,
        <rect x={x + Math.floor(i / 5) * (u + 5)} y={baseY + 14 + (i % 5) * (u + 5)} width={u} height={u} fill={C.paper} stroke={C.ink} strokeWidth={1.5} />,
      ),
    );
  }
  x += Math.ceil(units / 5) * (u + 5);
  return { items, width: Math.max(120, x + 8), height: 10 * u + 30 };
}

function BlocsBase10({ v, step }: Props<"blocs_base10">) {
  const counts = [Math.floor(v.nombre / 1000), Math.floor(v.nombre / 100) % 10, Math.floor(v.nombre / 10) % 10, v.nombre % 10];
  const order = blockPlaces(v.nombre);
  const { items, width, height } = blockItems(counts, (place) => reached(step, order.indexOf(place) + 1));
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {items}
    </Frame>
  );
}

function TableauNumeration({ v, step }: Props<"tableau_numeration">) {
  const { first, last } = placesFor(v.nombres);
  const places = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const col = 64;
  const row = 56;
  const comma = places.includes(5) ? 16 : 0;
  const width = places.length * col + comma + 8;
  const height = row * (v.nombres.length + 1) + 8;
  const xOf = (i: number) => 4 + i * col + ((places[i] ?? 0) >= 5 ? comma : 0);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {places.map((p, i) => {
        const name = PLACE_NAMES[p] ?? "unités";
        const shown = reached(step, i + 1);
        return (
          <g key={p}>
            <rect
              x={xOf(i)}
              y={4}
              width={col}
              height={row}
              fill={p >= 5 ? C.fill : C.a}
              stroke={C.line}
              strokeWidth={1.5}
              style={{ fillOpacity: isCurrent(step, i + 1) ? 0.5 : 0.18, transition: `fill-opacity ${ANIM} ease` }}
            />
            <text x={xOf(i) + col / 2} y={4 + row / 2 + 8} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.ink}>
              {PLACE_SHORT[name]}
            </text>
            {v.nombres.map((x, r) => {
              const digits = digitsByPlace(x);
              const own = placesFor([x]).first;
              return (
                <g key={r}>
                  <rect x={xOf(i)} y={4 + row * (r + 1)} width={col} height={row} fill={C.paper} stroke={C.line} strokeWidth={1.5} />
                  {p >= own && (
                    <text x={xOf(i) + col / 2} y={4 + row * (r + 1) + row / 2 + 11} textAnchor="middle" fontSize={32} fill={C.ink} style={fade(shown)}>
                      {digits[p]}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
      {comma > 0 &&
        v.nombres.map((_, r) => (
          <text key={r} x={xOf(places.indexOf(4)) + col + comma / 2} y={4 + row * (r + 1) + row / 2 + 14} textAnchor="middle" fontSize={32} fill={C.ink}>
            ,
          </text>
        ))}
    </Frame>
  );
}

function OperationPosee({ v, step }: Props<"operation_posee">) {
  const [a, b] = v.termes;
  const layout = columnLayout(v.operation, a, b);
  const col = 46;
  const comma = layout.commaAfter !== null ? 14 : 0;
  const x0 = 50;
  const width = x0 + layout.places.length * col + comma + 16;
  const xOf = (i: number) => x0 + i * col + (layout.commaAfter !== null && i > layout.commaAfter ? comma : 0) + col / 2;
  const rows = { marks: 30, top: 80, bottom: 136, result: 206 };
  /** Étape de la colonne i : les unités d'abord (colonne de droite). */
  const stepOf = (i: number) => layout.places.length - i;
  const digitRow = (digits: (number | null)[], y: number, color: string, animated: boolean) =>
    digits.map((d, i) => (
      <text key={i} x={xOf(i)} y={y} textAnchor="middle" fontSize={40} fill={color} style={animated ? fade(reached(step, stepOf(i))) : undefined}>
        {d === null ? "" : d}
      </text>
    ));
  const commaMark = (y: number, style?: CSSProperties) =>
    layout.commaAfter !== null ? (
      <text x={x0 + (layout.commaAfter + 1) * col + comma / 2} y={y} textAnchor="middle" fontSize={40} fill={C.ink} style={style}>
        ,
      </text>
    ) : null;
  return (
    <Frame width={width} height={230} label={describeVisual(v)}>
      {layout.places.map((_, i) => (
        <rect
          key={`col${i}`}
          x={xOf(i) - col / 2 + 2}
          y={6}
          width={col - 4}
          height={218}
          rx={8}
          fill={C.fill}
          style={{ opacity: isCurrent(step, stepOf(i)) ? 0.25 : 0, transition: `opacity ${ANIM} ease` }}
        />
      ))}
      {v.montrerRetenues &&
        layout.marks.map((m, i) =>
          m === null ? null : (
            // La retenue s'écrit en finissant la colonne de droite.
            <text key={i} x={xOf(i)} y={rows.marks} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.bInk} style={fade(reached(step, stepOf(i) - 1))}>
              {m}
            </text>
          ),
        )}
      {digitRow(layout.top, rows.top, C.ink, false)}
      {commaMark(rows.top)}
      <text x={18} y={rows.bottom} fontSize={40} fill={C.ink}>
        {v.operation === "+" ? "+" : "−"}
      </text>
      {digitRow(layout.bottom, rows.bottom, C.ink, false)}
      {commaMark(rows.bottom)}
      <line x1={10} y1={rows.bottom + 18} x2={width - 8} y2={rows.bottom + 18} stroke={C.ink} strokeWidth={3} />
      {v.montrerResultat
        ? digitRow(layout.result, rows.result, C.a, true)
        : layout.places.map((_, i) => (
            <rect key={i} x={xOf(i) - 17} y={rows.result - 38} width={34} height={46} rx={6} fill={C.paper} stroke={C.soft} strokeDasharray="5 4" strokeWidth={2} />
          ))}
      {v.montrerResultat && layout.commaAfter !== null && commaMark(rows.result, fade(reached(step, stepOf(layout.commaAfter + 1))))}
    </Frame>
  );
}

function DispositionRectangulaire({ v, step }: Props<"disposition_rectangulaire">) {
  const s = 40;
  return (
    <Frame width={v.colonnes * s + 8} height={v.rangees * s + 8} label={describeVisual(v)}>
      {Array.from({ length: v.rangees }, (_, r) => (
        <g key={r} style={fade(reached(step, r + 1))}>
          {Array.from({ length: v.colonnes }, (_, c) => (
            <circle key={c} cx={4 + c * s + s / 2} cy={4 + r * s + s / 2} r={s * 0.32} fill={r % 2 === 0 ? C.a : C.b} />
          ))}
        </g>
      ))}
    </Frame>
  );
}

/** Formes des parts d'un rectangle ou d'un cercle partagé (aussi pour colorier au tableau). */
export function fractionParts(forme: "rectangle" | "cercle", parts: number): { width: number; height: number; shapes: ({ kind: "rect"; x: number; y: number; w: number; h: number } | { kind: "path"; d: string } | { kind: "circle"; cx: number; cy: number; r: number })[] } {
  if (forme === "rectangle") {
    const w = 480;
    const h = 110;
    const part = w / parts;
    return { width: w + 8, height: h + 8, shapes: Array.from({ length: parts }, (_, i) => ({ kind: "rect" as const, x: 4 + i * part, y: 4, w: part, h })) };
  }
  const r = 100;
  const cx = r + 6;
  const cy = r + 6;
  if (parts === 1) return { width: 2 * r + 12, height: 2 * r + 12, shapes: [{ kind: "circle", cx, cy, r }] };
  return {
    width: 2 * r + 12,
    height: 2 * r + 12,
    shapes: Array.from({ length: parts }, (_, i) => {
      const a0 = (i / parts) * 2 * Math.PI - Math.PI / 2;
      const a1 = ((i + 1) / parts) * 2 * Math.PI - Math.PI / 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      return {
        kind: "path" as const,
        d: `M${cx} ${cy} L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} Z`,
      };
    }),
  };
}

export function PartShape({ shape, fill, extra }: { shape: ReturnType<typeof fractionParts>["shapes"][number]; fill: string; extra?: SVGAttributes<SVGElement> }) {
  const common = { stroke: C.ink, strokeWidth: 2.5, ...extra, style: { ...fillTo(fill), ...extra?.style } };
  if (shape.kind === "rect") return <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} {...common} />;
  if (shape.kind === "circle") return <circle cx={shape.cx} cy={shape.cy} r={shape.r} {...common} />;
  return <path d={shape.d} {...common} />;
}

function FractionForme({ v, step }: Props<"fraction_forme">) {
  const label = describeVisual(v);
  const textH = v.montrerFraction ? 70 : 0;
  const { width, height, shapes } = fractionParts(v.forme, v.parts);
  const textY = height + 18;
  return (
    <Frame width={width} height={height + textH} label={label}>
      {shapes.map((shape, i) => (
        <PartShape key={i} shape={shape} fill={i < v.colorees && reached(step, i + 1) ? C.fill : C.paper} />
      ))}
      {v.montrerFraction && <FractionText x={width / 2} y={textY} num={v.colorees} den={v.parts} />}
    </Frame>
  );
}

function FractionText({ x, y, num, den }: { x: number; y: number; num: number; den: number }) {
  return (
    <g>
      <text x={x} y={y} textAnchor="middle" fontSize={26} fill={C.ink}>
        {num}
      </text>
      <line x1={x - 18} y1={y + 8} x2={x + 18} y2={y + 8} stroke={C.ink} strokeWidth={2.5} />
      <text x={x} y={y + 36} textAnchor="middle" fontSize={26} fill={C.ink}>
        {den}
      </text>
    </g>
  );
}

export function Shape({ kind, x, y, s, fill }: { kind: string; x: number; y: number; s: number; fill: string }) {
  const stroke = { stroke: C.ink, strokeWidth: 2, style: fillTo(fill) };
  if (kind === "carre") return <rect x={x - s / 2} y={y - s / 2} width={s} height={s} rx={4} {...stroke} />;
  if (kind === "etoile") {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 === 0 ? s / 2 : s / 4.5;
      const a = (i / 10) * 2 * Math.PI - Math.PI / 2;
      return `${x + r * Math.cos(a)},${y + r * Math.sin(a)}`;
    }).join(" ");
    return <polygon points={pts} {...stroke} />;
  }
  if (kind === "coeur") {
    const k = s / 2;
    return (
      <path
        d={`M${x} ${y + k * 0.8} C${x - k * 1.4} ${y - k * 0.1} ${x - k * 0.6} ${y - k * 1.1} ${x} ${y - k * 0.35} C${x + k * 0.6} ${y - k * 1.1} ${x + k * 1.4} ${y - k * 0.1} ${x} ${y + k * 0.8} Z`}
        {...stroke}
      />
    );
  }
  return <circle cx={x} cy={y} r={s / 2} {...stroke} />;
}

/** Place des objets d'une collection (dix par rangée au plus). */
export function collectionLayout(total: number): { width: number; height: number; at: (i: number) => { x: number; y: number }; s: number } {
  const s = 44;
  const perRow = Math.min(10, total);
  const rows = Math.ceil(total / perRow);
  return {
    width: perRow * (s + 14) + 8,
    height: rows * (s + 14) + 8,
    s,
    at: (i) => ({ x: 4 + (i % perRow) * (s + 14) + (s + 14) / 2, y: 4 + Math.floor(i / perRow) * (s + 14) + (s + 14) / 2 }),
  };
}

function FractionCollection({ v, step }: Props<"fraction_collection">) {
  const { width, height, at, s } = collectionLayout(v.total);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {Array.from({ length: v.total }, (_, i) => {
        const { x, y } = at(i);
        return <Shape key={i} kind={v.objet} x={x} y={y} s={s} fill={i < v.colores && reached(step, i + 1) ? C.b : C.paper} />;
      })}
    </Frame>
  );
}

function GrilleCent({ v, step }: Props<"grille_cent">) {
  const s = 26;
  return (
    <Frame width={10 * s + 8} height={10 * s + 8} label={describeVisual(v)}>
      {Array.from({ length: 100 }, (_, i) => (
        <rect
          key={i}
          x={4 + (i % 10) * s}
          y={4 + Math.floor(i / 10) * s}
          width={s}
          height={s}
          stroke={C.line}
          strokeWidth={i % 10 === 0 ? 2 : 1}
          style={fillTo(i < v.colorees && reached(step, Math.floor(i / 10) + 1) ? C.a : C.paper)}
        />
      ))}
      <rect x={4} y={4} width={10 * s} height={10 * s} fill="none" stroke={C.ink} strokeWidth={3} />
    </Frame>
  );
}

function Suite({ v, step }: Props<"suite">) {
  const box = 92;
  const gap = 40;
  const width = v.termes.length * box + (v.termes.length - 1) * gap + 8;
  const y = 64;
  return (
    <Frame width={width} height={y + 70} label={describeVisual(v)}>
      {v.termes.map((t, i) => {
        const x = 4 + i * (box + gap);
        const next = v.termes[i + 1];
        const shown = reached(step, i + 1);
        return (
          <g key={i}>
            <rect
              x={x}
              y={y}
              width={box}
              height={60}
              rx={10}
              fill={t === null ? C.paper : C.a}
              fillOpacity={t === null ? 1 : 0.15}
              stroke={t === null ? C.b : C.ink}
              strokeWidth={t === null ? 3 : 2}
              strokeDasharray={t === null ? "6 4" : undefined}
            />
            <text x={x + box / 2} y={y + 42} textAnchor="middle" fontSize={30} fontWeight={600} fill={t === null ? C.bInk : C.ink}>
              {t === null ? "?" : fmt(t)}
            </text>
            {i < v.termes.length - 1 && (
              <g>
                <path
                  d={`M${x + box * 0.6} ${y - 4} Q${x + box + gap / 2} ${y - 46} ${x + box + gap + box * 0.4} ${y - 4}`}
                  fill="none"
                  stroke={C.soft}
                  strokeWidth={2.5}
                  pathLength={1}
                  style={drawn(shown)}
                />
                {v.montrerEcarts && t !== null && next !== null && next !== undefined && (
                  <text x={x + box + gap / 2} y={y - 34} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.bInk} style={fade(shown)}>
                    {next - t >= 0 ? `+${fmt(Math.round((next - t) * 100) / 100)}` : `−${fmt(Math.round((t - next) * 100) / 100)}`}
                  </text>
                )}
              </g>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

// ------------------------------------------------------------------ français

/** Largeur approximative d'un texte (le SVG est dessiné côté serveur, sans mesure). */
export const textWidth = (text: string, size: number) => [...text].length * size * 0.6;

/** Des soulignés (« ___ ») marquent un mot à trouver. */
const isBlank = (text: string | undefined) => text !== undefined && /^_+$/.test(text);

/** Noms des classes de mots, tels que le tableau et les boutons les affichent. */
export const CLASS_LABELS: Record<string, string> = {
  nom: "Nom",
  adjectif: "Adjectif",
  verbe: "Verbe",
  adverbe: "Adverbe",
  déterminant: "Déterminant",
  pronom: "Pronom",
};

export function WordTag({ x, y, text, size, color, style }: { x: number; y: number; text: string; size: number; color: string; style?: CSSProperties }) {
  const w = textWidth(text, size) + 36;
  return (
    <g style={style}>
      <rect x={x - w / 2} y={y - size - 8} width={w} height={size + 30} rx={12} fill={C.paper} stroke={color} strokeWidth={3} />
      <text x={x} y={y + 6} textAnchor="middle" fontSize={size} fontWeight={700} fill={C.ink}>
        {text}
      </text>
    </g>
  );
}

/** Géométrie des boîtes de classes (aussi pour ranger un mot au tableau). */
export function classBoxesLayout(mot: string, count: number) {
  const box = 170;
  const gap = 24;
  const width = Math.max(count * box + (count - 1) * gap, textWidth(mot, 34) + 60) + 8;
  const x0 = (width - (count * box + (count - 1) * gap)) / 2;
  const top = 110;
  return { width, height: top + 150, box, top, xOf: (i: number) => x0 + i * (box + gap) };
}

export function ClassBox({ x, top, box, label, filled }: { x: number; top: number; box: number; label: string; filled: boolean }) {
  return (
    <g>
      <path
        d={`M${x} ${top} L${x + 12} ${top + 120} H${x + box - 12} L${x + box} ${top}`}
        stroke={C.ink}
        strokeWidth={3}
        strokeLinejoin="round"
        style={{ fill: filled ? C.a : C.paper, fillOpacity: filled ? 0.15 : 1, transition: `fill ${ANIM} ease, fill-opacity ${ANIM} ease` }}
      />
      <text x={x + box / 2} y={top + 108} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.soft}>
        {label}
      </text>
    </g>
  );
}

function BoitesClasses({ v, step }: Props<"boites_classes">) {
  const { width, height, box, top, xOf } = classBoxesLayout(v.mot, v.boites.length);
  const inBox = v.rangeDans !== null && reached(step, 1);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      <WordTag x={width / 2} y={50} text={v.mot} size={34} color={C.b} style={fade(!inBox)} />
      {v.boites.map((b, i) => {
        const x = xOf(i);
        const filled = inBox && v.rangeDans === i;
        return (
          <g key={b}>
            <ClassBox x={x} top={top} box={box} label={CLASS_LABELS[b] ?? b} filled={filled} />
            {v.rangeDans === i && (
              <text
                x={x + box / 2}
                y={top + 58}
                textAnchor="middle"
                fontSize={Math.min(30, (box - 20) / ([...v.mot].length * 0.6))}
                fontWeight={700}
                fill={C.ink}
                style={fade(inBox)}
              >
                {v.mot}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function EtiquetteMot({ v, step }: Props<"etiquette_mot">) {
  const size = 40;
  const blank = "_____";
  const parts = [v.avant, v.mot, v.apres].filter((p): p is string => p !== undefined && p !== "");
  const shown = parts.map((p) => (isBlank(p) ? blank : p)).join(" ");
  const width = textWidth(shown, size) + 80;
  const { debut, fin } = v.surligne ?? { debut: 0, fin: 0 };
  const letters = [...v.mot];
  const lit = reached(step, 1);
  const piece = (text: string, key: string) =>
    isBlank(text) ? (
      <tspan key={key} fill={C.bInk} fontWeight={700}>
        {blank}
      </tspan>
    ) : (
      <tspan key={key}>{text}</tspan>
    );
  return (
    <Frame width={width} height={110} label={describeVisual(v)}>
      <rect x={6} y={8} width={width - 12} height={94} rx={16} fill={C.paper} stroke={C.b} strokeWidth={3} />
      <text x={width / 2} y={70} textAnchor="middle" fontSize={size} fill={C.ink}>
        {v.avant && v.avant !== "" && piece(v.avant, "avant")}
        {v.avant && v.avant !== "" && " "}
        <tspan fontWeight={700}>
          {v.surligne ? letters.slice(0, debut).join("") : v.mot}
          {v.surligne && (
            <tspan fontWeight={800} textDecoration={lit ? "underline" : undefined} style={fillTo(lit ? C.bInk : C.ink)}>
              {letters.slice(debut, fin).join("")}
            </tspan>
          )}
          {v.surligne && letters.slice(fin).join("")}
        </tspan>
        {v.apres && v.apres !== "" && " "}
        {v.apres && v.apres !== "" && piece(v.apres, "apres")}
      </text>
    </Frame>
  );
}

function MotATrous({ v, step }: Props<"mot_a_trous">) {
  const cell = 58;
  const gap = 8;
  const width = v.cases.length * (cell + gap) - gap + 8;
  let shownCount = 0;
  return (
    <Frame width={width} height={cell + 8} label={describeVisual(v)}>
      {v.cases.map((c, i) => {
        const x = 4 + i * (cell + gap);
        const order = c === null ? 0 : ++shownCount;
        return (
          <g key={i}>
            <rect
              x={x}
              y={4}
              width={cell}
              height={cell}
              rx={8}
              fill={c === null ? C.paper : C.a}
              fillOpacity={c === null ? 1 : 0.12}
              stroke={c === null ? C.b : C.ink}
              strokeWidth={c === null ? 3 : 2}
              strokeDasharray={c === null ? "6 4" : undefined}
            />
            {c !== null && (
              <text x={x + cell / 2} y={4 + cell / 2 + 12} textAnchor="middle" fontSize={34} fontWeight={600} fill={C.ink} style={fade(reached(step, order))}>
                {c}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function TableauConjugaison({ v, step }: Props<"tableau_conjugaison">) {
  const row = 52;
  const size = 28;
  const pronomW = Math.max(...v.lignes.map((l) => textWidth(l.pronom, size))) + 30;
  const formeW = Math.max(160, ...v.lignes.map((l) => textWidth(l.forme ?? "", size) + 40));
  const title = `${v.verbe} · ${v.temps}`;
  const width = Math.max(pronomW + formeW, textWidth(title, 24) + 20) + 8;
  const top = 50;
  const stem = conjugationStem(v.lignes.map((l) => l.forme));
  return (
    <Frame width={width} height={top + v.lignes.length * row + 8} label={describeVisual(v)}>
      <text x={width / 2} y={32} textAnchor="middle" fontSize={24} fontWeight={700} fill={C.soft}>
        {title}
      </text>
      {v.lignes.map((l, i) => {
        const y = top + i * row;
        const shown = reached(step, i + 1);
        return (
          <g key={i} style={fade(shown)}>
            {l.surligne && <rect x={4} y={y} width={width - 8} height={row} rx={10} fill={C.fill} opacity={0.3} />}
            <text x={4 + pronomW - 14} y={y + row / 2 + 10} textAnchor="end" fontSize={size} fill={C.soft}>
              {l.pronom}
            </text>
            {l.forme === null ? (
              <g>
                <rect x={4 + pronomW} y={y + 7} width={formeW - 20} height={row - 14} rx={8} fill={C.paper} stroke={C.b} strokeWidth={3} strokeDasharray="6 4" />
                <text x={4 + pronomW + (formeW - 20) / 2} y={y + row / 2 + 10} textAnchor="middle" fontSize={size} fontWeight={700} fill={C.bInk}>
                  ?
                </text>
              </g>
            ) : (
              <text x={4 + pronomW} y={y + row / 2 + 10} fontSize={size} fontWeight={l.surligne ? 700 : 400} fill={C.ink}>
                {stem !== null && l.forme.startsWith(stem) ? (
                  <>
                    {stem}
                    <tspan fontWeight={700} fill={C.bInk}>
                      {l.forme.slice(stem.length)}
                    </tspan>
                  </>
                ) : (
                  l.forme
                )}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

/** Géométrie d'une rangée de mots (chaîne d'accords, mots à toucher). */
export function wordRowLayout(mots: readonly string[], size = 32) {
  const gap = 22;
  const widths = mots.map((m) => Math.max(70, textWidth(m, size) + 32));
  const xs = widths.map((_, i) => 4 + widths.slice(0, i).reduce((a, b) => a + b + gap, 0));
  const width = (xs.at(-1) ?? 0) + (widths.at(-1) ?? 0) + 4;
  return { widths, xs, width, center: (i: number) => (xs[i] ?? 0) + (widths[i] ?? 0) / 2 };
}

function ChaineAccords({ v, step }: Props<"chaine_accords">) {
  const size = 32;
  const { widths, xs, width, center } = wordRowLayout(
    v.mots.map((m) => m.texte),
    size,
  );
  const y = 110;
  const h = 62;
  const donneur = v.mots.findIndex((m) => m.role === "donneur");
  const receivers = v.mots.flatMap((m, i) => (m.role === "receveur" ? [i] : []));
  return (
    <Frame width={width} height={y + h + (v.trait ? 54 : 12)} label={describeVisual(v)}>
      {receivers.map((i, j) => {
        const xa = center(donneur);
        const xb = center(i);
        const peak = y - 30 - Math.min(60, Math.abs(xb - xa) / 3);
        const shown = reached(step, j + 1);
        return (
          <g key={`f${i}`}>
            <path d={`M${xa} ${y - 4} Q${(xa + xb) / 2} ${peak} ${xb} ${y - 4}`} fill="none" stroke={C.b} strokeWidth={3.5} pathLength={1} style={drawn(shown)} />
            <path
              d={`M${xb} ${y - 4} l${xb > xa ? -11 : 11} -7 M${xb} ${y - 4} l${xb > xa ? -3 : 3} -13`}
              stroke={C.b}
              strokeWidth={3.5}
              strokeLinecap="round"
              style={fade(shown)}
            />
          </g>
        );
      })}
      {v.mots.map((m, i) => (
        <g key={i}>
          <rect
            x={xs[i]}
            y={y}
            width={widths[i]}
            height={h}
            rx={12}
            fill={m.role === "donneur" ? C.a : m.role === "receveur" ? C.b : C.paper}
            fillOpacity={m.role === "autre" ? 1 : 0.15}
            stroke={m.role === "donneur" ? C.a : m.role === "receveur" ? C.b : C.line}
            strokeWidth={m.role === "autre" ? 1.5 : 3}
          />
          <text x={center(i)} y={y + h / 2 + 11} textAnchor="middle" fontSize={size} fontWeight={m.role === "autre" ? 400 : 700} fill={C.ink}>
            {m.texte}
          </text>
        </g>
      ))}
      {v.trait && (
        <text x={center(donneur)} y={y + h + 36} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.a} style={fade(reached(step, receivers.length + 1))}>
          {v.trait}
        </text>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------------ géométrie

type Vec = readonly [number, number];
const unit = (a: Vec, b: Vec): Vec => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};
const pt = (p: Vec) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;

/** La droite qui porte le segment [a, b], coupée aux bords du cadre (côtés prolongés). */
export function extendedLine(a: Vec, b: Vec, width: number, height: number): [Vec, Vec] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = -1e6;
  let t1 = 1e6;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    return t0 <= t1;
  };
  if (!clip(-dx, a[0]) || !clip(dx, width - a[0]) || !clip(-dy, a[1]) || !clip(dy, height - a[1])) return null;
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ];
}

/** Flèches de parallélisme (une ou deux) au milieu d'un côté, toutes dans le sens `u`. */
function chevrons(mid: Vec, u: Vec, count: number): string {
  const n: Vec = [-u[1], u[0]];
  return Array.from({ length: count }, (_, k) => {
    const c: Vec = [mid[0] + u[0] * (k - (count - 1) / 2) * 12, mid[1] + u[1] * (k - (count - 1) / 2) * 12];
    const tip: Vec = [c[0] + u[0] * 6, c[1] + u[1] * 6];
    return `M${pt([tip[0] - u[0] * 12 + n[0] * 9, tip[1] - u[1] * 12 + n[1] * 9])} L${pt(tip)} L${pt([tip[0] - u[0] * 12 - n[0] * 9, tip[1] - u[1] * 12 - n[1] * 9])}`;
  }).join(" ");
}

/** Petit carré d'angle droit au sommet `p`, entre ses voisins `before` et `after`. */
export function rightAngleMark(p: Vec, before: Vec, after: Vec, size = 20): string {
  const u1 = unit(p, before);
  const u2 = unit(p, after);
  const a: Vec = [p[0] + u1[0] * size, p[1] + u1[1] * size];
  const c: Vec = [p[0] + u2[0] * size, p[1] + u2[1] * size];
  const b: Vec = [a[0] + u2[0] * size, a[1] + u2[1] * size];
  return `M${pt(a)} L${pt(b)} L${pt(c)}`;
}

/** Couleurs des paires de côtés parallèles (une couleur par paire). */
export const PAIR_COLORS = [C.a, C.b] as const;

function Quadrilatere({ v, step }: Props<"quadrilatere">) {
  const { width, height } = QUAD_FRAME;
  const points = quadPoints(v.figure, v.variante);
  const facts = figureFacts(v.figure, v.variante);
  const parts = quadStepParts(v);
  const shownPart = (match: (p: QuadStepPart) => boolean) => {
    const k = parts.findIndex(match);
    return k !== -1 && reached(step, k + 1);
  };
  const at = (i: number) => points[((i % 4) + 4) % 4] ?? ([0, 0] as const);
  const total = height + (v.montrerNom ? 44 : 0);
  return (
    <Frame width={width} height={total} label={describeVisual(v)}>
      {v.marques.includes("prolonger") && (
        <g style={fade(shownPart((p) => p.kind === "prolonger"))}>
          {[0, 1, 2, 3].map((i) => {
            const line = extendedLine(at(i), at(i + 1), width, height);
            return line === null ? null : (
              <line key={i} x1={line[0][0]} y1={line[0][1]} x2={line[1][0]} y2={line[1][1]} stroke={C.soft} strokeWidth={2} strokeDasharray="7 7" />
            );
          })}
        </g>
      )}
      <polygon points={points.map((p) => p.join(",")).join(" ")} fill={C.a} fillOpacity={0.08} stroke={C.ink} strokeWidth={5} strokeLinejoin="round" />
      {v.marques.includes("paralleles") &&
        facts.parallelPairs.map(([i, j], k) => {
          const color = PAIR_COLORS[k] ?? C.a;
          const u = unit(at(i), at(i + 1));
          return (
            <g key={k} style={fade(shownPart((p) => p.kind === "paire" && p.index === k))}>
              {[i, j].map((s) => (
                <line key={s} x1={at(s)[0]} y1={at(s)[1]} x2={at(s + 1)[0]} y2={at(s + 1)[1]} stroke={color} strokeWidth={9} strokeLinecap="round" />
              ))}
              {[i, j].map((s) => {
                const mid: Vec = [(at(s)[0] + at(s + 1)[0]) / 2, (at(s)[1] + at(s + 1)[1]) / 2];
                // Les flèches des deux côtés pointent dans le même sens (celui du premier côté).
                return <path key={`c${s}`} d={chevrons(mid, u, k + 1)} fill="none" stroke={C.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />;
              })}
            </g>
          );
        })}
      {v.marques.includes("angles_droits") && (
        <g style={fade(shownPart((p) => p.kind === "angles_droits"))}>
          {facts.angleKinds.map((kind, i) =>
            kind === "droit" ? <path key={i} d={rightAngleMark(at(i), at(i - 1), at(i + 1))} fill="none" stroke={C.ink} strokeWidth={3} /> : null,
          )}
        </g>
      )}
      {v.marques.includes("cotes_egaux") && (
        <g style={fade(shownPart((p) => p.kind === "cotes_egaux"))}>
          {facts.equalSides.map((group, g) =>
            group.map((s) => {
              const u = unit(at(s), at(s + 1));
              const n: Vec = [-u[1], u[0]];
              // Un peu avant le milieu, pour laisser la place aux flèches de parallélisme.
              const m: Vec = [(at(s)[0] + at(s + 1)[0]) / 2 - u[0] * 24, (at(s)[1] + at(s + 1)[1]) / 2 - u[1] * 24];
              const d = Array.from({ length: g + 1 }, (_, k) => {
                const c: Vec = [m[0] + u[0] * (k - g / 2) * 7, m[1] + u[1] * (k - g / 2) * 7];
                return `M${pt([c[0] + n[0] * 10, c[1] + n[1] * 10])} L${pt([c[0] - n[0] * 10, c[1] - n[1] * 10])}`;
              }).join(" ");
              return <path key={`${g}-${s}`} d={d} stroke={C.ink} strokeWidth={3} strokeLinecap="round" />;
            }),
          )}
        </g>
      )}
      {v.montrerNom && (
        <text x={width / 2} y={height + 30} textAnchor="middle" fontSize={28} fontWeight={700} fill={C.ink} style={fade(shownPart((p) => p.kind === "nom"))}>
          {QUAD_NAMES[v.figure].charAt(0).toUpperCase() + QUAD_NAMES[v.figure].slice(1)}
        </text>
      )}
    </Frame>
  );
}

/** Couleurs du dessin libre (jetons de l'app). */
export const DRAWING_PALETTE: Record<string, { stroke: string; text: string }> = {
  bleu: { stroke: C.a, text: C.a },
  orange: { stroke: C.b, text: C.bInk },
  jaune: { stroke: C.fill, text: C.ink },
  vert: { stroke: "var(--success, #2f9e5b)", text: "var(--success-ink, #1f6b3d)" },
  noir: { stroke: C.ink, text: C.ink },
};

const GRID = 24;
const GRID_MARGIN = 16;

function Dessin({ v, step }: Props<"dessin">) {
  const top = v.titre !== undefined ? 44 : 0;
  const width = 20 * GRID + GRID_MARGIN * 2;
  const height = 14 * GRID + GRID_MARGIN * 2 + top;
  const X = (x: number) => GRID_MARGIN + x * GRID;
  const Y = (y: number) => GRID_MARGIN + top + y * GRID;
  const size = { petit: 16, moyen: 22, grand: 30 } as const;
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {v.titre !== undefined && (
        <text x={width / 2} y={32} textAnchor="middle" fontSize={24} fontWeight={700} fill={C.ink}>
          {v.titre}
        </text>
      )}
      {v.quadrillage && (
        <g stroke={C.line} strokeOpacity={0.25} strokeWidth={1}>
          {Array.from({ length: 21 }, (_, i) => (
            <line key={`x${i}`} x1={X(i)} y1={Y(0)} x2={X(i)} y2={Y(14)} />
          ))}
          {Array.from({ length: 15 }, (_, i) => (
            <line key={`y${i}`} x1={X(0)} y1={Y(i)} x2={X(20)} y2={Y(i)} />
          ))}
        </g>
      )}
      {v.formes.map((f, k) => {
        const palette = DRAWING_PALETTE[f.couleur] ?? { stroke: C.ink, text: C.ink };
        const style = fade(reached(step, k + 1));
        switch (f.forme) {
          case "polygone": {
            const cx = f.points.reduce((s, p) => s + X(p[0]), 0) / f.points.length;
            const cy = f.points.reduce((s, p) => s + Y(p[1]), 0) / f.points.length;
            return (
              <g key={k} style={style}>
                <polygon
                  points={f.points.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}
                  fill={f.rempli ? palette.stroke : C.paper}
                  fillOpacity={f.rempli ? 0.25 : 0}
                  stroke={palette.stroke}
                  strokeWidth={4}
                  strokeLinejoin="round"
                />
                {f.etiquette !== undefined && (
                  <text x={cx} y={cy + 7} textAnchor="middle" fontSize={20} fontWeight={700} fill={palette.text}>
                    {f.etiquette}
                  </text>
                )}
              </g>
            );
          }
          case "segment": {
            const a: Vec = [X(f.de[0]), Y(f.de[1])];
            const b: Vec = [X(f.a[0]), Y(f.a[1])];
            const u = unit(a, b);
            const n: Vec = [-u[1], u[0]];
            return (
              <g key={k} style={style}>
                <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={palette.stroke} strokeWidth={4} strokeLinecap="round" strokeDasharray={f.pointille ? "8 7" : undefined} />
                {f.fleche && (
                  <path
                    d={`M${pt([b[0] - u[0] * 14 + n[0] * 8, b[1] - u[1] * 14 + n[1] * 8])} L${pt(b)} L${pt([b[0] - u[0] * 14 - n[0] * 8, b[1] - u[1] * 14 - n[1] * 8])}`}
                    fill="none"
                    stroke={palette.stroke}
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {f.etiquette !== undefined && (
                  <text x={(a[0] + b[0]) / 2 + n[0] * 16} y={(a[1] + b[1]) / 2 + n[1] * 16 + 6} textAnchor="middle" fontSize={18} fontWeight={700} fill={palette.text}>
                    {f.etiquette}
                  </text>
                )}
              </g>
            );
          }
          case "cercle":
            return (
              <g key={k} style={style}>
                <circle cx={X(f.centre[0])} cy={Y(f.centre[1])} r={f.rayon * GRID} fill={f.rempli ? palette.stroke : "none"} fillOpacity={f.rempli ? 0.25 : 0} stroke={palette.stroke} strokeWidth={4} />
                {f.etiquette !== undefined && (
                  <text x={X(f.centre[0])} y={Y(f.centre[1]) + 7} textAnchor="middle" fontSize={20} fontWeight={700} fill={palette.text}>
                    {f.etiquette}
                  </text>
                )}
              </g>
            );
          case "point":
            return (
              <g key={k} style={style}>
                <circle cx={X(f.a[0])} cy={Y(f.a[1])} r={7} fill={palette.stroke} />
                {f.etiquette !== undefined && (
                  <text x={X(f.a[0]) + 12} y={Y(f.a[1]) - 10} fontSize={18} fontWeight={700} fill={palette.text}>
                    {f.etiquette}
                  </text>
                )}
              </g>
            );
          case "texte":
            return (
              <text key={k} x={X(f.a[0])} y={Y(f.a[1]) + size[f.taille] / 3} textAnchor="middle" fontSize={size[f.taille]} fontWeight={700} fill={palette.text} style={style}>
                {f.texte}
              </text>
            );
        }
      })}
    </Frame>
  );
}

/** Dessine un visuel validé (voir `parseVisual`). `step` : étapes montrées (absent = tout). */
export function Visual({ spec, step }: { spec: VisualSpec; step?: VisualStep }) {
  switch (spec.type) {
    case "cadres_dix":
      return <CadresDix v={spec} step={step} />;
    case "droite_numerique":
      return <DroiteNumerique v={spec} step={step} />;
    case "blocs_base10":
      return <BlocsBase10 v={spec} step={step} />;
    case "tableau_numeration":
      return <TableauNumeration v={spec} step={step} />;
    case "operation_posee":
      return <OperationPosee v={spec} step={step} />;
    case "disposition_rectangulaire":
      return <DispositionRectangulaire v={spec} step={step} />;
    case "fraction_forme":
      return <FractionForme v={spec} step={step} />;
    case "fraction_collection":
      return <FractionCollection v={spec} step={step} />;
    case "grille_cent":
      return <GrilleCent v={spec} step={step} />;
    case "suite":
      return <Suite v={spec} step={step} />;
    case "boites_classes":
      return <BoitesClasses v={spec} step={step} />;
    case "etiquette_mot":
      return <EtiquetteMot v={spec} step={step} />;
    case "mot_a_trous":
      return <MotATrous v={spec} step={step} />;
    case "tableau_conjugaison":
      return <TableauConjugaison v={spec} step={step} />;
    case "chaine_accords":
      return <ChaineAccords v={spec} step={step} />;
    case "quadrilatere":
      return <Quadrilatere v={spec} step={step} />;
    case "dessin":
      return <Dessin v={spec} step={step} />;
  }
}
