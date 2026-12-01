#!/usr/bin/env node
/**
 * Фальшивый `opensloper-cli` для тестов.
 *
 * Настоящий движок — GPL-3.0 и в монорепозиторий не попадает, поэтому тесты
 * работают с подставным исполняемым файлом: он читает наш файл мерок `.slm`
 * (и тем самым проверяет, что файл записан верно) и отвечает как движок.
 *
 * Режим задаётся переменной окружения `FAKE_OPENSLOPER_MODE`:
 *
 * - `ok` — проверка прошла, код выхода 0;
 * - `problems` — движок нашёл замечание, код выхода 1;
 * - `fail` — движок не смог прочитать файл, код выхода 2;
 * - `garbage` — в stdout не JSON;
 * - `hang` — процесс не отвечает (проверка таймаута).
 *
 * Дополнительно: `FAKE_OPENSLOPER_WAIST_SHIFT` — на сколько миллиметров сдвинуть
 * их талию (для проверки порогов расхождения), `FAKE_OPENSLOPER_SIDE` — длина
 * бокового шва в их расчёте.
 */

import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const mode = process.env.FAKE_OPENSLOPER_MODE ?? "ok";

/** Значение аргумента по имени. */
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

if (mode === "hang") {
  // Держим процесс живым: его должен убить таймаут.
  setInterval(() => {}, 1000);
} else if (mode === "fail") {
  process.stderr.write("opensloper: не удалось прочитать файл\n");
  process.exit(2);
} else if (mode === "garbage") {
  process.stdout.write("это не JSON\n");
  process.exit(0);
} else {
  const slmPath = argValue("-m");
  let measurements = [];
  if (slmPath) {
    try {
      const document = JSON.parse(readFileSync(slmPath, "utf8"));
      measurements = Array.isArray(document.measurements) ? document.measurements : [];
    } catch {
      measurements = [];
    }
  }

  const find = (key) => {
    const found = measurements.find((item) => item && item.key === key);
    return found && typeof found.value === "number" ? found.value : null;
  };

  const waist = find("waist_circumference") ?? find("waist");
  const shift = Number(process.env.FAKE_OPENSLOPER_WAIST_SHIFT ?? "0");
  const side = Number(process.env.FAKE_OPENSLOPER_SIDE ?? "0");

  const payload = {
    format: "check-result",
    version: 1,
    values: {
      waist: waist === null ? 0 : waist + shift,
      side,
    },
    problems:
      mode === "problems"
        ? [{ code: "MISSING_MEASUREMENT", message: "не хватает мерки для блока" }]
        : [],
  };

  process.stdout.write(JSON.stringify(payload));
  process.exit(mode === "problems" ? 1 : 0);
}
