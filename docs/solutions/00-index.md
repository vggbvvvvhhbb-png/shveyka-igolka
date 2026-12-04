# Этап 11 — индекс решений

Одно решение — один файл, один коммит. Порядок применения совпадает с нумерацией.

| №   | Решение                                                                                                    | Закрывает          | Ядро (`packages/core`)                                           |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------- |
| 01  | [seed:fresh](01-seed-fresh.md)                                                                             | D1, D8             | `catalog/syncPlan`                                               |
| 02  | [Связи каталога](02-catalog-links.md)                                                                      | B1, D6a            | `catalog/links`                                                  |
| 03  | [SEO](03-seo.md)                                                                                           | B10                | `seo/*`                                                          |
| 04  | [AI: контекст, режимы, отказ, токены](04-ai-context.md)                                                    | B2 B3 B4 D3        | `ai/pageContext humanize modes fallback truncation prepareChat`  |
| 05  | [Кэш ответов и общий rate limit](05-cache-ratelimit.md)                                                    | B11 D4             | `ai/answerCache rateLimitStore`                                  |
| 06  | [Схемы швов](06-seam-diagrams.md)                                                                          | B8                 | `diagrams/seamSvg`                                               |
| 07  | [Стартовый экран](07-onboarding.md)                                                                        | B6                 | `onboarding/recommend`                                           |
| 08  | [Замок владельца](08-owner-lock.md)                                                                        | D2                 | `auth/ownerKey`                                                  |
| 09  | [PWA и офлайн-каталог](09-pwa-offline.md)                                                                  | B13                | —                                                                |
| 10  | [Бот, форма обращений, правила](10-bot-parity-contacts-rules.md)                                           | —                  | `ai/limits`                                                      |
| 11  | [Учёт токенов и админ-бот](11-token-usage-admin-bot.md)                                                    | —                  | `ai/usage`                                                       |
| 12  | [Пост в канал с кнопками и канал на сайте](12-channel-post-and-site-channel.md)                            | —                  | —                                                                |
| 13  | [Студия выкроек: геометрическое ядро и печать 1:1](13-pattern-studio-core.md)                              | —                  | `pattern/*` + `packages/pattern`                                 |
| 14  | [Профиль мерок, Контролёр и чат студии с трассой](14-stage3-profile-controller-trace.md)                   | —                  | `pattern/profile` + `agents/controller` + `packages/agents`      |
| 15  | [Панталоны Blair: книжный крой по рисункам](15-drawers-blair.md)                                           | —                  | `pattern/contracts` + `packages/pattern`                         |
| 16  | [Relay вместо APInex: провайдер и ролевые ключи](16-relay-keys.md)                                         | —                  | `ai/llm ai/webConfig ai/exa`                                     |
| 17  | [Перевод вытачки и круговой клёш](17-rotate-dart-and-flare.md)                                             | —                  | `pattern/contracts` + `packages/pattern`                         |
| 18  | [Карта маршрутов: один адрес — одно место](18-routes-map.md)                                               | —                  | `routes`                                                         |
| 19  | [Раскладка деталей на полотне](19-nesting-layout.md)                                                       | —                  | `packages/pattern/layout` + `calculator/cutting`                 |
| 20  | [Книжные рецепты этапа 4: что заблокировано](20-book-recipes-blockers.md)                                  | —                  | `pattern/contracts`                                              |
| 21  | [Доставка PDF выкройки в Telegram-бота](21-print-job-pdf-to-bot.md)                                        | —                  | `packages/db/queries/printJobs` + `apps/bot/flows/pattern`       |
| 22  | [Агент «Дизайнер»: подбор изделия по желанию](22-brainstorm-designer.md)                                   | —                  | `pattern/brainstorm`                                             |
| 23  | [Деплой: не хватало манифеста пакета](23-deploy-missing-package-manifest.md)                               | —                  | —                                                                |
| 24  | [Проекторный режим печати и отражение деталей](24-projector-and-mirror.md)                                 | —                  | `pattern/format` + `pattern/geometry/mirror`                     |
| 25  | [Пазловые листы A4: стык без наложений, миллиметровка и коды листов](25-puzzle-tiling.md)                  | —                  | `pattern/format` + `pattern/figure` + `packages/pattern/print`   |
| 26  | [Листы встык вместо пазла: ровный лист, стык без наложений, углы в градусах](26-butt-sheets-and-angles.md) | —                  | `pattern/format` + `packages/pattern/print` + `pattern/export`   |
| 27  | [Бесшовный перенос на листы A4: без нахлёста и без крестиков](27-seamless-a4-and-sheet-scheme.md)          | —                  | `pattern/format` + `packages/pattern/print` + `pattern/export`   |
| 28  | [Каталог выкроек по книге Blair и эскизы картинкой](28-blair-catalog-and-image-sketch.md)                  | —                  | `pattern/contracts` + `pattern/brainstorm` + `ai/images`         |
| 30  | [Круглые юбки: припуски по рёбрам, сгиб и проверка припуска](30-circle-skirt-geometry.md)                  | —                  | `packages/pattern` (рецепты, геометрия, контроль)                |
| 31  | [Градация выкроек: шкалы размеров и пересборка](31-grading.md)                                             | —                  | `pattern/grading` + `packages/pattern/grading`                   |
| 32  | [Красная нить: замысел человека → своя выкройка](32-red-thread.md)                                         | —                  | `pattern/program` + `pattern/archetypes` + `packages/agents`     |
| 33  | [Программа построения: правила вместо миллиметров](33-program-and-archetypes.md)                           | —                  | `pattern/program` + `pattern/archetypes`                         |
| 34  | [Печать A4 в обрез: чертёж до края листа, лист не режем](34-a4-bleed.md)                                   | —                  | `pattern/format` + `packages/pattern/print`                      |
| 35  | [Книжный слой: печатные номера страниц и нарезка OCR](35-book-layer.md)                                    | §8.1 п.5           | `pattern/books`                                                  |
| 36  | [Экспорт DXF-AAMA: выкройка для плоттера и CAD](36-dxf-aama.md)                                            | §12.2              | `packages/pattern/export/dxf`                                    |
| 37  | [Агент «Учитель»: поиск по книгам и честные цитаты](37-book-teacher-agent.md)                              | §10.1              | `pattern/bookSearch` + `packages/agents` + `packages/db`         |
| 38  | [Юбка клиньевая: 4, 6 или 12 клиньев по Pivnick](38-gored-skirt.md)                                        | §8.2 п.2           | `packages/pattern/recipes/gored-skirt` + `pattern/contracts`     |
| 39  | [Комбинация (слип) по ICS 1926: крой без лекал](39-slip-ics.md)                                            | §8.2 п.6           | `packages/pattern/recipes/slip-ics` + `pattern/contracts`        |
| 40  | [Инструкция по пошиву: шаги рецепта в PDF с выкройкой](40-sewing-instruction.md)                           | §12.2              | `packages/pattern/export/instruction` + `pattern/contracts`      |
| 41  | [Шкала градации Pivnick: сверка со сканом и отказ от неподтверждённых шагов](41-pivnick-grade-scale.md)    | §14.4 п.1          | `pattern/grading` + `pattern/data/grade-scales`                  |
| 42  | [Канвас студии: захват ребра, рулетка и подсветка пары швов](42-canvas-picking-and-measure.md)             | §11                | `packages/pattern/interaction` + `apps/web/studio`               |
| 43  | [Студия: хранение выкроек, правка параметров и выгрузка вектора](43-studio-persistence-and-export.md)      | §13                | `packages/db/queries/patterns` + `apps/web/api/studio`           |
| 44  | [PDF студии переживает перезапуск](44-pdf-studio-persistence.md)                                           | A1                 | `apps/web/lib/studioCache` + `packages/db/queries/patterns`      |
| 45  | [Ссылочная целостность на выкройку](45-pattern-fk.md)                                                      | A2                 | `packages/db/migrations` + `packages/db/schema`                  |
| 46  | [Брейншторм: JSON → SSE](46-brainstorm-sse.md)                                                             | §13                | `pattern/brainstormTrace` + `apps/web/api/studio/brainstorm`     |
| 47  | [Страховка решения 37: поиск по книгам на триграммах](47-book-chunks-trigram-guard.md)                     | §10.1              | `packages/db/queries/bookChunks`                                 |
| 48  | [OpenSloper как независимый второй контролёр качества](48-opensloper-second-opinion.md)                    | B1                 | `packages/agents/qc` + `packages/db/queries/patterns`            |
| 49  | [Основа лифа по Пивник: перед и спина с проверкой сходимости](49-bodice-sloper.md)                         | D4                 | `packages/pattern/recipes/bodice-sloper` + `pattern/pivnick`     |
| 50  | [Runbook: миграции базы данных](50-migrations-runbook.md)                                                  | §13                | `packages/db/migrations`                                         |
| 51  | [Шрифты в репозитории: сборка не зависит от Google Fonts](51-fonts-without-network.md)                     | —                  | `apps/web/public/fonts` + `apps/web/app/fonts.css`               |
| 52  | [Долевая по ребру талии, а не по ближней точке](52-grain-check-by-waist.md)                                | T1                 | `packages/pattern/src/qc` + `geometry/path`                      |
| 53  | [Настоящие мужские брюки по Pivnick 1949, гл. XX](53-mens-trousers-pivnick.md)                             | T2                 | `pattern/archetypes` + `pattern/trousers` + `packages/pattern`   |
| 54  | [Читаемость чертежа на телефоне](54-canvas-screen-space-legibility.md)                                     | T3                 | `apps/web/src/app/studio` + `packages/pattern/export`            |
| 55  | [Явный перестрой чертежа и версия](55-explicit-rebuild-and-version.md)                                     | T4                 | `packages/agents/src/program` + `pattern/pieces`                 |
| 56  | [Лекала, разделённые по материалам](56-pieces-by-material.md)                                              | T5                 | `packages/agents/src/program` + `packages/pattern/export`        |
| 57  | [Инструкция по пошиву: шов, ткань, порядок сборки](57-sewing-instruction-seams-fabric-order.md)            | T6                 | `pattern/contracts` + `packages/agents/src/program`              |
| 58  | [Форма мерок под рецепт](58-recipe-driven-measurement-form.md)                                             | T7                 | `pattern/measurement-form`                                       |
| 59  | [Панель методики и политика ГОСТ](59-methodology-panel-and-gost-policy.md)                                 | T8                 | `pattern/methodology`                                            |
| 60  | [Своя closed-form база построения: жакет, брюки, рубашка](60-closed-form-pattern-base.md)                  | T8                 | `packages/pattern/src/base`                                      |
| 61  | [Общий припуск: стык по кругу и панталоны вне суммы по талии](61-offset-wrap-joint-and-drawers-waist.md)   | T8                 | `packages/pattern/geometry/offset` + `packages/pattern/qc`       |
| 62  | [Горловина кривой и объединение припуска](62-neckline-curve-and-allowance-union.md)                        | T8 (продолжение)   | `packages/pattern/src/base` + `packages/pattern/geometry/offset` |
| 63  | [Статусы пропорций и гейты 17–21](63-proportion-status-and-qc-gates.md)                                    | V4.3 §5            | `packages/pattern/src/base` + `packages/pattern/qc`              |
| 64  | [Жакет комплектом: подборты, подкладка, карман, гейт комплектности](64-jacket-set-completeness.md)         | V4.3 §7 итерация 1 | `packages/pattern/src/base`                                      |
| 65  | [Стыки припуска по эталону Clipper2](65-join-semantics-by-clipper2.md)                                     | V4.3 §7 итерация 2 | `packages/pattern/geometry/offset`                               |
| 66  | [Припуск на целочисленной сетке](66-integer-grid-offset.md)                                                | V4.3 §7 итерация 2 | `packages/pattern/geometry/grid` + `offset`                      |
| 67  | [Объединение припуска: внешняя граница покрытой области](67-allowance-union-boundary.md)                   | V4.3 §7 итерация 2 | `packages/pattern/geometry/boolean` + `offset`                   |
| 68  | [Сигнал «припуск шире возможностей детали»](68-allowance-too-wide-signal.md)                               | V4.3 §7 итерация 2 | `packages/pattern/qc/allowance` + `geometry/path`                |

