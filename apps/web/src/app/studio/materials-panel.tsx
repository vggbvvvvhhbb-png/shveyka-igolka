import { countPhrase, type Material, type PatternPiece } from "@shveyka/core";
import { MATERIAL_LABELS, cutTotal, layoutForPrint } from "@shveyka/pattern/client";
import { useMemo } from "react";

/**
 * Панель «Лекала по материалам».
 *
 * Лекала одного изделия идут из разных тканей: основная, подкладка,
 * прокладка. Пока человек не видит, что и из чего резать, раскрой получается
 * неверным: подкладку вырезают из основной ткани, а потом её не хватает.
 *
 * Панель ничего не знает про студию: детали приходят пропсами. Поэтому её
 * можно поставить и в каталожную студию, и в режим «Своя выкройка по
 * замыслу» — состояние у каждого режима своё.
 *
 * Деталь без пометки о материале считается основной тканью: старые записи
 * остаются верными, а пустое поле не ломает раскрой.
 */

/** Порядок материалов в панели: сначала основное, потом вспомогательные. */
const MATERIAL_ORDER: readonly Material[] = ["main", "lining", "interfacing"];

/**
 * Подпись материала в родительном падеже: «из подкладки».
 *
 * У детали своя подпись (`materialLabel`), но у старых записей её нет — там
 * берём запасную, чтобы «резать 2 из подкладки» читалось одинаково всегда.
 */
const MATERIAL_LABEL_FALLBACK: Record<Material, string> = {
  main: "основной ткани",
  lining: "подкладки",
  interfacing: "прокладки",
};

/**
 * Рассчитывает расход ткани для группы деталей.
 *
 * Использует ту же логику раскладки, что и в PDF (layoutForPrint).
 * Возвращает длину полотна в метрах с запасом 10% на усадку и брак.
 */
