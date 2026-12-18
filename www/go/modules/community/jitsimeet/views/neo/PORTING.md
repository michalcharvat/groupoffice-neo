# Jitsi Meet: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module is new in 26 and has only a
GOUI client (`views/goui/script`); 6.8 had a legacy module `modules/jitsimeet` (`views/Extjs3`).

| 6.8 ExtJS (`modules/jitsimeet/views/Extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `JitsimeetModule.php` + `scripts.txt` | `Index.ts` (`modules.register`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `PluginCalendar.js` ("Add online meeting link" in the legacy event dialog: link in the description, location "Online meeting") | `Index.ts` `onlineMeetingServices.register("Jitsi Meet", …)` (room name, JWT, location = URL + join text on the event form) | `Index.mjs` `onlineMeeting` (`create()` returns the URL, `joinText()`); the calendar's event dialog sets location and description | calendar EventDialog "Online meeting" |
| `SystemSettingsPanel.js` | `Settings.ts` | `view/SystemSettingsPanel.mjs` `GO.community.jitsimeet.view.SystemSettingsPanel` (core `GO.systemsettings.Panel`) | System settings → Jitsi Meet |

## Decisions

- **The event form stays the calendar's.** GOUI's service patched the calendar form itself; neo's `onlineMeeting`
  only creates the meeting URL and the join text, the calendar's dialog writes them into the event (one place that
  knows the form). The appended text is the same as GOUI's: the two line breaks only after existing text, so an empty
  description gets no blank lines (`EventDialog#addOnlineMeeting()`). Neo follows 26 GOUI, not 6.8 (location = the URL).
- **Settings at meeting time** come from `Module/query` + `Module/get` of the module (`client.queryGet()`) (GOUI: `modules.get().settings` of the
  session). The card is named `SystemSettingsPanel`, as the System settings cards of the other modules.
