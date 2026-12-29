import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Editor, rootCtx, defaultValueCtx, editorViewCtx } from "@milkdown/kit/core";
import {
  commonmark,
  wrapInHeadingCommand,
  toggleStrongCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  createCodeBlockCommand,
  wrapInBlockquoteCommand,
  insertImageCommand,
} from "@milkdown/kit/preset/commonmark";
import {
  gfm,
  toggleStrikethroughCommand,
  insertTableCommand,
  addRowBeforeCommand,
  addRowAfterCommand,
  addColBeforeCommand,
  addColAfterCommand,
  setAlignCommand,
} from "@milkdown/kit/preset/gfm";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { indent } from "@milkdown/kit/plugin/indent";
import { trailing } from "@milkdown/kit/plugin/trailing";
import { codeBlockComponent, codeBlockConfig } from "@milkdown/kit/component/code-block";
import { callCommand, replaceAll } from "@milkdown/kit/utils";
import { deleteColumn, deleteRow, isInTable } from "@milkdown/kit/prose/tables";
import { TextSelection } from "@milkdown/kit/prose/state";
import { Milkdown, MilkdownProvider, useEditor } from "@milkdown/react";
import { languages } from "@codemirror/language-data";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Trash2,
} from "lucide-react";

import {
  createLocalImageNodeViewPlugin,
  focusModePlugin,
  interactiveTaskCheckboxPlugin,
  wysiwygSearchPlugin,
  wysiwygSearchPluginKey,
} from "./milkdownPlugins";
import { createDiagramBlockPlugin } from "./DiagramBlockView";
import { useAppStore } from "../../store/useAppStore";
import type { DiagramRenderOptions } from "../../lib/diagram";
import "../../styles/diagrams.css";

export type FormatAction =
  | "fmt_h1"
  | "fmt_h2"
  | "fmt_h3"
  | "fmt_bold"
  | "fmt_italic"
  | "fmt_strike"
  | "fmt_code"
  | "fmt_code_block"
  | "fmt_quote"
  | "fmt_task_list"
  | "fmt_table"
  | "fmt_mermaid"
  | "fmt_plantuml";

export interface MilkdownEditorHandle {
  focus: () => void;
  getProseElement: () => HTMLElement | null;
  jumpToHeading: (headingIndex: number) => void;
  execFormat: (action: FormatAction) => void;
  insertImage: (src: string, alt?: string) => void;
  insertCodeBlock: (language: string, code: string) => void;
  removeTrailingSlash: () => void;
  setSearch: (query: string, caseSensitive: boolean) => { count: number; activeIndex: number };
  findNext: () => { count: number; activeIndex: number };
  findPrev: () => { count: number; activeIndex: number };
  replaceCurrent: (replaceWith: string) => { count: number; activeIndex: number };
  replaceAll: (replaceWith: string) => { count: number; activeIndex: number };
  clearSearch: () => void;
}

