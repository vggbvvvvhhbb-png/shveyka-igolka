# Индекс решений

Одно решение — один файл, один коммит. Порядок применения совпадает с
нумерацией. Решения 60–68 влиты в `main` (решение владельца); следующий свободный
номер — 83.

| №   | Решение                                                                                                                    | Закрывает   | Ядро (`packages/core`)                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [seed:fresh](01-seed-fresh.md)                                                                                             | D1, D8      | `catalog/syncPlan`                                                                                                                                         |
| 02  | [Связи каталога](02-catalog-links.md)                                                                                      | B1, D6a     | `catalog/links`                                                                                                                                            |
| 03  | [SEO](03-seo.md)                                                                                                           | B10         | `seo/*`                                                                                                                                                    |
| 04  | [AI: контекст, режимы, отказ, токены](04-ai-context.md)                                                                    | B2 B3 B4 D3 | `ai/pageContext humanize modes fallback truncation prepareChat`                                                                                            |
| 05  | [Кэш ответов и общий rate limit](05-cache-ratelimit.md)                                                                    | B11 D4      | `ai/answerCache rateLimitStore`                                                                                                                            |
| 06  | [Схемы швов](06-seam-diagrams.md)                                                                                          | B8          | `diagrams/seamSvg`                                                                                                                                         |
| 07  | [Стартовый экран](07-onboarding.md)                                                                                        | B6          | `onboarding/recommend`                                                                                                                                     |
| 08  | [Замок владельца](08-owner-lock.md)                                                                                        | D2          | `auth/ownerKey`                                                                                                                                            |
| 09  | [PWA и офлайн-каталог](09-pwa-offline.md)                                                                                  | B13         | —                                                                                                                                                          |
| 10  | [Бот, форма обращений, правила](10-bot-parity-contacts-rules.md)                                                           | —           | `ai/limits`                                                                                                                                                |
| 11  | [Учёт токенов и админ-бот](11-token-usage-admin-bot.md)                                                                    | —           | `ai/usage`                                                                                                                                                 |
| 12  | [Пост в канал с кнопками и канал на сайте](12-channel-post-and-site-channel.md)                                            | —           | —                                                                                                                                                          |
| 13  | [Студия выкроек: геометрическое ядро и печать 1:1](13-pattern-studio-core.md)                                              | —           | `pattern/*` + `packages/pattern`                                                                                                                           |
| 14  | [Профиль мерок, Контролёр и чат студии с трассой](14-stage3-profile-controller-trace.md)                                   | —           | `pattern/profile` + `agents/controller` + `packages/agents`                                                                                                |
| 15  | [Панталоны Blair: книжный крой по рисункам](15-drawers-blair.md)                                                           | —           | `pattern/contracts` + `packages/pattern`                                                                                                                   |
| 16  | [Relay вместо APInex: провайдер и ролевые ключи](16-relay-keys.md)                                                         | —           | `ai/llm ai/webConfig ai/exa`                                                                                                                               |
| 17  | [Перевод вытачки и круговой клёш](17-rotate-dart-and-flare.md)                                                             | —           | `pattern/contracts` + `packages/pattern`                                                                                                                   |
| 18  | [Карта маршрутов: один адрес — одно место](18-routes-map.md)                                                               | —           | `routes`                                                                                                                                                   |
| 19  | [Раскладка деталей на полотне](19-nesting-layout.md)                                                                       | —           | `packages/pattern/layout` + `calculator/cutting`                                                                                                           |
| 20  | [Книжные рецепты этапа 4: что заблокировано](20-book-recipes-blockers.md)                                                  | —           | `pattern/contracts`                                                                                                                                        |
| 21  | [Доставка PDF выкройки в Telegram-бота](21-print-job-pdf-to-bot.md)                                                        | —           | `packages/db/queries/printJobs` + `apps/bot/flows/pattern`                                                                                                 |
| 22  | [Агент «Дизайнер»: подбор изделия по желанию](22-brainstorm-designer.md)                                                   | —           | `pattern/brainstorm`                                                                                                                                       |
| 23  | [Деплой: не хватало манифеста пакета](23-deploy-missing-package-manifest.md)                                               | —           | —                                                                                                                                                          |
| 24  | [Проекторный режим печати и отражение деталей](24-projector-and-mirror.md)                                                 | —           | `pattern/format` + `pattern/geometry/mirror`                                                                                                               |
| 25  | [Пазловые листы A4: стык без наложений, миллиметровка и коды листов](25-puzzle-tiling.md)                                  | —           | `pattern/format` + `pattern/figure` + `packages/pattern/print`                                                                                             |
| 26  | [Листы встык вместо пазла: ровный лист, стык без наложений, углы в градусах](26-butt-sheets-and-angles.md)                 | —           | `pattern/format` + `packages/pattern/print` + `pattern/export`                                                                                             |
| 27  | [Бесшовный перенос на листы A4: без нахлёста и без крестиков](27-seamless-a4-and-sheet-scheme.md)                          | —           | `pattern/format` + `packages/pattern/print` + `pattern/export`                                                                                             |
| 28  | [Каталог выкроек по книге Blair и эскизы картинкой](28-blair-catalog-and-image-sketch.md)                                  | —           | `pattern/contracts` + `pattern/brainstorm` + `ai/images`                                                                                                   |
| 30  | [Круглые юбки: припуски по рёбрам, сгиб и проверка припуска](30-circle-skirt-geometry.md)                                  | —           | `packages/pattern` (рецепты, геометрия, контроль)                                                                                                          |
| 31  | [Градация выкроек: шкалы размеров и пересборка](31-grading.md)                                                             | —           | `pattern/grading` + `packages/pattern/grading`                                                                                                             |
| 32  | [Красная нить: замысел человека → своя выкройка](32-red-thread.md)                                                         | —           | `pattern/program` + `pattern/archetypes` + `packages/agents`                                                                                               |
| 33  | [Программа построения: правила вместо миллиметров](33-program-and-archetypes.md)                                           | —           | `pattern/program` + `pattern/archetypes`                                                                                                                   |
| 34  | [Печать A4 в обрез: чертёж до края листа, лист не режем](34-a4-bleed.md)                                                   | —           | `pattern/format` + `packages/pattern/print`                                                                                                                |
| 35  | [Книжный слой: печатные номера страниц и нарезка OCR](35-book-layer.md)                                                    | §8.1 п.5    | `pattern/books`                                                                                                                                            |
| 36  | [Экспорт DXF-AAMA: выкройка для плоттера и CAD](36-dxf-aama.md)                                                            | §12.2       | `packages/pattern/export/dxf`                                                                                                                              |
| 37  | [Агент «Учитель»: поиск по книгам и честные цитаты](37-book-teacher-agent.md)                                              | §10.1       | `pattern/bookSearch` + `packages/agents` + `packages/db`                                                                                                   |
| 38  | [Юбка клиньевая: 4, 6 или 12 клиньев по Pivnick](38-gored-skirt.md)                                                        | §8.2 п.2    | `packages/pattern/recipes/gored-skirt` + `pattern/contracts`                                                                                               |
| 39  | [Комбинация (слип) по ICS 1926: крой без лекал](39-slip-ics.md)                                                            | §8.2 п.6    | `packages/pattern/recipes/slip-ics` + `pattern/contracts`                                                                                                  |
| 40  | [Инструкция по пошиву: шаги рецепта в PDF с выкройкой](40-sewing-instruction.md)                                           | §12.2       | `packages/pattern/export/instruction` + `pattern/contracts`                                                                                                |
| 41  | [Шкала градации Pivnick: сверка со сканом и отказ от неподтверждённых шагов](41-pivnick-grade-scale.md)                    | §14.4 п.1   | `pattern/grading` + `pattern/data/grade-scales`                                                                                                            |
| 42  | [Канвас студии: захват ребра, рулетка и подсветка пары швов](42-canvas-picking-and-measure.md)                             | §11         | `packages/pattern/interaction` + `apps/web/studio`                                                                                                         |
| 43  | [Студия: хранение выкроек, правка параметров и выгрузка вектора](43-studio-persistence-and-export.md)                      | §13         | `packages/db/queries/patterns` + `apps/web/api/studio`                                                                                                     |
| 44  | [PDF студии переживает перезапуск](44-pdf-studio-persistence.md)                                                           | A1          | `apps/web/lib/studioCache` + `packages/db/queries/patterns`                                                                                                |
| 45  | [Ссылочная целостность на выкройку](45-pattern-fk.md)                                                                      | A2          | `packages/db/migrations` + `packages/db/schema`                                                                                                            |
| 46  | [Брейншторм: JSON → SSE](46-brainstorm-sse.md)                                                                             | §13         | `pattern/brainstormTrace` + `apps/web/api/studio/brainstorm`                                                                                               |
| 47  | [Страховка решения 37: поиск по книгам на триграммах](47-book-chunks-trigram-guard.md)                                     | §10.1       | `packages/db/queries/bookChunks`                                                                                                                           |
| 48  | [OpenSloper как независимый второй контролёр качества](48-opensloper-second-opinion.md)                                    | B1          | `packages/agents/qc` + `packages/db/queries/patterns`                                                                                                      |
| 49  | [Основа лифа по Пивник: перед и спина с проверкой сходимости](49-bodice-sloper.md)                                         | D4          | `packages/pattern/recipes/bodice-sloper` + `pattern/pivnick`                                                                                               |
| 50  | [Runbook: миграции базы данных](50-migrations-runbook.md)                                                                  | §13         | `packages/db/migrations`                                                                                                                                   |
| 51  | [Шрифты в репозитории: сборка не зависит от Google Fonts](51-fonts-without-network.md)                                     | —           | `apps/web/public/fonts` + `apps/web/app/fonts.css`                                                                                                         |
| 52  | [Проверка долевой по ребру талии](52-grain-check-by-waist.md)                                                              | A5          | `packages/pattern/src/qc`                                                                                                                                  |
| 53  | [Настоящие мужские брюки по Pivnick 1949](53-mens-trousers-pivnick.md)                                                     | —           | `packages/pattern/src/recipes/trousers-pivnick`                                                                                                            |
| 54  | [Читаемость чертежа на телефоне](54-canvas-screen-space-legibility.md)                                                     | —           | `apps/web/src/app/studio`                                                                                                                                  |
| 55  | [Явный перестрой: мерки → кнопка → версия](55-explicit-rebuild-and-version.md)                                             | —           | `packages/db/queries/patterns` + `apps/web/src/app/studio`                                                                                                 |
| 56  | [Лекала по материалам: интерфейс, PDF и раскладка](56-pieces-by-material.md)                                               | —           | `packages/pattern/src/export/materials`                                                                                                                    |
| 57  | [Инструкция по шитью: шов на ребро, ткань, порядок сборки](57-sewing-instruction-seams-fabric-order.md)                    | —           | `packages/pattern/src/export/instruction`                                                                                                                  |
| 58  | [Форма мерок по рецепту](58-recipe-driven-measurement-form.md)                                                             | —           | `apps/web/src/app/studio`                                                                                                                                  |
| 59  | [Панель «Методика построения» и политика ГОСТ](59-methodology-panel-and-gost-policy.md)                                    | —           | `apps/web/src/app/studio` + `packages/pattern/src/export`                                                                                                  |
| 60  | [Closed-form база построения](60-closed-form-pattern-base.md)                                                              | —           | `packages/pattern/src/base`                                                                                                                                |
| 61  | [Общий припуск: стык по кругу](61-offset-wrap-joint-and-drawers-waist.md)                                                  | —           | `packages/pattern/geometry/offset` + `qc`                                                                                                                  |
| 62  | [Горловина кривой и объединение припуска](62-neckline-curve-and-allowance-union.md)                                        | —           | `packages/pattern/src/base` + `geometry/offset`                                                                                                            |
| 63  | [Статусы пропорций и гейты 17–21](63-proportion-status-and-qc-gates.md)                                                    | V4.3 §5     | `packages/pattern/src/base` + `qc`                                                                                                                         |
| 64  | [Жакет комплектом и гейт комплектности](64-jacket-set-completeness.md)                                                     | V4.3 §7     | `packages/pattern/src/base`                                                                                                                                |
| 65  | [Стыки припуска по Clipper2](65-join-semantics-by-clipper2.md)                                                             | V4.3 §7     | `packages/pattern/geometry/offset`                                                                                                                         |
| 66  | [Припуск на целочисленной сетке](66-integer-grid-offset.md)                                                                | V4.3 §7     | `packages/pattern/geometry/grid`                                                                                                                           |
| 67  | [Объединение припуска: граница покрытой области](67-allowance-union-boundary.md)                                           | V4.3 §7     | `packages/pattern/geometry/boolean`                                                                                                                        |
| 68  | [Сигнал «припуск шире возможностей детали»](68-allowance-too-wide-signal.md)                                               | V4.3 §7     | `packages/pattern/qc/allowance` + `geometry/path`                                                                                                          |
| 69  | [Итерация 0: конституция V5.1, реестры, первая честная цифра](69-iteration-0-constitution-registry.md)                     | §16.1       | `packages/core/src/registry` + `registry/`                                                                                                                 |
| 70  | [Ветка integer-grid слита в main](70-merge-integer-grid-into-main.md)                                                      | §1.5        | `packages/pattern/src/base` + `registry/`                                                                                                                  |
| 71  | [Контракт поставщика и адаптер FreeSewing](71-supplier-contract-freesewing-adapter.md)                                     | §16.3       | `packages/core/src/supplier` + `packages/pattern/src/supplier`                                                                                             |
| 72  | [Сторожи ловушек, карта мерок, непрерывность](72-supplier-traps-and-lipschitz.md)                                          | §16.3       | `packages/core/src/supplier` + `packages/pattern/scripts`                                                                                                  |
| 73  | [Форма в словаре поставщика, бейдж происхождения, запрет выгрузки](73-supplier-studio-and-provenance.md)                   | §16.3       | `packages/core/src/supplier` + `apps/web/src/app/studio`                                                                                                   |
| 74  | [Ширина каталога, вменяемый припуск, пакетный рендер](74-supplier-width-and-batch-render.md)                               | §16.3       | `packages/pattern/src/supplier` + `packages/pattern/scripts`                                                                                               |
| 75  | [Комплект макета: выбор, протокол, порядок сборки, журнал](75-mockup-kit-selection-and-protocol.md)                        | §16.3 §8.5  | `packages/core/src/mockup` + `packages/pattern/src/mockup`                                                                                                 |
| 76  | [Каталог мутаций на всю базу, шесть пробников, приёмка считает тесты](76-mutation-catalogue-and-six-probes.md)             | §8.6 §16.1  | `packages/pattern/src/qc/efficacy` + `packages/pattern/scripts`                                                                                            |
| 77  | [Где стоит проверка: класс изделия, честная неудача, одна сборка](77-class-gate-and-honest-failure.md)                     | §16.1       | `packages/agents/src/red-thread` + `packages/pattern/src/build`                                                                                            |
| 78  | [M1: budgets 1.4.0 + provisional-нормы R3–R7 + trousers в class-requirements + release-lane](78-m1-budgets-provisional.md) | M1 §3 §5    | `registry/budgets` + `registry/class-requirements` + `.github/workflows/ci.yml` + `packages/agents/src/red-thread` + `packages/core/src/pattern/contracts` |
| 79  | [Акт сверки 12.12: конституция V6.0, числа под проверкой, два правила](79-akt-sverki-12-12.md)                             | §1.2 §15.1  | `scripts/verify-numbers` + `registry/manifest`                                                                                                             |
| 80  | [Сагитта припуска: кривую режем по допуску, а не двенадцатью отрезками](80-sagitta-offset-tolerance.md)                    | §5.7        | `packages/pattern/src/geometry/offset`                                                                                                                     |
| 81  | [Гейт 18 как физическое свойство, детектор наложения, скорость сборки](81-gate18-and-speed.md)                             | §8.6 §5.7   | `packages/pattern/src/qc/allowance` + `packages/pattern/src/geometry/offset` + `packages/pattern/src/geometry/split`                                       |
| 82  | [Булева стадия на Clipper2, честный стенд DR/FPR, золотой набор припуска](82-clipper2-union-stand-golden.md)               | §8.6 §5.7   | `packages/pattern/src/geometry/boolean` + `packages/pattern/src/qc/efficacy` + `packages/core/src/registry`                                                |
| 83  | [Пары надсечек по координатам, честная мера съеденного припуска](83-notch-pairs-and-eaten-allowance.md)                    | §8.6 §5.7   | `packages/core/src/supplier/seam-graph` + `packages/pattern/src/qc/allowance` + `packages/pattern/src/geometry/boolean`                                    |
| 84  | [Пары швов по объявлению, замер по ветке выдачи, паспорт проверок](84-declared-seam-pairs-and-measured-gates.md)           | §8.6 §5.7   | `packages/pattern/src/qc/efficacy` + `packages/pattern/src/export/passport` + `apps/web/src/app/truth`                                                     |
| 85  | [Формы, которые нельзя выдавать, и запрет литерала припуска](85-not-issuable-designs-and-allowance-literal-lint.md)        | §8.6 §5.7   | `packages/pattern/src/supplier/issuability` + `registry/supplier-issuability` + `eslint.config.mjs`                                                        |

