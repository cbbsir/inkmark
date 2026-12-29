import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, FolderOpen, FileCode, Copy, Printer, Search } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { useAppStore } from "./store/useAppStore";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { TabBar } from "./components/TabBar";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { ConflictDialog } from "./components/ConflictDialog";
import { ConfirmModal } from "./components/ConfirmModal";
import { QuickOpenModal } from "./components/QuickOpenModal";
import { SettingsModal } from "./components/SettingsModal";
import {
  EditorContainer,
  type EditorContainerHandle,
} from "./components/Editor/EditorContainer";
import type { FormatAction } from "./components/Editor/MilkdownEditor";
import {
  getInitialFiles,
  getThemesFolderPath,
  isTauriRuntime,
  listenEvent,
  openInSystemFileManager,
} from "./lib/tauri";
import {
  copyDocumentAsRichText,
  exportDocumentAsHtml,
  exportDocumentAsPdf,
} from "./lib/export";

const MARKDOWN_RE = /\.(md|markdown|mdown|mkd)$/i;

function isMacTauriRuntime(): boolean {
  if (!isTauriRuntime() || typeof navigator === "undefined") return false;
  return /Mac|Macintosh/i.test(navigator.platform || navigator.userAgent);
}

const AppInner: React.FC = () => {
  const initApp = useAppStore((s) => s.initApp);
  const newTab = useAppStore((s) => s.newTab);
  const openFileDialog = useAppStore((s) => s.openFileDialog);
  const openFileByPath = useAppStore((s) => s.openFileByPath);
  const openFolderDialog = useAppStore((s) => s.openFolderDialog);
  const saveTab = useAppStore((s) => s.saveTab);
  const saveTabAs = useAppStore((s) => s.saveTabAs);
  const closeTab = useAppStore((s) => s.closeTab);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setSidebarView = useAppStore((s) => s.setSidebarView);
  const toggleEditorMode = useAppStore((s) => s.toggleEditorMode);
  const openFindBar = useAppStore((s) => s.openFindBar);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const setQuickOpenVisible = useAppStore((s) => s.setQuickOpenVisible);
  const setTheme = useAppStore((s) => s.setTheme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const handleExternalFileChange = useAppStore((s) => s.handleExternalFileChange);
  const refreshFileTree = useAppStore((s) => s.refreshFileTree);
  const showToast = useAppStore((s) => s.showToast);

  const customThemeCss = useAppStore((s) => s.customThemeCss);
  const toast = useAppStore((s) => s.toast);

  const editorRef = useRef<EditorContainerHandle | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const macTauri = isMacTauriRuntime();

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  const handleExportHtml = useCallback(async () => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    const proseEl = editorRef.current?.getProseElement();
    if (!tab || !proseEl) {
      showToast("请先切换到所见即所得视图再导出 HTML", "info");
      return;
    }
    try {
      const ok = await exportDocumentAsHtml(
        tab.title,
        proseEl,
        tab.path,
        state.customThemeCss
      );
      if (ok) showToast("已导出独立 HTML 文件", "success");
    } catch (err) {
      showToast(`导出 HTML 失败: ${String(err)}`, "error");
    }
  }, [showToast]);

  const handleCopyRichText = useCallback(async () => {
    const proseEl = editorRef.current?.getProseElement();
    if (!proseEl) {
      showToast("请先切换到所见即所得视图再复制富文本", "info");
      return;
    }
    try {
      const ok = await copyDocumentAsRichText(proseEl);
      if (ok) showToast("已复制富文本到剪贴板", "success");
    } catch (err) {
      showToast(`复制富文本失败: ${String(err)}`, "error");
    }
  }, [showToast]);

  const handleMenuAction = useCallback(
    async (action: string) => {
      const state = useAppStore.getState();
      switch (action) {
        case "file_new":
          newTab();
          break;
        case "file_open":
          await openFileDialog();
          break;
        case "folder_open":
          await openFolderDialog();
          break;
        case "file_save":
          await saveTab();
          break;
        case "file_save_as":
          await saveTabAs();
          break;
        case "tab_close":
          closeTab(state.activeTabId);
          break;
        case "export_pdf":
          exportDocumentAsPdf();
          break;
        case "export_html":
          await handleExportHtml();
          break;
        case "copy_rich_text":
          await handleCopyRichText();
          break;
        case "edit_find":
          openFindBar(false);
          break;
        case "edit_replace":
          openFindBar(true);
          break;
        case "edit_global_search":
          setSidebarView("search");
          break;
        case "view_toggle_sidebar":
          toggleSidebar();
          break;
        case "view_sidebar_files":
          setSidebarView("files");
          break;
        case "view_sidebar_outline":
          setSidebarView("outline");
          break;
        case "view_toggle_source":
          toggleEditorMode();
          break;
        case "view_toggle_focus":
          await updateSettings({ focusMode: !state.settings.focusMode });
          break;
        case "view_toggle_typewriter":
          await updateSettings({ typewriterMode: !state.settings.typewriterMode });
          break;
        case "theme_github":
          await setTheme("github");
          break;
        case "theme_night":
          await setTheme("night");
          break;
        case "theme_newsprint":
          await setTheme("newsprint");
          break;
        case "open_themes_folder": {
          const dir = await getThemesFolderPath();
          if (dir) await openInSystemFileManager(dir);
          break;
        }
        case "open_settings":
          setSettingsOpen(true);
          break;
        case "quick_open":
          setQuickOpenVisible(!state.quickOpenVisible);
          break;
        default:
          if (action.startsWith("fmt_")) {
            editorRef.current?.execFormat(action as FormatAction);
          }
          break;
      }
    },
    [
      newTab,
      openFileDialog,
      openFolderDialog,
      saveTab,
      saveTabAs,
      closeTab,
      handleExportHtml,
      handleCopyRichText,
      openFindBar,
      setSidebarView,
      toggleSidebar,
      toggleEditorMode,
      updateSettings,
      setTheme,
      setSettingsOpen,
      setQuickOpenVisible,
    ]
  );

  // Initialize settings, themes, cold-start files, and Tauri event listeners
  useEffect(() => {
    void initApp().then(async () => {
      const startupFiles = await getInitialFiles();
      for (const filePath of startupFiles) {
        await openFileByPath(filePath);
      }
    });

    const unlisteners: Array<() => void> = [];

    void listenEvent<{ action: string }>("menu-action", ({ action }) => {
      void handleMenuAction(action);
    }).then((u) => unlisteners.push(u));

    void listenEvent<string[]>("file-opened", (paths) => {
      for (const p of paths) {
        if (MARKDOWN_RE.test(p)) {
          void openFileByPath(p);
        }
      }
    }).then((u) => unlisteners.push(u));

    void listenEvent<{ path: string; kind: "modified" | "removed" }>(
      "file-changed",
      ({ path, kind }) => {
        void handleExternalFileChange(path, kind);
      }
    ).then((u) => unlisteners.push(u));

    void listenEvent("tree-changed", () => {
      void refreshFileTree();
    }).then((u) => unlisteners.push(u));

    if (isTauriRuntime()) {
      void getCurrentWindow()
        .onDragDropEvent((event) => {
          if (event.payload.type === "drop") {
            for (const p of event.payload.paths) {
              if (MARKDOWN_RE.test(p)) {
                void openFileByPath(p);
              }
            }
          }
        })
        .then((u) => unlisteners.push(u));
    }

    return () => {
      unlisteners.forEach((u) => u());
    };
  }, [initApp, openFileByPath, handleMenuAction, handleExternalFileChange, refreshFileTree]);

  // Global keyboard shortcuts (works in both browser preview & desktop webview)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      if (e.key === "F8") {
        e.preventDefault();
        void handleMenuAction("view_toggle_focus");
        return;
      }
      if (e.key === "F9") {
        e.preventDefault();
        void handleMenuAction("view_toggle_typewriter");
        return;
      }

      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === "p" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void handleMenuAction("quick_open");
      } else if (key === "/") {
        e.preventDefault();
        void handleMenuAction("view_toggle_source");
      } else if (key === "s" && e.shiftKey) {
        e.preventDefault();
        void handleMenuAction("file_save_as");
      } else if (key === "s") {
        e.preventDefault();
        void handleMenuAction("file_save");
      } else if (key === "n") {
        e.preventDefault();
        void handleMenuAction("file_new");
      } else if (key === "o" && e.shiftKey) {
        e.preventDefault();
        void handleMenuAction("folder_open");
      } else if (key === "o") {
        e.preventDefault();
        void handleMenuAction("file_open");
      } else if (key === "f" && e.shiftKey) {
        e.preventDefault();
        void handleMenuAction("edit_global_search");
      } else if (key === "f" && e.altKey) {
        e.preventDefault();
        void handleMenuAction("edit_replace");
      } else if (key === "f") {
        e.preventDefault();
        void handleMenuAction("edit_find");
      } else if (key === "l" && e.shiftKey) {
        e.preventDefault();
        void handleMenuAction("view_toggle_sidebar");
      } else if (key === ",") {
        e.preventDefault();
        void handleMenuAction("open_settings");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleMenuAction]);

  return (
    <div className="inkmark-app">
      {customThemeCss && (
        <style id="inkmark-custom-theme">{customThemeCss}</style>
      )}

      <header
        className={`inkmark-topbar ${macTauri ? "is-mac-tauri" : ""}`}
        data-tauri-drag-region
      >
        <TabBar />
        <div className="inkmark-topbar-actions">
          <button
            type="button"
            className="inkmark-top-btn"
            title="快速打开文件 (Cmd+P)"
            aria-label="快速打开文件"
            onClick={() => setQuickOpenVisible(true)}
          >
            <Search size={14} />
          </button>

          <button
            type="button"
            className="inkmark-top-btn"
            title="打开文件夹 (Cmd+Shift+O)"
            aria-label="打开文件夹"
            onClick={() => void openFolderDialog()}
          >
            <FolderOpen size={15} />
          </button>

          <div className="inkmark-dropdown-wrap" ref={exportMenuRef}>
            <button
              type="button"
              className="inkmark-top-btn"
              title="导出与分享"
              aria-label="导出与分享"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((v) => !v)}
            >
              <Download size={15} />
            </button>
            {exportMenuOpen && (
              <div className="inkmark-dropdown-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsPdf();
                  }}
                >
                  <Printer size={14} /> 导出 PDF（打印）
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleExportHtml();
                  }}
                >
                  <FileCode size={14} /> 导出独立 HTML
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleCopyRichText();
                  }}
                >
                  <Copy size={14} /> 复制为富文本
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="inkmark-main">
        <Sidebar />
        <EditorContainer ref={editorRef} />
      </main>

      <StatusBar />

      <ConflictDialog />
      <ConfirmModal />
      <QuickOpenModal />
      <SettingsModal />

      {toast && (
        <div className={`inkmark-toast is-${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AppInner />
  </ErrorBoundary>
);
