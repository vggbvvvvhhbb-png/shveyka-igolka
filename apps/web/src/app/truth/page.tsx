import type { Metadata } from "next";
import { Card, PageShell, SectionLabel } from "@/components/ui";
import { COVERAGE_VERDICT_LABELS } from "@/lib/coverage";
import {
  coverageSnapshot,
  efficacyTrendSnapshot,
  gatesSnapshot,
  passportSnapshot,
  visualSnapshot,
} from "@/lib/truth";
import type { PassportGate } from "@shveyka/pattern/qc/passport";

export const metadata: Metadata = {
  title: "Что проверено — Швейка",
  description:
    "Живые числа из реестров: как наши проверки ловят поломки, какие формы поставщика чем проверены и где визуальный контроль. Без приукрашивания.",
  alternates: { canonical: "/truth" },
};

// Числа живые: страница читает реестры при каждом запросе, а не при сборке.
export const dynamic = "force-dynamic";

/**
 * Витрина правды.
 *
 * Здесь нет обещаний: только то, что действительно измерено. Каждое число
 * взято из реестра проекта, и рядом стоит, что оно значит. Там, где замера
 * не было, написано «не измерено» — потому что «не измерено» и «всё в
 * порядке» — это разные вещи, и путать их нельзя.
 */

/** Процент по-русски: «21,5 %», «100 %». */
function percent(value: number): string {
  const scaled = value * 100;
  const text = Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1).replace(".", ",");
  return `${text}\u00a0%`;
}

/** Месяцы по-человечески: «декабря». */
const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

/**
 * Дата замера — по-русски: «10 декабря 2026».
 *
 * Дата без времени разбирается по частям: иначе «2026-12-08» съехало бы на
 * день на машине в других часовых поясах.
 */
