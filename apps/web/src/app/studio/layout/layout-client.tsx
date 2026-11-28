"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { GARMENT_CATALOG, type GarmentId, type Segment } from "@shveyka/core";
import { ROLL_WIDTHS } from "@shveyka/core/calculator/cutting";
import { segmentsToPathD } from "@shveyka/pattern/export/svg";
import { Card, NumberField, SelectField } from "@/components/ui";
import { studioMeasurements, studioSpec } from "../studio-spec";

/**
 * Раскладка деталей на полотне.
 *
 * Считает сервер: там же, где считается PDF, живёт правило «одна правда» —
 * иначе страница и печать показывали бы разные метражи.
 *
 * Чертёж рулона тот же, что и в студии: полотно лежит горизонтально, нить
 * основы идёт вдоль него, поэтому деталь, повёрнутая поперёк нити, сразу
 * видна как «не так».
 */

/** Изделия, для которых есть построение. */
const READY = GARMENT_CATALOG.filter((item) => item.status === "ready");

/** Ответ сервера: раскладка и сверка с калькулятором. */
type LayoutResponse = {
  layout: {
    fabricWidthMm: number;
    usedLengthMm: number;
    meters: number;
    netAreaM2: number;
    usedAreaM2: number;
    utilization: number;
    wastePercent: number;
    placements: Array<{
      pieceId: string;
      pieceName: string;
      instance: number;
      x: number;
      y: number;
      widthMm: number;
      heightMm: number;
      crosswise: boolean;
      onFold: boolean;
      outline: Segment[];
    }>;
    unfit: Array<{ pieceId: string; pieceName: string; requiredWidthMm: number }>;
    notes: string[];
  };
  comparison: {
    layoutMeters: number;
    normMeters: number;
    modelMeters: number;
    deviationPercent: number;
    modelDeviationPercent: number;
    withinTolerance: boolean;
    notes: string[];
  };
  pieceCount: number;
};

