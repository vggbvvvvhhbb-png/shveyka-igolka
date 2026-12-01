-- Ссылочная целостность прогонов и печати на выкройку.
--
-- Расширение без сжатия: старые таблицы и колонки остаются, ничего не
-- удаляется. Связи, которые некуда вести (выкройки ещё не было), гасятся в
-- NULL — выдумывать родство нельзя.
--
-- Порядок применения: сначала 0009_studio_patterns.sql (в ней появляются
-- таблицы `patterns`), потом эта.
--
-- Миграция идемпотентна: ограничения создаются только если их ещё нет.
-- Иначе повторный прогон `db:migrate` (или база, где ограничение завели
-- руками) упал бы с «constraint already exists».

-- 1) Осиротевшие ссылки гасим: выкройки, на которую ссылались, нет.
UPDATE agent_runs
   SET pattern_id = NULL
 WHERE pattern_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM patterns p WHERE p.id = agent_runs.pattern_id);

UPDATE print_jobs
   SET pattern_id = NULL
 WHERE pattern_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM patterns p WHERE p.id = print_jobs.pattern_id);

-- 2) Ограничения без полного скана под ACCESS EXCLUSIVE: NOT VALID, потом
--    VALIDATE (короткий блокирующий lock, SHARE UPDATE EXCLUSIVE).
--
--    Проверка существования идёт по имени ограничения в каталоге Postgres:
--    `conname` уникален в пределах схемы, поэтому проверка достаточна.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agent_runs_pattern_id_fkey'
  ) THEN
    ALTER TABLE agent_runs
      ADD CONSTRAINT agent_runs_pattern_id_fkey
      FOREIGN KEY (pattern_id) REFERENCES patterns(id) ON DELETE SET NULL NOT VALID;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE agent_runs VALIDATE CONSTRAINT agent_runs_pattern_id_fkey;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS agent_runs_pattern_id_idx ON agent_runs (pattern_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'print_jobs_pattern_id_fkey'
  ) THEN
    ALTER TABLE print_jobs
      ADD CONSTRAINT print_jobs_pattern_id_fkey
      FOREIGN KEY (pattern_id) REFERENCES patterns(id) ON DELETE SET NULL NOT VALID;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE print_jobs VALIDATE CONSTRAINT print_jobs_pattern_id_fkey;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS print_jobs_pattern_id_idx ON print_jobs (pattern_id);
