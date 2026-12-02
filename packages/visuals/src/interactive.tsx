"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from "react";
import {
  blockItems,
  C,
  CLASS_LABELS,
  ClassBox,
  classBoxesLayout,
  collectionLayout,
  fractionParts,
  NumberLineAxis,
  PartShape,
  Shape,
  Visual,
  WordTag,
} from "./components";
import { describeManipulation } from "./describe";
import { formatNumber } from "./format";
import { figureFacts, QUAD_FRAME, quadPoints } from "./geometry";
import type { Manipulation, VisualSpec } from "./schema";

/**
 * Répondre en manipulant (phase 4, étape 4) : l'enfant colorie, place, construit, range ou
 * touche, puis appuie sur « OK ». Le composant envoie une réponse texte (« 3 », « 1 340 »,
 * « des, noirs », « Adjectif ») que le serveur vérifie comme les autres. Gros éléments
 * (48 px au moins), clavier possible partout, aucune réponse montrée.
 */

const MIN_TARGET = 48;

const buttonStyle = (variant: "plain" | "primary" = "plain", disabled = false): CSSProperties => ({
  minHeight: MIN_TARGET,
  minWidth: MIN_TARGET,
  padding: "0 16px",
  borderRadius: 14,
  border: "none",
  fontSize: 20,
  fontWeight: 600,
  fontFamily: "inherit",
  cursor: disabled ? "default" : "pointer",
  opacity: disabled ? 0.4 : 1,
  background: variant === "primary" ? C.a : "var(--bg, #f4f1ea)",
  color: variant === "primary" ? "#ffffff" : C.ink,
  boxShadow: "0 1px 2px rgba(0, 0, 0, 0.12)",
});

function Btn({
  children,
  onClick,
  disabled = false,
  variant = "plain",
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  variant?: "plain" | "primary";
  label?: string;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} style={buttonStyle(variant, disabled)}>
      {children}
    </button>
  );
}

const row: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 };
const column: CSSProperties = { display: "flex", flexDirection: "column", gap: 12, width: "100%" };
const svgStyle: CSSProperties = { width: "100%", height: "auto", maxHeight: "var(--visual-max-h, 320px)", fontFamily: "inherit" };

