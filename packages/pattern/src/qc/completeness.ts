/**
 * Гейт комплектности: у изделия есть все обязательные детали.
 *
 * Комплектность — не «сколько получилось деталей», а то, что каждая
 * обязательная деталь на месте. Раньше это проверялось человеком глазами, и
 * «нет рукава/воротника/подборта» было возможно: сборка изделия описывала
 * детали по списку, а отсутствие никто не ловил.
 *
 * Теперь архетип объявляет манифест комплекта, а контролёр сверяет его с
 * собранным набором. Пропущенная деталь — ошибка: сшить из этого нельзя.
 *
 * Гейт работает только там, где комплект объявлен: книжные крои своих
 * классов не имеют, и для них правило молчит.
 */

import type { PatternPiece, PieceClass, QcIssue } from "@shveyka/core/pattern/contracts";

/** Обязательная деталь комплекта. */
export type RequiredPiece = {
  /** Класс детали. */
  klass: PieceClass["klass"];
  /** Половина детали, если деталь не одна. */
  part?: PieceClass["part"];
  /** Ключ детали в комплекте: как она названа в манифесте. */
  key: string;
  /** Название для человека. */
  title: string;
};

/**
 * Манифест комплектов новой базы.
 *
 * Ключ детали — её идентификатор в комплекте: «front», «front-facing»,
 * «pocket-flap». По нему сверка идёт, а класс проверяет, что деталь не
 * переименовали и не подменили другой.
 */
export const GARMENT_REQUIRED_PIECES: Record<string, RequiredPiece[]> = {
  jacket: [
    { klass: "body-front", key: "front", title: "полочка" },
    { klass: "body-back", key: "back", title: "спинка" },
    { klass: "sleeve", key: "sleeve", title: "рукав" },
    { klass: "collar", key: "collar", title: "воротник" },
    { klass: "facing", key: "front-facing", title: "подборт переда" },
    { klass: "facing", key: "back-facing", title: "подборт горловины спинки" },
    { klass: "lining", key: "front-lining", title: "подкладка переда" },
    { klass: "lining", key: "back-lining", title: "подкладка спинки" },
    { klass: "pocket", key: "pocket", title: "карман" },
    { klass: "pocket", key: "pocket-flap", title: "клапан кармана" },
  ],
  nightgown: [
    { klass: "body-front", key: "front", title: "полочка" },
    { klass: "body-back", key: "back", title: "спинка" },
    { klass: "body-front", key: "skirt-front", title: "юбка (перед)" },
    { klass: "body-back", key: "skirt-back", title: "юбка (спинка)" },
  ],
  trousers: [
    { klass: "body-front", key: "front", title: "передняя половинка" },
    { klass: "body-back", key: "back", title: "задняя половинка" },
    { klass: "waistband", key: "waistband", title: "пояс" },
  ],
};

/**
 * Проверка комплектности.
 *
 * Если ни одна деталь не объявила свой класс — комплект не описан, и
 * проверять нечего (так ведут себя книжные крои).
 */
export function checkCompleteness(pieces: PatternPiece[], garment: string): QcIssue[] {
  const declared = pieces.filter((piece) => piece.pieceClass);
  if (declared.length === 0) return [];

  const required = GARMENT_REQUIRED_PIECES[garment];
  if (!required) return [];

  const issues: QcIssue[] = [];
  const byKey = new Map<string, { piece: PatternPiece; declared: PieceClass }>();
  for (const piece of declared) {
    const declaredClass = piece.pieceClass;
    if (declaredClass) byKey.set(declaredClass.key, { piece, declared: declaredClass });
  }

  for (const item of required) {
    const entry = byKey.get(item.key);
    if (!entry) {
      issues.push({
        level: "error",
        code: "INCOMPLETE_SET",
        human:
          `В комплекте изделия нет обязательной детали «${item.title}». ` +
          `Изделие с таким набором не сшить: деталь объявлена архетипом, но не построена.`,
        pieces: [],
      });
      continue;
    }
    const actual = entry.declared;
    if (actual.klass !== item.klass || (item.part && actual.part !== item.part)) {
      issues.push({
        level: "error",
        code: "INCOMPLETE_SET",
        human:
          `Деталь «${entry.piece.name}» объявлена как «${item.title}», ` +
          `а её класс — «${actual.klass}». Комплект собран неверно.`,
        pieces: [entry.piece.id],
      });
    }
  }

  return issues;
}
