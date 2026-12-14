import Link from "next/link";
import { notFound } from "next/navigation";
import { estimateMeters, rankFabricsForProject, type CompatVerdict } from "@shveyka/core";
import { getDbSingleton, queries } from "@shveyka/db";
import { PageShell } from "@/components/ui";
import { ProjectMatchForm } from "./project-match-form";

export const dynamic = "force-dynamic";

const ROLL_WIDTHS = [140, 150, 220];
const DEFAULT_BASE_METERS = 2;
const VERDICT_LABELS: Record<CompatVerdict, string> = {
  fits: "Подходит",
  with_caveats: "Подходит с оговорками",
  poor: "Не подходит",
};
const VERDICT_STYLES: Record<CompatVerdict, string> = {
  fits: "bg-green-wash text-green",
  with_caveats: "bg-gold-wash text-orange",
  poor: "bg-wash-2 text-ink-2",
};

function parseBaseMeters(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return DEFAULT_BASE_METERS;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= 0.1 && value <= 50 ? value : null;
}

/**
 * Какая ткань подойдёт для проекта: все ткани каталога с оценкой совместимости
 * (вес, швы, сложность, усадка) и метражом с учётом ширины рулона и усадки.
 * ?m= — метраж по выкройке для ширины 150 см, ?w= — ширина рулона.
 */
export default async function ProjectMatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ m?: string; w?: string }>;
}) {
  const { slug } = await params;
  const { m, w } = await searchParams;

  const db = getDbSingleton();
  const project = await queries.findProjectForMatch(db, slug);
  if (!project) notFound();

  const requestedWidth = Number(w);
  const width = ROLL_WIDTHS.includes(requestedWidth) ? requestedWidth : 150;
  const parsedMeters = parseBaseMeters(m);
  const baseMeters = parsedMeters ?? DEFAULT_BASE_METERS;

  const fabrics = await queries.listFabricsForMatch(db);
  const shrinkage = new Map(fabrics.map((fabric) => [fabric.id, fabric.shrinkage_percent]));
  const ranked = rankFabricsForProject(project, fabrics);

  return (
    <PageShell
      title={`Какая ткань подойдёт: ${project.name}`}
      subtitle="Ткани каталога, от самой подходящей. Оценка учитывает вес, швы, сложность и усадку."
      latin="Electio · Textilia ad projectum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. V.1</p>
        <h1 className="text-4xl font-extrabold text-green md:text-5xl">
          Какая ткань подойдёт: {project.name}
        </h1>
        <p className="plate-latin">Electio textilia</p>
        <p className="max-w-2xl text-lg leading-relaxed text-ink-2">
          Ткани каталога, от самой подходящей. Оценка учитывает вес, швы, сложность и усадку.
        </p>
      </div>

      <nav className="text-sm text-ink-3">
        <Link href="/projects" className="hover:text-ink">
          Проекты
        </Link>
        {" / "}
        <Link href={`/projects/${slug}`} className="hover:text-ink">
          {project.name}
        </Link>
        {" / "}
        <span className="text-ink">Подбор ткани</span>
      </nav>

      <ProjectMatchForm
        initialM={m}
        initialW={w}
        projectSlug={slug}
        formula={project.fabric_amount_formula}
        parsedMeters={parsedMeters}
      />

      <ul className="space-y-3">
        {ranked.map((result) => {
          const percent = shrinkage.get(result.fabricId) ?? 0;
          const meters = estimateMeters({
            baseMeters,
            widthCm: width,
            shrinkagePercent: percent,
          });
          return (
            <li
              key={result.fabricId}
              className="space-y-2 rounded-plate border border-hair bg-paper-hi p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/fabrics/${result.fabricId}`}
                  className="text-lg font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                >
                  {result.fabricName}
                </Link>
                <span
                  className={`rounded-full px-3 py-1 text-sm ${VERDICT_STYLES[result.verdict]}`}
                >
                  {VERDICT_LABELS[result.verdict]} · {result.score}
                </span>
              </div>
              <p className="text-ink-2">
                Купить: <strong>{meters.toString().replace(".", ",")} м</strong> при ширине {width}{" "}
                см
                {percent > 0 ? `, с запасом на усадку ${percent}%` : ""}
              </p>
              {result.pros.length > 0 && (
                <ul className="list-disc pl-5 text-ink-2">
                  {result.pros.map((pro) => (
                    <li key={pro}>{pro}</li>
                  ))}
                </ul>
              )}
              {result.warnings.length > 0 && (
                <ul className="list-disc pl-5 text-orange">
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </PageShell>
  );
}
