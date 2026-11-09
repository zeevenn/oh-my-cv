import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const load = (path, context = {}) => {
  const exports = {};
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }
  );
  runInNewContext(outputText, { exports, ...context });
  return exports;
};
const versions = load("../src/composables/constant/variables/versions.ts");
const constants = {
  VERSION: {
    CURRENT: "v1",
    EMPTY_FALLBACK: "v0",
    REQUIRED_DATA_TYPES: versions.REQUIRED_DATA_TYPES,
    isVersionValid: (version) => ["v0", "v1"].includes(version)
  }
};
const styles = { splitLists: true };
const { IsValid, setResume } = load("../src/utils/storage/utils.ts", {
  require: (specifier) => {
    if (specifier === "localforage") return {};
    if (specifier === "@renovamen/utils") {
      return {
        arrayify: (value) => (Array.isArray(value) ? value : [value]),
        isInteger: (value) => /^\d+$/.test(String(value)),
        isObject: (value) => value !== null && typeof value === "object"
      };
    }
    throw new Error(`Unexpected dependency: ${specifier}`);
  },
  useConstant: () => constants,
  useStyleStore: () => ({
    setStyle: async (key, value) => {
      styles[key] = value;
    }
  }),
  useDataStore: () => ({ setData: () => {} })
});

test("switching to an older resume resets list splitting", async () => {
  await setResume({ styles: { splitLists: true } });
  assert.equal(styles.splitLists, true);
  await setResume({ styles: { fontSize: 15 } });
  assert.equal(styles.splitLists, false);
  assert.equal(styles.fontSize, 15);
});

test("imports accept old resumes and boolean splitting settings", () => {
  const resume = {
    name: "Resume",
    markdown: "",
    css: "",
    updated_at: "1",
    created_at: "1",
    styles: {
      paper: "A4",
      themeColor: "#377bb5",
      fontSize: 15,
      lineHeight: 1.3,
      marginH: 45,
      marginV: 50,
      paragraphSpace: 5
    }
  };
  for (const version of ["v0", "v1"]) {
    assert.equal(IsValid.importedData({ 1: resume }, version), true);
    for (const value of [true, false]) {
      assert.equal(
        IsValid.importedData(
          { 1: { ...resume, styles: { ...resume.styles, splitLists: value } } },
          version
        ),
        true
      );
    }
    assert.equal(
      IsValid.importedData(
        { 1: { ...resume, styles: { ...resume.styles, splitLists: "true" } } },
        version
      ),
      false
    );
  }
});
