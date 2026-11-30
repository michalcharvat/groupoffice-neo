# neo: sf/chat port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port sf/ntfy, sf/openvpn, sf/wireguard, sf/mcp and sf/chat to neo. This page
holds the chat analysis; the work is in the board cards under "Cards". The model is `docs/neo-portcall-port.md`.
Module code goes to the sf-mono branch `neo` (`~/Projects/groupoffice26-neo-sf`); core neo pieces go to `neo-ui` in
this repository.

Sources read:

- `sf/chat/views/extjs3`: 10 files, 4,371 lines (`MessageView.js` 1,199, `MainPanel.js` 987, `ChannelPanel.js` 689,
  `MessageComposer.js` 612, `DetailPanel.js` 303) plus `themes/default/style.css` (1,488 lines)
- `sf/chat/Module.php`, `controller/Channel.php` / `Message.php` (method list, guards), `model/Message.php`
  (filters, save guards), `model/Channel.php` (filters), `docs/journal.md`, `TODO.md`
- `sf/rtm/views/extjs3/Module.js` (presence channel), `sf/webrtc/Module.php` + `views/extjs3` (size, dependencies)
- GO.neo: `src/Rtm.mjs`, `src/Badges.mjs`, `ModuleRegistry.mjs` header, `alerts/NotificationCenter.mjs`,
  `form/HtmlEditor*.mjs`, `menu/EmojiMenu.mjs`, `preview/FilePreview.mjs`, `Format.mjs` avatars,
  `docs/neo-core-components.md` (section list)

Nothing was run in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

