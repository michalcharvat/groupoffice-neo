# neo: amd/iot port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port amd/iot, amd/suppliers and amd/equipment after the sf batch (ntfy, openvpn,
wireguard, mcp, chat). This page holds the iot analysis; the work is in the board cards under "Cards". The models
are `docs/neo-portcall-port.md` and `docs/neo-crew-port.md`. Module code goes to the amd-mono branch `neo`
(`~/Projects/groupoffice26-neo-amd`); core neo pieces go to `neo-ui` in this repository.

Sources read:

- `amd/iot/views/extjs3`: 31 files, 8,922 lines (biggest: `OutputDialog.js` 1,403, `DeviceDialog.js` 667,
  `output/ChartOutput.js` 648, `MainPanel.js` 619, `OutputRowsEditor.js` 550, `output/MapOutput.js` 501),
  `Module.js` (6 entities with filters, no link windows, no portlets, no settings panels), `scripts.txt`
- `iot/Module.php` (`getDependencies()`, rights `mayManage`), `iot/docs/NEXT-SESSION.md`, `iot/docs/map-output.md`,
  the entity ACL classes (`Device`, `Overview`: `AclOwnerEntity`; `AlertRule`, `AlertEvent`: `AclItemEntity`;
  `AlertRuleTemplate`: plain `Entity`) and the custom controller methods
- the views of other amd modules that use iot (diary; invoices only copies the notification row pattern)
- GO.neo: `Rtm.mjs`, `chart/Chart.mjs` + `main/addon/CanvasJS.mjs`, `map/Map.mjs` + `main/addon/Leaflet.mjs`,
  `form/CodeField.mjs`, `form/Dialog.mjs` (`applyButton`), `emailtemplate/GridPanel.mjs`, `download.mjs`;
  amd/fleet `views/neo/fields.mjs`, amd/leaflet `views/neo/tileLayers.mjs`, sf/fontawesome `views/neo/iconCls.mjs`

A Codex review (gpt-6.2-astra) checked this page against the sources; its 19 findings are worked in. Nothing was run
in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

