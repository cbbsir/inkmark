import { create } from "zustand";
import type {
  AppSettings,
  DocumentTab,
  EditorMode,
  FileTreeNode,
  SearchMatch,
  SidebarView,
} from "../types";
import { DEFAULT_SETTINGS } from "../types";
import {
  getFileNameFromPath,
  WELCOME_MARKDOWN,
} from "../lib/markdown";
import {
  createDirectory,
  createFile,
  deletePath,
  isTauriRuntime,
  listCustomThemes,
  listWorkspaceTree,
  loadSettings,
  pickMarkdownFile,
  pickSaveMarkdownPath,
  pickWorkspaceFolder,
  readCustomTheme,
  readMarkdownFile,
  renamePath,
  saveSettings,
  searchWorkspace,
  setWindowTitle,
  watchFile,
  watchWorkspace,
  writeMarkdownFile,
} from "../lib/tauri";

let tabCounter = 1;
function nextTabId(): string {
  tabCounter += 1;
  return `tab-${Date.now()}-${tabCounter}`;
}

export interface ToastMessage {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface AppState {
  // Tabs
  tabs: DocumentTab[];
  activeTabId: string;

  // Workspace
  workspacePath: string | null;
  fileTree: FileTreeNode[];
  expandedDirs: Record<string, boolean>;

  // Global Search
  searchQuery: string;
  searchCaseSensitive: boolean;
  searchResults: SearchMatch[];
  isSearching: boolean;

  // UI & Modes
  sidebarOpen: boolean;
  sidebarView: SidebarView;
  sidebarWidth: number;
  editorMode: EditorMode;
  findBarOpen: boolean;
  findReplaceExpanded: boolean;
  settingsOpen: boolean;
  quickOpenVisible: boolean;
  confirmDialog: ConfirmDialogState | null;
  activeHeadingIndex: number;
  pendingJumpHeadingIndex: number | null;
  pendingJumpLine: number | null;

  // Settings & Themes
  settings: AppSettings;
  customThemes: string[];
  customThemeCss: string;

  // Save indicator & toast
  saveStatus: "idle" | "saving" | "saved" | "error";
  toast: ToastMessage | null;

  // Actions
  initApp: () => Promise<void>;
  showToast: (text: string, kind?: ToastMessage["kind"]) => void;

  // Tab Actions
  newTab: (initialContent?: string, title?: string) => void;
  openFileByPath: (path: string, jumpLine?: number) => Promise<void>;
  openFileDialog: () => Promise<void>;
  setActiveTab: (id: string) => void;
  closeTab: (id: string, force?: boolean) => void;
  closeOtherTabs: (keepId: string) => void;
  closeTabsToRight: (id: string) => void;
  updateTabContent: (id: string, content: string, markDirty?: boolean) => void;
  saveTab: (id?: string) => Promise<boolean>;
  saveTabAs: (id?: string) => Promise<boolean>;

  // External change handling
  handleExternalFileChange: (path: string, kind: "modified" | "removed") => Promise<void>;
  resolveConflictReload: (id: string) => void;
  resolveConflictKeepLocal: (id: string) => void;
  resolveConflictSaveAs: (id: string) => Promise<void>;

  // Workspace Actions
  openFolderByPath: (root: string) => Promise<void>;
  openFolderDialog: () => Promise<void>;
  refreshFileTree: () => Promise<void>;
  toggleDirExpanded: (dirPath: string) => void;
  createWorkspaceFile: (parentDir: string, name: string) => Promise<void>;
  createWorkspaceFolder: (parentDir: string, name: string) => Promise<void>;
  renameWorkspaceItem: (oldPath: string, newPath: string) => Promise<void>;
  deleteWorkspaceItem: (targetPath: string) => Promise<void>;

  // Search Actions
  runWorkspaceSearch: (query: string, caseSensitive?: boolean) => Promise<void>;

  // UI Actions
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarView: (view: SidebarView) => void;
  setSidebarWidth: (width: number) => void;
  setEditorMode: (mode: EditorMode) => void;
  toggleEditorMode: () => void;
  openFindBar: (withReplace?: boolean) => void;
  closeFindBar: () => void;
  setSettingsOpen: (open: boolean) => void;
  setQuickOpenVisible: (open: boolean) => void;
  openConfirmDialog: (dialog: ConfirmDialogState) => void;
  closeConfirmDialog: () => void;
  setActiveHeadingIndex: (idx: number) => void;
  requestJumpToHeading: (idx: number) => void;
  clearPendingJump: () => void;

