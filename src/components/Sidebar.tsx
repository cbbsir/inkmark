import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  ListTree,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { extractOutline, getDirNameFromPath, getFileNameFromPath } from "../lib/markdown";
import type { FileTreeNode } from "../types";

interface ContextMenuState {
  x: number;
  y: number;
  node: FileTreeNode;
}

type InlineEditState =
  | { mode: "create-file"; parentDir: string }
  | { mode: "create-folder"; parentDir: string }
  | { mode: "rename"; node: FileTreeNode };

function filterFileTree(nodes: FileTreeNode[], query: string): FileTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const result: FileTreeNode[] = [];
  for (const node of nodes) {
    if (node.isDir) {
      const matchedChildren = node.children ? filterFileTree(node.children, q) : [];
      if (node.name.toLowerCase().includes(q) || matchedChildren.length > 0) {
        result.push({
          ...node,
          children: matchedChildren,
        });
      }
    } else if (
      node.name.toLowerCase().includes(q) ||
      node.path.toLowerCase().includes(q)
    ) {
      result.push(node);
    }
  }
  return result;
}

export const Sidebar: React.FC = () => {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const sidebarView = useAppStore((s) => s.sidebarView);
  const sidebarWidth = useAppStore((s) => s.sidebarWidth);
  const setSidebarView = useAppStore((s) => s.setSidebarView);
  const setSidebarWidth = useAppStore((s) => s.setSidebarWidth);

  const workspacePath = useAppStore((s) => s.workspacePath);
  const fileTree = useAppStore((s) => s.fileTree);
  const expandedDirs = useAppStore((s) => s.expandedDirs);
  const toggleDirExpanded = useAppStore((s) => s.toggleDirExpanded);
  const openFolderDialog = useAppStore((s) => s.openFolderDialog);
  const openFileByPath = useAppStore((s) => s.openFileByPath);
  const refreshFileTree = useAppStore((s) => s.refreshFileTree);
  const createWorkspaceFile = useAppStore((s) => s.createWorkspaceFile);
  const createWorkspaceFolder = useAppStore((s) => s.createWorkspaceFolder);
  const renameWorkspaceItem = useAppStore((s) => s.renameWorkspaceItem);
  const deleteWorkspaceItem = useAppStore((s) => s.deleteWorkspaceItem);
  const openConfirmDialog = useAppStore((s) => s.openConfirmDialog);

  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const activeHeadingIndex = useAppStore((s) => s.activeHeadingIndex);
  const requestJumpToHeading = useAppStore((s) => s.requestJumpToHeading);

  const searchQuery = useAppStore((s) => s.searchQuery);
  const searchCaseSensitive = useAppStore((s) => s.searchCaseSensitive);
  const searchResults = useAppStore((s) => s.searchResults);
  const isSearching = useAppStore((s) => s.isSearching);
  const runWorkspaceSearch = useAppStore((s) => s.runWorkspaceSearch);

  const recentFolders = useAppStore((s) => s.settings.recentFolders);
  const openFolderByPath = useAppStore((s) => s.openFolderByPath);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const outline = useMemo(
    () => extractOutline(activeTab?.content ?? ""),
    [activeTab?.content]
  );

  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [fileFilter, setFileFilter] = useState("");
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [inlineValue, setInlineValue] = useState("");

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const inlineDoneRef = useRef(false);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);

  // Group search results by file path (must run before any early return)
  const groupedResults = useMemo(() => {
    const map = new Map<string, typeof searchResults>();
    for (const item of searchResults) {
      const list = map.get(item.path) ?? [];
      list.push(item);
      map.set(item.path, list);
    }
    return Array.from(map.entries());
  }, [searchResults]);

  const filteredTree = useMemo(
    () => filterFileTree(fileTree, fileFilter),
    [fileTree, fileFilter]
  );

  useEffect(() => {
    if (!inlineEdit) return;
    inlineDoneRef.current = false;
    const raf = requestAnimationFrame(() => {
      const input = inlineInputRef.current;
      if (!input) return;
      input.focus();
      if (inlineEdit.mode === "rename" && !inlineEdit.node.isDir) {
        const dotIdx = input.value.lastIndexOf(".");
        if (dotIdx > 0) {
          input.setSelectionRange(0, dotIdx);
          return;
        }
      }
      input.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [inlineEdit]);

  useEffect(() => {
    if (!ctxMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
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

  if (!sidebarOpen) return null;

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(startWidth + (ev.clientX - startX));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const ensureDirExpanded = (dir: string) => {
    if (workspacePath && dir !== workspacePath && !expandedDirs[dir]) {
      toggleDirExpanded(dir);
    }
  };

  const startCreateFile = (dir: string) => {
    ensureDirExpanded(dir);
    setFileFilter("");
    setInlineValue("");
    setInlineEdit({ mode: "create-file", parentDir: dir });
  };

  const startCreateFolder = (dir: string) => {
    ensureDirExpanded(dir);
    setFileFilter("");
    setInlineValue("");
    setInlineEdit({ mode: "create-folder", parentDir: dir });
  };

  const startRename = (node: FileTreeNode) => {
    setInlineValue(node.name);
    setInlineEdit({ mode: "rename", node });
  };

  const cancelInlineEdit = () => {
    if (inlineDoneRef.current) return;
    inlineDoneRef.current = true;
    setInlineEdit(null);
    setInlineValue("");
  };

  const commitInlineEdit = async () => {
    if (!inlineEdit || inlineDoneRef.current) return;
    inlineDoneRef.current = true;
    const currentEdit = inlineEdit;
    const trimmed = inlineValue.trim();
    setInlineEdit(null);
    setInlineValue("");

    if (!trimmed) return;

    if (currentEdit.mode === "create-file") {
      await createWorkspaceFile(currentEdit.parentDir, trimmed);
    } else if (currentEdit.mode === "create-folder") {
      await createWorkspaceFolder(currentEdit.parentDir, trimmed);
    } else if (currentEdit.mode === "rename") {
      if (trimmed === currentEdit.node.name) return;
      const parent = getDirNameFromPath(currentEdit.node.path);
      await renameWorkspaceItem(currentEdit.node.path, `${parent}/${trimmed}`);
    }
  };

  const handleDelete = (node: FileTreeNode) => {
    openConfirmDialog({
      title: node.isDir ? "删除文件夹" : "删除文件",
      message: `确定要永久删除「${node.name}」吗？此操作无法撤销。`,
      confirmLabel: "永久删除",
      cancelLabel: "取消",
      danger: true,
      onConfirm: async () => {
        await deleteWorkspaceItem(node.path);
      },
    });
  };

  const renderInlineCreateRow = (depth: number) => {
    if (
      !inlineEdit ||
      (inlineEdit.mode !== "create-file" && inlineEdit.mode !== "create-folder")
    ) {
      return null;
    }
    const isFolder = inlineEdit.mode === "create-folder";
    return (
      <div
        className="inkmark-tree-item inkmark-tree-inline-row"
        style={{ paddingLeft: `${12 + depth * 14}px` }}
      >
        <span className="inkmark-tree-spacer" />
        {isFolder ? (
          <Folder size={14} className="inkmark-tree-icon" />
        ) : (
          <FileText size={14} className="inkmark-tree-icon" />
        )}
        <input
          ref={inlineInputRef}
          type="text"
          className="inkmark-tree-inline-input"
          placeholder={isFolder ? "输入文件夹名称..." : "输入文件名（如 notes.md）"}
          aria-label={isFolder ? "新建文件夹名称" : "新建 Markdown 文件名"}
          value={inlineValue}
          onChange={(e) => setInlineValue(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commitInlineEdit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              cancelInlineEdit();
            }
          }}
          onBlur={cancelInlineEdit}
        />
      </div>
    );
  };

  const isFiltering = fileFilter.trim().length > 0;

  const renderTree = (nodes: FileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const isExpanded = isFiltering || !!expandedDirs[node.path];
      const isActive = !node.isDir && activeTab?.path === node.path;
      const isRenamingThis =
        inlineEdit?.mode === "rename" && inlineEdit.node.path === node.path;
      const isCreatingInsideThis =
        node.isDir &&
        inlineEdit &&
        (inlineEdit.mode === "create-file" || inlineEdit.mode === "create-folder") &&
        inlineEdit.parentDir === node.path;

      return (
        <div key={node.path}>
          <div
            className={`inkmark-tree-item ${isActive ? "is-active" : ""} ${
              isRenamingThis ? "inkmark-tree-inline-row" : ""
            }`}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            onClick={() => {
              if (isRenamingThis) return;
              setCtxMenu(null);
              if (node.isDir) {
                toggleDirExpanded(node.path);
              } else {
                void openFileByPath(node.path);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setCtxMenu({ x: e.clientX, y: e.clientY, node });
            }}
          >
            {node.isDir ? (
              <>
                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {isExpanded ? (
                  <FolderOpen size={14} className="inkmark-tree-icon" />
                ) : (
                  <Folder size={14} className="inkmark-tree-icon" />
                )}
              </>
            ) : (
              <>
                <span className="inkmark-tree-spacer" />
                <FileText size={14} className="inkmark-tree-icon" />
              </>
            )}

            {isRenamingThis ? (
              <input
                ref={inlineInputRef}
                type="text"
                className="inkmark-tree-inline-input"
                aria-label="重命名"
                value={inlineValue}
                onChange={(e) => setInlineValue(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void commitInlineEdit();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    cancelInlineEdit();
                  }
                }}
                onBlur={cancelInlineEdit}
              />
            ) : (
              <span className="inkmark-tree-label">{node.name}</span>
            )}
          </div>

          {node.isDir && isExpanded && (
            <div>
              {isCreatingInsideThis && renderInlineCreateRow(depth + 1)}
              {node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  const handleSearchInput = (val: string) => {
    setLocalSearch(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void runWorkspaceSearch(val, searchCaseSensitive);
    }, 180);
  };

  const isCreatingAtRoot =
    workspacePath !== null &&
    inlineEdit !== null &&
    (inlineEdit.mode === "create-file" || inlineEdit.mode === "create-folder") &&
    inlineEdit.parentDir === workspacePath;

  return (
    <aside
      className="inkmark-sidebar"
      style={{ width: `${sidebarWidth}px` }}
      onClick={() => ctxMenu && setCtxMenu(null)}
    >
      <div className="inkmark-sidebar-tabs" role="tablist">
        <button
          type="button"
          className={`inkmark-sidebar-tab ${sidebarView === "files" ? "is-active" : ""}`}
          onClick={() => setSidebarView("files")}
          title="文件树"
        >
          <Folder size={14} />
          <span>文件</span>
        </button>
        <button
          type="button"
          className={`inkmark-sidebar-tab ${sidebarView === "outline" ? "is-active" : ""}`}
          onClick={() => setSidebarView("outline")}
          title="文档大纲"
        >
          <ListTree size={14} />
          <span>大纲</span>
        </button>
        <button
          type="button"
          className={`inkmark-sidebar-tab ${sidebarView === "search" ? "is-active" : ""}`}
          onClick={() => setSidebarView("search")}
          title="工作区全局搜索 (Cmd+Shift+F)"
        >
          <Search size={14} />
          <span>搜索</span>
        </button>
      </div>

      {/* FILES VIEW */}
      {sidebarView === "files" && (
        <div className="inkmark-sidebar-body">
          {workspacePath ? (
            <>
              <div className="inkmark-workspace-header">
                <span className="inkmark-workspace-name" title={workspacePath}>
                  {getFileNameFromPath(workspacePath)}
                </span>
                <div className="inkmark-workspace-actions">
                  <button
                    type="button"
                    title="新建 Markdown 文件"
                    onClick={() => startCreateFile(workspacePath)}
                  >
                    <FilePlus size={14} />
                  </button>
                  <button
                    type="button"
                    title="新建文件夹"
                    onClick={() => startCreateFolder(workspacePath)}
                  >
                    <FolderPlus size={14} />
                  </button>
                  <button
                    type="button"
                    title="刷新文件树"
                    onClick={() => void refreshFileTree()}
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              </div>

              <div className="inkmark-file-filter-wrap">
                <Search size={12} className="inkmark-search-icon" />
                <input
                  type="text"
                  className="inkmark-file-filter-input"
                  placeholder="筛选文件..."
                  aria-label="筛选工作区文件"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && fileFilter) {
                      e.preventDefault();
                      setFileFilter("");
                    }
                  }}
                />
                {fileFilter && (
                  <button
                    type="button"
                    className="inkmark-file-filter-clear"
                    aria-label="清除筛选"
                    onClick={() => setFileFilter("")}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="inkmark-tree-scroll">
                {isCreatingAtRoot && renderInlineCreateRow(0)}
                {filteredTree.length === 0 && !isCreatingAtRoot ? (
                  <div className="inkmark-sidebar-empty">
                    {isFiltering ? "无匹配文件" : "当前目录暂无 Markdown 文件"}
                  </div>
                ) : (
                  renderTree(filteredTree)
                )}
              </div>
            </>
          ) : (
            <div className="inkmark-sidebar-empty-box">
              <p>尚未打开文件夹</p>
              <button
                type="button"
                className="inkmark-btn-primary"
                onClick={() => void openFolderDialog()}
              >
                打开文件夹
              </button>
              {recentFolders.length > 0 && (
                <div className="inkmark-recent-list">
                  <div className="inkmark-recent-title">最近打开</div>
                  {recentFolders.slice(0, 5).map((folder) => (
                    <button
                      key={folder}
                      type="button"
                      className="inkmark-recent-item"
                      title={folder}
                      onClick={() => void openFolderByPath(folder)}
                    >
                      <Folder size={13} />
                      <span>{getFileNameFromPath(folder)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* OUTLINE VIEW */}
      {sidebarView === "outline" && (
        <div className="inkmark-sidebar-body">
          <div className="inkmark-outline-scroll">
            {outline.length === 0 ? (
              <div className="inkmark-sidebar-empty">当前文档暂无标题</div>
            ) : (
              outline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`inkmark-outline-item level-${item.level} ${
                    activeHeadingIndex === item.headingIndex ? "is-active" : ""
                  }`}
                  style={{ paddingLeft: `${12 + (item.level - 1) * 14}px` }}
                  onClick={() => requestJumpToHeading(item.headingIndex)}
                >
                  {item.text}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* GLOBAL SEARCH VIEW */}
      {sidebarView === "search" && (
        <div className="inkmark-sidebar-body">
          {!workspacePath ? (
            <div className="inkmark-sidebar-empty-box">
              <p>请先打开文件夹以使用全局搜索</p>
              <button
                type="button"
                className="inkmark-btn-primary"
                onClick={() => void openFolderDialog()}
              >
                打开文件夹
              </button>
            </div>
          ) : (
            <>
              <div className="inkmark-search-input-wrap">
                <Search size={14} className="inkmark-search-icon" />
                <input
                  type="text"
                  className="inkmark-search-input"
                  placeholder="在工作区中搜索..."
                  value={localSearch}
                  onChange={(e) => handleSearchInput(e.target.value)}
                />
                <button
                  type="button"
                  className={`inkmark-case-toggle ${searchCaseSensitive ? "is-active" : ""}`}
                  title="区分大小写"
                  onClick={() => void runWorkspaceSearch(localSearch, !searchCaseSensitive)}
                >
                  Aa
                </button>
              </div>
              <div className="inkmark-search-results">
                {isSearching && <div className="inkmark-sidebar-empty">搜索中...</div>}
                {!isSearching && localSearch.trim() && groupedResults.length === 0 && (
                  <div className="inkmark-sidebar-empty">未找到匹配结果</div>
                )}
                {groupedResults.map(([filePath, matches]) => (
                  <div key={filePath} className="inkmark-search-group">
                    <div className="inkmark-search-file">
                      <FileText size={13} />
                      <span>{matches[0].fileName}</span>
                      <span className="inkmark-search-count">{matches.length}</span>
                    </div>
                    {matches.map((m, idx) => (
                      <button
                        key={`${filePath}-${m.lineNumber}-${idx}`}
                        type="button"
                        className="inkmark-search-hit"
                        onClick={() => void openFileByPath(m.path, m.lineNumber)}
                      >
                        <span className="inkmark-search-line-no">{m.lineNumber}</span>
                        <span className="inkmark-search-snippet">
                          {m.lineText.slice(0, m.matchStart)}
                          <mark>{m.lineText.slice(m.matchStart, m.matchEnd)}</mark>
                          {m.lineText.slice(m.matchEnd)}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Right-click context menu for file tree */}
      {ctxMenu && (
        <div
          ref={ctxMenuRef}
          className="inkmark-context-menu"
          role="menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {ctxMenu.node.isDir && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const p = ctxMenu.node.path;
                  setCtxMenu(null);
                  startCreateFile(p);
                }}
              >
                <FilePlus size={13} /> 新建 Markdown
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const p = ctxMenu.node.path;
                  setCtxMenu(null);
                  startCreateFolder(p);
                }}
              >
                <FolderPlus size={13} /> 新建子文件夹
              </button>
            </>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const n = ctxMenu.node;
              setCtxMenu(null);
              startRename(n);
            }}
          >
            <Pencil size={13} /> 重命名
          </button>
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={() => {
              const n = ctxMenu.node;
              setCtxMenu(null);
              handleDelete(n);
            }}
          >
            <Trash2 size={13} /> 删除
          </button>
        </div>
      )}

      <div
        className="inkmark-sidebar-resizer"
        onMouseDown={handleResizeStart}
        aria-hidden="true"
      />
    </aside>
  );
};
