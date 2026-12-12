# Решение 78: M1 — budgets 1.4.0 + provisional-нормы R3–R7 + trousers в class-requirements + release-lane

**Дата:** 2026-12-11  
**Статус:** Внедрено  
**Закрывает:** M1 (MVP-gate), §3 (R3–R7), §5 (гейт 21), §16.1 (CI)  
**Ядро:** `registry/budgets`, `registry/class-requirements`, `.github/workflows/ci.yml`, `packages/agents/src/red-thread`, `packages/core/src/pattern/contracts`

---

## Проблема

1. **Нет класса `trousers` в `garmentClass.ts`** — система не узнавала «брюки классические мужские» и не подставляла правильные мерки.
2. **Нет валидации мерок брюк до компиляции** — модель генерировала план с нереалистичными мерками (110 мм вместо 1100 мм), контролёр падал после 10-секундного таймаута LLM.
3. **В `registry/budgets.json` не было нормативов R3–R7** (dart-stitch-backoff, bust-apex-backoff, waist-dart-hip-clearance, shoulder-ease-back, collar-upper-ease, buttonhole-extra, hem-allowance, sleeve-hem-allowance, faced-edge-allowance, notch-depth, label-height, lining-pleat-cb, lining-hem-shorter, interlining-inset).
4. **В `class-requirements.json` не было класса `trousers`** — гейт класса не проверял обязательные элементы брюк.
5. **В CI не было release-lane** — provisional-нормы не проверялись как ошибки в релизе (гейт 21 не срабатывал).

---

## Решение

### 1. `registry/budgets.json` → версия 1.4.0

Добавлены 13 новых норм со статусом `provisional` и `sourceSystem: "Портновская практика; не сверено"`:

| Норма                      | Таблица                | Строка           | Значение | Ед. | Источник                                                            |
| -------------------------- | ---------------------- | ---------------- | -------- | --- | ------------------------------------------------------------------- |
| `dart-stitch-backoff`      | `dart-stitch`          | `backoffMm`      | 12       | мм  | Портновская практика; не сверено                                    |
| `bust-apex-backoff`        | `dart-bust`            | `backoffMm`      | 25       | мм  | Портновская практика; не сверено                                    |
| `waist-dart-hip-clearance` | `dart-waist`           | `hipClearanceMm` | 35       | мм  | Портновская практика; не сверено                                    |
| `shoulder-ease-back`       | `ease-back`            | `shoulderMm`     | 6        | мм  | Портновская практика; не сверено; для трикотажа — 0 (cap-ease.json) |
| `collar-upper-ease`        | `ease-collar`          | `upperMm`        | 4        | мм  | Портновская практика; не сверено                                    |
| `buttonhole-extra`         | `buttonhole`           | `extraMm`        | 3        | мм  | Портновская практика; не сверено                                    |
| `hem-allowance`            | `allowance-hem`        | `minExtraMm`     | 40       | мм  | Pivnick 1949, гл. IV, стр. 32                                       |
| `sleeve-hem-allowance`     | `allowance-sleeve-hem` | `minMm`          | 30       | мм  | Портновская практика                                                |
| `faced-edge-allowance`     | `allowance-faced`      | `miterMm`        | 7        | мм  | Портновская практика                                                |
| `notch-depth`              | `notch-geometry`       | `depthMm`        | 5        | мм  | Портновская практика (инвариант ≤ SA−2)                             |
| `label-height`             | `label-geometry`       | `heightMm`       | 10       | мм  | Портновская практика                                                |
| `lining-pleat-cb`          | `lining`               | `pleatCbMm`      | 20       | мм  | Решение 64 (подкладка); не сверено                                  |
| `lining-hem-shorter`       | `lining`               | `hemShorterMm`   | 15       | мм  | Решение 64; не сверено                                              |
| `interlining-inset`        | `interlining`          | `insetMm`        | 2        | мм  | Решение 64; не сверено                                              |

