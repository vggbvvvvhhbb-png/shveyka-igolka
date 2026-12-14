import { ProjectCard } from "@/components/ProjectCard";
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
import { ProjectSearch } from "./project-search";

type ProjectSort = "name" | "category" | "difficulty" | "time";

export const metadata = {
  title: "Каталог проектов — Швейка",
};

export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; page?: string; q?: string }>;
}) {
  const params = await searchParams;

  const sort = (parseSort(params.sort) ?? "name") as ProjectSort;
  const requestedPage = parsePage(params.page);

  const db = getDbSingleton();
  const { projects: projectList, total } = await queries.listProjectsPaginated(db, {
    limit: PAGE_SIZE,
    offset: (requestedPage - 1) * PAGE_SIZE,
    sort,
    q: params.q,
  });

  const totalPages = getTotalPages(total);
  const page = clampPage(requestedPage, totalPages);

  const visibleProjects =
    page === requestedPage
      ? projectList
      : (
          await queries.listProjectsPaginated(db, {
            limit: PAGE_SIZE,
            offset: (page - 1) * PAGE_SIZE,
            sort,
            q: params.q,
          })
        ).projects;

  const query: CatalogQuery = {
    q: params.q,
    sort: sort as CatalogSort,
  };

  return (
    <PageShell
      title="Проекты"
      subtitle="6 готовых проектов — от наволочки до постельного комплекта. С расчётом расхода ткани."
      latin="Proiecta — catalogus domesticus"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. V</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:flex-wrap">
        <ProjectSearch initialParams={params} />
        <div className="flex gap-3 flex-wrap">
          <SortSelect
            value={sort}
            query={query}
            options={[
              { value: "name", label: "По названию" },
              { value: "category", label: "По категории" },
              { value: "difficulty", label: "По сложности" },
              { value: "time", label: "По времени" },
            ]}
            basePath="/projects"
          />
        </div>
      </div>

      {visibleProjects.length === 0 ? (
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
            <path d="M6 4h8l4 4v12H6z" />
            <path d="M14 4v4h4" />
            <path d="M9 12h6M9 15.5h4" strokeDasharray="2 2" />
          </svg>
          <p className="mt-3 text-ink-2">
            Проектов не найдено. Попробуйте изменить запрос или сортировку.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleProjects.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} query={query} basePath="/projects" />
    </PageShell>
  );
}
