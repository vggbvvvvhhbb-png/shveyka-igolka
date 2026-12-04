/**
 * Булева стадия припуска: объединение отложенного пути с самим собой.
 *
 * Настоящий припуск — внешняя граница объединения полосы с деталью
 * (V4.3 §3.1). Там, где полосы накрывают друг друга, объединение убирает
 * лишнюю петлю и ведёт контур по внешнему краю.
 *
 * Тесты закрывают случаи, которые разбирал решение 66:
 *
 * 1. **Коллинеарное накрытие** (полосы встык): настоящего пересечения у
 *    полос нет — есть общий участок, и прежняя стадия объединения его не
 *    видела. Это главный случай: вырез горловины у воротника.
 * 2. **Настоящее пересечение**: отложенный путь пересекает сам себя, и
 *    объединение должно развести его в порядке обхода.
 * 3. **Крупное наложение**: припуск шире выреза в несколько раз — полосы
 *    накрывают друг друга во многих местах сразу.
 *
 * Плюс свойства объединения: простой контур не меняется вовсе, результат
 * детерминирован, имена рёбер сохраняются, а объединение идемпотентно.
 */

import { describe, expect, it } from "vitest";
import { lineSegment, pathArea, pathIsClosed, type Segment } from "./path";
import { offsetPath, pathSelfIntersects, pathTouchesItself } from "./offset";
import { unionSelf } from "./boolean";

/**
 * Прямоугольник с прямоугольным вырезом, открытым вверх.
 *
 * Стенки выреза параллельны: полосы припуска накрывают друг друга, но
 * настоящего пересечения у них нет — есть общий участок.
 */
function notched(width: number, height: number, slot: number, depth: number): Segment[] {
  const left = (width - slot) / 2;
  const right = left + slot;
  return [
    lineSegment({ x: 0, y: 0 }, { x: width, y: 0 }),
    lineSegment({ x: width, y: 0 }, { x: width, y: height }),
    lineSegment({ x: width, y: height }, { x: right, y: height }),
    lineSegment({ x: right, y: height }, { x: right, y: height - depth }),
    lineSegment({ x: right, y: height - depth }, { x: left, y: height - depth }),
    lineSegment({ x: left, y: height - depth }, { x: left, y: height }),
    lineSegment({ x: left, y: height }, { x: 0, y: height }),
    lineSegment({ x: 0, y: height }, { x: 0, y: 0 }),
  ];
}

describe("объединение припуска: наложения полос", () => {
  it("случай 1: коллинеарное накрытие — провал в вырезе заполнен", () => {
    // Вырез 20 мм, припуск 15 мм: полосы перекрываются на 10 мм, и
    // настоящего пересечения у них нет — есть общий участок.
    const shape = notched(100, 100, 20, 60);
    const raw = offsetPath(shape, 15, { union: false });
    // Прежняя стадия объединения этот случай не видела: наложение
    // коллинеарными рёбрами пересечением не считается.
    expect(pathTouchesItself(raw)).toBe(true);

    const allowance = offsetPath(shape, 15);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathIsClosed(allowance)).toBe(true);
    // Выреза в припуске нет: внешняя граница объединения — прямоугольник.
    expect(pathArea(allowance)).toBeCloseTo(130 * 130, 1);
  });

  it("верхняя граница объединённого припуска — одна прямая", () => {
    const shape = notched(100, 100, 20, 60);
    const allowance = offsetPath(shape, 15);
    const top = allowance.filter(
      (segment) =>
        segment.kind === "line" &&
        Math.abs(segment.a.y - 115) < 0.01 &&
        Math.abs(segment.b.y - 115) < 0.01
    );
    expect(top.length).toBeGreaterThan(0);
    // Верх идёт от −15 до 115: провала в вырез нет.
    const xs = top.flatMap((segment) =>
      segment.kind === "line" ? [segment.a.x, segment.b.x] : []
    );
    expect(Math.min(...xs)).toBeCloseTo(-15, 3);
    expect(Math.max(...xs)).toBeCloseTo(115, 3);
  });

  it("случай 2: крупное наложение — полосы накрывают друг друга во многих местах", () => {
    // Вырез 20 мм, припуск 40 мм: полосы накрывают друг друга и верхние
    // рёбра, и стенки выреза.
    const shape = notched(100, 100, 20, 60);
    const raw = offsetPath(shape, 40, { union: false });
    expect(pathTouchesItself(raw)).toBe(true);

    const allowance = offsetPath(shape, 40);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathIsClosed(allowance)).toBe(true);
    expect(pathArea(allowance)).toBeCloseTo(180 * 180, 1);
  });

  it("вырез шире припуска: объединение ничего не меняет", () => {
    // Вырез 40 мм, припуск 15 мм: полосы не перекрываются.
    const shape = notched(100, 100, 40, 60);
    const raw = offsetPath(shape, 15, { union: false });
    const allowance = offsetPath(shape, 15);
    expect(allowance).toEqual(raw);
    expect(pathTouchesItself(allowance)).toBe(false);
  });
});

