import type { PatternPiece, Point } from "../pattern/contracts";
import type {
  GeometryBundle,
  MappedMeasurements,
  SupplierAdapter,
  SupplierProgram,
} from "./contract";
import type { BranchMap } from "./branch-map";
import { declaredBranchAt } from "./branch-map";
import {
  checkSeamGraph,
  edgeLength,
  edgePoints,
  pointDistance,
  pointOnEdge,
  segmentPoints,
} from "./seam-graph";

export { edgeLength, edgePoints };

/**
 * Contract Test Kit — единый набор проверок для любого поставщика (§2.4).
 *
 * Набор один, адаптеры подключаются параметризованно: пока набор не зелёный,
 * поставщик не считается подключённым. Набор лежит в `packages/core`, потому
 * что контракт — тоже в `core`, а `pattern` не может импортировать `core`
 * наоборот: границы пакетов проверяются линтером.
 *
 * Мета-правило набора (обязательно): каждая проверка обязана иметь
 * ненулевую способность провалиться по заявленной причине. Проверка, которая
 * не может провалиться (тождество, тавтология, инволюция вместо свойства),
 * переписывается — иначе она даёт зелёный CI на мусоре.
 */

/** Что нашла проверка. */
export type ContractViolation = {
  /** Код проверки: «CT-2». */
  code: string;
  /** Что не так — для человека. */
  detail: string;
  /**
   * `fail` — нарушение;
   * `unverifiable` — проверить нечем (нет источника нормы).
   *
   * Второе — не «зелёный результат»: по конституции отсутствие источника
   * означает статус `unverifiable`, а не `pass`.
   */
  kind: "fail" | "unverifiable";
};

/** Фикстура для прогона набора. */
export type ContractFixture = {
  /** Мерки человека, миллиметры. */
  measurements: Record<string, number>;
  /** Программа поставщика: какой шаблон строим. */
  program: SupplierProgram;
  /**
   * Пинованное ожидание по комплектности (CT-12).
   *
   * Ожидание снимается заранее, а не берётся из выхода поставщика: иначе
   * проверка «ожидание = то, что он сказал» ничего не проверяет. Ключём
   * служит `id` детали — он стабильнее названия для человека.
   */
  expectedPieces: Array<{ id: string; minSegments?: number }>;
  /** Допуск клампа опций, миллиметры (CT-9). */
  clampToleranceMm?: number;
  /** Заявленная константа Липшица для класса, если её уже измерили (CT-7). */
  lipschitzL?: number;
  /** Мерка, которую двигают при проверке непрерывности (CT-7). */
  lipschitzMeasurement?: string;
  /**
   * Карта ветвлений (CT-7).
   *
   * Без неё скачок, превышающий константу Липшица, считается незадекларированным
   * и роняет проверку: «скачок есть, но никто его не заявил» — это ровно тот
   * случай, который гейт 11 ловит (§5.8).
   */
  branchMap?: BranchMap;
  /** Шаг сканирования непрерывности, миллиметры (CT-7). */
  lipschitzStepMm?: number;
  /** Полуразмах сканирования непрерывности, миллиметры (CT-7). */
  lipschitzRangeMm?: number;
  /**
   * Пары асимметричных деталей (CT-11): идентификаторы деталей.
   *
   * Если деталь зеркальна своей паре — импорт перевернул ориентацию.
   */
  asymmetricPairs?: Array<[string, string]>;
};

/** Одна проверка набора. */
export type ContractCase = {
  /** Номер по каталогу §2.4. */
  id: string;
  /** Название. */
  title: string;
  /** Что ловит. */
  catches: string;
  /**
   * Статус проверки.
   *
   * `implemented` — проверка работает;
   * `planned` — ещё не сделана (с причиной);
   * `moved` — вынесена в другой набор (CT-10 → печатные тесты).
   */
  status: "implemented" | "planned" | "moved";
  /** Почему не сделано — для статуса `planned`. */
  note?: string;
  /** Прогон проверки. */
  run(
    adapter: SupplierAdapter,
    fixture: ContractFixture,
    bundle: GeometryBundle,
    mapped: MappedMeasurements
  ): ContractViolation[];
};

