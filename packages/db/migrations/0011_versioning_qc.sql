-- Версионирование выкроек и отчёт внешнего контролёра.
--
-- Три добавления, все — nullable и обратно совместимы:
--   patterns.recipe_version       — версия рецепта (semver) на момент сборки;
--   patterns.qc_report_opensloper — отчёт независимого движка (второе мнение);
--   pattern_versions.spec_snapshot — спецификация на момент этой версии.
--
-- Почему нужен снимок: `design_specs.spec` хранит текущее состояние и
-- перезаписывается, поэтому версию нельзя воспроизвести по нему. Снимок
-- делает каждую версию самодостаточной.

ALTER TABLE patterns ADD COLUMN IF NOT EXISTS recipe_version text;
--> statement-breakpoint
ALTER TABLE patterns ADD COLUMN IF NOT EXISTS qc_report_opensloper jsonb;
--> statement-breakpoint
ALTER TABLE pattern_versions ADD COLUMN IF NOT EXISTS spec_snapshot jsonb;