Решение 25 заменено решением 26: пазловые листы с волнистой рамкой сняты с
печати, формат `a4-puzzle` удалён из словаря ядра. Решение 25 остаётся в
истории — из него взяты миллиметровка, коды листов и размерные подписи.

Решение 27 убрало следом и режим `a4-tiles` с нахлёстом 10 мм и крестиками
совмещения: в проекте остался один формат A4 — листы встык, к которым
добавлена отдельная страница «Схема листов».

## Состояние

Все девять решений применены и закоммичены по одному на решение:

| Решение             | Коммит    |
| ------------------- | --------- |
| 05 Кэш и rate limit | `3db6415` |
| 06 Схемы швов       | `3c36e26` |
| 07 Стартовый экран  | `237548e` |
| 08 Замок владельца  | `ec48ebd` |
| 09 PWA и офлайн     | `f6a1003` |

Решения 01–04 были сделаны раньше (см. историю ветки `feat/stage-11-roadmap`).

## Допущения об именах (проверены)

Имена из роадмапа совпали с репозиторием, кроме одного: база подключается
через `getDbSingleton()`, а не через экспортируемый `db` — в вебе используется
`getDbSingleton()`.

- пакеты `@shveyka/core`, `@shveyka/db`, `@shveyka/pattern`; алиас `@/` в `apps/web`;
- `@shveyka/db` экспортирует `getDbSingleton`, таблицы `fabrics`, `seams`, `projects` и `withRetry`;
- id записи — колонка `id` (в seed.ts, 01);
- поля записей читаются в snake_case **и** camelCase (`catalog/normalize.ts`), так что регистр не важен;
- у швов и проектов шаги лежат в поле `steps`, у ткани есть `aliases`, `description`.

