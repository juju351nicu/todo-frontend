import type { PreparedImprovementDraft } from "@/features/improvement/types/improvement";
import {
  IMPROVEMENT_TEXT_MAX_LENGTH,
  IMPROVEMENT_TITLE_MAX_LENGTH,
} from "@/features/improvement/utils/improvement";
import { shortenText } from "@/shared/utils/shortenText";

/** URLへ本文を含めず、本人の一時下書きだけを参照するquery名。 */
export const IMPROVEMENT_DRAFT_QUERY_KEY = "improvementDraft";

/** 登録フォームの上限へ収め、本文の先頭の出所と省略の有無を引き継ぐ。 */
export const buildPreparedImprovementDraft = (
  titleText: string,
  source: string,
  detailText: string,
  evidenceText: string
): PreparedImprovementDraft => {
  const title = shortenText(titleText, IMPROVEMENT_TITLE_MAX_LENGTH);
  const detail = shortenText(source + detailText, IMPROVEMENT_TEXT_MAX_LENGTH);
  const evidence = shortenText(evidenceText, IMPROVEMENT_TEXT_MAX_LENGTH);
  return {
    title,
    detail,
    evidence,
    wasTruncated:
      title !== titleText || detail !== source + detailText || evidence !== evidenceText,
  };
};
