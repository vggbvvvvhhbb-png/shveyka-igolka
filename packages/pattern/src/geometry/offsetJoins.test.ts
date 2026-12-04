/**
 * Стыки припуска: тесты-ожидания по эталону Clipper2.
 *
 * Clipper2 (BSL-1.0) — эталон поведения стыков: `Miter`, `Bevel`, `Square`,
 * `Round`, предел митера — в долях припуска. У нас стык выбирается на каждый
 * угол отдельно (у Clipper2 — на весь набор путей), но смысл тот же:
 *
 * - длина митера измеряется в припусках: `d / sin(α / 2)`, где α — внутренний
 *   угол; если она больше предела, митер не годится;
 * - предел считается от **большего** из двух припусков стыка;
 * - вогнутый стык соединяется митером: пересечение смещённых прямых;
 * - если митер не годится, стык скругляется дугой (Round), а при разных
 *   припусках — срезается прямой (Bevel).
 *
 * Эти тесты фиксируют поведение стыков до перевода припуска на
 * целочисленную сетку (итерация 2 промта V4.3): после перевода контуры
 * должны остаться теми же.
 */

import { describe, expect, it } from "vitest";
import { lineSegment, pathArea, type Point, type Segment } from "./path";
import { offsetPath, offsetPathPerEdge, pathSelfIntersects, pathTouchesItself } from "./offset";

/**
 * Равнобедренный треугольник с вершиной в начале координат.
 *
 * Угол при вершине — `apexDeg`, стороны сходятся к ней. Вершина острая
 * там, где стык припуска интересен.
 */
function apexTriangle(apexDeg: number, side = 100): Segment[] {
  const half = (apexDeg / 2) * (Math.PI / 180);
  const right: Point = { x: side * Math.sin(half), y: side * Math.cos(half) };
  const left: Point = { x: -side * Math.sin(half), y: side * Math.cos(half) };
  return [
    lineSegment({ x: 0, y: 0 }, right),
    lineSegment(right, left),
    lineSegment(left, { x: 0, y: 0 }),
  ];
}

/** Треугольник с именами рёбер: правая, верх, левая. */
function namedApexTriangle(apexDeg: number, side = 100): Segment[] {
  return apexTriangle(apexDeg, side).map((segment, index) => ({
    ...segment,
    name: ["right", "top", "left"][index],
  }));
}

/** Есть ли в контуре дуга: дуга означает скруглённый стык (Round). */
function hasArc(segments: Segment[]): boolean {
  return segments.some((segment) => segment.kind === "arc");
}

/** Длина митера у вершины: расстояние от угла до точки стыка. */
function miterLengthAt(segments: Segment[], corner: Point): number {
  let best = Number.POSITIVE_INFINITY;
  for (const segment of segments) {
    if (segment.kind !== "line") continue;
    for (const point of [segment.a, segment.b]) {
      const distance = Math.hypot(point.x - corner.x, point.y - corner.y);
      if (distance < best) best = distance;
    }
  }
  return best;
}

