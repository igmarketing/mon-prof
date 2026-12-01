CREATE TABLE "mini_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"child_id" uuid NOT NULL,
	"session_id" uuid,
	"exam_id" uuid,
	"objective_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"results" jsonb NOT NULL,
	"successes" smallint NOT NULL,
	"total" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mini_exams_successes_range" CHECK ("mini_exams"."successes" between 0 and "mini_exams"."total")
);
--> statement-breakpoint
ALTER TABLE "mini_exams" ADD CONSTRAINT "mini_exams_child_id_children_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."children"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mini_exams" ADD CONSTRAINT "mini_exams_session_id_tutoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."tutoring_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mini_exams" ADD CONSTRAINT "mini_exams_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mini_exams_child_created_idx" ON "mini_exams" USING btree ("child_id","created_at");