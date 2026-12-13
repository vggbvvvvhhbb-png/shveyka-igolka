/**
 * Выкройка в Telegram: собрать PDF и прислать его в чат.
 *
 * Геометрию считает сайт: бот только спрашивает, что нужно, и отдаёт файл.
 * Мерки бот берёт те же, что и страница студии, поэтому выкройка приходит по
 * тем же размерам, что и на сайте.
 */

import {
  GARMENT_CATALOG,
  recipeMeasurementsFromProfile,
  toMillimeterProfile,
  type DesignSpec,
  type GarmentId,
} from "@shveyka/core";
import { InputFile } from "grammy";
import { config } from "../config";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "@shveyka/core/registry/norms";
import {
  createPrintJob,
  failureText,
  fetchPrintJobPdf,
  fetchSiteMeasurements,
  markPrintJobDelivered,
} from "../lib/api";
import { esc } from "../lib/html";
import { num, oneOf } from "../lib/values";
import { opts, type Wizard } from "../wizard";

/** Изделия, для которых есть построение. */
const READY = GARMENT_CATALOG.filter((item) => item.status === "ready");

/** Подпись изделия для человека. */
const LABELS: Record<string, string> = Object.fromEntries(
  READY.map((item) => [item.id, item.label])
);

/** Силуэт под изделие: он следует из самого изделия. */
const SILHOUETTE: Record<string, DesignSpec["silhouette"]> = {
  "circle-skirt": "circle",
  "half-circle-skirt": "half-circle",
  "quarter-circle-skirt": "quarter-circle",
  "drawers-child": "straight",
  "drawers-adult": "straight",
};

/** Панталоны: у них своя мерка — от талии через бедро до колена. */
const DRAWERS = new Set<string>(["drawers-child", "drawers-adult"]);

/**
 * Изделия, которым нужны мерки корпуса.
 *
 * У лифа, жакета и ночной рубашки чертёж идёт от шести мерок (Blair 1897,
 * стр. 57, 78, 37). В боте они берутся из профиля на сайте: если мерок нет,
 * бот говорит об этом прямо и просит заполнить профиль.
 */
const TORSO_GARMENTS = new Set<string>(["waist", "jacket", "nightgown"]);

/** Мерки корпуса, которые нужны рецепту. */
const TORSO_MEASUREMENTS = [
  "neckGirth",
  "bust",
  "backLength",
  "backWidth",
  "shoulderLength",
  "armholeDepth",
] as const;

/** Изделия, у которых длину корпуса считают мерки спины. */
const LENGTH_FROM_MEASURES = new Set<string>(["waist", "jacket"]);

/** Длины юбки, которые чаще всего нужны, сантиметры. */
const LENGTHS = [45, 60, 75];

/** Куда ведёт ссылка на мерки. */
const MEASUREMENTS_URL = `${config.siteUrl}/measurements`;

/**
 * Спецификация изделия для выкройки.
 *
 * Поля заполняются по умолчанию: человек выбирает изделие и длину, а остальное
 * — измерение по фигуре. Никаких чисел «на глаз» в спецификации нет.
 */
