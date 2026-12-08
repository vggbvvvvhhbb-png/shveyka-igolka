import Link from "next/link";
import { type Material, type PatternPiece, type QcIssue, type SewingStep } from "@shveyka/core";
import { MATERIAL_LABELS } from "@shveyka/pattern/client";
import { materialOf } from "./materials-panel";

/**
 * Панель «Пошив»: порядок сборки, ткань и швы.
 *
 * Три вопроса, которые человек задаёт, глядя на выкройку: какой шов, какая
 * ткань и в каком порядке собирать. Ответы должны быть привязаны к деталям
 * этой выкройки: общий текст «сшейте боковые швы» ничего не говорит, если
 * деталей на чертеже девять.
 *
 * Панель ничего не знает про студию: шаги, детали и записи каталога швов
 * приходят пропсами. Шаги и предупреждения оставил набором данных, поэтому
 * её можно поставить и в каталожную студию, и в режим «Своя выкройка по
 * замыслу».
 */

/**
 * Шаг сборки со ссылками на детали.
 *
 * Формат шага — тот же, что у проектов каталога (`ProjectStep`), но шаг
 * пошива дополнительно ссылается на детали выкройки: без этого «сшейте
 * переднюю и заднюю половинки» нельзя проверить, что такие детали есть.
 */
export type { SewingStep };

/** Запись каталога швов: идентификатор и название. */
export type SeamCatalogEntry = {
  id: string;
  name: string;
};

/** Шов каталога, назначенный ребру детали. */
export type EdgeSeamRef = {
  /** Деталь, у которой сшивают это ребро. */
  pieceId: string;
  /** Имя ребра — как в данных выкройки. */
  edge: string;
  /** Шов каталога для этого ребра. */
  seamId: string;
};

/**
 * Рекомендация по ткани для каждого материала.
 *
 * Это совет по свойствам ткани, а не ссылка на источник: костюмная шерсть
 * держит форму, вискоза скользит, дублерин держит форму пояса. Названия тканей
 * берём общеупотребительные, чтобы человек мог найти их в магазине.
 */
export const MATERIAL_FABRIC_ADVICE: Record<Material, string> = {
  main:
    "шерсть или шерстяная смесь (костюмная ткань): держит форму и не обвисает в колене. " +
    "Полиэстер тянется и мягче: на нём брюки держатся хуже.",
  lining: "вискоза или подкладочная ткань: скользит и не прилипает к основной ткани.",
  interfacing: "дублерин: держит форму пояса и кармана, чтобы они не мялись.",
};

/** Что панель показывает. */
export type SewingPanelProps = {
  /** Шаги сборки: порядок задаётся полем `order`. */
  steps: readonly SewingStep[];
  /** Детали выкройки: по ним проверяются ссылки шагов. */
  pieces: readonly PatternPiece[];
  /** Каталог швов: идентификатор и название. */
  seams?: readonly SeamCatalogEntry[];
  /** Рёбра деталей и назначенные им швы каталога. */
  edgeSeams?: readonly EdgeSeamRef[];
  /** Замечания контролёра: усадка ткани и другие предупреждения. */
  issues?: readonly QcIssue[];
  /** Клик по детали: подсветить её на чертеже. */
  onSelectPiece?: (pieceId: string) => void;
};

/**
 * Основа названия детали для поиска в тексте шага.
 *
 * Русские падежи мешают совпадению дословно: в шаге «сшейте переднюю
 * половинку», а деталь называется «Передние половинки». Поэтому сравниваем
 * по основе первого слова: «передн» есть и там, и там.
 */
function stemOf(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? "";
  const letters = word.toLowerCase().replace(/[^а-яёa-z]/g, "");
  const endings = [
    "ие",
    "ые",
    "ая",
    "яя",
    "ой",
    "ей",
    "ый",
    "ий",
    "ка",
    "а",
    "ы",
    "и",
    "у",
    "ю",
    "я",
    "о",
    "е",
  ];
  for (const ending of endings) {
    if (letters.length - ending.length >= 4 && letters.endsWith(ending)) {
      return letters.slice(0, letters.length - ending.length);
    }
  }
  return letters.length >= 4 ? letters : "";
}

/** Ссылка шага на детали: найденные детали и те, которых нет. */
export type StepPieces = {
  /** Детали, которые шаг действительно соединяет. */
  found: PatternPiece[];
  /** Идентификаторы деталей, которых в выкройке нет. */
  missing: string[];
};

/**
 * Разбирает ссылки шага на детали.
 *
 * Если шаг ссылается на детали явно (`pieceRefs`), проверяем их по
 * идентификатору: висячая ссылка — это ошибка данных, и её надо показать, а
 * не заменить пустым текстом. Если ссылки нет, ищем детали по названию в
 * тексте шага: так обычный шаг рецепта тоже показывает, к чему он относится.
 */
export function resolveStepPieces(step: SewingStep, pieces: readonly PatternPiece[]): StepPieces {
  const found: PatternPiece[] = [];
  const missing: string[] = [];

  if (step.pieceRefs && step.pieceRefs.length > 0) {
    for (const ref of step.pieceRefs) {
      const piece = pieces.find((item) => item.id === ref);
      if (piece) found.push(piece);
      else missing.push(ref);
    }
    return { found, missing };
  }

  const text = `${step.title} ${step.description}`.toLowerCase();
  for (const piece of pieces) {
    const stem = stemOf(piece.name);
    if (stem.length > 0 && text.includes(stem)) found.push(piece);
  }
  return { found, missing };
}

