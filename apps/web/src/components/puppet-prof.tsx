"use client";

import type { TutorCharacter } from "@mon-prof/db/constants";
import { type CSSProperties, type Ref, useEffect, useRef, useState } from "react";
import { portraitFrame, SPRITES, type SpriteRegion, spriteUrl } from "@/lib/avatar/puppet/sprites";

/**
 * Le prof illustré (docs/voix-avatar.md) : le portrait, avec par-dessus chaque variante des
 * yeux et de la bouche, cachées. `PuppetStage` montre la bonne à chaque instant.
 * Le cadre (tête et épaules) remplit la zone, ancré en haut ; le fond prend la couleur du papier.
 */
export function PuppetProf({
  character,
  rootRef,
  className,
}: {
  character: TutorCharacter;
  rootRef?: Ref<HTMLDivElement>;
  className?: string;
}) {
  const sprites = SPRITES[character];
  const frame = portraitFrame(sprites);
  const boxRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; left: number; top: number } | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (box === null) return;
    const update = () => {
      const { width, height } = box.getBoundingClientRect();
      if (width === 0 || height === 0) return;
      const scale = Math.min(width / frame.w, height / frame.h);
      setFit({ scale, left: (width - frame.w * scale) / 2 - frame.x * scale, top: -frame.y * scale });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, [frame.w, frame.h, frame.x, frame.y]);

  const pct = (r: SpriteRegion): CSSProperties => ({
    position: "absolute",
    left: `${(r.x / sprites.width) * 100}%`,
    top: `${(r.y / sprites.height) * 100}%`,
    width: `${(r.w / sprites.width) * 100}%`,
    height: `${(r.h / sprites.height) * 100}%`,
  });
  const layer: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", visibility: "hidden" };

  return (
    <div
      ref={boxRef}
      className={className}
      style={{ position: "relative", overflow: "hidden", background: sprites.background }}
      data-puppet={character}
    >
      <div
        ref={rootRef}
        style={{
          position: "absolute",
          left: fit?.left ?? 0,
          top: fit?.top ?? 0,
          width: sprites.width * (fit?.scale ?? 0),
          height: sprites.height * (fit?.scale ?? 0),
          visibility: fit === null ? "hidden" : "visible",
        }}
      >
        <div
          data-motion=""
          style={{
            position: "absolute",
            inset: 0,
            transformOrigin: `50% ${((frame.y + frame.h) / sprites.height) * 100}%`,
            willChange: "transform",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- couches superposées, pas d'optimisation voulue */}
          <img src={spriteUrl(character, "base")} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
          <div style={pct(sprites.yeux)}>
            {sprites.yeux.variants.map((v) => (
              // eslint-disable-next-line @next/next/no-img-element -- variante cachée, montrée par PuppetStage
              <img key={v} data-eye={v} src={spriteUrl(character, `yeux-${v}`)} alt="" draggable={false} style={layer} />
            ))}
          </div>
          <div style={pct(sprites.bouche)}>
            {sprites.bouche.variants.map((v) => (
              // eslint-disable-next-line @next/next/no-img-element -- variante cachée, montrée par PuppetStage
              <img key={v} data-mouth={v} src={spriteUrl(character, `bouche-${v}`)} alt="" draggable={false} style={layer} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Portrait fixe (tête et épaules), pour choisir son prof ou l'afficher dans une liste. */
export function PuppetPortrait({ character, className }: { character: TutorCharacter; className?: string }) {
  const sprites = SPRITES[character];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- petite image statique du dossier public
    <img
      src={spriteUrl(character, "base")}
      alt=""
      draggable={false}
      className={className}
      style={{ objectFit: "cover", objectPosition: "50% 0%", background: sprites.background }}
    />
  );
}
