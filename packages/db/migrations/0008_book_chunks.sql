CREATE TABLE IF NOT EXISTS "book_chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"book" text NOT NULL,
	"page" integer NOT NULL,
	"chapter" text,
	"text" text NOT NULL,
	"norm" text NOT NULL,
	"tri" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "book_chunks_tri_idx" ON "book_chunks" USING gin ("tri");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "book_chunks_book_page_idx" ON "book_chunks" USING btree ("book","page");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "book_chunks_book_idx" ON "book_chunks" USING btree ("book");
