"use client";

import { useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";

/**
 * Кнопка «Удалить» с подтверждением в два нажатия.
 * Отправляет DELETE на endpoint и обновляет страницу.
 */
export function DeleteButton({
  endpoint,
  label = "Удалить",
}: {
  endpoint: string;
  label?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Закрываем подтверждение при клике вне кнопки
  useEffect(() => {
    if (!confirming) return;
    function onClickOutside(event: MouseEvent) {
      if (buttonRef.current && !buttonRef.current.contains(event.target as Node)) {
        setConfirming(false);
      }
    }
    document.addEventListener("click", onClickOutside);
    return () => document.removeEventListener("click", onClickOutside);
  }, [confirming]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось удалить");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2 print:hidden">
      <button
        ref={buttonRef}
        type="button"
        disabled={busy}
        onClick={() => (confirming ? void remove() : setConfirming(true))}
        onKeyDown={(e) => {
          if (e.key === "Escape") setConfirming(false);
        }}
        className="text-sm text-ink-3 underline underline-offset-2 hover:text-thread disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        aria-pressed={confirming}
      >
        {confirming ? "Точно удалить?" : label}
      </button>
      {confirming && (
        <span role="status" aria-live="polite" className="sr-only">
          Подтверждение удаления. Нажмите ещё раз для удаления или Escape для отмены.
        </span>
      )}
      {error && (
        <span role="alert" className="text-sm text-thread">
          {error}
        </span>
      )}
    </span>
  );
}