Решение 25 заменено решением 26: пазловые листы с волнистой рамкой сняты с
печати, формат `a4-puzzle` удалён из словаря ядра. Решение 25 остаётся в
истории — из него взяты миллиметровка, коды листов и размерные подписи.

Решение 27 убрало следом и режим `a4-tiles` с нахлёстом 10 мм и крестиками
совмещения: в проекте остался один формат A4 — листы встык, к которым
добавлена отдельная страница «Схема листов».

## Состояние

Проект живёт по конституции `docs/architecture/ARCHITECTURE_PROMPT.md` (V5.1).
Итерация 0 закрыта решением 69: реестры в `registry/`, гейты в CI, первый
прогон gate-efficacy, три быстрых фикса живого кода.

Итерация 2 («Адаптер FreeSewing (ширина)») идёт частями 71–75. Машинный DoD
закрыт: 22 изделия проходят через наш канвас и наш PDF, у каждого provenance и
статус, матрица возможностей и карта ветвлений измерены на двенадцати
шаблонах. Human-DoD закрыт: владелец выбрал под макет жакет, брюки и свитер, а
комплект макета измерен по трём дизайнам — протокол, раскрой и журнал готовы,
порядок сборки не выведен (граф швов форм поставщика пуст, это следующая
задача).

Итерации 1/5/7 не стартуют, пока не закрыт блокирующий human-DoD: 3 оценщика
и 1 ателье (цена, формат отчёта, срок).