  // Settings & Themes
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  setTheme: (themeId: string) => Promise<void>;
  refreshCustomThemes: () => Promise<void>;
}

const initialWelcomeTab: DocumentTab = {
  id: "tab-welcome",
  path: null,
  title: "欢迎使用.md",
  content: WELCOME_MARKDOWN,
  savedContent: WELCOME_MARKDOWN,
  dirty: false,
  modifiedMs: Date.now(),
  externalConflict: null,
  revision: 1,
};

function pushRecent(list: string[], value: string, max = 10): string[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, max);
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  tabs: [initialWelcomeTab],
  activeTabId: initialWelcomeTab.id,

  workspacePath: null,
  fileTree: [],
  expandedDirs: {},

  searchQuery: "",
  searchCaseSensitive: false,
  searchResults: [],
  isSearching: false,

  sidebarOpen: true,
  sidebarView: "outline",
  sidebarWidth: 256,
  editorMode: "wysiwyg",
  findBarOpen: false,
  findReplaceExpanded: false,
  settingsOpen: false,
  quickOpenVisible: false,
  confirmDialog: null,
  activeHeadingIndex: 0,
  pendingJumpHeadingIndex: null,
  pendingJumpLine: null,

  settings: { ...DEFAULT_SETTINGS },
  customThemes: [],
  customThemeCss: "",

  saveStatus: "idle",
  toast: null,

