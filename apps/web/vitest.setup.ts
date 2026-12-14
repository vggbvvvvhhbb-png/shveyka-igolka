import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Моки для Pointer Events (нужны для тестов PatternCanvas в jsdom)
if (typeof window !== "undefined" && window.SVGElement) {
  const mockPointerCapture = {
    setPointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => false),
    releasePointerCapture: vi.fn(),
  };

  Object.assign(SVGElement.prototype, mockPointerCapture);
  Object.assign(HTMLElement.prototype, mockPointerCapture);
  Object.assign(Element.prototype, mockPointerCapture);
}