/** Élément SVG qu'on active au clic ou au clavier (Entrée, Espace). */
function pressable(onPress: () => void, disabled: boolean, extra: { role?: string; checked?: boolean; label: string }) {
  return {
    role: extra.role ?? "button",
    tabIndex: disabled ? -1 : 0,
    "aria-label": extra.label,
    ...(extra.checked !== undefined ? { "aria-checked": extra.checked } : {}),
    onClick: disabled ? undefined : onPress,
    onKeyDown: (e: KeyboardEvent) => {
      if (disabled || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      onPress();
    },
    style: { cursor: disabled ? "default" : "pointer", outlineOffset: 2 } as CSSProperties,
  };
}

function Controls({ onReset, onSubmit, canSubmit, disabled, children }: { onReset: () => void; onSubmit: () => void; canSubmit: boolean; disabled: boolean; children?: ReactNode }) {
  return (
    <div style={row}>
      {children}
      <Btn onClick={onReset} disabled={disabled}>
        Effacer
      </Btn>
      <Btn onClick={onSubmit} disabled={disabled || !canSubmit} variant="primary">
        OK
      </Btn>
    </div>
  );
}

// ------------------------------------------------------------------ colorier

function ColorShape({ v, disabled, onSubmit }: { v: Extract<VisualSpec, { type: "fraction_forme" }>; disabled: boolean; onSubmit: (value: string) => void }) {
  const [colored, setColored] = useState<ReadonlySet<number>>(new Set());
  const { width, height, shapes } = fractionParts(v.forme, v.parts);
  const toggle = (i: number) =>
    setColored((current) => {
      const next = new Set(current);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div style={column}>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Touche les parts pour les colorier." style={svgStyle}>
        {shapes.map((shape, i) => (
          <PartShape
            key={i}
            shape={shape}
            fill={colored.has(i) ? C.fill : C.paper}
            extra={pressable(() => toggle(i), disabled, { role: "checkbox", checked: colored.has(i), label: `Part ${i + 1}` })}
          />
        ))}
      </svg>
      <Controls onReset={() => setColored(new Set())} onSubmit={() => onSubmit(String(colored.size))} canSubmit={colored.size > 0} disabled={disabled} />
    </div>
  );
}

function ColorCollection({ v, disabled, onSubmit }: { v: Extract<VisualSpec, { type: "fraction_collection" }>; disabled: boolean; onSubmit: (value: string) => void }) {
  const [colored, setColored] = useState<ReadonlySet<number>>(new Set());
  const { width, height, at, s } = collectionLayout(v.total);
  const toggle = (i: number) =>
    setColored((current) => {
      const next = new Set(current);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div style={column}>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Touche les objets pour les colorier." style={svgStyle}>
        {Array.from({ length: v.total }, (_, i) => {
          const { x, y } = at(i);
          return (
            <g key={i} {...pressable(() => toggle(i), disabled, { role: "checkbox", checked: colored.has(i), label: `Objet ${i + 1}` })}>
              <rect x={x - s / 2 - 5} y={y - s / 2 - 5} width={s + 10} height={s + 10} fill="transparent" />
              <Shape kind={v.objet} x={x} y={y} s={s} fill={colored.has(i) ? C.b : C.paper} />
            </g>
          );
        })}
      </svg>
      <Controls onReset={() => setColored(new Set())} onSubmit={() => onSubmit(String(colored.size))} canSubmit={colored.size > 0} disabled={disabled} />
    </div>
  );
}

function ColorGrid({ disabled, onSubmit }: { disabled: boolean; onSubmit: (value: string) => void }) {
  const [count, setCount] = useState(0);
  const s = 26;
  const add = (delta: number) => setCount((c) => Math.max(0, Math.min(100, c + delta)));
  return (
    <div style={column}>
      <svg viewBox={`0 0 ${10 * s + 8} ${10 * s + 8}`} role="group" aria-label="Grille de cent cases : touche une case pour colorier jusqu'à elle." style={svgStyle}>
        {Array.from({ length: 100 }, (_, i) => (
          <rect
            key={i}
            x={4 + (i % 10) * s}
            y={4 + Math.floor(i / 10) * s}
            width={s}
            height={s}
            fill={i < count ? C.a : C.paper}
            stroke={C.line}
            strokeWidth={i % 10 === 0 ? 2 : 1}
            onClick={disabled ? undefined : () => setCount((c) => (c === i + 1 ? i : i + 1))}
            style={{ cursor: disabled ? "default" : "pointer" }}
          />
        ))}
        <rect x={4} y={4} width={10 * s} height={10 * s} fill="none" stroke={C.ink} strokeWidth={3} pointerEvents="none" />
      </svg>
      <Controls onReset={() => setCount(0)} onSubmit={() => onSubmit(String(count))} canSubmit={count > 0} disabled={disabled}>
        <Btn onClick={() => add(-10)} disabled={disabled} label="Enlever une rangée">
          −10
        </Btn>
        <Btn onClick={() => add(-1)} disabled={disabled} label="Enlever une case">
          −1
        </Btn>
        <Btn onClick={() => add(1)} disabled={disabled} label="Ajouter une case">
          +1
        </Btn>
        <Btn onClick={() => add(10)} disabled={disabled} label="Ajouter une rangée">
          +10
        </Btn>
      </Controls>
    </div>
  );
}

// ------------------------------------------------------------------ placer

function PlaceOnLine({ v, disabled, onSubmit }: { v: Extract<Manipulation, { kind: "placer" }>["visuel"]; disabled: boolean; onSubmit: (value: string) => void }) {
  const [index, setIndex] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const width = 680;
  const x0 = 30;
  const x1 = width - 30;
  const ticks = Math.round((v.max - v.min) / v.pas);
  const clamp = (i: number) => Math.max(0, Math.min(ticks, i));
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const ctm = svg.current?.getScreenCTM();
    if (disabled || ctm === null || ctm === undefined) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    setIndex(clamp(Math.round(((p.x - x0) / (x1 - x0)) * ticks)));
  };
  const valueOf = (i: number) => Math.round((v.min + i * v.pas) * 100) / 100;
  const x = index === null ? 0 : x0 + (index / ticks) * (x1 - x0);
  return (
    <div style={column}>
      <svg
        ref={svg}
        viewBox={`0 0 ${width} 170`}
        role="group"
        aria-label="Droite numérique : touche l'endroit où va le nombre, ou utilise les flèches."
        style={{ ...svgStyle, touchAction: "none", cursor: disabled ? "default" : "pointer" }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) pick(e);
        }}
      >
        <rect x={0} y={0} width={width} height={170} fill="transparent" />
        <NumberLineAxis v={v} />
        {index !== null && (
          <g style={{ transform: `translateX(${x}px)`, transition: "transform var(--visual-anim, 200ms) ease" }}>
            <circle cx={0} cy={115} r={12} fill={C.a} stroke={C.paper} strokeWidth={3} />
            <path d="M-14 60 L14 60 L0 84 Z" fill={C.a} />
          </g>
        )}
      </svg>
      <Controls
        onReset={() => setIndex(null)}
        onSubmit={() => index !== null && onSubmit(formatNumber(valueOf(index)))}
        canSubmit={index !== null}
        disabled={disabled}
      >
        <Btn onClick={() => setIndex((i) => clamp((i ?? Math.round(ticks / 2)) - 1))} disabled={disabled} label="Une graduation à gauche">
          ◀
        </Btn>
        <Btn onClick={() => setIndex((i) => clamp((i ?? Math.round(ticks / 2) - 1) + 1))} disabled={disabled} label="Une graduation à droite">
          ▶
        </Btn>
      </Controls>
    </div>
  );
}