## Допущения об именах (проверены)

- пакеты `@shveyka/core`, `@shveyka/db`, `@shveyka/pattern`; алиас `@/` в `apps/web`;
- база подключается через `getDbSingleton()`, а не через экспортируемый `db`;
- id записи — колонка `id`; поля записей читаются в snake_case **и** camelCase,
  так что регистр не важен;
- у швов и проектов шаги лежат в поле `steps`, у ткани есть `aliases`, `description`;
- обращения к БД из веба собраны в `apps/web/src/lib/catalog.ts`.

## Подключение ядра

В `packages/core/src/index.ts`: `export * from './stage11';`

Пакет `packages/pattern` (геометрия выкроек) подключается отдельно: в вебе —
как зависимость `@shveyka/pattern`, путь в `tsconfig.base.json` —
`packages/pattern/src/index.ts`. Модуль PDF доступен по подпути
`@shveyka/pattern/export/pdf` и подключается только на сервере.

Пакет `packages/agents` (оркестрация работы студии) подключается в вебе как
`@shveyka/agents`: он зависит и от ядра, и от геометрии, поэтому оркестрация не
может лежать в одном из них без обратной зависимости.

Реестры живут в `packages/core/src/registry` и читаются как модули
`@shveyka/core/registry/*`; данные — в `registry/` в корне репозитория.

