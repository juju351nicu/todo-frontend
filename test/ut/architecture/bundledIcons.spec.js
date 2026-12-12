import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const collection = JSON.parse(
  readFileSync(join(root, "node_modules/@iconify-json/mdi/icons.json"), "utf8")
);

/** 画面・theme・表示用utilityの静的アイコン名を、製品と同じsource範囲から取得する。 */
const listSourceFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? listSourceFiles(path)
      : /\.(vue|ts)$/.test(entry.name)
        ? [path]
        : [];
  });

describe("静的な画面アイコンの同梱", () => {
  it("MDIの静的名は導入済みcollectionに存在し、取得fallbackが必要な名前を残さない", () => {
    const missing = [];
    const names = new Set();
    for (const path of listSourceFiles(join(root, "src"))) {
      const source = readFileSync(path, "utf8");
      for (const match of source.matchAll(/\bi-mdi-([a-z0-9]+(?:-[a-z0-9]+)*)/g)) {
        const name = match[1];
        names.add(name);
        if (
          !Object.hasOwn(collection.icons, name) &&
          !Object.hasOwn(collection.aliases ?? {}, name)
        )
          missing.push({ path: path.slice(root.length + 1), name });
      }
    }
    expect(names.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});
