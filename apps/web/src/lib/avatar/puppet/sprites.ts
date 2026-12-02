import { TUTOR_CHARACTERS, type TutorCharacter } from "@mon-prof/db/constants";
import { z } from "zod";
import raw from "./sprites.json";
import { EYE_VARIANTS, MOUTH_VARIANTS } from "./expressions";

/**
 * Morceaux de chaque prof illustré, produits par `tools/avatars/process_sprites.py` :
 * portrait de base et boîtes (en pixels du portrait) des yeux et de la bouche, avec leurs
 * variantes. Les images sont dans `public/avatars/<prof>/`.
 */

const regionSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  variants: z.array(z.string()),
});

const spritesSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  background: z.string().regex(/^#[0-9a-f]{6}$/),
  yeux: regionSchema.extend({ variants: z.array(z.enum(EYE_VARIANTS)) }),
  bouche: regionSchema.extend({ variants: z.array(z.enum(MOUTH_VARIANTS)) }),
});

export type CharacterSprites = z.infer<typeof spritesSchema>;
export type SpriteRegion = z.infer<typeof regionSchema>;

export const SPRITES: Record<TutorCharacter, CharacterSprites> = z
  .record(z.enum(TUTOR_CHARACTERS), spritesSchema)
  .parse(raw);

/** Version des images (à changer quand on les régénère : le navigateur les garde en cache). */
export const SPRITES_VERSION = "1";

export function spriteUrl(character: TutorCharacter, file: string): string {
  return `/avatars/${character}/${file}.webp?v=${SPRITES_VERSION}`;
}

/**
 * Cadre à montrer : du haut de l'image jusqu'au haut de la poitrine, centré sur le visage,
 * les bords du papier coupés (la tête bien visible). En pixels du portrait.
 */
export function portraitFrame(s: CharacterSprites): { x: number; y: number; w: number; h: number } {
  const bottom = Math.min(s.height, s.bouche.y + s.bouche.h + Math.round(s.height * 0.22));
  const w = Math.round(s.width * 0.78);
  const face = s.yeux.x + s.yeux.w / 2;
  const x = Math.max(0, Math.min(s.width - w, Math.round(face - w / 2)));
  return { x, y: 0, w, h: bottom };
}
