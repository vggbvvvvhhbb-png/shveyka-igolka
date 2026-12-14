import { recommendStart } from "@shveyka/core";
import type { LinkItem } from "@shveyka/core";
import { StartPageContent } from "./start-content";

export const metadata = {
  title: "С чего начать — Швейка",
  description: "Подберём проект, ткань и шов по трём вопросам — из каталога Швейки.",
};

const one = (q: Record<string, string | string[] | undefined>, key: string): string | undefined =>
  typeof q[key] === "string" ? (q[key] as string) : undefined;

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { graph } = await import("@/lib/catalog").then((m) => m.loadCatalog());

  const garment = one(params, "garment") || undefined;
  const fabric = one(params, "fabric") || undefined;
  const own = one(params, "own");

  const answers = {
    garment,
    fabric,
    ownMachine: own === undefined ? undefined : own === "1",
  };

  const asked = Object.keys(params).length > 0;
  const rec = asked ? recommendStart(graph, answers) : null;

  const garments = [
    ...new Map(
      graph.projects.filter((p) => p.garmentType).map((p) => [p.garmentType, p.name] as const)
    ).entries(),
  ];

  const garmentUnknown = Boolean(garment) && !graph.projects.some((p) => p.garmentType === garment);

  return (
    <StartPageContent
      initialGarment={garment}
      initialFabric={fabric}
      initialOwn={own}
      garments={garments.map(([value, label]) => ({ value, label }))}
      fabrics={graph.fabrics as unknown as { slug: string; name: string }[]}
      rec={rec as StartPageContentProps["rec"]}
      garmentUnknown={garmentUnknown}
    />
  );
}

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
