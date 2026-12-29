import { renderPlantUml } from "./tauri";

export type DiagramKind = "mermaid" | "plantuml";
export type MermaidTheme = "dark" | "default" | "neutral";

export interface PlantUmlRenderConfig {
  mode: "local" | "server";
  path: string;
  serverUrl: string;
}

export interface DiagramRenderOptions {
  themeId: string;
  dark: boolean;
  plantuml: PlantUmlRenderConfig;
}

export function getDiagramKind(language: string | null | undefined): DiagramKind | null {
  const normalized = (language ?? "").trim().toLowerCase();
  if (normalized === "mermaid") return "mermaid";
  if (normalized === "plantuml" || normalized === "puml") return "plantuml";
  return null;
}

export function isDiagramLanguage(language: string | null | undefined): boolean {
  return getDiagramKind(language) !== null;
}

export function getMermaidTheme(themeId: string, dark: boolean): MermaidTheme {
  if (dark || themeId === "night") return "dark";
  if (themeId === "newsprint") return "neutral";
  return "default";
}

/**
 * Extracts and sanitizes an `<svg>...</svg>` fragment while preserving diagram `<style>`
 * and `<foreignObject>` elements required by Mermaid/PlantUML.
 */
export function sanitizeDiagramSvg(rawSvg: string): string {
  const start = rawSvg.indexOf("<svg");
  const end = rawSvg.lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("图表引擎未返回有效的 SVG 内容");
  }

  let svg = rawSvg.slice(start, end + "</svg>".length);

  // Strip any <script> blocks defensively
  svg = svg.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  svg = svg.replace(/<script\b[^>]*\/>/gi, "");

  // Strip inline event handlers (onclick=..., onload=..., etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Neutralize javascript: URLs in href / xlink:href attributes
  svg = svg.replace(
    /((?:xlink:)?href\s*=\s*)(["'])\s*javascript:[^"']*\2/gi,
    '$1$2#$2'
  );

  return svg;
}

// Lazy-loaded Mermaid singleton + serialized queue to prevent global theme races
type MermaidApi = typeof import("mermaid").default;

let mermaidModulePromise: Promise<MermaidApi> | null = null;
let lastInitializedTheme: MermaidTheme | null = null;
let mermaidRenderCounter = 0;
let mermaidQueue: Promise<unknown> = Promise.resolve();

const SVG_CACHE_LIMIT = 60;
const svgCache = new Map<string, string>();

function getCachedSvg(key: string): string | undefined {
  const hit = svgCache.get(key);
  if (hit !== undefined) {
    // Refresh insertion order (LRU)
    svgCache.delete(key);
    svgCache.set(key, hit);
  }
  return hit;
}

function setCachedSvg(key: string, svg: string): void {
  if (svgCache.size >= SVG_CACHE_LIMIT) {
    const oldestKey = svgCache.keys().next().value;
    if (oldestKey !== undefined) {
      svgCache.delete(oldestKey);
    }
  }
  svgCache.set(key, svg);
}

export function clearDiagramCache(): void {
  svgCache.clear();
}

async function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import("mermaid").then((mod) => mod.default);
  }
  return mermaidModulePromise;
}

function formatMermaidError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message.replace(/^Error:\s*/i, "").trim();
  }
  if (typeof err === "string" && err.trim()) {
    return err.trim();
  }
  return "Mermaid 语法解析失败，请检查图表代码";
}

export async function renderMermaidSvg(
  source: string,
  themeId: string,
  dark: boolean
): Promise<string> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error("Mermaid 图表代码为空");
  }

  const mermaidTheme = getMermaidTheme(themeId, dark);
  const cacheKey = `mermaid:${mermaidTheme}:${trimmed}`;
  const cached = getCachedSvg(cacheKey);
  if (cached) return cached;

  const task = mermaidQueue.then(async () => {
    const cachedInside = getCachedSvg(cacheKey);
    if (cachedInside) return cachedInside;

    const mermaid = await loadMermaid();
    if (lastInitializedTheme !== mermaidTheme) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: mermaidTheme,
        suppressErrorRendering: true,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif',
      });
      lastInitializedTheme = mermaidTheme;
    }

    mermaidRenderCounter += 1;
    const renderId = `inkmark-mermaid-${mermaidRenderCounter}`;

    try {
      const result = await mermaid.render(renderId, trimmed);
      const cleanSvg = sanitizeDiagramSvg(result.svg);
      setCachedSvg(cacheKey, cleanSvg);
      return cleanSvg;
    } catch (err) {
      throw new Error(formatMermaidError(err));
    } finally {
      if (typeof document !== "undefined") {
        document.getElementById(renderId)?.remove();
        document.getElementById(`d${renderId}`)?.remove();
      }
    }
  });

  // Keep queue alive even when an individual diagram has a syntax error
  mermaidQueue = task.catch(() => undefined);
  return task;
}

export async function renderPlantUmlSvg(
  source: string,
  config: PlantUmlRenderConfig
): Promise<string> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error("PlantUML 图表代码为空");
  }

  const cacheKey = `plantuml:${config.mode}:${config.path}:${config.serverUrl}:${trimmed}`;
  const cached = getCachedSvg(cacheKey);
  if (cached) return cached;

  const rawSvg = await renderPlantUml(
    trimmed,
    config.mode,
    config.path,
    config.serverUrl
  );
  const cleanSvg = sanitizeDiagramSvg(rawSvg);
  setCachedSvg(cacheKey, cleanSvg);
  return cleanSvg;
}

export async function renderDiagram(
  kind: DiagramKind,
  source: string,
  options: DiagramRenderOptions
): Promise<string> {
  if (kind === "mermaid") {
    return renderMermaidSvg(source, options.themeId, options.dark);
  }
  return renderPlantUmlSvg(source, options.plantuml);
}
