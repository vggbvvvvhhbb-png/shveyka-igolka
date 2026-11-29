import { describe, expect, it } from "vitest";
import {
  DEFAULT_IMAGE_SIZE,
  IMAGE_KEY_ENV,
  IMAGE_MODEL,
  ImageError,
  imageKeyReady,
  readImageResponse,
  sketchPrompt,
} from "./images";

describe("генерация картинок", () => {
  it("модель по умолчанию — gpt-image-2.6", () => {
    expect(IMAGE_MODEL).toBe("gpt-image-2.6");
    expect(DEFAULT_IMAGE_SIZE).toBe("1024x1024");
  });

  it("ключ берётся только из окружения", () => {
    expect(imageKeyReady({})).toBe(false);
    expect(imageKeyReady({ [IMAGE_KEY_ENV]: "   " })).toBe(false);
    expect(imageKeyReady({ [IMAGE_KEY_ENV]: "sk-test" })).toBe(true);
  });

  it("base64-ответ превращается в data-URL", () => {
    const result = readImageResponse({ data: [{ b64_json: "AAAA" }] }, IMAGE_MODEL);
    expect(result.dataUrl).toBe("data:image/png;base64,AAAA");
    expect(result.model).toBe(IMAGE_MODEL);
  });

  it("ссылка на картинку остаётся ссылкой", () => {
    const result = readImageResponse({ data: [{ url: "https://example.org/a.png" }] }, IMAGE_MODEL);
    expect(result.dataUrl).toBe("https://example.org/a.png");
  });

  it("пустой ответ — понятная ошибка", () => {
    expect(() => readImageResponse({ data: [] }, IMAGE_MODEL)).toThrow(ImageError);
    expect(() => readImageResponse({}, IMAGE_MODEL)).toThrow(ImageError);
    expect(() => readImageResponse({ data: [{}] }, IMAGE_MODEL)).toThrow(ImageError);
  });

  it("промпт описывает внешний вид и не просит размеров", () => {
    const prompt = sketchPrompt({
      title: "Ночная рубашка",
      summary: "Сборки по груди, длинный подол",
      silhouette: "aline",
    });
    expect(prompt).toContain("Ночная рубашка");
    expect(prompt).toContain("aline");
    expect(prompt).toContain("no measurements");
    // Промпт не должен обещать чертёж: геометрию считает код.
    expect(prompt).not.toMatch(/pattern piece|seam allowance/i);
  });
});
