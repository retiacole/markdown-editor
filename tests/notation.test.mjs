import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, loadMarkdown } from "./dom-shim.mjs";

const markdown = loadMarkdown();

function fixes(source, start = 0, end = start) {
  return Array.from(markdown.findMarkdownNotationFixes(source, start, end), ({ from, to, replacement }) =>
    [source.slice(from, to), replacement]);
}

test("notation review suggests repairs for emphasis, strikethrough and simple links", () => {
  const cases = [
    ["Hello **bold **.", "**bold **", "**bold** ", "strong"],
    ["Hello * italic*.", "* italic*", " *italic*", "em"],
    ["Hello ~~ removed ~~.", "~~ removed ~~", " ~~removed~~ ", "del"],
    ["Read [docs] (https://example.com).", "[docs] (https://example.com)", "[docs](https://example.com)", "a"],
    ["Read [docs] (#topic).", "[docs] (#topic)", "[docs](#topic)", "a"],
  ];
  for (const [source, before, after, tag] of cases) {
    assert.deepEqual(fixes(source), [[before, after]]);
    assert.equal(findAll(markdown.renderMarkdown(source.replace(before, after)), tag).length, 1);
  }
});

test("notation review leaves valid Markdown, hashtags and all code ranges alone", () => {
  const source = [
    "#tag", "#タグ", "# Already a heading", "**valid** and ~~valid~~", "Escaped \\**text **",
    "Inline `**code **` and multiline `**code\nhere **`.",
    "> ```md\n> **quoted **\n> ```",
    "- ```md\n  **listed **\n  ```",
    "    **indented **", "| **cell ** |\n| --- |",
    "```mermaid\n**unchanged **\n```", "> ```text\n> **unclosed **",
  ].join("\n\n");
  assert.deepEqual(fixes(source), []);
  const nested = source.indexOf("**quoted **");
  assert.deepEqual(fixes(source, nested, nested + "**quoted **".length), []);
});

test("notation review is bound to selection and allows a missing heading space on a fully selected line", () => {
  const source = "First **one **\n\n#見出し\n\nLast **two **.";
  const heading = source.indexOf("#見出し");
  assert.deepEqual(fixes(source), [["**one **", "**one** "], ["**two **", "**two** "]]);
  assert.deepEqual(fixes(source, heading, heading + "#見出し".length), [["#見出し", "# 見出し"]]);
  assert.deepEqual(fixes(source, heading + 1, heading + "#見出し".length), []);
  assert.deepEqual(fixes(source, source.indexOf("**two **"), source.length), [["**two **", "**two** "]]);
});

test("notation review can insert an explicit EOF fence without touching its code", () => {
  const source = "Start\n\n  ````text\n  **unchanged **\n  ```";
  assert.deepEqual(fixes(source), [["", "\n  ````"]]);
  assert.deepEqual(fixes(source + "\n"), [["", "  ````"]]);
  assert.deepEqual(fixes(source, 0, source.length), []);
  assert.deepEqual(fixes(source + "\n  `````  "), []);
  assert.deepEqual(fixes("    ```text\n    **indented **"), []);
});
