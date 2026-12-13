import { describe, expect, it } from "vitest";
import { splitEvidenceLinks } from "@/features/agent-work/utils/evidenceLinks";

describe("成果資料に明記されたURL", () => {
  it.each([
    "",
    "local/results.json\nGit HEAD: " + "a".repeat(40),
    "<img src=x onerror=alert(1)> javascript:alert(1) file:///tmp/results.txt",
    "http:// https:// http://[invalid",
    "https://user:password@example.test/private",
    "https://trusted.example@evil.example/private",
    "https://example.test/\u0000hidden",
  ])("参照先を推測せず原文を保つ: %s", (text) => {
    const parts = splitEvidenceLinks(text);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.filter((part) => part.href)).toEqual([]);
  });

  it.each([
    [
      "変更: https://github.com/example/repo/commit/abc。\n次",
      "https://github.com/example/repo/commit/abc",
    ],
    ["(https://example.test/path_(2026)).", "https://example.test/path_(2026)"],
    ["「https://example.test/path」", "https://example.test/path"],
    ["資料 https://example.test/a?x=1&y=2#proof,", "https://example.test/a?x=1&y=2#proof"],
    ["https://[::1]", "https://[::1]/"],
    ["HTTPS://EXAMPLE.TEST/日本語", "https://example.test/%E6%97%A5%E6%9C%AC%E8%AA%9E"],
  ])("文末記号とURL内の括弧を区別する: %s", (text, href) => {
    const parts = splitEvidenceLinks(text);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.filter((part) => part.href).map((part) => part.href)).toEqual([href]);
  });

  it("複数URL・空白・改行・引用符を欠落させず、記録ごとに分割する", () => {
    const text = 'https://a.test/one\n資料 "http://b.test/two"\n末尾';
    const parts = splitEvidenceLinks(text);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.filter((part) => part.href).map((part) => part.href)).toEqual([
      "https://a.test/one",
      "http://b.test/two",
    ]);
    expect(splitEvidenceLinks("local/results.txt")).toEqual([{ text: "local/results.txt" }]);
  });
});
