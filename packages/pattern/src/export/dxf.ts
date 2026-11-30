import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { flattenPath, pathBBox, type Point, type Segment } from "../geometry/path";
import { pieceAllowance } from "./svg";

/**
 * Выгрузка выкройки в DXF R12 (AC1009) — формат, который читают резаки и
 * лазеры.
 *
 * Зачем нужен DXF рядом с PDF и SVG: это единственный формат, который
 * производство принимает без человека. Человек отдаёт файл в цех, и оттуда
 * деталь режут без участия человека. Поэтому требования жёсткие: версия R12
 * (её понимает любой станок и любой редактор), только классические POLYLINE с
 * вершинами, никаких сущностей R14+ и предсказуемое форматирование чисел.
 * Файл, который открывается, но не режется, хуже, чем файла нет.
 *
 * Что попадает в файл:
 *
 * - контур детали (линия шва) — POLYLINE на слое `PIECE_<n>`;
 * - контур припуска — POLYLINE на слое `ALLOWANCE_PIECE_<n>`;
 * - долевая, линия сгиба и подписи — на слое `MARKING_PIECE_<n>`;
 * - заголовок документа — текстом на слое `TITLE`.
 *
 * Чего в файле нет: надсечек. Они нужны для совмещения деталей при сборке,
 * но не нужны резаку, а на кривом ребре надсечка превратилась бы в
 * отдельную геометрию, которую нечем проверить. Надсечки остаются в PDF и SVG.
 */

/** Версия DXF: R12 (AC1009). */
export const DXF_VERSION = "AC1009";

/**
 * Допуск отклонения ломаной от кривой, миллиметры.
 *
 * Дуга разбивается на столько отрезков, чтобы стрела прогиба (расстояние от
 * хорды до дуги) не превышала 0,05 мм — это в семь раз тоньше линии реза,
 * поэтому спрятать огрех в файл нельзя. Прямые и кубические Безье берутся
 * правилом `flattenSegment`: отрезок — одна хорда, Безье — 24 шага.
 */
export const DXF_CHORD_TOLERANCE_MM = 0.05;

/** Высота подписи, миллиметры. */
const TEXT_HEIGHT_MM = 4;

/** Отступ подписи от угла детали, миллиметры. */
const TEXT_INSET_MM = 6;

/** Длина пера стрелки долевой, миллиметры. */
const GRAIN_ARROW_MM = 14;

/** Единицы координат в файле. */
export type DxfUnits = "mm" | "inch";

/** Габариты выкройки, миллиметры. */
export type DxfBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

/** Параметры выгрузки. */
export type DxfOptions = {
  /** Заголовок документа: подпись на слое `TITLE`. */
  title?: string;
  /** Единицы координат в файле. По умолчанию миллиметры. */
  units?: DxfUnits;
};

/**
 * Число в файле: ровно три знака после запятой, разделитель — точка.
 *
 * Три знака — это 0,001 мм: разрешение тоньше любого резака, но файл
 * остаётся предсказуемым (у всех координат одинаковое число знаков), и в
 * нём не появляется «-0.000» или «1e-7», из-за которых файл перестаёт быть
 * читаемым глазами.
 */
const DXF_DECIMALS = 3;

/** Форматирование числа для файла. */
function formatNumber(value: number): string {
  const text = value.toFixed(DXF_DECIMALS);
  // Минус у нуля («-0.000») читается как ошибка, а ноль — как ноль.
  return Number(text) === 0 ? (0).toFixed(DXF_DECIMALS) : text;
}

/**
 * Имя слоя линии шва детали.
 *
 * Настоящий стандарт ASTM D6673 (AAMA) называет слои по номерам деталей и
 * различает линию шва, внутренние линии и слой припуска разными соглашениями.
 * Здесь взят тот же принцип, но с префиксами: имя слоя должно читаться и в
 * списке слоёв программы, и в выпадающем списке подготовки к раскрою, где
 * голое «1» ничего не значит.
 */
