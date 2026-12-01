import { describe, expect, it } from "vitest";
import { PIVNICK_MEASUREMENTS } from "@shveyka/core";
import { sloperInchesFromProfile, studioSloperMeasurements } from "./studio-spec";

/**
 * Мерки основа лифа в форме студии.
 *
 * Проверяем три вещи, на которых держится честность формы: дюймы переводятся
 * в миллиметры, незаполненные поля не превращаются в нули, а чужие ключи в
 * набор мерок не попадают.
 */
describe("мерки основа лифа в студии", () => {
  it("переводит дюймы в миллиметры", () => {
    const measurements = studioSloperMeasurements({ pivnickFullWidth: 20.75 });
    expect(measurements.pivnickFullWidth).toBeCloseTo(20.75 * 25.4, 6);
  });

  it("не превращает незаполненное поле в ноль", () => {
    const measurements = studioSloperMeasurements({
      pivnickFullWidth: 20.75,
      pivnickAboveBustWidth: 0,
      pivnickBustPointsDistance: -3,
    });
    expect(measurements.pivnickFullWidth).toBeCloseTo(20.75 * 25.4, 6);
    expect("pivnickAboveBustWidth" in measurements).toBe(false);
    expect("pivnickBustPointsDistance" in measurements).toBe(false);
  });

  it("не пускает в набор ключи, которых нет в словаре", () => {
    const measurements = studioSloperMeasurements({
      pivnickFullWidth: 20.75,
      waist: 70,
      что_то_ещё: 10,
    });
    expect(Object.keys(measurements)).toEqual(["pivnickFullWidth"]);
  });

  it("собирает все обязательные мерки основы лифа", () => {
    const inches: Record<string, number> = {};
    for (const def of PIVNICK_MEASUREMENTS) {
      inches[def.key] = 20;
    }
    const measurements = studioSloperMeasurements(inches);
    const required = PIVNICK_MEASUREMENTS.filter((def) => def.required).map((def) => def.key);
    for (const key of required) {
      expect(measurements[key]).toBeCloseTo(20 * 25.4, 6);
    }
    expect(Object.keys(measurements)).toHaveLength(PIVNICK_MEASUREMENTS.length);
  });

  it("возвращает мерки из профиля в дюймах", () => {
    const inches = sloperInchesFromProfile({ pivnickFullWidth: 20.75 * 25.4 });
    expect(inches.pivnickFullWidth).toBeCloseTo(20.75, 6);
  });

  it("не возвращает пустые мерки из профиля", () => {
    const inches = sloperInchesFromProfile({ pivnickFullWidth: 0, waist: 700 });
    expect(inches).toEqual({});
  });

  it("переводит мерки профиля обратно в миллиметры без потерь", () => {
    const original = { pivnickFullWidth: 20.75, pivnickShoulderWidth: 5.5 };
    const roundTrip = studioSloperMeasurements(
      sloperInchesFromProfile(studioSloperMeasurements(original))
    );
    expect(roundTrip.pivnickFullWidth).toBeCloseTo(original.pivnickFullWidth * 25.4, 6);
    expect(roundTrip.pivnickShoulderWidth).toBeCloseTo(original.pivnickShoulderWidth * 25.4, 6);
  });
});
