CREATE TYPE "public"."ai_task" AS ENUM('conversation', 'generation', 'correction', 'bilan');--> statement-breakpoint
CREATE TYPE "public"."child_sex" AS ENUM('female', 'male');--> statement-breakpoint
CREATE TYPE "public"."tutor_avatar" AS ENUM('femme', 'homme');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'parent');--> statement-breakpoint
CREATE TABLE "ai_task_settings" (
	"task" "ai_task" PRIMARY KEY NOT NULL,
	"model" text,
	"effort" text NOT NULL,
	"fast" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"parent_verified_at" timestamp with time zone,
	"active_child_id" uuid
);
--> statement-breakpoint
CREATE TABLE "children" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" text NOT NULL,
	"sex" "child_sex" NOT NULL,
	"birth_date" date NOT NULL,
	"repeated_grades" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"adhd" boolean DEFAULT true NOT NULL,
	"session_minutes" smallint DEFAULT 20 NOT NULL,
	"break_every_minutes" smallint DEFAULT 8 NOT NULL,
	"helps" text,
	"discourages" text,
	"interests" text,
	"tutor_avatar" "tutor_avatar" NOT NULL,
	"tutor_name" text NOT NULL,
	"pin_hash" text,
	"preferences" jsonb DEFAULT '{"calmMode":false,"voiceSpeed":"normal","textSize":"normal","wideLetterSpacing":false}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "children_session_minutes_range" CHECK ("children"."session_minutes" between 10 and 60),
	CONSTRAINT "children_break_every_range" CHECK ("children"."break_every_minutes" between 3 and 30)
);
--> statement-breakpoint
CREATE TABLE "install_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_years" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"child_id" uuid NOT NULL,
	"grade" smallint NOT NULL,
	"label" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"curriculum_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_years_grade_range" CHECK ("school_years"."grade" between 1 and 6),
	CONSTRAINT "school_years_label_format" CHECK ("school_years"."label" ~ '^[0-9]{4}-[0-9]{4}$')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'parent' NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"password_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_username_lowercase" CHECK ("users"."username" = lower("users"."username"))
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_active_child_id_children_id_fk" FOREIGN KEY ("active_child_id") REFERENCES "public"."children"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_years" ADD CONSTRAINT "school_years_child_id_children_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."children"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "school_years_child_label_idx" ON "school_years" USING btree ("child_id","label");--> statement-breakpoint
CREATE UNIQUE INDEX "school_years_one_active_idx" ON "school_years" USING btree ("child_id") WHERE "school_years"."active";