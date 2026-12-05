-- Журнал примерки макета (§8.5 конституции V5.1).
--
-- Зачем: макет — единственный судья «село/не село», и его вывод нельзя
-- выбросить. Из записей журнала потом собирается профиль посадки, поэтому
-- журнал устроен как append-only лог: записи добавляются и не перезаписываются,
-- а свод по журналу считается на лету — иначе свод рано или поздно разойдётся
-- с записями.
--
-- Почему схема `fit`, а не `public`: в ней то, что относится к фигуре человека
-- и его изделию, а не к каталогу (та же мысль, что в 0013_fit_identity.sql).
--
-- Что такое `delta`: структурированная дельта программы — «ручка → новое
-- значение», в том же формате, что у события `fit-delta` лога намерений (§Б.1).
-- Это не свободный текст: из дельты собирается профиль посадки, поэтому она
-- лежит числами.
--
-- Почему `subject_id`: журнал макета — запись о фигуре конкретного человека.
-- Без привязки к анонимному субъекту все посетители сайта делили бы один
-- журнал, а удалить записи по запросу человека было бы нельзя (§10.10).
--
-- Миграция идемпотентна: на живой базе часть миграций уже развёрнута, и
-- повторный прогон не должен падать.

CREATE SCHEMA IF NOT EXISTS "fit";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fit"."mockup_events" (
	"id" text PRIMARY KEY NOT NULL,
	"design_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"stage" text NOT NULL,
	"verdict" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"measured" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"delta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"photo_ref" text,
	"actor" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mockup_events_design_idx" ON "fit"."mockup_events" USING btree ("design_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mockup_events_subject_idx" ON "fit"."mockup_events" USING btree ("subject_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mockup_events_created_idx" ON "fit"."mockup_events" USING btree ("created_at");
