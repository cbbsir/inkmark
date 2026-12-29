import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  Code2,
  Eye,
  Focus,
  Palette,
  PanelLeft,
  Settings,
  Check,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { BUILTIN_THEMES, countWords } from "../lib/markdown";

export const StatusBar: React.FC = () => {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const editorMode = useAppStore((s) => s.editorMode);
  const toggleEditorMode = useAppStore((s) => s.toggleEditorMode);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setTheme = useAppStore((s) => s.setTheme);
  const customThemes = useAppStore((s) => s.customThemes);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const saveStatus = useAppStore((s) => s.saveStatus);
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [wordPopoverOpen, setWordPopoverOpen] = useState(false);

  const themeWrapRef = useRef<HTMLDivElement | null>(null);
  const wordWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!themeMenuOpen && !wordPopoverOpen) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        themeMenuOpen &&
        themeWrapRef.current &&
        !themeWrapRef.current.contains(target)
      ) {
        setThemeMenuOpen(false);
      }
      if (
        wordPopoverOpen &&
        wordWrapRef.current &&
        !wordWrapRef.current.contains(target)
      ) {
        setWordPopoverOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setThemeMenuOpen(false);
        setWordPopoverOpen(false);
      }
    };

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [themeMenuOpen, wordPopoverOpen]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const stats = useMemo(
    () => countWords(activeTab?.content ?? ""),
    [activeTab?.content]
  );

  const currentThemeLabel =
    BUILTIN_THEMES.find((t) => t.id === settings.theme)?.name ?? settings.theme;

  return (
    <footer className="inkmark-statusbar">
      <div className="inkmark-status-left">
        <button
          type="button"
          className={`inkmark-status-btn ${sidebarOpen ? "is-active" : ""}`}
          title="显示 / 隐藏侧边栏 (Cmd+Shift+L)"
          onClick={toggleSidebar}
        >
          <PanelLeft size={14} />
        </button>

        <button
          type="button"
          className={`inkmark-status-btn ${editorMode === "source" ? "is-active" : ""}`}
          title="切换源码模式 (Cmd+/)"
          onClick={toggleEditorMode}
        >
          {editorMode === "source" ? <Eye size={14} /> : <Code2 size={14} />}
          <span>{editorMode === "source" ? "源码" : "所见即所得"}</span>
        </button>

        <span className="inkmark-status-sep" />

        <span className="inkmark-status-save">
          {saveStatus === "saving"
            ? "保存中..."
            : activeTab?.dirty
            ? "未保存"
            : activeTab?.path
            ? "已保存"
            : "草稿"}
        </span>
      </div>

      <div className="inkmark-status-right">
        <button
          type="button"
          className={`inkmark-status-btn ${settings.focusMode ? "is-active" : ""}`}
          title="专注模式 (F8)"
          onClick={() => void updateSettings({ focusMode: !settings.focusMode })}
        >
          <Focus size={13} />
          <span>专注</span>
        </button>

        <button
          type="button"
          className={`inkmark-status-btn ${settings.typewriterMode ? "is-active" : ""}`}
          title="打字机模式 (F9)"
          onClick={() =>
            void updateSettings({ typewriterMode: !settings.typewriterMode })
          }
        >
          <AlignCenter size={13} />
          <span>打字机</span>
        </button>

        <div className="inkmark-status-popover-wrap" ref={themeWrapRef}>
          <button
            type="button"
            className={`inkmark-status-btn ${themeMenuOpen ? "is-active" : ""}`}
            title="切换主题"
            aria-haspopup="menu"
            aria-expanded={themeMenuOpen}
            onClick={() => {
              setThemeMenuOpen((v) => !v);
              setWordPopoverOpen(false);
            }}
          >
            <Palette size={13} />
            <span>{currentThemeLabel}</span>
          </button>

          {themeMenuOpen && (
            <div className="inkmark-status-popover" role="menu">
              {BUILTIN_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="menuitem"
                  className="inkmark-popover-item"
                  onClick={() => {
                    void setTheme(t.id);
                    setThemeMenuOpen(false);
                  }}
                >
                  <span>{t.label}</span>
                  {settings.theme === t.id && <Check size={13} />}
                </button>
              ))}
              {customThemes.length > 0 && <div className="inkmark-popover-divider" />}
              {customThemes.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="menuitem"
                  className="inkmark-popover-item"
                  onClick={() => {
                    void setTheme(name);
                    setThemeMenuOpen(false);
                  }}
                >
                  <span>{name} (CSS)</span>
                  {settings.theme === name && <Check size={13} />}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="inkmark-status-popover-wrap" ref={wordWrapRef}>
          <button
            type="button"
            className={`inkmark-status-btn ${wordPopoverOpen ? "is-active" : ""}`}
            title="字数统计详情"
            aria-haspopup="dialog"
            aria-expanded={wordPopoverOpen}
            onClick={() => {
              setWordPopoverOpen((v) => !v);
              setThemeMenuOpen(false);
            }}
          >
            <span>{stats.words} 字</span>
          </button>

          {wordPopoverOpen && (
            <div className="inkmark-status-popover is-stats">
              <div className="inkmark-stat-row">
                <span>总词/字数</span>
                <strong>{stats.words}</strong>
              </div>
              <div className="inkmark-stat-row">
                <span>中文字数</span>
                <span>{stats.cjkChars}</span>
              </div>
              <div className="inkmark-stat-row">
                <span>英文词数</span>
                <span>{stats.latinWords}</span>
              </div>
              <div className="inkmark-stat-row">
                <span>字符数（不含空白）</span>
                <span>{stats.characters}</span>
              </div>
              <div className="inkmark-stat-row">
                <span>行数</span>
                <span>{stats.lines}</span>
              </div>
              <div className="inkmark-stat-row">
                <span>预计阅读</span>
                <span>{stats.readingMinutes} 分钟</span>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="inkmark-status-btn"
          title="偏好设置 (Cmd+,)"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={13} />
        </button>
      </div>
    </footer>
  );
};