Все обращения к БД из веба собраны в `apps/web/src/lib/catalog.ts`.

## Подключение ядра

В `packages/core/src/index.ts`: `export * from './stage11';`

Пакет `packages/pattern` (геометрия выкроек) подключается отдельно: в вебе —
как зависимость `@shveyka/pattern`, путь в `tsconfig.base.json` —
`packages/pattern/src/index.ts`. Модуль PDF доступен по подпути
`@shveyka/pattern/export/pdf` и подключается только на сервере.

Пакет `packages/agents` (оркестрация работы студии) подключается в вебе как
`@shveyka/agents`: он зависит и от ядра, и от геометрии, поэтому оркестрация не
может лежать в одном из них без обратной зависимости.

## Переменные окружения (`.env.example`)

```bash
NEXT_PUBLIC_SITE_URL=https://shveyka.example   # 03: sitemap, canonical, JSON-LD
OWNER_KEY=                                     # 08: пусто = личные страницы открыты, как раньше
UPSTASH_REDIS_REST_URL=                        # 05: пусто = лимит в памяти процесса
UPSTASH_REDIS_REST_TOKEN=
```

## Проверка

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Все четыре команды проходят. Тестов 1480: 737 в ядре, 304 в геометрии
выкроек, 168 в базе (PGlite), 94 в вебе, 90 в боте, 73 в агентах, 14 в
админ-боте.

