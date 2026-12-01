import { describe, expect, it } from "vitest";
import {
  applyHandleDrag,
  handleDelta,
  readSpecNumber,
  writeSpecNumber,
  type EditHandle,
} from "./handles";

/** Ручка для проверок: тянем по вертикали вниз, параметр растёт. */
function handle(overrides: Partial<EditHandle> = {}): EditHandle {
  return {
    id: "h1",
    label: "Длина",
    pieceId: "piece",
    type: "line-segment-endpoint",
    point: { x: 10, y: 20 },
    specPath: "lengthMm",
    axis: "y",
    factor: 1,
    min: 50,
    max: 2000,
    ...overrides,
  };
}

describe("Пути к параметрам спецификации", () => {
  it("читает простой ключ и вложенное поле", () => {
    const spec = { lengthMm: 600, flare: { from: "waist", mm: 120 } };
    expect(readSpecNumber(spec, "lengthMm")).toBe(600);
    expect(readSpecNumber(spec, "flare.mm")).toBe(120);
    expect(readSpecNumber(spec, "flare.from")).toBeUndefined();
  });

  it("не выдумывает значение, если пути нет", () => {
    expect(readSpecNumber({ lengthMm: 600 }, "flare.mm")).toBeUndefined();
    expect(readSpecNumber({}, "lengthMm")).toBeUndefined();
  });

  it("записывает вложенное поле, не теряя остальные", () => {
    const spec = { lengthMm: 600, flare: { from: "waist", mm: 120 } };
    const next = writeSpecNumber(spec, "flare.mm", 200);
    expect(next).not.toBe(spec);
    expect(next.flare).toEqual({ from: "waist", mm: 200 });
    // Исходный объект не тронут: версия должна остаться такой, какой её сохранили.
    expect(spec.flare).toEqual({ from: "waist", mm: 120 });
  });

  it("создаёт недостающий объект по пути", () => {
    const next = writeSpecNumber({ lengthMm: 600 }, "flare.mm", 200);
    expect(next.flare).toEqual({ mm: 200 });
  });
});

describe("Движение ручки", () => {
  it("по оси Y берёт только вертикальную составляющую", () => {
    expect(handleDelta(handle(), { x: 100, y: 35 })).toBe(15);
  });

  it("по оси X берёт только горизонтальную составляющую", () => {
    expect(handleDelta(handle({ axis: "x" }), { x: 30, y: 999 })).toBe(20);
  });

  it("свободная ручка тянется вдоль заданного направления", () => {
    const h = handle({ axis: "free", dir: { x: 1, y: 0 } });
    expect(handleDelta(h, { x: 40, y: 20 })).toBe(30);
  });

  it("коэффициент масштабирует смещение", () => {
    const h = handle({ factor: -1 });
    expect(handleDelta(h, { x: 10, y: 30 })).toBe(10);
  });
});

describe("Правка параметра ручкой", () => {
  it("движение меняет параметр на величину смещения", () => {
    const result = applyHandleDrag({ lengthMm: 600 }, handle(), { x: 10, y: 45 });
    expect(result.value).toBe(625);
    expect(result.delta).toBe(25);
    expect(result.spec.lengthMm).toBe(625);
  });

  it("параметр не выходит за границы ручки", () => {
    const low = applyHandleDrag({ lengthMm: 60 }, handle(), { x: 10, y: 0 });
    expect(low.value).toBe(50);
    const high = applyHandleDrag({ lengthMm: 1980 }, handle(), { x: 10, y: 900 });
    expect(high.value).toBe(2000);
  });

  it("вложенный параметр меняется по своему пути", () => {
    const spec = { lengthMm: 600, flare: { from: "waist", mm: 100 } };
    const h = handle({ specPath: "flare.mm", axis: "x" });
    const result = applyHandleDrag(spec, h, { x: 40, y: 20 });
    expect(result.value).toBe(130);
    expect(result.spec.flare).toEqual({ from: "waist", mm: 130 });
  });
});
