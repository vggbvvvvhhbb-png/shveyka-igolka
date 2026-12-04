/**
 * Формы реестров — отдельно от проверок.
 *
 * Типы живут в своём модуле, чтобы и проверки, и потребители реестра читали
 * одно и то же описание данных, а не переписывали его каждый раз.
 */

/** Метка пути: `exists` — есть на диске, `planned` — появится позже. */
export type PathStatus = { status: "exists" | "planned"; note?: string };

/** Тест-сторож рантайма (§8.2). */
export type Watcher = {
  /** Номер по списку §8.2. */
  id: number;
  /** Что сторож проверяет — по прозе конституции. */
  title: string;
  /** Состояние: сделано, сделано частично или ещё нет. */
  status: "implemented" | "partial" | "planned";
  /** Где это проверяется в коде. */
  guard?: string;
  /** Почему не сделано, если не сделано. */
  note?: string;
};

export type Manifest = {
  docVersion: string;
  kernelVersion: string;
  grammarVersion: string;
  measureMapVersion: string;
  budgetsVersion: string;
  describesBranch: string;
  invariants: string[];
  gates: {
    id: number;
    name: string;
    level: string;
    bearing: boolean;
    budgetRef: string | null;
    status: string;
    implementedBy: string | null;
    note?: string;
  }[];
  watchers?: Watcher[];
  paths: Record<string, PathStatus>;
  slo: Record<string, number>;
};

export type NormEntry = {
  table: string;
  version: string;
  row: string;
  value: unknown;
  unit?: string;
  sourceSystem?: string;
  derived?: string;
};

export type Budgets = {
  version: string;
  norms: Record<string, NormEntry>;
  tables: Record<string, { table: string; version: string; source?: string; rows?: string[] }>;
  settings: Record<string, Record<string, unknown>>;
};

export type Suppliers = {
  suppliers: {
    id: string;
    version: string | null;
    licenseCode: string;
    licenseData: string;
    redistribution: string;
    verifiedStatus: "verified" | "unverified";
    verifiedDate?: string;
    verifiedSource?: string;
    integrationStatus?: string;
  }[];
};

export type Shims = {
  shims: {
    id: string;
    supplier: string;
    reason: string;
    guardTest: string;
    diesWhen: string;
    reviewBy: string;
    risk: string;
    status?: string;
  }[];
};

export type Capabilities = {
  status: string;
  probedAt: string | null;
  suppliers: Record<string, unknown>;
  generator: string;
};

export type GateEfficacy = {
  version: string;
  measuredAt: string;
  method?: {
    description?: string;
    anchors?: unknown[];
    mutations?: unknown[];
    blindSpots?: string[];
  };
  gates: Record<
    string,
    {
      dr: number | null;
      fpr: number | null;
      n: number;
      level: string;
      status?: string;
      demoted?: boolean;
      note?: string;
    }
  >;
};
