import { SeamCard } from "@/components/SeamCard";
import { Pagination } from "@/components/Pagination";
import { SortSelect } from "@/components/SortSelect";
import { getDbSingleton, queries } from "@shveyka/db";
import { PageShell } from "@/components/ui";
import {
  clampPage,
  getTotalPages,
  parsePage,
  parseSort,
  PAGE_SIZE,
  type CatalogQuery,
  type CatalogSort,
} from "@/lib/pagination";

type SeamSort = "name" | "type" | "difficulty";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Каталог швов — Швейка",
};

export default async function SeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; page?: string; q?: string }>;
}) {
  const params = await searchParams;

  const sort = (parseSort(params.sort) ?? "name") as SeamSort;
  const requestedPage = parsePage(params.page);

  const db = getDbSingleton();
  const { seams, total } = await queries.listSeamsPaginated(db, {
    limit: PAGE_SIZE,
    offset: (requestedPage - 1) * PAGE_SIZE,
    sort,
    q: params.q,
  });

  const totalPages = getTotalPages(total);
  const page = clampPage(requestedPage, totalPages);

  const visibleSeams =
    page === requestedPage
      ? seams
      : (
          await queries.listSeamsPaginated(db, {
            limit: PAGE_SIZE,
            offset: (page - 1) * PAGE_SIZE,
            sort,
            q: params.q,
          })
        ).seams;

  const query: CatalogQuery = {
    q: params.q,
    sort: sort as CatalogSort,
  };

  return (
    <PageShell
      title="Швы"
      subtitle="16 швов с пошаговой инструкцией: от прямой строчки до подгибки"
      latin="Stitches — catalogus domesticus"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. IV</p>
      </div>

      <div className="flex justify-end">
        <SortSelect
          value={sort}
          query={query}
          options={[
            { value: "name", label: "По названию" },
            { value: "type", label: "По типу" },
            { value: "difficulty", label: "По сложности" },
          ]}
          basePath="/seams"
        />
      </div>

      {visibleSeams.length === 0 ? (
        <div className="text-center py-12">
          <svg
            className="mx-auto h-12 w-12 text-ink-3"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12h4l2-4 2.5 8 2.5-6 2 2h5" />
            <path d="M20 4v4l-2.5-1.5" />
          </svg>
          <p className="mt-3 text-ink-2">
            Швов не найдено. Попробуйте изменить запрос или сортировку.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleSeams.map((s) => (
            <SeamCard key={s.id} seam={s} />
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} query={query} basePath="/seams" />
    </PageShell>
  );
}
