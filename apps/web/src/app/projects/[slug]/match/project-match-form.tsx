"use client";

import { useId, useState, useEffect } from "react";
import { inputCls, btnCls } from "@/components/ui";

const ROLL_WIDTHS = [140, 150, 220];
const DEFAULT_BASE_METERS = 2;

interface ProjectMatchFormProps {
  initialM: string | undefined;
  initialW: string | undefined;
  projectSlug: string;
  formula: string;
  parsedMeters: number | null;
}

export function ProjectMatchForm({
  initialM,
  initialW,
  projectSlug,
  formula,
  parsedMeters,
}: ProjectMatchFormProps) {
  const mId = useId();
  const wId = useId();
  const [m, setM] = useState(initialM ?? String(DEFAULT_BASE_METERS));
  const [w, setW] = useState(initialW ?? String(150));

  // Sync with URL on change (debounced)
  useEffect(() => {
    const timer = setTimeout(() => {
      const searchParams = new URLSearchParams(window.location.search);
      if (m !== String(DEFAULT_BASE_METERS)) {
        searchParams.set("m", m);
      } else {
        searchParams.delete("m");
      }
      if (w !== "150") {
        searchParams.set("w", w);
      } else {
        searchParams.delete("w");
      }
      window.location.href = `/projects/${projectSlug}/match?${searchParams.toString()}`;
    }, 300);
    return () => clearTimeout(timer);
  }, [m, w, projectSlug]);

  return (
    <form className="space-y-3 rounded-plate border border-hair bg-paper p-4">
      <p className="text-ink-2">
        Формула проекта: <span className="text-ink">{formula}</span>
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={mId} className="space-y-1 text-ink-2">
          <span className="block text-sm font-medium text-ink-2">
            Метраж по выкройке, м (для ширины 150 см)
          </span>
          <input
            id={mId}
            name="m"
            value={m}
            onChange={(e) => setM(e.target.value)}
            inputMode="decimal"
            className={inputCls}
            style={{ width: "8rem" }}
          />
        </label>
        <label htmlFor={wId} className="space-y-1 text-ink-2">
          <span className="block text-sm font-medium text-ink-2">Ширина рулона</span>
          <select
            id={wId}
            name="w"
            value={w}
            onChange={(e) => setW(e.target.value)}
            className={inputCls}
            style={{ width: "8rem" }}
          >
            {ROLL_WIDTHS.map((option: number) => (
              <option key={option} value={String(option)}>
                {option} см
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`${btnCls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
          onClick={() => {
            const searchParams = new URLSearchParams(window.location.search);
            if (m !== String(DEFAULT_BASE_METERS)) {
              searchParams.set("m", m);
            } else {
              searchParams.delete("m");
            }
            if (w !== "150") {
              searchParams.set("w", w);
            } else {
              searchParams.delete("w");
            }
            window.location.href = `/projects/${projectSlug}/match?${searchParams.toString()}`;
          }}
        >
          Пересчитать
        </button>
      </div>
      {parsedMeters === null && (
        <p role="alert" className="text-sm text-thread">
          Метраж — число от 0,1 до 50. Показан расчёт для {DEFAULT_BASE_METERS} м.
        </p>
      )}
    </form>
  );
}
