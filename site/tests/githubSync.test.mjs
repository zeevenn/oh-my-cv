import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { mergeDigIn } from "node-diff3";

const resume = (id, name = `Resume ${id}`) => ({
  name,
  markdown: `# ${name}`,
  css: "",
  styles: {},
  created_at: String(id),
  updated_at: String(id)
});

const createHarness = (initialResumes = { 1: resume(1), 2: resume(2) }) => {
  let currentTime = 1_700_000_000_000;
  const nextTime = () => {
    currentTime += 1000;
    return currentTime;
  };

  let localStorageData = structuredClone(initialResumes);
  const listeners = new Set();
  const kv = new Map();

  const initialDoc = {
    schema: 1,
    app: "oh-my-cv",
    storageVersion: "v1",
    updated_at: "1000",
    device_id: "device-a",
    data: structuredClone(initialResumes),
    deleted: {}
  };

  let remoteGist = {
    id: "gist-1",
    html_url: "https://gist.github.com/user/gist-1",
    description: "Oh My CV encrypted-ready sync data",
    files: {
      "ohmycv-sync.json": {
        filename: "ohmycv-sync.json",
        content: JSON.stringify(initialDoc, null, 2),
        truncated: false
      }
    }
  };

  kv.set("ohmycv_github_sync", {
    provider: "github",
    token: "test-token",
    gistId: remoteGist.id,
    gistUrl: remoteGist.html_url,
    user: { login: "tester" },
    deviceId: "device-a",
    deleted: {},
    conflicts: [],
    localUpdatedAt: initialDoc.updated_at,
    lastSyncedDocumentUpdatedAt: initialDoc.updated_at,
    baseDocument: structuredClone(initialDoc),
    lastSyncedAt: initialDoc.updated_at
  });

  const localForage = {
    getItem: async (key) => structuredClone(kv.get(key) ?? null),
    setItem: async (key, value) => {
      kv.set(key, structuredClone(value));
    },
    removeItem: async (key) => {
      kv.delete(key);
    }
  };

  const storageService = {
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getStorageData: async () => structuredClone(localStorageData),
    replaceStorageData: async (data) => {
      localStorageData = structuredClone(data);
    },
    deleteResume: async (id) => {
      const deleted = localStorageData[String(id)];
      delete localStorageData[String(id)];
      for (const listener of listeners) {
        await listener({ type: "delete", resume: { id, ...deleted } });
      }
    }
  };

  const syncStoreState = {
    status: "idle",
    error: "",
    conflicts: [],
    initialized: false
  };

  const useSyncStore = () => ({
    reset: () => {
      syncStoreState.status = "idle";
      syncStoreState.conflicts = [];
    },
    setConnected: () => {
      syncStoreState.status = "connected";
    },
    setSync: (key, value) => {
      syncStoreState[key] = value;
    }
  });

  const gistClientStub = {
    GithubDeviceFlowClient: class {},
    GithubGistClient: class {
      async getGist() {
        return structuredClone(remoteGist);
      }
      async updateGist(_id, payload) {
        const nextFiles = { ...remoteGist.files };
        for (const [name, file] of Object.entries(payload.files)) {
          if (file === null) {
            delete nextFiles[name];
          } else {
            nextFiles[name] = {
              filename: name,
              content: file.content,
              truncated: false
            };
          }
        }
        remoteGist = { ...remoteGist, files: nextFiles };
        return structuredClone(remoteGist);
      }
    },
    readGistFile: async (file) => file?.content ?? null
  };

  const modules = new Map();
  const loadSyncModule = (name) => {
    if (modules.has(name)) return modules.get(name);
    const exports = {};
    modules.set(name, exports);

    const source = readFileSync(
      new URL(`../src/utils/sync/${name}.ts`, import.meta.url),
      "utf8"
    ).replaceAll("import.meta.dev", "false");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    });

    const FakeDate = class extends Date {
      static now() {
        return nextTime();
      }
    };

    runInNewContext(outputText, {
      exports,
      Date: FakeDate,
      window: {
        setTimeout: () => 1,
        clearTimeout: () => {}
      },
      require: (specifier) => {
        if (specifier === "localforage") return localForage;
        if (specifier === "node-diff3") return { mergeDigIn };
        if (specifier === "@renovamen/utils") {
          return { isClient: true, copy: structuredClone };
        }
        if (specifier === "~/utils/storage") return { storageService };
        if (specifier === "~/utils/storage/utils") return { setResume: async () => {} };
        if (specifier === "./github") return gistClientStub;
        if (specifier.startsWith("./")) return loadSyncModule(specifier.slice(2));
        throw new Error(`Unexpected dependency: ${specifier}`);
      },
      useConstant: () => ({ VERSION: { CURRENT: "v1" } }),
      useSyncStore,
      useDataStore: () => ({ data: { resumeId: null } }),
      useRuntimeConfig: () => ({ public: {} }),
      refreshNuxtData: async () => {},
      console
    });

    return exports;
  };

  const { GithubSyncService } = loadSyncModule("index");
  const service = new GithubSyncService();

  return {
    service,
    storageService,
    getLocalData: () => structuredClone(localStorageData),
    getRemoteDoc: () => JSON.parse(remoteGist.files["ohmycv-sync.json"].content),
    getStoredState: () => structuredClone(kv.get("ohmycv_github_sync"))
  };
};

test("deleting a resume after sync does not mutate baseDocument or restore the resume", async () => {
  const { service, storageService, getLocalData, getRemoteDoc, getStoredState } =
    createHarness();

  await service.init();

  await storageService.deleteResume(2);
  await service.syncNow();

  assert.equal(getLocalData()["2"], undefined);
  assert.ok(getLocalData()["1"]);

  const remoteDoc = getRemoteDoc();
  assert.equal(remoteDoc.data["2"], undefined);
  assert.ok(remoteDoc.deleted["2"]);

  // Deleting another resume after the previous sync must also stay deleted.
  await storageService.deleteResume(1);
  await service.syncNow();

  assert.equal(getLocalData()["1"], undefined);
  assert.equal(getRemoteDoc().data["1"], undefined);
  assert.ok(getRemoteDoc().deleted["1"]);

  const storedState = getStoredState();
  assert.notEqual(storedState.deleted, storedState.baseDocument.deleted);
});

test("deleting a resume after resolving conflicts does not restore the resume", async () => {
  const { service, storageService, getLocalData, getRemoteDoc } = createHarness();

  await service.init();

  // Simulate a conflict resolved with local version, which resets state.deleted and state.baseDocument.
  const state = await service._loadState();
  state.conflicts = [
    {
      id: "1",
      reason: "both_changed",
      createdAt: "2000",
      base: { status: "missing" },
      local: { status: "missing" },
      remote: { status: "missing" }
    }
  ];
  await service.resolveConflicts("local");

  await storageService.deleteResume(2);
  await service.syncNow();

  assert.equal(getLocalData()["2"], undefined);
  assert.equal(getRemoteDoc().data["2"], undefined);
  assert.ok(getRemoteDoc().deleted["2"]);
});
