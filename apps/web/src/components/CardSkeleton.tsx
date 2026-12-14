type CardSkeletonVariant = "fabric" | "seam" | "project";

/**
 * Сколько строк текста показывает скелет в каждом варианте.
 * Число строк совпадает с длиной текста в настоящей карточке.
 */
const textLines: Record<CardSkeletonVariant, number> = {
  fabric: 3,
  seam: 2,
  project: 2,
};

/**
 * Скелет карточки каталога на время загрузки.
 *
 * Повторяет форму настоящей карточки: название, подпись, строки текста
 * и строку со сложностью. Покачивание задаёт animate-pulse.
 */
export function CardSkeleton({ variant = "fabric" }: { variant?: CardSkeletonVariant }) {
  const lines = textLines[variant];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Загрузка карточки ${variant === "fabric" ? "ткани" : variant === "seam" ? "шва" : "проекта"}…`}
      className="card-plate overflow-hidden p-0 animate-pulse"
    >
      {variant === "fabric" && (
        // Fabric card has a pattern background area with pin and pinked edge
        <div className="h-32 border-b border-hair bg-wash-2 relative" />
      )}
      {variant !== "fabric" && (
        // Seam/Project cards start directly with content
        <div className="h-5 w-3/4 rounded bg-wash-2 mx-5 mt-5" />
      )}

      <div className="space-y-2 p-4">
        {variant === "fabric" ? (
          <>
            <div className="h-6 w-5/6 rounded bg-wash-2" />
            <div className="h-3 w-1/2 rounded bg-wash" />
            <div className="h-3 w-3/4 rounded bg-wash" />
            <div className="mt-4 flex items-center justify-between">
              <div className="flex gap-1">
                <div className="h-3 w-3 rounded-full bg-wash" />
                <div className="h-3 w-3 rounded-full bg-wash" />
                <div className="h-3 w-3 rounded-full bg-wash" />
                <div className="h-3 w-3 rounded-full bg-wash" />
              </div>
              <div className="flex gap-1">
                <div className="h-4 w-2 rounded bg-wash" />
                <div className="h-4 w-2 rounded bg-wash" />
                <div className="h-4 w-2 rounded bg-wash" />
                <div className="h-4 w-2 rounded bg-wash" />
                <div className="h-4 w-2 rounded bg-wash" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="h-4 w-2/3 rounded bg-wash" />
            <div className="mt-4 space-y-2">
              {Array.from({ length: lines }).map((_, index) => (
                <div
                  key={index}
                  className={`h-3 rounded bg-wash ${index === lines - 1 ? "w-2/3" : "w-full"}`}
                />
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2">
              <div className="h-4 w-6 rounded bg-wash" />
              <div className="h-3 w-24 rounded bg-wash" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
