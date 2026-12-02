import { describe, expect, it } from "vitest";
import {
  MEASUREMENT_KEYS,
  MEASUREMENT_LABELS,
  MEASUREMENT_RANGES,
  checkMeasurements,
} from "./measurements";
import {
  PIVNICK_MEASUREMENTS,
  PIVNICK_MEASUREMENT_KEYS,
  PIVNICK_REQUIRED_MEASUREMENTS,
  pivnickMeasurement,
} from "./pivnick";
import { TROUSERS_MEASUREMENT_KEYS } from "./trousers";

describe("Словарь мерок основа лифа (Пивник)", () => {
  it("каждая мерка имеет подпись и диапазон", () => {
    for (const key of MEASUREMENT_KEYS) {
      expect(MEASUREMENT_LABELS[key], `нет подписи у ${key}`).toBeTruthy();
      expect(MEASUREMENT_RANGES[key], `нет диапазона у ${key}`).toBeTruthy();
      expect(MEASUREMENT_RANGES[key].min).toBeLessThan(MEASUREMENT_RANGES[key].max);
    }
  });

  it("все мерки Пивник попали в общий словарь ядра", () => {
    for (const key of PIVNICK_MEASUREMENT_KEYS) {
      expect(MEASUREMENT_KEYS).toContain(key);
    }
    // В общий словарь входят ещё мерки брюк (глава XX) — они описаны
    // отдельным словарём, но живут в том же перечне ключей.
    for (const key of TROUSERS_MEASUREMENT_KEYS) {
      expect(MEASUREMENT_KEYS).toContain(key);
    }
    expect(MEASUREMENT_KEYS.length).toBe(
      14 + PIVNICK_MEASUREMENT_KEYS.length + TROUSERS_MEASUREMENT_KEYS.length
    );
  });

  it("обязательные мерки описаны и помечены обязательными", () => {
    expect(PIVNICK_REQUIRED_MEASUREMENTS.length).toBeGreaterThan(0);
    for (const key of PIVNICK_REQUIRED_MEASUREMENTS) {
      const def = pivnickMeasurement(key);
      expect(def, `нет описания у ${key}`).toBeDefined();
      expect(def?.required).toBe(true);
    }
  });

  it("плоская ширина талии не путается с обхватом талии", () => {
    // Ключ `waist` в системе — обхват, `pivnickWaistFlat` — ширина от бока до
    // бока. Смешивать их нельзя: это разные числа в миллиметрах.
    expect(MEASUREMENT_KEYS).toContain("waist");
    expect(MEASUREMENT_KEYS).toContain("pivnickWaistFlat");
    expect(MEASUREMENT_LABELS.waist).not.toBe(MEASUREMENT_LABELS.pivnickWaistFlat);
    expect(MEASUREMENT_LABELS.pivnickWaistFlat).toContain("бока до бока");
  });

  it("каждая мерка объясняет, как её снять", () => {
    for (const def of PIVNICK_MEASUREMENTS) {
      expect(def.howToRu.length, `нет инструкции у ${def.key}`).toBeGreaterThan(20);
      expect(def.source.book).toBe("Pivnick 1949");
      expect(def.source.page).toBeGreaterThan(0);
    }
  });

  it("выход за пределы — мягкий флаг, а не отказ", () => {
    const issues = checkMeasurements({ pivnickFullWidth: 300 });
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("warn");
    expect(issues[0].key).toBe("pivnickFullWidth");
  });

  it("правдоподобная мерка замечаний не вызывает", () => {
    const issues = checkMeasurements({ pivnickFullWidth: 520, pivnickWaistFlat: 440 });
    expect(issues).toHaveLength(0);
  });
});
