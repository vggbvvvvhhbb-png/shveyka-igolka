import { NextResponse } from "next/server";
import { getDbSingleton, queries } from "@shveyka/db";
import { MockupObservationInputSchema } from "@shveyka/core/mockup/contracts";
import { rememberSubject, resolveSubject } from "@/lib/subject";

/**
 * Журнал макета: что человек увидел на макете и что после этого поменял.
 *
 * Записи append-only и принадлежат анонимному субъекту: чужие записи не
 * видны, а по запросу человека их можно удалить (§10.10). Свод по журналу
 * считается, а не хранится: хранить оба — значит получить два расходящихся
 * ответа на один вопрос.
 *
 * Если база не подключена, маршрут честно отвечает «журнал недоступен»:
 * молча выкинуть запись человека хуже, чем сказать, что хранилища нет.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Есть ли база: без неё журнал работать не может. */
function dbOrNull() {
  if (!process.env.DATABASE_URL) return null;
  try {
    return getDbSingleton();
  } catch (cause) {
    console.error("[mockup/journal] база недоступна:", cause);
    return null;
  }
}

/** GET /api/mockup/journal?design=… — записи журнала и свод по ним. */
export async function GET(request: Request) {
  const subject = resolveSubject(request);
  void rememberSubject(subject);

  const designId = new URL(request.url).searchParams.get("design") ?? "";
  if (!designId) {
    return NextResponse.json(
      { error: "Укажите изделие: без него журнал не о чём." },
      { status: 400 }
    );
  }

  const db = dbOrNull();
  if (!db) {
    return NextResponse.json(
      { error: "Журнал макета недоступен: база не подключена.", events: [], report: null },
      { status: 503 }
    );
  }

  try {
    const [events, report] = await Promise.all([
      queries.listMockupEvents(db, designId, subject.subjectId),
      queries.getMockupReport(db, designId, subject.subjectId),
    ]);
    return NextResponse.json({
      events: events.map((event) => ({
        id: event.id,
        designId: event.design_id,
        stage: event.stage,
        verdict: event.verdict,
        note: event.note,
        measured: event.measured,
        delta: event.delta,
        photoRef: event.photo_ref,
        actor: event.actor,
        createdAt: event.created_at.toISOString(),
      })),
      report,
    });
  } catch (cause) {
    console.error("[mockup/journal] не удалось прочитать журнал:", cause);
    return NextResponse.json(
      { error: "Не удалось прочитать журнал макета.", events: [], report: null },
      { status: 500 }
    );
  }
}

/** POST /api/mockup/journal — записать наблюдение. */
export async function POST(request: Request) {
  const subject = resolveSubject(request);
  void rememberSubject(subject);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const parsed = MockupObservationInputSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Запись журнала заполнена неверно: проверьте стадию, вердикт и текст." },
      { status: 400 }
    );
  }

  const db = dbOrNull();
  if (!db) {
    return NextResponse.json(
      { error: "Журнал макета недоступен: база не подключена." },
      { status: 503 }
    );
  }

  try {
    const saved = await queries.saveMockupEvent(db, {
      designId: parsed.data.designId,
      subjectId: subject.subjectId,
      stage: parsed.data.stage,
      verdict: parsed.data.verdict,
      note: parsed.data.note ?? "",
      measured: parsed.data.measured ?? {},
      delta: parsed.data.delta ?? {},
      photoRef: parsed.data.photoRef ?? null,
      actor: "user",
    });
    return NextResponse.json({
      event: {
        id: saved.id,
        designId: saved.design_id,
        stage: saved.stage,
        verdict: saved.verdict,
        note: saved.note,
        measured: saved.measured,
        delta: saved.delta,
        photoRef: saved.photo_ref,
        actor: saved.actor,
        createdAt: saved.created_at.toISOString(),
      },
    });
  } catch (cause) {
    console.error("[mockup/journal] не удалось записать наблюдение:", cause);
    return NextResponse.json(
      { error: "Не удалось записать наблюдение в журнал." },
      { status: 500 }
    );
  }
}
