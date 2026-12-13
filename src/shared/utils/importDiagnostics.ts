import type { ProgressImportDiagnostics } from "@/shared/types/importDiagnostics";

const parser = "VUE_SCRIPT_IMPORT_DECLARATIONS_V1";
const repositories = new Set(["transform", "transformEdi"]);
const modulePattern = /^vuetify(?:\/[A-Za-z0-9_@.-]+)*$/;
const isStyle = (value: string): boolean =>
  value === "vuetify/styles" || /\.(css|scss|sass)$/.test(value);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 空listは正当な0件、欠落・不正は未記録とし、分類や文字列を補正しない。 */
const readModuleList = (value: unknown, style: boolean | null): string[] | null => {
  if (!Array.isArray(value) || value.length > 64 || new Set(value).size !== value.length)
    return null;
  if (
    value.some(
      (item) =>
        typeof item !== "string" ||
        item.length > 160 ||
        !modulePattern.test(item) ||
        item.split("/").some((part) => part === "." || part === "..") ||
        (style !== null && isStyle(item) !== style)
    )
  )
    return null;
  return [...value] as string[];
};

/**
 * 保存された任意診断を検証し、旧Response・不完全な応答を0件へ変換しない。
 * 静的宣言からruntime・tree shaking後の使用や進捗率は推測しない。
 * @param value APIの任意診断。未収集と未対応は欠落またはnull。
 * @returns 二repositoryのcopy。不整合・未対応はnull。
 */
export const normalizeImportDiagnostics = (value: unknown): ProgressImportDiagnostics[] | null => {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const result: ProgressImportDiagnostics[] = [];
  const names = new Set<string>();
  for (const diagnostic of value) {
    if (
      !isObject(diagnostic) ||
      typeof diagnostic.name !== "string" ||
      !repositories.has(diagnostic.name) ||
      names.has(diagnostic.name) ||
      typeof diagnostic.head !== "string" ||
      !/^[0-9a-f]{40}$/.test(diagnostic.head) ||
      diagnostic.parser !== parser ||
      typeof diagnostic.compilerVersion !== "string" ||
      !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(diagnostic.compilerVersion)
    )
      return null;
    const valueModules = readModuleList(diagnostic.valueModules, false);
    const typeModules = readModuleList(diagnostic.typeModules, null);
    const styleModules = readModuleList(diagnostic.styleModules, true);
    if (!valueModules || !typeModules || !styleModules) return null;
    names.add(diagnostic.name);
    result.push({
      name: diagnostic.name,
      head: diagnostic.head,
      parser,
      compilerVersion: diagnostic.compilerVersion,
      valueModules,
      typeModules,
      styleModules,
    });
  }
  return result;
};
