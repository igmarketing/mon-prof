CREATE TYPE "public"."school_note_kind" AS ENUM('en_classe', 'difficulte', 'facile');--> statement-breakpoint
CREATE TABLE "school_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"child_id" uuid NOT NULL,
	"school_year_id" uuid,
	"session_id" uuid,
	"kind" "school_note_kind" NOT NULL,
	"subject" "subject" NOT NULL,
	"theme_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"objective_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "school_notes" ADD CONSTRAINT "school_notes_child_id_children_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."children"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_notes" ADD CONSTRAINT "school_notes_school_year_id_school_years_id_fk" FOREIGN KEY ("school_year_id") REFERENCES "public"."school_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_notes" ADD CONSTRAINT "school_notes_session_id_tutoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."tutoring_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "school_notes_child_created_idx" ON "school_notes" USING btree ("child_id","created_at");