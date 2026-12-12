import type { ProjectProduct } from "@/features/product/types/product";
import type { Improvement } from "@/features/improvement/types/improvement";
import {
  getImprovementKindLabel,
  getImprovementProductLabel,
  getImprovementStatusLabel,
} from "@/features/improvement/utils/improvement";
import type { PreparedTaskDraft } from "@/features/task/types/taskDraft";
import { buildPreparedTaskDraft } from "@/features/task/utils/taskDraft";

/** 出所を先頭に保持してTask入力へ渡す。本文の省略は確認画面で案内し、参照先を実行しない。 */
export const buildImprovementIssueTaskDraft = (
  improvement: Improvement,
  productKey?: string,
  products: readonly ProjectProduct[] = []
): PreparedTaskDraft => {
  const source = `元の改善課題: ${improvement.improvementKey}（#${improvement.improvementId}）\n元のProject: #${improvement.projectId}\n`;
  const productSource =
    productKey === undefined
      ? ""
      : `対象製品: ${getImprovementProductLabel(productKey, products)}\n`;
  const body = `\n【分類・対応状態】\n${getImprovementKindLabel(improvement.kind)} / ${getImprovementStatusLabel(improvement.statusCode)}\n\n【現象・期待する動作】\n${improvement.detail}\n\n【再現条件・根拠】\n${improvement.evidence}\n\n【対応結果】\n${improvement.resolution || "未記入"}\n\n【Taskの完了条件】\n`;
  return buildPreparedTaskDraft(`[改善] ${improvement.title}`, source + productSource, body);
};
