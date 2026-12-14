import { FabricFilters } from "@/components/FabricFilters";
import { FabricCard } from "@/components/FabricCard";
import { Pagination } from "@/components/Pagination";
import { SortSelect } from "@/components/SortSelect";
import { getFabricsPageData } from "@/lib/fabricsPageData";
import { PageShell } from "@/components/ui";
import {
  clampPage,
  getTotalPages,
  PAGE_SIZE,
  parsePage,
  parseSort,
  type CatalogQuery,
  type CatalogSort,
} from "@/lib/pagination";

type FabricSort = "name" | "weight" | "difficulty";

export const dynamic = "force-dynamic";

export default async function FabricsPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    weight?: string;
    stretch?: string;
    q?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;

  const sort = (parseSort(params.sort) ?? "name") as FabricSort;
  const requestedPage = parsePage(params.page);

  const filters = {
    category: params.category,
    weight: params.weight as "light" | "medium" | "heavy" | "very_heavy" | undefined,
    stretch: params.stretch,
    q: params.q,
    sort,
  };

  const { fabrics, total } = await getFabricsPageData({
    ...filters,
    limit: PAGE_SIZE,
    offset: (requestedPage - 1) * PAGE_SIZE,
  });

  const totalPages = getTotalPages(total);
  const page = clampPage(requestedPage, totalPages);

  // Запрошенная страница оказалась за пределами выдачи: читаем последнюю.
  const visibleFabrics =
    page === requestedPage
      ? fabrics
      : (
          await getFabricsPageData({
            ...filters,
            limit: PAGE_SIZE,
            offset: (page - 1) * PAGE_SIZE,
          })
        ).fabrics;

  // Фильтры и сортировка, которые переносятся из ссылки в ссылку.
  const query: CatalogQuery = {
    category: params.category,
    weight: params.weight,
    stretch: params.stretch,
    q: params.q,
    sort: sort as CatalogSort,
  };

  return (
    <PageShell
      title="Ткани"
      subtitle="35 тканей с описанием, настройками машины и советами по работе"
      latin="Textilia — catalogus domesticus"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. III</p>
      </div>

      <FabricFilters />

      <div className="flex justify-end">
        <SortSelect
          value={sort}
          query={query}
          options={[
            { value: "name", label: "По названию" },
            { value: "weight", label: "По весу" },
            { value: "difficulty", label: "По сложности" },
          ]}
          basePath="/fabrics"
        />
      </div>

      {visibleFabrics.length === 0 ? (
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
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <p className="mt-3 text-ink-2">
            Ничего не найдено. Попробуйте изменить запрос или фильтры.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleFabrics.map((f) => (
            <FabricCard key={f.id} fabric={f} query={params.q} />
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} query={query} basePath="/fabrics" />
    </PageShell>
  );
}
