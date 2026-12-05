import { NextResponse } from "next/server";
import { MOCKUP_CHECKS } from "@shveyka/core/mockup/protocol";
import { MOCKUP_STAGE_LABELS } from "@shveyka/core/mockup/contracts";
import { mockupPlanRegistry, mockupSelection } from "@/lib/mockup";

/**
 * Комплект макета: что под макет выбрано и что в комплекте будет.
 *
 * GET отвечает на два вопроса до того, как человек начал шить:
 *
 * - какие дизайны выбраны под макет (решение владельца);
 * - что в них измерено: сколько деталей, сколько страниц, какие ограничения.
 *
 * Числа берутся из измеренного реестра, а не из рукописного каталога: заявленное
 * «в комплекте 17 деталей» — не факт, а отсутствие измерения (гейт 24).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/mockup — выбранные дизайны, измеренный комплект и протокол. */
export async function GET() {
  const registry = mockupPlanRegistry();
  const selection = mockupSelection();

  const designs = selection.designs
    .map((id) => registry.designs[id])
    .filter((record): record is NonNullable<typeof record> => Boolean(record));

  return NextResponse.json({
    selection: {
      decidedBy: selection.decidedBy,
      decidedAt: selection.updatedAt,
      note: selection.note,
      requirements: selection.requirements,
    },
    designs,
    protocol: MOCKUP_CHECKS,
    stageLabels: MOCKUP_STAGE_LABELS,
    dod: registry.dod,
  });
}
