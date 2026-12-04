import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Пути реестра: где лежит корень репозитория и как читать сами реестры.
 *
 * Модуль отдельный от `registry.ts`, чтобы проверки (расхождение прозы и кода,
 * скан лицензий, измерение прозы) не зависели от него: иначе получился бы
 * круг — проверка импортирует проверяемый модуль.
 */

/**
 * Корень репозитория.
 *
 * Ищем вверх от рабочей папки папку, где лежат и `pnpm-workspace.yaml`, и
 * `registry/`: путь не должен зависеть от того, откуда запущен vitest.
 */
export function repoRoot(): string {
  let dir = process.cwd();
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml")) && existsSync(join(dir, "registry"))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir)
      throw new Error("Корень репозитория не найден: нет pnpm-workspace.yaml и registry/");
    dir = parent;
  }
}

/** Читает файл реестра как JSON. */
export function readRegistry<T>(relativePath: string): T {
  return JSON.parse(readFileSync(join(repoRoot(), "registry", relativePath), "utf8")) as T;
}
