CREATE TABLE IF NOT EXISTS "agent_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"garment" text NOT NULL,
	"pattern_id" text,
	"status" text NOT NULL,
	"trace" jsonb NOT NULL,
	"model" text,
	"usage" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "profile" jsonb;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_runs_created_at_idx" ON "agent_runs" USING btree ("created_at");