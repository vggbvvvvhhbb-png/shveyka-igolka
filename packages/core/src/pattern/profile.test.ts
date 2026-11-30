import { describe, expect, it } from "vitest";
import {
  checkProfile,
  missingCriticalProfileKeys,
  normalizeProfileKeys,
  PROFILE_KEYS,
  recipeMeasurementsFromProfile,
  toMillimeterProfile,
} from "./profile";

/**
 * Профиль грушевидной фигуры: подтверждённые значения в сантиметрах.
 *
 * Рост 162, талия 76, бёдра 105, глубина бедра 22 — из них следует всё
 * остальное, о чём предупреждает контролёр.
 */
const PEAR_PROFILE_CM = {
  height: 162,
  neckFull: 36,
  bustFull: 96,
  underbustFull: 82,
  bustApexDistance: 21.5,
  bustDepth: 30.5,
  waistFull: 76,
  hipFull: 105,
  hipDepth: 22,
  upperHipFull: 98,
  upperHipDepth: 9,
  acrossBack: 36,
  acrossChest: 30.5,
  shoulderWidth: 39.5,
  shoulderLength: 11.75,
  backLengthToWaist: 42.5,
  frontLengthToWaist: 43.75,
  sideLengthToWaist: 21.75,
  armholeFull: 47.5,
  armShoulderToElbow: 32,
  armElbowToWrist: 25,
  armInside: 28.5,
  bicepsFull: 32.5,
  elbowFull: 28.5,
  wristFull: 17.5,
  handFull: 24.5,
  thighFull: 64,
  kneeFull: 41,
  crotchDepthSeated: 28.5,
  waistToFloorFront: 88,
  waistToFloorSide: 89.5,
  waistToFloorBack: 91,
  waistToKnee: 56,
};

describe("профиль мерок", () => {
  it("переводит значения профиля в миллиметры", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    expect(mm.waistFull).toBe(760);
    expect(mm.hipFull).toBe(1050);
    expect(mm.height).toBe(1620);
  });

  it("приводит псевдонимы к каноническим ключам", () => {
    const normalized = normalizeProfileKeys({ waist: 76, hip: 105, backLength: 42.5 });
    expect(normalized.waistFull).toBe(76);
    expect(normalized.hipFull).toBe(105);
    expect(normalized.backLengthToWaist).toBe(42.5);
  });

  it("не затирает канонический ключ псевдонимом", () => {
    const normalized = normalizeProfileKeys({ waistFull: 76, waist: 80 });
    expect(normalized.waistFull).toBe(76);
  });

  it("отдаёт рецептам только те мерки, которые означают одно и то же", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const recipe = recipeMeasurementsFromProfile(mm);
    expect(recipe.waist).toBe(760);
    expect(recipe.hip).toBe(1050);
    expect(recipe.bust).toBe(960);
    expect(recipe.backLength).toBe(425);
    expect(recipe.backWidth).toBe(360);
    expect(recipe.neckGirth).toBe(360);
    expect(recipe.shoulderLength).toBe(117.5);
    expect(recipe.underarmLength).toBe(217.5);
    expect(recipe.waistToFloor).toBe(895);
    expect(recipe.waistToKnee).toBe(560);
  });

  it("не подставляет вместо глубины бедра ничего похожего", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const recipe = recipeMeasurementsFromProfile(mm);
    // У глубины бедра нет рецептного соответствия: подставлять вместо неё
    // обхват бедра — значит выдумать мерку.
    expect(recipe.hipDepth).toBeUndefined();
    expect(recipe.armholeFull).toBeUndefined();
  });

  it("считает мерку комбинации «от подмышки до вытачки»", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const recipe = recipeMeasurementsFromProfile(mm);
    // Вытачка комбинации стоит на линии бёдер (ICS 1926, стр. 4), поэтому
    // нужная мерка = «подмышка → талия» + «талия → бедро».
    expect(recipe.underarmToDart).toBe(217.5 + 220);
    expect(recipe.underarmLength).toBe(217.5);
  });

  it("не выдумывает мерку комбинации, если нет глубины бедра", () => {
    const recipe = recipeMeasurementsFromProfile({ sideLengthToWaist: 217.5 });
    expect(recipe.underarmToDart).toBeUndefined();
  });

  it("предупреждает о глубоком бедре грушевидной фигуры", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const issues = checkProfile(mm);
    const hipDepth = issues.find((issue) => issue.key === "hipDepth");
    expect(hipDepth?.level).toBe("warn");
    expect(hipDepth?.human).toContain("Глубина бедра");
  });

  it("замечает, что задняя длина до пола больше передней", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const issues = checkProfile(mm);
    const hem = issues.find((issue) => issue.key === "waistToFloorBack");
    expect(hem?.level).toBe("warn");
    expect(hem?.human).toContain("косым");
  });

  it("считает сумму вытачек по разнице обхватов", () => {
    const mm = toMillimeterProfile(PEAR_PROFILE_CM, "cm");
    const issues = checkProfile(mm);
    const darts = issues.find((issue) => issue.key === "hipFull" && issue.level === "info");
    expect(darts?.human).toContain("14,5 см");
  });

  it("ловит перепутанные обхваты талии и груди", () => {
    const issues = checkProfile({ waistFull: 960, bustFull: 760 });
    expect(issues.some((issue) => issue.level === "error")).toBe(true);
  });

  it("не ругается на мерки, которых нет", () => {
    const issues = checkProfile({});
    expect(issues).toHaveLength(0);
  });

  it("перечисляет недостающие критичные мерки", () => {
    const missing = missingCriticalProfileKeys({ waistFull: 760, hipFull: 1050 });
    expect(missing).toContain("bustFull");
    expect(missing).not.toContain("waistFull");
    expect(missing).not.toContain("hipFull");
  });

  it("у каждого ключа профиля есть подпись и диапазон", () => {
    for (const spec of PROFILE_KEYS) {
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.range.min).toBeLessThan(spec.range.max);
    }
  });
});
