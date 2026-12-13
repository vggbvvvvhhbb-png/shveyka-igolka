/**
 * Паспорт проверок: что именно измерено, а что — нет.
 *
 * Зачем он нужен. Выкройка, прошедшая контролёра, выглядит проверенной: ошибок
 * нет. Но «ошибок нет» значит только то, что гейты, которые сработали, не
 * нашли брака. Гейты, которые держат норматив §8.6 (DR ≥ 0,90 и FPR ≤ 0,02),
 * ловят дефекты; гейты, которые его не держат, молчат не потому, что брака
 * нет, — их норматив не измерен или измерен плохо.
 *
 * Паспорт говорит второе, и говорит по-человечески: что проверено, что
 * проверено слабо и что не проверено вовсе. Каждая выдача несёт свой паспорт,
 * и в нём видно, чем именно эту вещь можно опровергнуть.
 *
 * Функция чистая: снимки гейтов приходят снаружи, а не читаются из файлов.
 * Иначе код паспорта нельзя было бы считать в браузере и в тестах без реестра.
 */

/** Снимок одного гейта: что о нём известно системе. */
export type GateSnapshot = {
  /** Номер гейта каталога §8.1. */
  id: number;
  /** Название гейта. */
  name: string;
  /** Уровень в каталоге: error, warn, metric, release-gate… */
  level: string;
  /** Несущий гейт: его результат входит в решение о выдаче. */
  bearing: boolean;
  /** Доля пойманных дефектов своего класса. */
  dr: number | null;
  /** Доля ложных срабатываний на заведомо хороших изделиях. */
  fpr: number | null;
  /** Сколько инъекций стояло за DR. */
  n: number;
  /** Статус замера: measured, provisional, not-measured. */
  status: string;
  /** Почему гейт понижен или почему решение об уровне не принято. */
  note?: string;
};

/** Норматив §8.6: гейт держит его, если DR не ниже и FPR не выше. */
export type EfficacyNorm = {
  /** Минимальная доля пойманных дефектов. */
  drMin: number;
  /** Максимальная доля ложных срабатываний. */
  fprMax: number;
};

/** Гейт в паспорте: с числами и вердиктом. */
export type PassportGate = {
  /** Номер гейта. */
  gate: number;
  /** Название гейта. */
  name: string;
  /** Доля пойманных дефектов. */
  dr: number | null;
  /** Доля ложных срабатываний. */
  fpr: number | null;
  /** Сколько инъекций стояло за DR. */
  n: number;
  /** Держит норматив §8.6. */
  holdsNorm: boolean;
  /** Почему не держит. */
  note?: string;
};

/** Паспорт проверок изделия. */
export type VerificationPassport = {
  /** Гейты, чей норматив держит: по ним изделие проверено. */
  verified: PassportGate[];
  /** Гейты, которые проверяли слабо: DR виден, и видно, что он мал. */
  weak: PassportGate[];
  /** Гейты, на которые замера нет: сказать «проверено» нельзя. */
  unmeasured: PassportGate[];
  /** План опровержения: чем проверяется то, что не измерено или измерено слабо. */
  falsification: string[];
  /** Сводка по-человечески, одна строка. */
  summary: string;
};

/** Дробное число по-человечески: 0,93 вместо 0.9293. */
function percent(value: number | null): string {
  if (value === null) return "—";
  return value.toFixed(2).replace(".", ",");
}

/**
 * Держит ли гейт норматив.
 *
 * Гейт без замера норматив не держит: неизвестное — не «проверено». Гейт с
 * малой выборкой (provisional) — тоже: при n < 139 решение принимать рано.
 */
function holdsNorm(gate: GateSnapshot, norm: EfficacyNorm): { holds: boolean; reason?: string } {
  if (gate.dr === null) return { holds: false, reason: "замера нет" };
  if (gate.status === "not-measured") return { holds: false, reason: "замера нет" };
  if (gate.status === "provisional") {
    return { holds: false, reason: `выборка ${gate.n} — решение ещё не принимается` };
  }
  if (gate.dr < norm.drMin) {
    return { holds: false, reason: `DR ${percent(gate.dr)} ниже нормы ${percent(norm.drMin)}` };
  }
  if (gate.fpr !== null && gate.fpr > norm.fprMax) {
    return { holds: false, reason: `FPR ${percent(gate.fpr)} выше нормы ${percent(norm.fprMax)}` };
  }
  return { holds: true };
}

/**
 * Паспорт проверок: собирается из снимков гейтов и норматива.
 *
 * Несущие гейты (`bearing`) — те, чей результат входит в решение о выдаче.
 * Они и делят паспорт на три части: проверено, проверено слабо, не проверено.
 */
export function buildPassport(gates: GateSnapshot[], norm: EfficacyNorm): VerificationPassport {
  const verified: PassportGate[] = [];
  const weak: PassportGate[] = [];
  const unmeasured: PassportGate[] = [];
  const falsification: string[] = [];

  for (const gate of gates.filter((item) => item.bearing)) {
    const verdict = holdsNorm(gate, norm);
    const entry: PassportGate = {
      gate: gate.id,
      name: gate.name,
      dr: gate.dr,
      fpr: gate.fpr,
      n: gate.n,
      holdsNorm: verdict.holds,
      ...(gate.note ? { note: gate.note } : {}),
    };

    if (verdict.holds) {
      verified.push(entry);
      continue;
    }

    if (gate.dr === null || gate.status === "not-measured") {
      unmeasured.push(entry);
      falsification.push(
        `${gate.name}: замера нет — измерить на стенде DR, иначе гейт остаётся непроверенным`
      );
      continue;
    }

    weak.push(entry);
    falsification.push(
      `${gate.name}: ${verdict.reason ?? "норматив не держит"} — подтвердить макетом или довести гейт`
    );
  }

  const summary =
    verified.length === 0 && weak.length === 0 && unmeasured.length === 0
      ? "Проверки не измерены: паспорт пуст, и сказать «проверено» нельзя."
      : [
          verified.length > 0 ? `проверено: ${verified.map((item) => item.name).join(", ")}` : "",
          weak.length > 0 ? `проверено слабо: ${weak.map((item) => item.name).join(", ")}` : "",
          unmeasured.length > 0
            ? `не проверено: ${unmeasured.map((item) => item.name).join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join("; ") + ".";

  return { verified, weak, unmeasured, falsification, summary };
}
