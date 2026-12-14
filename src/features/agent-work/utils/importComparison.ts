import type { AgentWorkProgressReference } from "@/features/agent-work/types/agentWorkReport";
import type { ProgressImportDiagnostics } from "@/shared/types/importDiagnostics";
import { normalizeImportDiagnostics } from "@/shared/utils/importDiagnostics";

const schemas = new Set(["OPTIMUS_NUXT_UI_V1", "OPTIMUS_NUXT_UI_V2", "OPTIMUS_NUXT_UI_V3"]);
const modes = [
  { field: "valueModules", label: "値形式の宣言先" },
  { field: "typeModules", label: "明示type指定の宣言先" },
  { field: "styleModules", label: "scriptのスタイル宣言先" },
] as const;

/** 同じProject・Task・schemaに属する、表示応答内の比較候補。全履歴とは区別する。 */
export interface ImportComparisonGroup {
  key: string;
  label: string;
  measurements: AgentWorkProgressReference[];
}

/** 固定HEADの宣言先集合の差。実行時の利用や正式進捗には換算しない。 */
export interface ImportRepositoryComparison {
  name: string;
  label: string;
  beforeHead: string;
  afterHead: string;
  modes: {
    field: keyof Pick<ProgressImportDiagnostics, "valueModules" | "typeModules" | "styleModules">;
    label: string;
    beforeCount: number;
    afterCount: number;
    added: string[];
    removed: string[];
  }[];
}

/** 比較不能はreasonで説明し、欠落した診断を空の宣言集合にしない。 */
export interface ImportComparison {
  reason: string | null;
  repositories: ImportRepositoryComparison[];
}

/** 宣言の並びだけが異なる同じ保存値は同一と判定し、入力配列は変更しない。 */
const buildMeasurementSignature = (measurement: AgentWorkProgressReference): string =>
  JSON.stringify({
    ...measurement,
    scoreBreakdown: undefined,
    importDiagnostics:
      normalizeImportDiagnostics(measurement.importDiagnostics)
        ?.map((diagnostic) => ({
          ...diagnostic,
          valueModules: [...diagnostic.valueModules].sort(),
          typeModules: [...diagnostic.typeModules].sort(),
          styleModules: [...diagnostic.styleModules].sort(),
        }))
        .sort((first, second) => first.name.localeCompare(second.name)) ?? null,
  });

/**
 * 取得済み二collectionを同Task/schemaへ分け、同じ計測IDの矛盾は候補から除く。
 * 最新側の欠落を補完せず、同一IDの重複だけをまとめる。追加取得や永続化は行わない。
 */
export const buildImportComparisonGroups = (
  measurements: readonly AgentWorkProgressReference[],
  latestMeasurements?: readonly AgentWorkProgressReference[] | null
): ImportComparisonGroup[] => {
  const unique = new Map<number, AgentWorkProgressReference>();
  const conflicts = new Set<number>();
  for (const measurement of [...measurements, ...(latestMeasurements ?? [])]) {
    const existing = unique.get(measurement.measurementId);
    if (existing && buildMeasurementSignature(existing) !== buildMeasurementSignature(measurement))
      conflicts.add(measurement.measurementId);
    else unique.set(measurement.measurementId, measurement);
  }
  const groups = new Map<string, ImportComparisonGroup>();
  for (const measurement of unique.values()) {
    if (conflicts.has(measurement.measurementId) || !schemas.has(measurement.schemaId)) continue;
    const key = `${measurement.projectId}/${measurement.taskId}/${measurement.schemaId}`;
    const group = groups.get(key) ?? {
      key,
      label: `Project #${measurement.projectId}・Task #${measurement.taskId}・${measurement.schemaId}`,
      measurements: [],
    };
    group.measurements.push(measurement);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    measurements: group.measurements.sort(
      (first, second) => first.measurementId - second.measurementId
    ),
  }));
};

/**
 * 同Task/schemaの異なる二計測を受理ID順で照合する。未記録・解析方式/版の相違は比較しない。
 * 各分類は独立した集合として扱い、追加/削除を採点・runtime・工数へ読み替えない。
 */
export const compareImportMeasurements = (
  before?: AgentWorkProgressReference,
  after?: AgentWorkProgressReference
): ImportComparison => {
  const unavailable = (reason: string): ImportComparison => ({ reason, repositories: [] });
  if (!before || !after) return unavailable("同じTask・方式の二計測が必要です。");
  if (
    before.projectId !== after.projectId ||
    before.taskId !== after.taskId ||
    before.schemaId !== after.schemaId ||
    !schemas.has(before.schemaId)
  )
    return unavailable("同じProject・Task・方式の計測を選択してください。");
  if (before.measurementId >= after.measurementId)
    return unavailable("異なる二計測を受理IDの古い順に選択してください。");
  const previousDiagnostics = normalizeImportDiagnostics(before.importDiagnostics);
  const currentDiagnostics = normalizeImportDiagnostics(after.importDiagnostics);
  if (!previousDiagnostics || !currentDiagnostics)
    return unavailable("選択した計測の診断は未記録、未対応、または不整合です。0件とは区別します。");
  const repositories: ImportRepositoryComparison[] = [];
  for (const previous of previousDiagnostics) {
    const current = currentDiagnostics.find((diagnostic) => diagnostic.name === previous.name)!;
    if (previous.parser !== current.parser || previous.compilerVersion !== current.compilerVersion)
      return unavailable("診断方式または解析バージョンが異なるため比較できません。");
    repositories.push({
      name: previous.name,
      label: previous.name === "transform" ? "Optimus Main" : "Optimus EDI",
      beforeHead: previous.head,
      afterHead: current.head,
      modes: modes.map(({ field, label }) => ({
        field,
        label,
        beforeCount: previous[field].length,
        afterCount: current[field].length,
        added: current[field].filter((target) => !previous[field].includes(target)).sort(),
        removed: previous[field].filter((target) => !current[field].includes(target)).sort(),
      })),
    });
  }
  return { reason: null, repositories };
};
