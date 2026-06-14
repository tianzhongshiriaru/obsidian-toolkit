import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  markdownToCleanHtml,
  lintFrontmatter,
  rollupChecklists,
} = require("./lib/core.js");

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

test("markdown exports a complete HTML document", () => {
  const html = markdownToCleanHtml("# Hello\n\nBody text.");
  assert(html.startsWith("<!doctype html>"), "missing doctype");
  assert(html.includes("<h1>Hello</h1>"), "missing heading");
  assert(html.includes("<p>Body text.</p>"), "missing paragraph");
});

test("markdown strips frontmatter and uses title", () => {
  const html = markdownToCleanHtml("---\ntitle: Sample Note\n---\n# Visible");
  assert(html.includes("<title>Sample Note</title>"), "frontmatter title not used");
  assert(!html.includes("title: Sample Note"), "frontmatter leaked into body");
});

test("markdown escapes raw HTML", () => {
  const html = markdownToCleanHtml("<script>alert(1)</script>");
  assert(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "raw HTML was not escaped");
  assert(!html.includes("<script>alert"), "raw script tag leaked");
});

test("markdown supports links and emphasis", () => {
  const html = markdownToCleanHtml("A **bold** [link](https://example.com).");
  assert(html.includes("<strong>bold</strong>"), "strong emphasis missing");
  assert(html.includes('<a href="https://example.com"'), "safe link missing");
});

test("markdown encodes wiki links as relative HTML paths", () => {
  const html = markdownToCleanHtml("[[javascript:alert|Bad Link]]");
  assert(html.includes('href="javascript%3Aalert.html"'), "wiki link target not encoded");
  assert(!html.includes('href="javascript:alert'), "unsafe wiki link href leaked");
});

test("markdown escapes code fences", () => {
  const html = markdownToCleanHtml("```js\nif (a < b) ok();\n```");
  assert(html.includes('class="language-js"'), "language class missing");
  assert(html.includes("if (a &lt; b) ok();"), "code fence not escaped");
});

test("markdown renders task lists", () => {
  const html = markdownToCleanHtml("- [x] Done\n- [ ] Open");
  assert(html.includes("checked"), "checked task missing");
  assert(html.includes("Open"), "open task missing");
});

test("frontmatter linter accepts common valid frontmatter", () => {
  const issues = lintFrontmatter("---\ntitle: OK\ntags:\n  - test\n---\nBody");
  assert(issues.length === 0, `expected no issues, got ${issues.length}`);
});

test("frontmatter linter catches missing frontmatter", () => {
  const issues = lintFrontmatter("# No frontmatter");
  assert(issues.some((issue) => issue.code === "missing-frontmatter"), "missing issue absent");
});

test("frontmatter linter catches duplicate keys", () => {
  const issues = lintFrontmatter("---\ntitle: One\ntitle: Two\n---");
  assert(issues.some((issue) => issue.code === "duplicate-key"), "duplicate issue absent");
});

test("frontmatter linter catches unclosed blocks", () => {
  const issues = lintFrontmatter("---\ntitle: Broken");
  assert(issues.some((issue) => issue.code === "unclosed-frontmatter"), "unclosed issue absent");
});

test("checklist rollup counts note tasks", () => {
  const summary = rollupChecklists([
    { path: "a.md", text: "- [x] Done\n- [ ] Open" },
    { path: "b.md", text: "* [X] Also done\n* [-] Deferred" },
  ]);
  assert(summary.notes === 2, "note count mismatch");
  assert(summary.total === 4, "total mismatch");
  assert(summary.completed === 2, "completed mismatch");
  assert(summary.open === 2, "open mismatch");
  assert(summary.notesWithTasks === 2, "notesWithTasks mismatch");
});

test("checklist rollup accepts string notes", () => {
  const summary = rollupChecklists(["- [ ] Inbox"]);
  assert(summary.byNote[0].path === "note-1.md", "default note path mismatch");
  assert(summary.openItems[0].text === "Inbox", "open item text mismatch");
});

let passed = 0;
const failures = [];

for (const { name, fn } of tests) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

console.log(`PASS ${passed}/${tests.length}`);

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(failure);
  }
  process.exit(1);
}
