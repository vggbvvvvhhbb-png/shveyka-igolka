import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildSupplierPattern } from "./build";
import { REFERENCE_BODY } from "./fixtures/reference-body";

/**
 * Сборка выкройки на форме поставщика.
 *
 * Здесь проверяется то, что нельзя увидеть в коде: что чужая форма
 * действительно собирается, что у результата есть provenance, и что перевод
 * не оставляет в контуре вырожденных рёбер (FS-19).
 */

/** Спецификация изделия на форме поставщика. */
function spec(templateId: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: "Жакет (Jaeger)",
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "set-in-1",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    supplier: { supplierId: "freesewing", templateId },
  };
}

describe("сборка на форме поставщика", () => {
  it("собирает комплект деталей с provenance", async () => {
    const pattern = await buildSupplierPattern({
      spec: spec("brian"),
      measurements: REFERENCE_BODY,
    });
    expect(pattern.pieces.length).toBeGreaterThan(0);
    const provenance = pattern.provenance;
    expect(provenance).toBeDefined();
    expect(provenance?.supplierId).toBe("freesewing");
    expect(provenance?.attribution ?? "").toContain("FreeSewing");
    expect(provenance?.settingsDigest.length ?? 0).toBeGreaterThan(0);
  });

  it("в контуре нет вырожденных рёбер (FS-19)", async () => {
    const pattern = await buildSupplierPattern({
      spec: spec("jaeger"),
      measurements: REFERENCE_BODY,
    });
    for (const piece of pattern.pieces) {
      for (const segment of piece.outline) {
        const length =
          segment.kind === "arc"
            ? segment.r * Math.abs(segment.to - segment.from)
            : Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
        expect(length, `вырожденное ребро в детали ${piece.name}`).toBeGreaterThan(0.01);
      }
    }
  });

  it("контроль говорит, что проверка формы частичная, а не полная", async () => {
    const pattern = await buildSupplierPattern({
      spec: spec("brian"),
      measurements: REFERENCE_BODY,
    });
    const note = pattern.qc.issues.find((issue) => issue.code === "QC_SCOPE");
    expect(note).toBeDefined();
    expect(note?.level).toBe("info");
  });

  it("без мерок сборка падает с честным списком недостающих", async () => {
    await expect(buildSupplierPattern({ spec: spec("brian"), measurements: {} })).rejects.toThrow(
      /Не хватает мерок/
    );
  });

  it("чужая основа без выбора не строится", async () => {
    const broken = { ...spec("brian") };
    delete (broken as { supplier?: unknown }).supplier;
    await expect(
      buildSupplierPattern({ spec: broken, measurements: REFERENCE_BODY })
    ).rejects.toThrow(/основа/);
  });

  it("поставщик, которого нет, не подключается", async () => {
    const alien = {
      ...spec("brian"),
      supplier: { supplierId: "garmentcode", templateId: "brian" },
    };
    await expect(
      buildSupplierPattern({ spec: alien, measurements: REFERENCE_BODY })
    ).rejects.toThrow(/не подключён/);
  });

  it("Sarah: детали читаются, но припуск слишком широк для тесных кривых", async () => {
    // У Sarah контур разбит на смысловые пути, теперь мы их читаем,
    // но припуск 10 мм вызывает ALLOWANCE_TOO_WIDE на вытачках талии.
    const pattern = await buildSupplierPattern({
      spec: spec("sarah"),
      measurements: REFERENCE_BODY,
    });
    expect(pattern.pieces.length).toBe(2); // перед и спинка
    const allowanceIssues = pattern.qc.issues.filter((item) => item.code === "ALLOWANCE_TOO_WIDE");
    expect(allowanceIssues.length).toBeGreaterThan(0);
    expect(pattern.qc.passed).toBe(false);
  });

  it("Opal: pocketSlashShield имеет ALLOWANCE_COLLAPSE (деталь слишком мала для припуска)", async () => {
    // У Opal деталь pocketSlashShield имеет только путь "shield" — слишком мал для припуска 10 мм.
    const pattern = await buildSupplierPattern({
      spec: spec("opal"),
      measurements: REFERENCE_BODY,
    });
    const collapseIssues = pattern.qc.issues.filter((item) => item.code === "ALLOWANCE_COLLAPSE");
    expect(collapseIssues.length).toBeGreaterThan(0);
    expect(collapseIssues.some((i) => i.human.includes("pocketSlashShield"))).toBe(true);
    expect(pattern.qc.passed).toBe(false);
  });

  it("полный комплект поставщика проходит контроль", async () => {
    const pattern = await buildSupplierPattern({
      spec: spec("toni"),
      measurements: REFERENCE_BODY,
    });
    expect(pattern.qc.issues.some((item) => item.code === "INCOMPLETE_SET")).toBe(false);
  });

  it("одинаковое имя надсечки на разных деталях не создаёт шов", async () => {
    // У свитера надсечка «armholePitch» стоит и на переда, и на спинке, но
    // сшиваются они с рукавом: шва между ними в изделии нет. Если выводить
    // пары по совпадению имён, граф получает несуществующий интерфейс, а
    // комплект макета — неверный порядок сборки.
    const pattern = await buildSupplierPattern({
      spec: spec("sven"),
      measurements: REFERENCE_BODY,
    });
    const falseSeam = pattern.seams.find(
      (seam) =>
        seam.edgesA.some((edge) => edge.edge === "armhole-front") &&
        seam.edgesB.some((edge) => edge.edge === "armhole-back")
    );
    expect(falseSeam).toBeUndefined();
  });

  it("пары швов берутся из таблицы, а не из совпадения имён надсечек", async () => {
    // У свитра надсечка «armholePitchNotch» стоит и на переда, и на спинке, но
    // сшиваются они с рукавом: шва между ними в изделии нет. Если выводить
    // пары по совпадению имён, граф получает несуществующий интерфейс, а
    // комплект макета — неверный порядок сборки.
    //
    // Перед и спинка у свитра сшиваются — но по боковому шву, а не по пройме.
    const pattern = await buildSupplierPattern({
      spec: spec("sven"),
      measurements: REFERENCE_BODY,
    });
    const sideSeam = pattern.seams.find((seam) => seam.id === "sven:side");
    expect(sideSeam).toBeDefined();
    expect(sideSeam?.edgesA[0].edge).toBe("side-front");
    expect(sideSeam?.edgesB[0].edge).toBe("side-back");
  });

  it("пара из таблицы соответствия даёт шов", async () => {
    // У рубашки Brian имена надсечек на рукаве и на пройме не совпадают, поэтому
    // пара задана таблицей соответствия — и по ней шов выводится.
    const pattern = await buildSupplierPattern({
      spec: spec("brian"),
      measurements: REFERENCE_BODY,
    });
    expect(pattern.seams.length).toBeGreaterThan(0);
  });
});
