"use strict";

const { Plugin, Notice } = require("obsidian");
const {
  markdownToCleanHtml,
  lintFrontmatter,
  rollupChecklists,
} = require("./lib/core.js");

function getActiveMarkdownFile(app) {
  const file = app.workspace.getActiveFile();
  if (!file || file.extension !== "md") {
    new Notice("Open a Markdown note first.");
    return null;
  }
  return file;
}

function htmlOutputPath(file) {
  return file.path.replace(/\.md$/i, ".html");
}

module.exports = class CleanNoteToolkitPlugin extends Plugin {
  async onload() {
    this.addCommand({
      id: "export-note-to-clean-html",
      name: "Export note to clean HTML",
      callback: async () => {
        await this.exportActiveNoteToCleanHtml();
      },
    });

    this.addCommand({
      id: "lint-frontmatter",
      name: "Lint frontmatter",
      callback: async () => {
        await this.lintActiveFrontmatter();
      },
    });

    this.addCommand({
      id: "roll-up-checklists",
      name: "Roll up checklists",
      callback: async () => {
        await this.rollUpChecklists();
      },
    });
  }

  async exportActiveNoteToCleanHtml() {
    const file = getActiveMarkdownFile(this.app);
    if (!file) return;

    const markdown = await this.app.vault.read(file);
    const html = markdownToCleanHtml(markdown);
    const outputPath = htmlOutputPath(file);

    await this.app.vault.adapter.write(outputPath, html);
    new Notice(`Exported clean HTML to ${outputPath}`);
  }

  async lintActiveFrontmatter() {
    const file = getActiveMarkdownFile(this.app);
    if (!file) return;

    const text = await this.app.vault.read(file);
    const issues = lintFrontmatter(text);

    if (issues.length === 0) {
      new Notice("Frontmatter looks clean.");
      return;
    }

    console.group(`Frontmatter issues: ${file.path}`);
    console.table(issues);
    console.groupEnd();
    new Notice(`Frontmatter has ${issues.length} issue(s). See the developer console.`);
  }

  async rollUpChecklists() {
    const files = this.app.vault.getMarkdownFiles();
    const notes = await Promise.all(
      files.map(async (file) => ({
        path: file.path,
        text: await this.app.vault.read(file),
      }))
    );
    const summary = rollupChecklists(notes);

    console.group("Checklist rollup");
    console.log(summary);
    if (summary.openItems.length > 0) {
      console.table(summary.openItems.slice(0, 200));
    }
    console.groupEnd();

    new Notice(
      `Checklists: ${summary.completed}/${summary.total} complete; ${summary.open} open.`
    );
  }
};
