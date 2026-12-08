import type { PatternPiece, SeamInterface } from "../pattern/contracts";
import type { AssemblyStep } from "./contracts";

/**
 * Порядок сборки из графа швов (§Б.2 конституции V5.1).
 *
 * Граф швов — единственный честный источник порядка пошива: группировка по
 * имени ребра не говорит, какие детали сшиваются между собой, а значит, не
 * говорит и что с чем сшивать раньше. Из графа порядок выводится
 * топологически:
 *
 * 1. сначала идут швы, соединяющие **разные** группы деталей — они не
 *    замыкают контур и выполняются, пока есть доступ;
 * 2. затем — швы, соединяющие уже собранную групцию с самой собой: такой шов
 *    замыкает изделие в кольцо. Замыкать кольцо раньше нельзя: потом внутрь
 *    не попасть, а вывернуть изделие — нечем.
 *
 * Честность важнее удобства: если у формы поставщика нет машинно-читаемого
 * соответствия точек шва (CT-2, CT-3), шаг получает статус `unverifiable`, а
 * не «пройден». Подтвердить такой шов может только тело — то есть макет.
 */

/** Деталь в графе сборки. */
type PieceRef = {
  id: string;
  pieceNumber: number;
  name: string;
};

/** Что получилось из графа швов. */
export type AssemblyPlan = {
  /** Шаги сборки в порядке пошива. */
  steps: AssemblyStep[];
  /** Детали, которые не связаны швами ни с кем. */
  unattached: PieceRef[];
  /** Сколько шагов с непроверяемой парностью шва. */
  unverifiableSteps: number;
};

/**
 * Множества с объединением.
 *
 * Классический union-find: он и отвечает на вопрос «эти две детали уже
 * связаны между собой?», и позволяет сливать группы деталей по мере сборки.
 */
class Groups {
  private readonly parent = new Map<string, string>();

  /** Регистрирует деталь: у неё своя группа, пока её не сшили. */
  add(id: string): void {
    if (!this.parent.has(id)) this.parent.set(id, id);
  }

  /** Ищет корень группы детали. */
  find(id: string): string {
    const current = this.parent.get(id);
    if (current === undefined || current === id) return id;
    const root = this.find(current);
    this.parent.set(id, root);
    return root;
  }

  /** Сливает две группы; возвращает `true`, если они были разными. */
  union(a: string, b: string): boolean {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;
    this.parent.set(rootB, rootA);
    return true;
  }
}

/** Название ребра для человека: «боковой шов». */
function edgeLabel(edge: string): string {
  return edge.trim() || "ребро без названия";
}

/**
 * Шов замыкает контур, если стороны уже в одной группе деталей.
 *
 * Это тот самый последний шов: после него изделие замкнуто.
 */
function closesLoop(groups: Groups, sideA: PieceRef[], sideB: PieceRef[]): boolean {
  for (const a of sideA) {
    for (const b of sideB) {
      if (groups.find(a.id) === groups.find(b.id)) return true;
    }
  }
  return false;
}

/** Имена деталей стороны шва — без повторов, в порядке появления. */
function uniqueNames(pieces: PieceRef[]): string[] {
  const names: string[] = [];
  for (const piece of pieces) {
    if (!names.includes(piece.name)) names.push(piece.name);
  }
  return names;
}

/** Номера деталей стороны шва — без повторов, в порядке появления. */
function uniqueNumbers(pieces: PieceRef[]): number[] {
  const numbers: number[] = [];
  for (const piece of pieces) {
    if (!numbers.includes(piece.pieceNumber)) numbers.push(piece.pieceNumber);
  }
  return numbers;
}

/** Подписи рёбер стороны шва — без повторов. */
function uniqueLabels(labels: string[]): string[] {
  const result: string[] = [];
  for (const label of labels) {
    if (!result.includes(label)) result.push(label);
  }
  return result;
}

