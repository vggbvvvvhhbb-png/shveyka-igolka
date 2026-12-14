import { MeasurementsForm } from "@/components/MeasurementsForm";
import { getDbSingleton, queries } from "@shveyka/db";
import { PageShell } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Мерки — Помощник Швейка",
  description: "Мерки пользователя: Швейка учитывает их при подборе проекта и расчёте ткани.",
};

export default async function MeasurementsPage() {
  const db = getDbSingleton();
  const row = await queries.getMeasurements(db);

  const initial = {
    bust: row?.bust ?? undefined,
    waist: row?.waist ?? undefined,
    hip: row?.hip ?? undefined,
    height: row?.height ?? undefined,
  };

  return (
    <PageShell
      title="Мерки"
      subtitle="Швейка учитывает мерки, когда подбирает проект и считает расход ткани. Мерки остаются на этом устройстве и никуда не отправляются, пока вы сами не спросите про них в чате."
      latin="Mensurae — fundamentum vestimenti"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. VII</p>
        <h1 className="text-4xl font-extrabold text-green md:text-5xl">Мерки</h1>
        <p className="plate-latin">Mensurae — fundamentum vestimenti</p>
      </div>

      <MeasurementsForm initial={initial} />
    </PageShell>
  );
}
