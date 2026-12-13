import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { toLocalImageUrl } from "../../lib/markdown";

// ---------------------------------------------------------------------------
// 1. Focus Mode Plugin: highlights the top-level block containing selection
// ---------------------------------------------------------------------------
export const focusModePluginKey = new PluginKey("inkmark-focus-mode");

export const focusModePlugin = $prose(
  () =>
    new Plugin({
      key: focusModePluginKey,
      props: {
        decorations(state) {
          const { $from } = state.selection;
          if ($from.depth < 1) return DecorationSet.empty;
          const start = $from.before(1);
          const end = $from.after(1);
          return DecorationSet.create(state.doc, [
            Decoration.node(start, end, { class: "inkmark-active-block" }),
          ]);
        },
      },
    })
);

// ---------------------------------------------------------------------------
// 2. Interactive GFM Task List Checkbox Plugin
// ---------------------------------------------------------------------------
export const taskCheckboxPluginKey = new PluginKey("inkmark-task-checkbox");

export const interactiveTaskCheckboxPlugin = $prose(
  () =>
    new Plugin({
      key: taskCheckboxPluginKey,
      props: {
        decorations(state) {
          const decos: Decoration[] = [];
          state.doc.descendants((node: ProseNode, pos: number) => {
            if (node.type.name === "list_item" && node.attrs.checked !== null && node.attrs.checked !== undefined) {
              const checked = Boolean(node.attrs.checked);
              decos.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  class: `inkmark-task-item ${checked ? "is-checked" : ""}`,
                })
              );
              decos.push(
                Decoration.widget(
                  pos + 1,
                  (view: EditorView) => {
                    const cb = document.createElement("input");
                    cb.type = "checkbox";
                    cb.checked = checked;
                    cb.className = "inkmark-task-checkbox";
                    cb.setAttribute("aria-label", checked ? "已完成任务" : "未完成任务");
                    cb.addEventListener("mousedown", (ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      const currentNode = view.state.doc.nodeAt(pos);
                      if (!currentNode || currentNode.type.name !== "list_item") return;
                      const tr = view.state.tr.setNodeMarkup(pos, undefined, {
                        ...currentNode.attrs,
                        checked: !currentNode.attrs.checked,
                      });
                      view.dispatch(tr);
                    });
                    return cb;
                  },
                  { side: -1, key: `cb-${pos}-${checked}` }
                )
              );
            }
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    })
);

// ---------------------------------------------------------------------------
// 3. In-Document Search & Replace Plugin for WYSIWYG mode
// ---------------------------------------------------------------------------
export interface SearchMatchRange {
  from: number;
  to: number;
}

export interface SearchPluginState {
  query: string;
  caseSensitive: boolean;
  matches: SearchMatchRange[];
  activeIndex: number;
}

export const wysiwygSearchPluginKey = new PluginKey<SearchPluginState>("inkmark-wysiwyg-search");

function computeMatches(doc: ProseNode, query: string, caseSensitive: boolean): SearchMatchRange[] {
  if (!query) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const matches: SearchMatchRange[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const text = caseSensitive ? node.text : node.text.toLowerCase();
    let idx = text.indexOf(needle, 0);
    while (idx !== -1) {
      matches.push({ from: pos + idx, to: pos + idx + needle.length });
      idx = text.indexOf(needle, idx + Math.max(1, needle.length));
      if (matches.length >= 2000) return false;
    }
  });

  return matches;
}

export const wysiwygSearchPlugin = $prose(
  () =>
    new Plugin<SearchPluginState>({
      key: wysiwygSearchPluginKey,
      state: {
        init(): SearchPluginState {
          return { query: "", caseSensitive: false, matches: [], activeIndex: 0 };
        },
        apply(tr, prev, _oldState, newState): SearchPluginState {
          const meta = tr.getMeta(wysiwygSearchPluginKey) as Partial<SearchPluginState> | undefined;
          const query = meta?.query !== undefined ? meta.query : prev.query;
          const caseSensitive =
            meta?.caseSensitive !== undefined ? meta.caseSensitive : prev.caseSensitive;

          if (!query) {
            return { query: "", caseSensitive, matches: [], activeIndex: 0 };
          }

          const shouldRecompute = meta?.query !== undefined || meta?.caseSensitive !== undefined || tr.docChanged;
          const matches = shouldRecompute ? computeMatches(newState.doc, query, caseSensitive) : prev.matches;

          let activeIndex = meta?.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex;
          if (matches.length === 0) {
            activeIndex = 0;
          } else {
            activeIndex = ((activeIndex % matches.length) + matches.length) % matches.length;
          }
          return { query, caseSensitive, matches, activeIndex };
        },
      },
      props: {
        decorations(state) {
          const pluginState = wysiwygSearchPluginKey.getState(state);
          if (!pluginState || pluginState.matches.length === 0) {
            return DecorationSet.empty;
          }
          const decos = pluginState.matches.map((m, idx) =>
            Decoration.inline(m.from, m.to, {
              class:
                idx === pluginState.activeIndex
                  ? "inkmark-search-match is-current"
                  : "inkmark-search-match",
            })
          );
          return DecorationSet.create(state.doc, decos);
        },
      },
    })
);

// ---------------------------------------------------------------------------
// 4. Local Relative Image Renderer Plugin (keeps portable relative path in AST)
// ---------------------------------------------------------------------------
export function createLocalImageNodeViewPlugin(getDocPath: () => string | null) {
  return $prose(
    () =>
      new Plugin({
        key: new PluginKey("inkmark-local-image-view"),
        props: {
          nodeViews: {
            image(node) {
              const img = document.createElement("img");
              img.className = "inkmark-img";
              const applyAttrs = (n: ProseNode) => {
                const rawSrc = String(n.attrs.src ?? "");
                img.src = toLocalImageUrl(rawSrc, getDocPath());
                img.alt = String(n.attrs.alt ?? "");
                if (n.attrs.title) {
                  img.title = String(n.attrs.title);
                } else {
                  img.removeAttribute("title");
                }
                img.dataset.rawSrc = rawSrc;
              };
              applyAttrs(node);
              return {
                dom: img,
                update(updatedNode) {
                  if (updatedNode.type.name !== "image") return false;
                  applyAttrs(updatedNode);
                  return true;
                },
              };
            },
          },
        },
      })
  );
}