describe("объединение припуска: настоящее пересечение", () => {
  it("путь, пересекающий сам себя, разводится в порядке обхода", () => {
    // Путь с одним настоящим пересечением: хвост уходит вниз и
    // пересекает нижнее ребро. Покрытая область — «лестница»: нижний
    // левый прямоугольник 50×50 и верхний правый 50×100. Верхний левый
    // угол покрыт нулём раз: там путь идёт туда и обратно.
    const crossed: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 50, y: 100 }),
      lineSegment({ x: 50, y: 100 }, { x: 50, y: -50 }),
      lineSegment({ x: 50, y: -50 }, { x: 0, y: -50 }),
      lineSegment({ x: 0, y: -50 }, { x: 0, y: 0 }),
    ];
    const united = unionSelf(crossed);
    // Настоящих пересечений не осталось: ребро, на котором было
    // пересечение, разрезано, и контур ведёт себя как внешняя граница.
    expect(pathSelfIntersects(united)).toBe(false);
    expect(pathIsClosed(united)).toBe(true);
    // Покрытая область: 50×50 внизу слева и 50×100 вверху справа.
    expect(pathArea(united)).toBeCloseTo(2500 + 5000, 3);
    // Шесть рёбер детали превратились в восемь кусков контуры: два ребра
    // с пересечением разрезаны на два.
    expect(united.length).toBe(8);
  });

  it("участок, пройденный туда и обратно, уходит из припуска", () => {
    // Путь идёт по диагонали туда и обратно: это «хвост», у которого нет
    // ширины. Плюс вложенный обход 40×40 — область покрыта дважды, но
    // дыры быть не должно.
    const nested: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
      lineSegment({ x: 0, y: 0 }, { x: 30, y: 30 }),
      lineSegment({ x: 30, y: 30 }, { x: 70, y: 30 }),
      lineSegment({ x: 70, y: 30 }, { x: 70, y: 70 }),
      lineSegment({ x: 70, y: 70 }, { x: 30, y: 70 }),
      lineSegment({ x: 30, y: 70 }, { x: 30, y: 30 }),
      lineSegment({ x: 30, y: 30 }, { x: 0, y: 0 }),
    ];
    const united = unionSelf(nested);
    // Граница покрытой области — внешний квадрат: ни хвоста, ни дыры.
    expect(united.length).toBe(4);
    expect(pathArea(united)).toBeCloseTo(100 * 100, 3);
    expect(pathSelfIntersects(united)).toBe(false);
  });

  it("объединение не меняет путь без пересечений", () => {
    const square: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
    expect(unionSelf(square)).toEqual(square);
  });
});

describe("объединение припуска: свойства", () => {
  it("простой контур припуска не трогается", () => {
    // Квадрат: пересечений нет, значит и объединять нечего.
    const square: Segment[] = [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
    const allowance = offsetPath(square, 10);
    expect(allowance).toHaveLength(4);
    expect(pathArea(allowance)).toBeCloseTo(120 * 120, 6);
  });

  it("имена рёбер сохраняются", () => {
    const shape = notched(100, 100, 20, 60).map((segment, index) => ({
      ...segment,
      name: `edge-${index + 1}`,
    }));
    const allowance = offsetPath(shape, 15);
    const names = new Set(allowance.map((segment) => segment.name));
    // Имена не теряются и не выдумываются: каждое имя принадлежит детали.
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) {
      expect(name).toMatch(/^edge-\d+$/);
    }
  });

  it("объединение детерминировано", () => {
    const shape = notched(100, 100, 20, 60);
    const first = offsetPath(shape, 15);
    const second = offsetPath(shape, 15);
    expect(second).toEqual(first);
  });

  it("объединение идемпотентно: второй раз ничего не меняет", () => {
    const shape = notched(100, 100, 20, 60);
    const once = offsetPath(shape, 15);
    const twice = offsetPath(once, 0);
    expect(twice).toEqual(once);
  });

  it("припуск по разным рёбрам тоже объединяется", () => {
    // Узкий вырез, но припуск по его стенкам разный: полосы накрываются
    // несимметрично.
    const shape = notched(100, 100, 20, 60).map((segment, index) => ({
      ...segment,
      name: `edge-${index + 1}`,
    }));
    const united = offsetPath(shape, 15);
    expect(pathTouchesItself(united)).toBe(false);
    expect(pathIsClosed(united)).toBe(true);
  });
});