export function calculateFabricYardage(
  pieces: readonly PatternPiece[],
  fabricWidthMm: number,
  material: Material
): { lengthM: number; piecesCount: number; widthCm: number } | null {
  const materialPieces = pieces.filter((p) => (p.material ?? "main") === material);
  if (materialPieces.length === 0) return null;

  try {
    const { placed } = layoutForPrint(materialPieces as PatternPiece[], {
      maxWidthMm: fabricWidthMm,
      gapMm: 20,
    });

    let minY = Infinity;
    let maxY = -Infinity;
    for (const item of placed) {
      const box = item.piece.outline.reduce(
        (acc, seg) => {
          let pts: { x: number; y: number }[] = [];
          if (seg.kind === "line") {
            pts = [seg.a, seg.b];
          } else if (seg.kind === "arc") {
            // Для дуги берем центр и крайние точки
            pts = [
              { x: seg.center.x + seg.r, y: seg.center.y },
              { x: seg.center.x - seg.r, y: seg.center.y },
              { x: seg.center.x, y: seg.center.y + seg.r },
              { x: seg.center.x, y: seg.center.y - seg.r },
            ];
          } else if (seg.kind === "bezier") {
            pts = [seg.a, seg.b, seg.c1, seg.c2];
          }
          for (const p of pts) {
            if (p) {
              acc.minY = Math.min(acc.minY, p.y);
              acc.maxY = Math.max(acc.maxY, p.y);
            }
          }
          return acc;
        },
        { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
      );
      minY = Math.min(minY, box.minY + item.offset.y);
      maxY = Math.max(maxY, box.maxY + item.offset.y);
    }

    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return null;

    const lengthMm = maxY - minY;
    // Добавляем 10% запаса на усадку, брак и навигацию
    const lengthWithMargin = lengthMm * 1.1;

    return {
      lengthM: Math.ceil(lengthWithMargin / 100) / 10, // округляем до 0.1 м вверх
      piecesCount: materialPieces.length,
      widthCm: fabricWidthMm / 10,
    };
  } catch {
    return null;
  }
};

/**
 * Форматирует расход ткани для отображения.
 */
export function formatYardage(yardage: { lengthM: number; piecesCount: number; widthCm: number } | null): string {
  if (!yardage) return "—";
  return `${yardage.lengthM.toFixed(1)} м (рулон ${yardage.widthCm.toFixed(0)} см, ${yardage.piecesCount} деталей)`;
}

/** Материал детали: деталь без пометки — основная ткань. */
export function materialOf(piece: PatternPiece): Material {
  return piece.material ?? "main";
}

/** Подпись материала детали в родительном падеже: «подкладки». */
export function materialLabelOf(piece: PatternPiece): string {
  return piece.materialLabel ?? MATERIAL_LABEL_FALLBACK[materialOf(piece)];
}

/**
 * Подпись количества раскроя: «резать 2 из подкладки».
 *
 * Число — `cutCount`: столько лекал вырезают из ткани. Для детали по сгибу
 * добавляем, сколько получится готовых деталей (`cutTotal`): по сгибу
 * вырезают вдвое меньше, а выходит вдвое больше.
 */
export function cutLabel(piece: PatternPiece): string {
  const material = materialLabelOf(piece);
  if (piece.onFold) {
    return `резать ${piece.cutCount} по сгибу из ${material} (получится ${cutTotal(piece)})`;
  }
  return `резать ${piece.cutCount} из ${material}`;
}

/** Детали одного материала. */
export type MaterialGroup = {
  material: Material;
  pieces: PatternPiece[];
};

/**
 * Группирует детали по материалу.
 *
 * Порядок групп — основная ткань, подкладка, прокладка: так человек читает
 * список в том же порядке, в каком покупает ткани.
 */
export function groupByMaterial(pieces: readonly PatternPiece[]): MaterialGroup[] {
  const groups: MaterialGroup[] = [];
  for (const material of MATERIAL_ORDER) {
    const list = pieces.filter((piece) => materialOf(piece) === material);
    if (list.length > 0) groups.push({ material, pieces: list });
  }
  return groups;
}

/** Что панель показывает. */
export type MaterialsPanelProps = {
  /** Детали выкройки: панель группирует их по материалу. */
  pieces: readonly PatternPiece[];
  /** Ширина рулона по материалам, миллиметры: подкладка обычно уже основной. */
  fabricWidths?: Partial<Record<Material, number>>;
  /** Выбранная деталь — её подсвечивают. */
  selectedPieceId?: string | null;
  /** Клик по детали: подсветить её на чертеже. */
  onSelectPiece?: (pieceId: string) => void;
  /**
   * Показать деталь во весь экран.
   *
   * Отдельное действие от подсветки: подсветка отвечает на вопрос «где она»,
   * а это — «покажи её поближе». На телефоне деталь на общем полотне не найти.
   */
  onFocusPiece?: (pieceId: string) => void;
};

/** Панель «Лекала по материалам». */
export function MaterialsPanel({
  pieces,
  fabricWidths,
  selectedPieceId,
  onSelectPiece,
  onFocusPiece,
}: MaterialsPanelProps) {
  if (pieces.length === 0) {
    return <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>;
  }

  const groups = groupByMaterial(pieces);

  // Рассчитываем расход ткани для каждого материала.
  const yardages = useMemo(() => {
    const result: Record<Material, ReturnType<typeof calculateFabricYardage>> = {
      main: null,
      lining: null,
      interfacing: null,
    };
    for (const group of groups) {
      const width = fabricWidths?.[group.material] ?? 1400;
      result[group.material] = calculateFabricYardage(pieces, width, group.material);
    }
    return result;
  }, [pieces, fabricWidths]);

  return (
    <div className="space-y-4">
      {groups.map((group) => {
        const width = fabricWidths?.[group.material];
        const yardage = yardages[group.material];
        return (
          <section key={group.material} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-green">
                {MATERIAL_LABELS[group.material]}
              </h3>
              <span className="text-xs text-ink-3">
                {countPhrase(group.pieces.length, ["деталь", "детали", "деталей"])}
                {width ? ` · ширина рулона ${(width / 10).toFixed(0)} см` : ""}
              </span>
            </div>
            {yardage && (
              <div className="text-xs text-gold font-mono bg-gold-wash px-2 py-1 rounded-plate inline-block">
                Расход: {formatYardage(yardage)}
              </div>
            )}
            <ul className="space-y-1">
              {group.pieces.map((piece) => {
                const selected = piece.id === selectedPieceId;
                return (
                  <li
                    key={piece.id}
                    className={[
                      "flex flex-wrap items-baseline justify-between gap-2 border-t border-hair pt-1",
                      selected ? "text-ink" : "text-ink-2",
                    ].join(" ")}
                  >
                    {onSelectPiece ? (
                      <button
                        type="button"
                        className="text-left text-sm underline-offset-2 hover:underline"
                        onClick={() => onSelectPiece(piece.id)}
                      >
                        {`Деталь ${piece.pieceNumber} — ${piece.name}`}
                      </button>
                    ) : (
                      <span className="text-sm">{`Деталь ${piece.pieceNumber} — ${piece.name}`}</span>
                    )}
                    <span className="text-xs">{cutLabel(piece)}</span>
                    {onFocusPiece && (
                      <button
                        type="button"
                        className="text-xs underline underline-offset-2 hover:text-ink-2"
                        onClick={() => onFocusPiece(piece.id)}
                      >
                        Показать
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
