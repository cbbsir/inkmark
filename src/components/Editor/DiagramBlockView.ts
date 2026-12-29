import { nodeViewCtx } from "@milkdown/kit/core";
import { codeBlockView } from "@milkdown/kit/component/code-block";
import { codeBlockSchema } from "@milkdown/kit/preset/commonmark";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import {
  getDiagramKind,
  isDiagramLanguage,
  renderDiagram,
  type DiagramKind,
  type DiagramRenderOptions,
} from "../../lib/diagram";

export interface DiagramPluginOptions {
  getRenderOptions: () => DiagramRenderOptions;
  subscribeRefresh: (listener: () => void) => () => void;
  onSvgCopied?: () => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

class DiagramBlockView implements NodeView {
  dom: HTMLElement;
  private node: ProseNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private options: DiagramPluginOptions;
  private kind: DiagramKind;

  private badgeEl: HTMLSpanElement;
  private statusEl: HTMLSpanElement;
  private toggleBtn: HTMLButtonElement;
  private copySvgBtn: HTMLButtonElement;
  private retryBtn: HTMLButtonElement;
  private textarea: HTMLTextAreaElement;
  private errorEl: HTMLDivElement;
  private previewEl: HTMLDivElement;

  private isEditing: boolean;
  private lastSvg = "";
  private renderSeq = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private updatingFromEditor = false;
  private destroyed = false;
  private unsubscribeRefresh: () => void;
  private outsideClickBound: (ev: MouseEvent) => void;

  constructor(
    node: ProseNode,
    view: EditorView,
    getPos: () => number | undefined,
    options: DiagramPluginOptions
  ) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.options = options;
    this.kind = getDiagramKind(node.attrs.language) ?? "mermaid";
    this.isEditing = node.textContent.trim().length === 0;

    // Root container
    this.dom = document.createElement("div");
    this.dom.className = "inkmark-diagram-block";
    this.dom.dataset.diagramKind = this.kind;
    this.dom.dataset.language = String(node.attrs.language ?? this.kind);
    this.dom.setAttribute("contenteditable", "false");

    // Toolbar (also tagged with `inkmark-code-toolbar` so HTML export strips UI chrome)
    const toolbar = document.createElement("div");
    toolbar.className = "inkmark-diagram-toolbar inkmark-code-toolbar";
    toolbar.setAttribute("contenteditable", "false");

    const meta = document.createElement("div");
    meta.className = "inkmark-diagram-meta";

    this.badgeEl = document.createElement("span");
    this.badgeEl.className = "inkmark-diagram-badge";
    this.badgeEl.textContent = this.kind === "mermaid" ? "Mermaid" : "PlantUML";

    this.statusEl = document.createElement("span");
    this.statusEl.className = "inkmark-diagram-status";

    meta.append(this.badgeEl, this.statusEl);

    const actions = document.createElement("div");
    actions.className = "inkmark-diagram-actions";

