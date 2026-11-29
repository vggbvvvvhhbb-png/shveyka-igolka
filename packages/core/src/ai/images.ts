/**
 * Генерация картинок для эскизов.
 *
 * Картинка — это иллюстрация идеи, а не выкройка. Геометрию строит код, и
 * никакая картинка в неё не попадает: здесь только внешний вид изделия, чтобы
 * человек увидел силуэт до того, как строить выкройку.
 *
 * Модель — `gpt-image-2.6`: она отдаёт картинку по OpenAI-совместимому
 * адресу `/v1/images/generations`. Ключ лежит только в окружении
 * (`RELAY_KEY_IMAGE`) и в коде не появляется.
 */

import { DEFAULT_RELAY_BASE_URL } from "./providers";

/** Модель для генерации картинок. */
export const IMAGE_MODEL = "gpt-image-2.6";

/** Переменная окружения с ключом генерации картинок. */
export const IMAGE_KEY_ENV = "RELAY_KEY_IMAGE";

/** Размер картинки по умолчанию. */
export const DEFAULT_IMAGE_SIZE = "1024x1024";

/** Ошибка генерации: понятная человеку и безопасная для журнала. */
export class ImageError extends Error {
  constructor(
    message: string,
    readonly model: string
  ) {
    super(message);
    this.name = "ImageError";
  }
}

/** Ответ генератора. */
export type ImageResult = {
  /** Картинка как data-URL: её можно отдать прямо в браузер. */
  dataUrl: string;
  /** Модель, которая нарисовала. */
  model: string;
};

/** Запрос на картинку. */
export type ImageRequest = {
  /** Что нарисовать. */
  prompt: string;
  /** Размер картинки. */
  size?: string;
  /** Модель; по умолчанию — `gpt-image-2.6`. */
  model?: string;
  /** Таймаут запроса, миллиметры. */
  timeoutMs?: number;
};

/** Задан ли ключ генерации картинок. */
export function imageKeyReady(env: Record<string, string | undefined> = process.env): boolean {
  const value = env[IMAGE_KEY_ENV];
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Приводит ответ генератора к картинке.
 *
 * Провайдер отдаёт либо base64, либо ссылку на файл. Оба случаи приводим к
 * одному виду — data-URL, который можно показать в браузере без ещё одного
 * запроса.
 */
export function readImageResponse(payload: unknown, model: string): ImageResult {
  const data = (payload as { data?: Array<{ b64_json?: string; url?: string }> } | null)?.data;
  const first = Array.isArray(data) ? data[0] : undefined;
  if (!first) {
    throw new ImageError("Генератор вернул пустой ответ.", model);
  }
  if (typeof first.b64_json === "string" && first.b64_json.length > 0) {
    return { dataUrl: `data:image/png;base64,${first.b64_json}`, model };
  }
  if (typeof first.url === "string" && first.url.length > 0) {
    return { dataUrl: first.url, model };
  }
  throw new ImageError("Генератор не вернул картинку.", model);
}

/** Убирает хвостовые слэши, чтобы базовый адрес можно было задавать свободно. */
function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * Рисует эскиз изделия.
 *
 * Запрос уходит на сервер: ключ не должен попадать в браузер, а картинка
 * стоит денег — поэтому результат кэшируется вызывающим кодом.
 */
export async function generateImage(
  request: ImageRequest,
  env: Record<string, string | undefined> = process.env
): Promise<ImageResult> {
  const model = request.model ?? IMAGE_MODEL;
  const key = env[IMAGE_KEY_ENV]?.trim();
  if (!key) {
    throw new ImageError("Ключ генерации картинок не настроен.", model);
  }

  const base = trimTrailingSlash(env.RELAY_BASE_URL?.trim() || DEFAULT_RELAY_BASE_URL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? 90_000);

  try {
    const response = await fetch(`${base}/v1/images/generations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        prompt: request.prompt,
        size: request.size ?? DEFAULT_IMAGE_SIZE,
        n: 1,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      // Тело ошибки в журнал, человеку — короткое сообщение: ключ и внутренние
      // детали провайдера наружу не уходят.
      const detail = await response.text().catch(() => "");
      console.error(`[images] генератор ответил ${response.status}:`, detail.slice(0, 400));
      throw new ImageError("Генератор не смог нарисовать эскиз.", model);
    }

    const payload = (await response.json()) as unknown;
    return readImageResponse(payload, model);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Промпт для эскиза изделия.
 *
 * Промпт описывает внешний вид и ничего не говорит о построении: картинка
 * показывает, как изделие выглядит, а размеры считаются отдельно, кодом.
 */
export function sketchPrompt(input: {
  /** Название изделия. */
  title: string;
  /** Короткое описание. */
  summary?: string;
  /** Силуэт, если он известен. */
  silhouette?: string;
}): string {
  const parts = [
    "Fashion design sketch of a handmade garment, front view.",
    `Garment: ${input.title}.`,
  ];
  if (input.silhouette) parts.push(`Silhouette: ${input.silhouette}.`);
  if (input.summary) parts.push(`Details: ${input.summary}.`);
  parts.push(
    "Simple black ink line drawing, no shading, no color, no text, no measurements, white background, technical fashion illustration."
  );
  return parts.join(" ");
}
