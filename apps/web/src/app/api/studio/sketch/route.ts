import { NextResponse } from "next/server";
import { generateImage, imageKeyReady, sketchPrompt } from "@shveyka/core/ai/images";
import { sketchImages } from "@/lib/sketchCache";

/**
 * Картинка эскиза изделия.
 *
 * Рисует `gpt-image-2.6` через relay. Запрос идёт только с сервера: ключ
 * генерации не должен попадать в браузер, а картинка кэшируется — повторный
 * запрос по тому же изделию уже не стоит ничего.
 */

export const runtime = "nodejs";

/** Тело запроса. */
type SketchRequest = {
  title?: unknown;
  summary?: unknown;
  silhouette?: unknown;
};

export async function POST(request: Request) {
  let payload: SketchRequest;
  try {
    payload = (await request.json()) as SketchRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const title = typeof payload.title === "string" ? payload.title.slice(0, 120) : "";
  if (title.trim().length === 0) {
    return NextResponse.json({ error: "Нужно название изделия." }, { status: 400 });
  }
  const summary = typeof payload.summary === "string" ? payload.summary.slice(0, 400) : undefined;
  const silhouette =
    typeof payload.silhouette === "string" ? payload.silhouette.slice(0, 40) : undefined;

  if (!imageKeyReady()) {
    return NextResponse.json(
      { error: "Генерация картинок не настроена на сервере." },
      { status: 503 }
    );
  }

  const prompt = sketchPrompt({ title, summary, silhouette });
  const cached = sketchImages.get(prompt);
  if (cached) {
    return NextResponse.json({ image: cached.dataUrl, model: cached.model, cached: true });
  }

  try {
    const result = await generateImage({ prompt });
    sketchImages.set(prompt, { dataUrl: result.dataUrl, model: result.model });
    return NextResponse.json({ image: result.dataUrl, model: result.model, cached: false });
  } catch (cause) {
    // Клиенту — понятное сообщение, подробности — в журнал.
    console.error("[studio/sketch] не удалось нарисовать эскиз:", cause);
    return NextResponse.json(
      { error: "Не удалось нарисовать эскиз. Попробуйте чуть позже." },
      { status: 502 }
    );
  }
}