    this.retryBtn = document.createElement("button");
    this.retryBtn.type = "button";
    this.retryBtn.className = "inkmark-diagram-btn";
    this.retryBtn.textContent = "重试";
    this.retryBtn.style.display = "none";
    this.retryBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.renderNow(this.textarea.value);
    });

    this.copySvgBtn = document.createElement("button");
    this.copySvgBtn.type = "button";
    this.copySvgBtn.className = "inkmark-diagram-btn";
    this.copySvgBtn.textContent = "复制 SVG";
    this.copySvgBtn.disabled = true;
    this.copySvgBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.handleCopySvg();
    });

    this.toggleBtn = document.createElement("button");
    this.toggleBtn.type = "button";
    this.toggleBtn.className = "inkmark-diagram-btn";
    this.toggleBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setEditing(!this.isEditing, !this.isEditing);
    });

    actions.append(this.retryBtn, this.copySvgBtn, this.toggleBtn);
    toolbar.append(meta, actions);

    // Collapsible source code drawer (also tagged `inkmark-code-toolbar` for clean HTML export)
    const editorDrawer = document.createElement("div");
    editorDrawer.className = "inkmark-diagram-editor inkmark-code-toolbar";
    editorDrawer.setAttribute("contenteditable", "false");

    this.textarea = document.createElement("textarea");
    this.textarea.className = "inkmark-diagram-textarea";
    this.textarea.spellcheck = false;
    this.textarea.value = node.textContent;
    this.textarea.setAttribute(
      "aria-label",
      this.kind === "mermaid" ? "Mermaid 源码编辑器" : "PlantUML 源码编辑器"
    );
    this.textarea.placeholder =
      this.kind === "mermaid"
        ? "输入 Mermaid 图表代码，例如:\nflowchart TD\n  A[开始] --> B[结束]"
        : "输入 PlantUML 代码，例如:\n@startuml\nAlice -> Bob: Hello\n@enduml";

    this.textarea.addEventListener("input", () => {
      this.autoResizeTextarea();
      const code = this.textarea.value;
      this.syncSourceToProseMirror(code);
      this.scheduleRender(code);
    });

    this.textarea.addEventListener("keydown", (e) => this.handleTextareaKeyDown(e));

    const hintBar = document.createElement("div");
    hintBar.className = "inkmark-diagram-editor-hint";
    hintBar.textContent = "实时预览 · Esc 收起源码 · Cmd/Ctrl+Enter 跳出图表块";

    editorDrawer.append(this.textarea, hintBar);

    // Syntax / runtime error banner
    this.errorEl = document.createElement("div");
    this.errorEl.className = "inkmark-diagram-error inkmark-code-toolbar";
    this.errorEl.setAttribute("role", "alert");

    // SVG preview canvas (survives HTML export & PDF print cleanly!)
    this.previewEl = document.createElement("div");
    this.previewEl.className = "inkmark-diagram-preview";
    this.previewEl.title = "点击编辑图表源码";
    this.previewEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!this.isEditing) {
        this.setEditing(true, true);
      }
    });

    this.dom.append(toolbar, editorDrawer, this.errorEl, this.previewEl);

    this.outsideClickBound = (ev: MouseEvent) => {
      if (!this.isEditing) return;
      const target = ev.target as globalThis.Node | null;
      if (target && this.dom.contains(target)) return;
      if (this.textarea.value.trim().length > 0) {
        this.setEditing(false);
      }
    };

    this.syncEditingUi();
    this.autoResizeTextarea();

    this.unsubscribeRefresh = this.options.subscribeRefresh(() => {
      if (!this.destroyed) {
        void this.renderNow(this.textarea.value);
      }
    });

    void this.renderNow(node.textContent);
  }

  private setEditing(editing: boolean, focusTextarea = false): void {
    this.isEditing = editing;
    this.syncEditingUi();
    if (editing) {
      document.addEventListener("mousedown", this.outsideClickBound);
      this.autoResizeTextarea();
      if (focusTextarea) {
        requestAnimationFrame(() => {
          if (!this.destroyed && this.isEditing) {
            this.textarea.focus();
          }
        });
      }
    } else {
      document.removeEventListener("mousedown", this.outsideClickBound);
    }
  }

  private syncEditingUi(): void {
    this.dom.classList.toggle("is-editing", this.isEditing);
    this.toggleBtn.classList.toggle("is-active", this.isEditing);
    this.toggleBtn.textContent = this.isEditing ? "收起源码" : "编辑源码";
    this.toggleBtn.setAttribute("aria-expanded", String(this.isEditing));
    if (this.isEditing) {
      document.addEventListener("mousedown", this.outsideClickBound);
    }
  }

  private autoResizeTextarea(): void {
    const lineCount = Math.max(3, this.textarea.value.split("\n").length);
    this.textarea.rows = Math.min(24, lineCount + 1);
  }

  private handleTextareaKeyDown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.setEditing(false);
      this.view.focus();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      this.setEditing(false);
      this.exitBlockBelow();
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const start = this.textarea.selectionStart;
      const end = this.textarea.selectionEnd;
      const val = this.textarea.value;
      const next = `${val.slice(0, start)}  ${val.slice(end)}`;
      this.textarea.value = next;
      this.textarea.selectionStart = this.textarea.selectionEnd = start + 2;
      this.syncSourceToProseMirror(next);
      this.scheduleRender(next);
      return;
    }

    if (e.key === "Backspace" && this.textarea.value.length === 0) {
      const pos = this.getPos();
      if (typeof pos === "number") {
        e.preventDefault();
        e.stopPropagation();
        const { state, dispatch } = this.view;
        const paragraphType = state.schema.nodes.paragraph;
        if (paragraphType) {
          const tr = state.tr.replaceWith(
            pos,
            pos + this.node.nodeSize,
            paragraphType.create()
          );
          tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
          dispatch(tr.scrollIntoView());
          this.view.focus();
        }
      }
    }
  }

  private exitBlockBelow(): void {
    const pos = this.getPos();
    if (typeof pos !== "number") return;
    const { state, dispatch } = this.view;
    const afterPos = pos + this.node.nodeSize;
    const paragraphType = state.schema.nodes.paragraph;
    if (!paragraphType) return;

    const $after = state.doc.resolve(afterPos);
    if ($after.nodeAfter && $after.nodeAfter.isTextblock) {
      const tr = state.tr.setSelection(TextSelection.near(state.doc.resolve(afterPos + 1)));
      dispatch(tr.scrollIntoView());
      this.view.focus();
      return;
    }

    const tr = state.tr.insert(afterPos, paragraphType.create());
    tr.setSelection(TextSelection.near(tr.doc.resolve(afterPos + 1)));
    dispatch(tr.scrollIntoView());
    this.view.focus();
  }

  private syncSourceToProseMirror(nextCode: string): void {
    const pos = this.getPos();
    if (typeof pos !== "number") return;
    const currentNode = this.view.state.doc.nodeAt(pos);
    if (!currentNode || currentNode.type !== this.node.type) return;
    if (currentNode.textContent === nextCode) return;

    this.updatingFromEditor = true;
    try {
      const from = pos + 1;
      const to = pos + 1 + currentNode.content.size;
      const tr = this.view.state.tr;
      if (nextCode.length > 0) {
        tr.replaceWith(from, to, this.view.state.schema.text(nextCode));
      } else {
        tr.delete(from, to);
      }
      this.view.dispatch(tr);
      const updated = this.view.state.doc.nodeAt(pos);
      if (updated) {
        this.node = updated;
      }
    } finally {
      this.updatingFromEditor = false;
    }
  }

  private scheduleRender(source: string): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    const delay = this.kind === "mermaid" ? 220 : 450;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.renderNow(source);
    }, delay);
  }

  private async renderNow(source: string): Promise<void> {
    if (this.destroyed) return;

    const trimmed = source.trim();
    if (!trimmed) {
      this.renderSeq += 1;
      this.lastSvg = "";
      this.copySvgBtn.disabled = true;
      this.retryBtn.style.display = "none";
      this.statusEl.textContent = "";
      this.statusEl.classList.remove("is-error");
      this.errorEl.classList.remove("is-visible");
      this.errorEl.textContent = "";
      this.previewEl.innerHTML = `<div class="inkmark-diagram-placeholder">输入 ${
        this.kind === "mermaid" ? "Mermaid" : "PlantUML"
      } 代码以实时渲染图表</div>`;
      return;
    }

    const seq = ++this.renderSeq;
    this.statusEl.textContent = "渲染中...";
    this.statusEl.classList.remove("is-error");
    this.retryBtn.style.display = "none";

    if (!this.lastSvg) {
      this.previewEl.innerHTML = `<div class="inkmark-diagram-placeholder">正在渲染 ${
        this.kind === "mermaid" ? "Mermaid" : "PlantUML"
      } 图表...</div>`;
    }

    try {
      const svg = await renderDiagram(
        this.kind,
        trimmed,
        this.options.getRenderOptions()
      );
      if (this.destroyed || seq !== this.renderSeq) return;

      this.lastSvg = svg;
      this.copySvgBtn.disabled = false;
      this.retryBtn.style.display = "none";
      this.statusEl.textContent = "";
      this.statusEl.classList.remove("is-error");
      this.errorEl.classList.remove("is-visible");
      this.errorEl.textContent = "";
      this.previewEl.innerHTML = svg;
    } catch (err) {
      if (this.destroyed || seq !== this.renderSeq) return;

      const message =
        err instanceof Error ? err.message : String(err ?? "图表渲染失败");
      this.statusEl.textContent = "渲染失败";
      this.statusEl.classList.add("is-error");
      this.retryBtn.style.display = "";
      this.errorEl.textContent = message;
      this.errorEl.classList.add("is-visible");

      if (!this.lastSvg) {
        this.previewEl.innerHTML = `<div class="inkmark-diagram-placeholder">点击此处展开源码并修复语法</div>`;
      }
    }
  }

  private async handleCopySvg(): Promise<void> {
    if (!this.lastSvg) return;
    const copied = await copyTextToClipboard(this.lastSvg);
    if (!copied || this.destroyed) return;

    this.options.onSvgCopied?.();
    this.copySvgBtn.textContent = "已复制";
    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
    this.copyFeedbackTimer = setTimeout(() => {
      if (!this.destroyed) {
        this.copySvgBtn.textContent = "复制 SVG";
      }
    }, 1400);
  }

  update(updatedNode: ProseNode): boolean {
    if (updatedNode.type !== this.node.type) return false;
    const nextKind = getDiagramKind(updatedNode.attrs.language);
    if (!nextKind) return false;

    this.node = updatedNode;
    const kindChanged = nextKind !== this.kind;
    if (kindChanged) {
      this.kind = nextKind;
      this.dom.dataset.diagramKind = nextKind;
      this.badgeEl.textContent = nextKind === "mermaid" ? "Mermaid" : "PlantUML";
    }
    this.dom.dataset.language = String(updatedNode.attrs.language ?? nextKind);

    if (!this.updatingFromEditor && this.textarea.value !== updatedNode.textContent) {
      this.textarea.value = updatedNode.textContent;
      this.autoResizeTextarea();
      void this.renderNow(updatedNode.textContent);
    } else if (kindChanged) {
      void this.renderNow(updatedNode.textContent);
    }

    return true;
  }

  selectNode(): void {
    this.dom.classList.add("ProseMirror-selectednode");
  }

  deselectNode(): void {
    this.dom.classList.remove("ProseMirror-selectednode");
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
    document.removeEventListener("mousedown", this.outsideClickBound);
    this.unsubscribeRefresh();
  }
}

