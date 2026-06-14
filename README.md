# Clean Note Toolkit

Clean Note Toolkit is a plain JavaScript Obsidian plugin with no build step and no external npm dependencies. It adds practical note-maintenance commands for exporting, linting, and checklist review.

## Usage

Enable the plugin in Obsidian, then run its commands from the Command Palette.

- `Export note to clean HTML`: converts the active Markdown note to sanitized standalone HTML and writes it beside the note as `.html`.
- `Lint frontmatter`: checks the active note's YAML-style frontmatter for missing delimiters, duplicate keys, invalid keys, unclosed quotes, and unbalanced brackets.
- `Roll up checklists`: scans Markdown notes in the vault and reports checklist completion totals. Detailed rollup data is logged to the developer console.

## Install for local testing

1. Create a plugin folder in your vault at `.obsidian/plugins/clean-note-toolkit`.
2. Copy `main.js`, `manifest.json`, and `versions.json` into that folder.
3. Restart Obsidian or reload plugins.
4. Enable `Clean Note Toolkit` from Community Plugins.

## Publish for free (Obsidian community plugins)

1. Confirm `manifest.json` uses `author` `Maker Label Studio` and `authorUrl` `https://maker-label-studio.vercel.app`.
2. Confirm `manifest.json` includes `id`, `name`, `version`, `minAppVersion`, `description`, `author`, `authorUrl`, and `isDesktopOnly`.
3. Confirm `versions.json` maps the released plugin version to its minimum supported Obsidian version.
4. Create a public GitHub repository for the plugin.
5. Create a GitHub release named with the plugin version, such as `1.0.0`.
6. Attach `main.js`, `manifest.json`, and `styles.css` if the plugin has one. This plugin currently has no `styles.css`.
7. Open a pull request to `obsidianmd/obsidian-releases` adding this plugin to the community plugin list.

## Local Test

Run:

```sh
node selftest.mjs
```

Expected output:

```text
PASS 13/13
```

## Files

- `manifest.json`: plugin metadata.
- `main.js`: CommonJS plugin entry point and command registration.
- `lib/core.js`: pure functions used by the plugin and self-test.
- `versions.json`: version compatibility map.
- `selftest.mjs`: Node-based inline fixture tests.
