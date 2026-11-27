"use client";

import { useMemo, useState } from "react";
import { GARMENT_CATALOG, type DesignSpec, type GarmentId } from "@shveyka/core/pattern/contracts";
import { buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { btnCls, btnGhostCls, Card, Check, NumberField, SelectField } from "@/components/ui";
import { PatternCanvas } from "./PatternCanvas";

/**
 * Студия выкроек: мерки → чертёж → PDF 1:1.
 *
 * Чертёж считается прямо в браузере — геометрия чистая и мгновенная, так
 * что видно результат без ожидания ответа сервера. PDF собирается на
 * сервере: там лежат шрифты с кириллицей.
 */

/** Готовые к печати изделия: те, для которых есть построение. */
const READY = GARMENT_CATALOG.filter((item) => item.status === "ready");

/** Силуэт под изделие: он следует из самого изделия. */
const SILHOUETTE: Record<string, DesignSpec["silhouette"]> = {
  "circle-skirt": "circle",
  "half-circle-skirt": "half-circle",
  "quarter-circle-skirt": "quarter-circle",
};

/** Формат выгрузки. */
type ExportFormat = "a4-tiles" | "a0";

export function StudioClient() {
  const [garment, setGarment] = useState<GarmentId>("circle-skirt");
  const [waistCm, setWaistCm] = useState(70);
  const [hipCm, setHipCm] = useState(98);
  const [lengthCm, setLengthCm] = useState(60);
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>("classic");
  const [waistFinish, setWaistFinish] = useState<DesignSpec["waistFinish"]>("band");
  const [showAllowance, setShowAllowance] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const spec = useMemo<DesignSpec>(
    () => ({
      garment,
      silhouette: SILHOUETTE[garment] ?? "straight",
      waistFinish,
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: Math.round(lengthCm * 10),
      easeProfile,
      seamAllowanceMm: 10,
    }),
    [garment, waistFinish, lengthCm, easeProfile]
  );

  const measurements = useMemo(
    () => ({ waist: Math.round(waistCm * 10), hip: Math.round(hipCm * 10) }),
    [waistCm, hipCm]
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

  async function download(format: ExportFormat) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements, format }),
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

  const issues = "qc" in pattern ? pattern.qc.issues : [];
  const pieces = "pieces" in pattern ? pattern.pieces : [];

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
          <NumberField
            label="Длина юбки"
            value={lengthCm}
            onChange={setLengthCm}
            suffix="см"
            step={1}
            hint="От талии до низа, по фигуре"
          />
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
        </div>
      </Card>

      <Card title="Чертёж">
        {"error" in pattern ? (
          <p className="text-sm text-thread">{pattern.error}</p>
        ) : (
          <>
            <PatternCanvas pieces={pieces} showAllowance={showAllowance} />
            <div className="flex flex-wrap items-center gap-4">
              <Check
                label="Показывать припуски"
                checked={showAllowance}
                onChange={setShowAllowance}
              />
              <div className="flex flex-wrap gap-2">
                <button className={btnCls} disabled={busy} onClick={() => download("a4-tiles")}>
                  Скачать PDF (A4, 1:1)
                </button>
                <button className={btnGhostCls} disabled={busy} onClick={() => download("a0")}>
                  Скачать PDF (A0)
                </button>
              </div>
            </div>
            <p className="text-xs text-ink-3">
              Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
              калибровочный квадрат 100×100 мм — проверьте его линейкой до раскроя.
            </p>
          </>
        )}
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
