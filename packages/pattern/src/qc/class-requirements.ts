/**
 * Гейт «класс не подменён».
 *
 * Человек просит одно изделие, а система строит другое — и отдаёт это как
 * ответ. Так было с юбкой-карандаш: просили «юбку-карандаш», а получали
 * прямоугольник, и контролёр молчал, потому что проверка класса читала
 * реестр не по тому ключу и всегда возвращала пустой список.
 *
 * Гейт работает так:
 *
 * 1. Класс берётся из спецификации: человек назвал изделие — класс назван.
 * 2. Из выкройки вычисляются **признаки**: что в ней реально есть. Признак
 *    либо найден, либо его нет — догадок здесь нет.
 * 3. Обязательные элементы класса сверяются с признаками, а правила класса
 *    проверяются по геометрии.
 * 4. Не хватает чего-то обязательного — это ошибка: такое изделие сшить
 *    нельзя, и выгрузка блокируется.
 *
 * Проверка живёт только там, где класс назван. Изделие, класс которого не
 * назвали, проверять не на что: правило молчит, и это молчание честное.
 */

import type {
  PatternPiece,
  DesignSpec,
  Point,
  QcIssue,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { readRegistry } from "@shveyka/core/registry/registry";

/** Требования к классу изделия — как они лежат в реестре. */
export type ClassRequirement = {
  /** Название класса для человека. */
  label: string;
  /** Идентификаторы обязательных элементов. */
  requiredElements: string[];
  /** Правила класса: имя правила → его параметры. */
  rules: Record<string, unknown>;
  /** Обязательные параметры спецификации для этого класса. */
  requiredSpec?: Partial<{
    sleeve: string[];
    collar: string[];
    closure: string[];
    dartPlacement: string[];
    silhouette: string[];
    waistFinish: string[];
  }>;
  /** Запрещённые параметры спецификации для этого класса. */
  forbiddenSpec?: Partial<{
    sleeve: string[];
    collar: string[];
    closure: string[];
    dartPlacement: string[];
    silhouette: string[];
    waistFinish: string[];
  }>;
};

/** Реестр требований к классам. */
export type ClassRequirementsRegistry = {
  version: string;
  updatedAt: string;
  note: string;
  classes: Record<string, ClassRequirement>;
};

/** Реестр требований к классам изделий. */
export function classRequirements(): ClassRequirementsRegistry {
  return readRegistry<ClassRequirementsRegistry>("class-requirements.json");
}

/**
 * Признаки, которые видно в выкройке.
 *
 * Словарь признаков закрытый: каждый признак — проверяемое свойство
 * построенных деталей, а не пожелание.
 */
export const CLASS_FEATURES = [
  /** Есть деталь-пояс. */
  "waistband",
  /** Есть вытачки или сужение по талии. */
  "waist-darts-or-taper",
  /** Есть рукав. */
  "sleeve",
  /** Есть воротник или лацкан. */
  "collar-or-lapel",
  /** Есть застёжка. */
  "closure",
  /** Есть формообразующее по груди: вытачка выше талии или рельеф. */
  "bust-dart-or-princess",
] as const;

/** Признак изделия: либо найден, либо нет. */
export type ClassFeature = (typeof CLASS_FEATURES)[number];

/** Название признака для человека. */
const FEATURE_LABELS: Record<ClassFeature, string> = {
  waistband: "пояс",
  "waist-darts-or-taper": "вытачки или сужение по талии",
  sleeve: "рукав",
  "collar-or-lapel": "воротник или лацкан",
  closure: "застёжка",
  "bust-dart-or-princess": "вытачка или рельеф по груди",
};

/** Класс изделия: из спецификации или по её виду изделия. */
export function classOfSpec(spec: DesignSpec): string | null {
  if (spec.garmentClass) return spec.garmentClass;
  const garment = spec.garment as string;
  const silhouette = spec.silhouette as string;
  if (garment === "skirt" && silhouette === "straight") return "pencil-skirt";
  if (garment === "skirt" && silhouette === "circle") return "gored-skirt";
  if (garment === "dress" && silhouette === "aline") return "a-line-dress";
  if (garment === "jacket" || garment === "coat") {
    // Жакет прямого/коробчатого силуэта: без вытачек по груди, со застёжкой
    if (silhouette === "straight") return "boxy-jacket";
    return "fitted-jacket";
  }
  return null;
}

/**
 * Проверка обязательных элементов класса.
 *
 * Возвращает замечания контролёра: пустой список — класс соблюдён.
 */
export function checkClassRequirements(pieces: PatternPiece[], spec: DesignSpec): QcIssue[] {
  const issues: QcIssue[] = [];

  const classId = classOfSpec(spec);
  if (!classId) return issues;

  const registry = classRequirements();
  const requirement = registry.classes[classId];
  if (!requirement) return issues;

  const features = detectFeatures(pieces);

  for (const element of requirement.requiredElements) {
    if (features.has(element as ClassFeature)) continue;
    const label = FEATURE_LABELS[element as ClassFeature] ?? element;
    issues.push({
      level: "error",
      code: "CLASS_SUBSTITUTION",
      human:
        `Изделие класса «${requirement.label}» должно иметь ${label}, ` +
        `а в выкройке этого нет. Подмена класса недопустима: сшить такое нельзя.`,
      pieces: pieces.map((piece) => piece.id),
      source: { book: "class-requirements.json", page: 1 },
    });
  }

  issues.push(...checkClassRules(pieces, requirement));

  return issues;
}

/**
 * Правила класса: проверки по геометрии.
 *
 * Числа правил приходят из реестра: в коде их нет, иначе правило можно было
 * бы «подвинуть» вместе с кодом.
 */
function checkClassRules(pieces: PatternPiece[], requirement: ClassRequirement): QcIssue[] {
  const issues: QcIssue[] = [];

  const panels = bodyPieces(pieces);

  const panelsMin = requirement.rules["panels-min"] as { count?: number } | undefined;
  if (panelsMin?.count !== undefined && panels.length < panelsMin.count) {
    issues.push({
      level: "error",
      code: "CLASS_SUBSTITUTION",
      human:
        `Для класса «${requirement.label}» нужно минимум ${panelsMin.count} деталей корпуса, ` +
        `а построено ${panels.length}.`,
      pieces: pieces.map((piece) => piece.id),
      source: { book: "class-requirements.json", page: 1 },
    });
  }

  const dartsMin = requirement.rules["darts-or-taper-min"] as { count?: number } | undefined;
  if (dartsMin?.count !== undefined) {
    const shaped = pieces.filter((piece) => hasDarts(piece) || hasTaper(piece)).length;
    if (shaped < dartsMin.count) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» нужна хотя бы ${dartsMin.count} деталь с вытачками ` +
          `или сужением по талии. Без них изделие — прямоугольник.`,
        pieces: pieces.map((piece) => piece.id),
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  const flareMin = requirement.rules["flare-ratio-min"] as { value?: number } | undefined;
  if (flareMin?.value !== undefined) {
    const ratio = flareRatio(pieces);
    if (ratio < flareMin.value) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» подол должен быть шире линии талии ` +
          `минимум в ${flareMin.value} раза. Сейчас отношение низа к верху: ${ratio.toFixed(2)}.`,
        pieces: pieces.map((piece) => piece.id),
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  if (requirement.rules["smooth-top-corners"] !== undefined) {
    const sharp = panels.filter((piece) => !hasSmoothedTopCorners(piece));
    if (sharp.length > 0) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» верхние углы деталей должны быть сглажены: ` +
          `острый угол в талии не сшивается.`,
        pieces: sharp.map((piece) => piece.id),
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  // Запрет формообразующего по груди для жакта прямого/коробчатого силуэта
  if (requirement.rules["forbidden-bust-shaping"] !== undefined) {
    const withBustShaping = panels.filter((piece) => hasBustShaping(piece));
    if (withBustShaping.length > 0) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» не допускаются вытачки и рельефные швы по груди. ` +
          `Найдено деталей с формообразующим по груди: ${withBustShaping.length}.`,
        pieces: withBustShaping.map((piece) => piece.id),
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  return issues;
}

/** Детали корпуса: всё, что не пояс, не рукав, не воротник и не подкладка. */
function bodyPieces(pieces: PatternPiece[]): PatternPiece[] {
  return pieces.filter((piece) => {
    const klass = piece.pieceClass?.klass;
    if (klass === undefined) return true;
    return !["waistband", "sleeve", "collar", "collar-stand", "lining", "interfacing"].includes(
      klass
    );
  });
}

/** Есть ли у детали вытачки. */
function hasDarts(piece: PatternPiece): boolean {
  return (piece.darts?.length ?? 0) > 0;
}

/**
 * Есть ли сужение по талии.
 *
 * Признак считается по рёбрам детали: если ребро «waist» короче ребра
 * «top», деталь сужается к талии. У юбки-карандаш это и есть посадка.
 */
function hasTaper(piece: PatternPiece): boolean {
  const waist = edgeLength(piece, "waist");
  const top = edgeLength(piece, "top");
  if (waist === null || top === null) return false;
  return waist < top;
}

/**
 * Отношение низа к верху: во сколько раз подол шире линии талии.
 *
 * Ноль означает «измерить нечего»: правило, которому нечем мерить, не
 * выдаёт ошибку, а объявляет измерение невозможным.
 */
function flareRatio(pieces: PatternPiece[]): number {
  let hem = 0;
  let waist = 0;
  for (const piece of bodyPieces(pieces)) {
    hem = Math.max(hem, edgeLength(piece, "hem") ?? 0);
    waist = Math.max(waist, edgeLength(piece, "waist") ?? edgeLength(piece, "top") ?? 0);
  }
  if (waist <= 0) return 0;
  return hem / waist;
}

/**
 * Сглажены ли верхние углы детали.
 *
 * Угол сглажен, если ребро, сходящееся с линией талии, — кривая. У клиньевой
 * юбки это округление угла в талии: острый угол там не сшивается.
 *
 * Проверка идёт по соседству в контуре: контур замкнут и упорядочен, поэтому
 * соседи линии талии — это ровно те два ребра, что сходятся с ней в углах.
 */
function hasSmoothedTopCorners(piece: PatternPiece): boolean {
  const index = piece.outline.findIndex(
    (segment) => segment.name === "waist" || segment.name === "top"
  );
  if (index < 0) return false;
  const count = piece.outline.length;
  const before = piece.outline[(index - 1 + count) % count];
  const after = piece.outline[(index + 1) % count];
  return isCurve(before) || isCurve(after);
}

/** Кривая ли это ребро. */
function isCurve(segment: Segment): boolean {
  return segment.kind === "bezier" || segment.kind === "arc";
}

/**
 * Концы сегмента.
 *
 * У прямой и кривой они заданы, у дуги — вычисляются по центру и углам.
 */
function segmentEndpoints(segment: Segment): { a: Point; b: Point } | null {
  if (segment.kind === "line" || segment.kind === "bezier") {
    return { a: segment.a, b: segment.b };
  }
  if (segment.kind === "arc") {
    return {
      a: {
        x: segment.center.x + segment.r * Math.cos(segment.from),
        y: segment.center.y + segment.r * Math.sin(segment.from),
      },
      b: {
        x: segment.center.x + segment.r * Math.cos(segment.to),
        y: segment.center.y + segment.r * Math.sin(segment.to),
      },
    };
  }
  return null;
}

/** Длина ребра детали по имени; `null`, если такого ребра нет. */
function edgeLength(piece: PatternPiece, name: string): number | null {
  const segment = piece.outline.find((item) => item.name === name);
  if (!segment) return null;
  return segmentLength(segment);
}

/** Длина сегмента: прямая, дуга или кривая. */
function segmentLength(segment: Segment): number {
  if (segment.kind === "line") {
    return Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
  }
  if (segment.kind === "arc") {
    return segment.r * Math.abs(segment.to - segment.from);
  }
  if (segment.kind === "bezier") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    // Хорда — нижняя оценка длины кривой; для сравнения ширин этого
    // достаточно, а «настоящую» длину без квадратуры считать незачем.
    return Math.hypot(dx, dy);
  }
  return 0;
}

/**
 * Признаки изделия по построенным деталям.
 *
 * Каждый признак выводится из того, что в выкройке есть на самом деле.
 */
export function detectFeatures(pieces: PatternPiece[]): Set<string> {
  const features = new Set<string>();

  for (const piece of pieces) {
    const klass = piece.pieceClass?.klass;
    const name = piece.name.toLowerCase();

    if (klass === "waistband" || /пояс|waistband/.test(name)) {
      features.add("waistband");
    }
    if (klass === "sleeve" || /рукав|sleeve/.test(name)) {
      features.add("sleeve");
    }
    if (
      klass === "collar" ||
      klass === "collar-stand" ||
      /воротник|лацкан|collar|lapel/.test(name)
    ) {
      features.add("collar-or-lapel");
    }
    if (klass === "placket" || /молния|застёжк|застежк|placket|zip/.test(name)) {
      features.add("closure");
    }
    if (hasDarts(piece) || hasTaper(piece)) {
      features.add("waist-darts-or-taper");
    }
    if (hasBustShaping(piece)) {
      features.add("bust-dart-or-princess");
    }
  }

  return features;
}

/**
 * Есть ли в детали формообразующее по груди.
 *
 * Это вытачка с вершиной выше талии или рельефный шов: и то и другое
 * придаёт детали форму по груди. Обычная вытачка по талии — не то.
 *
 * Ось Y в построителях направлена вверх (см. `archetypes/builders.ts`),
 * поэтому выше линии талии — это большее y. Раньше сравнение было обратным,
 * и вытачка по талии засчитывалась как вытачка по груди: гейт прощал ровно
 * то, чего в жакете нет.
 */
function hasBustShaping(piece: PatternPiece): boolean {
  if (hasDarts(piece)) {
    const waistSegment = piece.outline.find((segment) => segment.name === "waist");
    if (!waistSegment) return true;
    const ends = segmentEndpoints(waistSegment);
    if (!ends) return true;
    for (const dart of piece.darts) {
      const waistY = waistYAt(waistSegment, dart.apex.x) ?? Math.min(ends.a.y, ends.b.y);
      if (dart.apex.y > waistY) return true;
    }
  }
  return piece.outline.some((segment) => /princess|рельеф|боков/i.test(segment.name ?? ""));
}

/**
 * Y линии талии в точке x.
 *
 * Для прямой — интерполяция: линия талии может идти с наклоном. Для кривой
 * берётся меньший из концов: кривая ниже прямой, и вершина вытачки над её
 * концом — точно над талией.
 */
function waistYAt(segment: Segment, x: number): number | null {
  const ends = segmentEndpoints(segment);
  if (!ends) return null;
  const { a, b } = ends;
  if (segment.kind !== "line") return Math.min(a.y, b.y);
  if (b.x === a.x) return Math.min(a.y, b.y);
  const t = (x - a.x) / (b.x - a.x);
  if (t < 0 || t > 1) return Math.min(a.y, b.y);
  return a.y + (b.y - a.y) * t;
}

/**
 * Предварительная проверка спецификации против требований класса (pre-gate).
 *
 * Проверяет объявленные параметры спецификации (dartPlacement, sleeve, collar,
 * closure, silhouette) на соответствие требованиям класса ДО компиляции.
 * Если противоречие — возвращает ошибку с предложением переклассификации
 * или честного отказа.
 */
export function checkClassSpecPreGate(
  spec: DesignSpec,
  requestedClass: string | null
): { ok: boolean; issues: QcIssue[]; suggestedClass?: string | null } {
  const issues: QcIssue[] = [];

  if (!requestedClass) return { ok: true, issues: [] };

  const registry = classRequirements();
  const requirement = registry.classes[requestedClass];
  if (!requirement) return { ok: true, issues: [] };

  // Проверка обязательных параметров спецификации
  if (requirement.requiredSpec) {
    const req = requirement.requiredSpec;
    if (req.sleeve && spec.sleeve && !req.sleeve.includes(spec.sleeve)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» нужен рукав: ${req.sleeve.join(" или ")}, ` +
          `а указано: ${spec.sleeve}.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
    if (req.closure && spec.closure && !req.closure.includes(spec.closure)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» нужна застёжка: ${req.closure.join(" или ")}, ` +
          `а указана: ${spec.closure}.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
    if (req.silhouette && spec.silhouette && !req.silhouette.includes(spec.silhouette)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» нужен силуэт: ${req.silhouette.join(" или ")}, ` +
          `а указан: ${spec.silhouette}.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  // Проверка запрещённых параметров спецификации
  if (requirement.forbiddenSpec) {
    const forb = requirement.forbiddenSpec;
    if (
      forb.dartPlacement &&
      spec.dartPlacement &&
      forb.dartPlacement.includes(spec.dartPlacement)
    ) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» не допускается расположение вытачек «${spec.dartPlacement}». ` +
          `Замысел противоречит классу: отрицание вытачек требует класса без вытачек.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
    if (forb.silhouette && spec.silhouette && forb.silhouette.includes(spec.silhouette)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human: `Для класса «${requirement.label}» не допускается силуэт «${spec.silhouette}».`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
    if (forb.waistFinish && spec.waistFinish && forb.waistFinish.includes(spec.waistFinish)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» не допускается обработка талии «${spec.waistFinish}». ` +
          `Запрошенный класс требует пояс или иную обработку талии.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
    if (forb.closure && spec.closure && forb.closure.includes(spec.closure)) {
      issues.push({
        level: "error",
        code: "CLASS_SUBSTITUTION",
        human:
          `Для класса «${requirement.label}» не допускается отсутствие застёжки. ` +
          `Запрошенный класс требует застёжку.`,
        pieces: [],
        source: { book: "class-requirements.json", page: 1 },
      });
    }
  }

  if (issues.length > 0) {
    // Попытка переклассификации: ищем класс, который подходит под текущие параметры
    const suggested = findCompatibleClass(spec, requestedClass);
    return { ok: false, issues, suggestedClass: suggested };
  }

  return { ok: true, issues: [] };
}

/**
 * Поиск совместимого класса для заданных параметров спецификации.
 *
 * Возвращает идентификатор класса, который не противоречит объявленным
 * параметрам, или null, если подходящего класса нет.
 */
function findCompatibleClass(spec: DesignSpec, excludeClass: string): string | null {
  const registry = classRequirements();
  for (const [classId, requirement] of Object.entries(registry.classes)) {
    if (classId === excludeClass) continue;

    let compatible = true;

    if (requirement.requiredSpec) {
      const req = requirement.requiredSpec;
      if (req.sleeve && spec.sleeve && !req.sleeve.includes(spec.sleeve)) compatible = false;
      if (req.closure && spec.closure && !req.closure.includes(spec.closure)) compatible = false;
      if (req.silhouette && spec.silhouette && !req.silhouette.includes(spec.silhouette))
        compatible = false;
    }
    if (requirement.forbiddenSpec) {
      const forb = requirement.forbiddenSpec;
      if (
        forb.dartPlacement &&
        spec.dartPlacement &&
        forb.dartPlacement.includes(spec.dartPlacement)
      )
        compatible = false;
      if (forb.silhouette && spec.silhouette && forb.silhouette.includes(spec.silhouette))
        compatible = false;
    }

    if (compatible) return classId;
  }
  return null;
}
