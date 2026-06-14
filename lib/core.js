"use strict";

const DEFAULT_TITLE = "Exported Note";

function normalizeNewlines(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function stripWrappingQuotes(value) {
  const trimmed = String(value).trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitFrontmatter(text) {
  const source = normalizeNewlines(text);
  const lines = source.split("\n");

  if (lines[0] !== "---") {
    return { frontmatter: null, body: source, closed: false };
  }

  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === "---") {
      return {
        frontmatter: lines.slice(1, index).join("\n"),
        body: lines.slice(index + 1).join("\n"),
        closed: true,
      };
    }
  }

  return { frontmatter: null, body: source, closed: false };
}

function extractTitle(frontmatter, body) {
  if (frontmatter) {
    const titleLine = frontmatter
      .split("\n")
      .map((line) => line.match(/^title\s*:\s*(.+)\s*$/i))
      .find(Boolean);
    if (titleLine) {
      const title = stripWrappingQuotes(titleLine[1]);
      if (title) return title;
    }
  }

  const heading = normalizeNewlines(body)
    .split("\n")
    .map((line) => line.match(/^#\s+(.+?)\s*#*\s*$/))
    .find(Boolean);
  return heading ? heading[1].trim() : DEFAULT_TITLE;
}

function isAllowedUrl(url) {
  const trimmed = String(url).trim();
  if (!trimmed) return false;
  const compact = trimmed.replace(/[\u0000-\u001F\u007F]/g, "");
  const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || ["http", "https", "mailto"].includes(scheme[1].toLowerCase());
}

function renderInlineText(text) {
  let value = escapeHtml(text);
  value = value.replace(/~~(.+?)~~/g, "<del>$1</del>");
  value = value.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  value = value.replace(/__(.+?)__/g, "<strong>$1</strong>");
  value = value.replace(/(^|[^\*])\*([^\s*][^*]*?[^\s*])\*(?!\*)/g, "$1<em>$2</em>");
  value = value.replace(/(^|[^_])_([^\s_][^_]*?[^\s_])_(?!_)/g, "$1<em>$2</em>");
  return value;
}

function wikilinkHref(target) {
  const base = String(target)
    .trim()
    .replace(/\\/g, "/")
    .replace(/\.md$/i, "");
  const path = base
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${path || "note"}.html`;
}

function renderInline(text) {
  const tokens = [];
  const tokenPrefix = "\u0000TOKEN";
  const tokenSuffix = "\u0000";

  function token(html) {
    const index = tokens.push(html) - 1;
    return `${tokenPrefix}${index}${tokenSuffix}`;
  }

  let value = String(text ?? "");

  value = value.replace(/`([^`]+)`/g, (_match, code) =>
    token(`<code>${escapeHtml(code)}</code>`)
  );

  value = value.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (full, alt, url) => {
      if (!isAllowedUrl(url)) return full;
      return token(`<img src="${escapeAttr(url.trim())}" alt="${escapeAttr(alt)}">`);
    }
  );

  value = value.replace(
    /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (full, label, url) => {
      if (!isAllowedUrl(url)) return full;
      return token(
        `<a href="${escapeAttr(url.trim())}" rel="noopener noreferrer">${renderInlineText(
          label
        )}</a>`
      );
    }
  );

  value = value.replace(
    /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g,
    (_full, target, alias) => {
      const label = alias || target;
      const href = wikilinkHref(target);
      return token(`<a href="${escapeAttr(href)}">${renderInlineText(label)}</a>`);
    }
  );

  value = renderInlineText(value);
  return value.replace(/\u0000TOKEN(\d+)\u0000/g, (_match, index) => tokens[Number(index)]);
}

function isFence(line) {
  return /^```([\w-]+)?\s*$/.test(line);
}

function isHeading(line) {
  return /^(#{1,6})\s+/.test(line);
}

function isHorizontalRule(line) {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function isBlockquote(line) {
  return /^\s{0,3}>\s?/.test(line);
}

function isListLine(line) {
  return /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)\S/.test(line);
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableDelimiter(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isTableStart(lines, index) {
  return (
    index + 1 < lines.length &&
    lines[index].includes("|") &&
    lines[index + 1].includes("|") &&
    splitTableRow(lines[index]).length === splitTableRow(lines[index + 1]).length &&
    isTableDelimiter(lines[index + 1])
  );
}

function renderTable(lines, start) {
  const headers = splitTableRow(lines[start]);
  const rows = [];
  let index = start + 2;

  while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
    rows.push(splitTableRow(lines[index]));
    index += 1;
  }

  const thead = `<thead><tr>${headers
    .map((cell) => `<th>${renderInline(cell)}</th>`)
    .join("")}</tr></thead>`;
  const tbody = rows.length
    ? `<tbody>${rows
        .map(
          (row) =>
            `<tr>${headers
              .map((_, cellIndex) => `<td>${renderInline(row[cellIndex] || "")}</td>`)
              .join("")}</tr>`
        )
        .join("")}</tbody>`
    : "";

  return {
    html: `<table>${thead}${tbody}</table>`,
    nextIndex: index,
  };
}

function renderList(lines, start) {
  const first = lines[start].match(/^\s*(\d+[.)]|[-*+])\s+/);
  const ordered = Boolean(first && /\d/.test(first[1]));
  const tag = ordered ? "ol" : "ul";
  const items = [];
  let index = start;

  while (index < lines.length && isListLine(lines[index])) {
    const line = lines[index];
    const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (task) {
      const checked = task[1].toLowerCase() === "x" ? " checked" : "";
      items.push(`<li><input type="checkbox" disabled${checked}> ${renderInline(task[2])}</li>`);
    } else {
      const item = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "");
      items.push(`<li>${renderInline(item)}</li>`);
    }
    index += 1;
  }

  return {
    html: `<${tag}>${items.join("")}</${tag}>`,
    nextIndex: index,
  };
}

function renderBlocks(markdown) {
  const lines = normalizeNewlines(markdown).split("\n");
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (isFence(line)) {
      const language = (line.match(/^```([\w-]+)?/) || [])[1] || "";
      const code = [];
      index += 1;
      while (index < lines.length && !isFence(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const className = language ? ` class="language-${escapeAttr(language)}"` : "";
      blocks.push(`<pre><code${className}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    if (isHeading(line)) {
      const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      const level = match[1].length;
      blocks.push(`<h${level}>${renderInline(match[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (isHorizontalRule(line)) {
      blocks.push("<hr>");
      index += 1;
      continue;
    }

    if (isBlockquote(line)) {
      const quote = [];
      while (index < lines.length && isBlockquote(lines[index])) {
        quote.push(lines[index].replace(/^\s{0,3}>\s?/, ""));
        index += 1;
      }
      blocks.push(`<blockquote>${renderBlocks(quote.join("\n"))}</blockquote>`);
      continue;
    }

    if (isTableStart(lines, index)) {
      const table = renderTable(lines, index);
      blocks.push(table.html);
      index = table.nextIndex;
      continue;
    }

    if (isListLine(line)) {
      const list = renderList(lines, index);
      blocks.push(list.html);
      index = list.nextIndex;
      continue;
    }

    const paragraph = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !isFence(lines[index]) &&
      !isHeading(lines[index]) &&
      !isHorizontalRule(lines[index]) &&
      !isBlockquote(lines[index]) &&
      !isTableStart(lines, index) &&
      !isListLine(lines[index])
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
  }

  return blocks.join("\n");
}

function markdownToCleanHtml(md) {
  const parsed = splitFrontmatter(md);
  const title = extractTitle(parsed.frontmatter, parsed.body);
  const body = renderBlocks(parsed.body);

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    "</head>",
    "<body>",
    "<main>",
    body,
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
}

function hasUnclosedQuote(value) {
  let quote = null;
  let escaped = false;

  for (const char of value) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (!quote && (char === '"' || char === "'")) {
      quote = char;
      continue;
    }
    if (quote === char) {
      quote = null;
    }
  }

  return Boolean(quote);
}

function hasUnbalancedBrackets(value) {
  const stack = [];
  const pairs = { "]": "[", "}": "{" };
  let quote = null;

  for (const char of value) {
    if ((char === '"' || char === "'") && !quote) {
      quote = char;
      continue;
    }
    if (char === quote) {
      quote = null;
      continue;
    }
    if (quote) continue;

    if (char === "[" || char === "{") {
      stack.push(char);
    } else if (char === "]" || char === "}") {
      if (stack.pop() !== pairs[char]) return true;
    }
  }

  return stack.length > 0;
}

function lintFrontmatter(text) {
  const source = normalizeNewlines(text);
  const lines = source.split("\n");
  const issues = [];

  if (lines[0] !== "---") {
    return [
      {
        line: 1,
        code: "missing-frontmatter",
        message: "Frontmatter must start on line 1 with ---.",
      },
    ];
  }

  let end = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === "---") {
      end = index;
      break;
    }
  }

  if (end === -1) {
    return [
      {
        line: lines.length,
        code: "unclosed-frontmatter",
        message: "Frontmatter block is not closed with ---.",
      },
    ];
  }

  if (end === 1) {
    issues.push({
      line: 1,
      code: "empty-frontmatter",
      message: "Frontmatter block is empty.",
    });
  }

  const seen = new Map();
  let currentKey = null;

  for (let index = 1; index < end; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;

    if (!line.trim() || /^\s*#/.test(line)) continue;

    if (line.includes("\t")) {
      issues.push({
        line: lineNumber,
        code: "tab-character",
        message: "Use spaces instead of tab characters in frontmatter.",
      });
    }

    if (/^\s/.test(line)) {
      if (!currentKey) {
        issues.push({
          line: lineNumber,
          code: "orphan-indented-value",
          message: "Indented values must belong to a top-level key.",
        });
      }
      if (/^\s*-\s*$/.test(line)) {
        issues.push({
          line: lineNumber,
          code: "empty-list-item",
          message: "List item is empty.",
        });
      }
      continue;
    }

    if (/^-\s+/.test(line)) {
      issues.push({
        line: lineNumber,
        code: "top-level-list-item",
        message: "Top-level list items need a key such as tags: first.",
      });
      currentKey = null;
      continue;
    }

    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (!match) {
      issues.push({
        line: lineNumber,
        code: "invalid-entry",
        message: "Expected a key: value entry.",
      });
      currentKey = null;
      continue;
    }

    const key = match[1].trim();
    const value = match[2].trim();
    currentKey = key;

    if (!/^[A-Za-z0-9_-]+$/.test(key)) {
      issues.push({
        line: lineNumber,
        code: "invalid-key",
        message: "Frontmatter keys should use letters, numbers, underscores, or hyphens.",
      });
    }

    if (seen.has(key)) {
      issues.push({
        line: lineNumber,
        code: "duplicate-key",
        message: `Duplicate key "${key}" first appeared on line ${seen.get(key)}.`,
      });
    } else {
      seen.set(key, lineNumber);
    }

    if (hasUnclosedQuote(value)) {
      issues.push({
        line: lineNumber,
        code: "unclosed-quote",
        message: "Quoted value is not closed.",
      });
    }

    if (hasUnbalancedBrackets(value)) {
      issues.push({
        line: lineNumber,
        code: "unbalanced-brackets",
        message: "Bracketed value is not balanced.",
      });
    }
  }

  return issues;
}

function noteInput(note, index) {
  if (typeof note === "string") {
    return { path: `note-${index + 1}.md`, text: note };
  }
  return {
    path: String(note?.path || note?.name || `note-${index + 1}.md`),
    text: String(note?.text ?? note?.content ?? note?.markdown ?? ""),
  };
}

function rollupChecklists(notesArray) {
  const notes = Array.isArray(notesArray) ? notesArray : [];
  const byNote = [];
  const openItems = [];
  const completedItems = [];
  let total = 0;
  let completed = 0;

  notes.map(noteInput).forEach((note) => {
    const items = [];
    normalizeNewlines(note.text)
      .split("\n")
      .forEach((line, lineIndex) => {
        const match = line.match(/^\s*[-*+]\s+\[([ xX\-/?])\]\s*(.*)$/);
        if (!match) return;

        const status = match[1];
        const done = status.toLowerCase() === "x";
        const item = {
          path: note.path,
          line: lineIndex + 1,
          text: match[2].trim(),
          status,
          done,
        };

        items.push(item);
        total += 1;
        if (done) {
          completed += 1;
          completedItems.push(item);
        } else {
          openItems.push(item);
        }
      });

    const noteCompleted = items.filter((item) => item.done).length;
    byNote.push({
      path: note.path,
      total: items.length,
      completed: noteCompleted,
      open: items.length - noteCompleted,
      items,
    });
  });

  return {
    notes: notes.length,
    notesWithTasks: byNote.filter((note) => note.total > 0).length,
    total,
    completed,
    open: total - completed,
    completionRate: total === 0 ? 0 : completed / total,
    byNote,
    openItems,
    completedItems,
  };
}

module.exports = {
  markdownToCleanHtml,
  lintFrontmatter,
  rollupChecklists,
};
