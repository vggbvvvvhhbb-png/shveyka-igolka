import {
  DesignSpecSchema,
  runController,
  type ControllerInput,
  type ControllerResult,
  type DesignSpec,
  type PatternSet,
  type QcIssue,
  type Trace,
} from "@shveyka/core";
import { buildPatternSet } from "@shveyka/pattern";

/**
 * Оркестратор студии выкроек.
 *
 * Это конечный автомат с журналом событий, а не свободный разговор агентов:
 * собрать → проверить → объяснить → поправить параметрами → пересобрать.
 * Каждый шаг виден человеку в трассе.
 *
 * Главное правило: геометрию считает код. Агент-«Контролёр» объясняет
 * замечания и предлагает, какой параметр сменить; решение «сменить» и
 * пересборку делает оркестратор.
 */

/**
 * Сколько раз можно пересобрать выкройку после правки.
 *
 * Три попытки — как в плане: если параметр не помог, дальше крутить бессмысленно,
 * и человек должен получить честное «не сошлось», а не бесконечный цикл.
 */
export const MAX_FIX_ITERATIONS = 3;

/** Имя агента-конструктора в трассе. */
export const CONSTRUCTOR_AGENT = "Конструктор";

/** Имя агента-контролёра в трассе. */
export const CONTROLLER_AGENT = "Контролёр";

/** Что нужно оркестратору. */
export type StudioRunInput = {
  /** Спецификация изделия. */
  spec: DesignSpec;
  /** Мерки в миллиметрах. */
  measurements: Record<string, number>;
  /** Идентификатор выкройки: попадает в трассу и в запуск агентов. */
  patternId?: string;
  /** Название изделия для человека. */
  garmentLabel?: string;
};

/** Что можно подменить при запуске — для тестов без сети. */
export type StudioRunDeps = {
  /** Сборка выкройки. */
  build?: typeof buildPatternSet;
  /** Контролёр: объяснение замечаний и правка параметрами. */
  controller?: (input: ControllerInput) => Promise<ControllerResult>;
  /** Куда отправлять события по мере появления — для потока SSE. */
  onEvent?: (event: Trace) => void;
};

/** Что получилось. */
export type StudioRunResult = {
  /** Итоговая выкройка с отчётом контролёра. */
  pattern: PatternSet;
  /** События трассы. */
  trace: Trace[];
  /** Модель, которая дала пояснения контролёра. */
  controllerModel: string | null;
  /** Что с контролёром не вышло, если не вышло. */
  controllerDegraded: string | null;
  /** Сколько раз выкройка пересобиралась. */
  iterations: number;
};

/**
 * Подпись детали для сравнения версий.
 *
 * Сравнивать выкройки нужно по геометрии, а не по порядку: после пересборки
 * порядок деталей может не измениться, а вот длина шва — да.
 */
function pieceSignature(piece: PatternSet["pieces"][number]): string {
  const outline = piece.outline
    .map((segment) => {
      if (segment.kind === "line") {
        return `L${Math.round(Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y))}`;
      }
      if (segment.kind === "arc") {
        return `A${Math.round(segment.r)}`;
      }
      return `B${Math.round(Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y))}`;
    })
    .join("|");
  return `${piece.id}:${outline}`;
}

/** Какие детали изменились между версиями. */
export function changedPieces(before: PatternSet["pieces"], after: PatternSet["pieces"]): string[] {
  const beforeMap = new Map(before.map((piece) => [piece.id, pieceSignature(piece)]));
  return after
    .filter((piece) => beforeMap.get(piece.id) !== pieceSignature(piece))
    .map((piece) => piece.id);
}

/**
 * Находит правку, которую можно применить.
 *
 * Правка из модели — это предложение, а не приказ: она должна проходить
 * схему спецификации. Непроходная правка отбрасывается, иначе сломанная
 * спецификация уедет в построение.
 */
export function applicablePatch(
  spec: DesignSpec,
  issues: QcIssue[],
  advices: { code: string; patch?: Partial<DesignSpec> }[]
): { patch: Partial<DesignSpec>; code: string } | null {
  const known = new Set(issues.map((issue) => issue.code));
  for (const advice of advices) {
    if (!advice.patch || !known.has(advice.code)) continue;
    const candidate = DesignSpecSchema.safeParse({ ...spec, ...advice.patch });
    if (!candidate.success) continue;
    // Патч должен что-то менять: пустая правка — это не правка.
    const changed = Object.entries(advice.patch).some(
      ([key, value]) => JSON.stringify(spec[key as keyof DesignSpec]) !== JSON.stringify(value)
    );
    if (!changed) continue;
    return { patch: advice.patch, code: advice.code };
  }
  return null;
}

