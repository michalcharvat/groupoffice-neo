# Dokuwiki: feature checklist and e2e coverage

Behaviours of the classic client (`views/extjs3`, the same in 6.8 and 26; no GOUI client) and their neo code and
test, as `community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). The module is not in the
default install: the spec skips when it is not installed.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Test: `views/neo/e2e/dokuwiki.spec.mjs`.

| # | behaviour | classic | neo | test | |
|---|---|---|---|---|---|
| 1 | System settings card "Dokuwiki": wiki URL and title with their hints, loaded and saved | `SystemSettingsPanel.js` | `view/SystemSettingsPanel.mjs` | typed and saved, Module/get after Save; loading and the hints not asserted | ◐ |
| 2 | Saving reloads the page, so the new title is used | (ExtJS: needs a reload) | `SystemSettingsPanel` `reloadOnSave` | the page loads again after Save | ✓ |
| 3 | The configured title names the module (header), the default title without one | `Module.js` `initModule()` | `Index.mjs` (`client.on('login')`) | module button text after the reload; the default title not asserted | ◐ |
| 4 | The module page shows the wiki URL in an iframe | `MainPanel.js` (`Ext.ux.IFrameComponent`) | `view/Main.mjs` `showWiki()` | iframe `src`, the request made by the frame | ✓ |
| 5 | Refresh loads the wiki's URL again | `MainPanel.js` Refresh | `view/Main.mjs` (about:blank, then the URL) | a second request of the URL | ✓ |
| 6 | Without a URL: no frame, a text says the URL is set in the settings (classic: an empty frame) | — | `view/Main.mjs` `empty` | text shown, frame hidden | ✓ |

Not ported: `checkHost()` of the classic Refresh compares the wiki's host with GO's and ignores the result (no effect).
