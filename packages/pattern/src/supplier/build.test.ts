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

  it("неполный комплект поставщика не выдаётся", async () => {
    // У Sarah контур собран из смысловых путей, а не из `seam`/`outline`, и мы
    // такие детали не читаем. Отдавать изделие без них нельзя: сшить его не
    // получится, а ошибка должна быть видна до выгрузки.
    const pattern = await buildSupplierPattern({
      spec: spec("sarah"),
      measurements: REFERENCE_BODY,
    });
    const issue = pattern.qc.issues.find((item) => item.code === "INCOMPLETE_SET");
    expect(issue).toBeDefined();
    expect(issue?.level).toBe("error");
    expect(issue?.human).toContain("sarah.front");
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
        (seam.edgeA.piece.endsWith("front") && seam.edgeB.piece.endsWith("back")) ||
        (seam.edgeB.piece.endsWith("front") && seam.edgeA.piece.endsWith("back"))
    );
    expect(falseSeam).toBeUndefined();
    expect(pattern.warnings.some((warning) => warning.includes("пары швов не выведены"))).toBe(
      true
    );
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
