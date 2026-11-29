"use client";

import { useCallback, useMemo, useState } from "react";
import {
  GARMENT_CATALOG,
  checkProfile,
  recipeMeasurementsFromProfile,
  toMillimeterProfile,
  type DesignSpec,
  type GarmentId,
  type PatternFormat,
  type Trace,
} from "@shveyka/core";
import { buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { btnCls, btnGhostCls, Card, Check, NumberField, SelectField } from "@/components/ui";
import { readTraceStream } from "@/lib/traceStream";
import { PatternCanvas, type CanvasMode } from "./PatternCanvas";
import { studioMeasurements, studioSpec } from "./studio-spec";
import { TraceChat } from "./TraceChat";

/**
 * Студия выкроек: мерки → чертёж → PDF 1:1.
 *
 * Чертёж считается прямо в браузере — геометрия чистая и мгновенная, так
 * что видно результат без ожидания ответа сервера. PDF собирается на
 * сервере: там лежат шрифты с кириллицей.
 *
 * «Запустить студию» поднимает агентов: они собирают выкройку, проверяют её
 * и объясняют замечания. Ход работы виден в чате, и по клику на замечание
 * подсвечивается деталь на чертеже.
 */

/** Готовые к печати изделия: те, для которых есть построение. */
const READY = GARMENT_CATALOG.filter((item) => item.status === "ready");

/**
 * Панталоны: у них своя вторая мерка — от талии через бедро до колена, —
 * и своя обработка пояса. В форме это другие поля, поэтому список отдельный.
 */
const DRAWERS = new Set<string>(["drawers-child", "drawers-adult"]);

/** Формат выгрузки. */
type ExportFormat = PatternFormat;

/** Профиль мерок, сохранённый в базе. */
type SavedProfile = {
  units: "mm" | "cm" | "inch";
  values: Record<string, number>;
  source: string;
  flags: string[];
  shape?: {
    type: "hourglass" | "pear" | "apple" | "rectangle" | "triangle";
    hipProjection: "high" | "normal" | "low";
    pelvisWidth: "wide" | "medium" | "narrow";
  };
};

export function StudioClient() {
  const [garment, setGarment] = useState<GarmentId>("circle-skirt");
  const [waistCm, setWaistCm] = useState(70);
  const [hipCm, setHipCm] = useState(98);
  const [lengthCm, setLengthCm] = useState(60);
  // Длина ноги от талии через бедро до колена — вторая мерка книжного кроя
  // панталон (Blair 1897, стр. 15 и 31).
  const [waistToKneeCm, setWaistToKneeCm] = useState(45);
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>("classic");
  const [waistFinish, setWaistFinish] = useState<DesignSpec["waistFinish"]>("band");
  const [showAllowance, setShowAllowance] = useState(true);
  // Показывать размерные подписи: длины, ширины, радиусы дуг, углы.
  const [showDimensions, setShowDimensions] = useState(true);
  // Режим показа: детали по отдельности или собранное из листов полотно.
  const [canvasMode, setCanvasMode] = useState<CanvasMode>("sheets");
  // Проектор переворачивает изображение: без отражения деталь пришлось бы
  // вырезать зеркально.
  const [mirror, setMirror] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Трасса работы агентов и событие, по которому подсвечены детали.
  const [events, setEvents] = useState<Trace[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  // Профиль мерок из базы.
  const [profile, setProfile] = useState<SavedProfile | null>(null);
  const [profileNote, setProfileNote] = useState<string | null>(null);

  const spec = useMemo<DesignSpec>(
    () =>
      studioSpec({
        garment,
        lengthMm: Math.round(lengthCm * 10),
        waistFinish,
        easeProfile,
      }),
    [garment, waistFinish, lengthCm, easeProfile]
  );

  const measurements = useMemo(
    () =>
      studioMeasurements({
        waistMm: Math.round(waistCm * 10),
        hipMm: Math.round(hipCm * 10),
        waistToKneeMm: Math.round(waistToKneeCm * 10),
      }),
    [waistCm, hipCm, waistToKneeCm]
  );

  const pattern = useMemo(() => {
    try {
      return buildPatternSet({ spec, measurements, id: "studio" });
    } catch (cause) {
      if (cause instanceof MissingMeasurementsError) {
        return { error: cause.message } as const;
      }
      return { error: "Не удалось построить выкройку. Проверьте мерки." } as const;
    }
  }, [spec, measurements]);

  const issues = "qc" in pattern ? pattern.qc.issues : [];
  const pieces = "pieces" in pattern ? pattern.pieces : [];

  /** Клик по событию трассы: подсветить детали, о которых оно говорит. */
  const selectEvent = useCallback(
    (index: number) => {
      setSelectedIndex(index);
      const event = events[index];
      if (!event) return;
      if (event.t === "qc") setHighlight(event.pieces);
      else if (event.t === "artifact") setHighlight(event.diff.changedPieces);
    },
    [events]
  );

  /** Запуск студии: агенты собирают выкройку и объясняют замечания. */
  async function runStudio() {
    setBusy(true);
    setError(null);
    setEvents([]);
    setSelectedIndex(null);
    setHighlight([]);
    setPdfUrl(null);

    try {
      const response = await fetch("/api/studio/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements, format: "a4-butt", mirror }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось запустить студию.");
      }

      const collected: Trace[] = [];
      await readTraceStream(response, (event) => {
        collected.push(event);
        setEvents([...collected]);
        if (event.t === "done") setPdfUrl(event.pdfUrl);
      });

      const failure = collected.find((event) => event.t === "error");
      if (failure && failure.t === "error") setError(failure.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось запустить студию.");
    } finally {
      setBusy(false);
    }
  }

  /** Загрузка профиля мерок из базы. */
  async function loadProfile() {
    setProfileNote(null);
    try {
      const response = await fetch("/api/measurements");
      if (!response.ok) throw new Error("Не удалось прочитать мерки.");
      const data = (await response.json()) as { measurements?: { profile?: SavedProfile | null } };
      const saved = data.measurements?.profile;
      if (!saved) {
        setProfileNote("В базе нет профиля мерок. Заполните форму и сохраните его.");
        return;
      }
      setProfile(saved);

      // Профиль может быть в сантиметрах, миллиметрах или дюймах: в форму
      // идут сантиметры, поэтому приводим через ядро.
      const mm = toMillimeterProfile(saved.values, saved.units);
      const recipe = recipeMeasurementsFromProfile(mm);
      if (typeof recipe.waist === "number") setWaistCm(Math.round(recipe.waist / 10));
      if (typeof recipe.hip === "number") setHipCm(Math.round(recipe.hip / 10));
      if (typeof recipe.waistToKnee === "number") {
        setWaistToKneeCm(Math.round(recipe.waistToKnee / 10));
      }

      const notes = checkProfile(mm);
      setProfileNote(
        notes.length > 0
          ? notes.map((note) => note.human).join(" ")
          : "Профиль загружен: замечаний к меркам нет."
      );
    } catch (cause) {
      setProfileNote(
        cause instanceof Error ? cause.message : "Не удалось прочитать мерки из базы."
      );
    }
  }

  /** Сохранение профиля мерок в базу. */
  async function saveProfile() {
    setProfileNote(null);
    try {
      const response = await fetch("/api/measurements/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          units: "cm",
          values: {
            waistFull: waistCm,
            hipFull: hipCm,
            waistToKnee: waistToKneeCm,
          },
          source: "manual",
          flags: [],
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось сохранить мерки.");
      }
      setProfileNote("Мерки сохранены в базе.");
    } catch (cause) {
      setProfileNote(cause instanceof Error ? cause.message : "Не удалось сохранить мерки в базу.");
    }
  }

  async function download(format: ExportFormat) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements, format, mirror }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось собрать PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vykroyka-${garment}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось собрать PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card title="Что шьём">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Изделие"
            value={garment}
            onChange={(value) => setGarment(value as GarmentId)}
            options={READY.map((item) => ({ value: item.id, label: item.label }))}
          />
          <SelectField
            label="Посадка"
            value={easeProfile}
            onChange={(value) => setEaseProfile(value as DesignSpec["easeProfile"])}
            options={[
              { value: "fitted", label: "Приталенная" },
              { value: "classic", label: "Обычная" },
              { value: "loose", label: "Свободная" },
              { value: "knit", label: "Трикотаж" },
            ]}
          />
          <NumberField
            label="Обхват талии"
            value={waistCm}
            onChange={setWaistCm}
            suffix="см"
            step={1}
            hint="Измеряется свободно, по самому узкому месту"
          />
          <NumberField
            label="Обхват бёдер"
            value={hipCm}
            onChange={setHipCm}
            suffix="см"
            step={1}
          />
          {DRAWERS.has(garment) ? (
            <NumberField
              label="От талии до колена"
              value={waistToKneeCm}
              onChange={setWaistToKneeCm}
              suffix="см"
              step={1}
              hint="Через бедро, по боку"
            />
          ) : (
            <NumberField
              label="Длина юбки"
              value={lengthCm}
              onChange={setLengthCm}
              suffix="см"
              step={1}
              hint="От талии до низа, по фигуре"
            />
          )}
          {!DRAWERS.has(garment) && (
            <SelectField
              label="Пояс"
              value={waistFinish}
              onChange={(value) => setWaistFinish(value as DesignSpec["waistFinish"])}
              options={[
                { value: "band", label: "С поясом" },
                { value: "elastic", label: "На резинке" },
                { value: "none", label: "Без пояса" },
              ]}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className={btnGhostCls} onClick={loadProfile} disabled={busy}>
            Взять мерки из базы
          </button>
          <button className={btnGhostCls} onClick={saveProfile} disabled={busy}>
            Сохранить мерки в базу
          </button>
        </div>
        {profileNote && <p className="text-xs text-ink-2">{profileNote}</p>}
        {profile && (
          <p className="text-xs text-ink-3">
            {`В базе мерок: ${Object.keys(profile.values).length} · единицы: ${profile.units}`}
          </p>
        )}
      </Card>

      <Card title="Чертёж">
        {"error" in pattern ? (
          <p className="text-sm text-thread">{pattern.error}</p>
        ) : (
          <>
            <PatternCanvas
              pieces={pieces}
              showAllowance={showAllowance}
              highlightPieces={highlight}
              mode={canvasMode}
              showDimensions={showDimensions}
            />
            <div className="flex flex-wrap items-center gap-4">
              <Check
                label="Показывать припуски"
                checked={showAllowance}
                onChange={setShowAllowance}
              />
              <Check
                label="Показывать размеры"
                checked={showDimensions}
                onChange={setShowDimensions}
              />
              <Check
                label="Отразить детали (для проектора)"
                checked={mirror}
                onChange={setMirror}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  className={canvasMode === "sheets" ? btnCls : btnGhostCls}
                  onClick={() => setCanvasMode("sheets")}
                >
                  Листы: встык, без наложений
                </button>
                <button
                  className={canvasMode === "pieces" ? btnCls : btnGhostCls}
                  onClick={() => setCanvasMode("pieces")}
                >
                  Детали отдельно
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btnCls} disabled={busy} onClick={() => download("a4-butt")}>
                Скачать PDF (A4, листы встык)
              </button>
              <button className={btnGhostCls} disabled={busy} onClick={() => download("a4-tiles")}>
                Скачать PDF (A4, с нахлёстом)
              </button>
              <button className={btnGhostCls} disabled={busy} onClick={() => download("a0")}>
                Скачать PDF (A0)
              </button>
              <button className={btnGhostCls} disabled={busy} onClick={() => download("projector")}>
                Скачать PDF (проектор)
              </button>
            </div>
            <p className="text-xs text-ink-3">
              Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
              калибровочный квадрат 100×100 мм — проверьте его линейкой до раскроя.
            </p>
            <p className="text-xs text-ink-3">
              Листы встык: лист ровный, наложений нет. Обрежьте листы по пунктирной линии среза —
              белое поле уйдёт, и чертёж упрется в край бумаги; соедините листы краями, и линия
              детали через стык будет сплошной. На листах с чертежом есть миллиметровка 5 мм, в углу
              каждого листа — трёхзначный код, чтобы не перепутать листы в стопке.
            </p>
            <p className="text-xs text-ink-3">
              Режим проектора: тёмный фон, светлые толстые линии, без припусков. Масштаб проектора
              калибруется на самом проекторе — выведите на него калибровочный квадрат и сверьте
              сторону линейкой.
            </p>
          </>
        )}
      </Card>

      <Card title="Студия: ход работы">
        <div className="flex flex-wrap items-center gap-3">
          <button className={btnCls} disabled={busy} onClick={runStudio}>
            {busy ? "Собираю…" : "Запустить студию"}
          </button>
          {pdfUrl && (
            <a className={btnGhostCls} href={pdfUrl} download>
              Скачать PDF из запуска
            </a>
          )}
        </div>
        <TraceChat
          events={events}
          selectedIndex={selectedIndex}
          onSelect={selectEvent}
          busy={busy}
        />
      </Card>

      {issues.length > 0 && (
        <Card title="Проверка контролёра" accent={issues.some((issue) => issue.level === "error")}>
          <ul className="space-y-2 text-sm">
            {issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>
                <b>
                  {issue.level === "error"
                    ? "Ошибка"
                    : issue.level === "warn"
                      ? "Внимание"
                      : "Заметка"}
                  :
                </b>{" "}
                {issue.human}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {error && (
        <Card accent>
          <p className="text-sm text-thread">{error}</p>
        </Card>
      )}
    </div>
  );
}
