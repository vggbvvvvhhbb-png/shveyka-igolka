import type { Point, Segment } from "@shveyka/core/pattern/contracts";

/**
 * Вылеты туда-обратно: отрезок, который сразу возвращается обратно.
 *
 * Проблема, которую модуль решает. FreeSewing собирает контур детали
 * склейкой путей (`Path.join`), и склейка умеет возвращаться в начало
 * склеиваемого пути: если конец первого пути не совпадает с началом второго,
 * `join` дорисовывает отрезок назад. У велосипедных брюк Cornelius так
 * получается летка переда: контур идёт `pW → flyTop`, а потом `flyTop → pW →
 * flyTop` — и «лишние» 41,5 мм уезжают в длину любого ребра, которое
 * объявлено рядом с леткой (замерено 06.12.2026 на FreeSewing 4.10.2).
 *
 * Такой вылет не имеет площади: это одна и та же линия, пройденная туда и
 * обратно. Форма детали от него не меняется — меняется только длина контура
 * и то, как разрезаются рёбра. Поэтому вылет убирается: контур остаётся
 * той же формой, но без двусторонней линии, которая рисуется поверх
 * линии шва и сбивает измерение.
 *
 * Что убирать нельзя: настоящий выступ (язычок, карман) идёт по другой
 * линии и площадь имеет, поэтому убирается только строгое совпадение:
 * следующий отрезок — тот же самый, пройденный наоборот.
 */

/** Допуск совпадения концов отрезка, миллиметры. */
export const SPUR_TOLERANCE_MM = 0.05;

/** Отрезок — прямая линия. */
function isLine(segment: Segment): segment is { kind: "line"; a: Point; b: Point; name?: string } {
  return segment.kind === "line";
}

/** Совпадают ли точки. */
function samePoint(a: Point, b: Point): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= SPUR_TOLERANCE_MM;
}

/**
 * Убирает вылеты туда-обратно из набора сегментов.
 *
 * Функция не меняет форму контура: убираются только пары отрезков, которые
 * проходят по одной и той же линии в обе стороны. Порядок остальных
 * отрезков сохраняется.
 */
export function dropSpurs(segments: Segment[]): Segment[] {
  const result: Segment[] = [];
  let index = 0;

  while (index < segments.length) {
    const current = segments[index];
    const next = segments[index + 1];
    const isSpur =
      current !== undefined &&
      next !== undefined &&
      isLine(current) &&
      isLine(next) &&
      samePoint(next.b, current.a) &&
      samePoint(next.a, current.b);

    if (isSpur && current !== undefined && next !== undefined) {
      // Вылет убран целиком: и выход, и обратный ход.
      index += 2;
      continue;
    }
    if (current !== undefined) result.push(current);
    index += 1;
  }

  return result;
}
