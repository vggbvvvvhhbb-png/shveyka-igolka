import type { Metadata } from "next";
import Link from "next/link";
import {
  ANSWER_MODE_DESCRIPTIONS,
  ASSISTANT_LIMITS,
  LIMIT_ANSWER_LABELS,
  WORK_MODE_DESCRIPTIONS,
  WORK_MODE_LABELS,
  type LimitAnswerMode,
  type LimitWorkMode,
} from "@shveyka/core";
import { Card, PageShell, SectionLabel } from "@/components/ui";

export const metadata: Metadata = {
  title: "Правила сайта и помощника — Швейка",
  description:
    "Как пользоваться Швейкой и помощником: режимы работы, лимиты, временные ограничения, что помощник умеет и чего не умеет.",
  alternates: { canonical: "/rules" },
};

/** Режимы работы: порядок — от простого к сложному. */
const WORK_MODES: LimitWorkMode[] = ["chat", "search", "reason", "research"];

/** Режимы ответа. */
const ANSWER_MODES: LimitAnswerMode[] = ["short", "steps", "why"];

/** Простой список «строка — значение». */
function Facts({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="divide-y divide-hair border-y border-hair">
      {items.map((item) => (
        <div key={item.label} className="flex flex-wrap gap-x-4 gap-y-1 py-3">
          <dt className="w-full text-sm font-medium text-ink sm:w-64">{item.label}</dt>
          <dd className="text-sm text-ink-2">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Страница правил.
 *
 * Пишется для человека, который никогда не работал с языковыми моделями:
 * без терминов, короткими фразами, с конкретными числами и примерами.
 * Все числа берутся из ядра — здесь они не расходятся с тем, что реально
 * настроено на сервере.
 */
export default function RulesPage() {
  return (
    <PageShell
      title="Правила сайта и помощника"
      latin="Normae · Как это устроено"
      subtitle="Коротко и без лишних слов: что умеет Швейка, как задавать вопросы помощнику, сколько вопросов можно задать и почему иногда ответ приходит не сразу."
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XV</p>
      </div>

      <div className="space-y-8">
        {/* ---------- Что это за сайт ---------- */}
        <Card title="Швейка в двух словах">
          <p className="text-ink-2">
            Швейка — бесплатный справочник по швейной машине Brother LS-200s для домашнего шитья.
            Здесь собраны ткани, швы и проекты с настройками машины, есть калькуляторы (сколько
            ткани купить, выгодно ли шить самой, какая фурнитура нужна), журнал сшитых вещей и
            помощник, который отвечает на вопросы.
          </p>
          <p className="text-ink-2">
            Регистрации нет, оплаты нет. Мерки и журнал шитья — личные, они хранятся под замком и
            видны только владельцу сайта.
          </p>
        </Card>

        {/* ---------- Как пользоваться ---------- */}
        <div>
          <SectionLabel>Как пользоваться сайтом</SectionLabel>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Card title="Справочник">
              <ul className="space-y-2 text-sm text-ink-2">
                <li>
                  <strong className="text-ink">Ткани</strong> — 35 записей: состав, плотность,
                  усадка, игла, нить, строчка, лапка, натяжение, уход и частые ошибки.
                </li>
                <li>
                  <strong className="text-ink">Швы</strong> — 16 записей: когда применять, как шить
                  по шагам, какие лапки и строчки.
                </li>
                <li>
                  <strong className="text-ink">Проекты</strong> — 6 изделий: сколько ткани нужно,
                  какие швы, чек-лист перед началом.
                </li>
                <li>Списки можно фильтровать и искать по слову — например, «лён».</li>
              </ul>
            </Card>

            <Card title="Калькуляторы">
              <ul className="space-y-2 text-sm text-ink-2">
                <li>
                  <strong className="text-ink">Раскрой</strong> — сколько ткани купить и сколько
                  сказать в магазине.
                </li>
                <li>
                  <strong className="text-ink">Выгода</strong> — дешевле ли шить самой, чем купить.
                </li>
                <li>
                  <strong className="text-ink">Аналог ткани</strong> — чем заменить ткань, если
                  нужной нет в магазине.
                </li>
                <li>
                  <strong className="text-ink">Фурнитура</strong> — сколько пуговиц, молний и ниток
                  понадобится.
                </li>
                <li>
                  <strong className="text-ink">Уход</strong> — как стирать и сушить, плюс табличка
                  для хранения вещи.
                </li>
              </ul>
            </Card>

            <Card title="Мерки и журнал">
              <ul className="space-y-2 text-sm text-ink-2">
                <li>
                  Мерки вводятся один раз на странице{" "}
                  <Link
                    href="/measurements"
                    className="underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper rounded"
                  >
                    «Мерки»
                  </Link>
                  . Дальше помощник подсказывает размер изделия по вашим меркам, а не «на глаз».
                </li>
                <li>
                  Журнал шитья: записываете сшитое — потом видно, сколько потратили и сколько
                  сэкономили.
                </li>
                <li>Мерки и журнал закрыты: их видите только вы и владелец сайта.</li>
              </ul>
            </Card>

            <Card title="Помощник: на сайте и в Telegram">
              <ul className="space-y-2 text-sm text-ink-2">
                <li>
                  На сайте помощник открыт на странице{" "}
                  <Link
                    href="/assistant"
                    className="underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper rounded"
                  >
                    «Помощник»
                  </Link>
                  .
                </li>
                <li>
                  В Telegram тот же помощник и те же калькуляторы — кнопка «Открыть бота» в подвале.
                </li>
                <li>История диалога сохраняется: можно вернуться к прошлому разговору.</li>
                <li>Помощник не требует регистрации и не просит данных о себе.</li>
              </ul>
            </Card>
          </div>
        </div>

        {/* ---------- Как спрашивать ---------- */}
        <Card title="Как задавать вопросы помощнику">
          <p className="text-ink-2">
            Помощник отвечает по каталогу Швейки и, в режимах с интернетом, по найденным страницам.
            Чем конкретнее вопрос, тем точнее ответ.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Так спросить лучше</p>
              <ul className="space-y-1 text-sm text-ink-2">
                <li>— Какая игла нужна для льна?</li>
                <li>— Как обработать срез муслина, чтобы не осыпался?</li>
                <li>— Сколько ткани на платье 44 размера при ширине 140 см?</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Так спросить хуже</p>
              <ul className="space-y-1 text-sm text-ink-2">
                <li>— Что делать?</li>
                <li>— Лён.</li>
                <li>— Сколько ткани?» (без изделия и размеров)</li>
              </ul>
            </div>
          </div>
          <p className="text-sm text-ink-3">
            Подсказка: назовите ткань и что собираетесь шить. Если нужна помощь с конкретной тканью,
            откройте её страницу и спросите прямо оттуда — помощник сразу увидит её настройки.
          </p>
        </Card>

        {/* ---------- Режимы работы ---------- */}
        <div>
          <SectionLabel>Режимы работы помощника</SectionLabel>
          <p className="mt-3 max-w-2xl text-ink-2">
            Режим выбирают вручную. По умолчанию включён самый быстрый — «Каталог».
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {WORK_MODES.map((mode) => (
              <Card key={mode} title={WORK_MODE_LABELS[mode]}>
                <p className="text-sm text-ink-2">{WORK_MODE_DESCRIPTIONS[mode]}</p>
                <p className="text-sm text-ink-3">
                  {mode === "chat"
                    ? "Отвечает за секунды."
                    : mode === "search"
                      ? "Обычно 5–10 секунд."
                      : mode === "reason"
                        ? "Обычно 10–20 секунд."
                        : "Обычно 20–40 секунд."}
                </p>
              </Card>
            ))}
          </div>
        </div>

        {/* ---------- Режимы ответа ---------- */}
        <Card title="Как будет выглядеть ответ">
          <p className="text-ink-2">
            Это второй переключатель: он меняет не источник данных, а форму ответа. Работает в любом
            режиме работы.
          </p>
          <Facts
            items={ANSWER_MODES.map((mode) => ({
              label: LIMIT_ANSWER_LABELS[mode],
              value: ANSWER_MODE_DESCRIPTIONS[mode],
            }))}
          />
        </Card>

        {/* ---------- Лимиты ---------- */}
        <div>
          <SectionLabel>Лимиты: сколько вопросов можно задать</SectionLabel>
          <p className="mt-3 max-w-2xl text-ink-2">
            Лимиты нужны, чтобы сайт не перегрузился и помощник оставался доступным для всех. Лимит
            считается по адресу человека: у вас он один, независимо от того, спрашиваете вы с
            телефона или с компьютера.
          </p>
          <div className="mt-4">
            <Facts
              items={[
                {
                  label: "Режим «Каталог»",
                  value: `${ASSISTANT_LIMITS.catalogPerMinute} вопросов в минуту. Это обычный ответ по справочнику — он почти ничего не стоит.`,
                },
                {
                  label: "Режимы с интернетом",
                  value: `${ASSISTANT_LIMITS.webPerMinute} вопросов в минуту суммарно на «Поиск», «Рассуждение» и «Ресёрч» вместе: они ходят в интернет и стоят заметно дороже.`,
                },
                {
                  label: "Длина вопроса",
                  value: `до ${ASSISTANT_LIMITS.maxQuestionLength} символов — примерно страница текста.`,
                },
                {
                  label: "Что помнит помощник",
                  value: `последние ${ASSISTANT_LIMITS.historyMessages} реплик диалога. Более старые сообщения в подсказку не попадают, но остаются в истории на сайте.`,
                },
                {
                  label: "Вопросы в конце ответа",
                  value: `до ${ASSISTANT_LIMITS.maxFollowUps} кнопок «Что спросить дальше» — по нажатию вопрос отправляется сам.`,
                },
                {
                  label: "Бесплатные модели",
                  value: `${ASSISTANT_LIMITS.freeModelsPerMinute} запросов в минуту. Это ограничение стороннего сервиса, а не сайта: когда бесплатные модели недоступны, помощник переключается на платные и отвечает медленнее, но работает.`,
                },
                {
                  label: "Одинаковые вопросы",
                  value:
                    "если вопрос уже звучал, ответ может показаться сразу — он берётся из кэша и не тратит лимит провайдера.",
                },
              ]}
            />
          </div>
        </div>

        {/* ---------- Временные ограничения ---------- */}
        <Card title="Временные ограничения: почему иногда ответ не приходит">
          <p className="text-ink-2">
            Помощник работает через внешние сервисы, поэтому иногда случаются перебои. Это временно:
            после восстановления всё работает как обычно, и ничего настраивать не нужно.
          </p>
          <Facts
            items={[
              {
                label: "Сайт перезапускается",
                value:
                  "во время работ или обновления сайт недоступен несколько минут. Помощник в Telegram тоже отвечает позже — он обращается к тому же сайту.",
              },
              {
                label: "Сервис моделей перегружен",
                value:
                  "ответ может задержаться на минуту или прийти с пометкой, что часть данных не нашлась. Можно повторить вопрос.",
              },
              {
                label: "Поиск в интернете недоступен",
                value:
                  "тогда режимы «Поиск», «Рассуждение» и «Ресёрч» временно не работают, а режим «Каталог» — работает: он берёт данные из справочника.",
              },
              {
                label: "Бесплатные модели не проверены",
                value:
                  "владелец сайта проверяет их раз в день. Если проверки не было, помощник временно переходит на платные модели: ответы длиннее по времени, зато без перебоев.",
              },
              {
                label: "Много вопросов подряд",
                value:
                  "если лимит исчерпан, сайт честно скажет об этом и предложит подождать минуту. Ничего не теряется — вопрос можно повторить.",
              },
            ]}
          />
        </Card>

        {/* ---------- Что помощник не делает ---------- */}
        <Card title="Чего помощник не делает">
          <ul className="space-y-2 text-ink-2">
            <li>
              <strong className="text-ink">Не выдумывает настройки.</strong> Если в каталоге нужного
              значения нет, помощник так и скажет и подскажет, как проверить.
            </li>
            <li>
              <strong className="text-ink">Не заменяет мастера.</strong> Это справочник по машинке,
              а не консультация по здоровью, безопасности или авторскому праву.
            </li>
            <li>
              <strong className="text-ink">Не берёт заказы и не продаёт.</strong> Помощник ничего не
              покупает и не бронирует.
            </li>
            <li>
              <strong className="text-ink">Не гарантирует результат.</strong> Поведение ткани
              зависит от партии, красителя и руки. Образец на обрезке всегда надёжнее.
            </li>
            <li>
              <strong className="text-ink">Не знает ваших мерок, если вы их не ввели.</strong> Без
              мерок подсказка по размеру не появится.
            </li>
          </ul>
        </Card>

        {/* ---------- Данные ---------- */}
        <Card title="Какие данные хранит сайт">
          <Facts
            items={[
              {
                label: "История диалогов",
                value:
                  "вопросы и ответы сохраняются, чтобы разговор можно было продолжить и посмотреть, что спрашивали раньше.",
              },
              {
                label: "Оценки ответов",
                value:
                  "палец вверх или вниз и ваш комментарий — по ним видно, где помощник отвечает плохо.",
              },
              {
                label: "Мерки и журнал шитья",
                value: "личные данные под замком: доступ только у владельца сайта по ключу.",
              },
              {
                label: "Обращения через форму",
                value: "приходят письмом владельцу и остаются в базе. Их видит только владелец.",
              },
              {
                label: "Чего сайт не делает",
                value: "не продаёт данные, не отправляет рассылки и не передаёт их третьим лицам.",
              },
              {
                label: "Как удалить историю",
                value: "напишите через форму обращений — владелец удалит запись.",
              },
            ]}
          />
        </Card>

        {/* ---------- Авторские права ---------- */}
        <Card title="Можно ли использовать материалы сайта">
          <p className="text-ink-2">
            Справочник и ответы помощника сделаны для личного шитья: берите, печатайте, шейте.
            Перепечатывать каталог целиком, продавать или выдавать за свой нельзя. Настройки машины
            можно применять свободно — это общеизвестные правила, а не чья-то интеллектуальная
            собственность.
          </p>
        </Card>

        {/* ---------- Куда писать ---------- */}
        <Card accent title="Нашли ошибку или хотите предложить что-то">
          <p className="text-ink-2">
            Напишите через форму обращений — письмо придёт владельцу сайта. Если нужен ответ,
            оставьте почту.
          </p>
          <Link
            href="/contacts"
            className="inline-flex items-center justify-center rounded-plate bg-thread px-5 py-2 font-medium text-paper-hi transition-colors hover:bg-thread-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
          >
            Контакты для обращения
          </Link>
        </Card>
      </div>
    </PageShell>
  );
}