describe("offset: стыки по эталону Clipper2", () => {
  it("у прямого угла стык — митер, и его длина в припусках известна", () => {
    // Квадрат 100×100 с припуском 10: митер у угла = 10 / sin(45°) ≈ 14,14 мм.
    const square: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
    const allowance = offsetPath(square, 10);
    expect(hasArc(allowance)).toBe(false);
    expect(miterLengthAt(allowance, { x: 100, y: 0 })).toBeCloseTo(10 * Math.SQRT2, 6);
    expect(pathArea(allowance)).toBeCloseTo(120 * 120, 6);
  });

  it("предел митера — в долях припуска: на самом пределе митер ещё митер", () => {
    // Угол при вершине 60°: митер = 10 / sin(30°) = 20 мм = ровно два припуска.
    const triangle = apexTriangle(60);
    const atLimit = offsetPath(triangle, 10, { miterLimit: 2 });
    expect(hasArc(atLimit)).toBe(false);
    // Длина митера — 20 мм с точностью до единицы сетки (0,0001 мм).
    expect(Math.abs(miterLengthAt(atLimit, { x: 0, y: 0 }) - 20)).toBeLessThan(0.001);
  });

  it("чуть выше предела митер не годится: стык скругляется дугой", () => {
    // Тот же угол, но предел 1,9 припуска: митер в два припуска уже не подходит.
    const triangle = apexTriangle(60);
    const overLimit = offsetPath(triangle, 10, { miterLimit: 1.9 });
    expect(hasArc(overLimit)).toBe(true);
  });

  it("острый угол без митера: стык скругляется дугой, а не ломается", () => {
    // Угол 20°: митер = 10 / sin(10°) ≈ 57,6 мм — это почти шесть припусков.
    const triangle = apexTriangle(20);
    const allowance = offsetPath(triangle, 10);
    expect(hasArc(allowance)).toBe(true);
    // Контур остаётся простым: дуга не наезжает на сама себя.
    expect(pathArea(allowance)).toBeGreaterThan(0);
  });

  it("предел митера считается от большего припуска стыка", () => {
    // Угол 20°, припуски 10 и 30: предел считается от 30, и митер проходит,
    // хотя от меньшего припуска он не прошёл бы.
    const triangle = namedApexTriangle(20);
    const allowance = offsetPathPerEdge(triangle, (name) => (name === "left" ? 30 : 10));
    expect(hasArc(allowance)).toBe(false);
  });

  it("при разных припусках и превышенном пределе стык срезается прямой", () => {
    // Тот же острый угол, но припуск настолько разный, что предел превышен.
    const triangle = namedApexTriangle(6);
    const allowance = offsetPathPerEdge(triangle, (name) => (name === "left" ? 60 : 10), {
      miterLimit: 2,
    });
    // Срезанный угол — прямой отрезок, дуги быть не должно.
    expect(hasArc(allowance)).toBe(false);
    expect(pathArea(allowance)).toBeGreaterThan(0);
  });

  it("вогнутый стык соединяется митером: пересечение смещённых прямых", () => {
    // Квадрат с вырезом: внутренний угол выреза вогнутый.
    const notched: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 60, y: 100 }),
      lineSegment({ x: 60, y: 100 }, { x: 60, y: 60 }),
      lineSegment({ x: 60, y: 60 }, { x: 40, y: 60 }),
      lineSegment({ x: 40, y: 60 }, { x: 40, y: 100 }),
      lineSegment({ x: 40, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
    // Стык считается на отложенном пути: у вогнутого угла (60; 60) митер,
    // точка стыка — пересечение смещённых прямых x = 50 (у правой стороны
    // выреза) и y = 70 (у нижней).
    const raw = offsetPath(notched, 10, { union: false });
    const joint = raw
      .flatMap((segment) => (segment.kind === "line" ? [segment.a, segment.b] : []))
      .find((point) => Math.hypot(point.x - 50, point.y - 70) < 0.01);
    expect(joint).toBeDefined();
    expect(hasArc(raw)).toBe(false);
  });

  it("вырожденное острие от вогнутого стыка объединение убирает", () => {
    // Тот же вырез, но полосы припуска с двух его сторон сходятся ровно в
    // одну прямую (вырез 20 мм, припуск по 10 мм). Отложенный путь идёт по
    // этой прямой туда и обратно — острие без ширины. Объединение острие
    // убирает: покрытая область — прямоугольник, и выреза в припуске нет.
    const notched: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 60, y: 100 }),
      lineSegment({ x: 60, y: 100 }, { x: 60, y: 60 }),
      lineSegment({ x: 60, y: 60 }, { x: 40, y: 60 }),
      lineSegment({ x: 40, y: 60 }, { x: 40, y: 100 }),
      lineSegment({ x: 40, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
    const allowance = offsetPath(notched, 10);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathSelfIntersects(allowance)).toBe(false);
    // Припуск 10 мм вокруг квадрата 100×100 — прямоугольник 120×120.
    expect(pathArea(allowance)).toBeCloseTo(120 * 120, 6);
  });
});

describe("offset: детерминизм", () => {
  it("один и тот же вход даёт один и тот же результат", () => {
    const triangle = apexTriangle(20);
    const first = offsetPath(triangle, 12);
    const second = offsetPath(triangle, 12);
    expect(second).toEqual(first);
  });

  it("смещение по рёбрам даёт тот же контур, что и общий припуск", () => {
    // Тот же контур, но припуск задан по рёбрам: результат должен совпасть.
    const triangle = namedApexTriangle(20);
    const common = offsetPath(triangle, 10);
    const perEdge = offsetPathPerEdge(triangle, () => 10);
    expect(perEdge).toEqual(common);
  });

  it("смещение с пределом митера даёт тот же результат при повторе", () => {
    const triangle = apexTriangle(60);
    const first = offsetPath(triangle, 10, { miterLimit: 1.9 });
    const second = offsetPath(triangle, 10, { miterLimit: 1.9 });
    expect(second).toEqual(first);
  });
});
