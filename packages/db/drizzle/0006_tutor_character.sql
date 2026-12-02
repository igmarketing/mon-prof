CREATE TYPE "public"."tutor_character" AS ENUM('femme-tresse', 'femme-bandeau', 'femme-chignon', 'homme-boucles', 'homme-noeud', 'homme-barbe');--> statement-breakpoint
ALTER TABLE "children" ADD COLUMN "tutor_character" "tutor_character";--> statement-breakpoint
UPDATE "children" SET "tutor_character" = CASE "tutor_avatar" WHEN 'femme' THEN 'femme-tresse'::"tutor_character" ELSE 'homme-boucles'::"tutor_character" END;--> statement-breakpoint
ALTER TABLE "children" ALTER COLUMN "tutor_character" SET NOT NULL;