export function LayoutClient() {
  const [garment, setGarment] = useState<GarmentId>("circle-skirt");
  const [waistCm, setWaistCm] = useState(70);
  const [hipCm, setHipCm] = useState(98);
  const [lengthCm, setLengthCm] = useState(60);
  const [waistToKneeCm, setWaistToKneeCm] = useState(45);
  const [widthCm, setWidthCm] = useState(140);
  const [gapMm, setGapMm] = useState(20);
  const [allowCrosswise, setAllowCrosswise] = useState(false);
  const [easeProfile, setEaseProfile] = useState<"fitted" | "classic" | "loose" | "knit">(
    "classic"
  );
  const [waistFinish, setWaistFinish] = useState<
    "band" | "elastic" | "yoke" | "drawstring" | "none"
  >("band");

  const [result, setResult] = useState<LayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const spec = useMemo(
    () =>
      studioSpec({
        garment,
        lengthMm: Math.round(lengthCm * 10),
        waistFinish,
        easeProfile,
      }),
    [garment, lengthCm, waistFinish, easeProfile]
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

  const compute = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec,
          measurements,
          fabricWidthMm: widthCm * 10,
          gapMm,
          allowCrosswise,
        }),
      });
      const data = (await response.json()) as LayoutResponse | { error?: string };
      if (!response.ok) {
        setError("error" in data && data.error ? data.error : "Не удалось посчитать раскладку.");
        setResult(null);
        return;
      }
      setResult(data as LayoutResponse);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
      setResult(null);
    } finally {
      setBusy(false);
    }
  }, [spec, measurements, widthCm, gapMm, allowCrosswise]);

  useEffect(() => {
    void compute();
  }, [compute]);

  const layout = result?.layout;

  return (
    <div className="space-y-6">
      <Card title="Изделие и полотно">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Изделие"
            value={garment}
            onChange={setGarment}
            options={READY.map((item) => ({ value: item.id, label: item.label }))}
          />
          <SelectField
            label="Ширина рулона"
            value={String(widthCm)}
            onChange={(value) => setWidthCm(Number(value))}
            options={ROLL_WIDTHS.map((value) => ({ value: String(value), label: `${value} см` }))}
          />
          <NumberField label="Обхват талии" value={waistCm} onChange={setWaistCm} suffix="см" />
          <NumberField label="Обхват бёдер" value={hipCm} onChange={setHipCm} suffix="см" />
          <NumberField label="Длина изделия" value={lengthCm} onChange={setLengthCm} suffix="см" />
          <NumberField
            label="От талии до колена"
            value={waistToKneeCm}
            onChange={setWaistToKneeCm}
            suffix="см"
            hint="Нужна для панталон (Blair 1897)"
          />
          <NumberField
            label="Зазор между деталями"
            value={gapMm}
            onChange={setGapMm}
            suffix="мм"
            min={0}
          />
          <SelectField
            label="Посадка"
            value={easeProfile}
            onChange={setEaseProfile}
            options={[
              { value: "fitted", label: "Плотная" },
              { value: "classic", label: "Классическая" },
              { value: "loose", label: "Свободная" },
              { value: "knit", label: "Трикотаж" },
            ]}
          />
          <SelectField
            label="Пояс"
            value={waistFinish}
            onChange={setWaistFinish}
            options={[
              { value: "band", label: "Пояс" },
              { value: "elastic", label: "Резинка" },
              { value: "none", label: "Без пояса" },
            ]}
          />
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-ink-2">
          <input
            type="checkbox"
            checked={allowCrosswise}
            onChange={(event) => setAllowCrosswise(event.target.checked)}
          />
          Разрешить крой поперёк нити основы
        </label>
      </Card>

      {error && (
        <p className="rounded border border-ink-3/40 bg-ink/5 px-4 py-3 text-sm text-ink-2">
          {error}
        </p>
      )}

      {layout && (
        <>
          <Card title="Метраж">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-ink-3">Нужно ткани</p>
                <p className="text-2xl text-ink">{layout.meters.toFixed(1)} м</p>
                <p className="text-xs text-ink-3">
                  полотно {layout.fabricWidthMm / 10} см, занято {layout.usedLengthMm.toFixed(0)} мм
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-3">Отходы</p>
                <p className="text-2xl text-ink">{layout.wastePercent} %</p>
                <p className="text-xs text-ink-3">
                  детали {layout.netAreaM2.toFixed(2)} м² из {layout.usedAreaM2.toFixed(2)} м²
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-3">Норма калькулятора</p>
                <p className="text-2xl text-ink">{result?.comparison.normMeters.toFixed(1)} м</p>
                <p className="text-xs text-ink-3">
                  расхождение {result?.comparison.deviationPercent.toFixed(0)} %
                </p>
              </div>
            </div>
            {result && !result.comparison.withinTolerance && (
              <p className="mt-4 rounded border border-ink-3/40 bg-ink/5 px-4 py-3 text-sm text-ink-2">
                {result.comparison.notes.join(" ")}
              </p>
            )}
            {layout.unfit.length > 0 && (
              <p className="mt-4 rounded border border-ink-3/40 bg-ink/5 px-4 py-3 text-sm text-ink-2">
                Раскладка неполная: {layout.unfit.length} деталей не поместились на полотно, метраж
                посчитан без них. Подберите широкую ткань или разрешите крой поперёк нити.
              </p>
            )}
          </Card>

          <Card title="Полотно">
            <svg
              viewBox={`0 0 ${Math.max(layout.usedLengthMm, 1)} ${layout.fabricWidthMm}`}
              className="w-full"
              role="img"
              aria-label="Раскладка деталей на полотне"
            >
              <g transform={`translate(0, ${layout.fabricWidthMm}) rotate(-90)`}>
                <rect
                  x={0}
                  y={0}
                  width={Math.max(layout.usedLengthMm, 1)}
                  height={layout.fabricWidthMm}
                  fill="#f5f5f4"
                  stroke="#a8a29e"
                />
                <line
                  x1={layout.fabricWidthMm / 2}
                  y1={0}
                  x2={layout.fabricWidthMm / 2}
                  y2={Math.max(layout.usedLengthMm, 1)}
                  stroke="#a8a29e"
                  strokeWidth={3}
                  strokeDasharray="20 12"
                />
                {layout.placements.map((placement) => (
                  <path
                    key={`${placement.pieceId}-${placement.instance}`}
                    d={segmentsToPathD(placement.outline)}
                    fill="#e7e5e4"
                    stroke="#44403c"
                    strokeWidth={4}
                  />
                ))}
              </g>
              {layout.placements.map((placement) => {
                const labelX = placement.y + placement.heightMm / 2;
                const labelY = layout.fabricWidthMm - (placement.x + placement.widthMm / 2);
                return (
                  <text
                    key={`label-${placement.pieceId}-${placement.instance}`}
                    x={labelX}
                    y={labelY}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={Math.max(layout.fabricWidthMm / 22, 14)}
                    fill="#44403c"
                  >
                    {placement.pieceName}
                    {placement.instance > 1 ? ` (${placement.instance})` : ""}
                    {placement.crosswise ? " ⟂" : ""}
                  </text>
                );
              })}
            </svg>
            <p className="mt-2 text-xs text-ink-3">
              Рулон лежит горизонтально, нить основы идёт вдоль него. Пунктир — линия сгиба: деталь
              по сгибу кроится через него, поэтому на полотне видна одна половина. Значок ⟂ — деталь
              кроится поперёк нити.
            </p>
          </Card>

          {layout.notes.length > 0 && (
            <Card title="Замечания">
              <ul className="space-y-2 text-sm text-ink-2">
                {layout.notes.map((note) => (
                  <li key={note}>— {note}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {busy && !result && <p className="text-sm text-ink-3">Считаю раскладку…</p>}
    </div>
  );
}