// ============================================================================
// ГЕОМЕТРИЯ: локальные помощники
// ============================================================================

/**
 * Геометрия рёбер — в `supplier/seam-graph.ts`.
 *
 * Помощники переехали туда вместе с проверками графа: пока длина ребра и
 * проверка парности жили в разных местах, они со временем разошлись (одна
 * считала по своему допуску, другая — по своему), и пара швов оказывалась
 * «сходящейся» в одном отчёте и «расходящейся» в другом. Теперь геометрия и
 * проверка живут вместе.
 */

/** Расстояние между точками. */
function distance(a: Point, b: Point): number {
  return pointDistance(a, b);
}

/** Точка на ребре по доле длины дуги (инвариант «надсечки по дуге»). */
export { pointOnEdge };

/** Разность контура: насколько он не замкнут. */
export function contourGap(piece: PatternPiece): number {
  const points: Point[] = [];
  for (const segment of piece.outline) points.push(...segmentPoints(segment));
  if (points.length < 2) return Number.POSITIVE_INFINITY;
  return distance(points[0], points[points.length - 1]);
}

/** Ограничивающий прямоугольник детали. */
export function pieceBounds(piece: PatternPiece): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const segment of piece.outline) {
    for (const point of segmentPoints(segment)) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Пиковая мерка студии: обхват груди.
 *
 * От неё зависят и длина, и ширина изделия, поэтому она лучше всего показывает
 * разрывы построения: там, где смена мерки меняет топологию, реагирует всё.
 */
export const SCAN_ANCHOR_MEASUREMENT = "chest";

/** Максимальный сдвиг геометрии между двумя сборками, миллиметры. */
export function maxGeometryShift(a: GeometryBundle, b: GeometryBundle): number {
  // Разное число деталей или разные идентификаторы — это смена топологии,
  // то есть разрыв, а не сдвиг. Возвращаем бесконечность: значение «бесконечно
  // большой сдвиг» проверка трактует как разрыв и ищет на него объявление.
  if (a.pieces.length !== b.pieces.length) return Number.POSITIVE_INFINITY;
  let worst = 0;
  for (let i = 0; i < a.pieces.length; i++) {
    const pieceA = a.pieces[i];
    const pieceB = b.pieces[i];
    if (pieceA.id !== pieceB.id) return Number.POSITIVE_INFINITY;
    if (pieceA.outline.length !== pieceB.outline.length) return Number.POSITIVE_INFINITY;
    for (let s = 0; s < pieceA.outline.length; s++) {
      const pa = segmentPoints(pieceA.outline[s]);
      const pb = segmentPoints(pieceB.outline[s]);
      const steps = Math.min(pa.length, pb.length);
      for (let k = 0; k < steps; k++) {
        worst = Math.max(worst, distance(pa[k], pb[k]));
      }
    }
  }
  return worst;
}

// ============================================================================
// ПРОВЕРКИ
// ============================================================================

/** CT-1: замкнутость контуров и ровно один внешний контур на деталь. */
const ct1: ContractCase = {
  id: "CT-1",
  title: "Замкнутость контуров",
  catches: "Импорт служебных линий как контура",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    for (const piece of bundle.pieces) {
      if (piece.outline.length === 0) {
        violations.push({
          code: "CT-1",
          kind: "fail",
          detail: `Деталь «${piece.name}»: контура нет`,
        });
        continue;
      }
      const gap = contourGap(piece);
      if (gap > 0.01) {
        violations.push({
          code: "CT-1",
          kind: "fail",
          detail: `Деталь «${piece.name}»: контур не замкнут, разрыв ${gap.toFixed(3)} мм`,
        });
      }
    }
    void fixture;
    return violations;
  },
};

/**
 * CT-2: парные длины швов в допуске с заявленной прибавкой.
 *
 * Проверка живёт в `supplier/seam-graph.ts` — там же, где её считает
 * контролёр выкройки. Две реализации разошлись бы: набор контраста и отчёт
 * о выкройке должны говорить об одном и том же шве одно и то же.
 */
