/** 根拠・成果資料の原文と、明示されたHTTP(S)参照先だけを持つ描画用の区間。 */
type EvidenceTextPart = { text: string; href?: string };

const closingBrackets: Record<string, string> = {
  ")": "(",
  "]": "[",
  "}": "{",
  "）": "（",
  "］": "［",
  "｝": "｛",
  "」": "「",
  "』": "『",
  "】": "【",
  "》": "《",
};
const sentenceEnd = new Set([".", ",", ";", ":", "!", "?", "。", "、", "！", "？", "：", "；"]);

/** 文末記号と余分な閉じ括弧だけを除き、URL内の対応する括弧は保持する。 */
const trimSentenceEnd = (candidate: string): string => {
  const counts = new Map<string, number>();
  for (const character of candidate) counts.set(character, (counts.get(character) ?? 0) + 1);
  let end = candidate.length;
  while (end > 0) {
    const character = candidate[end - 1]!;
    const opening = closingBrackets[character];
    if (
      !sentenceEnd.has(character) &&
      !(opening && (counts.get(character) ?? 0) > (counts.get(opening) ?? 0))
    ) {
      break;
    }
    counts.set(character, (counts.get(character) ?? 0) - 1);
    end -= 1;
  }
  return candidate.slice(0, end);
};

/** URLを実行せずに検査し、資格情報・制御文字を含む参照は文字列のままにする。 */
const readHttpReference = (candidate: string): string | undefined => {
  const hasControlCharacters = Array.from(candidate).some((character) => {
    const code = character.codePointAt(0)!;
    return code <= 0x20 || (code >= 0x7f && code <= 0x9f);
  });
  if (hasControlCharacters) return undefined;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
};

/**
 * 保存された本文を原文のまま分割し、明示されたHTTP(S) URLだけへ参照先を付ける。
 * HTMLやMarkdownを解釈せず、Git HEADや作業pathから参照先を推測しない。
 * @param text 保存された本文の全文。
 * @returns textを順に連結すると元の全文に戻る描画用の区間。
 */
export const splitEvidenceLinks = (text: string): EvidenceTextPart[] => {
  const parts: EvidenceTextPart[] = [];
  let position = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/giu)) {
    const start = match.index;
    if (start > position) parts.push({ text: text.slice(position, start) });
    const candidate = trimSentenceEnd(match[0]);
    const href = readHttpReference(candidate);
    if (href) {
      parts.push({ text: candidate, href });
      if (candidate.length < match[0].length)
        parts.push({ text: match[0].slice(candidate.length) });
    } else {
      parts.push({ text: match[0] });
    }
    position = start + match[0].length;
  }
  if (position < text.length) parts.push({ text: text.slice(position) });
  return parts;
};