export function pieceLayer(pieceNumber: number): string {
  return `PIECE_${pieceNumber}`;
}

/** Имя слоя контура припуска детали. */
export function allowanceLayer(pieceNumber: number): string {
  return `ALLOWANCE_PIECE_${pieceNumber}`;
}

/** Имя слоя меток детали: долевая, линия сгиба, подписи. */
export function markingLayer(pieceNumber: number): string {
  return `MARKING_PIECE_${pieceNumber}`;
}

/** Имя слоя заголовка документа. */
const TITLE_LAYER = "TITLE";

/**
 * Габариты выкройки, миллиметры.
 *
 * Считаются по линии шва деталей: припуск — это зона вокруг детали, а сама
 * деталь — это то, что вырезают по размеру. Контур припуска может выходить
 * за эти границы на ширину припуска; в HEADER границы служат подсказкой для
 * программ просмотра, а резак всё равно режет по слоям.
 */
export function dxfBounds(pieces: PatternPiece[]): DxfBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const piece of pieces) {
    const box = pathBBox(piece.outline);
    minX = Math.min(minX, box.minX);
    minY = Math.min(minY, box.minY);
    maxX = Math.max(maxX, box.maxX);
    maxY = Math.max(maxY, box.maxY);
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Вершины контура для POLYLINE.
 *
 * Кривые превращаются в ломаную: в POLYLINE R12 нет ни дуг, ни Безье
 * (ARC и SPLINE в файле есть, но поддержка у резаков и лазеров куда хуже,
 * чем у ломаной). Правило разбиения — то же, что и у всего остального в
 * приложении (`flattenPath`): дуга — по допуску 0,05 мм, кубическая Безье —
 * 24 шага на сегмент. Один и тот же контур даёт один и тот же результат в
 * PDF, SVG и DXF, поэтому чертёж можно сверять, не пересчитывая геометрию.
 *
 * Контур замкнут: первая точка повторяется последней.
 */
export function sampleOutline(segments: Segment[], tolerance = DXF_CHORD_TOLERANCE_MM): Point[] {
  const points = flattenPath(segments, tolerance);
  if (points.length === 0) return points;
  const first = points[0];
  const last = points[points.length - 1];
  // Контур может быть «почти замкнут»: последнюю точку приравниваем к первой,
  // чтобы POLYLINE действительно замыкалась, а не только выглядела замкнутой.
  if (first.x !== last.x || first.y !== last.y) {
    points.push({ x: first.x, y: first.y });
  }
  return points;
}

/** Пишет пару «код-значение». */
type Tag = (code: number, value: string | number) => void;

/**
 * Записывает замкнутую POLYLINE классического вида R12.
 *
 * Форма выбрана именно R12: у POLYLINE есть флаг «замкнута», а вершины идут
 * отдельными сущностями VERTEX. LWPOLYLINE появился только в R14, и часть
 * резаков его просто не читает.
 */
function writePolyline(tag: Tag, layer: string, points: Point[], scale: number): void {
  tag(0, "POLYLINE");
  tag(8, layer);
  tag(66, 1); // дальше идут вершины
  tag(70, 1); // контур замкнут
  // Опорная точка ломаной: в R12 она обязательна, иначе часть редакторов
  // не знает, откуда начинать обход.
  tag(10, "0.000");
  tag(20, "0.000");
  tag(30, "0.000");
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    tag(0, "VERTEX");
    tag(8, layer);
    tag(10, formatNumber(point.x * scale));
    tag(20, formatNumber(point.y * scale));
    tag(30, "0.000");
    // Флаг «вершина замкнутой ломаной» ставится только на последней.
    tag(70, index === points.length - 1 ? 1 : 0);
  }
  tag(0, "SEQEND");
  tag(8, layer);
}

/** Записывает отрезок. */
function writeLine(tag: Tag, layer: string, from: Point, to: Point, scale: number): void {
  tag(0, "LINE");
  tag(8, layer);
  tag(10, formatNumber(from.x * scale));
  tag(20, formatNumber(from.y * scale));
  tag(30, "0.000");
  tag(11, formatNumber(to.x * scale));
  tag(21, formatNumber(to.y * scale));
  tag(31, "0.000");
}

