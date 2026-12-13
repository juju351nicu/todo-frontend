/** 固定HEADの静的ESM宣言を分類した補助診断。採点や実行時の使用を表さない。 */
export interface ProgressImportDiagnostics {
  name: string;
  head: string;
  parser: string;
  compilerVersion: string;
  valueModules: string[];
  typeModules: string[];
  styleModules: string[];
}
