import { describe, expect, it } from "vitest";
import { runContractKit, type ContractFixture } from "@shveyka/core/supplier/contract-kit";
import { readBranchMap, lipschitzFor } from "@shveyka/core/supplier/branch-map";
import { checkSeamGraph } from "@shveyka/core/supplier/seam-graph";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { segmentLength } from "../geometry/path";
import { createFreesewingAdapter } from "./freesewing";
import { REFERENCE_BODY } from "./fixtures/reference-body";

/**
 * Контрактные тесты адаптера FreeSewing.
 *
 * Набор один — в `packages/core/src/supplier/contract-kit.ts`; здесь адаптер
 * подключается к нему параметризованно. Проверки, которые нечем проверять
 * (нет источника нормы), возвращаются отдельным списком: они не «зелёные»,
 * они — честно непроверенные (§2.4).
 *
 * Мерки берутся из эталонного тела: с тем же телом, на котором измерены
 * матрица возможностей и карта ветвлений. Иначе числа разных прогонов
 * несравнимы, а проверка непрерывности ловила бы сама себя.
 */

const PROGRAM: SupplierProgram = {
  supplierId: "freesewing",
  templateId: "brian",
  options: {},
  seamAllowanceMm: 10,
};

/**
 * Ожидание по комплекту — снято заранее, а не взято из выхода поставщика
 * (иначе проверка комплектности была бы тавтологией, §2.4 CT-12).
 *
 * Идентификаторы деталей у поставщика не уникальны между шаблонами, поэтому
 * у нас они с именем шаблона: «brian:brian.front».
 */
const FIXTURE: ContractFixture = {
  measurements: REFERENCE_BODY,
  program: PROGRAM,
  expectedPieces: [
    { id: "brian:brian.back", minSegments: 4 },
    { id: "brian:brian.front", minSegments: 4 },
    { id: "brian:library.sleeve", minSegments: 4 },
  ],
  clampToleranceMm: 0.01,
  lipschitzMeasurement: "chest",
  asymmetricPairs: [["brian:brian.front", "brian:brian.back"]],
};