/** Материалы деталей: без повторов, в порядке «основная, подкладка, прокладка». */
export function materialsOf(pieces: readonly PatternPiece[]): Material[] {
  const order: Material[] = ["main", "lining", "interfacing"];
  const used = new Set(pieces.map(materialOf));
  return order.filter((material) => used.has(material));
}

/** Панель «Пошив». */
export function SewingPanel({
  steps,
  pieces,
  seams,
  edgeSeams,
  issues,
  onSelectPiece,
}: SewingPanelProps) {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  const seamById = (id: string): SeamCatalogEntry | undefined =>
    seams?.find((seam) => seam.id === id);

  // Усадка ткани — из замечаний контролёра: её нельзя придумывать, она
  // считается по свойствам ткани, которые заданы человеком.
  const shrink = issues?.find((issue) => issue.code === "SHRINK_WARN");
  const materials = materialsOf(pieces);
  const sewnPieces = pieces.filter((piece) => (piece.seamEdges?.length ?? 0) > 0);

  return (
    <div className="space-y-4">
      {shrink && (
        <div className="rounded-plate border border-gold bg-gold-wash p-3">
          <p className="text-sm font-semibold text-ink">Усадка ткани</p>
          <p className="text-sm text-ink-2">{shrink.human}</p>
        </div>
      )}

      {materials.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-green">Какая ткань нужна</h3>
          {materials.map((material) => (
            <p key={material} className="text-sm text-ink-2">
              {`${MATERIAL_LABELS[material]} — ${MATERIAL_FABRIC_ADVICE[material]}`}
            </p>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-green">Порядок сборки</h3>
        {ordered.length === 0 ? (
          <p className="text-sm text-ink-3">
            Для этого изделия шагов пошива нет: рецепт не описывает сборку.
          </p>
        ) : (
          <ol className="space-y-3">
            {ordered.map((step) => {
              const { found, missing } = resolveStepPieces(step, pieces);
              const stepMaterials = materialsOf(found);
              const seam = step.seam_ref ? seamById(step.seam_ref) : undefined;
              return (
                <li key={step.order} className="space-y-1 border-t border-hair pt-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-ink">
                      {`${step.order}. ${step.title}`}
                    </h4>
                    {typeof step.estimated_minutes === "number" && (
                      <span className="text-xs text-ink-3">{`${step.estimated_minutes} мин`}</span>
                    )}
                  </div>
                  <p className="text-sm text-ink-2">{step.description}</p>
                  {step.tip && <p className="text-xs text-ink-3">{`Совет: ${step.tip}`}</p>}
                  {found.length > 0 && (
                    <p className="text-xs text-ink-3">
                      {"Детали: "}
                      {found.map((piece, index) => (
                        <span key={piece.id}>
                          {index > 0 ? ", " : ""}
                          {onSelectPiece ? (
                            <button
                              type="button"
                              className="underline underline-offset-2 hover:text-ink-2"
                              onClick={() => onSelectPiece(piece.id)}
                            >
                              {piece.name}
                            </button>
                          ) : (
                            piece.name
                          )}
                        </span>
                      ))}
                    </p>
                  )}
                  {stepMaterials.length > 0 && (
                    <p className="text-xs text-ink-3">
                      {`Материалы: ${stepMaterials
                        .map((material) => MATERIAL_LABELS[material].toLowerCase())
                        .join(", ")}`}
                    </p>
                  )}
                  {missing.length > 0 && (
                    <p className="text-xs text-thread">
                      {`Шаг ссылается на детали, которых нет в выкройке: ${missing.join(", ")}. ` +
                        "Соберите выкройку заново или поправьте шаг."}
                    </p>
                  )}
                  {step.seam_ref &&
                    (seam ? (
                      <p className="text-xs text-ink-3">
                        {"Шов: "}
                        <Link
                          href={`/seams/${seam.id}`}
                          className="underline underline-offset-2 hover:text-ink-2"
                        >
                          {seam.name}
                        </Link>
                      </p>
                    ) : (
                      <p className="text-xs text-thread">
                        {`Шов «${step.seam_ref}» не найден в каталоге швов.`}
                      </p>
                    ))}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <details className="rounded-plate border border-hair bg-paper-hi p-3">
        <summary className="text-sm font-semibold text-green">Швы по рёбрам</summary>
        {sewnPieces.length === 0 ? (
          <p className="mt-2 text-sm text-ink-3">
            У этой выкройки нет рёбер, которые сшивают: сборка описана словами, без списка рёбер.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            <p className="text-xs text-ink-3">
              Имена рёбер — технические, они те же, что на лекале.
            </p>
            {sewnPieces.map((piece) => (
              <div key={piece.id}>
                <p className="text-sm text-ink-2">{piece.name}</p>
                <ul className="text-xs text-ink-3">
                  {(piece.seamEdges ?? []).map((edge) => {
                    const assigned = edgeSeams?.find(
                      (item) => item.pieceId === piece.id && item.edge === edge
                    );
                    const seam = assigned ? seamById(assigned.seamId) : undefined;
                    if (!assigned) {
                      return <li key={edge}>{`ребро «${edge}» — шов не назначен`}</li>;
                    }
                    if (!seam) {
                      return (
                        <li key={edge} className="text-thread">
                          {`ребро «${edge}» — шов «${assigned.seamId}» не найден в каталоге`}
                        </li>
                      );
                    }
                    return <li key={edge}>{`ребро «${edge}» — ${seam.name}`}</li>;
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </details>
    </div>
  );
}
