import { PDFDocument, rgb } from "pdf-lib";
import type { PdfFonts } from "./font";
import type { VerificationPassport } from "../qc/passport";

/**
 * Страница «паспорт проверок» — последняя перед калибровочным квадратом.
 *
 * Что она говорит: что в этой выкройке проверено, что проверено слабо и что
 * не проверено вовсе. Без неё файл выглядит проверенным: ошибок нет. С ней
 * видно, что «нет ошибок» означает «гейты, которые сработали, брака не нашли»,
 * а не «изделие проверено всем, что можно проверить».
 *
 * Порядок страниц важен: квадрат проверяют линейкой до кроя, а паспорт
 * читают, когда уже понятно, что кроить. Поэтому паспорт идёт перед
 * квадратом, и квадрат остаётся последним листом.
 */

/** Геометрия страницы — как в `pdf.ts`: A4, поля 10 мм, пункт в миллиметрах. */
const PT_PER_MM = 72 / 25.4;
const A4 = { w: 210, h: 297 };
const PAGE_MARGIN_MM = 10;

/** Цвета: текст — как в чертеже, приглушённый — для второстепенных строк. */
const COLOR_TEXT = rgb(0.1, 0.1, 0.1);
const COLOR_MUTED = rgb(0.35, 0.33, 0.3);
const COLOR_CUT = rgb(0.05, 0.05, 0.05);

/** Ширина строки текста, мм — по ширине печатного поля. */
const TEXT_WIDTH_MM = A4.w - PAGE_MARGIN_MM * 2;

/**
 * Разбивка строки на строки по ширине поля.
 *
 * Простая: текст паспорта — короткие фразы, и точная типографика здесь не
 * нужна. Важно, чтобы длинная причина не уехала за край листа.
 */
function wrap(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
      continue;
    }
    current = candidate;
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

/** Строка гейта: название и числа. */
function gateLine(name: string, dr: number | null, fpr: number | null, n: number): string {
  const drText = dr === null ? "—" : dr.toFixed(2).replace(".", ",");
  const fprText = fpr === null ? "—" : fpr.toFixed(2).replace(".", ",");
  return `${name} — DR ${drText}, FPR ${fprText} (примеров ${n})`;
}

/**
 * Рисует страницу паспорта.
 *
 * Секции идут в порядке «проверено → проверено слабо → не проверено → план»:
 * человек читает сверху вниз и видит, что именно обещано, а что нет.
 */
export function drawPassportPage(
  pdf: PDFDocument,
  fonts: PdfFonts,
  passport: VerificationPassport
): void {
  const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
  const left = PAGE_MARGIN_MM;
  let y = A4.h - PAGE_MARGIN_MM - 6;

  const line = (
    text: string,
    options: { font?: "regular" | "bold"; size?: number; color?: typeof COLOR_TEXT } = {}
  ) => {
    const font = options.font === "bold" ? fonts.bold : fonts.regular;
    const size = options.size ?? 11;
    for (const part of wrap(text, Math.floor(TEXT_WIDTH_MM / (size * 0.42)))) {
      page.drawText(part, {
        x: left * PT_PER_MM,
        y: y * PT_PER_MM,
        size,
        font,
        color: options.color ?? COLOR_TEXT,
      });
      y -= size * 0.55;
    }
  };

  const section = (title: string) => {
    y -= 4;
    line(title, { font: "bold", size: 12 });
    y -= 1;
  };

  line("Паспорт проверок", { font: "bold", size: 16 });
  y -= 2;
  line(
    "Что в этой выкройке измерено, а что нет. «Нет ошибок» значит, что гейты, " +
      "которые сработали, брака не нашли; ниже видно, какие проверки держат " +
      "норматив, а какие — нет.",
    { size: 10, color: COLOR_MUTED }
  );

  section("Проверено");
  if (passport.verified.length === 0) {
    line("Ни один гейт норматив не держит: проверок, которым можно верить, нет.", {
      size: 10,
      color: COLOR_MUTED,
    });
  }
  for (const gate of passport.verified) {
    line(`— ${gateLine(gate.name, gate.dr, gate.fpr, gate.n)}`);
  }

  section("Проверено слабо");
  if (passport.weak.length === 0) {
    line("Слабых гейтов нет.", { size: 10, color: COLOR_MUTED });
  }
  for (const gate of passport.weak) {
    line(`— ${gateLine(gate.name, gate.dr, gate.fpr, gate.n)}`);
    if (gate.note) line(gate.note, { size: 10, color: COLOR_MUTED });
  }

  section("Не проверено");
  if (passport.unmeasured.length === 0) {
    line("Все несущие гейты измерены.", { size: 10, color: COLOR_MUTED });
  }
  for (const gate of passport.unmeasured) {
    line(`— ${gate.name}: замера нет`);
  }

  section("План проверки");
  if (passport.falsification.length === 0) {
    line("Открытых проверок нет.", { size: 10, color: COLOR_MUTED });
  }
  for (const item of passport.falsification) {
    line(`— ${item}`);
  }

  y -= 6;
  page.drawLine({
    start: { x: left * PT_PER_MM, y: y * PT_PER_MM },
    end: { x: (A4.w - PAGE_MARGIN_MM) * PT_PER_MM, y: y * PT_PER_MM },
    thickness: 0.4 * PT_PER_MM,
    color: COLOR_CUT,
  });
  y -= 5;
  line("Проверка человеком (макет) не заменяет измерение гейта.", {
    size: 9,
    color: COLOR_MUTED,
  });
}
