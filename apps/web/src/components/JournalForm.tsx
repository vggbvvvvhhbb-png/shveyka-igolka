"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, useId } from "react";
import { NumberField, SelectField, Check, inputCls, btnCls } from "@/components/ui";

/** Форма «Я сшила»: название, затраты, цена в магазине, ткань. */
export function JournalForm({ fabrics }: { fabrics: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cost, setCost] = useState<number | null>(null);
  const [marketPrice, setMarketPrice] = useState<number | null>(null);
  const [fabricSlug, setFabricSlug] = useState("");
  const [gift, setGift] = useState(false);
  const nameId = useId();
  const costId = useId();
  const marketPriceId = useId();
  const fabricSlugId = useId();
  const giftId = useId();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;

    if (!name.trim()) {
      setError("Укажите название вещи");
      return;
    }
    if (cost === null || cost <= 0) {
      setError("Укажите затраты");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/sewn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          cost,
          marketPrice: marketPrice && marketPrice > 0 ? marketPrice : null,
          fabricSlug: fabricSlug || null,
          gift,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Не удалось сохранить");
      }
      setName("");
      setCost(null);
      setMarketPrice(null);
      setFabricSlug("");
      setGift(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-plate border border-hair bg-paper p-4">
      <h2 className="text-xl font-semibold text-ink">Я сшила</h2>
      <label htmlFor={nameId} className="block space-y-1 text-ink-2">
        <span className="text-sm font-medium text-ink-2 block">Что именно</span>
        <input
          id={nameId}
          name="name"
          required
          maxLength={80}
          placeholder="Платье из льна"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField
          id={costId}
          label="Затраты"
          value={cost ?? 0}
          onChange={setCost}
          suffix="₽"
          hint="Обязательное поле"
          min={1}
        />
        <NumberField
          id={marketPriceId}
          label="Сколько стоит такое в магазине"
          value={marketPrice ?? 0}
          onChange={setMarketPrice}
          suffix="₽"
          min={1}
        />
      </div>
      <SelectField
        id={fabricSlugId}
        label="Ткань"
        value={fabricSlug}
        onChange={setFabricSlug}
        options={[
          { value: "", label: "Не указана" },
          ...fabrics.map((f) => ({ value: f.slug, label: f.name })),
        ]}
      />
      <Check
        id={giftId}
        label="Это подарок — в экономию не считать"
        checked={gift}
        onChange={setGift}
      />
      {error && (
        <p role="alert" className="text-sm text-thread">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={btnCls}>
        {busy ? "Сохраняю…" : "Записать"}
      </button>
    </form>
  );
}
