import type {
  ImprovementStatus,
  ImprovementStatusInput,
  ImprovementRecordInput,
  ImprovementEvidenceInput,
} from "@/features/improvement/types/improvement";
import { isProductKey } from "@/features/product/utils/product";

/** Backendの改善課題キーと同じ入力上限。 */
export const IMPROVEMENT_KEY_MAX_LENGTH = 64;
/** Backendと同じ、改善課題の部分一致検索語のUTF-16文字数上限。 */
export const IMPROVEMENT_KEYWORD_MAX_LENGTH = 200;

/** Backendの件名と同じUTF-16文字数上限。 */
export const IMPROVEMENT_TITLE_MAX_LENGTH = 120;
/** Backendの現象・根拠・対応結果に共通のUTF-16文字数上限。 */
export const IMPROVEMENT_TEXT_MAX_LENGTH = 4000;
/** 対応結果の入力上限。現象・根拠と共通のBackend契約を使う。 */
export const IMPROVEMENT_RESOLUTION_MAX_LENGTH = IMPROVEMENT_TEXT_MAX_LENGTH;

/** Backendのキー形式。空欄は検索条件なしとして扱う。 */
export const isValidImprovementKeyFilter = (value: string): boolean =>
  value === "" || (value.length <= IMPROVEMENT_KEY_MAX_LENGTH && /^[A-Z][A-Z0-9_-]*$/.test(value));

const STATUS_LABELS = { OPEN: "未対応", IN_PROGRESS: "対応中", RESOLVED: "解決済み" } as const;
const KIND_LABELS = { BUG: "不具合", FEATURE: "機能要望", PROCESS: "運用改善" } as const;

const isRequiredText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= limit;

/** 必須項目とUTF-16文字数の上限、指定時の製品コード形式を検査する。 */
export const isValidImprovementRecordInput = (value: unknown): value is ImprovementRecordInput => {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.improvementKey === "string" &&
    input.improvementKey !== "" &&
    isValidImprovementKeyFilter(input.improvementKey) &&
    typeof input.kind === "string" &&
    Object.hasOwn(KIND_LABELS, input.kind) &&
    isRequiredText(input.title, IMPROVEMENT_TITLE_MAX_LENGTH) &&
    isRequiredText(input.detail, IMPROVEMENT_TEXT_MAX_LENGTH) &&
    isRequiredText(input.evidence, IMPROVEMENT_TEXT_MAX_LENGTH) &&
    (input.productKey === undefined || isProductKey(input.productKey))
  );
};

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

/** 製品コードの形式だけを検証する。登録/有効状態は現在のDBマスターで別に確認する。 */
export {
  isProductKey as isImprovementProductKey,
  productLabel as getImprovementProductLabel,
} from "@/features/product/utils/product";

/** 既存の根拠と段落区切りを保持したまま追記できるUTF-16文字数。 */
export const getImprovementEvidenceRemaining = (existing: string): number =>
  Math.max(0, IMPROVEMENT_TEXT_MAX_LENGTH - existing.length - (existing.length ? 2 : 0));
/** 空白だけの追記と、結合後の上限超過を保存前に拒否する。 */
export const isValidImprovementEvidenceInput = (
  value: unknown,
  existing: string
): value is ImprovementEvidenceInput =>
  typeof value === "object" &&
  value !== null &&
  "evidence" in value &&
  isRequiredText(value.evidence, getImprovementEvidenceRemaining(existing));
