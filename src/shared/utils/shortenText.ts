/** UTF-16の入力上限へ収め、切断位置に孤立した上位surrogateを残さない。 */
export const shortenText = (text: string, length: number): string =>
  text.slice(0, Math.max(0, length)).replace(/[\uD800-\uDBFF]$/, "");