/**
 * Wraps Milkdown's `codeBlockComponent` NodeView so `mermaid`, `plantuml`, and `puml`
 * code blocks render via `DiagramBlockView`, while all other languages keep the native
 * Milkdown CodeMirror code block untouched.
 */
export function createDiagramBlockPlugin(options: DiagramPluginOptions) {
  return $view(codeBlockSchema.node, (ctx): NodeViewConstructor => {
    const existingEntries = ctx.get(nodeViewCtx);
    const existingCodeBlock = [...existingEntries]
      .reverse()
      .find(([id]) => id === codeBlockSchema.id)?.[1];

    return (node, view, getPos, decorations, innerDecorations) => {
      if (isDiagramLanguage(node.attrs.language)) {
        return new DiagramBlockView(node, view, getPos, options);
      }

      const fallbackCtor = existingCodeBlock ?? codeBlockView.view;
      const fallbackView = fallbackCtor(
        node,
        view,
        getPos,
        decorations,
        innerDecorations
      );

      if (fallbackView && typeof fallbackView.update === "function") {
        const origUpdate = fallbackView.update.bind(fallbackView);
        fallbackView.update = (updatedNode, decos, innerDecos) => {
          if (isDiagramLanguage(updatedNode.attrs.language)) {
            return false;
          }
          return origUpdate(updatedNode, decos, innerDecos);
        };
      }

      return fallbackView;
    };
  });
}