/** Записывает текст. */
function writeText(
  tag: Tag,
  layer: string,
  at: Point,
  text: string,
  scale: number,
  height = TEXT_HEIGHT_MM
): void {
  tag(0, "TEXT");
  tag(8, layer);
  tag(10, formatNumber(at.x * scale));
  tag(20, formatNumber(at.y * scale));
  tag(30, "0.000");
  tag(40, formatNumber(height * scale));
  tag(1, text);
  tag(50, "0.000");
}

/**
 * Долевая: линия со стрелкой.
 *
 * Стрелка рисуется двумя отрезками — так же, как в PDF: у резака нет другого
 * способа показать направление, а сама деталь от направления долевой не
 * зависит.
 */
function writeGrain(tag: Tag, piece: PatternPiece, scale: number): void {
  const { from, to } = piece.grain;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const ux = dx / length;
  const uy = dy / length;
  const head = Math.min(GRAIN_ARROW_MM, length / 2);
  const base = { x: to.x - ux * head, y: to.y - uy * head };
  const perp = { x: -uy, y: ux };
  const half = head * 0.45;
  const layer = markingLayer(piece.pieceNumber);
  writeLine(tag, layer, from, to, scale);
  writeLine(tag, layer, { x: base.x + perp.x * half, y: base.y + perp.y * half }, to, scale);
  writeLine(tag, layer, { x: base.x - perp.x * half, y: base.y - perp.y * half }, to, scale);
}

/** Линия сгиба: «резать по сгибу». */
function writeFold(tag: Tag, piece: PatternPiece, scale: number): void {
  if (!piece.foldLine) return;
  writeLine(tag, markingLayer(piece.pieceNumber), piece.foldLine.from, piece.foldLine.to, scale);
}

/**
 * Подписи детали: номер с названием и сколько вырезать.
 *
 * Подписи стоят внутри детали, у левого нижнего угла: на раскрое их всё
 * равно видно, а по листу с выкройкой понятно, какая деталь какая, даже если
 * подписи переехали вместе с деталью в CAD.
 */
function writeLabels(tag: Tag, piece: PatternPiece, scale: number): void {
  const box = pathBBox(piece.outline);
  const layer = markingLayer(piece.pieceNumber);
  const x = box.minX + TEXT_INSET_MM;
  const y = box.minY + TEXT_INSET_MM;
  writeText(tag, layer, { x, y }, `${piece.pieceNumber} — ${piece.name}`, scale);
  const cut = piece.onFold ? `${piece.cutCount} по сгибу` : `${piece.cutCount}`;
  writeText(tag, layer, { x, y: y + TEXT_HEIGHT_MM + 2 }, `Резать ${cut}`, scale);
}

/** Деталь вместе с разобранной геометрией: считается один раз на файл. */
type PieceDraw = {
  piece: PatternPiece;
  outline: Point[];
  allowance: Point[] | null;
};

/** Слои файла в порядке деталей. */
type LayerRow = { name: string; color: number };

/** Собирает слои: заголовок, потом по каждой детали её три слоя. */
function collectLayers(draws: PieceDraw[]): LayerRow[] {
  const layers: LayerRow[] = [{ name: TITLE_LAYER, color: 7 }];
  for (const draw of draws) {
    layers.push({ name: pieceLayer(draw.piece.pieceNumber), color: 7 });
    if (draw.allowance) {
      layers.push({ name: allowanceLayer(draw.piece.pieceNumber), color: 8 });
    }
    layers.push({ name: markingLayer(draw.piece.pieceNumber), color: 5 });
  }
  return layers;
}

