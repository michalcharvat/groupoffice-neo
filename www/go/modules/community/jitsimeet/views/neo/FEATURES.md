# Jitsi Meet: feature checklist and e2e coverage

Behaviours of the 26 GOUI client (`views/goui/script`: `Index.ts`, `Settings.ts`) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). The module has no main view: it adds a
System settings card and the calendar's online meeting service.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Tests: `views/neo/e2e/jitsimeet.spec.mjs`,
unit `www/views/neo/tests/onlineMeeting.test.mjs`.

| # | behaviour | 26 GOUI | neo | test | |
|---|---|---|---|---|---|
| 1 | System settings card "Jitsi Meet" (administrators), route `systemsettings/community-jitsimeet` | `Index.ts:28` | `Index.mjs` `systemSettings` | "System settings card" | ✓ |
| 2 | The card loads the module settings (server URL) | `Settings.ts` | `view/SystemSettingsPanel.mjs` | "System settings card" | ✓ |
| 3 | Save stores server URL, JWT on/off, app ID | `Settings.ts` | `view/SystemSettingsPanel.mjs` | "System settings card": Module/get after Save | ✓ |
| 4 | The app secret is a password field, sent to the server but never read back | `Settings.ts`, server `Settings::getVideoJwtSecret()` | `view/SystemSettingsPanel.mjs` (`PasswordField`) | "System settings card": `videoJwtSecret` absent after Save | ✓ |
| 5 | "Online meeting" in the event dialog for users with the module | `Index.ts:35` (`onlineMeetingServices.register`) | `Index.mjs` `onlineMeeting`, calendar `EventDialog.mjs` | "Online meeting" | ✓ |
| 6 | The meeting URL is the server URL + a random room of 16 hex characters, a new room each time | `Index.ts:12` `randomRoom()` | `Index.mjs` `roomName()` | "Online meeting": URL pattern, two rooms differ | ✓ |
| 7 | With JWT on, the URL carries `?jwt=` signed by the server (room, app ID, server host) | `Index.ts:45`, `Auth::generateJWT` | `Index.mjs` `createMeeting()` | "Online meeting": payload and HS256 signature checked with the secret | ✓ |
| 8 | The location becomes the URL, the join text and URL are appended to the description (blank lines only after text) | `Index.ts:50` | calendar `EventDialog#addOnlineMeeting()`, `Index.mjs` `joinText` | "Online meeting" (with text); onlineMeeting.test (empty description) | ✓ |

Found on the way (2026-12-18): the calendar never showed the Online meeting button, because `EventDialog` looked for
the service in `ModuleRegistry.getAvailable()`, which lists only modules with a main view (fixed: `getConfigs()`); and
neo made base64url room names, which can contain "-" that Jitsi refuses (GOUI's comment), now hex as GOUI.