// ------------------------------------------------------------------ construire

const BLOCKS = [
  { name: "Milliers", one: "gros cube", many: "gros cubes", max: 9 },
  { name: "Centaines", one: "plaque", many: "plaques", max: 19 },
  { name: "Dizaines", one: "bâtonnet", many: "bâtonnets", max: 19 },
  { name: "Unités", one: "petit cube", many: "petits cubes", max: 19 },
] as const;

/** Valeur des blocs (milliers, centaines, dizaines, unités). */
export function blocksValue(counts: readonly number[]): number {
  return (counts[0] ?? 0) * 1000 + (counts[1] ?? 0) * 100 + (counts[2] ?? 0) * 10 + (counts[3] ?? 0);
}

/** Échange 10 blocs d'une position contre 1 de la position à sa gauche (la valeur ne change pas). */
export function exchangeBlocks(counts: readonly number[], place: number): number[] {
  const next = [...counts];
  if (place < 1 || (next[place] ?? 0) < 10) return next;
  next[place] = (next[place] ?? 0) - 10;
  next[place - 1] = (next[place - 1] ?? 0) + 1;
  return next;
}

function BuildBlocks({ chiffres, disabled, onSubmit }: { chiffres: number; disabled: boolean; onSubmit: (value: string) => void }) {
  const [counts, setCounts] = useState<number[]>([0, 0, 0, 0]);
  const first = 4 - chiffres;
  const { items, width, height } = blockItems(counts);
  const change = (place: number, delta: number) =>
    setCounts((c) => c.map((n, i) => (i === place ? Math.max(0, Math.min(BLOCKS[i]?.max ?? 9, n + delta)) : n)));
  const label = counts
    .map((n, i) => (n > 0 ? `${n} ${n > 1 ? BLOCKS[i]?.many : BLOCKS[i]?.one}` : null))
    .filter((x) => x !== null)
    .join(", ");
  return (
    <div style={column}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label === "" ? "Aucun bloc" : `Blocs : ${label}`} style={{ ...svgStyle, maxHeight: 160 }}>
        {items}
      </svg>
      {BLOCKS.map((b, i) =>
        i < first ? null : (
          <div key={b.name} style={row}>
            <span style={{ minWidth: 190, fontSize: 20, color: C.soft }}>
              {b.name} ({b.many})
            </span>
            <Btn onClick={() => change(i, -1)} disabled={disabled || (counts[i] ?? 0) === 0} label={`Enlever un ${b.one}`}>
              −
            </Btn>
            <span style={{ minWidth: 36, textAlign: "center", fontSize: 24, fontWeight: 700 }} aria-live="polite">
              {counts[i]}
            </span>
            <Btn onClick={() => change(i, 1)} disabled={disabled || (counts[i] ?? 0) >= b.max} label={`Ajouter un ${b.one}`}>
              +
            </Btn>
            {i > first && (counts[i] ?? 0) >= 10 && (
              <Btn onClick={() => setCounts((c) => exchangeBlocks(c, i))} disabled={disabled}>
                Échanger 10 {b.many} contre 1 {BLOCKS[i - 1]?.one}
              </Btn>
            )}
          </div>
        ),
      )}
      <Controls onReset={() => setCounts([0, 0, 0, 0])} onSubmit={() => onSubmit(String(blocksValue(counts)))} canSubmit={blocksValue(counts) > 0} disabled={disabled} />
    </div>
  );
}