function dateText(value: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (parts) {
    const [, year, month, day] = parts;
    return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

/** Доля: число или честное «не измерено». */
function share(value: number | null): string {
  if (value === null) return "не измерено";
  return percent(value);
}

/** Статус гейта словами. */
const GATE_STATUS_LABELS: Record<string, string> = {
  measured: "измерено",
  provisional: "предварительно",
  "not-measured": "не измерено",
};

/** Число по-русски: 0,93 вместо 0.9293. */
function decimal(value: number | null): string {
  return value === null ? "—" : value.toFixed(2).replace(".", ",");
}

/**
 * Строки паспорта: гейт, его числа и вердикт.
 *
 * Числа показаны рядом с названием гейта, а не в отдельной колонке: читать
 * «DR 0,41» без названия гейта бессмысленно, а «проверено слабо» без числа —
 * голословно.
 */
function passportRows(items: PassportGate[]) {
  return items.map((item) => (
    <li key={item.gate}>
      {item.name}: DR {decimal(item.dr)}, FPR {decimal(item.fpr)} (примеров {item.n})
      {item.note ? <span className="block text-ink-3">{item.note}</span> : null}
    </li>
  ));
}

export default function TruthPage() {
  const gates = gatesSnapshot();
  const coverage = coverageSnapshot();
  const visual = visualSnapshot();
  const trend = efficacyTrendSnapshot();
  const passport = passportSnapshot();

  return (
    <PageShell
      title="Что проверено"
      latin="Veritas · Витрина правды"
      subtitle="Живые числа из реестров проекта: как наши проверки ловят поломки, какие формы поставщика чем проверены и где визуальный контроль. Там, где замера не было, стоит «не измерено»."
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVI</p>
      </div>

      <div className="space-y-8">
        {/* ---------- Что это за страница ---------- */}
        <Card title="Что здесь показано">
          <p className="text-ink-2">
            Каждое число на этой странице прочитано из реестра — файла, куда пробники складывают
            результаты своих прогонов. Числа не округлены в красивую сторону и не дополнены
            догадками: если проверка не измерялась, в её строке стоит «не измерено».
          </p>
          <p className="text-ink-2">
            Обновляются числа сами: каждый прогон переписывает реестр, и страница читает его заново
            при каждом открытии.
          </p>
        </Card>

        {/* ---------- Гейты качества ---------- */}
        <div>
          <SectionLabel>Что показывают проверки качества</SectionLabel>
          <p className="mt-3 max-w-2xl text-ink-2">
            Каждый гейт — проверка, которая должна поймать поломку. DR — доля поломок, которые гейт
            нашёл. FPR — доля исправных выкроек, которые он зря забраковал. n — сколько примеров
            прогнали: чем больше примеров, тем надёжнее число, а при малой выборке замер остаётся
            предварительным.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-ink-3">
                <tr>
                  <th className="py-1 pr-3">№</th>
                  <th className="py-1 pr-3">Проверка</th>
                  <th className="py-1 pr-3">Уровень</th>
                  <th className="py-1 pr-3">DR</th>
                  <th className="py-1 pr-3">FPR</th>
                  <th className="py-1 pr-3">Примеров</th>
                  <th className="py-1 pr-3">Норматив</th>
                  <th className="py-1">Статус</th>
                </tr>
              </thead>
              <tbody>
                {gates.gates.map((gate) => (
                  <tr key={gate.id} className="border-t border-hair align-top">
                    <td className="py-1 pr-3 text-ink-3">{gate.id}</td>
                    <td className="py-1 pr-3 text-ink-2">{gate.name}</td>
                    <td className="py-1 pr-3 text-ink-3">{gate.level}</td>
                    <td className="py-1 pr-3 text-ink-2">{share(gate.dr)}</td>
                    <td className="py-1 pr-3 text-ink-2">{share(gate.fpr)}</td>
                    <td className="py-1 pr-3 text-ink-3">{gate.n > 0 ? gate.n : "—"}</td>
                    <td className="py-1 pr-3 text-ink-2">
                      {gate.status === "not-measured"
                        ? "не измерено"
                        : gate.holdsNorm
                          ? "держит"
                          : "не держит"}
                    </td>
                    <td className="py-1 text-ink-2">
                      {GATE_STATUS_LABELS[gate.status] ?? gate.status}
                      {gate.demoted && ", уровень понижен"}
                      {gate.note && <span className="block text-ink-3">{gate.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            {`Измерено гейтов: ${gates.measuredCount} из ${gates.totalCount}. ` +
              `Несущих гейтов, держащих норматив: ${gates.holdsNormCount} из ${gates.bearingCount}. ` +
              (gates.drMin !== null && gates.fprMax !== null
                ? `Уровень понижают до метрики там, где норматив DoD не держится: DR ниже ${percent(
                    gates.drMin
                  )} или FPR выше ${percent(gates.fprMax)}.`
                : "")}
          </p>
          <p className="mt-1 text-xs text-ink-3">
            Названия гейтов — технические, из реестра. Уровни: error — ошибка, останавливает выдачу;
            warn — предупреждение; metric — метрика, выдачу не останавливает; north-star — ориентир,
            а не проверка; release-gate — условие выпуска; agent-dod — внутренняя проверка.
          </p>
          <p className="mt-1 text-xs text-ink-3">
            {`Источник: registry/gate-efficacy.json, замер от ${dateText(
              gates.measuredAt
            )}. Названия и уровни гейтов — registry/manifest.json.`}
          </p>
        </div>

        {/* ---------- Покрытие и слепые пятна ---------- */}
        <div>
          <SectionLabel>Чего система не видит</SectionLabel>
          {gates.coverage ? (
            <p className="mt-3 max-w-2xl text-ink-2">
              {`Объявленных пар швов на ${gates.coverage.anchors} изделиях: ${
                gates.coverage.declaredPairs
              }. Проверять пары есть на ${gates.coverage.anchorsWithDeclaredPairs} изделиях. ` +
                "Высокий DR при узком предмете означает не «много дефектов ловим», а «мало изделий проверяем» — эти два числа читаются вместе."}
            </p>
          ) : (
            <p className="mt-3 text-sm text-ink-2">Покрытие не измерено.</p>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs text-ink-3">Дефекты, которые никто не поймал</p>
              {gates.blindSpots.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Слепых пятен нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">
                  {gates.blindSpots.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-3">Законные изменения — гейт молчал правильно</p>
              {gates.legalVariants.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">
                  {gates.legalVariants.map((item) => (
                    <li key={item.id}>
                      {item.id}: {item.witness}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-3">
                Пробелы покрытия — дефект есть, свойство его не видит
              </p>
              {gates.coverageGaps.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">
                  {gates.coverageGaps.map((item) => (
                    <li key={item.id}>
                      {item.id}: {item.witness}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-3">Измерить нечем — классы дефектов без замера</p>
              {gates.unmeasuredMutations.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <>
                  <p className="mt-1 text-xs text-ink-3">
                    Слепых пятен выше — это про пойманные и непойманные дефекты. А эти классы не
                    измерялись вовсе: их ни видно, ни поймать пока нечем.
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-ink-2">
                    {gates.unmeasuredMutations.map((item) => (
                      <li key={item.id}>
                        {item.label}: {item.note}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ---------- Паспорт проверок ---------- */}
        <Card title="Паспорт проверок">
          <p className="text-ink-2">
            Паспорт отвечает на вопрос «что можно считать проверенным» — и отвечает по-человечески:
            что проверено, что проверено слабо, а что не проверено вовсе. Та же страница печатается
            в PDF выкройки — перед калибровочным квадратом, чтобы человек увидел её, когда уже решил
            кроить.
          </p>
          <p className="mt-2 text-ink-2">{passport.summary}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-xs text-ink-3">Проверено</p>
              {passport.verified.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">
                  {passportRows(passport.verified)}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-3">Проверено слабо</p>
              {passport.weak.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">{passportRows(passport.weak)}</ul>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-3">Не проверено</p>
              {passport.unmeasured.length === 0 ? (
                <p className="mt-1 text-sm text-ink-2">Таких нет.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-ink-2">
                  {passportRows(passport.unmeasured)}
                </ul>
              )}
            </div>
          </div>
          {passport.falsification.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs text-ink-3">
                План опровержения — чем это проверяется, если замера нет или он слабый
              </p>
              <ul className="mt-1 space-y-1 text-xs text-ink-2">
                {passport.falsification.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>

        {/* ---------- Тренд DR ---------- */}
        <div>
          <SectionLabel>Как меняется DR</SectionLabel>
          <p className="mt-3 max-w-2xl text-ink-2">
            Ночной стенд гоняет мутации по якорям и записывает результат. Тренд показывает, куда
            движется доля пойманных поломок: если она падает ночь за ночью, проверка не «работает
            стабильно», а разваливается.
          </p>
          {trend.empty ? (
            <p className="mt-4 text-sm text-ink-2">
              Тренда пока нет: история измерений ещё не набрана. Первую запись пишет ночной стенд.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="text-ink-3">
                  <tr>
                    <th className="py-1 pr-3">№</th>
                    <th className="py-1 pr-3">Проверка</th>
                    <th className="py-1 pr-3">Замеры</th>
                    <th className="py-1">Изменение DR</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.rows.map((row) => (
                    <tr key={row.id} className="border-t border-hair align-top">
                      <td className="py-1 pr-3 text-ink-3">{row.id}</td>
                      <td className="py-1 pr-3 text-ink-2">{row.name}</td>
                      <td className="py-1 pr-3 text-ink-2">
                        {row.points
                          .map(
                            (point) =>
                              `${dateText(point.measuredAt)} — ${share(point.dr)} (n=${point.n})`
                          )
                          .join("; ")}
                      </td>
                      <td className="py-1 text-ink-2">
                        {row.delta === null
                          ? "—"
                          : `${row.delta > 0 ? "+" : ""}${percent(row.delta)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-ink-3">
            {`Измерений в истории: ${trend.measurements}. Источник: registry/gate-efficacy-history.json, пишет ночной стенд.`}
          </p>
        </div>

        {/* ---------- Покрытие графом швов ---------- */}
        <div>
          <SectionLabel>Чем проверены формы поставщика</SectionLabel>
          <p className="mt-3 max-w-2xl text-ink-2">
            Покрытие — доля деталей изделия, пришитых к чему-то. Пока деталь ни к чему не пришита,
            проверить сборку изделия нечем: граф швов пуст, и «проверка прошла» означала бы
            «проверять было нечего».
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-ink-3">
                <tr>
                  <th className="py-1 pr-3">Форма</th>
                  <th className="py-1 pr-3">Деталей</th>
                  <th className="py-1 pr-3">Связано швами</th>
                  <th className="py-1 pr-3">Покрытие</th>
                  <th className="py-1">Статус</th>
                </tr>
              </thead>
              <tbody>
                {coverage.rows.map((row) => (
                  <tr key={row.key} className="border-t border-hair align-top">
                    <td className="py-1 pr-3 text-ink-2">{row.label}</td>
                    <td className="py-1 pr-3 text-ink-3">{row.pieces}</td>
                    <td className="py-1 pr-3 text-ink-3">{row.attached}</td>
                    <td className="py-1 pr-3 text-ink-2">{percent(row.coverage)}</td>
                    <td className="py-1 text-ink-2">
                      {COVERAGE_VERDICT_LABELS[row.verdict]}
                      <span className="block text-ink-3">{row.note}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            {`Форм в корпусе: ${coverage.rows.length}. Проверено полностью: ${coverage.verifiedCount}. Проверить нечем: ${coverage.unverifiedCount}.`}
          </p>
          <p className="mt-1 text-xs text-ink-3">
            {`Источник: registry/graph-coverage.json, замер от ${dateText(coverage.updatedAt)}.`}
          </p>
        </div>

        {/* ---------- Визуальный контроль ---------- */}
        <div>
          <SectionLabel>Визуальный контроль</SectionLabel>
          {visual.measured ? (
            <>
              <Card title="Чем смотрят на чертёж">
                <p className="text-ink-2">
                  {`Модель ${visual.model} калибрована ${dateText(visual.calibratedAt)} (протокол ${
                    visual.protocol
                  }). ` +
                    `Доля зря забракованных исправных чертежей у неё — ${percent(
                      visual.fpr ?? 0
                    )} при пороге ${percent(visual.fprThreshold ?? 0)}.`}
                </p>
                <p className="text-ink-2">
                  {visual.excludedFromReleaseGate
                    ? "В релизной проверке эта модель не участвует: её ошибки слишком частые, чтобы останавливать выдачу чертежа."
                    : "Модель участвует в релизной проверке."}
                </p>
                <p className="text-xs text-ink-3">{`По реестру: ${visual.reason}`}</p>
              </Card>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="text-ink-3">
                    <tr>
                      <th className="py-1 pr-3">Что проверяли</th>
                      <th className="py-1 pr-3">Примеров</th>
                      <th className="py-1 pr-3">DR</th>
                      <th className="py-1">FPR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visual.classes.map((item) => (
                      <tr key={item.id} className="border-t border-hair">
                        <td className="py-1 pr-3 text-ink-2">{item.label}</td>
                        <td className="py-1 pr-3 text-ink-3">{item.n}</td>
                        <td className="py-1 pr-3 text-ink-2">{percent(item.dr)}</td>
                        <td className="py-1 text-ink-2">{percent(item.fpr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {visual.review && (
                <Card title="Сверка деталей с эталоном">
                  <p className="text-ink-2">
                    {`Последняя сверка — ${visual.review.garmentLabel}, ${dateText(
                      visual.review.generatedAt
                    )}. ` +
                      `Деталей свереяли: ${visual.review.pieces}, совпали с эталоном целиком: ${visual.review.fullyCorrect}.`}
                  </p>
                  <ul className="space-y-1 text-sm text-ink-2">
                    {visual.review.checks.map((check) => (
                      <li key={check.id}>{`${check.label}: верно найдено ${percent(check.dr)}`}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          ) : (
            <Card title="Чем смотрят на чертёж">
              <p className="text-ink-2">
                Визуальный контроль не измерялся: проверки модели на чертежах ещё не было, и
                выдумывать её качество мы не будем.
              </p>
              <p className="text-xs text-ink-3">{`По реестру: ${visual.reason}`}</p>
            </Card>
          )}

          <p className="mt-3 text-xs text-ink-3">
            Источник: registry/vlm-eye-status.json и registry/visual-review.json.
          </p>
        </div>

        {/* ---------- О чём стоит помнить ---------- */}
        <Card title="О чём стоит помнить">
          <ul className="space-y-2 text-ink-2">
            <li>
              <strong className="text-ink">Зелёная сборка — не гарантия.</strong> Проверки ловят
              ошибки в построении, но не отвечают за посадку на фигуре: единственный судья — макет
              на теле.
            </li>
            <li>
              <strong className="text-ink">Числа меняются.</strong> Это снимок реестров на дату
              замера: после нового прогона цифры другие, а непокрытое остаётся непокрытым, пока его
              не проверили.
            </li>
            <li>
              <strong className="text-ink">Формы поставщика — чужая методика.</strong> Мерки
              спрашиваются в словаре поставщика, и отвечает за посадку его автор, а не мы.
            </li>
          </ul>
        </Card>
      </div>
    </PageShell>
  );
}
