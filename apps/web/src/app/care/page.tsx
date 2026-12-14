"use client";

import Link from "next/link";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  CARE_DENSITY_LABELS,
  CARE_GARMENT_LABELS,
  generateCare,
  parseComposition,
  type CareDensity,
  type CareGarment,
} from "@shveyka/core/calculator/care";
import { CareIcon } from "@/components/CareIcon";
import {
  btnCls,
  btnGhostCls,
  Card,
  Check,
  Field,
  inputCls,
  PageShell,
  SelectField,
  SectionLabel,
} from "@/components/ui";
import { aiUrl } from "@/lib/ai";

const densityOptions = (Object.entries(CARE_DENSITY_LABELS) as [CareDensity, string][]).map(
  ([value, label]) => ({ value, label })
);

const garmentOptions = (Object.entries(CARE_GARMENT_LABELS) as [CareGarment, string][]).map(
  ([value, label]) => ({ value, label })
);

/** Блок инструкции: заголовок и список пунктов. */
function Section({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-2 mt-3">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

export default function CarePage() {
  const [text, setText] = useState("Шерсть 80% + акрил 20%");
  const [density, setDensity] = useState<CareDensity>("heavy");
  const [garment, setGarment] = useState<CareGarment>("coat");
  const [pile, setPile] = useState(false);
  const [print, setPrint] = useState(false);

  const fibers = parseComposition(text);
  const care = fibers.length > 0 ? generateCare({ fibers, density, pile, print, garment }) : null;

  return (
    <PageShell
      title="Уход за тканью"
      subtitle="Введи состав — получишь инструкцию как на бирке, только подробнее"
      latin="Cura · Instructio in tabula"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. IX</p>
      </div>

      <Card title="Ткань">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              label="Состав"
              hint="Например: «хлопок 95% + эластан 5%», «лён 100%» или просто «шерстяное пальто»"
              id="care-composition"
            >
              <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          </div>
          <SelectField
            label="Плотность"
            value={density}
            onChange={setDensity}
            options={densityOptions}
          />
          <SelectField
            label="Изделие"
            value={garment}
            onChange={setGarment}
            options={garmentOptions}
          />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Check label="Есть ворс (бархат, велюр, махра)" checked={pile} onChange={setPile} />
          <Check label="Есть рисунок (принт, вышивка)" checked={print} onChange={setPrint} />
        </div>
      </Card>

      {!care && (
        <Card>
          <p className="text-sm">
            Не удалось распознать состав. Напиши, например, «хлопок 100%», или спроси помощника.
          </p>
          <Link
            href={aiUrl(`Как ухаживать за тканью: ${text}`)}
            className={`${btnGhostCls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
          >
            Спросить помощника
          </Link>
        </Card>
      )}

      {care && (
        <>
          {care.warnings.map((w) => (
            <Card key={w} accent>
              <p className="flex items-start gap-2">
                <svg
                  className="shrink-0 mt-0.5 h-5 w-5 text-orange"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                </svg>
                <span>
                  <b>Важно:</b> {w}
                </span>
              </p>
            </Card>
          ))}

          <Card title={`Уход: ${care.title}`}>
            <div className="flex flex-wrap gap-4">
              {care.icons.map((ic) => (
                <CareIcon key={ic.label} icon={ic} />
              ))}
            </div>
            <Section title="Стирка" items={care.wash} />
            <Section title="Сушка" items={care.dry} />
            <Section title="Глажка" items={care.iron} />
            <Section title="Хранение" items={care.storage} />
            <Section title="Ремонт и восстановление" items={care.repair} />
          </Card>

          {care.reminders.length > 0 && (
            <Card title="Напоминания">
              <Section title="" items={care.reminders} />
            </Card>
          )}

          <Card title="QR-код на изделие">
            <div className="flex flex-wrap items-center gap-4">
              <QRCodeSVG value={care.qrText} size={128} />
              <div className="space-y-2 text-sm">
                <p>Распечатай и приклей к изделию — там краткая инструкция по уходу.</p>
                <button
                  className={`${btnCls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
                  onClick={() => window.print()}
                >
                  Распечатать
                </button>
              </div>
            </div>
          </Card>

          <Link
            href={aiUrl(
              `Составь подробную инструкцию по уходу: ${text}, изделие: ${garment}, плотность: ${density}.`
            )}
            className={`${btnGhostCls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
          >
            Уточнить у помощника
          </Link>
        </>
      )}
    </PageShell>
  );
}