/**
 * Собирает DXF-файл выкройки.
 *
 * Разделы идут в порядке, который требует R12: HEADER, TABLES, ENTITIES,
 * EOF. Каждая пара «код-значение» — на своих строках, строки разделены
 * переводом строки `\n`: DXF читается построчно, и в файле не должно быть
 * ничего, кроме кодов и значений.
 *
 * Ось Y в файле направлена вверх, как в ядре: переворачивать контур не
 * нужно, и деталь в DXF совпадает с деталью на печати.
 */
export function buildDxf(pieces: PatternPiece[], options: DxfOptions = {}): string {
  const units = options.units ?? "mm";
  const title = options.title ?? "Выкройка";
  // В дюймах координаты переводятся, а не округляются: файл должен остаться
  // той же деталью, только в других единицах.
  const scale = units === "inch" ? 1 / 25.4 : 1;

  const draws: PieceDraw[] = pieces.map((piece) => {
    const allowance = pieceAllowance(piece);
    return {
      piece,
      outline: sampleOutline(piece.outline),
      allowance: allowance ? sampleOutline(allowance) : null,
    };
  });

  const bounds = dxfBounds(pieces);
  const lines: string[] = [];
  const tag: Tag = (code, value) => {
    lines.push(String(code), String(value));
  };

  // --- HEADER ---
  tag(0, "SECTION");
  tag(2, "HEADER");
  tag(9, "$ACADVER");
  tag(1, DXF_VERSION);
  tag(9, "$INSUNITS");
  tag(70, units === "inch" ? 1 : 4);
  tag(9, "$MEASUREMENT");
  tag(70, units === "inch" ? 0 : 1);
  tag(9, "$DWGCODEPAGE");
  // Имена деталей по-русски, поэтому текст пишется в UTF-8: так его читают
  // и AutoCAD, и LibreCAD, и QCAD. Кодировку объявляем явно, иначе часть
  // программ примет файл за ANSI и покажет кириллицу как мусор.
  tag(3, "UTF-8");
  tag(9, "$EXTMIN");
  tag(10, formatNumber(bounds.minX * scale));
  tag(20, formatNumber(bounds.minY * scale));
  tag(30, "0.000");
  tag(9, "$EXTMAX");
  tag(10, formatNumber(bounds.maxX * scale));
  tag(20, formatNumber(bounds.maxY * scale));
  tag(30, "0.000");
  tag(0, "ENDSEC");

  // --- TABLES ---
  tag(0, "SECTION");
  tag(2, "TABLES");
  // Таблица типов линий: без CONTINUOUS слой не открывается часть
  // редакторов, а слой без типа линии — неаккуратный чертёж.
  tag(0, "TABLE");
  tag(2, "LTYPE");
  tag(70, 1);
  tag(0, "LTYPE");
  tag(2, "CONTINUOUS");
  tag(70, 0);
  tag(3, "Solid line");
  tag(72, 65);
  tag(73, 0);
  tag(40, "0.0");
  tag(0, "ENDTAB");
  const layers = collectLayers(draws);
  tag(0, "TABLE");
  tag(2, "LAYER");
  tag(70, layers.length);
  for (const layer of layers) {
    tag(0, "LAYER");
    tag(2, layer.name);
    tag(70, 0);
    tag(62, layer.color);
    tag(6, "CONTINUOUS");
  }
  tag(0, "ENDTAB");
  tag(0, "ENDSEC");

  // --- ENTITIES ---
  tag(0, "SECTION");
  tag(2, "ENTITIES");
  writeText(tag, TITLE_LAYER, { x: bounds.minX, y: bounds.maxY + 10 }, title, scale);
  for (const draw of draws) {
    const piece = draw.piece;
    writePolyline(tag, pieceLayer(piece.pieceNumber), draw.outline, scale);
    if (draw.allowance) {
      writePolyline(tag, allowanceLayer(piece.pieceNumber), draw.allowance, scale);
    }
    writeGrain(tag, piece, scale);
    writeFold(tag, piece, scale);
    writeLabels(tag, piece, scale);
  }
  tag(0, "ENDSEC");

  // --- EOF ---
  tag(0, "EOF");

  return `${lines.join("\n")}\n`;
}
