import type { OutlineItem, WordStats } from "../types";

export const BUILTIN_THEMES = [
  { id: "github", name: "GitHub", label: "GitHub（亮色）" },
  { id: "night", name: "Night", label: "Night（暗夜）" },
  { id: "newsprint", name: "Newsprint", label: "Newsprint（护眼米纸）" },
] as const;

export function getFileNameFromPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function getDirNameFromPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(0, idx) : "";
}

export function joinPath(base: string, ...segments: string[]): string {
  const parts = [base, ...segments]
    .map((p) => p.replace(/\\/g, "/"))
    .filter((p) => p.length > 0);
  if (parts.length === 0) return "";
  const joined = parts.join("/");
  // Collapse duplicate slashes while preserving leading slash
  const leadingSlash = joined.startsWith("/");
  const clean = joined
    .split("/")
    .reduce<string[]>((acc, seg) => {
      if (!seg || seg === ".") return acc;
      if (seg === "..") {
        if (acc.length > 0 && acc[acc.length - 1] !== "..") {
          acc.pop();
        } else if (!leadingSlash) {
          acc.push("..");
        }
        return acc;
      }
      acc.push(seg);
      return acc;
    }, [])
    .join("/");
  return leadingSlash ? `/${clean}` : clean;
}

/**
 * Extracts ATX headings (# to ######) while skipping fenced code blocks (``` or ~~~).
 */
export function extractOutline(markdown: string): OutlineItem[] {
  const lines = markdown.split(/\r?\n/);
  const items: OutlineItem[] = [];
  let inFence = false;
  let fenceMarker = "";
  let headingIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (fenceMarker === marker && line.trim().startsWith(fenceMarker.repeat(3))) {
        inFence = false;
        fenceMarker = "";
      }
      continue;
    }

    if (inFence) continue;

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2]
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/[`*_~]/g, "")
        .trim();
      items.push({
        id: `heading-${headingIndex}`,
        level,
        text: rawText || "(空标题)",
        line: i + 1,
        headingIndex,
      });
      headingIndex += 1;
    }
  }

  return items;
}

/**
 * CJK + Latin hybrid word counter that strips Markdown syntax tokens.
 */
export function countWords(markdown: string): WordStats {
  const lines = markdown.length === 0 ? 0 : markdown.split(/\r?\n/).length;

  const plain = markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?/, "").replace(/```$/, ""))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*[-*+>]\s+/gm, "")
    .replace(/[*_~`|>]/g, " ");

  const cjkMatches = plain.match(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;

  const withoutCjk = plain.replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g, " ");
  const latinMatches = withoutCjk.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  const latinWords = latinMatches ? latinMatches.length : 0;

  const words = cjkChars + latinWords;
  const characters = plain.replace(/\s+/g, "").length;
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 260));

  return {
    words,
    cjkChars,
    latinWords,
    characters,
    lines,
    readingMinutes,
  };
}

export function isRemoteOrDataUrl(src: string): boolean {
  return /^(https?:|data:|blob:|inkmark-local:|asset:)/i.test(src.trim());
}

/**
 * Converts a relative image path inside `docPath` into an `inkmark-local://` display URL.
 */
export function toLocalImageUrl(src: string, docPath: string | null): string {
  const trimmed = src.trim();
  if (!trimmed || isRemoteOrDataUrl(trimmed) || !docPath) {
    return trimmed;
  }
  const absPath = trimmed.startsWith("/")
    ? trimmed
    : joinPath(getDirNameFromPath(docPath), trimmed);
  return `inkmark-local://localhost/file?path=${encodeURIComponent(absPath)}`;
}

/**
 * Reverses an `inkmark-local://` URL back to a clean portable relative path when possible.
 */
export function fromLocalImageUrl(src: string, docPath: string | null): string {
  const trimmed = src.trim();
  if (!trimmed.startsWith("inkmark-local://")) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    const absPath = url.searchParams.get("path");
    if (!absPath) return trimmed;
    if (!docPath) return absPath;

    const docDir = getDirNameFromPath(docPath);
    if (docDir && absPath.startsWith(`${docDir}/`)) {
      return `./${absPath.slice(docDir.length + 1)}`;
    }
    return absPath;
  } catch {
    return trimmed;
  }
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const WELCOME_MARKDOWN = `# 欢迎使用 MdEditor

> 简洁、轻量、本地离线优先的类 Typora Markdown 写作工具。

## 核心能力速览

- [x] **所见即所得（WYSIWYG）**：基于 Milkdown (ProseMirror + Remark)，输入 \`# \`、\`**加粗**\`、\`- [ ] \` 即时渲染
- [x] **源码模式一键切换**：按 \`Cmd+/\`（或点击左下角 \`</>\`）在所见即所得与 CodeMirror 源码间无缝往返
- [x] **完整 GFM 套件**：可视化表格编辑、任务列表、删除线（~~旧内容~~）、语法高亮代码块与一键复制
- [x] **经典工作区体验**：左侧支持「文件树 / 文档大纲 / 全局搜索」，顶部支持多标签页与自动保存
- [x] **本地资源离线归档**：粘贴截图或拖入图片自动保存到 \`./assets/\`，文档随目录无损迁移
- [ ] **主题与沉浸写作**：内置 GitHub / Night / Newsprint 三套主题，支持自定义 CSS、专注模式（\`F8\`）与打字机模式（\`F9\`）

## 可视化表格示例

| 快捷键 | 功能说明 | 适用模式 |
| :--- | :--- | :---: |
| \`Cmd + N\` | 新建文档标签页 | 全局 |
| \`Cmd + O\` | 打开本地 Markdown 文件 | 全局 |
| \`Cmd + Shift + O\` | 打开文件夹工作区 | 全局 |
| \`Cmd + /\` | 切换源码模式 / 所见即所得 | 编辑器 |
| \`Cmd + F\` | 文内查找与替换 | 编辑器 |
| \`Cmd + Shift + F\` | 工作区全文搜索 | 工作区 |

## 代码块示例

\`\`\`typescript
function greet(name: string): string {
  return \`Hello, \${name}! Welcome to MdEditor.\`;
}

console.log(greet("Typora Lover"));
\`\`\`

## 图表渲染示例（Mermaid）

\`\`\`mermaid
flowchart LR
  A[Markdown 源码] --> B[MdEditor 实时解析]
  B --> C{图表引擎}
  C -->|离线内置| D[Mermaid SVG]
  C -->|本地或服务| E[PlantUML SVG]
\`\`\`

---

点击顶部菜单 **文件 → 打开文件夹** 或直接将本地 \`.md\` 文件拖入窗口即可开始写作。
`;
