import { NextResponse } from "next/server";
import { brainstorm } from "@shveyka/core/pattern/brainstorm";

/**
 * Подбор изделия по желанию: агент «Дизайнер».
 *
 * Возвращает несколько вариантов: спецификацию, эскиз и объяснение.
 * Спецификацию можно построить — она проверяется схемой, поэтому числа в
 * ней всегда осмысленные.
 */

export const runtime = "nodejs";

/** Тело запроса. */
type BrainstormRequest = {
  wish?: unknown;
};

export async function POST(request: Request) {
  let payload: BrainstormRequest;
  try {
    payload = (await request.json()) as BrainstormRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const wish = typeof payload.wish === "string" ? payload.wish.trim().slice(0, 400) : "";
  if (wish.length === 0) {
    return NextResponse.json(
      { error: "Напишите, что хотите сшить: например «юбка в пол»." },
      { status: 400 }
    );
  }

  const ideas = brainstorm({ wish });
  return NextResponse.json({ wish, ideas });
}
