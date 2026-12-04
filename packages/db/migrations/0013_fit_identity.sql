-- Анонимный субъект (A12, §10.10).
--
-- Схема `fit` отделена от `public`: в ней то, что относится к фигуре человека,
-- а не к каталогу. Записывается только анонимный идентификатор — ни имени,
-- ни мерок: по нему можно различать людей, гасить квоты и удалять данные по
-- запросу субъекта.
--
-- Миграция идемпотентна: на живой базе часть миграций уже развёрнута, и
-- повторный прогон не должен падать.

CREATE SCHEMA IF NOT EXISTS "fit";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fit"."identity" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text DEFAULT 'web' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fit_identity_last_seen_idx" ON "fit"."identity" USING btree ("last_seen_at");
