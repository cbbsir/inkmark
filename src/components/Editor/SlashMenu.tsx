import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  Code2,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Network,
  Quote,
  Search,
  Table2,
} from "lucide-react";
import type { FormatAction } from "./MilkdownEditor";

export type SlashCommandExecution =
  | { kind: "format"; action: FormatAction }
  | { kind: "codeBlock"; language: string; code: string };

export interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: React.ReactNode;
  exec: SlashCommandExecution;
}

export interface SlashMenuProps {
  enabled: boolean;
  proseContainerRef: React.RefObject<HTMLDivElement | null>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onExecuteCommand: (exec: SlashCommandExecution) => void;
}

const MERMAID_TEMPLATE = `flowchart TD
  A[开始] --> B{条件判断}
  B -->|是| C[执行任务]
  B -->|否| D[结束]`;

const PLANTUML_TEMPLATE = `@startuml
Alice -> Bob: 请求数据
Bob --> Alice: 返回结果
@enduml`;

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "h1",
    title: "标题 1",
    description: "大号一级章节标题",
    keywords: ["h1", "heading1", "biaoti", "title", "标题"],
    icon: <Heading1 size={15} />,
    exec: { kind: "format", action: "fmt_h1" },
  },
  {
    id: "h2",
    title: "标题 2",
    description: "中号二级小节标题",
    keywords: ["h2", "heading2", "biaoti", "subtitle", "标题"],
    icon: <Heading2 size={15} />,
    exec: { kind: "format", action: "fmt_h2" },
  },
  {
    id: "h3",
    title: "标题 3",
    description: "三级子标题",
    keywords: ["h3", "heading3", "biaoti", "标题"],
    icon: <Heading3 size={15} />,
    exec: { kind: "format", action: "fmt_h3" },
  },
  {
    id: "task-list",
    title: "任务列表",
    description: "可勾选的待办事项清单",
    keywords: ["task", "todo", "checkbox", "list", "renwu", "任务", "待办"],
    icon: <CheckSquare size={15} />,
    exec: { kind: "format", action: "fmt_task_list" },
  },
  {
    id: "table",
    title: "表格 (3×3)",
    description: "插入 3 行 3 列可视化表格",
    keywords: ["table", "grid", "biaoge", "表格"],
    icon: <Table2 size={15} />,
    exec: { kind: "format", action: "fmt_table" },
  },
  {
    id: "code-block",
    title: "代码块",
    description: "语法高亮围栏代码块",
    keywords: ["code", "codeblock", "fence", "pre", "daima", "代码"],
    icon: <Code2 size={15} />,
    exec: { kind: "format", action: "fmt_code_block" },
  },
  {
    id: "quote",
    title: "引用",
    description: "插入块级引用段落",
    keywords: ["quote", "blockquote", "yinyong", "引用"],
    icon: <Quote size={15} />,
    exec: { kind: "format", action: "fmt_quote" },
  },
  {
    id: "mermaid",
    title: "Mermaid 流程图",
    description: "本地离线渲染流程图 / 架构图",
    keywords: ["mermaid", "flowchart", "diagram", "chart", "liucheng", "流程", "图表"],
    icon: <GitBranch size={15} />,
    exec: { kind: "codeBlock", language: "mermaid", code: MERMAID_TEMPLATE },
  },
  {
    id: "plantuml",
    title: "PlantUML 时序图",
    description: "插入 UML 时序图 / 类图源码块",
    keywords: ["plantuml", "puml", "uml", "sequence", "shixu", "时序", "图表"],
    icon: <Network size={15} />,
    exec: { kind: "codeBlock", language: "plantuml", code: PLANTUML_TEMPLATE },
  },
];

const EXCLUDED_SELECTOR =
  ".milkdown-code-block, .inkmark-diagram-block, .cm-editor, pre, code, .inkmark-slash-menu, input, textarea";

interface MenuPos {
  top: number;
  left: number;
}

