/** Backendの改善課題キーと同じ入力上限。 */
export const IMPROVEMENT_KEY_MAX_LENGTH = 64;

/** Backendのキー形式。空欄は検索条件なしとして扱う。 */
export const isValidImprovementKeyFilter = (value: string): boolean =>
  value === "" || (value.length <= IMPROVEMENT_KEY_MAX_LENGTH && /^[A-Z][A-Z0-9_-]*$/.test(value));

const STATUS_LABELS = { OPEN: "未対応", IN_PROGRESS: "対応中", RESOLVED: "解決済み" } as const;
const KIND_LABELS = { BUG: "不具合", FEATURE: "機能要望", PROCESS: "運用改善" } as const;

/** 未知コードやprototypeの名前を表示上の既知状態へ変換しない。 */
export const getImprovementStatusLabel = (code: string): string =>
  Object.hasOwn(STATUS_LABELS, code)
    ? STATUS_LABELS[code as keyof typeof STATUS_LABELS]
    : "不明な対応状態";

/** 不具合・機能要望・運用改善の区分を表示する。未知コードは推測しない。 */
export const getImprovementKindLabel = (code: string): string =>
  Object.hasOwn(KIND_LABELS, code) ? KIND_LABELS[code as keyof typeof KIND_LABELS] : "不明な分類";
