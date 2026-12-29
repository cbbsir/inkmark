import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  AppSettings,
  FileData,
  FileTreeNode,
  SavedImageResult,
  SearchMatch,
} from "../types";
import { DEFAULT_SETTINGS, WELCOME_MARKDOWN } from "../types_fallback";
import { escapeHtml } from "./markdown";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

// In-memory mock fallback for browser preview & Vitest environments
const mockFs = new Map<string, string>([
  ["/demo/欢迎使用.md", WELCOME_MARKDOWN],
  [
    "/demo/开发笔记.md",
    "# 开发笔记\n\n## 架构要点\n\n- Tauri v2 + Rust 原子落盘\n- Milkdown v7 GFM 双向序列化\n\n## 待办\n\n- [x] 文件树\n- [ ] 发布 v0.1.0\n",
  ],
  [
    "/demo/指南/快捷键清单.md",
    "# 快捷键清单\n\n- `Cmd+/` 切换源码模式\n- `Cmd+F` 文内查找\n- `F8` 专注模式\n- `F9` 打字机模式\n",
  ],
]);

let mockSettings: AppSettings = { ...DEFAULT_SETTINGS };

export async function readMarkdownFile(path: string): Promise<FileData> {
  if (!isTauriRuntime()) {
    const content = mockFs.get(path) ?? "";
    return { path, content, modifiedMs: Date.now() };
  }
  return invoke<FileData>("read_markdown_file", { path });
}

export async function writeMarkdownFile(path: string, content: string): Promise<number> {
  if (!isTauriRuntime()) {
    mockFs.set(path, content);
    return Date.now();
  }
  return invoke<number>("write_markdown_file", { path, content });
}

export async function listWorkspaceTree(root: string): Promise<FileTreeNode[]> {
  if (!isTauriRuntime()) {
    return [
      {
        name: "指南",
        path: "/demo/指南",
        isDir: true,
        children: [
          {
            name: "快捷键清单.md",
            path: "/demo/指南/快捷键清单.md",
            isDir: false,
          },
        ],
      },
      { name: "欢迎使用.md", path: "/demo/欢迎使用.md", isDir: false },
      { name: "开发笔记.md", path: "/demo/开发笔记.md", isDir: false },
    ];
  }
  return invoke<FileTreeNode[]>("list_workspace_tree", { root });
}

export async function createFile(path: string, initialContent = ""): Promise<FileData> {
  if (!isTauriRuntime()) {
    mockFs.set(path, initialContent);
    return { path, content: initialContent, modifiedMs: Date.now() };
  }
  return invoke<FileData>("create_file", { path, initialContent });
}

export async function createDirectory(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("create_directory", { path });
}

export async function renamePath(oldPath: string, newPath: string): Promise<void> {
  if (!isTauriRuntime()) {
    const data = mockFs.get(oldPath);
    if (data !== undefined) {
      mockFs.delete(oldPath);
      mockFs.set(newPath, data);
    }
    return;
  }
  return invoke<void>("rename_path", { oldPath, newPath });
}

export async function deletePath(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    mockFs.delete(path);
    return;
  }
  return invoke<void>("delete_path", { path });
}

export async function saveImageAsset(
  docPath: string,
  fileName: string,
  bytes: number[],
  strategy: string
): Promise<SavedImageResult> {
  if (!isTauriRuntime()) {
    const folder = strategy === "filename_assets" ? "doc.assets" : "assets";
    return {
      relativePath: `./${folder}/${fileName}`,
      absolutePath: `/demo/${folder}/${fileName}`,
    };
  }
  return invoke<SavedImageResult>("save_image_asset", {
    docPath,
    fileName,
    bytes,
    strategy,
  });
}

export async function readImageBase64(docPath: string, srcPath: string): Promise<string> {
  if (!isTauriRuntime()) return srcPath;
  return invoke<string>("read_image_base64", { docPath, srcPath });
}

export async function writeTextExport(path: string, content: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("write_text_export", { path, content });
}

export async function searchWorkspace(
  root: string,
  query: string,
  caseSensitive: boolean
): Promise<SearchMatch[]> {
  if (!isTauriRuntime()) {
    if (!query) return [];
    const results: SearchMatch[] = [];
    const needle = caseSensitive ? query : query.toLowerCase();
    for (const [path, content] of mockFs.entries()) {
      const fileName = path.split("/").pop() ?? path;
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        const hay = caseSensitive ? line : line.toLowerCase();
        const pos = hay.indexOf(needle);
        if (pos >= 0) {
          results.push({
            path,
            fileName,
            lineNumber: idx + 1,
            lineText: line,
            matchStart: pos,
            matchEnd: pos + needle.length,
          });
        }
      });
    }
    return results;
  }
  return invoke<SearchMatch[]>("search_workspace", { root, query, caseSensitive });
}