interface MilkdownInnerProps {
  value: string;
  revision: number;
  docPath: string | null;
  dark: boolean;
  typewriterMode: boolean;
  onChange: (markdown: string) => void;
  onImageFile: (file: File) => Promise<void>;
  onCodeCopied: () => void;
  onActiveHeadingChange: (headingIndex: number) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

const MilkdownInner = React.forwardRef<MilkdownEditorHandle, MilkdownInnerProps>(
  (
    {
      value,
      revision,
      docPath,
      dark,
      typewriterMode,
      onChange,
      onImageFile,
      onCodeCopied,
      onActiveHeadingChange,
      scrollContainerRef,
    },
    ref
  ) => {
    const onChangeRef = useRef(onChange);
    const onImageFileRef = useRef(onImageFile);
    const onCodeCopiedRef = useRef(onCodeCopied);
    const docPathRef = useRef(docPath);
    const typewriterRef = useRef(typewriterMode);
    const suppressListenerRef = useRef(true);
    const lastEmittedMarkdownRef = useRef(value);
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const [tableToolbarPos, setTableToolbarPos] = useState<{ top: number; left: number } | null>(null);

    const themeId = useAppStore((s) => s.settings.theme);
    const plantumlMode = useAppStore((s) => s.settings.plantumlMode);
    const plantumlPath = useAppStore((s) => s.settings.plantumlPath);
    const plantumlServerUrl = useAppStore((s) => s.settings.plantumlServerUrl);
    const showToast = useAppStore((s) => s.showToast);

    const diagramRenderOptionsRef = useRef<DiagramRenderOptions>({
      themeId,
      dark,
      plantuml: {
        mode: plantumlMode,
        path: plantumlPath,
        serverUrl: plantumlServerUrl,
      },
    });
    diagramRenderOptionsRef.current = {
      themeId,
      dark,
      plantuml: {
        mode: plantumlMode,
        path: plantumlPath,
        serverUrl: plantumlServerUrl,
      },
    };
    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const diagramRefreshListenersRef = useRef(new Set<() => void>());

    useEffect(() => {
      diagramRefreshListenersRef.current.forEach((listener) => listener());
    }, [themeId, dark, plantumlMode, plantumlPath, plantumlServerUrl]);

    onChangeRef.current = onChange;
    onImageFileRef.current = onImageFile;
    onCodeCopiedRef.current = onCodeCopied;
    docPathRef.current = docPath;
    typewriterRef.current = typewriterMode;

    const imagePlugin = useMemo(
      () => createLocalImageNodeViewPlugin(() => docPathRef.current),
      []
    );

    const diagramPlugin = useMemo(
      () =>
        createDiagramBlockPlugin({
          getRenderOptions: () => diagramRenderOptionsRef.current,
          subscribeRefresh: (listener) => {
            diagramRefreshListenersRef.current.add(listener);
            return () => {
              diagramRefreshListenersRef.current.delete(listener);
            };
          },
          onSvgCopied: () => showToastRef.current("已复制图表 SVG", "success"),
        }),
      []
    );

    const { get } = useEditor(
      (root) =>
        Editor.make()
          .config((ctx) => {
            ctx.set(rootCtx, root);
            ctx.set(defaultValueCtx, value);
            ctx.update(codeBlockConfig.key, (defaultCfg) => ({
              ...defaultCfg,
              languages,
              extensions: dark
                ? [oneDark]
                : [syntaxHighlighting(defaultHighlightStyle, { fallback: true })],
              expandIcon: "▾",
              copyIcon: "",
              searchIcon: "",
              clearSearchIcon: "×",
              copyText: "复制",
              searchPlaceholder: "搜索语言...",
              noResultText: "无匹配语言",
              onCopy: () => onCodeCopiedRef.current(),
            }));

            ctx.get(listenerCtx).markdownUpdated((_ctx, markdown, prevMarkdown) => {
              if (suppressListenerRef.current) return;
              if (markdown === prevMarkdown) return;
              lastEmittedMarkdownRef.current = markdown;
              onChangeRef.current(markdown);
            });

            ctx.get(listenerCtx).mounted(() => {
              // Release suppression after initial mount transaction settles
              setTimeout(() => {
                suppressListenerRef.current = false;
              }, 30);
            });

            ctx.get(listenerCtx).selectionUpdated((innerCtx) => {
              try {
                const view = innerCtx.get(editorViewCtx);
                const activeInTable = isInTable(view.state);
                if (activeInTable && wrapRef.current) {
                  const domAt = view.domAtPos(view.state.selection.head);
                  const anchorEl =
                    domAt.node instanceof HTMLElement ? domAt.node : domAt.node.parentElement;
                  const tableEl = anchorEl?.closest("table");
                  if (tableEl) {
                    const wrapRect = wrapRef.current.getBoundingClientRect();
                    const tableRect = tableEl.getBoundingClientRect();
                    setTableToolbarPos({
                      top: Math.max(0, tableRect.top - wrapRect.top - 38),
                      left: Math.max(0, tableRect.left - wrapRect.left),
                    });
                  } else {
                    setTableToolbarPos({ top: 0, left: 0 });
                  }
                } else {
                  setTableToolbarPos(null);
                }

                if (typewriterRef.current && scrollContainerRef.current) {
                  const coords = view.coordsAtPos(view.state.selection.head);
                  const scroller = scrollContainerRef.current;
                  const rect = scroller.getBoundingClientRect();
                  const targetDelta = coords.top - (rect.top + rect.height * 0.45);
                  if (Math.abs(targetDelta) > 16) {
                    scroller.scrollBy({ top: targetDelta, behavior: "smooth" });
                  }
                }
              } catch {
                // Ignore if view unmounted
              }
            });
          })
          .use(commonmark)
          .use(gfm)
          .use(history)
          .use(clipboard)
          .use(indent)
          .use(trailing)
          .use(codeBlockComponent)
          .use(diagramPlugin)
          .use(listener)
          .use(focusModePlugin)
          .use(interactiveTaskCheckboxPlugin)
          .use(wysiwygSearchPlugin)
          .use(imagePlugin),
      [dark]
    );

    // Sync external value changes (tab switch, disk hot-reload, returning from source mode)
    useEffect(() => {
      const editor = get();
      if (!editor) return;
      if (value === lastEmittedMarkdownRef.current && revision === 1) return;

      suppressListenerRef.current = true;
      lastEmittedMarkdownRef.current = value;
      try {
        editor.action(replaceAll(value));
      } catch {
        // Editor may still be initializing
      }
      const timer = setTimeout(() => {
        suppressListenerRef.current = false;
      }, 30);
      return () => clearTimeout(timer);
    }, [get, value, revision]);

    // Track scroll to highlight active heading in sidebar outline
    useEffect(() => {
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      const onScroll = () => {
        const editor = get();
        if (!editor) return;
        try {
          const dom = editor.action((ctx) => ctx.get(editorViewCtx).dom);
          const headings = Array.from(dom.querySelectorAll("h1, h2, h3, h4, h5, h6"));
          const topOffset = scroller.getBoundingClientRect().top + 80;
          let active = 0;
          headings.forEach((h, idx) => {
            if (h.getBoundingClientRect().top <= topOffset) {
              active = idx;
            }
          });
          onActiveHeadingChange(active);
        } catch {
          // Ignore
        }
      };
      scroller.addEventListener("scroll", onScroll, { passive: true });
      return () => scroller.removeEventListener("scroll", onScroll);
    }, [get, scrollContainerRef, onActiveHeadingChange]);

    // Paste & Drop image interception
    const handlePaste = (e: React.ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imageItem = items.find((item) => item.type.startsWith("image/"));
      if (imageItem) {
        const file = imageItem.getAsFile();
        if (file) {
          e.preventDefault();
          void onImageFileRef.current(file);
        }
      }
    };

    const handleDrop = (e: React.DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []);
      const imageFile = files.find((f) => f.type.startsWith("image/"));
      if (imageFile) {
        e.preventDefault();
        void onImageFileRef.current(imageFile);
      }
    };

    const scrollMatchIntoView = (editor: Editor, from: number, to: number) => {
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const tr = view.state.tr
          .setSelection(TextSelection.create(view.state.doc, from, to))
          .scrollIntoView();
        view.dispatch(tr);
      });
    };

    const insertCodeBlockInEditor = (language: string, code: string) => {
      const editor = get();
      if (!editor) return;
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const { state, dispatch } = view;
          const codeBlockType = state.schema.nodes.code_block;
          if (!codeBlockType) return;
          const textNode = code ? state.schema.text(code) : null;
          const blockNode = codeBlockType.create({ language }, textNode);
          const { $from } = state.selection;
          let tr = state.tr;
          if (
            state.selection.empty &&
            $from.parent.type.name === "paragraph" &&
            $from.parent.content.size === 0 &&
            $from.depth >= 1
          ) {
            const from = $from.before($from.depth);
            const to = $from.after($from.depth);
            tr = tr.replaceWith(from, to, blockNode);
          } else {
            tr = tr.replaceSelectionWith(blockNode);
          }
          dispatch(tr.scrollIntoView());
          view.focus();
        });
      } catch (err) {
        console.error("Insert code block failed:", err);
      }
    };

    const removeTrailingSlashInEditor = () => {
      const editor = get();
      if (!editor) return;
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const { state, dispatch } = view;
          const { from, empty, $from } = state.selection;
          if (!empty || from <= 0) return;

          if ($from.parentOffset >= 1) {
            const prevChar = state.doc.textBetween(from - 1, from, "\0", "\0");
            if (prevChar === "/") {
              dispatch(state.tr.delete(from - 1, from));
              return;
            }
          }

          // Also support inline slash filter tokens like `/mermaid` right before caret
          const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\0", "\0");
          const slashMatch = textBefore.match(/(?:^|\s)(\/[^\s/]+)$/);
          if (slashMatch) {
            const tokenLen = slashMatch[1].length;
            dispatch(state.tr.delete(from - tokenLen, from));
          }
        });
      } catch (err) {
        console.error("Remove trailing slash failed:", err);
      }
    };

    useImperativeHandle(ref, () => ({
      focus: () => {
        const editor = get();
        if (!editor) return;
        try {
          editor.action((ctx) => ctx.get(editorViewCtx).focus());
        } catch {
          // Ignore
        }
      },
      getProseElement: () => {
        const editor = get();
        if (!editor) return null;
        try {
          return editor.action((ctx) => ctx.get(editorViewCtx).dom);
        } catch {
          return null;
        }
      },
      jumpToHeading: (headingIndex: number) => {
        const editor = get();
        if (!editor) return;
        try {
          const dom = editor.action((ctx) => ctx.get(editorViewCtx).dom);
          const headings = dom.querySelectorAll("h1, h2, h3, h4, h5, h6");
          const target = headings[headingIndex];
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        } catch {
          // Ignore
        }
      },
      execFormat: (action: FormatAction) => {
        const editor = get();
        if (!editor) return;
        try {
          switch (action) {
            case "fmt_h1":
              editor.action(callCommand(wrapInHeadingCommand.key, 1));
              break;
            case "fmt_h2":
              editor.action(callCommand(wrapInHeadingCommand.key, 2));
              break;
            case "fmt_h3":
              editor.action(callCommand(wrapInHeadingCommand.key, 3));
              break;
            case "fmt_bold":
              editor.action(callCommand(toggleStrongCommand.key));
              break;
            case "fmt_italic":
              editor.action(callCommand(toggleEmphasisCommand.key));
              break;
            case "fmt_strike":
              editor.action(callCommand(toggleStrikethroughCommand.key));
              break;
            case "fmt_code":
              editor.action(callCommand(toggleInlineCodeCommand.key));
              break;
            case "fmt_code_block":
              editor.action(callCommand(createCodeBlockCommand.key));
              break;
            case "fmt_quote":
              editor.action(callCommand(wrapInBlockquoteCommand.key));
              break;
            case "fmt_table":
              editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 }));
              break;
            case "fmt_task_list":
              editor.action((ctx) => {
                const view = ctx.get(editorViewCtx);
                const { state, dispatch } = view;
                const listItemType = state.schema.nodes.list_item;
                const bulletListType = state.schema.nodes.bullet_list;
                const paragraphType = state.schema.nodes.paragraph;
                if (!listItemType || !bulletListType || !paragraphType) return;
                const taskNode = bulletListType.create(
                  null,
                  listItemType.create({ checked: false }, paragraphType.create())
                );
                dispatch(state.tr.replaceSelectionWith(taskNode).scrollIntoView());
              });
              break;
            case "fmt_mermaid":
              insertCodeBlockInEditor(
                "mermaid",
                "flowchart TD\n  A[开始] --> B{条件判断}\n  B -->|是| C[执行任务]\n  B -->|否| D[结束]"
              );
              break;
            case "fmt_plantuml":
              insertCodeBlockInEditor(
                "plantuml",
                "@startuml\nAlice -> Bob: 请求数据\nBob --> Alice: 返回结果\n@enduml"
              );
              break;
          }
        } catch (err) {
          console.error("Format command failed:", err);
        }
      },
      insertImage: (src: string, alt = "image") => {
        const editor = get();
        if (!editor) return;
        try {
          editor.action(callCommand(insertImageCommand.key, { src, alt }));
        } catch {
          // Fallback: direct ProseMirror node insert
          editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            const imgType = view.state.schema.nodes.image;
            if (!imgType) return;
            const node = imgType.create({ src, alt });
            view.dispatch(view.state.tr.replaceSelectionWith(node));
          });
        }
      },
      insertCodeBlock: insertCodeBlockInEditor,
      removeTrailingSlash: removeTrailingSlashInEditor,
      setSearch: (query: string, caseSensitive: boolean) => {
        const editor = get();
        if (!editor) return { count: 0, activeIndex: 0 };
        let result = { count: 0, activeIndex: 0 };
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const tr = view.state.tr.setMeta(wysiwygSearchPluginKey, {
            query,
            caseSensitive,
            activeIndex: 0,
          });
          view.dispatch(tr);
          const next = wysiwygSearchPluginKey.getState(view.state);
          if (next) {
            result = { count: next.matches.length, activeIndex: next.activeIndex };
          }
        });
        return result;
      },
      findNext: () => {
        const editor = get();
        if (!editor) return { count: 0, activeIndex: 0 };
        let result = { count: 0, activeIndex: 0 };
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const cur = wysiwygSearchPluginKey.getState(view.state);
          if (!cur || cur.matches.length === 0) return;
          const nextIdx = (cur.activeIndex + 1) % cur.matches.length;
          view.dispatch(
            view.state.tr.setMeta(wysiwygSearchPluginKey, { activeIndex: nextIdx })
          );
          const target = cur.matches[nextIdx];
          if (target) scrollMatchIntoView(editor, target.from, target.to);
          result = { count: cur.matches.length, activeIndex: nextIdx };
        });
        return result;
      },
      findPrev: () => {
        const editor = get();
        if (!editor) return { count: 0, activeIndex: 0 };
        let result = { count: 0, activeIndex: 0 };
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const cur = wysiwygSearchPluginKey.getState(view.state);
          if (!cur || cur.matches.length === 0) return;
          const nextIdx = (cur.activeIndex - 1 + cur.matches.length) % cur.matches.length;
          view.dispatch(
            view.state.tr.setMeta(wysiwygSearchPluginKey, { activeIndex: nextIdx })
          );
          const target = cur.matches[nextIdx];
          if (target) scrollMatchIntoView(editor, target.from, target.to);
          result = { count: cur.matches.length, activeIndex: nextIdx };
        });
        return result;
      },
      replaceCurrent: (replaceWith: string) => {
        const editor = get();
        if (!editor) return { count: 0, activeIndex: 0 };
        let result = { count: 0, activeIndex: 0 };
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const cur = wysiwygSearchPluginKey.getState(view.state);
          if (!cur || cur.matches.length === 0) return;
          const match = cur.matches[cur.activeIndex];
          if (!match) return;
          view.dispatch(view.state.tr.insertText(replaceWith, match.from, match.to));
          const updated = wysiwygSearchPluginKey.getState(view.state);
          if (updated) {
            result = { count: updated.matches.length, activeIndex: updated.activeIndex };
          }
        });
        return result;
      },
      replaceAll: (replaceWith: string) => {
        const editor = get();
        if (!editor) return { count: 0, activeIndex: 0 };
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const cur = wysiwygSearchPluginKey.getState(view.state);
          if (!cur || cur.matches.length === 0) return;
          let tr = view.state.tr;
          // Apply replacements in reverse document order to preserve positions
          for (let i = cur.matches.length - 1; i >= 0; i--) {
            const m = cur.matches[i];
            tr = tr.insertText(replaceWith, m.from, m.to);
          }
          view.dispatch(tr);
        });
        return { count: 0, activeIndex: 0 };
      },
      clearSearch: () => {
        const editor = get();
        if (!editor) return;
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.dispatch(view.state.tr.setMeta(wysiwygSearchPluginKey, { query: "" }));
        });
      },
    }));

    const runTableCommand = (fn: (editor: Editor) => void) => {
      const editor = get();
      if (!editor) return;
      try {
        fn(editor);
      } catch (err) {
        console.error("Table command error:", err);
      }
    };

    const syncTableToolbarFromClick = () => {
      const editor = get();
      if (!editor || !wrapRef.current) return;
      requestAnimationFrame(() => {
        try {
          editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            if (!isInTable(view.state) || !wrapRef.current) {
              setTableToolbarPos(null);
              return;
            }
            const domAt = view.domAtPos(view.state.selection.head);
            const anchorEl =
              domAt.node instanceof HTMLElement ? domAt.node : domAt.node.parentElement;
            const tableEl = anchorEl?.closest("table");
            if (tableEl) {
              const wrapRect = wrapRef.current.getBoundingClientRect();
              const tableRect = tableEl.getBoundingClientRect();
              setTableToolbarPos({
                top: Math.max(0, tableRect.top - wrapRect.top - 38),
                left: Math.max(0, tableRect.left - wrapRect.left),
              });
            }
          });
        } catch {
          // Ignore
        }
      });
    };

    return (
      <div
        ref={wrapRef}
        className="inkmark-wysiwyg-wrap"
        onPaste={handlePaste}
        onDrop={handleDrop}
        onMouseUp={syncTableToolbarFromClick}
      >
        {tableToolbarPos && (
          <div
            className="inkmark-table-toolbar"
            role="toolbar"
            aria-label="表格操作"
            style={{ top: `${tableToolbarPos.top}px`, left: `${tableToolbarPos.left}px` }}
          >
            <button
              type="button"
              title="上方插入行"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(addRowBeforeCommand.key)));
              }}
            >
              <ArrowUpToLine size={13} /> <span>+行</span>
            </button>
            <button
              type="button"
              title="下方插入行"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(addRowAfterCommand.key)));
              }}
            >
              <ArrowDownToLine size={13} /> <span>+行</span>
            </button>
            <button
              type="button"
              title="左侧插入列"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(addColBeforeCommand.key)));
              }}
            >
              <ArrowLeftToLine size={13} /> <span>+列</span>
            </button>
            <button
              type="button"
              title="右侧插入列"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(addColAfterCommand.key)));
              }}
            >
              <ArrowRightToLine size={13} /> <span>+列</span>
            </button>
            <span className="inkmark-table-sep" />
            <button
              type="button"
              title="左对齐"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(setAlignCommand.key, "left")));
              }}
            >
              <AlignLeft size={13} />
            </button>
            <button
              type="button"
              title="居中对齐"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(setAlignCommand.key, "center")));
              }}
            >
              <AlignCenter size={13} />
            </button>
            <button
              type="button"
              title="右对齐"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) => ed.action(callCommand(setAlignCommand.key, "right")));
              }}
            >
              <AlignRight size={13} />
            </button>
            <span className="inkmark-table-sep" />
            <button
              type="button"
              className="is-danger"
              title="删除当前行"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) =>
                  ed.action((ctx) => {
                    const view = ctx.get(editorViewCtx);
                    deleteRow(view.state, view.dispatch);
                  })
                );
              }}
            >
              <Trash2 size={13} /> <span>删行</span>
            </button>
            <button
              type="button"
              className="is-danger"
              title="删除当前列"
              onMouseDown={(e) => {
                e.preventDefault();
                runTableCommand((ed) =>
                  ed.action((ctx) => {
                    const view = ctx.get(editorViewCtx);
                    deleteColumn(view.state, view.dispatch);
                  })
                );
              }}
            >
              <Trash2 size={13} /> <span>删列</span>
            </button>
          </div>
        )}
        <Milkdown />
      </div>
    );
  }
);

MilkdownInner.displayName = "MilkdownInner";

export const MilkdownEditor = React.forwardRef<MilkdownEditorHandle, MilkdownInnerProps>(
  (props, ref) => (
    <MilkdownProvider>
      <MilkdownInner {...props} ref={ref} />
    </MilkdownProvider>
  )
);

MilkdownEditor.displayName = "MilkdownEditor";
