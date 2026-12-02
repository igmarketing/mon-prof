CREATE TABLE "mastery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"child_id" uuid NOT NULL,
	"school_year_id" uuid NOT NULL,
	"objective_id" text NOT NULL,
	"due" timestamp with time zone NOT NULL,
	"stability" double precision NOT NULL,
	"difficulty" double precision NOT NULL,
	"state" smallint NOT NULL,
	"reps" integer NOT NULL,
	"lapses" integer NOT NULL,
	"last_review" timestamp with time zone,
	"last_review_day" date,
	"last_rating" smallint,
	"previous_stability" double precision,
	"attempts" integer NOT NULL,
	"successes" integer NOT NULL,
	"last_practiced_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "school_year_id" uuid;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "memory" jsonb;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "memory_retained_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "memory_attempts" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mastery" ADD CONSTRAINT "mastery_child_id_children_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."children"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mastery" ADD CONSTRAINT "mastery_school_year_id_school_years_id_fk" FOREIGN KEY ("school_year_id") REFERENCES "public"."school_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mastery_child_year_objective_idx" ON "mastery" USING btree ("child_id","school_year_id","objective_id");--> statement-breakpoint
CREATE INDEX "mastery_child_year_due_idx" ON "mastery" USING btree ("child_id","school_year_id","due");--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_school_year_id_school_years_id_fk" FOREIGN KEY ("school_year_id") REFERENCES "public"."school_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Exercices d'avant la phase 5 : rattachés à l'année scolaire active de l'enfant.
UPDATE "exercises" SET "school_year_id" = "school_years"."id" FROM "school_years" WHERE "school_years"."child_id" = "exercises"."child_id" AND "school_years"."active" = true AND "exercises"."school_year_id" IS NULL;
--> statement-breakpoint
-- Séances d'avant la phase 5 (essais du parent) : pas envoyées à la mémoire des enfants.
UPDATE "tutoring_sessions" SET "memory_retained_at" = now() WHERE "memory_retained_at" IS NULL;