const ct2: ContractCase = {
  id: "CT-2",
  title: "Парные длины швов",
  catches: "Тихо сшитые не те рёбра; ловушка «declaredEase = |L₁−L₂|»",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    void fixture;
    return seamViolations("CT-2", bundle, "parity");
  },
};

/**
 * CT-3: надсечки по длине дуги, пары сходятся.
 *
 * Считается тем же механизмом, что и CT-2: разведённая надсечка и
 * несходящиеся швы — это две стороны одного графа.
 */
const ct3: ContractCase = {
  id: "CT-3",
  title: "Надсечки по длине дуги",
  catches: "Уехавшие надсечки после offset; несовпадающие пары",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    void fixture;
    return seamViolations("CT-3", bundle, "notches");
  },
};

/**
 * Замечания графа швов — в формате набора контраста.
 *
 * Проверка, у которой нет ненулевой способности провалиться, в набор не
 * годится: нарушение превращается в «успех» (дефект A1 из отчёта).
 */
function seamViolations(
  code: string,
  bundle: GeometryBundle,
  check: "parity" | "notches"
): ContractViolation[] {
  const findings = checkSeamGraph(bundle.pieces, bundle.seams).filter(
    (finding) => finding.check === check || finding.code === "SEAM_GRAPH_EMPTY"
  );
  const violations: ContractViolation[] = [];
  for (const finding of findings) {
    violations.push({
      code,
      kind: finding.kind === "fail" ? "fail" : "unverifiable",
      detail: finding.human,
    });
  }
  return violations;
}

/** CT-4: долевая, «резать 2», «по сгибу» — явны. */
const ct4: ContractCase = {
  id: "CT-4",
  title: "Долевая и атрибуты раскроя",
  catches: "«Резать 2 / по сгибу» потерялись",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    for (const piece of bundle.pieces) {
      if (piece.cutCount < 1) {
        violations.push({
          code: "CT-4",
          kind: "fail",
          detail: `Деталь «${piece.name}»: cutCount = ${piece.cutCount}`,
        });
      }
      if (distance(piece.grain.from, piece.grain.to) < 1) {
        violations.push({
          code: "CT-4",
          kind: "fail",
          detail: `Деталь «${piece.name}»: долевая не задана или вырождена`,
        });
      }
      if (piece.onFold && !piece.foldLine) {
        violations.push({
          code: "CT-4",
          kind: "fail",
          detail: `Деталь «${piece.name}»: помечена «по сгибу», но линия сгиба не задана`,
        });
      }
      if (!piece.onFold && piece.foldLine) {
        violations.push({
          code: "CT-4",
          kind: "fail",
          detail: `Деталь «${piece.name}»: задана линия сгиба, но деталь не помечена «по сгибу»`,
        });
      }
    }
    void fixture;
    return violations;
  },
};

/** CT-5: ровно один владелец припуска. */
const ct5: ContractCase = {
  id: "CT-5",
  title: "Единственный владелец припуска",
  catches: "Двойной припуск: наш offset поверх припуска поставщика",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    if (bundle.allowanceOwner !== "supplier" && bundle.allowanceOwner !== "own") {
      violations.push({ code: "CT-5", kind: "fail", detail: "Владелец припуска не указан" });
      return violations;
    }
    for (const piece of bundle.pieces) {
      if (bundle.allowanceOwner === "own" && piece.seamAllowance.mm <= 0) {
        violations.push({
          code: "CT-5",
          kind: "fail",
          detail: `Деталь «${piece.name}»: владелец припуска — мы, но припуск не задан`,
        });
      }
      if (bundle.allowanceOwner === "supplier" && piece.seamAllowance.mm > 0) {
        violations.push({
          code: "CT-5",
          kind: "fail",
          detail: `Деталь «${piece.name}»: припуск нарисован поставщиком, но припуск задан и у нас — двойной`,
        });
      }
    }
    void fixture;
    return violations;
  },
};

