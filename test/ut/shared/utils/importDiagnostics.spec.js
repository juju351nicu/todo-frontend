import { describe, expect, it } from "vitest";
import { normalizeImportDiagnostics } from "@/shared/utils/importDiagnostics";
import { savedImportDiagnosticsFixture } from "../../../fixtures/importDiagnostics";

describe("計測に保存された静的import宣言", () => {
  it("明示した0件を保持し、元の配列を後から変更しても投影を変えない", () => {
    const input = savedImportDiagnosticsFixture();
    const result = normalizeImportDiagnostics(input);
    expect(result).toEqual(input);
    input[0].valueModules.length = 0;
    expect(result[0].valueModules).toEqual(["vuetify/lib/composables/theme.js"]);
    expect(result[1].valueModules).toEqual([]);
  });
  it.each([undefined, null, [], [{}], [null, {}]])(
    "欠落・不完全な情報を0件にしない: %s",
    (input) => {
      expect(normalizeImportDiagnostics(input)).toBeNull();
    }
  );
  it.each([
    (value) => {
      value[0].parser = "UNKNOWN";
    },
    (value) => {
      value[0].compilerVersion = "file:///private";
    },
    (value) => {
      value[0].head = "abc";
    },
    (value) => {
      value[0].head = "a".repeat(40) + "\n";
    },
    (value) => {
      value[0].compilerVersion = "3.5.44\r";
    },
    (value) => {
      value[1].name = value[0].name;
    },
    (value) => {
      value[0].name = "unknown";
    },
    (value) => {
      value[0].valueModules = null;
    },
    (value) => {
      value[0].valueModules = ["vuetify", "vuetify"];
    },
    (value) => {
      value[0].valueModules = Array.from({ length: 65 }, (_, index) => `vuetify/${index}`);
    },
    (value) => {
      value[0].valueModules = ["vuetify/../private"];
    },
    (value) => {
      value[0].valueModules = ["vuetify/with\nnewline"];
    },
    (value) => {
      value[0].valueModules = ["vuetify/module\u2028"];
    },
    (value) => {
      value[0].valueModules = ["https://example.invalid/private"];
    },
    (value) => {
      value[0].valueModules = ["vuetify/styles"];
    },
    (value) => {
      value[0].styleModules = ["vuetify/lib/composables/form.js"];
    },
  ])("不正な型・上限・出所・分類を補正せず未記録にする", (change) => {
    const input = savedImportDiagnosticsFixture();
    change(input);
    expect(normalizeImportDiagnostics(input)).toBeNull();
  });
});
