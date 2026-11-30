CREATE TABLE IF NOT EXISTS "design_specs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_key" text NOT NULL,
	"garment" text NOT NULL,
	"spec" jsonb NOT NULL,
	"measurements" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "design_specs_user_key_idx" ON "design_specs" USING btree ("user_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "design_specs_created_at_idx" ON "design_specs" USING btree ("created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "patterns" (
	"id" text PRIMARY KEY NOT NULL,
	"spec_id" text NOT NULL,
	"measurement_set_id" text,
	"recipe" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"qc" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patterns_spec_id_idx" ON "patterns" USING btree ("spec_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patterns_created_at_idx" ON "patterns" USING btree ("created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pattern_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"pattern_id" text NOT NULL,
	"version" integer NOT NULL,
	"pieces" jsonb NOT NULL,
	"svg" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pattern_versions_pattern_id_idx" ON "pattern_versions" USING btree ("pattern_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pattern_versions_pattern_version_idx" ON "pattern_versions" USING btree ("pattern_id","version");--> statement-breakpoint
ALTER TABLE "print_jobs" ADD COLUMN IF NOT EXISTS "pattern_id" text;--> statement-breakpoint
ALTER TABLE "print_jobs" ADD COLUMN IF NOT EXISTS "format" text;
