// Tests for the custom half of src/markdown.js: the sanitizer that rebuilds
// marked's output, and analyzeSource / window.markdownSourceMap.
// Run with: node --test tests/*.test.mjs  (Node and Python 3 only, no dependencies)

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMarkdown, serialize, findAll } from "./dom-shim.mjs";

const md = loadMarkdown();
const render = (source) => md.renderMarkdown(source);
const html = (source) => serialize(render(source));

function allElements(node, out = []) {
  for (const child of node.childNodes) {
    if (child.nodeType === 1) {
      out.push(child, ...allElements(child));
    }
  }
  return out;
}

test("allowed markup survives rendering", () => {
  const out = html("# Title\n\nHello **world**, *you*, ~~gone~~ and `code`.\n\n> quote\n\n- one\n- two\n");
  assert.match(out, /<h1[^>]*>Title<\/h1>/);
  assert.match(out, /<strong>world<\/strong>/);
  assert.match(out, /<em>you<\/em>/);
  assert.match(out, /<del>gone<\/del>/);
  assert.match(out, /<code>code<\/code>/);
  assert.match(out, /<blockquote/);
  assert.match(out, /<li>one<\/li>/);
});

test("callout preview styles recognised directives without changing ordinary quotes or exported markup", () => {
  const source = ["> [!NOTE]  ", "> Read **this** <script>alert(1)</script>", "> - [x] Ready",
    "", "> [!WARNING]", "> Avoid surprises.", "", "> \\[!TIP]", "", "> [!UNKNOWN]", "", "```", "> [!NOTE]", "```"].join("\n");
  const preview = md.renderMarkdown(source, { callouts: true });
  const [note, warning, escaped, unknown] = findAll(preview, "blockquote");
  assert.equal(note.dataset.callout, "note");
  assert.equal(warning.dataset.callout, "warning");
  assert.equal(escaped.dataset.callout, undefined);
  assert.equal(unknown.dataset.callout, undefined);
  assert.equal(note.firstChild.className, "markdown-callout-title");
  assert.doesNotMatch(note.textContent, /\[!NOTE\]/);
  assert.equal(findAll(note, "strong")[0].textContent, "this");
  assert.equal(findAll(note, "script").length, 0);
  assert.equal(md.markdownTaskOffset(findAll(note, "input")[0]), source.indexOf("[x]") + 1);
  assert.equal(findAll(preview, "code")[0].textContent.trim(), "> [!NOTE]");
  assert.doesNotMatch(html(source), /markdown-callout/);
  assert.match(html(source), /\[!NOTE\]/);
});

test("list continuation uses Markdown structure, preserves nesting, and starts fresh tasks", () => {
  const edit = (value, offset = value.length) => {
    const change = md.markdownListContinuation(value, offset);
    if (!change) return null;
    return value.slice(0, change.from) + change.text + value.slice(change.to);
  };
  assert.equal(edit("- item"), "- item\n- ");
  assert.equal(edit("09) previous\n10) item"), "09) previous\n10) item\n11) ");
  assert.equal(edit("- main\n  - [x] nested"), "- main\n  - [x] nested\n  - [ ] ");
  assert.equal(edit("> - [X] quoted"), "> - [X] quoted\n> - [ ] ");
  assert.equal(edit("- item\n- [ ] "), "- item\n");
  assert.equal(edit("> - "), "> ");
  assert.equal(edit("- split", 4), "- sp\n- lit");
  assert.equal(edit("- item", 1), null);
  assert.equal(edit("```text\n- fence"), null);
  assert.equal(edit("- item\n\n  ~~~\n  - fence"), null);
  assert.equal(edit("    - indented code"), null);
  assert.equal(edit("Title\n- "), null);
  assert.equal(edit("- - -"), null);
});

