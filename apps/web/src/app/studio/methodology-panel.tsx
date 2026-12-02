import type { PatternPiece } from "@shveyka/core";
import { verifiedMethodLines } from "@shveyka/core/pattern/methodology";

/**
 * Панель «Методика построения».
 *
 * Человек должен видеть, по чему построена его выкройка: по книге, по
 * ГОСТ или по собственному архетипу студии. Если методика не сверена с
 * источником, это надо показать прямо — иначе выкройка выглядит проверенной,
 * хотя проверена не была.
 *
 * Панель ничего не знает про студию: детали и источники приходят пропсами.
 * Поэтому её можно поставить и в каталожную студию, и в режим «Своя выкройка
 * по замыслу».
 */

/** Источник методики: книга, глава и страница. */
export type MethodSource = {
  book: string;
  chapter: string;
  page: number;
};

/** Источник, на который опирался план: название и ссылка. */
export type ProvenanceSource = {
  title: string;
  url: string;
  snippet?: string;
};

/**
 * Книжная выдержка: книга, глава, печатная страница и сам текст.
 *
 * Это ровно то, что человек может проверить: открыть книгу на указанной
 * странице и убедиться, что выдержка там есть.
 */
export type BookCitationView = {
  title: string;
  chapter?: string | null;
  page: number;
  text: string;
};

/**
 * Подпись источника: «Pivnick 1949, гл. XX, печатная стр. 262».
 *
 * Страница — печатная, а не страница файла: человек ищет источник в книге.
 */
export function sourceLabel(source: MethodSource): string {
  return `${source.book}, гл. ${source.chapter}, печатная стр. ${source.page}`;
}

/**
 * Честное отсутствие методики.
 *
 * Так выглядит деталь, построенная по архетипу студии: своей главы в книге
 * у неё нет, и прятать это за словами «методика не сверена» нельзя — видно
 * должно быть, что сверки не было.
 */
export const NOT_VERIFIED_TEXT = "Архетип Швейки, методика не сверена с книгой";

/**
 * Честное отсутствие ГОСТ.
 *
 * Номера и названия ГОСТ показываются только после сверки с официальным
 * источником. Пока сверки не было, в панели не должно быть ни одного номера:
 * человек поверит ему и сошлётся на него в разговоре с мастером.
 */
export const NOT_VERIFIED_GOST_TEXT =
  "ГОСТ не сверен: сверка с официальным источником ещё не проведена, поэтому номера и названия не показаны.";

/** Что панель показывает. */
export type MethodologyPanelProps = {
  /** Детали выкройки: у каждой свой источник. */
  pieces: readonly PatternPiece[];
  /** Источник изделия целиком — как в рецепте. */
  garmentSource?: MethodSource | null;
  /** Источники, на которые опирался план построения. */
  sources?: readonly ProvenanceSource[];
  /** Книжные выдержки, на которые опирался план. */
  citations?: readonly BookCitationView[];
  /** Заметка плана: что модель поняла и что взяла из источников. */
  notes?: string | null;
};

/** Панель «Методика построения». */
export function MethodologyPanel({
  pieces,
  garmentSource,
  sources,
  citations,
  notes,
}: MethodologyPanelProps) {
  const verified = verifiedMethodLines();

  return (
    <div className="space-y-4">
      <section className="space-y-1">
        <h3 className="text-sm font-semibold text-green">Изделие построено по</h3>
        {garmentSource ? (
          <p className="text-sm text-ink-2">{sourceLabel(garmentSource)}</p>
        ) : (
          <p className="text-sm text-ink-3">
            Источник изделия не указан: построение собрано по меркам, без книжной главы.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-green">Детали и их источник</h3>
        {pieces.length === 0 ? (
          <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>
        ) : (
          <ul className="space-y-1">
            {pieces.map((piece) => (
              <li
                key={piece.id}
                className="flex flex-wrap items-baseline justify-between gap-2 border-t border-hair pt-1"
              >
                <span className="text-sm text-ink-2">{`Деталь ${piece.pieceNumber} — ${piece.name}`}</span>
                <span className={piece.recipeRef ? "text-xs text-ink-3" : "text-xs text-thread"}>
                  {piece.recipeRef ? sourceLabel(piece.recipeRef) : NOT_VERIFIED_TEXT}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-1">
        <h3 className="text-sm font-semibold text-green">Сверенные методики</h3>
        {verified.length === 0 ? (
          <p className="text-sm text-ink-3">{NOT_VERIFIED_GOST_TEXT}</p>
        ) : (
          <ul className="space-y-1">
            {verified.map((line) => (
              <li key={line} className="text-sm text-ink-2">
                {line}
              </li>
            ))}
          </ul>
        )}
      </section>

      {citations && citations.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-green">Книжные выдержки</h3>
          <ul className="space-y-2">
            {citations.map((citation) => (
              <li key={`${citation.title}-${citation.page}`} className="space-y-1">
                <p className="text-xs text-ink-3">
                  {`${citation.title}${citation.chapter ? `, ${citation.chapter}` : ""}, печатная стр. ${citation.page}`}
                </p>
                <p className="text-sm text-ink-2">{citation.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sources && sources.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-green">Источники построения</h3>
          <ul className="space-y-2">
            {sources.map((source) => (
              <li key={source.url} className="space-y-1">
                <a
                  href={source.url}
                  className="text-sm text-ink underline underline-offset-2 hover:text-ink-2"
                  target="_blank"
                  rel="noreferrer"
                >
                  {source.title}
                </a>
                {source.snippet && <p className="text-xs text-ink-3">{source.snippet}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {notes && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-green">Что учтено при построении</h3>
          <p className="text-sm text-ink-2">{notes}</p>
        </section>
      )}
    </div>
  );
}
