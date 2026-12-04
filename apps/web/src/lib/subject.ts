import { randomUUID } from "node:crypto";

import { getDbSingleton, queries } from "@shveyka/db";

import { BOT_USER_HEADER } from "./usage";

/**
 * Анонимный субъект (A12, §10.10).
 *
 * Студия раньше писала всё под одним ключом `web:studio`: все посетители
 * сайта были одной личностью. Из-за этого не работают ни квоты, ни «мои
 * выкройки», ни удаление данных по запросу человека, а миграция с разделением
 * задним числом запрещена (§10.10).
 *
 * Поэтому у посетителя с первого запроса есть анонимный идентификатор: он
 * лежит в cookie и приходит с каждым запросом. Личных данных в нём нет —
 * только случайный идентификатор, по которому данные одного человека не
 * спутать с чужими.
 */

/** Cookie с анонимным идентификатором субъекта. */
export const SUBJECT_COOKIE = "shveyka_subject";

/** Формат анонимного идентификатора: `sub_` и UUID. */
const SUBJECT_PATTERN = /^sub_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Кто перед нами. */
export type Subject = {
  /** Идентификатор субъекта: `sub_<uuid>` для сайта, `tg:<id>` для бота. */
  subjectId: string;
  /** Откуда пришёл: `web` или `bot`. */
  source: "web" | "bot";
  /** Cookie, которую надо поставить в ответ, если её ещё нет. */
  setCookie: string | null;
};

/** Читает cookie из заголовка запроса. */
function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * Находит субъекта по запросу.
 *
 * Бот точнее анонимной cookie: у Telegram есть идентификатор человека, и он
 * приходит заголовком. Сайту cookie ставится при первом обращении.
 */
export function resolveSubject(req: Request): Subject {
  const botUser = req.headers.get(BOT_USER_HEADER)?.trim();
  if (botUser) {
    return { subjectId: botUser, source: "bot", setCookie: null };
  }

  const existing = readCookie(req, SUBJECT_COOKIE);
  if (existing && SUBJECT_PATTERN.test(existing)) {
    return { subjectId: existing, source: "web", setCookie: null };
  }

  const subjectId = `sub_${randomUUID()}`;
  return {
    subjectId,
    source: "web",
    setCookie: `${SUBJECT_COOKIE}=${subjectId}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`,
  };
}

/**
 * Запоминает субъекта в базе.
 *
 * Ошибка записи не должна ломать ответ: человек уже получил выкройку, а
 * субъект запишется при следующем запросе. В журнал уходит только имя
 * ошибки — без внутренних деталей.
 */
export async function rememberSubject(subject: Subject): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const db = getDbSingleton();
    await queries.ensureIdentity(db, { id: subject.subjectId, source: subject.source });
  } catch (err) {
    console.error("[subject] субъект не записан", {
      name: err instanceof Error ? err.name : "unknown",
    });
  }
}