/** CT-6: детерминизм: два прогона — одна геометрия. */
const ct6: ContractCase = {
  id: "CT-6",
  title: "Детерминизм",
  catches: "Float и порядок обхода",
  status: "implemented",
  run(adapter, fixture) {
    const violations: ContractViolation[] = [];
    const first = adapter.compile(
      fixture.program,
      adapter.mapMeasurements(fixture.measurements, fixture.program)
    );
    const second = adapter.compile(
      fixture.program,
      adapter.mapMeasurements(fixture.measurements, fixture.program)
    );
    if (first.pieces.length !== second.pieces.length) {
      violations.push({
        code: "CT-6",
        kind: "fail",
        detail: "Число деталей разошлось между прогонами",
      });
      return violations;
    }
    for (let i = 0; i < first.pieces.length; i++) {
      const a = first.pieces[i];
      const b = second.pieces[i];
      if (a.outline.length !== b.outline.length) {
        violations.push({
          code: "CT-6",
          kind: "fail",
          detail: `Деталь «${a.name}»: разное число сегментов между прогонами`,
        });
        continue;
      }
      for (let s = 0; s < a.outline.length; s++) {
        const pa = segmentPoints(a.outline[s]);
        const pb = segmentPoints(b.outline[s]);
        for (let k = 0; k < Math.min(pa.length, pb.length); k++) {
          const delta = distance(pa[k], pb[k]);
          if (delta > 0.1) {
            violations.push({
              code: "CT-6",
              kind: "fail",
              detail: `Деталь «${a.name}»: точка ${k} сегмента ${s} уехала на ${delta.toFixed(3)} мм между прогонами`,
            });
            break;
          }
        }
      }
    }
    return violations;
  },
};

/**
 * CT-7: кусочный Липшиц.
 *
 * Проверка идёт по факту, а не по формулировке: мерка двигается с шагом
 * 1 мм в обе стороны, и на каждом шаге измеряется, насколько сдвинулась
 * геометрия (§5.8).
 *
 * Два состояния честно различаются:
 *
 * — отклик не больше константы Липшица — внутри ветки, всё в порядке;
 * — отклик больше константы — построение разрывно, и этот разрыв обязан быть
 *   заявленным в карте ветвлений. Не заявлен — ошибка.
 *
 * Проверка «одна точка с шагом 1 мм» была бы тождеством: константа
 * измерена на той же точке, поэтому превысить её можно только на другой мерке.
 * Сканирование диапазона даёт проверке настоящую силу: разрыв, возникший
 * после правки кода, попадает в новое значение мерки, которого в карте нет.
 */
const ct7: ContractCase = {
  id: "CT-7",
  title: "Кусочный Липшиц",
  catches: "Разрывные правила построения; ложные падения на snap и кламп",
  status: "implemented",
  run(adapter, fixture) {
    const violations: ContractViolation[] = [];
    const measurement = fixture.lipschitzMeasurement;
    const base = fixture.measurements[measurement ?? ""];
    if (!measurement || base === undefined) {
      return [
        {
          code: "CT-7",
          kind: "unverifiable",
          detail: "Не указана мерка для сканирования: непрерывность не проверяется",
        },
      ];
    }
    if (fixture.lipschitzL === undefined) {
      return [
        {
          code: "CT-7",
          kind: "unverifiable",
          detail:
            "Заявленная константа Липшица для класса не измерена: " +
            "проверка не может ни пройти, ни провалиться по заявленной причине",
        },
      ];
    }

    const stepMm = fixture.lipschitzStepMm ?? 1;
    const rangeMm = fixture.lipschitzRangeMm ?? 5;
    const limit = fixture.lipschitzL;

    const build = (valueMm: number): GeometryBundle => {
      const shifted = { ...fixture.measurements, [measurement]: valueMm };
      return adapter.compile(fixture.program, adapter.mapMeasurements(shifted, fixture.program));
    };

    // Значения мерки: от base − range до base + range с шагом stepMm.
    const values: number[] = [];
    const steps = Math.round((rangeMm * 2) / stepMm);
    for (let i = 0; i <= steps; i++) {
      values.push(Number((base - rangeMm + i * stepMm).toFixed(6)));
    }

    let previous = build(values[0]);
    for (let i = 1; i < values.length; i++) {
      const current = build(values[i]);
      const shift = maxGeometryShift(previous, current);
      previous = current;
      // Сравнение с эпсилоном: константа измерена тем же способом, что и
      // отклик, и без эпсилона равенство на границе читалось бы как превышение.
      if (shift <= limit + 1e-9) continue;

      // Отклик больше константы: построение разрывно. Такой разрыв обязан быть
      // заявленным — иначе это тот самый «незадекларированный скачок», который
      // гейт 11 ловит.
      const declared = fixture.branchMap
        ? declaredBranchAt(
            fixture.branchMap,
            fixture.program.templateId,
            measurement,
            values[i],
            stepMm
          )
        : undefined;
      if (declared) continue;

      violations.push({
        code: "CT-7",
        kind: "fail",
        detail:
          `Мерка «${measurement}» ${values[i - 1]} → ${values[i]} мм сдвинула геометрию на ` +
          `${Number.isFinite(shift) ? shift.toFixed(2) : "бесконечность"} мм ` +
          `(заявленный предел ${limit} мм), и этот скачок не заявлен в карте ветвлений`,
      });
    }
    return violations;
  },
};

