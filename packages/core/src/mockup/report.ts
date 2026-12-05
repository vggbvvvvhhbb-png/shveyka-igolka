import type { FitObservation, FitReport } from "./contracts";

/**
 * Свод по журналу макета.
 *
 * Свод считается из записей, а не хранится: если хранить, он рано или поздно
 * разойдётся с журналом, и человек будет смотреть не на то. Правило простое:
 * факты живут в записях, своды считаются.
 */
export function fitReport(designId: string, observations: FitObservation[]): FitReport {
  const own = observations.filter((item) => item.designId === designId);
  const issuesByStage: Record<string, number> = {};
  let passed = 0;
  let issues = 0;
  let blocked = 0;

  for (const item of own) {
    if (item.verdict === "ok") {
      passed += 1;
      continue;
    }
    if (item.verdict === "blocked") {
      blocked += 1;
    } else {
      issues += 1;
    }
    issuesByStage[item.stage] = (issuesByStage[item.stage] ?? 0) + 1;
  }

  return {
    designId,
    observations: own.length,
    passed,
    issues,
    blocked,
    issuesByStage,
  };
}
