import type { ReactElement, ReactNode } from "react";
import { describeVisual } from "./describe";
import { formatNumber } from "./format";
import { columnLayout, digitsByPlace, PLACE_NAMES, PLACE_SHORT, placesFor } from "./layout";
import type { VisualSpec } from "./schema";

/**
 * Dessins SVG des visuels du tableau. Couleurs tirées des jetons de l'app (variables CSS),
 * gros éléments, aucune animation continue (mode calme et `prefers-reduced-motion`).
 */

const C = {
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

function Frame({ width, height, label, children }: { width: number; height: number; label: string; children: ReactNode }) {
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

function CadresDix({ v }: { v: Extract<VisualSpec, { type: "cadres_dix" }> }) {
  const cell = 40;
  const frameW = cell * 5;
  const gap = 36;
  const frames = v.groupes.map((g) => Math.max(1, Math.ceil(g.nombre / 10)));
  const width = v.groupes.length * frameW + (v.groupes.length - 1) * gap + 8;
  const height = Math.max(...frames) * (cell * 2 + 16) + 8;
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
      {v.groupes.map((g, gi) => {
        const x0 = 4 + gi * (frameW + gap);
        const color = g.couleur === "a" ? C.a : C.b;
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
                      <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.34} fill={color} opacity={crossed ? 0.35 : 1} />
                    )}
                    {crossed && (
                      <path
                        d={`M${x + 8} ${y + 8} L${x + cell - 8} ${y + cell - 8} M${x + cell - 8} ${y + 8} L${x + 8} ${y + cell - 8}`}
                        stroke={C.ink}
                        strokeWidth={3}
                        strokeLinecap="round"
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

function DroiteNumerique({ v }: { v: Extract<VisualSpec, { type: "droite_numerique" }> }) {
  const width = 680;
  const height = 170;
  const x0 = 30;
  const x1 = width - 30;
  const y = 115;
  const ticks = Math.round((v.max - v.min) / v.pas);
  const xOf = (value: number) => x0 + ((value - v.min) / (v.max - v.min)) * (x1 - x0);
  return (
    <Frame width={width} height={height} label={describeVisual(v)}>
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
      {v.bonds.map((b, i) => {
        const xa = xOf(b.de);
        const xb = xOf(b.a);
        const top = y - 18 - Math.min(70, Math.abs(xb - xa) / 2);
        return (
          <g key={i}>
            <path d={`M${xa} ${y - 8} Q${(xa + xb) / 2} ${top} ${xb} ${y - 8}`} fill="none" stroke={C.b} strokeWidth={3} />
            <path d={`M${xb} ${y - 8} l${xb > xa ? -9 : 9} -6 M${xb} ${y - 8} l${xb > xa ? -3 : 3} -11`} stroke={C.b} strokeWidth={3} />
            {b.etiquette && (
              <text x={(xa + xb) / 2} y={top + 6} textAnchor="middle" fontSize={18} fontWeight={700} fill={C.bInk}>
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

function BlocsBase10({ v }: { v: Extract<VisualSpec, { type: "blocs_base10" }> }) {
  const counts = [Math.floor(v.nombre / 1000), Math.floor(v.nombre / 100) % 10, Math.floor(v.nombre / 10) % 10, v.nombre % 10];
  const u = 7;
  const items: ReactElement[] = [];
  let x = 6;
  const baseY = 8;
  // Milliers : gros cubes (carré avec un dessus et un côté).
  for (let i = 0; i < (counts[0] ?? 0); i++) {
    const s = 10 * u;
    items.push(
      <g key={`m${i}`}>
        <path d={`M${x} ${baseY + 14} h${s} v${s} h-${s} Z`} fill={C.a} stroke={C.ink} strokeWidth={1.5} />
        <path d={`M${x} ${baseY + 14} l14 -14 h${s} l-14 14 Z`} fill={C.a} opacity={0.7} stroke={C.ink} strokeWidth={1.5} />
        <path d={`M${x + s} ${baseY + 14} l14 -14 v${s} l-14 14 Z`} fill={C.a} opacity={0.5} stroke={C.ink} strokeWidth={1.5} />
      </g>,
    );
    x += s + 22;
  }
  if ((counts[0] ?? 0) > 0) x += 8;
  // Centaines : plaques de 10 × 10.
  for (let i = 0; i < (counts[1] ?? 0); i++) {
    items.push(
      <g key={`c${i}`}>
        <rect x={x} y={baseY + 14} width={10 * u} height={10 * u} fill={C.fill} stroke={C.ink} strokeWidth={1.5} />
        {Array.from({ length: 9 }, (_, k) => (
          <g key={k}>
            <line x1={x + (k + 1) * u} y1={baseY + 14} x2={x + (k + 1) * u} y2={baseY + 14 + 10 * u} stroke={C.ink} strokeWidth={0.5} />
            <line x1={x} y1={baseY + 14 + (k + 1) * u} x2={x + 10 * u} y2={baseY + 14 + (k + 1) * u} stroke={C.ink} strokeWidth={0.5} />
          </g>
        ))}
      </g>,
    );
    x += 10 * u + 8;
  }
  if ((counts[1] ?? 0) > 0) x += 8;
  // Dizaines : bâtonnets de 10.
  for (let i = 0; i < (counts[2] ?? 0); i++) {
    items.push(
      <g key={`d${i}`}>
        <rect x={x} y={baseY + 14} width={u} height={10 * u} fill={C.b} stroke={C.ink} strokeWidth={1.5} />
        {Array.from({ length: 9 }, (_, k) => (
          <line key={k} x1={x} y1={baseY + 14 + (k + 1) * u} x2={x + u} y2={baseY + 14 + (k + 1) * u} stroke={C.ink} strokeWidth={0.5} />
        ))}
      </g>,
    );
    x += u + 6;
  }
  if ((counts[2] ?? 0) > 0) x += 10;
  // Unités : petits cubes, en colonnes de 5.
  for (let i = 0; i < (counts[3] ?? 0); i++) {
    items.push(
      <rect
        key={`u${i}`}
        x={x + Math.floor(i / 5) * (u + 5)}
        y={baseY + 14 + (i % 5) * (u + 5)}
        width={u}
        height={u}
        fill={C.paper}
        stroke={C.ink}
        strokeWidth={1.5}
      />,
    );
  }
  x += Math.ceil((counts[3] ?? 0) / 5) * (u + 5);
  return (
    <Frame width={Math.max(120, x + 8)} height={10 * u + 30} label={describeVisual(v)}>
      {items}
    </Frame>
  );
}

function TableauNumeration({ v }: { v: Extract<VisualSpec, { type: "tableau_numeration" }> }) {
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
        return (
          <g key={p}>
            <rect x={xOf(i)} y={4} width={col} height={row} fill={p >= 5 ? C.fill : C.a} opacity={0.18} stroke={C.line} strokeWidth={1.5} />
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
                    <text x={xOf(i) + col / 2} y={4 + row * (r + 1) + row / 2 + 11} textAnchor="middle" fontSize={32} fill={C.ink}>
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

function OperationPosee({ v }: { v: Extract<VisualSpec, { type: "operation_posee" }> }) {
  const [a, b] = v.termes;
  const layout = columnLayout(v.operation, a, b);
  const col = 46;
  const comma = layout.commaAfter !== null ? 14 : 0;
  const x0 = 50;
  const width = x0 + layout.places.length * col + comma + 16;
  const xOf = (i: number) => x0 + i * col + (layout.commaAfter !== null && i > layout.commaAfter ? comma : 0) + col / 2;
  const rows = { marks: 30, top: 80, bottom: 136, result: 206 };
  const digitRow = (digits: (number | null)[], y: number, color: string) =>
    digits.map((d, i) => (
      <text key={i} x={xOf(i)} y={y} textAnchor="middle" fontSize={40} fill={color}>
        {d === null ? "" : d}
      </text>
    ));
  const commaMark = (y: number) =>
    layout.commaAfter !== null ? (
      <text x={x0 + (layout.commaAfter + 1) * col + comma / 2} y={y} textAnchor="middle" fontSize={40} fill={C.ink}>
        ,
      </text>
    ) : null;
  return (
    <Frame width={width} height={230} label={describeVisual(v)}>
      {v.montrerRetenues &&
        layout.marks.map((m, i) =>
          m === null ? null : (
            <text key={i} x={xOf(i)} y={rows.marks} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.bInk}>
              {m}
            </text>
          ),
        )}
      {digitRow(layout.top, rows.top, C.ink)}
      {commaMark(rows.top)}
      <text x={18} y={rows.bottom} fontSize={40} fill={C.ink}>
        {v.operation === "+" ? "+" : "−"}
      </text>
      {digitRow(layout.bottom, rows.bottom, C.ink)}
      {commaMark(rows.bottom)}
      <line x1={10} y1={rows.bottom + 18} x2={width - 8} y2={rows.bottom + 18} stroke={C.ink} strokeWidth={3} />
      {v.montrerResultat
        ? digitRow(layout.result, rows.result, C.a)
        : layout.places.map((_, i) => (
            <rect key={i} x={xOf(i) - 17} y={rows.result - 38} width={34} height={46} rx={6} fill={C.paper} stroke={C.soft} strokeDasharray="5 4" strokeWidth={2} />
          ))}
      {v.montrerResultat && commaMark(rows.result)}
    </Frame>
  );
}

function DispositionRectangulaire({ v }: { v: Extract<VisualSpec, { type: "disposition_rectangulaire" }> }) {
  const s = 40;
  return (
    <Frame width={v.colonnes * s + 8} height={v.rangees * s + 8} label={describeVisual(v)}>
      {Array.from({ length: v.rangees }, (_, r) =>
        Array.from({ length: v.colonnes }, (_, c) => (
          <circle key={`${r}-${c}`} cx={4 + c * s + s / 2} cy={4 + r * s + s / 2} r={s * 0.32} fill={r % 2 === 0 ? C.a : C.b} />
        )),
      )}
    </Frame>
  );
}

function FractionForme({ v }: { v: Extract<VisualSpec, { type: "fraction_forme" }> }) {
  const label = describeVisual(v);
  const textH = v.montrerFraction ? 70 : 0;
  if (v.forme === "rectangle") {
    const w = 480;
    const h = 110;
    const part = w / v.parts;
    return (
      <Frame width={w + 8} height={h + 8 + textH} label={label}>
        {Array.from({ length: v.parts }, (_, i) => (
          <rect key={i} x={4 + i * part} y={4} width={part} height={h} fill={i < v.colorees ? C.fill : C.paper} stroke={C.ink} strokeWidth={2.5} />
        ))}
        {v.montrerFraction && <FractionText x={(w + 8) / 2} y={h + 26} num={v.colorees} den={v.parts} />}
      </Frame>
    );
  }
  const r = 100;
  const cx = r + 6;
  const cy = r + 6;
  const slices = Array.from({ length: v.parts }, (_, i) => {
    if (v.parts === 1) {
      return <circle key={i} cx={cx} cy={cy} r={r} fill={v.colorees > 0 ? C.fill : C.paper} stroke={C.ink} strokeWidth={2.5} />;
    }
    const a0 = (i / v.parts) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / v.parts) * 2 * Math.PI - Math.PI / 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M${cx} ${cy} L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} Z`;
    return <path key={i} d={d} fill={i < v.colorees ? C.fill : C.paper} stroke={C.ink} strokeWidth={2.5} />;
  });
  return (
    <Frame width={2 * r + 12} height={2 * r + 12 + textH} label={label}>
      {slices}
      {v.montrerFraction && <FractionText x={cx} y={2 * r + 30} num={v.colorees} den={v.parts} />}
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

function Shape({ kind, x, y, s, fill }: { kind: string; x: number; y: number; s: number; fill: string }) {
  const stroke = { stroke: C.ink, strokeWidth: 2 };
  if (kind === "carre") return <rect x={x - s / 2} y={y - s / 2} width={s} height={s} rx={4} fill={fill} {...stroke} />;
  if (kind === "etoile") {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 === 0 ? s / 2 : s / 4.5;
      const a = (i / 10) * 2 * Math.PI - Math.PI / 2;
      return `${x + r * Math.cos(a)},${y + r * Math.sin(a)}`;
    }).join(" ");
    return <polygon points={pts} fill={fill} {...stroke} />;
  }
  if (kind === "coeur") {
    const k = s / 2;
    return (
      <path
        d={`M${x} ${y + k * 0.8} C${x - k * 1.4} ${y - k * 0.1} ${x - k * 0.6} ${y - k * 1.1} ${x} ${y - k * 0.35} C${x + k * 0.6} ${y - k * 1.1} ${x + k * 1.4} ${y - k * 0.1} ${x} ${y + k * 0.8} Z`}
        fill={fill}
        {...stroke}
      />
    );
  }
  return <circle cx={x} cy={y} r={s / 2} fill={fill} {...stroke} />;
}

function FractionCollection({ v }: { v: Extract<VisualSpec, { type: "fraction_collection" }> }) {
  const s = 44;
  const perRow = Math.min(10, v.total);
  const rows = Math.ceil(v.total / perRow);
  return (
    <Frame width={perRow * (s + 14) + 8} height={rows * (s + 14) + 8} label={describeVisual(v)}>
      {Array.from({ length: v.total }, (_, i) => (
        <Shape
          key={i}
          kind={v.objet}
          x={4 + (i % perRow) * (s + 14) + (s + 14) / 2}
          y={4 + Math.floor(i / perRow) * (s + 14) + (s + 14) / 2}
          s={s}
          fill={i < v.colores ? C.b : C.paper}
        />
      ))}
    </Frame>
  );
}

function GrilleCent({ v }: { v: Extract<VisualSpec, { type: "grille_cent" }> }) {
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
          fill={i < v.colorees ? C.a : C.paper}
          stroke={C.line}
          strokeWidth={i % 10 === 0 ? 2 : 1}
        />
      ))}
      <rect x={4} y={4} width={10 * s} height={10 * s} fill="none" stroke={C.ink} strokeWidth={3} />
    </Frame>
  );
}

function Suite({ v }: { v: Extract<VisualSpec, { type: "suite" }> }) {
  const box = 92;
  const gap = 40;
  const width = v.termes.length * box + (v.termes.length - 1) * gap + 8;
  const y = 64;
  return (
    <Frame width={width} height={y + 70} label={describeVisual(v)}>
      {v.termes.map((t, i) => {
        const x = 4 + i * (box + gap);
        const next = v.termes[i + 1];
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
                <path d={`M${x + box * 0.6} ${y - 4} Q${x + box + gap / 2} ${y - 46} ${x + box + gap + box * 0.4} ${y - 4}`} fill="none" stroke={C.soft} strokeWidth={2.5} />
                {v.montrerEcarts && t !== null && next !== null && next !== undefined && (
                  <text x={x + box + gap / 2} y={y - 34} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.bInk}>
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
const textWidth = (text: string, size: number) => [...text].length * size * 0.6;

/** Des soulignés (« ___ ») marquent un mot à trouver. */
const isBlank = (text: string | undefined) => text !== undefined && /^_+$/.test(text);

const CLASS_LABELS: Record<string, string> = {
  nom: "Nom",
  adjectif: "Adjectif",
  verbe: "Verbe",
  adverbe: "Adverbe",
  déterminant: "Déterminant",
  pronom: "Pronom",
};

function WordTag({ x, y, text, size, color }: { x: number; y: number; text: string; size: number; color: string }) {
  const w = textWidth(text, size) + 36;
  return (
    <g>
      <rect x={x - w / 2} y={y - size - 8} width={w} height={size + 30} rx={12} fill={C.paper} stroke={color} strokeWidth={3} />
      <text x={x} y={y + 6} textAnchor="middle" fontSize={size} fontWeight={700} fill={C.ink}>
        {text}
      </text>
    </g>
  );
}

function BoitesClasses({ v }: { v: Extract<VisualSpec, { type: "boites_classes" }> }) {
  const box = 170;
  const gap = 24;
  const width = Math.max(v.boites.length * box + (v.boites.length - 1) * gap, textWidth(v.mot, 34) + 60) + 8;
  const x0 = (width - (v.boites.length * box + (v.boites.length - 1) * gap)) / 2;
  const top = 110;
  return (
    <Frame width={width} height={top + 150} label={describeVisual(v)}>
      {v.rangeDans === null && <WordTag x={width / 2} y={50} text={v.mot} size={34} color={C.b} />}
      {v.boites.map((b, i) => {
        const x = x0 + i * (box + gap);
        const filled = v.rangeDans === i;
        return (
          <g key={b}>
            <path
              d={`M${x} ${top} L${x + 12} ${top + 120} H${x + box - 12} L${x + box} ${top}`}
              fill={filled ? C.a : C.paper}
              fillOpacity={filled ? 0.15 : 1}
              stroke={C.ink}
              strokeWidth={3}
              strokeLinejoin="round"
            />
            <text x={x + box / 2} y={top + 108} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.soft}>
              {CLASS_LABELS[b] ?? b}
            </text>
            {filled && (
              <text x={x + box / 2} y={top + 58} textAnchor="middle" fontSize={Math.min(30, (box - 20) / ([...v.mot].length * 0.6))} fontWeight={700} fill={C.ink}>
                {v.mot}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function EtiquetteMot({ v }: { v: Extract<VisualSpec, { type: "etiquette_mot" }> }) {
  const size = 40;
  const blank = "_____";
  const parts = [v.avant, v.mot, v.apres].filter((p): p is string => p !== undefined && p !== "");
  const shown = parts.map((p) => (isBlank(p) ? blank : p)).join(" ");
  const width = textWidth(shown, size) + 80;
  const { debut, fin } = v.surligne ?? { debut: 0, fin: 0 };
  const letters = [...v.mot];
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
            <tspan fill={C.bInk} fontWeight={800} textDecoration="underline">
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

function MotATrous({ v }: { v: Extract<VisualSpec, { type: "mot_a_trous" }> }) {
  const cell = 58;
  const gap = 8;
  const width = v.cases.length * (cell + gap) - gap + 8;
  return (
    <Frame width={width} height={cell + 8} label={describeVisual(v)}>
      {v.cases.map((c, i) => {
        const x = 4 + i * (cell + gap);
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
              <text x={x + cell / 2} y={4 + cell / 2 + 12} textAnchor="middle" fontSize={34} fontWeight={600} fill={C.ink}>
                {c}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function TableauConjugaison({ v }: { v: Extract<VisualSpec, { type: "tableau_conjugaison" }> }) {
  const row = 52;
  const size = 28;
  const pronomW = Math.max(...v.lignes.map((l) => textWidth(l.pronom, size))) + 30;
  const formeW = Math.max(160, ...v.lignes.map((l) => textWidth(l.forme ?? "", size) + 40));
  const title = `${v.verbe} · ${v.temps}`;
  const width = Math.max(pronomW + formeW, textWidth(title, 24) + 20) + 8;
  const top = 50;
  return (
    <Frame width={width} height={top + v.lignes.length * row + 8} label={describeVisual(v)}>
      <text x={width / 2} y={32} textAnchor="middle" fontSize={24} fontWeight={700} fill={C.soft}>
        {title}
      </text>
      {v.lignes.map((l, i) => {
        const y = top + i * row;
        return (
          <g key={i}>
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
                {l.forme}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function ChaineAccords({ v }: { v: Extract<VisualSpec, { type: "chaine_accords" }> }) {
  const size = 32;
  const gap = 22;
  const widths = v.mots.map((m) => Math.max(70, textWidth(m.texte, size) + 32));
  const xs = widths.map((_, i) => 4 + widths.slice(0, i).reduce((a, b) => a + b + gap, 0));
  const width = (xs.at(-1) ?? 0) + (widths.at(-1) ?? 0) + 4;
  const y = 110;
  const h = 62;
  const donneur = v.mots.findIndex((m) => m.role === "donneur");
  const center = (i: number) => (xs[i] ?? 0) + (widths[i] ?? 0) / 2;
  return (
    <Frame width={width} height={y + h + (v.trait ? 54 : 12)} label={describeVisual(v)}>
      {v.mots.map((m, i) => {
        if (m.role !== "receveur") return null;
        const xa = center(donneur);
        const xb = center(i);
        const peak = y - 30 - Math.min(60, Math.abs(xb - xa) / 3);
        return (
          <g key={`f${i}`}>
            <path d={`M${xa} ${y - 4} Q${(xa + xb) / 2} ${peak} ${xb} ${y - 4}`} fill="none" stroke={C.b} strokeWidth={3.5} />
            <path d={`M${xb} ${y - 4} l${xb > xa ? -11 : 11} -7 M${xb} ${y - 4} l${xb > xa ? -3 : 3} -13`} stroke={C.b} strokeWidth={3.5} strokeLinecap="round" />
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
        <text x={center(donneur)} y={y + h + 36} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.a}>
          {v.trait}
        </text>
      )}
    </Frame>
  );
}

/** Dessine un visuel validé (voir `parseVisual`). */
export function Visual({ spec }: { spec: VisualSpec }) {
  switch (spec.type) {
    case "cadres_dix":
      return <CadresDix v={spec} />;
    case "droite_numerique":
      return <DroiteNumerique v={spec} />;
    case "blocs_base10":
      return <BlocsBase10 v={spec} />;
    case "tableau_numeration":
      return <TableauNumeration v={spec} />;
    case "operation_posee":
      return <OperationPosee v={spec} />;
    case "disposition_rectangulaire":
      return <DispositionRectangulaire v={spec} />;
    case "fraction_forme":
      return <FractionForme v={spec} />;
    case "fraction_collection":
      return <FractionCollection v={spec} />;
    case "grille_cent":
      return <GrilleCent v={spec} />;
    case "suite":
      return <Suite v={spec} />;
    case "boites_classes":
      return <BoitesClasses v={spec} />;
    case "etiquette_mot":
      return <EtiquetteMot v={spec} />;
    case "mot_a_trous":
      return <MotATrous v={spec} />;
    case "tableau_conjugaison":
      return <TableauConjugaison v={spec} />;
    case "chaine_accords":
      return <ChaineAccords v={spec} />;
  }
}