/**
 * Прогоняет студию: мерки и спецификация → выкройка с трассой.
 *
 * События трассы уходят в `onEvent` по мере появления, чтобы поток можно
 * было показывать человеку вживую, а не после всех вычислений.
 */
export async function runStudio(
  input: StudioRunInput,
  deps: StudioRunDeps = {}
): Promise<StudioRunResult> {
  const build = deps.build ?? buildPatternSet;
  const controller = deps.controller ?? runController;
  const patternId = input.patternId ?? "studio";

  const trace: Trace[] = [];
  const emit = (event: Trace) => {
    trace.push(event);
    deps.onEvent?.(event);
  };

  let spec = input.spec;
  let version = 1;

  emit({
    t: "plan",
    agent: CONSTRUCTOR_AGENT,
    steps: [
      `Собираю детали по меркам: ${Object.keys(input.measurements).length} мерок`,
      `Изделие: ${input.garmentLabel ?? spec.garment}`,
    ],
  });

  let pattern = await build({
    spec,
    measurements: input.measurements,
    id: patternId,
    version,
  });

  emit({
    t: "tool",
    agent: CONSTRUCTOR_AGENT,
    name: `recipes/${spec.garment}`,
    args: {
      garment: spec.garment,
      lengthMm: spec.lengthMm,
      easeProfile: spec.easeProfile,
      seamAllowanceMm: spec.seamAllowanceMm ?? null,
    },
  });

  emit({
    t: "artifact",
    patternId,
    version,
    diff: {
      fromVersion: 0,
      toVersion: version,
      changedPieces: pattern.pieces.map((piece) => piece.id),
      summary: `Собрана выкройка: ${pattern.pieces.length} деталей`,
    },
  });

  let controllerModel: string | null = null;
  let controllerDegraded: string | null = null;
  let iterations = 0;

  for (let iteration = 0; iteration <= MAX_FIX_ITERATIONS; iteration += 1) {
    const issues = pattern.qc.issues;
    if (issues.length === 0) break;

    const result = await controller({
      issues,
      spec,
      measurements: input.measurements,
      garmentLabel: input.garmentLabel,
    });
    controllerModel = result.model ?? controllerModel;
    controllerDegraded = result.degraded ?? controllerDegraded;

    emit({
      t: "tool",
      agent: CONTROLLER_AGENT,
      name: "qc/explain",
      args: { issues: issues.map((issue) => issue.code) },
    });

    // Честная пометка: если объяснил код, а не контролёр, человек должен
    // это видеть. Иначе молчаливое ухудшение выглядит как обычная работа.
    if (result.degraded) {
      emit({ t: "notice", agent: CONTROLLER_AGENT, message: result.degraded });
    }
    if (result.paidFallback) {
      emit({
        t: "notice",
        agent: CONTROLLER_AGENT,
        message:
          "Контролёр ответила платная модель: бесплатные сегодня недоступны. Ответ работает, но идёт дольше и стоит денег.",
      });
    }

    for (const issue of issues) {
      const advice = result.advices.find((item) => item.code === issue.code);
      emit({
        t: "qc",
        level: issue.level,
        code: issue.code,
        human: issue.human,
        pieces: issue.pieces,
        explanation: advice?.explanation,
        fix: advice?.patch,
      });
    }

    if (iteration === MAX_FIX_ITERATIONS) break;

    const chosen = applicablePatch(spec, issues, result.advices);
    if (!chosen) break;

    const nextSpec = DesignSpecSchema.parse({ ...spec, ...chosen.patch });
    const previous = pattern;
    pattern = await build({
      spec: nextSpec,
      measurements: input.measurements,
      id: patternId,
      version: version + 1,
    });
    spec = nextSpec;
    version += 1;
    iterations += 1;

    const changed = changedPieces(previous.pieces, pattern.pieces);
    emit({
      t: "artifact",
      patternId,
      version,
      diff: {
        fromVersion: version - 1,
        toVersion: version,
        changedPieces: changed,
        summary:
          Object.keys(chosen.patch).length > 0
            ? `Пересобрано после правки: ${Object.entries(chosen.patch)
                .map(([key, value]) => `${key} = ${String(value)}`)
                .join(", ")}`
            : "Пересобрано",
      },
    });
  }

  return { pattern, trace, controllerModel, controllerDegraded, iterations };
}