// ------------------------------------------------------------------ ranger

function SortWord({ mot, boites, disabled, onSubmit }: { mot: string; boites: Extract<Manipulation, { kind: "ranger" }>["boites"]; disabled: boolean; onSubmit: (value: string) => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const { width, height, box, top, xOf } = classBoxesLayout(mot, boites.length);
  if (chosen !== null) {
    return <Visual spec={{ type: "boites_classes", mot, boites, rangeDans: chosen }} />;
  }
  const choose = (i: number) => {
    setChosen(i);
    // Le mot glisse dans sa boîte, puis la réponse part.
    setTimeout(() => onSubmit(CLASS_LABELS[boites[i] ?? ""] ?? ""), 450);
  };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Range le mot « ${mot} » dans la bonne boîte.`} style={svgStyle}>
      <WordTag x={width / 2} y={50} text={mot} size={34} color={C.b} />
      {boites.map((b, i) => (
        <g key={b} {...pressable(() => choose(i), disabled, { label: `Boîte ${CLASS_LABELS[b] ?? b}` })}>
          <ClassBox x={xOf(i)} top={top} box={box} label={CLASS_LABELS[b] ?? b} filled={false} />
        </g>
      ))}
    </svg>
  );
}

// ------------------------------------------------------------------ toucher

function TapWords({ mots, donneur, disabled, onSubmit }: { mots: readonly string[]; donneur: number; disabled: boolean; onSubmit: (value: string) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div style={column}>
      <div style={row} role="group" aria-label="Touche les mots qui reçoivent l'accord.">
        {mots.map((m, i) => {
          const on = picked.has(i);
          const isNoun = i === donneur;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => toggle(i)}
              style={{
                ...buttonStyle("plain", disabled),
                minHeight: 64,
                fontSize: 30,
                background: isNoun ? "color-mix(in srgb, var(--primary, #3b7dd8) 15%, white)" : on ? "color-mix(in srgb, var(--almost, #e8833a) 18%, white)" : C.paper,
                border: `3px solid ${isNoun ? C.a : on ? C.b : "var(--line, #d9d4c7)"}`,
              }}
            >
              {m}
            </button>
          );
        })}
      </div>
      <Controls
        onReset={() => setPicked(new Set())}
        onSubmit={() => onSubmit(mots.filter((_, i) => picked.has(i)).join(", "))}
        canSubmit={picked.size > 0}
        disabled={disabled}
      />
    </div>
  );
}

// ------------------------------------------------------------------ toucher une figure

/**
 * Toucher des côtés ou des angles d'un quadrilatère. Chaque côté a une large zone invisible
 * (plus de 48 px une fois dessiné) ; un côté touché devient orange et épais. La réponse envoyée
 * est le nom des éléments touchés (« côté du haut, côté du bas »), vérifiée par le code.
 */
function TouchFigure({ m, disabled, onSubmit }: { m: Extract<Manipulation, { kind: "toucher_figure" }>; disabled: boolean; onSubmit: (value: string) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const { width, height } = QUAD_FRAME;
  const points = quadPoints(m.visuel.figure, m.visuel.variante);
  const facts = figureFacts(m.visuel.figure, m.visuel.variante);
  const labels = m.cible === "cotes" ? facts.sides : facts.angles;
  const at = (i: number) => points[((i % 4) + 4) % 4] ?? ([0, 0] as const);
  const cx = points.reduce((s, p) => s + p[0], 0) / 4;
  const cy = points.reduce((s, p) => s + p[1], 0) / 4;
  const toggle = (i: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div style={column}>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={m.cible === "cotes" ? "Touche les côtés de la figure." : "Touche les angles de la figure."} style={svgStyle}>
        <polygon points={points.map((p) => p.join(",")).join(" ")} fill={C.a} fillOpacity={0.08} stroke={C.ink} strokeWidth={5} strokeLinejoin="round" />
        {m.cible === "cotes"
          ? [0, 1, 2, 3].map((i) => {
              const a = at(i);
              const b = at(i + 1);
              const on = picked.has(i);
              // Zone de toucher raccourcie aux bouts : près d'un sommet, on ne touche pas le côté voisin.
              const ha = [a[0] + (b[0] - a[0]) * 0.14, a[1] + (b[1] - a[1]) * 0.14];
              const hb = [a[0] + (b[0] - a[0]) * 0.86, a[1] + (b[1] - a[1]) * 0.86];
              return (
                <g key={i} {...pressable(() => toggle(i), disabled, { role: "checkbox", checked: on, label: labels[i] ?? `Côté ${i + 1}` })}>
                  <line x1={ha[0]} y1={ha[1]} x2={hb[0]} y2={hb[1]} stroke="transparent" strokeWidth={46} />
                  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={on ? C.b : C.ink} strokeWidth={on ? 11 : 5} strokeLinecap="round" />
                </g>
              );
            })
          : [0, 1, 2, 3].map((i) => {
              const p = at(i);
              const on = picked.has(i);
              const u1 = [at(i - 1)[0] - p[0], at(i - 1)[1] - p[1]];
              const u2 = [at(i + 1)[0] - p[0], at(i + 1)[1] - p[1]];
              const l1 = Math.hypot(u1[0] ?? 0, u1[1] ?? 0) || 1;
              const l2 = Math.hypot(u2[0] ?? 0, u2[1] ?? 0) || 1;
              const r = 30;
              const a1 = [p[0] + ((u1[0] ?? 0) / l1) * r, p[1] + ((u1[1] ?? 0) / l1) * r];
              const a2 = [p[0] + ((u2[0] ?? 0) / l2) * r, p[1] + ((u2[1] ?? 0) / l2) * r];
              // Sens de l'arc (y vers le bas) : sens horaire si le 2e côté est « à droite » du 1er, pour rester centré au sommet.
              const sweep = (u1[0] ?? 0) * (u2[1] ?? 0) - (u1[1] ?? 0) * (u2[0] ?? 0) > 0 ? 1 : 0;
              const wedge = `M${p[0]} ${p[1]} L${a1[0]} ${a1[1]} A${r} ${r} 0 0 ${sweep} ${a2[0]} ${a2[1]} Z`;
              const toward = Math.hypot(cx - p[0], cy - p[1]) || 1;
              const hx = p[0] + ((cx - p[0]) / toward) * 16;
              const hy = p[1] + ((cy - p[1]) / toward) * 16;
              return (
                <g key={i} {...pressable(() => toggle(i), disabled, { role: "checkbox", checked: on, label: labels[i] ?? `Angle ${i + 1}` })}>
                  <circle cx={hx} cy={hy} r={32} fill="transparent" />
                  <path d={wedge} fill={on ? C.b : C.fill} fillOpacity={on ? 0.85 : 0.25} stroke={on ? C.b : C.soft} strokeWidth={2} strokeDasharray={on ? undefined : "4 4"} />
                  <circle cx={p[0]} cy={p[1]} r={on ? 8 : 5} fill={on ? C.b : C.ink} />
                </g>
              );
            })}
      </svg>
      <Controls
        onReset={() => setPicked(new Set())}
        onSubmit={() => onSubmit(labels.filter((_, i) => picked.has(i)).join(", "))}
        canSubmit={picked.size > 0}
        disabled={disabled}
      />
    </div>
  );
}

/** Ce que l'enfant manipule pour répondre (exercice en cours). */
export function Manipulate({ m, disabled, onSubmit }: { m: Manipulation; disabled: boolean; onSubmit: (value: string) => void }) {
  const content = (() => {
    switch (m.kind) {
      case "colorier":
        if (m.visuel.type === "grille_cent") return <ColorGrid disabled={disabled} onSubmit={onSubmit} />;
        if (m.visuel.type === "fraction_collection") return <ColorCollection v={m.visuel} disabled={disabled} onSubmit={onSubmit} />;
        return <ColorShape v={m.visuel} disabled={disabled} onSubmit={onSubmit} />;
      case "placer":
        return <PlaceOnLine v={m.visuel} disabled={disabled} onSubmit={onSubmit} />;
      case "construire":
        return <BuildBlocks chiffres={m.chiffres} disabled={disabled} onSubmit={onSubmit} />;
      case "ranger":
        return <SortWord mot={m.mot} boites={m.boites} disabled={disabled} onSubmit={onSubmit} />;
      case "toucher":
        return <TapWords mots={m.mots} donneur={m.donneur} disabled={disabled} onSubmit={onSubmit} />;
      case "toucher_figure":
        return <TouchFigure m={m} disabled={disabled} onSubmit={onSubmit} />;
    }
  })();
  return (
    <div style={column}>
      <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{describeManipulation(m)}</span>
      {content}
    </div>
  );
}
