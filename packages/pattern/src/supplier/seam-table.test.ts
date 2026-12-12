import { describe, expect, it } from "vitest";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { checkSeamGraph, seamSideLength } from "@shveyka/core/supplier/seam-graph";
import { createFreesewingAdapter } from "./freesewing";
import { DERIVED_SEAM_CORRESPONDENCE_SOURCE } from "./seam-graph-publish";
import { REFERENCE_BODY } from "./fixtures/reference-body";

/**
 * Таблица соответствия формы Cornelius.
 *
 * Проверяется не «таблица заполнена», а то, что объявленные швы действительно
 * сходятся по длине и что надсечки пар стоят напротив. Швы, которые объявить
 * нельзя (боковой, кройный, пояс), в таблице отсутствуют намеренно: лучше
 * не объявить шов, чем объявить выдуманный.
 */

const PROGRAM: SupplierProgram = {
  supplierId: "freesewing",
  templateId: "cornelius",
  options: {},
  seamAllowanceMm: 10,
};

/** Допуск парных швов набора, миллиметры. */
const PAIRED_TOLERANCE_MM = 2;

async function buildCornelius() {
  const adapter = await createFreesewingAdapter();
  const bundle = adapter.compile(PROGRAM, adapter.mapMeasurements(REFERENCE_BODY, PROGRAM));
  return { bundle, byId: new Map(bundle.pieces.map((piece) => [piece.id, piece])) };
}

describe("Таблица соответствия Cornelius", () => {
  it("выводит объявленные швы и выведенные, сверенные измерением", async () => {
    const { bundle } = await buildCornelius();
    const ids = bundle.seams.map((seam) => seam.id);

    // Объявленные таблицей швы — все на месте и ни один не подменён.
    expect(ids).toEqual(
      expect.arrayContaining([
        "cornelius:fly",
        "cornelius:inside",
        "cornelius:legband-back",
        "cornelius:legband-front",
        "cornelius:pocket",
      ])
    );

    // Швы, выведенные по точкам конструкции, помечены своим источником: их
    // соответствие точек не заявлено, а выведено, и подтверждено измерением
    // (следующая проверка сводит стороны каждого шва по длине).
    const derived = bundle.seams.filter((seam) => (seam.id ?? "").startsWith("cornelius:derived:"));
    expect(derived.length).toBeGreaterThan(0);
    for (const seam of derived) {
      expect(seam.correspondenceSource).toBe(DERIVED_SEAM_CORRESPONDENCE_SOURCE);
    }

    // Ни у одного шва нет «проверять нечем»: у каждого назван источник
    // прибавки и источник соответствия точек.
    for (const seam of bundle.seams) {
      expect(seam.declaredEaseSource).toBeTruthy();
      expect(seam.correspondenceSource).toBeTruthy();
    }
  });

  it("сводит стороны каждого шва по длине", async () => {
    const { bundle, byId } = await buildCornelius();
    for (const seam of bundle.seams) {
      const lengthA = seamSideLength(byId, seam.edgesA);
      const lengthB = seamSideLength(byId, seam.edgesB);
      expect(Math.abs(lengthA - lengthB)).toBeLessThanOrEqual(PAIRED_TOLERANCE_MM);
    }
  });

  it("ставит пары надсечек напротив друг друга", async () => {
    const { bundle, byId } = await buildCornelius();
    const findings = checkSeamGraph(bundle.pieces, bundle.seams);
    // Замечаний о надсечках быть не должно: пары объявлены и сходятся.
    expect(findings.filter((finding) => finding.code === "NOTCH_PAIR")).toEqual([]);
    // Проверка не должна быть пустой: надсечки на швах есть.
    const paired = bundle.seams.filter((seam) => {
      const sides = [seam.edgesA, seam.edgesB].map((edges) =>
        edges.flatMap((edge) =>
          (byId.get(edge.piece)?.notches ?? [])
            .filter((notch) => notch.edge === edge.edge)
            .map((notch) => notch.pair)
        )
      );
      return sides[0].length > 0 && sides[1].length > 0;
    });
    expect(paired.length).toBeGreaterThanOrEqual(4);
  });

  it("привязывает надсечку в углу к тому ребру, которое названо таблицей", async () => {
    const { byId } = await buildCornelius();
    const front = byId.get("cornelius:cornelius.front");
    expect(front).toBeDefined();
    // Надсечка «n3» переда стоит в углу, где сходятся талия и проём кармана:
    // таблица относит её к проёму, а не к талии.
    const pocketWaist = front?.notches.find((notch) => notch.pair === "pocket-waist");
    expect(pocketWaist?.edge).toBe("pocket-front");
    // Надсечка шагового шва — к шаговому шву, а не к низу штанины.
    const inside = front?.notches.find((notch) => notch.pair === "inside-crotch");
    expect(inside?.edge).toBe("inside-front");
  });

  it("не объявляет швы, стороны которых не равны по построению", async () => {
    const { bundle } = await buildCornelius();
    const ids = bundle.seams.map((seam) => seam.id);
    // Боковой шов: перед обрезан карманом, и видимая часть бока (538,5 мм) не
    // равна боку спинки (687,0 мм). Кройный шов переда и спинки — разные
    // кривые. Пояс считается поставщиком по формуле, в которую входит и
    // закрытая карманом часть талии, — фиксированную прибавку не объявить.
    expect(ids).not.toContain("cornelius:side");
    expect(ids).not.toContain("cornelius:crotch");
    expect(ids).not.toContain("cornelius:waistband");
    expect(ids).not.toContain("cornelius:pocket-facing");
  });

  it("оставляет детали без швов связанными честной заметкой", async () => {
    const { bundle } = await buildCornelius();
    const findings = checkSeamGraph(bundle.pieces, bundle.seams);
    const unattached = findings.find((finding) => finding.code === "PIECE_UNATTACHED");
    expect(unattached).toBeDefined();
    expect(unattached?.kind).toBe("note");
    // Пояс входит ни в один шов — это должно быть видно, а не спрятано.
    expect(unattached?.human).toContain("waistband");
    // Обтачка кармана теперь связана: шов выведен по точкам конструкции и
    // подтверждён измерением сторон, поэтому в заметке её уже нет.
    expect(unattached?.human).not.toContain("pocketFacing");
  });
});
