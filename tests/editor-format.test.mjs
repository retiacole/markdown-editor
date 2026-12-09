import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import { findAll, loadMarkdown } from "./dom-shim.mjs";

const editor = readFileSync(new URL("../src/editor.js", import.meta.url), "utf8");
// Run the toolbar actions with a textarea and editRange stub. This keeps the
// tests independent of browser setup and uses the editor's actual generators.
const formatting = editor.slice(editor.indexOf("  function wrapText("), editor.indexOf("  function setDragging("));
const loadFormatting = compileFunction(formatting + "\nreturn formatActions;", ["source", "editRange", "t"]);
const markdown = loadMarkdown();

function format(action, value, start = 0, end = value.length) {
  const source = { value, selectionStart: start, selectionEnd: end };
  const editRange = (from, to, text, selectionStart, selectionEnd) => {
    source.value = source.value.slice(0, from) + text + source.value.slice(to);
    source.selectionStart = selectionStart;
    source.selectionEnd = selectionEnd;
  };
  loadFormatting(source, editRange, (_, english) => english)[action]();
  return source;
}

test("emphasis keeps selected whitespace outside the new markers", () => {
  for (const [action, marker, element] of [["bold", "**", "strong"], ["italic", "*", "em"], ["strike", "~~", "del"]]) {
    const source = format(action, "A text \nNext", 1, 8);
    assert.equal(source.value, `A ${marker}text${marker} \nNext`);
    assert.equal(source.value.slice(source.selectionStart, source.selectionEnd), "text");
    assert.equal(findAll(markdown.renderMarkdown(source.value), element)[0].textContent, "text");
  }
});

test("emphasis ignores whitespace-only selections and still toggles", () => {
  assert.deepEqual(format("bold", "A \tB", 1, 3), { value: "A \tB", selectionStart: 1, selectionEnd: 3 });
  assert.deepEqual(format("bold", " **text** "), { value: " text ", selectionStart: 1, selectionEnd: 5 });
  assert.deepEqual(format("italic", "A *text* B", 3, 7), { value: "A text B", selectionStart: 2, selectionEnd: 6 });
  assert.deepEqual(format("bold", "", 0, 0), { value: "**bold text**", selectionStart: 2, selectionEnd: 11 });
});

test("inline code preserves selected literal spaces and backticks", () => {
  for (const value of ["text ", " `text` ", "  "]) {
    const source = format("code", value);
    assert.equal(source.value.slice(source.selectionStart, source.selectionEnd), value);
    assert.equal(findAll(markdown.renderMarkdown(source.value), "code")[0].textContent, value);
  }
});
