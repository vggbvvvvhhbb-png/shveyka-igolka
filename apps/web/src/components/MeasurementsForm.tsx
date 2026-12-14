"use client";

import { useState, type FormEvent } from "react";
import { MeasurementsSchema } from "@shveyka/core";
import { NumberField, btnCls } from "@/components/ui";

type Measurements = {
  bust?: number;
  waist?: number;
  hip?: number;
  height?: number;
};

type Field = { key: keyof Measurements; label: string; hint: string };

const fields: Field[] = [
  { key: "bust", label: "Обхват груди", hint: "в сантиметрах" },
  { key: "waist", label: "Обхват талии", hint: "в сантиметрах" },
  { key: "hip", label: "Обхват бёдер", hint: "в сантиметрах" },
  { key: "height", label: "Рост", hint: "в сантиметрах" },
];

/** Пустое поле отправляется как null — мерка не заполнена. */
function parseValue(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export function MeasurementsForm({ initial }: { initial: Measurements }) {
  const [values, setValues] = useState<Record<string, string>>(() => ({
    bust: initial.bust?.toString() ?? "",
    waist: initial.waist?.toString() ?? "",
    hip: initial.hip?.toString() ?? "",
    height: initial.height?.toString() ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  function onChange(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (status) setStatus(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    const payload: Record<string, number> = {};
    for (const field of fields) {
      const value = parseValue(values[field.key] ?? "");
      if (value !== null) {
        payload[field.key] = value;
      }
    }

    // Проверяем на клиенте теми же правилами, что и сервер.
    const parsed = MeasurementsSchema.safeParse(payload);
    if (!parsed.success) {
      setStatus({ kind: "error", text: parsed.error.issues[0]?.message ?? "Проверьте значения" });
      return;
    }

    setSaving(true);
    setStatus(null);

    try {
      const response = await fetch("/api/measurements", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось сохранить мерки, попробуйте позже");
      }

      setStatus({ kind: "ok", text: "Мерки сохранены" });
    } catch (err) {
      setStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Не удалось сохранить мерки, попробуйте позже",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {fields.map((field) => (
          <NumberField
            key={field.key}
            id={`measure-${field.key}`}
            label={field.label}
            value={parseValue(values[field.key] ?? "") ?? 0}
            onChange={(v) => onChange(field.key, v.toString())}
            hint={field.hint}
            min={30}
            max={250}
            step={1}
          />
        ))}
      </div>

      <p className="text-sm text-ink-3">
        Заполните столько мерок, сколько знаете. Пустые поля можно оставить — Швейка подставит их
        сама, когда спросите про проект.
      </p>

      {status && (
        <p
          role="status"
          className={status.kind === "ok" ? "text-sm text-ink-2" : "text-sm text-thread"}
        >
          {status.text}
        </p>
      )}

      <button type="submit" disabled={saving} className={btnCls}>
        {saving ? "Сохраняю…" : "Сохранить мерки"}
      </button>
    </form>
  );
}
