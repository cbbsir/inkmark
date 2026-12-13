import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "./useAppStore";
import { writeMarkdownFile } from "../lib/tauri";

describe("useAppStore tab & external conflict lifecycle", () => {
  beforeEach(() => {
    useAppStore.setState({
      tabs: [
        {
          id: "tab-welcome",
          path: null,
          title: "欢迎使用.md",
          content: "# Welcome",
          savedContent: "# Welcome",
          dirty: false,
          modifiedMs: 1,
          externalConflict: null,
          revision: 1,
        },
      ],
      activeTabId: "tab-welcome",
      editorMode: "wysiwyg",
    });
  });

  it("deduplicates already opened files and keeps pristine open non-dirty", async () => {
    await useAppStore.getState().openFileByPath("/demo/开发笔记.md");
    const state1 = useAppStore.getState();
    expect(state1.tabs).toHaveLength(1);
    expect(state1.tabs[0].path).toBe("/demo/开发笔记.md");
    expect(state1.tabs[0].dirty).toBe(false);

    // Opening same path again must not duplicate tab
    await useAppStore.getState().openFileByPath("/demo/开发笔记.md");
    expect(useAppStore.getState().tabs).toHaveLength(1);
  });

  it("auto-reloads external disk changes when local buffer is clean", async () => {
    await useAppStore.getState().openFileByPath("/demo/开发笔记.md");
    const tabId = useAppStore.getState().tabs[0].id;
    const revBefore = useAppStore.getState().tabs[0].revision;

    await writeMarkdownFile("/demo/开发笔记.md", "# 外部已更新");
    await useAppStore.getState().handleExternalFileChange("/demo/开发笔记.md", "modified");

    const updated = useAppStore.getState().tabs.find((t) => t.id === tabId)!;
    expect(updated.content).toBe("# 外部已更新");
    expect(updated.dirty).toBe(false);
    expect(updated.externalConflict).toBeNull();
    expect(updated.revision).toBe(revBefore + 1);
  });

  it("surfaces conflict dialog when external disk change collides with unsaved local edit", async () => {
    await useAppStore.getState().openFileByPath("/demo/开发笔记.md");
    const tabId = useAppStore.getState().tabs[0].id;

    // Make unsaved local edit
    useAppStore.getState().updateTabContent(tabId, "# 我的本地草稿", true);
    expect(useAppStore.getState().tabs[0].dirty).toBe(true);

    // Simulate external edit on disk
    await writeMarkdownFile("/demo/开发笔记.md", "# 磁盘新版本");
    await useAppStore.getState().handleExternalFileChange("/demo/开发笔记.md", "modified");

    const conflicted = useAppStore.getState().tabs.find((t) => t.id === tabId)!;
    expect(conflicted.content).toBe("# 我的本地草稿");
    expect(conflicted.externalConflict).toEqual({
      diskContent: "# 磁盘新版本",
      kind: "modified",
    });

    // Resolving with reload replaces content and clears dirty
    useAppStore.getState().resolveConflictReload(tabId);
    const reloaded = useAppStore.getState().tabs.find((t) => t.id === tabId)!;
    expect(reloaded.content).toBe("# 磁盘新版本");
    expect(reloaded.dirty).toBe(false);
    expect(reloaded.externalConflict).toBeNull();
  });

  it("toggles between wysiwyg and source mode cleanly", () => {
    expect(useAppStore.getState().editorMode).toBe("wysiwyg");
    useAppStore.getState().toggleEditorMode();
    expect(useAppStore.getState().editorMode).toBe("source");
    useAppStore.getState().toggleEditorMode();
    expect(useAppStore.getState().editorMode).toBe("wysiwyg");
  });
});
