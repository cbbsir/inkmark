import { escapeHtml, fromLocalImageUrl, isRemoteOrDataUrl } from "./markdown";
import { pickSaveHtmlPath, readImageBase64, writeTextExport, isTauriRuntime } from "./tauri";

export interface ExportHtmlOptions {
  title: string;
  bodyHtml: string;
  themeCss: string;
  customCss?: string;
  docPath?: string | null;
  inlineLocalImages?: boolean;
}

/**
 * Generates a self-contained HTML5 document with active theme CSS inlined.
 */
export function buildStandaloneHtml(options: ExportHtmlOptions): string {
  const safeTitle = escapeHtml(options.title || "MdEditor Document");
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
${options.themeCss}
${options.customCss ?? ""}
body {
  margin: 0;
  padding: 40px 24px;
  background: var(--bg-primary, #ffffff);
  color: var(--text-primary, #24292f);
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  line-height: 1.75;
}
.inkmark-export-container {
  max-width: 860px;
  margin: 0 auto;
}
.inkmark-export-container img {
  max-width: 100%;
  height: auto;
  border-radius: 6px;
}
.inkmark-export-container pre {
  padding: 14px 16px;
  border-radius: 8px;
  overflow-x: auto;
  background: var(--code-bg, #f6f8fa);
}
.inkmark-export-container table {
  border-collapse: collapse;
  width: 100%;
  margin: 16px 0;
}
.inkmark-export-container th,
.inkmark-export-container td {
  border: 1px solid var(--border-color, #d0d7de);
  padding: 8px 12px;
}
  </style>
</head>
<body>
  <article class="inkmark-export-container inkmark-prose">
${options.bodyHtml}
  </article>
</body>
</html>
`;
}

/**
 * Cleans ProseMirror / Milkdown editor artifacts from cloned DOM before export or rich-text copy.
 */
export function extractCleanProseHtml(proseElement: HTMLElement): string {
  const clone = proseElement.cloneNode(true) as HTMLElement;
  // Remove UI widgets (code-block language selector / copy button, table handles)
  clone
    .querySelectorAll(
      ".inkmark-code-toolbar, .tools-button-group, .button-group, .handle, .ProseMirror-trailingBreak, [contenteditable='false'] button"
    )
    .forEach((el) => el.remove());

  clone.querySelectorAll("[contenteditable]").forEach((el) => {
    el.removeAttribute("contenteditable");
  });
  clone.querySelectorAll(".inkmark-active-block").forEach((el) => {
    el.classList.remove("inkmark-active-block");
  });

  return clone.innerHTML;
}

/**
 * Collects currently active theme CSS rules from loaded stylesheets for standalone export.
 */
export function collectActiveThemeCss(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules);
      for (const rule of rules) {
        const text = rule.cssText;
        if (
          text.includes("--bg-primary") ||
          text.includes(".inkmark-prose") ||
          text.includes("data-theme")
        ) {
          chunks.push(text);
        }
      }
    } catch {
      // Skip cross-origin sheets if any
    }
  }
  return chunks.join("\n");
}

/**
 * Replaces `inkmark-local://` or relative image srcs with embedded data URLs for portable HTML export.
 */
export async function embedLocalImagesInHtml(
  html: string,
  docPath: string | null
): Promise<string> {
  if (!docPath) return html;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  const imgs = Array.from(wrapper.querySelectorAll("img"));

  for (const img of imgs) {
    const rawSrc = img.getAttribute("src") ?? "";
    const restored = fromLocalImageUrl(rawSrc, docPath);
    if (!restored || isRemoteOrDataUrl(restored)) continue;
    try {
      const dataUrl = await readImageBase64(docPath, restored);
      img.setAttribute("src", dataUrl);
    } catch {
      img.setAttribute("src", restored);
    }
  }
  return wrapper.innerHTML;
}

export async function exportDocumentAsHtml(
  title: string,
  proseEl: HTMLElement,
  docPath: string | null,
  customCss: string
): Promise<boolean> {
  const baseName = title.replace(/\.(md|markdown|mdown|mkd)$/i, "") || "document";
  const cleanHtml = extractCleanProseHtml(proseEl);
  const embeddedHtml = await embedLocalImagesInHtml(cleanHtml, docPath);
  const fullHtml = buildStandaloneHtml({
    title: baseName,
    bodyHtml: embeddedHtml,
    themeCss: collectActiveThemeCss(),
    customCss,
    docPath,
  });

  if (!isTauriRuntime()) {
    const blob = new Blob([fullHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${baseName}.html`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }

  const target = await pickSaveHtmlPath(`${baseName}.html`);
  if (!target) return false;
  await writeTextExport(target, fullHtml);
  return true;
}

export function exportDocumentAsPdf(): void {
  window.print();
}

export async function copyDocumentAsRichText(proseEl: HTMLElement): Promise<boolean> {
  const cleanHtml = extractCleanProseHtml(proseEl);
  const styledHtml = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.7;color:#1f2328;">${cleanHtml}</div>`;
  const plainText = proseEl.innerText || proseEl.textContent || "";

  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const item = new ClipboardItem({
      "text/html": new Blob([styledHtml], { type: "text/html" }),
      "text/plain": new Blob([plainText], { type: "text/plain" }),
    });
    await navigator.clipboard.write([item]);
    return true;
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plainText);
    return true;
  }
  return false;
}
