import { describe, expect, it, beforeEach } from "vitest";
import {
  clearDiagramCache,
  getDiagramKind,
  getMermaidTheme,
  isDiagramLanguage,
  renderPlantUmlSvg,
  sanitizeDiagramSvg,
} from "./diagram";
import { extractCleanProseHtml } from "./export";

describe("diagram language & theme helpers", () => {
  it("recognizes mermaid, plantuml, and puml case-insensitively", () => {
    expect(getDiagramKind("mermaid")).toBe("mermaid");
    expect(getDiagramKind("  Mermaid ")).toBe("mermaid");
    expect(getDiagramKind("plantuml")).toBe("plantuml");
    expect(getDiagramKind("PUML")).toBe("plantuml");

    expect(isDiagramLanguage("mermaid")).toBe(true);
    expect(isDiagramLanguage("puml")).toBe(true);
    expect(isDiagramLanguage("typescript")).toBe(false);
    expect(isDiagramLanguage("")).toBe(false);
    expect(isDiagramLanguage(null)).toBe(false);
  });

  it("maps MdEditor themes to matching Mermaid themes", () => {
    expect(getMermaidTheme("night", true)).toBe("dark");
    expect(getMermaidTheme("custom", true)).toBe("dark");
    expect(getMermaidTheme("newsprint", false)).toBe("neutral");
    expect(getMermaidTheme("github", false)).toBe("default");
  });
});

describe("sanitizeDiagramSvg", () => {
  it("extracts SVG fragment and preserves style and foreignObject while stripping scripts/handlers", () => {
    const dirty = `<?xml version="1.0" encoding="UTF-8"?>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">
        <style>.node { fill: #fff; }</style>
        <script>alert("xss")</script>
        <a xlink:href="javascript:alert(2)" onclick="evil()">
          <foreignObject width="50" height="20"><div>Label</div></foreignObject>
        </a>
      </svg>`;

    const clean = sanitizeDiagramSvg(dirty);
    expect(clean.startsWith("<svg")).toBe(true);
    expect(clean.endsWith("</svg>")).toBe(true);
    expect(clean).toContain("<style>.node { fill: #fff; }</style>");
    expect(clean).toContain("<foreignObject");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onload=");
    expect(clean).not.toContain("onclick=");
    expect(clean).not.toContain("javascript:");
  });

  it("throws when input does not contain a valid SVG element", () => {
    expect(() => sanitizeDiagramSvg("<div>not svg</div>")).toThrow();
  });
});

describe("PlantUML browser preview fallback", () => {
  beforeEach(() => {
    clearDiagramCache();
  });

  it("returns a clean placeholder SVG in non-Tauri browser environments", async () => {
    const svg = await renderPlantUmlSvg("@startuml\nAlice -> Bob: Hi\n@enduml", {
      mode: "local",
      path: "",
      serverUrl: "",
    });

    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("PlantUML");
    expect(svg).toContain("Alice -&gt; Bob: Hi");
  });

  it("rejects empty PlantUML source", async () => {
    await expect(
      renderPlantUmlSvg("   ", { mode: "local", path: "", serverUrl: "" })
    ).rejects.toThrow();
  });
});

describe("diagram HTML export compatibility", () => {
  it("keeps rendered SVG while stripping diagram toolbar, source editor, and error chrome", () => {
    const prose = document.createElement("div");
    prose.innerHTML = `
      <div class="inkmark-diagram-block" data-diagram-kind="mermaid" contenteditable="false">
        <div class="inkmark-diagram-toolbar inkmark-code-toolbar">
          <span class="inkmark-diagram-badge">Mermaid</span>
          <button>编辑源码</button>
          <button>复制 SVG</button>
        </div>
        <div class="inkmark-diagram-editor inkmark-code-toolbar">
          <textarea>flowchart TD\nA-->B</textarea>
        </div>
        <div class="inkmark-diagram-error inkmark-code-toolbar"></div>
        <div class="inkmark-diagram-preview">
          <svg viewBox="0 0 120 60"><rect width="120" height="60"/></svg>
        </div>
      </div>
    `;

    const clean = extractCleanProseHtml(prose);
    expect(clean).toContain("<svg viewBox=\"0 0 120 60\">");
    expect(clean).not.toContain("inkmark-diagram-toolbar");
    expect(clean).not.toContain("inkmark-diagram-editor");
    expect(clean).not.toContain("<textarea");
    expect(clean).not.toContain("编辑源码");
  });
});