/** CT-8: раунд-трип карты мерок. */
const ct8: ContractCase = {
  id: "CT-8",
  title: "Раунд-трип карты мерок",
  catches: "Смеси см и мм, углы и дуги; тождество на map-функции",
  status: "implemented",
  run(adapter, fixture, bundle, mapped: MappedMeasurements) {
    const violations: ContractViolation[] = [];
    // Обратный перевод: мерка поставщика → наша мерка.
    const reverse = new Map<string, { ourKey: string; toleranceMm: number }>();
    for (const loss of mapped.lossy) {
      reverse.set(loss.to, { ourKey: loss.from, toleranceMm: loss.toleranceMm ?? 0 });
    }
    for (const [supplierKey, value] of Object.entries(mapped.mapped)) {
      const back = reverse.get(supplierKey);
      if (!back) continue;
      const original = fixture.measurements[back.ourKey];
      if (original === undefined) continue;
      const delta = Math.abs(original - value);
      if (delta > back.toleranceMm) {
        violations.push({
          code: "CT-8",
          kind: "fail",
          detail:
            `Мерка «${back.ourKey}»: было ${original} мм, после раунд-трипа ${value} мм ` +
            `(допуск ${back.toleranceMm} мм)`,
        });
      }
    }
    void bundle;
    void adapter;
    return violations;
  },
};

/** CT-9: кламп-детектор. */
const ct9: ContractCase = {
  id: "CT-9",
  title: "Кламп-детектор",
  catches: "Молчаливый clamp min/max",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    const tolerance = fixture.clampToleranceMm ?? 0.01;
    for (const [name, achieved] of Object.entries(bundle.achievedOptions)) {
      const requested = fixture.program.options[name];
      if (requested === undefined) continue;
      const delta = Math.abs(achieved - requested);
      if (delta > tolerance) {
        violations.push({
          code: "CT-9",
          kind: "fail",
          detail: `Опция «${name}»: просили ${requested}, получили ${achieved} (кламп ${delta.toFixed(3)})`,
        });
      }
    }
    return violations;
  },
};

/** CT-10: вынесен в печатные тесты. */
const ct10: ContractCase = {
  id: "CT-10",
  title: "Калибровка печати",
  catches: "—",
  status: "moved",
  note: "Свойство нашего экспорта, а не поставщика: проверяется в печатных тестах (§2.4).",
  run: () => [],
};

/** CT-11: ориентация шва. */
const ct11: ContractCase = {
  id: "CT-11",
  title: "Ориентация шва",
  catches: "Right-to-wrong стыки, зеркальный импорт",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    for (const [nameA, nameB] of fixture.asymmetricPairs ?? []) {
      const a = bundle.pieces.find((p) => p.id === nameA);
      const b = bundle.pieces.find((p) => p.id === nameB);
      if (!a || !b) {
        violations.push({
          code: "CT-11",
          kind: "fail",
          detail: `Ожидаемые детали «${nameA}» и «${nameB}» не найдены в комплекте`,
        });
        continue;
      }
      const boundsA = pieceBounds(a);
      const boundsB = pieceBounds(b);
      const widthA = boundsA.maxX - boundsA.minX;
      const heightA = boundsA.maxY - boundsA.minY;
      const widthB = boundsB.maxX - boundsB.minX;
      const heightB = boundsB.maxY - boundsB.minY;
      const mirrored = Math.abs(widthA - heightB) < 0.5 && Math.abs(heightA - widthB) < 0.5;
      if (mirrored) {
        violations.push({
          code: "CT-11",
          kind: "fail",
          detail: `Детали «${nameA}» и «${nameB}» зеркальны друг другу: импорт перевернул ориентацию`,
        });
      }
    }
    return violations;
  },
};

