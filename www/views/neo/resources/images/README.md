# Images and sounds of the neo client

Copies of classic Paper theme files, so neo, the standalone pages (`go\core\webclient\Page`) and
the server code that serves them work in a build without `views/Extjs3` (docs/neo-switch.md,
section 8). Source: `www/views/Extjs3/themes/Paper/`, commit
`99e6af9674fd2c2ce9c4164028e51f852d612af7` (2026-11-24).

| File | Copied from | Used by |
|---|---|---|
| `logo-white.svg` | `img/logo-white.svg`, the three figures replaced by the neo.mjs "N" (`neo_logo_primary.svg`) | neo header, login, app launcher, About dialog in dark mode; standalone pages |
| `logo-blue.svg` | `img/logo-blue.svg`, the three figures replaced by the neo.mjs "N" (`neo_logo_primary.svg`) | About dialog (`src/dialog/AboutDialog.mjs`) |
| `app-icon.svg`, `app-icon.png` | the square and "N" of `logo-white.svg`; the PNG is rendered from the SVG: `rsvg-convert -w 1024 -h 1024 app-icon.svg -o app-icon.png` | home screen icons and iOS startup images, drawn on the top bar colour by `go\core\webclient\neo\HomeScreen` (`views/neo/icon.php`) |
| `favicon-mark.svg`, `favicon-mark.png` | the "N" of `app-icon.svg`, larger and filled (the outlined one blurs at 16 px); the PNG: `rsvg-convert -w 384 -h 384 favicon-mark.svg -o favicon-mark.png` | browser tab icon, SVG and 16/32/48 PNG on the top bar colour (`HomeScreen::favicon()`, `views/neo/icon.php`) |
| `default-app-icon.svg` | `img/default-app-icon.svg` | `App::downloadModuleIcon()` for modules without an icon |
| `reminder.png` | `img/notify/reminder.png` | desktop notifications (`src/alerts/NotificationCenter.mjs`) |
| `filetype/*.svg` | `img/filetype/` | file icons of `index.php?r=core/thumb` (`CoreController::actionThumb()`); core `.go-filetype-<ext>` (`go/shared/_components.scss`) |
| `default-avatar.svg` | `img/default-avatar.svg` | e-mail message header, sender without a contact (`MessagePanel.scss`) |
| `../sounds/*.mp3` | `sounds/*.mp3` | notification sounds (`NotificationCenter.mjs`) |
