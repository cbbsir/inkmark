import { describe, expect, it } from "vitest";
import {
  countWords,
  extractOutline,
  fromLocalImageUrl,
  joinPath,
  toLocalImageUrl,
} from "./markdown";

describe("extractOutline", () => {
  it("extracts ATX headings across levels and ignores fenced code block comments", () => {
    const md = [
      "# 主标题",
      "正文内容",
      "```bash",
      "# 这不是标题，这是 Shell 注释",
      "## 也不是标题",
      "```",
      "## 第二章 **加粗** 与 `代码`",
      "~~~python",
      "# Python 注释",
      "~~~",
      "### [链接标题](https://example.com)",
    ].join("\n");

    const outline = extractOutline(md);
    expect(outline).toHaveLength(3);
    expect(outline[0]).toMatchObject({ level: 1, text: "主标题", line: 1, headingIndex: 0 });
    expect(outline[1]).toMatchObject({ level: 2, text: "第二章 加粗 与 代码", line: 7, headingIndex: 1 });
    expect(outline[2]).toMatchObject({ level: 3, text: "链接标题", line: 11, headingIndex: 2 });
  });
});

describe("countWords", () => {
  it("accurately counts hybrid CJK characters and English words", () => {
    const md = "# 标题\n\n你好世界 Hello World\n- [x] **Markdown** 测试";
    const stats = countWords(md);
    // CJK: 标 题 你 好 世 界 测 试 = 8
    // Latin: Hello, World, Markdown = 3
    expect(stats.cjkChars).toBe(8);
    expect(stats.latinWords).toBe(3);
    expect(stats.words).toBe(11);
    expect(stats.readingMinutes).toBe(1);
    expect(stats.lines).toBe(4);
  });

  it("returns zeroes for empty document", () => {
    const stats = countWords("");
    expect(stats.words).toBe(0);
    expect(stats.lines).toBe(0);
    expect(stats.readingMinutes).toBe(0);
  });
});

describe("local relative image URL resolution", () => {
  it("resolves relative paths to inkmark-local:// and restores cleanly", () => {
    const docPath = "/Users/demo/notes/guide.md";
    const displayUrl = toLocalImageUrl("./assets/shot.png", docPath);
    expect(displayUrl.startsWith("inkmark-local://localhost/file?path=")).toBe(true);
    expect(decodeURIComponent(displayUrl)).toContain("/Users/demo/notes/assets/shot.png");

    const restored = fromLocalImageUrl(displayUrl, docPath);
    expect(restored).toBe("./assets/shot.png");
  });

  it("keeps remote and data URLs untouched", () => {
    const docPath = "/Users/demo/notes/guide.md";
    expect(toLocalImageUrl("https://example.com/a.png", docPath)).toBe("https://example.com/a.png");
    expect(toLocalImageUrl("data:image/png;base64,AAA", docPath)).toBe("data:image/png;base64,AAA");
  });

  it("normalizes parent segments in joinPath", () => {
    expect(joinPath("/Users/demo/notes", "../shared/pic.png")).toBe("/Users/demo/shared/pic.png");
  });
});