function getElementFromNode(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

function getTextBeforeCaretInBlock(range: Range, blockEl: Element): string {
  const preRange = document.createRange();
  preRange.selectNodeContents(blockEl);
  preRange.setEnd(range.startContainer, range.startOffset);
  return preRange.toString();
}

function getCaretAnchorPos(range: Range, fallbackEl: Element): MenuPos {
  const cloned = range.cloneRange();
  let rect = cloned.getClientRects()[0] ?? cloned.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0)) {
    rect = fallbackEl.getBoundingClientRect();
  }

  const menuWidth = 286;
  const menuHeight = 356;
  const rawLeft = rect.left;
  const left = Math.max(12, Math.min(rawLeft, window.innerWidth - menuWidth - 12));

  const spaceBelow = window.innerHeight - rect.bottom;
  let top = rect.bottom + 6;
  if (spaceBelow < menuHeight && rect.top > menuHeight + 16) {
    top = Math.max(12, rect.top - menuHeight - 6);
  } else {
    top = Math.min(top, Math.max(12, window.innerHeight - menuHeight - 12));
  }

  return { top, left };
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  enabled,
  proseContainerRef,
  scrollContainerRef,
  onExecuteCommand,
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos>({ top: 0, left: 0 });
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const openRef = useRef(false);
  const queryRef = useRef("");
  const activeIndexRef = useRef(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  openRef.current = open;
  queryRef.current = query;

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  }, [query]);

  const filteredRef = useRef(filteredCommands);
  filteredRef.current = filteredCommands;

  useEffect(() => {
    setActiveIndex(0);
    activeIndexRef.current = 0;
  }, [query, open]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  const closeMenu = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const selectCommand = useCallback(
    (cmd: SlashCommandItem) => {
      closeMenu();
      onExecuteCommand(cmd.exec);
    },
    [closeMenu, onExecuteCommand]
  );

  // Detect typing `/` at start of paragraph or right after whitespace in WYSIWYG mode
  useEffect(() => {
    if (!enabled) {
      closeMenu();
      return;
    }

    const proseEl = proseContainerRef.current;
    if (!proseEl) return;

    const tryOpenFromSelection = () => {
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      const anchorEl = getElementFromNode(range.startContainer);
      const proseMirrorEl = proseEl.querySelector(".ProseMirror") ?? proseEl;
      if (!anchorEl || !proseMirrorEl.contains(anchorEl)) return;
      if (anchorEl.closest(EXCLUDED_SELECTOR)) return;

      const blockEl =
        anchorEl.closest("p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote") ?? anchorEl;
      const textBefore = getTextBeforeCaretInBlock(range, blockEl);

      // Trigger only when `/` is at the start of paragraph or right after whitespace
      if (textBefore === "/" || /\s\/$/.test(textBefore)) {
        const nextPos = getCaretAnchorPos(range, blockEl);
        setPos(nextPos);
        setQuery("");
        setActiveIndex(0);
        openRef.current = true;
        setOpen(true);
      }
    };

    const handleInput = (ev: Event) => {
      if (openRef.current) return;
      const inputEv = ev as InputEvent;
      if (inputEv.isComposing) return;
      if (inputEv.data === "/") {
        tryOpenFromSelection();
      }
    };

    const handleKeyUp = (ev: KeyboardEvent) => {
      if (openRef.current || ev.isComposing) return;
      if (ev.key === "/" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        tryOpenFromSelection();
      }
    };

    proseEl.addEventListener("input", handleInput);
    proseEl.addEventListener("keyup", handleKeyUp);

    return () => {
      proseEl.removeEventListener("input", handleInput);
      proseEl.removeEventListener("keyup", handleKeyUp);
    };
  }, [enabled, proseContainerRef, closeMenu]);

  // Keyboard navigation, filtering, click-outside & scroll dismiss while open.
  // Listener stays registered while `enabled` and checks `openRef.current` so fast
  // typing immediately after `/` is captured without waiting for React commit.
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!openRef.current) return;
      const items = filteredRef.current;
      const isInFilterInput = document.activeElement === filterInputRef.current;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        if (items.length > 0) {
          setActiveIndex((prev) => (prev + 1) % items.length);
        }
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        if (items.length > 0) {
          setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
        }
        return;
      }

      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        const chosen = items[activeIndexRef.current] ?? items[0];
        if (chosen) {
          selectCommand(chosen);
        } else {
          closeMenu();
        }
        return;
      }

      // If focus is inside the filter input, let the input handle text keys naturally
      if (isInFilterInput) {
        if (e.key === "Backspace" && queryRef.current === "") {
          closeMenu();
        }
        return;
      }

      // Focus is still in ProseMirror: intercept filter typing so ProseMirror keeps only `/`
      if (e.key === "Backspace") {
        if (queryRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setQuery((prev) => prev.slice(0, -1));
        } else {
          closeMenu();
        }
        return;
      }

      if (e.key === " " || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        closeMenu();
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        setQuery((prev) => prev + e.key);
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (!openRef.current) return;
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };

    const handleScrollOrResize = () => {
      if (!openRef.current) return;
      closeMenu();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("resize", handleScrollOrResize);
    const scroller = scrollContainerRef.current;
    scroller?.addEventListener("scroll", handleScrollOrResize, { passive: true });

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("resize", handleScrollOrResize);
      scroller?.removeEventListener("scroll", handleScrollOrResize);
    };
  }, [enabled, closeMenu, selectCommand, scrollContainerRef]);

  if (!enabled || !open) return null;

  return (
    <div
      ref={menuRef}
      className="inkmark-slash-menu"
      role="listbox"
      aria-label="斜杠命令菜单"
      style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
    >
      <div className="inkmark-slash-header">
        <Search size={13} className="inkmark-slash-search-icon" />
        <input
          ref={filterInputRef}
          type="text"
          className="inkmark-slash-filter"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="输入命令筛选..."
          aria-label="筛选斜杠命令"
        />
        <span className="inkmark-slash-kbd">ESC</span>
      </div>

      <div className="inkmark-slash-list">
        {filteredCommands.length === 0 ? (
          <div className="inkmark-slash-empty">无匹配命令</div>
        ) : (
          filteredCommands.map((cmd, idx) => (
            <button
              key={cmd.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`inkmark-slash-item ${idx === activeIndex ? "is-active" : ""}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectCommand(cmd)}
            >
              <span className="inkmark-slash-icon">{cmd.icon}</span>
              <span className="inkmark-slash-meta">
                <span className="inkmark-slash-title">{cmd.title}</span>
                <span className="inkmark-slash-desc">{cmd.description}</span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