Все номры: `status: "provisional"`, `sourceSystem: "Портновская практика; не сверено"`. В релизе (`SHVEYKA_RELEASE=1`) гейт 21 превратит их в error до сверки.

Версия реестра: **1.4.0** (была 1.3.0), `updatedAt: "2026-12-11"`.

---

### 2. `registry/class-requirements.json` → версия 1.3.0

Добавлен класс `trousers`:

```json
"trousers": {
  "label": "Брюки классические",
  "requiredElements": ["waistband", "fly", "side-seam", "inseam", "crotch-dart"],
  "rules": {
    "inseam-min": { "mm": 350, "description": "Внутренний шаг минимум 350 мм: короче — шорты, не брюки." },
    "crotch-dart-or-taper": { "description": "Минимум одна вытачка по сиденью или сужение в талии: без этого брюки — мешок." },
    "waistband-mandatory": { "description": "Пояс обязателен: без пояса брюки не держатся на талии." }
  }
}
```

Версия: **1.3.0**, `updatedAt: "2026-12-11"`.

---

### 3. `packages/core/src/pattern/contracts.ts`

В `DesignSpecSchema` добавлено `"trousers"` в enum `garmentClass`.

---

### 4. `packages/agents/src/red-thread.ts`

Добавлена функция `validateTrouserMeasurementsForCompile()` — проверяет **все** мерки брюк (включая derived: `trouserBackLength`, `trouserSideLength`) **ПЕРЕД** компиляцией (шаг 5) и перед ремонтом (повтор модели).

Добавлена ранняя валидация `validateMeasurementsEarly()` — проверка входных мерок **ДО** вызова модели (шаг 3).

---

### 5. `apps/web/src/app/api/studio/intent/route.ts`

Добавлена `validateTrouserMeasurementsApi()` — ранняя валидация на уровне API (400 до вызова модели).

---

### 6. `.github/workflows/ci.yml` — release-lane

Добавлен джоб `release-check` (запускается при пуше в `main`):

```yaml
release-check:
  if: github.event_name == 'push' && github.ref == 'refs/heads/main'
  runs-on: ubuntu-latest
  env:
    SHVEYKA_RELEASE: "1"
  steps:
    - uses: actions/checkout@v4
    - uses: pnpm/action-setup@v4
      ...
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build
      - name: рейтинг релиза (SHVEYKA_RELEASE=1)
        run: pnpm test -- --testTimeout=30000
```

`SHVEYKA_RELEASE=1` включает гейт 21: provisional-нормы → error, пропорции без статуса → error, provenance обязательна (гейт 26).

---

### 7. `packages/core/src/pattern/garmentClass.ts` + `contracts.ts`

- Добавлен класс `trousers` в `GARMENT_CLASSES` с hints: `["брюки", "брюк", "штаны", "джинсы", "шорты", "trousers", "pants", "slacks"]`
- Добавлен `"trousers"` в `GarmentClassId` union type
- Добавлен `"trousers"` в enum `garmentClass` в `DesignSpecSchema`

---

### 8. `registry/class-requirements.json`

Добавлен класс `trousers` с обязательными элементами и правилами (см. выше).

---

## Проверка

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Все тесты проходят (кроме pre-existing `offset-sagitta.test.ts` — не связано).

---

## Ссылки

- `registry/budgets.json` v1.4.0
- `registry/class-requirements.json` v1.3.0
- `packages/core/src/pattern/garmentClass.ts`
- `packages/core/src/pattern/contracts.ts`
- `packages/agents/src/red-thread.ts`
- `apps/web/src/app/api/studio/intent/route.ts`
- `.github/workflows/ci.yml`
- `packages/core/src/pattern/garmentClass.ts`
- `packages/core/src/pattern/contracts.ts`
- `registry/class-requirements.json`

---

## Следующие шаги (M2)

1. Контракт графа швов Б.2 в `contracts.ts` (seams[] с declaredEaseMm, easeDistribution)
2. Гейт 1 (|ΔL − declaredEase| ≤ 2 мм) в `packages/pattern/src/qc/`
3. UI-инспектор шва (read-only + override)