test("Mermaid fences are distinguished from ordinary code and preserved as text by the Markdown renderer", () => {
  const diagram = "```mermaid\nflowchart LR\n  A --> B\n```";
  const source = "# Flow\n\n" + diagram + "\n\n```text\nflowchart LR\n```\n\n" +
    "> ```mermaid\n> flowchart TD\n>   C --> D\n> ```\n\n" +
    '<pre><code class="language-mermaid">flowchart LR</code></pre>';
  const [mermaid, ordinary, nested, ...others] = findAll(render(source), "pre");
  assert.equal(md.isMermaidCodeBlock(mermaid), true);
  assert.equal(mermaid.getAttribute("data-source-offset"), String(source.indexOf(diagram)));
  assert.equal(mermaid.textContent.trim(), "flowchart LR\n  A --> B");
  assert.equal(md.isMermaidCodeBlock(ordinary), false);
  assert.equal(md.isMermaidCodeBlock(nested), true);
  assert.equal(others.length, 0);
  assert.doesNotMatch(html(source), /<img|<svg|language-mermaid">flowchart/);
});

test("raw HTML is shown as text, never as elements", () => {
  const out = html("<script>alert(1)</script>\n\nText <span onclick=\"x()\">inner</span> end\n");
  assert.ok(!out.includes("<script"), out);
  assert.ok(!out.includes("<span"), out);
  assert.ok(!out.includes("<div"), out);
  assert.match(out, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  for (const element of allElements(render("Text <b onclick=\"x()\">y</b>\n"))) {
    for (const { name } of element.attributes) {
      assert.ok(!name.startsWith("on"), `event attribute survived: ${name}`);
    }
  }
});

test("only http, https, mailto and fragment links keep a destination", () => {
  const fragment = render(
    "[web](https://example.com) [mail](mailto:a@example.com) " +
    "[js](javascript:alert(1)) [data](data:text/html;base64,xxxx) " +
    "[file](file:///etc/passwd) [rel](/local/path) [frag](#title)\n\n# Title\n",
  );
  const links = findAll(fragment, "a");
  assert.equal(links.length, 7);
  const byText = Object.fromEntries(links.map((link) => [link.textContent, link]));
  assert.equal(byText.web.getAttribute("href"), "https://example.com/");
  assert.equal(byText.web.getAttribute("target"), "_blank");
  assert.equal(byText.web.getAttribute("rel"), "noopener noreferrer");
  assert.equal(byText.mail.getAttribute("href"), "mailto:a@example.com");
  for (const text of ["js", "data", "file", "rel"]) {
    assert.equal(byText[text].getAttribute("href"), null, `${text} link kept a destination`);
    assert.equal(byText[text].textContent, text, `${text} link lost its text`);
  }
  assert.equal(byText.frag.getAttribute("href"), "#markdown-heading-title");
});

test("link titles survive, other attributes do not", () => {
  const [link] = findAll(render('[x](https://example.com "A title")\n'), "a");
  assert.equal(link.title, "A title");
  assert.deepEqual(
    link.attributes.map(({ name }) => name).sort(),
    ["href", "rel", "target", "title"],
  );
});

test("images are never loaded: they become a labelled placeholder", () => {
  const fragment = render("![a cat](https://example.com/cat.png)\n");
  assert.equal(findAll(fragment, "img").length, 0);
  const [placeholder] = findAll(fragment, "span");
  assert.equal(placeholder.className, "markdown-image");
  assert.match(placeholder.textContent, /a cat/);
  assert.ok(!serialize(fragment).includes("cat.png"));
});

test("task-list checkboxes are kept, disabled, and state is preserved", () => {
  const fragment = render("- [x] done\n- [ ] todo\n");
  const boxes = findAll(fragment, "input");
  assert.equal(boxes.length, 2);
  assert.deepEqual(boxes.map((box) => box.checked), [true, false]);
  assert.ok(boxes.every((box) => box.disabled && box.getAttribute("type") === "checkbox"));
});

test("task offsets identify rendered markers with quotes and nested fences", () => {
  const source = [
    "# 📋 Tasks",
    "",
    "> ```text",
    "> - [ ] In a code fence",
    "> ```",
    ">",
    "> - [X] Quoted task",
    ">   - [ ] Nested task",
    "",
    "- [ ] Ordinary task",
  ].join("\r\n");
  const fragment = render(source);
  const boxes = findAll(fragment, "input");
  assert.deepEqual(boxes.map(md.markdownTaskOffset), ["[X] Quoted", "[ ] Nested", "[ ] Ordinary"]
    .map((marker) => source.indexOf(marker) + 1));
  assert.ok(boxes.every((box) => box.disabled));
  assert.doesNotMatch(serialize(fragment), /data-task-source-offset/);
});

test("tables are wrapped, alignments kept, header cells scoped", () => {
  const fragment = render("| A | B |\n|:--|--:|\n| 1 | 2 |\n");
  const [wrapper] = findAll(fragment, "div");
  assert.equal(wrapper.className, "table-scroll");
  const cells = [...findAll(fragment, "th"), ...findAll(fragment, "td")];
  assert.deepEqual(cells.map((cell) => cell.style.textAlign), ["left", "right", "left", "right"]);
  assert.ok(findAll(fragment, "th").every((cell) => cell.scope === "col"));
});

test("ordered-list start value is preserved", () => {
  const [list] = findAll(render("3. three\n4. four\n"), "ol");
  assert.equal(list.start, 3);
});

test("heading ids are slugs and stay unique", () => {
  const headings = findAll(render("# Dup\n\n# Dup\n\n# Other Heading!\n"), "h1");
  assert.deepEqual(
    headings.map((heading) => heading.id),
    ["markdown-heading-dup", "markdown-heading-dup-1", "markdown-heading-other-heading"],
  );
});

test("source map reports block types, offsets and lines", () => {
  const source = "# Title\n\nHello **world** and *you*.\n";
  const { blocks, headings } = md.markdownSourceMap(source);
  // markdown.js runs in a vm context in these tests, so its objects carry
  // that realm's prototypes; rebuild plain values before deep comparison.
  assert.deepEqual(
    Array.from(blocks, ({ type, start, end, line }) => [type, start, end, line]),
    [["heading", 0, 7, 1], ["space", 7, 9, 1], ["paragraph", 9, 36, 3]],
  );
  assert.equal(source.slice(blocks[0].start, blocks[0].end), "# Title");
  assert.equal(source.slice(blocks[2].start, blocks[2].end), "Hello **world** and *you*.\n");
  assert.deepEqual(
    Array.from(headings, ({ level, start, line, text }) => ({ level, start, line, text })),
    [{ level: 1, start: 0, line: 1, text: "Title" }],
  );
});

test("source map offsets account for CRLF line endings", () => {
  const { blocks } = md.markdownSourceMap("# A\r\n\r\nBody\r\n");
  assert.deepEqual(
    Array.from(blocks, ({ type, start, end, line }) => [type, start, end, line]),
    [["heading", 0, 3, 1], ["space", 3, 7, 1], ["paragraph", 7, 13, 3]],
  );
});

test("headings inside blockquotes and lists are collected", () => {
  const plain = (headings) => Array.from(headings, ({ level, start, line, text }) => ({ level, start, line, text }));
  const quoted = md.markdownSourceMap("> # Quoted\n\ntext\n");
  assert.deepEqual(plain(quoted.headings), [{ level: 1, start: 0, line: 1, text: "Quoted" }]);
  const listed = md.markdownSourceMap("- item\n\n  # Nested?\n");
  assert.deepEqual(plain(listed.headings), [{ level: 1, start: 8, line: 3, text: "Nested?" }]);
});

test("rendered data-source-offset values match the source map", () => {
  const source = "# Title\n\nPara\n\n> quote\n\n```\ncode\n```\n\n---\n\n- item\n";
  const { blocks } = md.markdownSourceMap(source);
  const expected = Array.from(blocks)
    .filter(({ type }) => ["heading", "paragraph", "blockquote", "code", "hr", "list"].includes(type))
    .map(({ start }) => String(start));
  const rendered = allElements(render(source))
    .map((element) => element.getAttribute("data-source-offset"))
    .filter((offset) => offset !== null);
  assert.deepEqual(rendered, expected);
});
