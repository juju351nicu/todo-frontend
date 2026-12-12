import type {
  ImprovementStatus,
  ImprovementProductKey,
  ImprovementStatusInput,
} from "@/features/improvement/types/improvement";

/** Backendの改善課題キーと同じ入力上限。 */
export const IMPROVEMENT_KEY_MAX_LENGTH = 64;

/** Backendの対応結果本文と同じUTF-16文字数上限。 */
export const IMPROVEMENT_RESOLUTION_MAX_LENGTH = 4000;

/** Backendのキー形式。空欄は検索条件なしとして扱う。 */
export const isValidImprovementKeyFilter = (value: string): boolean =>
  value === "" || (value.length <= IMPROVEMENT_KEY_MAX_LENGTH && /^[A-Z][A-Z0-9_-]*$/.test(value));

const STATUS_LABELS = { OPEN: "未対応", IN_PROGRESS: "対応中", RESOLVED: "解決済み" } as const;
const KIND_LABELS = { BUG: "不具合", FEATURE: "機能要望", PROCESS: "運用改善" } as const;

/** 既知の対応状態だけを編集対象とし、prototype名や将来コードを推測しない。 */
export const isImprovementStatus = (code: unknown): code is ImprovementStatus =>
  typeof code === "string" && Object.hasOwn(STATUS_LABELS, code);

/** 解決時の空白でない結果と、Backendと同じ本文上限を保存前にも検査する。 */
export const isValidImprovementStatusInput = (value: unknown): value is ImprovementStatusInput =>
  typeof value === "object" &&
  value !== null &&
  "statusCode" in value &&
  isImprovementStatus(value.statusCode) &&
  "resolution" in value &&
  typeof value.resolution === "string" &&
  value.resolution.length <= IMPROVEMENT_RESOLUTION_MAX_LENGTH &&
  (value.statusCode !== "RESOLVED" || value.resolution.trim().length > 0);

/** 未知コードやprototypeの名前を表示上の既知状態へ変換しない。 */
export const getImprovementStatusLabel = (code: string): string =>
  Object.hasOwn(STATUS_LABELS, code)
    ? STATUS_LABELS[code as keyof typeof STATUS_LABELS]
    : "不明な対応状態";

/** 不具合・機能要望・運用改善の区分を表示する。未知コードは推測しない。 */
export const getImprovementKindLabel = (code: string): string =>
  Object.hasOwn(KIND_LABELS, code) ? KIND_LABELS[code as keyof typeof KIND_LABELS] : "不明な分類";

/** Backendと同じ対象製品コードと表示名。未知の値を件名から推測しない。 */
export const IMPROVEMENT_PRODUCT_OPTIONS = [
  { value: "UNASSIGNED", label: "未分類" },
  { value: "WORK_MANAGEMENT", label: "Work Management" },
  { value: "WORK_TOOLS", label: "work-tools" },
  { value: "OPTIMUS_MAIN", label: "Optimus Main" },
  { value: "OPTIMUS_EDI", label: "Optimus EDI" },
] as const;

/** 公開している対象製品コードだけを入力として認める。 */
export const isImprovementProductKey = (code: unknown): code is ImprovementProductKey =>
  typeof code === "string" && IMPROVEMENT_PRODUCT_OPTIONS.some((option) => option.value === code);

/** 旧Backendの未記録と、現在の未分類・未知コードを区別して表示する。 */
export const getImprovementProductLabel = (code: string | undefined): string =>
  code === undefined
    ? "未記録"
    : (IMPROVEMENT_PRODUCT_OPTIONS.find((option) => option.value === code)?.label ??
      "不明な対象製品");
