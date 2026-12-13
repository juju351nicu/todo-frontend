/** 固定HEADの静的宣言だけを表す合成診断。採点・実行時の使用へ読み替えない。 */
export const savedImportDiagnosticsFixture = () => [
  {
    name: "transform",
    head: "a".repeat(40),
    parser: "VUE_SCRIPT_IMPORT_DECLARATIONS_V1",
    compilerVersion: "3.5.44",
    valueModules: ["vuetify/lib/composables/theme.js"],
    typeModules: ["vuetify/lib/composables/form.js"],
    styleModules: ["vuetify/styles"],
  },
  {
    name: "transformEdi",
    head: "b".repeat(40),
    parser: "VUE_SCRIPT_IMPORT_DECLARATIONS_V1",
    compilerVersion: "3.5.44",
    valueModules: [],
    typeModules: [],
    styleModules: [],
  },
];