export function patternSpec(garment: GarmentId, lengthMm: number): DesignSpec {
  return {
    garment,
    silhouette: SILHOUETTE[garment] ?? "straight",
    waistFinish: DRAWERS.has(garment) ? "elastic" : "band",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm,
    easeProfile: "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
}

/**
 * Мерки для рецепта, в миллиметрах.
 *
 * Сначала берётся полный профиль студии: он знает и «от талии до колена».
 * Если профиля нет, берутся обхваты из мерок бота (они в сантиметрах).
 */
export function recipeMeasurements(measurements: {
  waist?: number;
  hip?: number;
  profile: { units: string; values: Record<string, number> } | null;
}): Record<string, number> {
  const profile = measurements.profile;
  if (profile && Object.keys(profile.values).length > 0) {
    const units = profile.units === "cm" || profile.units === "inch" ? profile.units : "mm";
    const inMm = toMillimeterProfile(profile.values, units);
    const fromProfile = recipeMeasurementsFromProfile(inMm);
    if (typeof fromProfile.waist === "number") return fromProfile;
  }
  const result: Record<string, number> = {};
  if (typeof measurements.waist === "number" && measurements.waist > 0) {
    result.waist = Math.round(measurements.waist * 10);
  }
  if (typeof measurements.hip === "number" && measurements.hip > 0) {
    result.hip = Math.round(measurements.hip * 10);
  }
  return result;
}

/** Сценарий: прислать выкройку в чат. */
export const patternWizard: Wizard = {
  id: "pattern",
  steps: [
    {
      key: "garment",
      kind: "choice",
      cols: 2,
      text: "📐 <b>Выкройка в Telegram</b>\n\nЧто шьём?",
      options: opts(LABELS),
    },
    {
      key: "length",
      kind: "number",
      min: 30,
      max: 130,
      presets: LENGTHS,
      // У панталон длину задаёт мерка «от талии до колена», спрашивать нечего.
      // У лифа и жакета длину корпуса считают мерки спины — тоже нечего.
      // У ночной рубашки длина, наоборот, своя: её спрашиваем.
      when: (d) =>
        !DRAWERS.has(String(d.garment ?? "")) && !LENGTH_FROM_MEASURES.has(String(d.garment ?? "")),
      text: "Длина изделия, см? Нажми кнопку или напиши число.",
    },
  ],

  finish: async (ctx, d) => {
    const garment = oneOf(d, "garment", LABELS, "circle-skirt") as GarmentId;
    const isDrawers = DRAWERS.has(garment);

    const site = await fetchSiteMeasurements();
    if (!site.ok) {
      await ctx.reply(failureText(site.reason));
      return;
    }

    const measurements = recipeMeasurements(site.value);
    if (typeof measurements.waist !== "number") {
      await ctx.reply(
        `Нужна мерка обхвата талии — её нет в профиле.\nЗаполните мерки на сайте: ${MEASUREMENTS_URL}`
      );
      return;
    }
    if (isDrawers && typeof measurements.waistToKnee !== "number") {
      await ctx.reply(
        "Для панталон нужна мерка «от талии через бедро до колена» — её нет в профиле.\n" +
          `Добавьте её на сайте: ${MEASUREMENTS_URL}`
      );
      return;
    }

    // Лифу, жакету и ночной рубашке нужны мерки корпуса: без них чертёж не
    // построить, и молчаливая ошибка на сервере тут неуместна.
    if (TORSO_GARMENTS.has(garment)) {
      const missing = TORSO_MEASUREMENTS.filter((key) => typeof measurements[key] !== "number");
      if (missing.length > 0) {
        await ctx.reply(
          "Для этого изделия нужны мерки корпуса — их нет в профиле.\n" +
            `Добавьте их на сайте: ${MEASUREMENTS_URL}`
        );
        return;
      }
    }

    // Длина панталон — это мерка «от талии до колена»: отдельного вопроса нет.
    const lengthMm = isDrawers
      ? Math.round(measurements.waistToKnee!)
      : Math.round((num(d, "length") || 60) * 10);

    const spec = patternSpec(garment, lengthMm);
    const user = ctx.from ? { id: ctx.from.id, name: ctx.from.first_name } : null;
    const job = await createPrintJob(
      // Листы встык: ровные, стыкуются вплотную, без нахлёста и без щели.
      { spec, measurements, format: "a4-butt", title: "Выкройка" },
      user
    );
    if (!job.ok) {
      await ctx.reply(failureText(job.reason));
      return;
    }

    const file = await fetchPrintJobPdf(job.value.id);
    if (!file.ok) {
      await ctx.reply(failureText(file.reason));
      return;
    }

    const pages = job.value.pages ? `, ${job.value.pages} стр.` : "";
    await ctx.replyWithDocument(new InputFile(file.value, job.value.filename), {
      caption: `📐 ${esc(LABELS[garment] ?? garment)}${pages}\nПечатайте в масштабе 1:1, без «подгонки» под страницу.`,
    });

    // Заказ отмечен доставленным: видно, что файл дошёл до человека.
    await markPrintJobDelivered(job.value.id);
  },
};