describe("Адаптер FreeSewing", () => {
  it("проходит Contract Test Kit без нарушений", async () => {
    const adapter = await createFreesewingAdapter();
    const report = runContractKit(adapter, FIXTURE);
    expect(report.violations.map((v) => `${v.code}: ${v.detail}`)).toEqual([]);
    // Парность швов и совпадение надсечек теперь проверяются: у формы рубашки
    // есть граф швов с объявленными источниками прибавки и соответствия точек.
    // Раньше эти проверки были «непроверяемыми» — то есть молчаливыми.
    expect(report.unverifiable.map((v) => v.code)).not.toContain("CT-2");
    expect(report.unverifiable.map((v) => v.code)).not.toContain("CT-3");
  });

  it("выводит граф швов формы: стороны объявлены, прибавка и соответствие — с источником", async () => {
    const adapter = await createFreesewingAdapter();
    const bundle = adapter.compile(PROGRAM, adapter.mapMeasurements(REFERENCE_BODY, PROGRAM));
    // Граф непустой: иначе парность швов нечем проверять, а отчёт молчит.
    expect(bundle.seams.length).toBeGreaterThan(0);
    for (const seam of bundle.seams) {
      expect(seam.edgesA.length).toBeGreaterThan(0);
      expect(seam.edgesB.length).toBeGreaterThan(0);
      // Без источника прибавки проверка парности — тождество.
      expect(seam.declaredEaseSource).toBeTruthy();
      expect(seam.correspondenceSource).toBeTruthy();
    }
    // Плечевой шов рубашки: стороны равны, и это видно по числам, а не по
    // обещанию «проверено».
    const shoulder = bundle.seams.find((seam) => seam.id === "brian:shoulder");
    expect(shoulder).toBeDefined();
    if (!shoulder) throw new Error("Плечевой шов рубашки не выведен в граф швов.");
    const byId = new Map(bundle.pieces.map((piece) => [piece.id, piece]));
    const lengthOf = (edges: typeof shoulder.edgesA): number =>
      edges.reduce((sum, edge) => {
        const piece = byId.get(edge.piece);
        if (!piece) return sum;
        return (
          sum +
          piece.outline
            .filter((segment) => segment.name === edge.edge)
            .reduce((inner, segment) => inner + segmentLength(segment), 0) *
            (edge.copies ?? 1)
        );
      }, 0);
    expect(lengthOf(shoulder.edgesA)).toBeCloseTo(lengthOf(shoulder.edgesB), 1);
  });

  it("переводит наши мерки в словарь поставщика и помечает потерю точности", async () => {
    const adapter = await createFreesewingAdapter();
    // Тело в нашем словаре: перевод нужен, а прямых значений поставщика нет.
    const ourMeasurements = {
      bust: 900,
      waist: 780,
      hip: 960,
      neckGirth: 360,
      armGirth: 320,
      underarmLength: 200,
    };
    const mapped = adapter.mapMeasurements(ourMeasurements, PROGRAM);
    expect(mapped.mapped.chest).toBe(900);
    expect(mapped.mapped.waist).toBe(780);
    expect(mapped.mapped.hips).toBe(960);
    // Мерки груди: явный bust отключает подмену смысла (plugin-bust).
    expect(mapped.mapped.bust).toBe(900);
    // Производные мерки поставщика не инъецируются.
    expect(mapped.derived).toContain("seatFrontArc");
    expect(mapped.mapped.seatFrontArc).toBeUndefined();
    // Потеря точности зафиксирована явно.
    expect(mapped.lossy.some((loss) => loss.to === "chest")).toBe(true);
  });

  it("не даёт переводу перебить мерку, заданную в словаре поставщика", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements({ ...REFERENCE_BODY, chest: 940, bust: 900 }, PROGRAM);
    // Значение, заданное прямо в словаре поставщика, важнее нашего перевода.
    expect(mapped.mapped.chest).toBe(940);
    expect(mapped.mapped.bust).toBe(940);
  });

  it("не строит шаблон, если не хватает обязательных мерок", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements({ bust: 900 }, PROGRAM);
    expect(mapped.unmapped.length).toBeGreaterThan(0);
    expect(() => adapter.compile(PROGRAM, mapped)).toThrow(/Не хватает мерок/);
  });

  it("обрезает опцию до диапазона шаблона и говорит об этом", async () => {
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = {
      ...PROGRAM,
      options: { chestEase: 5 },
    };
    const mapped = adapter.mapMeasurements(REFERENCE_BODY, program);
    const bundle = adapter.compile(program, mapped);
    // FreeSewing 4.10.2 диапазон не применяет: 500 % припуска дают мусор.
    // Значит клампить обязаны мы.
    expect(bundle.achievedOptions.chestEase).toBeCloseTo(0.35, 6);
    expect(bundle.warnings.some((warning) => warning.includes("chestEase"))).toBe(true);
  });

  it("объявляет происхождение и единственного владельца припуска", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements(REFERENCE_BODY, PROGRAM);
    const bundle = adapter.compile(PROGRAM, mapped);
    expect(bundle.allowanceOwner).toBe("own");
    expect(bundle.provenance.supplierId).toBe("freesewing");
    expect(bundle.provenance.baseProgramId).toBe("brian");
    expect(bundle.provenance.status).toBe("corpus");
    expect(bundle.provenance.attribution).toContain("FreeSewing");
    // Дайджест входа покрывает весь вход, а не одну мерку (FS-15).
    expect(bundle.provenance.settingsDigest).toMatch(/^[0-9a-f]{16}$/);
    // Припуск задан один раз: у всех деталей он наш.
    for (const piece of bundle.pieces) {
      expect(piece.seamAllowance.mm).toBe(10);
    }
  });

  it("задаёт деталям наши имена рёбер, а не чужие", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements(REFERENCE_BODY, PROGRAM);
    const bundle = adapter.compile(PROGRAM, mapped);
    const front = bundle.pieces.find((piece) => piece.id === "brian:brian.front");
    expect(front).toBeDefined();
    const names = new Set(front?.outline.map((segment) => segment.name));
    // Пройма и горловина — ребра контура, и мы переводим их в наш словарь.
    expect(names.has("armhole-front")).toBe(true);
    expect(names.has("neck-front")).toBe(true);
    // Шов плеча у поставщика назван по-своему — приводим к нашему словарю.
    expect(names.has("frontCollar")).toBe(false);
    // Талия у рубашки — не ребро контура, а внутренняя линия.
    expect(front?.internalLines?.map((line) => line.kind)).toContain("waist");
  });

  it("из одной и той же мерки даёт одну и ту же геометрию", async () => {
    // FS-5: plugin-bust меняет смысл мерок груди. Если подмена сработала бы,
    // геометрия разошлась бы с той, что получена без явного bust.
    const adapter = await createFreesewingAdapter();
    const withBust = adapter.mapMeasurements({ ...REFERENCE_BODY, bust: 900 }, PROGRAM);
    const withoutBust = adapter.mapMeasurements(
      { ...REFERENCE_BODY, bust: undefined as unknown as number },
      PROGRAM
    );
    const a = adapter.compile(PROGRAM, withBust);
    const b = adapter.compile(PROGRAM, withoutBust);
    expect(a.pieces.length).toBe(b.pieces.length);
    for (let i = 0; i < a.pieces.length; i++) {
      expect(a.pieces[i].outline.length).toBe(b.pieces[i].outline.length);
      expect(JSON.stringify(a.pieces[i].outline)).toBe(JSON.stringify(b.pieces[i].outline));
    }
  });

  it("различает шаблоны, детали которых названы одинаково", async () => {
    // Bent собран на деталях Brian, поэтому у поставщика имена деталей
    // совпадают. У нас идентификатор обязан различать шаблоны.
    const adapter = await createFreesewingAdapter();
    const bentProgram: SupplierProgram = { ...PROGRAM, templateId: "bent" };
    const bent = adapter.compile(bentProgram, adapter.mapMeasurements(REFERENCE_BODY, bentProgram));
    const brian = adapter.compile(PROGRAM, adapter.mapMeasurements(REFERENCE_BODY, PROGRAM));
    const bentIds = bent.pieces.map((piece) => piece.id);
    const brianIds = brian.pieces.map((piece) => piece.id);
    expect(bentIds.some((id) => brianIds.includes(id))).toBe(false);
    expect(bent.pieces.length).toBe(4);
  });

  it("проверяет непрерывность по измеренной константе Липшица", async () => {
    // Константа и карта скачков измерены тем же измерителем, что и эта
    // проверка, — но на карте, лежащей в репозитории: новый разрыв в
    // построении не совпадёт с заявленным и будет пойман.
    const map = readBranchMap();
    const lipschitzL = lipschitzFor(map, "brian", "chest");
    expect(lipschitzL).not.toBeNull();
    const adapter = await createFreesewingAdapter();
    const report = runContractKit(adapter, {
      ...FIXTURE,
      lipschitzL: lipschitzL ?? undefined,
      branchMap: map,
      lipschitzStepMm: 1,
      lipschitzRangeMm: 30,
    });
    expect(report.violations.map((v) => `${v.code}: ${v.detail}`)).toEqual([]);
    // Непрерывность проверена по-настоящему, а не объявлена.
    expect(report.passed).toContain("CT-7");
  });

  it("читает контур и из пути outline, а не только из seam", async () => {
    // Часть дизайнов FreeSewing собирает контур в пути `outline`, а не
    // `seam` (проверено по исходникам пакета toni 4.10.2). Такие детали
    // раньше терялись, и комплект выходил неполным.
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = { ...PROGRAM, templateId: "toni" };
    const bundle = adapter.compile(program, adapter.mapMeasurements(REFERENCE_BODY, program));
    const ids = bundle.pieces.map((piece) => piece.id);
    expect(ids).toContain("toni:toni.front");
    expect(ids).toContain("toni:toni.back");
    expect(bundle.droppedParts ?? []).toEqual([]);
  });

  it("не теряет деталь, которую поставщик не нарисовал", async () => {
    // У Cornelius деталь «legbandKeystone» рисуется только при опции
    // cuffStyle: keystone, иначе она пустая. Пустая деталь — не потеря:
    // комплект полон ровно настолько, насколько его отдал поставщик.
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = { ...PROGRAM, templateId: "cornelius" };
    const bundle = adapter.compile(program, adapter.mapMeasurements(REFERENCE_BODY, program));
    expect(bundle.droppedParts ?? []).toEqual([]);
    expect(bundle.pieces.length).toBeGreaterThan(0);
  });

  it("Sarah: детали читаются (припуск 10 мм)", async () => {
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = { ...PROGRAM, templateId: "sarah" };
    const bundle = adapter.compile(program, adapter.mapMeasurements(REFERENCE_BODY, program));
    expect(bundle.droppedParts ?? []).toEqual([]);
    expect(bundle.pieces.length).toBe(2);
  });

  it("Opal: pocketSlashShield читается (припуск 10 мм)", async () => {
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = { ...PROGRAM, templateId: "opal" };
    const bundle = adapter.compile(program, adapter.mapMeasurements(REFERENCE_BODY, program));
    expect(bundle.droppedParts ?? []).toEqual([]);
    expect(bundle.pieces.some((p) => p.id.endsWith(".pocketSlashShield"))).toBe(true);
  });

  it("жакет jaeger: парные надсечки не дают нарушений", async () => {
    // Подкладка воротника у поставщика надсечек не имеет вовсе (проверено по
    // исходникам jaeger 4.10.2: `undercollar.mjs` не зовёт sprinkle). Швы
    // воротника выведены по общим точкам конструкции, и пары сверяются по
    // координатам: отсчёт по дуге от «начала ребра» давал бы расхождение в
    // сотни миллиметров там, где расхождения нет.
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = { ...PROGRAM, templateId: "jaeger" };
    const bundle = adapter.compile(program, adapter.mapMeasurements(REFERENCE_BODY, program));
    const findings = checkSeamGraph(bundle.pieces, bundle.seams);
    const broken = findings.filter(
      (finding) => finding.kind === "fail" && finding.code === "NOTCH_PAIR"
    );
    expect(broken).toEqual([]);
  });
});
