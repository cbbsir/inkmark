import React from "react";
import { AlertTriangle } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export const ConflictDialog: React.FC = () => {
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const resolveConflictReload = useAppStore((s) => s.resolveConflictReload);
  const resolveConflictKeepLocal = useAppStore((s) => s.resolveConflictKeepLocal);
  const resolveConflictSaveAs = useAppStore((s) => s.resolveConflictSaveAs);

  const activeTab = tabs.find((t) => t.id === activeTabId);
  if (!activeTab || !activeTab.externalConflict) return null;

  const isRemoved = activeTab.externalConflict.kind === "removed";

  return (
    <div className="inkmark-modal-backdrop" role="dialog" aria-modal="true">
      <div className="inkmark-modal">
        <div className="inkmark-modal-header">
          <AlertTriangle size={18} className="inkmark-conflict-warn" />
          <h3>检测到外部文件变更</h3>
        </div>
        <p className="inkmark-modal-desc">
          {isRemoved
            ? `文件「${activeTab.title}」已在磁盘上被外部程序删除或移动，但你当前仍有本地内容。`
            : `文件「${activeTab.title}」在磁盘上已被外部程序修改，同时你在 MdEditor 中存在未保存的更改。`}
        </p>
        <div className="inkmark-modal-actions">
          {!isRemoved && (
            <button
              type="button"
              className="inkmark-btn-secondary"
              onClick={() => resolveConflictReload(activeTab.id)}
            >
              重新加载磁盘版本
            </button>
          )}
          <button
            type="button"
            className="inkmark-btn-secondary"
            onClick={() => void resolveConflictSaveAs(activeTab.id)}
          >
            另存为新文件
          </button>
          <button
            type="button"
            className="inkmark-btn-primary"
            onClick={() => resolveConflictKeepLocal(activeTab.id)}
          >
            保留本地版本
          </button>
        </div>
      </div>
    </div>
  );
};
