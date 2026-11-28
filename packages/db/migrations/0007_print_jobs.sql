CREATE TABLE IF NOT EXISTS "print_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_key" text NOT NULL,
	"garment" text NOT NULL,
	"spec" jsonb NOT NULL,
	"measurements" jsonb NOT NULL,
	"pages" integer,
	"pdf_path" text,
	"status" text DEFAULT 'issued' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "print_jobs_created_at_idx" ON "print_jobs" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "print_jobs_user_key_idx" ON "print_jobs" USING btree ("user_key");