Line refs: MV `MessageView.js`, MC `MessageComposer.js`, MP `MainPanel.js`, CP `ChannelPanel.js`, DP
`DetailPanel.js`, AW `AttachmentWindow.js`, TP `ThreadPanel.js`.

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','chat')`, entities `SfChatChannel`, `SfChatMessage` (creator relations), system settings panel, `initModule` adds the panel; no routes, no portlets, no link windows (`Module.js`) | `ModuleRegistry.register({package:'sf', name:'chat', capability:'go:sf:chat', mainView, systemSettings, rtm, badge})` | port |
| 2 | Routes | none in classic (entity chips set `location.hash` directly, MV 488) | `#chat` and a new `#chat/channel/<id>` (needed so a notification click opens the channel); `mainView.route(path)` | port (new hash) |
| 3 | Layout | Responsive at 1000 px. West 280 px: channel panel. Center: channel header toolbar (back in narrow, title, Messages / Pinned / Files toggles, call button, search, info) over a card layout of messages+composer / files / pinned. East: collapsible detail panel (channel info, thread 420 px, user profile, attachment preview) (MP 1-320) | `ModulePanel` subclass: `createWest/Center/East()`, center `TabContainer` or card container, header `Toolbar` | port |
| 4 | Channel list | One HTML list: ungrouped channels, then each **space** (type `space`, collapsible, ⋮) with its child channels (`parentId`), then a **Direct Messages** list (other user's name and avatar, online dot, call indicator, unread badge, × hides the DM via `SfChatChannel/hideDm`). Bold + badge when `unreadCount > 0`. Store: `SfChatChannel` `excludeHidden: true`, sorted by name; reloads on create / destroy, patches rows on change (CP 1-420) | `GO.tree.TreePanel` (spaces as folders) or `GO.list.TextList` with group headers; DMs a second list; `principalAvatarHtml()` | port (`TreePanel` `stateId` keeps collapsed spaces in `neo_state`) |
| 5 | Channel ⋮ / context menu | Notifications submenu (All / Mentions only / Mute → `SfChatChannel/setUserPreferences {notifyLevel}`, current value from `users[me].notifyLevel`, default mentions), Edit (ChannelDialog), Delete (confirm, `SfChatChannel/set destroy`); right click opens it too (CP 380-460). Classic shows Edit / Delete to everyone; the server decides | `GO.menu.List` with check items, `ConfirmDialog.ask()` | port. Gates in neo: Edit needs WRITE, Delete MANAGE (the channel owns its ACL), "+" New Channel `mayManageChannels`; member changes on an existing channel and `/invite` need WRITE **and** `mayManageChannels`; DM members and type are fixed (`model/Channel.php` 98, 240; `controller/Channel.php` 144) |
| 6 | Users / start DM | Toolbar "Users" toggle switches the west to a user directory (`Principal` `entity: User`, online dots); a click calls `SfChatChannel/startDm {userId}` and selects the new DM after reload; hiding a DM selects the first regular channel (CP 140-200, 600-664). On the first load classic selects the first regular channel; in neo an explicit route wins over that | `GO.list.TextList` over `Principal`, `client.call()` | port |
| 7 | Channel dialog | `go.form.Dialog` on `SfChatChannel`: name (required), topic, type channel / space, Space combo (`type: space`, only for type channel), visibility public / private; tab Members (Chips `memberUserIds` over Principal Users, `memberGroupIds` over Group); SharePanel. "+" New Channel in the west toolbar (`ChannelDialog.js`) | `GO.form.Dialog` + `GO.form.Chips` + `addSharePanel()`; member changes need `mayManageChannels` on the server (journal 2026-10-29) | port |
| 8 | Open a channel | Title (`# name`, DM: other user's name), Messages card, `lastReadMessageId` for the unread marker, load messages, composer bound, detail reloaded if open, `SfChatChannel/markRead {channelId, messageId: channel.lastMessageId}` (an omitted `messageId` clears the cursor: `controller/Channel.php` 53-79), local `unreadCount = 0` and badge − old count, call button state (`getAvailableProviders`), huddle bar (MP 330-420) | module code | port |
| 9 | Message list load | Last 50 top-level messages (`SfChatMessage/query` total, then `position: total-50`), scroll to "New" separator or bottom; scrolling to the top loads 50 older (`before: <oldest createdAt>`), scroll position kept; no virtualisation (MV 775-1004). The server's `before` is a strict `createdAt <`: messages sharing the boundary timestamp can be skipped (`model/Message.php` 157), so the neo list needs a boundary check (ids of the oldest second) | **core card M** (bottom-anchored list with load-older and scroll anchoring) | build (core) |
| 10 | Message rendering | Day separators (Today / Yesterday / date), grouping of consecutive messages of one author (avatar hidden, time on hover), "New" separator + unread class, avatar with online dot, body: server-sanitised HTML with client auto-links (`target=_blank`), GO entity links → chips, `@Name` → mention span; attachments (200×200 thumbs, file chips), URL preview cards (blob or remote image / favicon), reaction badges, thread line "N replies · time · View thread", "Pinned" badge, call card with a live duration and Join, system messages (MV 29-343, 160-260) | one view-data builder on the worker side (separator / continuation / unread flags computed once, not three times as in classic); `sanitizeHtml()`, `entityLink()` / `routeLink()` for chips, `client.thumbUrl` / download URLs via `client.apiUrl` | port |
| 11 | Message actions | Hover bar (react, thread, ⋮). ⋮: Reply in thread, Pin / Unpin (`set {pinned}`, any member: the server allows it on purpose, `Message.php` internalSave comment), Forward (menu of the other channels; creates a copy with "Forwarded:", attachments and previews), Mark read (the selected id) / unread (the previous id or 0; both take the returned `unreadCount`), Delete (confirm; shown to the author and admins). Forwarding switches to the target channel; a click on a sender name or a mention opens the profile (MV 357-760, MP 589-636) | CSS `:hover` row bar + `GO.menu.List`; `ConfirmDialog.ask()` | port. Delete on the server: the author (broken on GO 26, see open point 3), else the default `canDestroy` = DELETE level on the channel ACL or admin (`controller/Message.php` 47, core `EntityController` 938). neo shows Delete to the author and to users with DELETE level on the record (`permissionLevel`) |
| 12 | Reactions | Click a badge toggles it; emoji picker (`go.menu.EmojiMenu`) adds one; server keeps one reaction per user per message (`SfChatMessage/react`), pushes rtm `reaction` (MV 547-579, controller/Message.php 55-124) | core `menu/EmojiMenu.mjs` | port |
| 13 | Thread | East panel: parent message on top, a `MessageView` and a composer bound to `threadId`; the store loads every reply and reloads on a matching new reply (DP 95, 173-218, 264-274; `ThreadPanel.js` with its 50 limit is not the one in use) | the row 9 list with a `threadId` filter, paged like the channel | port |
| 14 | Composer | `TextArea`: Enter sends (`SfChatMessage/set create {channelId, threadId?, body, attachments, mentions, urlPreviews}`, body escaped + nl2br on the client), Shift+Enter newline, then `markRead` with the new id; `@` mention autocomplete (`Principal/query` users, 8 rows, Enter takes the first, mentions as `[{entityId}]`); emoji at the caret; attach menu (Upload, "Add from GroupOffice" through `GO.files.createSelectFileBrowser` when legacy/files is on; neo: files `SelectFilesDialog.ask()`, as site's `ContentPanel.mjs` 531, then blobs through the files `createBlob` action); attachment-only sends; own message clears the "New" marker and scrolls to the bottom; drag and drop of files (`go.Jmap.upload`); attachment chips with ×; link previews while typing (800 ms debounce, max 3, `SfChatChannel/fetchUrlPreview`, dismissable); typing emit `SfChatChannel/typing` at most every 3 s; `/invite` opens the dialog on Members (with `mayManageChannels`) (MC) | **core card S** for the field (see section 3); `UploadButton`, `component/dragDrop.mjs`, `jmap/Uploader.mjs` | port + core |
| 15 | Pinned / Files tabs | Pinned: messages `pinned: true` of the channel, newest first, × unpins (WRITE). Files: messages `hasAttachments`, **one row per attachment** (icon by type, name, author · date: the query returns messages, the rows are flattened), an image opens inline, others download. Header search filters the active tab (`text`, `attachmentName`) and the message list (`text`) (MP 30-120, 180-260) | `GO.grid.EntityList` / `GridPanel` over `SfChatMessage` with filters, `SearchButton` | port (flattening in the module, not `EntityList` as is) |
| 16 | Detail panel | Channel info (name or "Direct Message", topic, members with avatars, a click opens the profile), user profile (avatar 64, name, a DM action for another user), thread (DP; its attachment preview mode is not wired: a click opens `AttachmentWindow`) | core `detail/Card` sections in the east slot | port |
| 17 | Attachment lightbox | `go.Window`: image, video / audio (autoplay), PDF iframe, else a file card; prev / next over the message's attachments, ← → Esc, Download (AW) | **core card L**: a preview window over `GO.preview.FilePreview` with an ordered file list, index, ← → Esc and Download; core media use controls with `preload="metadata"`, classic autoplays; card L decided: no autoplay (`GO.preview.FilePreviewWindow`) | build (core) |
| 18 | Live updates (rtm) | Module.js handlers: `newMessage` (add to store, unread +1 when not viewing, flyout + sound `message-new-instant`; the server also pushes thread replies and call messages, which don't count as unread, and counts depend on DM / mention / notify level: `model/Message.php` 280, 369, 522), `updateMessage` (body, calls, thread counters), `deleteMessage` (handler only: no server emitter; deletes and pin changes reach other clients only through entity changes), `reaction`, `channelUpdate`, `callStarted` / `callEnded` / `callMemberJoined` / `callMemberLeft`, `typing` (title "X is typing…" + bar above the composer, 3 s timeout). Server sends them with `sf/rtm Module::sendMessage()` (model/Message.php 487-565, controller/Channel.php) | core `src/Rtm.mjs` + registry `rtm` key (exists, used by amd/dms); JMAP push for deletes / pins; flyout = `notificationCenter.add()` with `sound` and `muteSound: null` (classic chat honours only the global mute); neo has no `message-new-instant.mp3` (`resources/sounds`: `message-new-email`, `dialog-question` …) | port |
| 19 | Unread badge | Module tab count: sum of `unreadCount` after the first channel load, then +/− from rtm and markRead, `GO.mainLayout.setNotification('sf-chat', n)` (Module.js 150-170) | core `Badges.mjs`: registry `badge: {entities: ['SfChatChannel'], count}` (sum of the server's `unreadCount`); `Badges` recounts on entity changes, so no second client-side counter (it would overwrite the right total) | port |
| 20 | Presence | Online dots on DMs, the user directory and message avatars from sf/rtm's `presence-online` channel (`go.rtmPresence.members`, `pusher:member_added/removed`) (CP 470-500, rtm `Module.js` 75-98) | **missing in core `Rtm.mjs`** (only `private-user.<id>`) | build (core) |
| 21 | Huddles / calls | Call button (only when `getAvailableProviders` lists one: it answers a plain array, classic reads `response.providers`), `startCall` / `joinCall` (WRITE; WebRTC participant limit warning → confirm → `force: true`, which the server answers with the same warning again), `leaveCall`, `endCall` (channel access + initiator or `mayManageChannels`), huddle bar above the composer (Join / Leave / End). URL providers (Jitsi, needs a configured community/jitsimeet; a Call record is saved in sf/webrtc's table even then) open `callData.url` in a new tab; embedded calls go to **sf/webrtc** (`startCall(channelId, userIds, 'video')`, its call window and offer handler) (MP 620-990, `controller/Channel.php` 450-660) | URL provider: `window.open` through core; embedded WebRTC: sf/webrtc has no neo UI and chat has no classic join route | port (URL) + gap (WebRTC) |
| 22 | System settings | Card "Chat": DM provider, group provider (combos from `getAvailableProviders` + Auto), WebRTC max participants 1-10 (`SystemSettingsPanel.js`) | registry `systemSettings`, `systemsettings/fields.mjs`; neo `NumberField` clamps instead of marking invalid | port |
| 23 | Strings | `emptyText`, "Unknown" and a few others are hardcoded English (MV 5, 46, 76) | `t()` in neo, new keys in `language/en.php` | port |

## 2. Dependencies

`getDependencies()` lists only sf/rtm. The views also use sf/webrtc, legacy/files, community/comments-style
core Principal / Group and community/jitsimeet (the Jitsi provider) without declaring them.

| Module | What chat's views use | In neo | Must come first? |
|---|---|---|---|
| sf/rtm | the user channel for every live event (row 18), the presence channel (row 20) | core `src/Rtm.mjs` subscribes `private-user.<id>` and dispatches to the registry `rtm` key; **no presence channel** | The user channel: no (done). Presence: core card R before card 8 |
| sf/webrtc (optional, `getDependencies` of webrtc lists chat, not the other way) | `startCall()`, `endCall()`, `callWindow`, `onCallEnded` for embedded huddles (row 21) | no neo UI (`views/extjs3` 951 lines: getUserMedia / RTCPeerConnection in a call window) | No. In neo an embedded-provider call is a gap: open point 1 |
| legacy/files | "Add from GroupOffice" in the attach menu (`GO.files.createSelectFileBrowser`) | files neo `SelectFilesDialog.ask()` (used by site `ContentPanel.mjs` 531) and the files `createBlob` action | No: card 5 uses them |
| core Principal / Group / avatars | names, avatars, chips | `GO.Relations`, `principalAvatarHtml()`, `GO.form.Chips` | No |

**Other modules that use chat:** sf/webrtc (its classic call window posts into chat channels). Nothing in neo yet.

**Data rule.** The upstream tables of chat stay as they are; everything goes through the existing JMAP API, the
same calls the classic client makes. Nothing found needs a `neo_*` table: collapsed spaces and the west toggle are
per-user UI state (`State`).

## 3. Generic pieces that belong in neo core

Owner rule (2026-11-27): generic list / detail / dialog logic and shared libraries go to neo core.

| Piece | Today | Core card |
|---|---|---|
| Presence (who is online) from sf/rtm's `presence-online` channel | classic `go.rtmPresence` in sf/rtm `Module.js` 75-98; core `Rtm.mjs` subscribes only the user channel and forwards only `auth` (236-267), while a presence subscribe needs the signed `channel_data` too (`rtm/auth.php` 72) and the raw `pusher_internal:subscription_succeeded` / `member_added` / `member_removed` frames | **R**: `neo-ui: Rtm presence channel (online users)` (S) |
| A bottom-anchored message list: newest at the bottom, load older at the top with the scroll position kept (main-thread measure + restore, or `overflow-anchor`), append live rows and stick to the bottom only when the user was there, `scrollToRow(id)`, rows from view data with delegated clicks on `data-*` | classic hand-built DOM in MV 880-1004 and MP 455-540; comments and messenger-like views need the same | **M**: `neo-ui: bottom-anchored message list (load older, scroll anchoring)` (M); done: `GO.list.MessageList` + `GO.main.addon.BottomAnchor`, see `neo-core-components.md` |
| Chat composer gaps of `HtmlEditor`: the mention plugin takes a provider and the main-thread editor already handles suggestion keys (`main/addon/HtmlEditor.mjs` 1458), the emoji plugin inserts at the caret. Missing: a pick that returns the **user id** while inserting the display name, suggestion acceptance winning over submit-on-Enter, a toolbar-less mode, dropped files uploaded and handed out as attachments | classic `TextArea` + caret code (MC) | **C**: `neo-ui: HtmlEditor chat composer mode (Enter submits, mention ids, file drop)` (S) |
| A preview window over `GO.preview.FilePreview` for an ordered list of files: index, ← → Esc, Download, media autoplay decision | classic `AttachmentWindow.js`; any module with several attachments per record needs it | **L**: `neo-ui: file preview window with prev / next` (S) |

## 4. Cards

Every card stays at M or below; each card's browser check compares with `?webclient=classic`, as a non-admin user
with chat (two users for live rows: one sends, one watches) and once as admin. Without Sockudo on dev, rtm handlers
can be driven through a debug-only route that calls `rtm.dispatch([pkg, module, method, args])` (amd/dms pattern),
but that skips the transport: card R tests the raw frames with the fake WebSocket, and card 8 checks deletes and
pins through JMAP push, not rtm.

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| R. `neo-ui: Rtm presence channel (online users)` | S | `Rtm.mjs`: subscribe `presence-online` after the user channel with `auth` + `channel_data` from sf/rtm `auth.php`, member set from the `pusher_internal:*` frames, `isOnline(id)`, `presenceChange` event; cleared on logout / userChanged / reconnect; mocha tests with the fake WebSocket | — |
| M. `neo-ui: bottom-anchored message list (load older, scroll anchoring)` | M | rows from view data, `loadOlder` at the top with the position kept, append with stick-to-bottom, `scrollToRow(id)`, delegated `rowClick` with the `data-*` target; dev demo + mocha tests | — |
| C. `neo-ui: HtmlEditor chat composer mode (Enter submits, mention ids, file drop)` | S | toolbar-less mode, `submitOnEnter` that yields to an open suggestion list, mention pick returning `{id, name}`, `filesDropped` with uploaded blobs; comments unchanged | — |
| L. `neo-ui: file preview window with prev / next` | S | `GO.Window` over `FilePreview`: ordered files + start index, ← → Esc, Download, autoplay decision; dev demo | — |

**sf** (project `~/Projects/groupoffice26-neo-sf`, base `neo`). Each card writes its rows into
`chat/views/neo/PORTING.md`:

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `sf/chat: neo skeleton and channel list` | M | 1-4, 8 (without the message list), 19, 23: registration, routes `#chat` / `#chat/channel/<id>` (new: notification clicks need it; a route wins over the first-channel auto-select), ModulePanel with narrow mode, channel list with spaces / DMs / badges / call indicator, markRead with `messageId`, module badge from the server counts, `views/neo/PORTING.md` from section 1 | — |
| 2 | `sf/chat: neo channel dialog and channel menu` | M | 5, 7: dialog (Space combo only for channels, Members chips, SharePanel), "+" New Channel, channel ⋮ (notify level, Edit, Delete) with the gates of row 5 | 1 |
| 3 | `sf/chat: neo user directory, DMs and settings` | S | 6, 22: user directory, start DM, hide DM (select the first channel after), system settings card | 1 |
| 4 | `sf/chat: neo message timeline` | M | 9, 10: load, load older with the same-timestamp boundary check, separators, grouping, unread marker, body rendering (links, entity chips, mentions), attachments, URL previews (per open point 2), reactions shown, call / system cards | M, 1 |
| 5 | `sf/chat: neo composer` | M | 14: send (attachment-only too), mentions, emoji, upload, drop, Files picker (`SelectFilesDialog` + `createBlob`, several files), link previews, typing emit, `/invite` (gates of row 5), own send clears "New" and scrolls down, draft cleared on channel switch | C, 2, 4 |
| 6 | `sf/chat: neo message actions and reactions` | M | 11, 12: hover bar, ⋮ (pin, forward + switch to the target, mark read / unread, delete per row 11), reactions + emoji picker, profile from sender / mention (needs card 9's profile: until then the click is a no-op, say so) | 4 |
| 7 | `sf/chat: neo thread and attachment preview` | S | 13, 17: thread in the east slot (paged, composer with `threadId`), attachment click opens core card L's window | L, 5 |
| 8 | `sf/chat: neo live updates, notifications and presence` | M | 18 (without the call handlers), 19, 20: rtm handlers, typing display, desktop notification per the server's rules (not for thread replies, own or muted, DM first message creates the channel row) with `muteSound: null` and the sound of open point 4, click opens `#chat/channel/<id>`, deletes / pins through JMAP push, online dots; results dropped after `userChanged` | R, 4 |
| 9 | `sf/chat: neo pinned, files and detail panel` | M | 15, 16: Pinned (unpin with WRITE), Files (flattened attachment rows, one message with several files tested), message search, channel info, user profile with the DM action | 3, 4 |
| 10 | `sf/chat: neo huddles (URL providers)` | S | 21 without the embedded window: providers as a plain array, call button, start / join (WRITE), leave (`leaveCall`), end (initiator or `mayManageChannels`), participant limit confirm, huddle bar, call cards' Join, call rtm handlers; tested with Jitsi configured; embedded providers per open point 1 | 8 |

**Backend** (sf repo, `26.0.x`; reaches `neo` with the next merge):

| Card | Size | Scope |
|---|---|---|
| B. `sf/chat: author may not delete own message on GO 26; startCall force repeats the warning` | S | `controller/Message.php` 47 compares the int `userId` with the string `getUserId()` (GO 26) strictly, so an author with only WRITE can't delete; `startCall` with `force: true` answers the participant warning again (`controller/Channel.php` 499-524). PHPUnit for both |

Board card ids: section 7.

## 5. Open points for the owner and the coordinator

1. **Embedded WebRTC huddles** (row 21): sf/webrtc has no neo UI and chat has no classic route to join a channel's
   call, so neo can't hand over to classic for one click. Options: (a) hide Start / Join in neo when the provider for
   the channel is embedded and say "join in the classic client" in the huddle bar, (b) port sf/webrtc (own analysis
   card; its media would run as a main-thread addon). Card 10 does (a) unless the owner decides otherwise.
2. **URL previews** (rows 10, 14): classic shows the cached blob thumbnail / favicon and falls back to the remote
   `image` / `favicon` URL that the client sent with the message (`MessageView.js` 242-250; not checked against
   `sf_chat_url_cache` on save). neo choice: blob-only previews (no remote fetch by other members' browsers) or the
   classic fallback; links only for http(s). Server-side validation is a `26.0.x` question.
3. **Author delete** (row 11): broken on GO 26 by the strict id comparison; backend card B fixes it. Until then neo
   shows Delete as row 11 says and the server refuses authors without DELETE level.
4. **Notification sound** (row 18): neo has no `message-new-instant.mp3`. Use `message-new-email`, or add the classic
   file to `www/views/neo/resources/sounds` in card 8.

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`); this task works only in its worktree.

- **Mapping row:** classic `go.rtmPresence` (sf/rtm presence channel) → core `Rtm` presence (card R).
- **Mapping row:** `GO.mainLayout.setNotification(id, n)` from a module's own counter → core `badges.set(name, n)`
  plus a registry `badge` count for the first load.
- **Mapping row:** `go.Notifier.flyout` + `playSound(name)` → `notificationCenter.add({…, notify: true, sound})`.
- **Inventory:** a classic view that bypasses its store (`suspendEvents`, hand-built HTML inserted into the DOM,
  `_add` / `_fireChanges` on the entity store) keeps row logic in several copies: list each copy's rules and build
  one view-data function in neo.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: R `20261130-024330-neo-ui-rtm-presence-channel-online-users`, M `20261130-024349-neo-ui-bottom-anchored-message-list-load`,
C `20261130-024350-neo-ui-htmleditor-chat-composer-mode-ent`, L `20261130-024352-neo-ui-file-preview-window-with-prev-nex`.

sf: 1 `20261130-024420-sf-chat-neo-skeleton-and-channel-list`, 2 `20261130-024510-sf-chat-neo-channel-dialog-and-channel-m`,
3 `20261130-024510-sf-chat-neo-user-directory-dms-and-setti`, 4 `20261130-024510-sf-chat-neo-message-timeline`,
5 `20261130-024510-sf-chat-neo-composer`, 6 `20261130-024421-sf-chat-neo-message-actions-and-reaction`,
7 `20261130-024511-sf-chat-neo-thread-and-attachment-previe`, 8 `20261130-024511-sf-chat-neo-live-updates-notifications-a`,
9 `20261130-024511-sf-chat-neo-pinned-files-and-detail-pane`, 10 `20261130-024426-sf-chat-neo-huddles-url-providers`.

Backend (`26.0.x`): B `20261130-024427-sf-chat-author-delete-broken-on-go-26-st`.

A Codex review (gpt-6.2-astra) checked this page against the sources before the cards were made; its 16 findings are
worked in (mark read `messageId`, permission gates, unread / notification rules, provider contract, card split,
core preview window, files picker, thread paging, rtm transport, sound asset, composer scope, preview fallback, files
flattening, navigation details).
