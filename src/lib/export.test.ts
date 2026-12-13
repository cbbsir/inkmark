import { describe, expect, it } from "vitest";
import { buildStandaloneHtml, extractCleanProseHtml } from "./export";

describe("export utilities", () => {
  it("builds a complete standalone HTML5 document with theme CSS inlined", () => {
    const html = buildStandaloneHtml({
      title: "My <Notes>",
      bodyHtml: "<h1>Hello</h1><p>World</p>",
      themeCss: ":root { --bg-primary: #ffffff; }",
      customCss: ".inkmark-prose h1 { color: teal; }",
    });

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<title>My &lt;Notes&gt;</title>");
    expect(html).toContain("--bg-primary: #ffffff;");
    expect(html).toContain("color: teal;");
    expect(html).toContain("<h1>Hello</h1><p>World</p>");
  });

  it("strips editor UI artifacts and contenteditable attributes from prose DOM", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <div class="inkmark-active-block" contenteditable="true">
        <h1>Heading</h1>
        <div class="inkmark-code-toolbar"><button>Copy</button></div>
        <p>Paragraph text</p>
      </div>
    `;
    const clean = extractCleanProseHtml(container);
    expect(clean).toContain("<h1>Heading</h1>");
    expect(clean).toContain("<p>Paragraph text</p>");
    expect(clean).not.toContain("inkmark-code-toolbar");
    expect(clean).not.toContain("contenteditable");
    expect(clean).not.toContain("inkmark-active-block");
  });
});
