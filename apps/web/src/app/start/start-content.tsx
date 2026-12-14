"use client";

import Link from "next/link";
import { PageShell, btnCls, SelectField } from "@/components/ui";
import { useId, useState, useEffect } from "react";
import type { LinkItem } from "@shveyka/core";

interface StartPageContentProps {
  initialGarment: string | undefined;
  initialFabric: string | undefined;
  initialOwn: string | undefined;
  garments: { value: string; label: string }[];
  fabrics: { slug: string; name: string }[];
  rec: {
    project: LinkItem | null;
    fabrics: LinkItem[];
    seam: LinkItem | null;
    machineNote: string | null;
  } | null;
  garmentUnknown: boolean;
}

export function StartPageContent({
  initialGarment,
  initialFabric,
  initialOwn,
  garments,
  fabrics,
  rec,
  garmentUnknown,
}: StartPageContentProps) {
  const garmentId = useId();
  const fabricId = useId();
  const ownId = useId();

  const [formGarment, setFormGarment] = useState(initialGarment ?? "");
  const [formFabric, setFormFabric] = useState(initialFabric ?? "");
  const [formOwn, setFormOwn] = useState(initialOwn ?? "1");

  useEffect(() => {
    setFormGarment(initialGarment ?? "");
    setFormFabric(initialFabric ?? "");
    setFormOwn(initialOwn ?? "1");
  }, [initialGarment, initialFabric, initialOwn]);

  const handleGarmentChange = (value: string) => {
    setFormGarment(value);
  };

  const handleFabricChange = (value: string) => {
    setFormFabric(value);
  };

  const handleOwnChange = (value: string) => {
    setFormOwn(value);
  };

  return (
    <PageShell
      title="С чего начать"
      subtitle="Подберём проект, ткань и шов по трём вопросам — из каталога Швейки."
      latin="Initium — consilium domesticum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. II</p>
        <h1 className="text-4xl font-extrabold text-green md:text-5xl">С чего начать</h1>
        <p className="plate-latin">Initium — consilium domesticum</p>
        <p className="max-w-2xl text-lg leading-relaxed text-ink-2">
          Ответьте на три вопросы — подберём проект, ткань и шов из каталога Швейки.
        </p>
      </div>

      <form method="get" className="rounded-plate border border-hair bg-paper-hi p-6 space-y-5">
        <SelectField
          id={garmentId}
          label="Что шьёте чаще?"
          value={formGarment}
          onChange={handleGarmentChange}
          options={[{ value: "", label: "Пока не знаю" }, ...garments]}
        />

        <SelectField
          id={fabricId}
          label="Какая ткань под рукой?"
          value={formFabric}
          onChange={handleFabricChange}
          options={[
            { value: "", label: "Пока никакой" },
            ...fabrics.map((f) => ({ value: f.slug, label: f.name })),
          ]}
        />

        <SelectField
          id={ownId}
          label="Шьёте на Brother LS-200s?"
          value={formOwn}
          onChange={handleOwnChange}
          options={[
            { value: "1", label: "Да" },
            { value: "0", label: "Нет, на другую" },
          ]}
        />

        <button type="submit" className={btnCls}>
          Подобрать
        </button>
      </form>

      {rec && (
        <section className="space-y-4" aria-live="polite">
          <h2 className="text-xl font-semibold text-ink">Что советуем</h2>

          <div className="rounded-plate border border-hair bg-paper-hi p-6 space-y-3">
            {rec.project ? (
              <p className="text-ink">
                <span className="text-ink-3">Проект: </span>
                <Link
                  className="font-medium underline underline-offset-4 hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                  href={rec.project.href}
                >
                  {rec.project.name}
                </Link>
              </p>
            ) : null}

            {rec.fabrics.length > 0 && (
              <p className="text-ink">
                <span className="text-ink-3">Ткани: </span>
                {rec.fabrics.map((f, i) => (
                  <span key={f.slug}>
                    {i > 0 && ", "}
                    <Link
                      className="font-medium underline underline-offset-4 hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                      href={f.href}
                    >
                      {f.name}
                    </Link>
                  </span>
                ))}
              </p>
            )}

            {rec.seam && (
              <p className="text-ink">
                <span className="text-ink-3">Шов: </span>
                <Link
                  className="font-medium underline underline-offset-4 hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                  href={rec.seam.href}
                >
                  {rec.seam.name}
                </Link>
              </p>
            )}

            {(garmentUnknown || (!rec.project && rec.fabrics.length === 0)) && (
              <p className="text-ink-2">
                Под такой выбор в каталоге пока ничего нет — попробуйте изменить ответы.
              </p>
            )}

            {rec.machineNote && <p className="text-sm text-ink-2">{rec.machineNote}</p>}
          </div>
        </section>
      )}
    </PageShell>
  );
}