Permissions used below: module manage = `go:amd:iot` with `mayManage`; record levels are the entity's
`permissionLevel` (devices and overviews have their own ACL, rules and events follow their device).

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('amd','iot')`, 6 entities (`AmdIotDevice`, `AmdIotData`, `AmdIotAlertRule`, `AmdIotAlertEvent`, `AmdIotAlertRuleTemplate`, `AmdIotOverview`) with relations and filters; no link windows, portlets or settings panels (`Module.js`) | `ModuleRegistry.register({package:'amd', name:'iot', capability:'go:amd:iot', mainView, routes, rtm})` | port |
| 2 | Routes | `#iot`, entity hashes of `AmdIotDevice` and `AmdIotOverview`. A device route selects the row once the device list loaded; an overview route switches the vessel to the overview's vessel when needed, then selects it and shows the overview card (`MainPanel.js` `route()`, `routeOverview()`) | `mainView.route(path)` + registry `routes` for both entities | port |
| 3 | Layout | Responsive at 1000 px. West (stateful width 400): vessel fieldset, Overviews list, Devices list, Filter panel. Center: a card layout with the device dashboard and the overview dashboard, each with a toolbar: back (narrow), title, Edit, Refresh. The lists' → buttons and row clicks show the center in narrow mode (`MainPanel.js`) | `ModulePanel` subclass, center container with two cards | port |
| 4 | Vessel context | `VesselCombo` over `AmdFleetVessel` with `modulesVisibility: {module: 'iot'}`, may be empty; saved in `Ext.state` (`amd-iot-selected-vessel`), default `go.User.fleetSettings.vesselId`. A change filters both lists (`vesselId`) and clears their selection; an empty vessel lists every device (`runModule()`, `filterByVessel()`) | amd/fleet `fields.mjs` `vesselCombo({module: 'iot'})`, `State` | port |
| 5 | Devices list | `DeviceGrid` (`go.NavGrid`, single select, `selectFirst`): name with an online / offline dot (last reading under 5 min; tool tip with the time in the user's zone), search, Add (module manage; prefills the vessel), Settings (module manage), ⋮ Edit and Delete (record manage), Clone (module manage). Selection drives the device dashboard (`DeviceGrid.js`, `MainPanel.js` `createDeviceGrid()`) | `GridPanel` single select (amd/diary west list pattern, `useInternalId: false`), `ListToolbar`, `rowMenuColumn()` + `entityActions` | port |
| 6 | Overviews list | `OverviewGrid` (`go.NavGrid`, single select, no auto select): name, search, Add (module manage and a vessel picked; prefills it), ⋮ Edit / Delete (record manage). Selection drives the overview dashboard (`OverviewGrid.js`) | as row 5 | port |
| 7 | Filter panel | Live / Historical radio (port as a `SelectField`, skill trap), Live range (Auto, 1 h … 30 days), Historical from / to date + time with Apply (off unless from < to), presets Today / Yesterday / Last 24 h / Last 7 d (local day boundaries), Reset, a "first 10,000 readings" warning; state saved in `Ext.state` (`amd-iot-filter`) and applied to both dashboards (`FilterPanel.js`) | core `DateTimeField`, `SelectField`, `State` | port |
| 8 | Device dashboard | Toolbar title: online dot + device name + "Latest update at" (moves with the newest reading of each load), Edit (record write), Refresh. Body: the device's `outputs` grouped by `rowIndex`; a row with several outputs is an hbox of equal cards (stacked on a phone); each card collapsible, its state saved per output (`amd-iot-output-<id>`). One `AmdIotData/getRange` for the widest range of all outputs, rows handed to every output; a late answer for an older selection is dropped; Historical mode ignores each output's live cutoff and anchors change queries at the chosen end; "Recent alerts" grid of the device below. Live: `AmdIotData` pushes reload the readings debounced 300 ms (`OutputPanel.js`, `MainPanel.js` `onOutputStoreLoad()`, `buildOutputTitleHtml()`) | module container; core `Card` per output | port |
| 9 | Single value output | Latest value with label, unit, decimals, icon (Font Awesome class typed by the admin, `normalizeIconCls()`); optional change over a period (`AmdIotData/getChange`, device only); a value breaching the rule thresholds is highlighted (`output/SingleValueOutput.js`) | module component; sf/fontawesome `iconCls.mjs` (dynamic import, fall back to the typed string) | port |
| 10 | Gauge output | SVG gauge built as a string: half / three-quarter shape, min / max, threshold colours (validated by `safeColor()`), ring thicknesses, font size (`output/GaugeOutput.js`) | module component with the same SVG string (keep the colour check) | port |
| 11 | Chart output | CanvasJS line / area / column … one axis per series (side, y min / max, colour, line style, label, decimals), alert threshold strip lines per series, day boundary strip lines at the user's midnight, time range; the chart is built once and its data mutated on live updates (no re-animation); Y axes and day lines are updated with the data (a live window crossing midnight; a removed secondary axis cleared); classic draws the day lines at the **browser's** midnight (neo: the user's, say so in PORTING.md); light / dark theme. Saved outputs may still hold the legacy `fieldKeys` instead of `series` / `columns` (also legacy dual-axis bounds and decimals): classic converts them on read, in the renderer and the editor alike (`ChartOutput.js` 174, `GridOutput.js` 146, `OutputDialog.js` 674, 1328, 1375). Several charts on one dashboard share a crosshair: hovering one shows the tool tip at the same x on the others, each at its nearest point (`output/ChartOutput.js`, `OutputPanel.js` `wireChartCrosshairs()`) | core `GO.chart.Chart` (`chartData` replaced, options kept); crosshair sync: `crosshairGroup`, axes / strip lines with the data: `updateChart()` (core card C, done) | port + core |
| 12 | Grid output | Table of readings: columns per field (label, decimals, number format) each showing value or change, raw (change = against the previous numeric reading of that field) or daily mode (`AmdIotData/getDailyChanges`, device only), days, time range, show seconds, max height, threshold breaches highlighted; legacy `fieldKeys` as row 11 (`output/GridOutput.js`) | core `GridPanel` + plain `Store`, swapped per output config (amd/diary `EventIotTableCard` pattern: positional `f0…` fields, swap only while the card is in the DOM) | port |
| 13 | Map output | The device's vessel's AIS position as a rotated vessel symbol (heading / COG) and, with Show history, the track of the last N hours as a red polyline with a start dot; `AmdIotDevice/getVesselTrack`, polled every 30 s in both dashboards (paused while hidden or collapsed, an absent AIS fix retried; the track request apart so it never holds up readings; the 10 s timer is only a one-shot check for the library); a footer with last position, SOG, COG; its own Refresh; **Open in Maps** (only with amd/amdmaps: `#amdmaps/pastTrack/<mmsi>/<start>/<end>`, a classic route: `routeLink('classic/…')`); antimeridian rules: `unwrapLongitudes()` from the symbol backwards, `nearestLon()` for the symbol after the first fit, never normalised back to ±180 (`output/MapOutput.js`, `iot/docs/map-output.md`). Lightweight amd/leaflet `MapPanel` with its `createVessel()` symbol | core `GO.map.Map` (`measure`, `mousePosition`, `cluster` off) + amd/leaflet `tileLayers()`; polylines, circle markers and a rotated html marker are missing (core card M); the vessel symbol SVG belongs to amd/leaflet's neo UI | port + core |
| 14 | Overview dashboard | Toolbar: title, Edit (record **manage**), Refresh. Same rows and output types as row 8, data from `AmdIotOverview/getSeriesData` (series mix device fields and AIS fields of the vessel, catalog `getFieldCatalog`), live reload on `AmdIotData` pushes, AIS poll every 30 s while an output uses AIS. The answer lists `denied` refs (a device or AIS source the user may not read although the overview is readable): renderers show "No access" for them, not an empty series (`OverviewPanel.js` 295-307, `controller/Overview.php` 113-201) | module container sharing row 8's output components | port |
| 15 | Alert toast | Every new `AmdIotAlertEvent` shows a warning box once per event id (it arrives by sf/rtm push, `AlertRule.php` 258, and through the ordinary JMAP save path: deduplicate): "Device offline: <device>" / "No recent reading (> N min)" for stale rules, "<device> — <rule>" / "<field> = <value> (<limit>)" for thresholds; rule and device read from their stores, a failed read falls back to generic text (`MainPanel.js` `buildAlertToast()`) | core `Notify` / notification center (`notify: false` unless the owner wants a desktop notification, skill trap), rules in a tested module helper | port |
| 16 | Device dialog | `go.form.Dialog` over `AmdIotDevice`: General (name, description, vessel, UID read-only), Config and Fields as JSON code editors (auto-grow), Outputs tab (row 18), Alerts tab (row 20), Share panel. Buttons: **Test** (polls `AmdIotDevice/testPoll` until data arrives: Waiting… / Data received / No data received), **Upload data** (a JSON file of `[{measuredAt, data}]` checked and created through `AmdIotData/set`), Apply (reloads the saved device so the UID shows), Save. Test, Upload and the Alerts buttons need a saved device; a successful Test fills the Fields editor from the received schema; the Outputs tab is enabled only while Fields parses to a non-empty array, also after manual edits (`DeviceDialog.js` 283, 535, 644) | core `Dialog` (`applyButton: true`), `CodeField` (`mode: 'json'`), `SharePanel`, `UploadButton` + `file.text()` | port |
| 17 | Device clone | `go.Window`: name, vessel (default: the source's); `AmdIotDevice/clone` copies the device with a new UID and ACL and its alert rules **deactivated**, without its overviews; the device list reloads (`DeviceCloneDialog.js`, `iot/docs/device-cloning.md`) | `GO.Window` | port |
| 18 | Outputs editor | `OutputRowsEditor`: rows of output cards; drag and drop within and between rows, an empty row placeholder, per row ↑ / ↓ / Add output / Remove row, per card Edit / Clone / Delete, Add row; the value is the outputs with `rowIndex` and `sortOrder` from the layout. Used by the device dialog (device fields) and the overview dialog (vessel catalog) (`OutputRowsEditor.js`) | `FormContainer` field (skill: grid as a form value), core `dragDrop.mjs` (unverified for cards between containers) | port (build in the module) |
| 19 | Output dialog | `go.Window` editing one output in memory: type (single value, chart, grid, gauge, map), name, icon, sort order, and a fieldset per type: single value (field, decimals, change period), chart (type, time range, series rows: field, label, decimals, side, y min / max, colour, line style), grid (show mode, days, time range, seconds, max height, column rows: field, show, decimals, label, number format), gauge (field, shape, size, min, max, thickness, font size, threshold rows: value, colour), map (show history, hours). Field pickers list the device's fields or, for an overview, the catalog refs with their source; overview mode refuses a grid mixing sources (columns join on timestamps) and the device-only modes (change period, daily) (`OutputDialog.js` 788) | `GO.Window`, `FormGroup` rows, `ColorField`, `SelectField` | port |
| 19b | Overview dialog | `go.form.Dialog` over `AmdIotOverview`: name, description, sort order, Outputs tab (row 18 in overview mode over the vessel's catalog, fetched once and cached, warmed on open), Share panel; the vessel is fixed on create and edit (`OverviewDialog.js`) | core `Dialog`, `SharePanel` | port |
| 20 | Alert rules tab | `AlertRulesGrid` scoped to the device: name, active, rule text ("<field> > 30", "outside [0, 100]", "No data for N min"), cooldown, last fired; Show inactive toggle, search, Add and Add from template (templates listed when the menu opens), toolbar ⋮ Import rules (JSON file → one new rule per entry, "Imported: n. Failed: m.") and Export rules (JSON download without e-mail template ids); row ⋮ Edit, Toggle active, **Test** (`AmdIotAlertRule/test`: evaluates the condition and says why it fired or not), **Send test** (sends through the channels regardless of the condition), Export (one rule), Import (patches that rule), Delete; double click edits (`AlertRulesGrid.js` 203-432, `DeviceDialog.js` 60-350) | `GridPanel` in a dialog tab (`ownsEnterKey()` trap), core `downloadContent()`, `UploadButton` | port |
| 21 | Alert rule dialog | `AmdIotAlertRule`: name, active, type (threshold / stale), field (the device's fields), condition `<` / `>` / outside with Min / Max shown per condition, stale after (min), cooldown (default 1440), notifications (row 22); Send test (`AmdIotAlertRule/sendTest`: validates and saves the form first, keeps the dialog open, then sends to the saved recipients; works for a new rule), Apply, Save; empty number fields are sent as `null` (`AlertRuleDialog.js` 174-253) | core `Dialog` | port |
| 22 | Notifications field | Rows of channels in the rule's JSON `notifications`: E-mail (e-mail template of the iot module with write permission, recipients, CC, BCC, address list validation) and Phone (users and groups chips, at least one): only **adding** a Phone row needs sf/ntfy; existing Phone rows always load and save, or an unrelated edit would drop them. Shared by the rule and template dialogs (`AlertNotificationsField.js`, `AlertNotificationRow.js`, `EmailTemplateCombo.js`) | `FormGroup` of channel rows (skill: rows keep their other keys), `Chips` over User / Group, `ComboBox` over `EmailTemplate` | port |
| 23 | Settings | `go.Window` from the Devices toolbar (module manage): Alert rule templates (grid: name, rule text, cooldown; search, Add, ⋮ Edit / Delete; template dialog = rule dialog without device, field and active) and E-mail templates of the iot module (`Settings.js`, `AlertRuleTemplatesGrid.js`, `AlertRuleTemplateDialog.js`) | core `EmailTemplateGrid` `templateModule: {package:'amd', name:'iot'}`; a `GO.Window` with tabs, or the registry `systemSettings` card (core gap: neo opens System settings only for admins, skill trap) | port |
| 24 | Recent alerts grid | `AlertEventGrid`: when (user zone), rule name, value, e-mail sent; filtered by device, refreshed by pushes (`AlertEventGrid.js`) | `GridPanel` | port |
| 25 | Combos for other modules | `DeviceCombo` (`setVesselFilter()`), `DeviceFieldChips` (fields of a device), `EventChartRenderer` (CanvasJS of a diary log): classic used only by amd/diary | amd/diary's neo port already reads `AmdIotDevice` / `AmdIotData/getBucketed` itself (`diary/views/neo/view/EventIot*Card.mjs`); nothing to port unless diary's neo dialog gets an editable device picker | gap (not needed) |

## 2. Dependencies

`getDependencies()` lists amd/fleet, amd/leaflet, sf/canvasjs, sf/codemirror and sf/fontawesome. The views also use
sf/rtm (live readings and alerts), sf/ntfy (guarded), core e-mail templates, and through the backend amd/vessels (AIS
for the map output and the overview catalog).

| Module | What iot's views use | In neo | Must be ported first? |
|---|---|---|---|
| amd/fleet | `AmdFleetVessel` combo with `modulesVisibility`, `go.User.fleetSettings.vesselId` | `views/neo/fields.mjs` `vesselCombo({module: 'iot'})` | No |
| amd/leaflet | `go.modules.amd.leaflet.MapPanel` (lightweight) and its `createVessel()` AIS symbol | `views/neo/tileLayers.mjs`; no vessel symbol yet | No: the symbol SVG is added to amd/leaflet's neo UI in card 5 (it is amd's, not core's) |
| sf/canvasjs | the CanvasJS library | core `GO.chart.Chart` loads `canvasjs.min.js` from sf/canvasjs; no sf neo UI needed | No (core card C for crosshairs) |
| sf/codemirror | `CodeMirrorEditor` for Config / Fields | core `GO.form.CodeField` (CodeMirror from `views/neo/package.json`) | No |
| sf/fontawesome | `normalizeIconCls()` for the output icon | `views/neo/iconCls.mjs` | No (import it dynamically) |
| sf/rtm (undeclared in the views; the backend calls its PHP class from `Data::change()`) | `sendEntityChange` messages for `AmdIotData` and `AmdIotAlertEvent` (`Data::change()`, `AlertRule.php` 258) fed into `go.Db` stores | core `Rtm.mjs` connects, dispatches to a module's `rtm` key and handles `['sf','rtm','sendEntityChange']` (event `entityChange`) and `download` (card R, done) | **Yes for live updates**: core card R |
| sf/ntfy (undeclared, guarded) | adding a Phone channel only when sf/ntfy is available | sf batch | No: `client.hasCapability()` gate on Add only |
| amd/amdmaps (undeclared, guarded) | map output's Open in Maps (`#amdmaps/pastTrack/…`) | no neo views | No: a classic link (`routeLink('classic/…')`) |
| core e-mail templates | `go.emailtemplate.GridPanel` scoped to amd/iot, `EmailTemplate` combo | `emailtemplate/GridPanel.mjs` (`templateModule`) | No |
| amd/vessels (backend) | AIS position and track (`AmdIotDevice/getVesselTrack`, overview catalog `AIS · …`) | no neo views | No: only the backend is used |

**Other modules that use iot**

| Module | Use | In neo |
|---|---|---|
| amd/diary | Classic `EventIotPanel` draws with iot's `EventChartRenderer`; the log configuration names a device | Already ported on its own (diary cards 5, 11, 12): it reads the iot entities and needs nothing from iot's neo views. Once iot has routes, a device name in diary's IoT summary could link to `#iot/…` (optional) |
| amd/invoices | `FintsNotificationsField` copies the iot notification row pattern, no code dependency | — |
| amd/pms | `JobReportRenderer.php` 4091-4130 reads devices and telemetry for job reports (backend) | — |
| amd/sync | `ReferenceDeclarations.php` 376 declares the data → device reference (backend) | — |

The dependency on amd/vessels runs the other way: iot's `AisTrack.php` reads the vessels AIS history table.

**Data rule.** The upstream schema of iot and fleet stays as it is; edits go only through the existing JMAP API, the
same calls the classic client makes. Nothing needs a `neo_*` table: the selected vessel, the filter state and the
collapsed outputs are per-user UI state (`State`).

## 3. Generic pieces that belong in neo core

| Piece | Today | Core card |
|---|---|---|
| sf/rtm `sendEntityChange` (and `download`) messages (rows 8, 14, 15, 24) | classic sf/rtm `Module.js` adds the pushed entity to `go.Db` and fires `changes`; neo has the channel but no handler | **R**: `neo-ui: Rtm handles sf/rtm sendEntityChange and download` — a core handler that fires a client event per pushed entity (name + data) for module views, and `download` (http(s) URLs or a JMAP download path only, as classic); tests |
| Crosshair synced between charts (row 11) | iot `wireChartCrosshairs()` + `showCrosshairAt()` | **C**: `neo-ui: GO.chart.Chart synced crosshair group and live axis options` — charts with the same `crosshairGroup` show the crosshair / tool tip at the same x (each at its nearest point), done in the main-thread addon (no worker round trip per mouse move); a data update can also replace `axisX.stripLines` and the Y axes (today `updateData()` replaces only `options.data`, `main/addon/CanvasJS.mjs` 273) |
| Polylines, circle markers and a rotated html marker on the map (row 13) | iot `MapOutput` draws `L.polyline` / `L.circleMarker` on the amd/leaflet map; amd/leaflet `createVessel()` | **M**: `neo-ui: GO.map.Map polylines, circle markers and html markers` — `lines: [{id, points, color, weight, opacity}]`, a marker `shape: 'circle'`, a marker with `html` (escaped by the caller) and `rotation`; `fitBounds()` over lines too; longitudes beyond ±180 kept as given (iot antimeridian rule; today `map/mapOptions.mjs` 97 drops them) |

Already in core and reused: `GO.chart.Chart`, `GO.form.CodeField`, `GO.map.Map`, `GO.form.Dialog` `applyButton`,
`EmailTemplateGrid`, `downloadContent()`, `UploadButton`, `LookupDialog`.

## 4. Cards

Every card stays at M or below; each card's browser check compares with `?webclient=classic`, as a non-admin user
with iot (read on one device, write on another), a non-admin with record manage but no module manage (device ⋮
Edit / Delete yes, Clone / Settings / Add no), and once as a module manager / admin. A dialog's entry points (Add,
Edit, Clone, Settings buttons and ⋮ items) are wired by the card that delivers the dialog; card 1 only places them.
Test data: `iot/docs/test-device-temperature.sql` needs its device to exist first (create it, then run the SQL); live
readings with `UID=<that device's uid> php tools/sender.php --loop 2` (the default UID is another device), pushes need
Sockudo, otherwise a debug-only route that calls `rtm.dispatch(...)` (skill trap).

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| R. `neo-ui: Rtm handles sf/rtm sendEntityChange and download` | S | rows 8 / 14 / 15 / 24 pushes; section 3 | — |
| C. `neo-ui: GO.chart.Chart synced crosshair group and live axis options` | S | row 11; section 3 | — |
| M. `neo-ui: GO.map.Map polylines, circle markers and html markers` | S | row 13; section 3 | — |

**amd** (project `~/Projects/groupoffice26-neo-amd`, base `neo`):

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `amd/iot: neo skeleton` | M | 1-6: registration, routes (device and overview, with the vessel switch), main view with west vessel combo, Overviews and Devices lists (online dot, search, ⋮ gates), center cards with titles and empty bodies, narrow mode, `views/neo/PORTING.md` from section 1 | — |
| 2 | `amd/iot: neo filter panel and readings loading` | M | 7, 8 without outputs: filter state, presets, rows layout, collapsible cards with state, one `getRange` per load (late answers dropped, historical rules), title with the newest reading, Refresh | 1 |
| 3 | `amd/iot: neo single value and gauge outputs` | S | 9, 10 (threshold highlight, change period, icon) | 2 |
| 4 | `amd/iot: neo live updates and alerts` | S | 8 live reload, 15, 24 on core R (toast once per event id, push and JMAP paths) | R, 2 |
| 5 | `amd/iot: neo output config readers and chart output` | M | 11: the shared readers of saved chart / grid configs (legacy `fieldKeys`, dual-axis bounds, decimals) with fixtures, then the chart on core C | C, 3 |
| 6 | `amd/iot: neo grid output` | M | 12 (value / change per column, raw and daily) | 5 |
| 7 | `amd/iot: neo overview dashboard` | S | 14 without map outputs (`getSeriesData`, `denied` → "No access") | 6 |
| 8 | `amd/iot: neo map output` | M | 13 in both dashboards: amd/leaflet vessel symbol in its `views/neo`, track, 30 s poll with pause and retry, footer, Refresh, Open in Maps, antimeridian helpers ported with their tests | M, 7 |
| 9 | `amd/iot: neo device dialog and clone` | M | 16 (Outputs and Alerts tabs empty), 17; wires Add, Edit (toolbar and ⋮) and Clone | 1 |
| 10 | `amd/iot: neo outputs editor` | M | 18 in the device dialog, Edit opening a minimal output dialog (type, name, icon, sort order) | 9 |
| 11 | `amd/iot: neo output dialog: common, single value, gauge, map` | M | 19 for those types, device fields and catalog refs | 10, 5 |
| 12 | `amd/iot: neo output dialog: chart series and grid columns` | M | 19 chart and grid fieldsets with their row lists (card 5's readers), overview source rules | 11 |
| 13 | `amd/iot: neo overview dialog` | S | 19b; wires overview Add and Edit | 12 |
| 14 | `amd/iot: neo alert rule dialog and notifications` | M | 21, 22 | 9 |
| 15 | `amd/iot: neo alert rules tab` | M | 20 without JSON: list, Show inactive, Add / Add from template, row ⋮ Edit, Toggle active, Test, Send test, Delete | 14 |
| 16 | `amd/iot: neo alert rules JSON import and export` | S | 20: toolbar import (create) / export, row ⋮ import (patch) / export | 15 |
| 17 | `amd/iot: neo settings` | S | 23: rule templates grid + template dialog (card 14's notifications field), iot e-mail templates; wires the Settings button | 14 |

## 5. Open points for the owner and the coordinator

- **Live updates without core R**: cards 2-5 work without pushes (Refresh, map polls); R is a dependency of card 2 so
  that live mode is proven, not left for later.
- **Settings entry** (row 23): classic opens a module window from the Devices toolbar for module managers. neo keeps
  that button (a `GO.Window` with two tabs) instead of a System settings card, because neo opens System settings only
  for admins.
- **Alert toast**: classic showed a modal warning box per alert. Proposed: a core notification (not modal, no desktop
  notification), one per event id; the owner may prefer the modal.
- **Output icon**: the admin types Font Awesome classes (stored data). They stay Font Awesome in neo (sf/fontawesome
  `iconCls.mjs` + its CSS); the module's own UI icons stay Material Symbols (owner rule).
- **Row 25**: `DeviceCombo` / `DeviceFieldChips` / `EventChartRenderer` are not ported; diary's neo port does not need them.

## 6. Additions for go:neo-port

- **Mapping row:** classic `go.Db.store(X).on('changes')` fed by sf/rtm `sendEntityChange` (not JMAP state) → core
  Rtm handler event (card R); core lists reload only on JMAP `stateChange`, which these entities never send
  (`Data::change()` writes no `core_change`).
- **Mapping row:** charts that share a crosshair (`showCrosshairAt()` across `CanvasJS.Chart`s) → `GO.chart.Chart`
  crosshair group (card C).
- **Mapping row:** amd/leaflet `L.polyline` / `L.circleMarker` / `createVessel()` on a module map → `GO.map.Map`
  lines and html markers (card M); the vessel symbol SVG lives in amd/leaflet's `views/neo`.
- **Inventory:** a stored config that classic converts on read (iot's legacy `fieldKeys`) needs the converter in
  the first card that renders it, not in the editor card: old records must show without being saved again.
- **Inventory:** list the sf/rtm messages a module's backend sends (`sendEntityChange`, `sendMessage`): they are
  undeclared dependencies of the views.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: R `20261130-024350-neo-ui-rtm-handles-sf-rtm-sendentitychan`,
C `20261130-024352-neo-ui-go-chart-chart-synced-crosshair-g`, M `20261130-024353-neo-ui-go-map-map-polylines-circle-marke`.

amd: 1 `20261130-024440-amd-iot-neo-skeleton`, 2 `20261130-024440-amd-iot-neo-filter-panel-and-readings-lo`,
3 `20261130-024441-amd-iot-neo-single-value-and-gauge-outpu`, 4 `20261130-024441-amd-iot-neo-live-updates-and-alerts`,
5 `20261130-024441-amd-iot-neo-output-config-readers-and-ch`, 6 `20261130-024442-amd-iot-neo-grid-output`,
7 `20261130-024442-amd-iot-neo-overview-dashboard`, 8 `20261130-024442-amd-iot-neo-map-output`,
9 `20261130-024442-amd-iot-neo-device-dialog-and-clone`, 10 `20261130-024443-amd-iot-neo-outputs-editor`,
11 `20261130-024443-amd-iot-neo-output-dialog-common-single`, 12 `20261130-024443-amd-iot-neo-output-dialog-chart-series-a`,
13 `20261130-024443-amd-iot-neo-overview-dialog`, 14 `20261130-024444-amd-iot-neo-alert-rule-dialog-and-notifi`,
15 `20261130-024444-amd-iot-neo-alert-rules-tab`, 16 `20261130-024445-amd-iot-neo-alert-rules-json-import-and`,
17 `20261130-024445-amd-iot-neo-settings`.
