import React from "react";
import { Plus, X, FileText, AlertTriangle } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export const TabBar: React.FC = () => {
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const closeTab = useAppStore((s) => s.closeTab);
  const newTab = useAppStore((s) => s.newTab);

  return (
    <div className="inkmark-tabbar" role="tablist" aria-label="打开的文档">
      <div className="inkmark-tabbar-list">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              className={`inkmark-tab ${active ? "is-active" : ""}`}
              title={tab.path ?? tab.title}
              onClick={() => setActiveTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeTab(tab.id);
                }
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
    </div>
  );
};
