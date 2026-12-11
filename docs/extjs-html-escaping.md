# HTML escaping in the classic (ExtJS 3) client

Read this before reporting or fixing an XSS in ExtJS code.

## XTemplate escapes by default

GroupOffice ships its own Ext build. In `www/views/Extjs3/javascript/ext-all-debug.js`
`Ext.XTemplate` has `defaultFormatFunc: "htmlEncode"` (since a72efc283d, 2019), so every
`{field}` without a format is HTML-encoded. `{field:raw}` writes the raw value.
`{field:htmlEncode}` replaces the default; it does not encode twice.

So `{name}` in an XTemplate (DataView `tpl`, combo `tpl`) is escaped, in text and in a quoted
attribute (htmlEncode also encodes `"` and `'`). It is NOT escaped where the default is off:
the legacy `GO.DisplayPanel` sets `templateConfig.defaultFormatFunc = false`, and
`disableFormats: true` skips all formats (grep `defaultFormatFunc\|disableFormats`: also
`modules/email/MessagePanel.js`, `GroupSummary.js`, `RemoteGridTotals.js`, the GroupTab panels).
Escaping also does not make a value safe inside `href`, `style` or inline JavaScript.

Real candidates are:

- templates with the default turned off (above),
- `{field:raw}` and other formats that return HTML,
- `Ext.Template` (no default format: `{a}` stays raw),
- strings built by hand and put into `innerHTML`, `update()`, `html:` or a renderer
  that returns HTML.

## Verify in GO, not in vanilla Ext

A test in jsdom with a stock Ext 3.4 renders `{name}` raw and "confirms" an XSS that
does not exist in GO. Check in the browser on a running GO, or load GO's own
`ext-all-debug.js`. Quick check in the console:
`new Ext.XTemplate('{a}').apply({a: '<b>x</b>'})` returns `&lt;b&gt;x&lt;/b&gt;`.

Example of a false alarm: board card 20261128-005747 (composer attachment names,
reverted in e52b862637).

## Input paths that already strip HTML characters

`api/upload.php` and the file names an IMAP message supplies (`ImapMessage`, MIME `name` /
`filename`) pass through `stripInvalidChars()`, which removes `<`, `>` and `"`. Names
`ImapMessage` makes up itself (e.g. from the type when there is no name) do not.