/**
 * Строит порядок сборки.
 *
 * Шаги, которые замыкают контур, уходят в конец списка; остальные идут в том
 * порядке, в каком швы читаются из графа. Шаг с неизвестной деталью
 * пропускается: такой шов нельзя ни выполнить, ни проверить, а молча пропустить
 * его — значит отдать человеку неполный порядок сборки.
 *
 * Сторона шва — набор рёбер, и набор может принадлежать нескольким деталям:
 * пояс сшивается с низом переда и спинки сразу. Поэтому шаг перечисляет все
 * детали обеих сторон, а связность считается по всем сразу.
 */
export function planAssembly(pieces: PatternPiece[], seams: SeamInterface[]): AssemblyPlan {
  const byId = new Map<string, PieceRef>();
  for (const piece of pieces) {
    byId.set(piece.id, { id: piece.id, pieceNumber: piece.pieceNumber, name: piece.name });
  }

  const groups = new Groups();
  for (const piece of pieces) groups.add(piece.id);

  const openSteps: AssemblyStep[] = [];
  const closingSteps: AssemblyStep[] = [];
  // Деталь считается связанной, если она участвует хотя бы в одном выполнимом
  // шаге: шов, ссылающийся на несуществующую деталь, шагом не становится.
  const connected = new Set<string>();

  for (const seam of seams) {
    const sideA = seam.edgesA.map((edge) => byId.get(edge.piece));
    const sideB = seam.edgesB.map((edge) => byId.get(edge.piece));
    // Шов ссылается на деталь, которой в комплекте нет: такой интерфейс
    // вычеркнуть нельзя, а выполнить его нельзя.
    if (sideA.some((piece) => !piece) || sideB.some((piece) => !piece)) continue;

    const refsA = sideA as PieceRef[];
    const refsB = sideB as PieceRef[];
    const namesA = uniqueNames(refsA);
    const namesB = uniqueNames(refsB);
    const edgesA = uniqueLabels(seam.edgesA.map((edge) => edgeLabel(edge.edge)));
    const edgesB = uniqueLabels(seam.edgesB.map((edge) => edgeLabel(edge.edge)));
    // Рёбра обеих сторон: если названия совпадают, хватает одного («бок» ↔ «бок»),
    // а если разные — видно, что сшивают («бок» ↔ «боковая деталь»).
    const joinBy =
      edgesA.join("|") === edgesB.join("|")
        ? `по ребру «${edgesA.join("», «")}»`
        : `по рёбрам «${edgesA.join("», «")}» и «${edgesB.join("», «")}»`;

    const closes = closesLoop(groups, refsA, refsB);
    const step: AssemblyStep = {
      order: 0,
      title: `Соединить «${namesA.join("», «")}» и «${namesB.join("», «")}» ${joinBy}`,
      description:
        `Совместите парные надсечки, сшейте ${namesA.join(", ")} и ${namesB.join(", ")}. ` +
        `Припуск заутюжьте в одну сторону.`,
      pieceNumbers: uniqueNumbers([...refsA, ...refsB]),
      status: "planned",
    };

    if (seam.correspondenceSource && seam.declaredEaseSource) {
      // Источник есть: и прибавка объявлена, и соответствие точек шва задано.
    } else {
      step.status = "unverifiable";
      step.note =
        "Соответствие точек шва не объявлено: равенство длин этой пары проверить нечем. " +
        "Подтвердит его только примерка на макете.";
    }

    if (closes) {
      closingSteps.push(step);
    } else {
      openSteps.push(step);
      // Сшитые детали становятся одной группой: дальше по порядку сборки они
      // считаются одним изделием.
      const first = refsA[0];
      for (const piece of refsB) groups.union(first.id, piece.id);
    }
    for (const piece of [...refsA, ...refsB]) {
      connected.add(piece.id);
    }
  }

  const steps = [...openSteps, ...closingSteps].map((step, index) => ({
    ...step,
    order: index + 1,
  }));

  // Связанность считаем по идентификаторам деталей, а не по номерам: номер
  // детали у части комплектов не проставлен, и две разные детали получили бы
  // один номер.
  const unattached = pieces
    .filter((piece) => !connected.has(piece.id))
    .map((piece) => ({ id: piece.id, pieceNumber: piece.pieceNumber, name: piece.name }));

  return {
    steps,
    unattached,
    unverifiableSteps: steps.filter((step) => step.status === "unverifiable").length,
  };
}
