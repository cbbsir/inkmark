import React, { useEffect, useRef, useState } from "react";
import { Plus, X, FileText, AlertTriangle } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

interface TabContextMenuState {
  x: number;
  y: number;
  tabId: string;
  tabIndex: number;
}

export const TabBar: React.FC = () => {
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const closeTab = useAppStore((s) => s.closeTab);
  const closeOtherTabs = useAppStore((s) => s.closeOtherTabs);
  const closeTabsToRight = useAppStore((s) => s.closeTabsToRight);
  const newTab = useAppStore((s) => s.newTab);

  const [ctxMenu, setCtxMenu] = useState<TabContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCtxMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCtxMenu(null);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [ctxMenu]);

  return (
    <div
      className="inkmark-tabbar"
      role="tablist"
      aria-label="打开的文档"
      data-tauri-drag-region
    >
      <div className="inkmark-tabbar-list">
        {tabs.map((tab, idx) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              className={`inkmark-tab ${active ? "is-active" : ""}`}
              title={tab.path ?? tab.title}
              onClick={() => {
                setCtxMenu(null);
                setActiveTab(tab.id);
              }}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeTab(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({
                  x: e.clientX,
                  y: e.clientY,
                  tabId: tab.id,
                  tabIndex: idx,
                });
              }}
            >
              {tab.externalConflict ? (
                <AlertTriangle size={13} className="inkmark-tab-conflict-icon" />
              ) : (
                <FileText size={13} className="inkmark-tab-icon" />
              )}
              <span className="inkmark-tab-title">{tab.title}</span>
              {tab.dirty && <span className="inkmark-tab-dirty" aria-label="未保存" />}
              <button
                type="button"
                className="inkmark-tab-close"
                aria-label={`关闭 ${tab.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="inkmark-tab-new"
        title="新建文档 (Cmd+N)"
        aria-label="新建文档"
        onClick={() => newTab()}
      >
        <Plus size={15} />
      </button>

      <div className="inkmark-tabbar-drag-spacer" data-tauri-drag-region />

      {ctxMenu && (
        <div
          ref={menuRef}
          className="inkmark-context-menu"
          role="menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const targetId = ctxMenu.tabId;
              setCtxMenu(null);
              closeTab(targetId);
            }}
          >
            关闭当前
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={tabs.length <= 1}
            onClick={() => {
              const targetId = ctxMenu.tabId;
              setCtxMenu(null);
              closeOtherTabs(targetId);
            }}
          >
            关闭其他
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={ctxMenu.tabIndex >= tabs.length - 1}
            onClick={() => {
              const targetId = ctxMenu.tabId;
              setCtxMenu(null);
              closeTabsToRight(targetId);
            }}
          >
            关闭右侧
          </button>
        </div>
      )}
    </div>
  );
};
