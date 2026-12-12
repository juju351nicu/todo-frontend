import {
  TASK_DETAIL_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@/features/task/constants/taskLimits";
import type { PreparedTaskDraft } from "@/features/task/types/taskDraft";

/** UTF-16の入力上限を守り、切断位置の孤立した上位surrogateを残さない。 */
const shorten = (text: string, length: number): string =>
  text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

/**
 * Taskの入力上限へ収め、出所を本文の先頭へ保つ。HTMLや参照先を実行しない。
 * @param source Project/記録等の出所。入力上限内の短い識別子を渡す
 * @returns 上限で省略した場合はwasTruncatedがtrue
 */
export const buildPreparedTaskDraft = (
  titleText: string,
  source: string,
  body: string
): PreparedTaskDraft => {
  const title = shorten(titleText, TASK_TITLE_MAX_LENGTH);
  const detail = source + shorten(body, Math.max(0, TASK_DETAIL_MAX_LENGTH - source.length));
  return { title, detail, wasTruncated: title !== titleText || detail !== source + body };
};