/** CT-12: комплектность по факту. */
const ct12: ContractCase = {
  id: "CT-12",
  title: "Комплектность по факту",
  catches: "Частичный чертёж из-за only/hide(); ожидание из выхода = тавтология",
  status: "implemented",
  run(_adapter, fixture, bundle) {
    const violations: ContractViolation[] = [];
    const actual = bundle.pieces.map((p) => p.id).sort();
    const expected = fixture.expectedPieces.map((p) => p.id).sort();
    const missing = expected.filter((id) => !actual.includes(id));
    const extra = actual.filter((id) => !expected.includes(id));
    if (missing.length > 0) {
      violations.push({
        code: "CT-12",
        kind: "fail",
        detail: `Не хватает деталей: ${missing.join(", ")}`,
      });
    }
    if (extra.length > 0) {
      violations.push({
        code: "CT-12",
        kind: "fail",
        detail: `Лишние детали: ${extra.join(", ")}`,
      });
    }
    for (const expectation of fixture.expectedPieces) {
      const piece = bundle.pieces.find((p) => p.id === expectation.id);
      if (!piece) continue;
      if (expectation.minSegments !== undefined && piece.outline.length < expectation.minSegments) {
        violations.push({
          code: "CT-12",
          kind: "fail",
          detail: `Деталь «${expectation.id}»: контур короче ожидаемого (${piece.outline.length} сегментов)`,
        });
      }
    }
    return violations;
  },
};

/** Все проверки набора — по каталогу §2.4, в сквозной нумерации. */
export const CONTRACT_CASES: ContractCase[] = [
  ct1,
  ct2,
  ct3,
  ct4,
  ct5,
  ct6,
  ct7,
  ct8,
  ct9,
  ct10,
  ct11,
  ct12,
];

/** Итог прогона набора. */
export type ContractReport = {
  /** Нарушения по проверкам. */
  violations: ContractViolation[];
  /** Проверки, которые нечем проверять. */
  unverifiable: ContractViolation[];
  /** Проверки, которые не реализованы или вынесены. */
  skipped: Array<{ id: string; title: string; status: ContractCase["status"]; note?: string }>;
  /** Проверки, которые прошли. */
  passed: string[];
};

/**
 * Прогон набора против адаптера.
 *
 * Набор один, адаптеры подключаются параметризованно: тот же код проверяет и
 * FreeSewing, и GarmentCode, и нашу базу.
 */
export function runContractKit(adapter: SupplierAdapter, fixture: ContractFixture): ContractReport {
  const mapped = adapter.mapMeasurements(fixture.measurements, fixture.program);
  const bundle = adapter.compile(fixture.program, mapped);
  const violations: ContractViolation[] = [];
  const unverifiable: ContractViolation[] = [];
  const skipped: ContractReport["skipped"] = [];
  const passed: string[] = [];

  for (const contractCase of CONTRACT_CASES) {
    if (contractCase.status !== "implemented") {
      skipped.push({
        id: contractCase.id,
        title: contractCase.title,
        status: contractCase.status,
        ...(contractCase.note ? { note: contractCase.note } : {}),
      });
      continue;
    }
    const found = contractCase.run(adapter, fixture, bundle, mapped);
    const hard = found.filter((v) => v.kind === "fail");
    const soft = found.filter((v) => v.kind === "unverifiable");
    violations.push(...hard);
    unverifiable.push(...soft);
    if (hard.length === 0 && soft.length === 0) passed.push(contractCase.id);
  }

  return { violations, unverifiable, skipped, passed };
}