## Отличия от первоначального плана

- **09: прогрев каталога.** Список страниц берётся из `sitemap.xml` на
  устройстве, а не собирается в `layout.tsx`. Причина — сборка: `layout`
  с обращением к базе заставил бы `next build` требовать доступную БД, а в CI
  базы нет. Список из sitemap всегда совпадает с каталогом.
- **05: признак «ответ личный».** Кэш не сохраняет ответ, если в контекст
  попали мерки. Мерки попадают туда только у владельца (08), поэтому чужие
  ответы остаются кэшируемыми.
- **04: мерки не теряются при сборке контекста.** Поиск отдаёт сгруппированный
  контекст целиком, а мерки идут отдельным полем: в плоском списке записей
  каталога их нет, и раньше они молча терялись — промт оставался без размеров
  пользователя, а личный ответ попадал в общий кэш.
- **04: причина завершения важнее текста.** «stop» от провайдера означает, что
  ответ дописан целиком: законченный ответ часто не заканчивается точкой и
  не должен считаться оборванным.
- **06: правила классификации.** К правилам из плана добавлены «выворот»,
  «бейк» и «обтач» — иначе часть швов каталога получала бы общую схему
  стачного шва.

## Сознательно не сделано

- **B5 «Своя ткань», B7 разделение пользователей, B9 визарды на сайте, B14 сквозной сценарий** — требуют решения владельца по аккаунтам и миграций. 08 даёт безопасную основу: после выбора модели доступа `user_*` таблицы ложатся поверх `isOwner`.
- **Sentry и `pg_dump`** — это инфраструктура, а не код приложения.
- **История диалогов и оценки** — личными данными не являются, поэтому замком владельца не закрыты (см. 08, «Компромиссы»).
