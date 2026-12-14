/**
 * Скелет паспорта ткани на время загрузки.
 *
 * Повторяет структуру FabricPassport: шапка, три колонки, ряд C.
 */
export function FabricPassportSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Загрузка паспорта ткани…"
      className="fabric-passport-plate animate-pulse space-y-6"
    >
      {/* Шапка паспорта */}
      <div className="fabric-passport-head space-y-3 border-b border-hair pb-5">
        <div className="h-5 w-20 rounded-plate bg-wash-2" />
        <div className="h-12 w-56 rounded-plate bg-wash-2" />
        <div className="h-4 w-64 rounded bg-wash" />
        <div className="flex flex-wrap gap-2">
          <div className="h-6 w-24 rounded-plate bg-wash" />
          <div className="h-6 w-24 rounded-plate bg-wash" />
          <div className="h-6 w-32 rounded-plate bg-wash" />
          <div className="h-6 w-28 rounded-plate bg-wash" />
        </div>
      </div>

      {/* Три колонки плиты */}
      <div className="fabric-passport-grid gap-6">
        {/* Левая колонка */}
        <div className="fabric-passport-col fabric-passport-col-left space-y-6">
          <div className="fabric-passport-block space-y-3">
            <div className="h-4 w-20 rounded-plate bg-wash-2" />
            <div className="space-y-3">
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-3/4 rounded bg-wash" />
            </div>
          </div>
          <div className="fabric-passport-block space-y-3 border-t border-hair pt-5">
            <div className="h-4 w-24 rounded-plate bg-wash-2" />
            <div className="space-y-2">
              <div className="h-7 w-full rounded bg-wash" />
              <div className="h-7 w-full rounded bg-wash" />
              <div className="h-7 w-full rounded bg-wash" />
              <div className="h-7 w-full rounded bg-wash" />
            </div>
          </div>
          <div className="fabric-passport-block space-y-3 border-t border-hair pt-5">
            <div className="h-4 w-28 rounded-plate bg-wash-2" />
            <div className="h-12 w-full rounded-plate bg-wash" />
          </div>
        </div>

        {/* Центр: плетение */}
        <div className="fabric-passport-col fabric-passport-col-center space-y-3">
          <div className="h-4 w-16 rounded-plate bg-wash-2" />
          <div className="weave-plate aspect-[4/3] bg-wash-2 rounded-plate border border-hair" />
          <div className="h-12 w-full rounded-plate bg-wash" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-14 w-full rounded-plate bg-wash" />
            <div className="h-14 w-full rounded-plate bg-wash" />
            <div className="h-14 w-full rounded-plate bg-wash" />
            <div className="h-14 w-full rounded-plate bg-wash" />
          </div>
        </div>

        {/* Правая колонка */}
        <div className="fabric-passport-col fabric-passport-col-right space-y-6">
          <div className="fabric-passport-block space-y-3">
            <div className="h-4 w-20 rounded-plate bg-wash-2" />
            <div className="space-y-2">
              <div className="h-3 w-1/3 rounded bg-wash" />
              <div className="h-5 w-full rounded bg-wash" />
              <div className="h-3 w-1/3 rounded bg-wash" />
              <div className="h-5 w-full rounded bg-wash" />
              <div className="h-3 w-1/3 rounded bg-wash" />
              <div className="h-5 w-full rounded bg-wash" />
            </div>
          </div>
          <div className="fabric-passport-block space-y-3 border-t border-hair pt-5">
            <div className="h-4 w-14 rounded-plate bg-wash-2" />
            <div className="h-10 w-full rounded-plate bg-gold-wash border-l-3 border-gold" />
          </div>
          <div className="fabric-passport-block space-y-3 border-t border-hair pt-5">
            <div className="h-4 w-10 rounded-plate bg-wash-2" />
            <div className="grid grid-cols-4 gap-2">
              <div className="h-16 w-full rounded-plate bg-wash" />
              <div className="h-16 w-full rounded-plate bg-wash" />
              <div className="h-16 w-full rounded-plate bg-wash" />
              <div className="h-16 w-full rounded-plate bg-wash" />
            </div>
          </div>
        </div>
      </div>

      {/* Ряд C: схема шитья и плотность */}
      <div className="fabric-passport-row-c border-t border-hair pt-5 space-y-6">
        <div className="fabric-passport-col fabric-passport-col-steps space-y-3">
          <div className="h-4 w-24 rounded-plate bg-wash-2" />
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[13rem] h-16 rounded-plate border border-hair bg-wash" />
            <div className="w-8 h-8 text-thread" />
            <div className="flex-1 min-w-[13rem] h-16 rounded-plate border border-hair bg-wash" />
            <div className="w-8 h-8 text-thread" />
            <div className="flex-1 min-w-[13rem] h-16 rounded-plate border border-hair bg-wash" />
            <div className="w-8 h-8 text-thread" />
            <div className="flex-1 min-w-[13rem] h-16 rounded-plate border border-hair bg-wash" />
            <div className="w-8 h-8 text-thread" />
            <div className="flex-1 min-w-[13rem] h-16 rounded-plate border border-hair bg-wash" />
          </div>
        </div>
        <div className="fabric-passport-col fabric-passport-col-density space-y-3 text-center">
          <div className="h-4 w-16 rounded-plate bg-wash-2 mx-auto" />
          <div className="flex justify-center gap-1">
            <div className="h-8 w-8 rounded-full bg-wash" />
            <div className="h-8 w-8 rounded-full bg-wash" />
            <div className="h-8 w-8 rounded-full bg-wash" />
            <div className="h-8 w-8 rounded-full bg-wash" />
          </div>
          <div className="h-4 w-24 rounded bg-wash mx-auto" />
          <div className="h-3 w-28 rounded bg-wash mx-auto" />
        </div>
      </div>
    </div>
  );
}