## Переменные окружения (`.env.example`)

```bash
NEXT_PUBLIC_SITE_URL=https://shveyka.example   # 03: sitemap, canonical, JSON-LD
OWNER_KEY=                                     # 08: пусто = личные страницы открыты, как раньше
UPSTASH_REDIS_REST_URL=                        # 05: пусто = лимит в памяти процесса
UPSTASH_REDIS_REST_TOKEN=
DATABASE_URL=                                  # без него студия работает без сохранения
```

## Проверка

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm --filter @shveyka/pattern exec tsx scripts/doc-tokens.ts
pnpm --filter @shveyka/pattern exec tsx scripts/license-scan.ts
pnpm --filter @shveyka/pattern exec tsx scripts/capability-probe.ts --check
pnpm --filter @shveyka/pattern exec tsx scripts/branch-probe.ts --check
pnpm --filter @shveyka/pattern exec tsx scripts/supplier-probe.ts --check
pnpm --filter @shveyka/pattern exec tsx scripts/batch-render.ts --check
pnpm --filter @shveyka/pattern exec tsx scripts/mockup-probe.ts --check
pnpm --filter @shveyka/pattern exec tsx scripts/mutation-probe.ts
```

Матрица возможностей поставщиков (`registry/capabilities.json`), карта
ветвлений (`registry/branches.json`), результат сборки на форме поставщика
(`registry/supplier-builds.json`), результат пакетного рендера
(`registry/render-batch.json`), измеренный комплект макета
(`registry/mockup-plan.json`) и измеренная способность контролёра ловить
поломки (`registry/gate-efficacy.json`) генерируются кодом и руками не правятся:
`capability-probe.ts --check`, `branch-probe.ts --check`,
`supplier-probe.ts --check`, `batch-render.ts --check`, `mockup-probe.ts
--check` и `mutation-probe.ts` в CI роняют сборку, если измеренное разошлось с
лежащим в репозитории. Решение владельца о выборе под макет лежит отдельно, в
`registry/mockup-selection.json`, и пробником не переписывается.

Тесты: 7 пакетов, все зелёные (core 83 файла, pattern 46, db 22, web 25,
bot 11, agents 8, admin-bot 2) — 1942 теста (1936 пройдено, 6 пропущено).
