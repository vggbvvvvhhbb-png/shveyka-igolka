import { describe, expect, it } from "vitest";
import { applyPinch, MAX_SCALE, MIN_SCALE, type ViewTransform } from "./useZoomPan";

/**
 * Жест двумя пальцами.
 *
 * Проверяем чистую математику щипка: точка чертежа, которая была под пальцами,
 * должна остаться под пальцами и при изменении масштаба, и при сдвиге
 * середины жеста. Иначе на телефоне чертёж «убегает» из-под пальцев.
 */

describe("щипок двумя пальцами", () => {
  const view: ViewTransform = { scale: 1, x: 0, y: 0 };
  const pinch = { anchor: { x: 100, y: 100 }, distance: 100 };

  it("увеличивает масштаб, когда пальцы расходятся", () => {
    const result = applyPinch(view, pinch, { distance: 200, center: { x: 300, y: 300 } });
    expect(result.scale).toBeCloseTo(2);
  });

  it("уменьшает масштаб, когда пальцы сходятся", () => {
    const result = applyPinch(view, pinch, { distance: 50, center: { x: 100, y: 100 } });
    expect(result.scale).toBeCloseTo(0.5);
  });

  it("оставляет опорную точку под серединой пальцев", () => {
    const result = applyPinch(view, pinch, { distance: 200, center: { x: 300, y: 250 } });
    expect(result.x + pinch.anchor.x * result.scale).toBeCloseTo(300);
    expect(result.y + pinch.anchor.y * result.scale).toBeCloseTo(250);
  });

  it("не выходит за пределы масштаба", () => {
    const far = applyPinch(view, pinch, { distance: 100000, center: { x: 0, y: 0 } });
    expect(far.scale).toBeLessThanOrEqual(MAX_SCALE);
    const close = applyPinch(view, pinch, { distance: 0.01, center: { x: 0, y: 0 } });
    expect(close.scale).toBeGreaterThanOrEqual(MIN_SCALE);
  });

  it("не ломается, если расстояние между пальцами не задано", () => {
    const result = applyPinch(
      view,
      { anchor: { x: 0, y: 0 }, distance: 0 },
      {
        distance: 100,
        center: { x: 0, y: 0 },
      }
    );
    expect(result.scale).toBeCloseTo(1);
  });
});
