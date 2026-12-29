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
// 4. Local Relative Image Renderer & External Link Click Plugin
//    - Keeps portable relative path in AST
//    - Wraps image in clean container with hover caption, broken fallback &
//      lightbox trigger (`inkmark-open-lightbox`)
//    - Handles Cmd/Ctrl+Click on external http(s) links
// ---------------------------------------------------------------------------
export interface OpenLightboxEventDetail {
  src: string;
  rawSrc: string;
  alt: string;
  title?: string;
}

const BROKEN_IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

export function createLocalImageNodeViewPlugin(getDocPath: () => string | null) {
  return $prose(
    () =>
      new Plugin({
        key: new PluginKey("inkmark-local-image-view"),
        props: {
          handleDOMEvents: {
            click(_view, event) {
              if (!(event.metaKey || event.ctrlKey)) return false;
              const target = event.target as HTMLElement | null;
              const anchor = target?.closest?.("a");
              if (!anchor) return false;
              const href = anchor.getAttribute("href")?.trim();
              if (href && /^https?:\/\//i.test(href)) {
                event.preventDefault();
                event.stopPropagation();
                window.open(href, "_blank", "noopener");
                return true;
              }
              return false;
            },
          },
          nodeViews: {
            image(node) {
              const wrap = document.createElement("span");
              wrap.className = "inkmark-image-wrap";
              wrap.contentEditable = "false";

              const img = document.createElement("img");
              img.className = "inkmark-img";

              const broken = document.createElement("span");
              broken.className = "inkmark-image-broken";

              const brokenIcon = document.createElement("span");
              brokenIcon.className = "inkmark-image-broken-icon";
              brokenIcon.innerHTML = BROKEN_IMAGE_SVG;

              const brokenBody = document.createElement("span");
              brokenBody.className = "inkmark-image-broken-body";

              const brokenTitle = document.createElement("span");
              brokenTitle.className = "inkmark-image-broken-title";

              const brokenSrc = document.createElement("span");
              brokenSrc.className = "inkmark-image-broken-src";

              brokenBody.appendChild(brokenTitle);
              brokenBody.appendChild(brokenSrc);
              broken.appendChild(brokenIcon);
              broken.appendChild(brokenBody);

              const caption = document.createElement("span");
              caption.className = "inkmark-image-caption";

              const captionText = document.createElement("span");
              captionText.className = "inkmark-image-caption-text";

              const captionHint = document.createElement("span");
              captionHint.className = "inkmark-image-caption-hint";
              captionHint.textContent = "点击放大";

              caption.appendChild(captionText);
              caption.appendChild(captionHint);

              wrap.appendChild(img);
              wrap.appendChild(broken);
              wrap.appendChild(caption);

              let currentRawSrc = "";
              let currentAlt = "";
              let currentTitle = "";

              const applyAttrs = (n: ProseNode) => {
                const rawSrc = String(n.attrs.src ?? "");
                const alt = String(n.attrs.alt ?? "");
                const title = n.attrs.title ? String(n.attrs.title) : "";
                const resolvedSrc = toLocalImageUrl(rawSrc, getDocPath());

                currentRawSrc = rawSrc;
                currentAlt = alt;
                currentTitle = title;

                wrap.dataset.rawSrc = rawSrc;
                wrap.classList.remove("is-broken");

                img.alt = alt;
                img.dataset.rawSrc = rawSrc;
                if (title) {
                  img.title = title;
                } else {
                  img.removeAttribute("title");
                }

                if (resolvedSrc) {
                  img.src = resolvedSrc;
                } else {
                  img.removeAttribute("src");
                  wrap.classList.add("is-broken");
                }

                captionText.textContent =
                  alt && rawSrc && alt !== rawSrc
                    ? `${alt} · ${rawSrc}`
                    : alt || rawSrc || "图片";

                brokenTitle.textContent = alt ? `图片加载失败：${alt}` : "图片加载失败";
                brokenSrc.textContent = rawSrc || "(空路径)";
              };

              const handleLoad = () => {
                wrap.classList.remove("is-broken");
              };

              const handleError = () => {
                wrap.classList.add("is-broken");
              };

              const openLightbox = (ev: MouseEvent) => {
                if (wrap.classList.contains("is-broken") || !img.src) return;
                ev.preventDefault();
                ev.stopPropagation();
                window.dispatchEvent(
                  new CustomEvent<OpenLightboxEventDetail>("inkmark-open-lightbox", {
                    detail: {
                      src: img.src,
                      rawSrc: currentRawSrc,
                      alt: currentAlt,
                      title: currentTitle || undefined,
                    },
                  })
                );
              };

              img.addEventListener("load", handleLoad);
              img.addEventListener("error", handleError);
              img.addEventListener("click", openLightbox);
              img.addEventListener("dblclick", openLightbox);

              applyAttrs(node);

              return {
                dom: wrap,
                update(updatedNode) {
                  if (updatedNode.type.name !== "image") return false;
                  applyAttrs(updatedNode);
                  return true;
                },
                destroy() {
                  img.removeEventListener("load", handleLoad);
                  img.removeEventListener("error", handleError);
                  img.removeEventListener("click", openLightbox);
                  img.removeEventListener("dblclick", openLightbox);
                },
              };
            },
          },
        },
      })
  );
}