export async function watchWorkspace(root: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("watch_workspace", { root });
}

export async function watchFile(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("watch_file", { path });
}

export async function loadSettings(): Promise<AppSettings> {
  if (!isTauriRuntime()) return { ...mockSettings };
  return invoke<AppSettings>("load_settings");
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!isTauriRuntime()) {
    mockSettings = { ...settings };
    return;
  }
  return invoke<void>("save_settings", { settings });
}

export async function listCustomThemes(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("list_custom_themes");
}

export async function readCustomTheme(name: string): Promise<string> {
  if (!isTauriRuntime()) return "";
  return invoke<string>("read_custom_theme", { name });
}

export async function getThemesFolderPath(): Promise<string> {
  if (!isTauriRuntime()) return "";
  return invoke<string>("get_themes_folder_path");
}

export async function getInitialFiles(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("get_initial_files");
}

export async function pickMarkdownFile(): Promise<string | null> {
  if (!isTauriRuntime()) return "/demo/开发笔记.md";
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickWorkspaceFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return "/demo";
  const selected = await open({
    multiple: false,
    directory: true,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickSaveMarkdownPath(defaultPath?: string): Promise<string | null> {
  if (!isTauriRuntime()) return defaultPath ?? "/demo/untitled.md";
  return save({
    defaultPath,
    filters: [{ name: "Markdown", extensions: ["md"] }],
  });
}

export async function pickSaveHtmlPath(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return save({
    defaultPath: defaultName.endsWith(".html") ? defaultName : `${defaultName}.html`,
    filters: [{ name: "HTML Document", extensions: ["html"] }],
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await openUrl(url);
}

export async function openInSystemFileManager(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await openPath(path);
}

export async function setWindowTitle(title: string): Promise<void> {
  if (!isTauriRuntime()) {
    document.title = title;
    return;
  }
  await getCurrentWindow().setTitle(title);
}

export async function listenEvent<T>(
  eventName: string,
  handler: (payload: T) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<T>(eventName, (event) => handler(event.payload));
}

function buildBrowserPlantUmlPlaceholderSvg(
  source: string,
  mode: "local" | "server",
  serverUrl: string
): string {
  const previewLines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 4)
    .map((line) => (line.length > 56 ? `${line.slice(0, 53)}...` : line));

  const modeLabel =
    mode === "server"
      ? `服务器模式${serverUrl ? ` (${serverUrl})` : "（未配置地址）"}`
      : "本地模式（桌面端自动调用 plantuml）";

  const height = 104 + previewLines.length * 20;
  const codeLinesSvg = previewLines
    .map(
      (line, idx) =>
        `<text x="24" y="${90 + idx * 20}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="currentColor" opacity="0.82">${escapeHtml(line)}</text>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 ${height}" width="560" height="${height}" role="img" aria-label="PlantUML 预览占位图">
  <rect x="2" y="2" width="556" height="${height - 4}" rx="10" fill="none" stroke="currentColor" stroke-opacity="0.24" stroke-width="1.5" stroke-dasharray="6 4"/>
  <rect x="20" y="18" width="84" height="22" rx="11" fill="currentColor" fill-opacity="0.1"/>
  <text x="62" y="33" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11.5" font-weight="600" fill="currentColor">PlantUML</text>
  <text x="116" y="33" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" fill="currentColor" opacity="0.72">浏览器预览占位图 · ${escapeHtml(modeLabel)}</text>
  <line x1="20" y1="54" x2="540" y2="54" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>
  ${codeLinesSvg}
</svg>`;
}

export async function renderPlantUml(
  source: string,
  mode: "local" | "server",
  customPath: string,
  serverUrl: string
): Promise<string> {
  if (!isTauriRuntime()) {
    if (!source.trim()) {
      throw new Error("PlantUML 图表代码为空");
    }
    return buildBrowserPlantUmlPlaceholderSvg(source, mode, serverUrl);
  }
  return invoke<string>("render_plantuml", {
    source,
    mode,
    customPath,
    serverUrl,
  });
}