  showToast: (text, kind = "info") => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), text, kind } });
    toastTimer = setTimeout(() => {
      set({ toast: null });
    }, 2600);
  },

  initApp: async () => {
    try {
      const loaded = await loadSettings();
      const merged = { ...DEFAULT_SETTINGS, ...loaded };
      const customThemes = await listCustomThemes();
      set({ settings: merged, customThemes });
      await get().setTheme(merged.theme);

      if (!isTauriRuntime()) {
        // Pre-populate demo workspace in browser preview mode
        const tree = await listWorkspaceTree("/demo");
        set({
          workspacePath: "/demo",
          fileTree: tree,
          expandedDirs: { "/demo/指南": true },
        });
      }
    } catch (err) {
      console.error("Failed initializing MdEditor settings:", err);
    }
  },

  newTab: (initialContent = "", title = "未命名.md") => {
    const id = nextTabId();
    const tab: DocumentTab = {
      id,
      path: null,
      title,
      content: initialContent,
      savedContent: initialContent,
      dirty: false,
      modifiedMs: Date.now(),
      externalConflict: null,
      revision: 1,
    };
    set((s) => ({
      tabs: [...s.tabs, tab],
      activeTabId: id,
    }));
    void setWindowTitle(`${title} — MdEditor`);
  },

  openFileByPath: async (filePath, jumpLine) => {
    const existing = get().tabs.find((t) => t.path === filePath);
    if (existing) {
      set({
        activeTabId: existing.id,
        pendingJumpLine: jumpLine ?? null,
      });
      void setWindowTitle(`${existing.title} — MdEditor`);
      return;
    }

    try {
      const data = await readMarkdownFile(filePath);
      const title = getFileNameFromPath(filePath);
      const newTabObj: DocumentTab = {
        id: nextTabId(),
        path: filePath,
        title,
        content: data.content,
        savedContent: data.content,
        dirty: false,
        modifiedMs: data.modifiedMs,
        externalConflict: null,
        revision: 1,
      };

      set((s) => {
        // Replace pristine initial welcome tab when opening first real file
        const shouldReplaceWelcome =
          s.tabs.length === 1 &&
          s.tabs[0].id === "tab-welcome" &&
          !s.tabs[0].dirty &&
          s.tabs[0].path === null;
        const tabs = shouldReplaceWelcome ? [newTabObj] : [...s.tabs, newTabObj];
        return {
          tabs,
          activeTabId: newTabObj.id,
          pendingJumpLine: jumpLine ?? null,
        };
      });

      void watchFile(filePath);
      void setWindowTitle(`${title} — MdEditor`);
      const nextRecent = pushRecent(get().settings.recentFiles, filePath);
      void get().updateSettings({ recentFiles: nextRecent });
    } catch (err) {
      get().showToast(`无法打开文件: ${String(err)}`, "error");
    }
  },

  openFileDialog: async () => {
    const path = await pickMarkdownFile();
    if (path) {
      await get().openFileByPath(path);
    }
  },

  setActiveTab: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    set({ activeTabId: id, activeHeadingIndex: 0 });
    void setWindowTitle(`${tab.title}${tab.dirty ? " •" : ""} — MdEditor`);
  },

  closeTab: (id, force = false) => {
    const state = get();
    const target = state.tabs.find((t) => t.id === id);
    if (!target) return;

    if (target.dirty && !force) {
      get().openConfirmDialog({
        title: "关闭未保存的文档",
        message: `「${target.title}」有未保存的更改，确定要放弃更改并关闭吗？`,
        confirmLabel: "放弃并关闭",
        cancelLabel: "取消",
        danger: true,
        onConfirm: () => {
          get().closeTab(id, true);
        },
      });
      return;
    }

    const remaining = state.tabs.filter((t) => t.id !== id);
    if (remaining.length === 0) {
      const fresh: DocumentTab = {
        id: nextTabId(),
        path: null,
        title: "未命名.md",
        content: "",
        savedContent: "",
        dirty: false,
        modifiedMs: Date.now(),
        externalConflict: null,
        revision: 1,
      };
      set({ tabs: [fresh], activeTabId: fresh.id });
      void setWindowTitle("未命名.md — MdEditor");
      return;
    }

    let nextActive = state.activeTabId;
    if (state.activeTabId === id) {
      const closedIdx = state.tabs.findIndex((t) => t.id === id);
      const fallback = remaining[Math.max(0, closedIdx - 1)] ?? remaining[0];
      nextActive = fallback.id;
    }
    const nextTab = remaining.find((t) => t.id === nextActive);
    set({ tabs: remaining, activeTabId: nextActive });
    if (nextTab) {
      void setWindowTitle(`${nextTab.title}${nextTab.dirty ? " •" : ""} — MdEditor`);
    }
  },

  closeOtherTabs: (keepId) => {
    const state = get();
    const keepTab = state.tabs.find((t) => t.id === keepId);
    if (!keepTab) return;

    const toClose = state.tabs.filter((t) => t.id !== keepId);
    if (toClose.length === 0) return;

    const executeClose = () => {
      set({ tabs: [keepTab], activeTabId: keepTab.id });
      void setWindowTitle(`${keepTab.title}${keepTab.dirty ? " •" : ""} — MdEditor`);
    };

    const dirtyTabs = toClose.filter((t) => t.dirty);
    if (dirtyTabs.length > 0) {
      get().openConfirmDialog({
        title: "关闭其他标签页",
        message: `有 ${dirtyTabs.length} 个标签页包含未保存的更改（${dirtyTabs
          .map((t) => `「${t.title}」`)
          .join("、")}），确定要放弃更改并关闭吗？`,
        confirmLabel: "放弃并关闭",
        cancelLabel: "取消",
        danger: true,
        onConfirm: executeClose,
      });
      return;
    }

    executeClose();
  },

  closeTabsToRight: (id) => {
    const state = get();
    const idx = state.tabs.findIndex((t) => t.id === id);
    if (idx < 0 || idx >= state.tabs.length - 1) return;

    const kept = state.tabs.slice(0, idx + 1);
    const toClose = state.tabs.slice(idx + 1);

    const executeClose = () => {
      const activeStillKept = kept.some((t) => t.id === state.activeTabId);
      const nextActive = activeStillKept ? state.activeTabId : kept[kept.length - 1].id;
      const nextTab = kept.find((t) => t.id === nextActive);
      set({ tabs: kept, activeTabId: nextActive });
      if (nextTab) {
        void setWindowTitle(`${nextTab.title}${nextTab.dirty ? " •" : ""} — MdEditor`);
      }
    };

    const dirtyTabs = toClose.filter((t) => t.dirty);
    if (dirtyTabs.length > 0) {
      get().openConfirmDialog({
        title: "关闭右侧标签页",
        message: `右侧有 ${dirtyTabs.length} 个标签页包含未保存的更改（${dirtyTabs
          .map((t) => `「${t.title}」`)
          .join("、")}），确定要放弃更改并关闭吗？`,
        confirmLabel: "放弃并关闭",
        cancelLabel: "取消",
        danger: true,
        onConfirm: executeClose,
      });
      return;
    }

    executeClose();
  },

  updateTabContent: (id, content, markDirty = true) => {
    set((s) => ({
      tabs: s.tabs.map((tab) => {
        if (tab.id !== id) return tab;
        if (tab.content === content) return tab;
        const dirty = markDirty ? content !== tab.savedContent : tab.dirty;
        return { ...tab, content, dirty };
      }),
    }));
  },

  saveTab: async (id) => {
    const targetId = id ?? get().activeTabId;
    const tab = get().tabs.find((t) => t.id === targetId);
    if (!tab) return false;

    if (!tab.path) {
      return get().saveTabAs(targetId);
    }

    try {
      set({ saveStatus: "saving" });
      const modifiedMs = await writeMarkdownFile(tab.path, tab.content);
      set((s) => ({
        saveStatus: "saved",
        tabs: s.tabs.map((t) =>
          t.id === targetId
            ? {
                ...t,
                savedContent: t.content,
                dirty: false,
                modifiedMs,
                externalConflict: null,
              }
            : t
        ),
      }));
      void setWindowTitle(`${tab.title} — MdEditor`);
      return true;
    } catch (err) {
      set({ saveStatus: "error" });
      get().showToast(`保存失败: ${String(err)}`, "error");
      return false;
    }
  },

  saveTabAs: async (id) => {
    const targetId = id ?? get().activeTabId;
    const tab = get().tabs.find((t) => t.id === targetId);
    if (!tab) return false;

    const chosen = await pickSaveMarkdownPath(tab.path ?? tab.title);
    if (!chosen) return false;

    try {
      set({ saveStatus: "saving" });
      const modifiedMs = await writeMarkdownFile(chosen, tab.content);
      const title = getFileNameFromPath(chosen);
      set((s) => ({
        saveStatus: "saved",
        tabs: s.tabs.map((t) =>
          t.id === targetId
            ? {
                ...t,
                path: chosen,
                title,
                savedContent: t.content,
                dirty: false,
                modifiedMs,
                externalConflict: null,
              }
            : t
        ),
      }));
      void watchFile(chosen);
      void setWindowTitle(`${title} — MdEditor`);
      const nextRecent = pushRecent(get().settings.recentFiles, chosen);
      void get().updateSettings({ recentFiles: nextRecent });
      if (get().workspacePath) {
        void get().refreshFileTree();
      }
      get().showToast(`已保存至 ${title}`, "success");
      return true;
    } catch (err) {
      set({ saveStatus: "error" });
      get().showToast(`另存为失败: ${String(err)}`, "error");
      return false;
    }
  },

  handleExternalFileChange: async (filePath, kind) => {
    const tab = get().tabs.find((t) => t.path === filePath);
    if (!tab) return;

    if (kind === "removed") {
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                dirty: true,
                externalConflict: { diskContent: "", kind: "removed" },
              }
            : t
        ),
      }));
      return;
    }

    try {
      const disk = await readMarkdownFile(filePath);
      if (disk.content === tab.content) {
        // Identical content — nothing to update
        return;
      }

      if (!tab.dirty) {
        // Clean local buffer: silently hot-reload disk content
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  content: disk.content,
                  savedContent: disk.content,
                  modifiedMs: disk.modifiedMs,
                  dirty: false,
                  externalConflict: null,
                  revision: t.revision + 1,
                }
              : t
          ),
        }));
        get().showToast(`检测到外部变更，已自动刷新 ${tab.title}`, "info");
      } else {
        // Local unsaved changes conflict with disk edits
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  externalConflict: { diskContent: disk.content, kind: "modified" },
                }
              : t
          ),
        }));
      }
    } catch {
      // Ignore transient read race while external tool writes
    }
  },

  resolveConflictReload: (id) => {
    set((s) => ({
      tabs: s.tabs.map((t) => {
        if (t.id !== id || !t.externalConflict) return t;
        return {
          ...t,
          content: t.externalConflict.diskContent,
          savedContent: t.externalConflict.diskContent,
          dirty: false,
          externalConflict: null,
          revision: t.revision + 1,
        };
      }),
    }));
  },

  resolveConflictKeepLocal: (id) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === id ? { ...t, dirty: true, externalConflict: null } : t
      ),
    }));
  },

  resolveConflictSaveAs: async (id) => {
    await get().saveTabAs(id);
  },

  openFolderByPath: async (root) => {
    try {
      const tree = await listWorkspaceTree(root);
      set({
        workspacePath: root,
        fileTree: tree,
        sidebarOpen: true,
        sidebarView: "files",
      });
      void watchWorkspace(root);
      const nextRecent = pushRecent(get().settings.recentFolders, root);
      void get().updateSettings({ recentFolders: nextRecent });
    } catch (err) {
      get().showToast(`无法打开文件夹: ${String(err)}`, "error");
    }
  },

  openFolderDialog: async () => {
    const folder = await pickWorkspaceFolder();
    if (folder) {
      await get().openFolderByPath(folder);
    }
  },

  refreshFileTree: async () => {
    const ws = get().workspacePath;
    if (!ws) return;
    try {
      const tree = await listWorkspaceTree(ws);
      set({ fileTree: tree });
    } catch {
      // Ignore temporary refresh failures
    }
  },

  toggleDirExpanded: (dirPath) => {
    set((s) => ({
      expandedDirs: {
        ...s.expandedDirs,
        [dirPath]: !s.expandedDirs[dirPath],
      },
    }));
  },

  createWorkspaceFile: async (parentDir, name) => {
    const fileName = name.endsWith(".md") ? name : `${name}.md`;
    const fullPath = `${parentDir.replace(/\/$/, "")}/${fileName}`;
    try {
      await createFile(fullPath, `# ${fileName.replace(/\.md$/, "")}\n\n`);
      await get().refreshFileTree();
      await get().openFileByPath(fullPath);
    } catch (err) {
      get().showToast(`新建文件失败: ${String(err)}`, "error");
    }
  },

  createWorkspaceFolder: async (parentDir, name) => {
    const fullPath = `${parentDir.replace(/\/$/, "")}/${name}`;
    try {
      await createDirectory(fullPath);
      await get().refreshFileTree();
      set((s) => ({
        expandedDirs: { ...s.expandedDirs, [parentDir]: true, [fullPath]: true },
      }));
    } catch (err) {
      get().showToast(`新建文件夹失败: ${String(err)}`, "error");
    }
  },

  renameWorkspaceItem: async (oldPath, newPath) => {
    try {
      await renamePath(oldPath, newPath);
      // Update any open tabs whose path matches or sits inside renamed dir
      set((s) => ({
        tabs: s.tabs.map((t) => {
          if (t.path === oldPath) {
            return { ...t, path: newPath, title: getFileNameFromPath(newPath) };
          }
          if (t.path && t.path.startsWith(`${oldPath}/`)) {
            const updated = `${newPath}${t.path.slice(oldPath.length)}`;
            return { ...t, path: updated, title: getFileNameFromPath(updated) };
          }
          return t;
        }),
      }));
      await get().refreshFileTree();
    } catch (err) {
      get().showToast(`重命名失败: ${String(err)}`, "error");
    }
  },

  deleteWorkspaceItem: async (targetPath) => {
    try {
      await deletePath(targetPath);
      await get().refreshFileTree();
      get().showToast("已删除", "info");
    } catch (err) {
      get().showToast(`删除失败: ${String(err)}`, "error");
    }
  },

  runWorkspaceSearch: async (query, caseSensitive) => {
    const ws = get().workspacePath;
    const cs = caseSensitive ?? get().searchCaseSensitive;
    set({ searchQuery: query, searchCaseSensitive: cs });
    if (!ws || !query.trim()) {
      set({ searchResults: [], isSearching: false });
      return;
    }
    set({ isSearching: true });
    try {
      const results = await searchWorkspace(ws, query, cs);
      set({ searchResults: results, isSearching: false });
    } catch {
      set({ searchResults: [], isSearching: false });
    }
  },

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarView: (view) => set({ sidebarView: view, sidebarOpen: true }),
  setSidebarWidth: (width) => set({ sidebarWidth: Math.min(460, Math.max(190, width)) }),
  setEditorMode: (mode) => set({ editorMode: mode }),
  toggleEditorMode: () =>
    set((s) => ({ editorMode: s.editorMode === "wysiwyg" ? "source" : "wysiwyg" })),
  openFindBar: (withReplace = false) =>
    set({ findBarOpen: true, findReplaceExpanded: withReplace }),
  closeFindBar: () => set({ findBarOpen: false }),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  setQuickOpenVisible: (open) => set({ quickOpenVisible: open }),
  openConfirmDialog: (dialog) => set({ confirmDialog: dialog }),
  closeConfirmDialog: () => set({ confirmDialog: null }),
  setActiveHeadingIndex: (idx) => set({ activeHeadingIndex: idx }),
  requestJumpToHeading: (idx) => set({ pendingJumpHeadingIndex: idx }),
  clearPendingJump: () => set({ pendingJumpHeadingIndex: null, pendingJumpLine: null }),

  updateSettings: async (partial) => {
    const next = { ...get().settings, ...partial };
    set({ settings: next });
    try {
      await saveSettings(next);
    } catch {
      // Non-fatal in test/preview environments
    }
  },

  setTheme: async (themeId) => {
    let customCss = "";
    const isBuiltin = ["github", "night", "newsprint"].includes(themeId);
    if (!isBuiltin) {
      try {
        customCss = await readCustomTheme(themeId);
      } catch {
        themeId = "github";
      }
    }
    set({ customThemeCss: customCss });
    document.documentElement.setAttribute("data-theme", isBuiltin ? themeId : "github");
    await get().updateSettings({ theme: themeId });
  },

  refreshCustomThemes: async () => {
    try {
      const customThemes = await listCustomThemes();
      set({ customThemes });
    } catch {
      // Ignore
    }
  },
}));
