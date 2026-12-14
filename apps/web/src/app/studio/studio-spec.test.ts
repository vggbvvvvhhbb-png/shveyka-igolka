import { describe, expect, it } from "vitest";
import { sloperInchesFromProfile, studioSloperMeasurements, PIVNICK_FORM_MEASUREMENTS } from "./studio-spec";

/**
 * Мерки основа лифа в форме студии.
 *
 * Проверяем три вещи, на которых держится честность формы: дюймы переводятся
 * в миллиметры, незаполненные поля не превращаются в нули, а чужие ключи в
 * набор мерок не попадают.
 */
describe("мерки основа лифа в студии", () => {
  it("переводит дюймы в миллиметры", () => {
    const measurements = studioSloperMeasurements({ neckBase: 20.75 });
    expect(measurements.neckBase).toBeCloseTo(20.75 * 25.4, 6);
  });

  it("не превращает незаполненное поле в ноль", () => {
    const measurements = studioSloperMeasurements({
      neckBase: 20.75,
      bustWidth: 0,
      waistWidth: -3,
    });
    expect(measurements.neckBase).toBeCloseTo(20.75 * 25.4, 6);
    expect("bustWidth" in measurements).toBe(false);
    expect("waistWidth" in measurements).toBe(false);
  });

  it("не пускает в набор ключи, которых нет в словаре", () => {
    const measurements = studioSloperMeasurements({
      neckBase: 20.75,
      waist: 70,
      что_то_ещё: 10,
    });
    expect(Object.keys(measurements)).toEqual(["neckBase"]);
  });

  it("собирает все обязательные мерки основы лифа", () => {
    const inches: Record<string, number> = {};
    for (const def of PIVNICK_FORM_MEASUREMENTS) {
      inches[def.key] = 20;
    }
    const measurements = studioSloperMeasurements(inches);
    const required = PIVNICK_FORM_MEASUREMENTS.filter((def) => def.required).map((def) => def.key);
    for (const key of required) {
      expect(measurements[key]).toBeCloseTo(20 * 25.4, 6);
    }
    expect(Object.keys(measurements)).toHaveLength(PIVNICK_FORM_MEASUREMENTS.length);
  });

  it("возвращает мерки из профиля в дюймах", () => {
    const inches = sloperInchesFromProfile({ neckBase: 20.75 * 25.4 });
    expect(inches.neckBase).toBeCloseTo(20.75, 6);
  });

  it("не возвращает пустые мерки из профиля", () => {
    const inches = sloperInchesFromProfile({ neckBase: 0, waist: 700 });
    expect(inches).toEqual({});
  });

  it("переводит мерки профиля обратно в миллиметры без потерь", () => {
    const original = { neckBase: 20.75, bustWidth: 5.5 };
    const roundTrip = studioSloperMeasurements(
      sloperInchesFromProfile(studioSloperMeasurements(original))
    );
    expect(roundTrip.neckBase).toBeCloseTo(original.neckBase * 25.4, 6);
    expect(roundTrip.bustWidth).toBeCloseTo(original.bustWidth * 25.4, 6);
  });
});
