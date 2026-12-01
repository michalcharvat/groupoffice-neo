# neo: sf/webrtc port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 (board task `20261130-032721-sf-webrtc-neo-port-analysis-and-card-spl`) to plan
an sf/webrtc port for embedded chat huddles in neo, option (b) of open point 1 in `docs/neo-chat-port.md`. This page holds the sf/webrtc analysis; the work is in the board cards under "Cards". The
models are `docs/neo-chat-port.md` and `docs/neo-portcall-port.md`. Module code goes to the sf-mono branch `neo`
(`~/Projects/groupoffice26-neo-sf`); the core addon goes to `neo-ui` in this repository.

Sources read:

- `sf/webrtc/views/extjs3`: 5 files, 951 lines (`Module.js` 469, `CallWindow.js` 220, `CallControls.js` 115,
  `IncomingCallDialog.js` 79, `SystemSettingsPanel.js` 68) plus `themes/default/style.css` (272 lines)
- `sf/webrtc/Module.php`, `controller/Call.php`, `model/Call.php`, `model/Settings.php`, `install/*`,
  `docs/journal.md`
- sf/chat: `views/extjs3/MainPanel.js` 729-960 (huddle flow), `views/extjs3/Module.js` (call rtm handlers),
  `controller/Channel.php` (`startCall`, `joinCall`, `leaveCall`, `endCall`), `model/adapters/WebRtcAdapter.php`
- GO.neo: `src/Rtm.mjs`, `ModuleRegistry.mjs` header, `src/main/addon/*` (SignaturePad, Notifications as the
  pattern), `systemsettings/fields.mjs`, `docs/neo-core-components.md` "Third-party DOM libraries in a module"
- Other users of the media APIs: only sf/aiassistant `views/extjs3/VoiceInput.js` (getUserMedia + MediaRecorder)

Nothing was run in a browser. Points marked "unverified" are for a card to prove first. A Codex review
(gpt-6.2-astra) checked this page against the sources; its 14 findings are worked in (section 8).

## 1. Inventory by behaviour

Line refs: M `Module.js`, CW `CallWindow.js`, CC `CallControls.js`, ICD `IncomingCallDialog.js`, SSP
`SystemSettingsPanel.js`, CMP chat `MainPanel.js`.

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','webrtc')`, entity `Call`, system settings panel; no main panel, routes, portlets or links (M 3-8). `getDependencies()`: sf/rtm, sf/chat; module right `mayRead` for Internal on install | `ModuleRegistry.register({package: 'sf', name: 'webrtc', rtm, systemSettings})`, no `mainView` | port |
| 2 | System settings | Card "WebRTC" (`ic-videocam`): fieldset ICE: STUN server, TURN server, TURN secret (password, write-only: the server never returns it, a blank save keeps it), credential TTL 60-86400; fieldset Mesh: max mesh participants 2-8 (SSP) | registry `systemSettings`, `systemsettings/fields.mjs` `textField` (password input), `numberField`; neo `NumberField` clamps instead of marking invalid (say so in PORTING.md) | port |
| 3 | ICE servers | `Call/getIceServers` once per page, cached for the page's life (M 96-108); TURN credentials are HMAC with `turnTtl` (default 1 h), so a call more than `turnTtl` after the first gets expired TURN credentials (classic bug) | fetch per call start / accept, never cached across calls; handed to the core addon as data (no STUN / TURN URL in core) | port (fixed) |
| 4 | Start a call | `startCall(channelId, userIds, callType)` called by chat (CMP 796-818, always `'video'`): if already in a call, show the window and offer to peers not connected yet; else HTTPS check (`navigator.mediaDevices`), `userIds.length > maxMeshParticipants` → alert, getUserMedia `{audio, video}`, call window, one `RTCPeerConnection` per user with an offer (M 110-156) | core addon (cards A1, A2) does media and peers; module call controller in the App worker relays SDP / ICE through `Call/signal` | port |
| 5 | Incoming call | rtm `callOffer` `{callerId, callerName, channelId, callType, sdp}` (sender stamped by the server): **already in a call → auto-accept** whatever the channel, and the accept reuses the running stream whatever the user picks (Audio still sends the camera) (M 22-30, 165-179, see open point 2); else modal dialog (avatar, escaped name, "is calling you", Decline / Audio / Video, not closable) and `playSound('ringtone')` (ICD; the file does not exist in `themes/Paper/sounds`, classic rings silently) | rtm handler in the App worker → dialog in a main view picked after every await (amd/dms rtm pattern); one ring per shared App worker, not per tab (another browser profile or device still rings); dialog closes on the caller's `callHangup` (classic left it open); not closable, no Escape, not draggable, as classic; actions `call_end` / `call` / `videocam` | port |
| 6 | Accept / decline | Accept: media (or the running stream), peer, remote offer, queued ICE drained, answer → `Call/signal call-answer` (M 158-223). Decline: `Call/signal call-declined`, errors ignored (M 225-238) | call controller + addon | port |
| 7 | Signalling | `callAnswer` sets the remote answer and drains queued ICE; `iceCandidate` adds or queues only when a peer exists (candidates for an offer still ringing are **dropped**: M 64-77); `onicecandidate` → `Call/signal ice-candidate` with `candidate.toJSON()`; server relays through `sf/rtm sendMessage` after the channel check (`controller/Call.php` 60-104). The server stamps `callerId`, `callerName`, `userId`, `displayName` on every signal, but classic finds the peer by the client-supplied `answererId` / `fromId` (M 46-77): a member of any shared channel can inject an answer or ICE into another negotiation. Signals without `channelId` take a fallback check that misses a direct member paired with a group member (Call.php 67-103) | worker keys every signal by the server-stamped `userId`, accepts it only for a peer of the active call in the expected state, buffers ICE of a pending (ringing) offer (bounded, dropped on decline / cancel / timeout / session change), relays candidates as objects (`sdpMid`, `sdpMLineIndex`); neo sends `channelId` on every signal so the server's exact-channel check applies; classic fixes in card F2 | port (fixed) |
| 8 | Peer lifecycle | `ontrack` → remote video; `connectionState` `disconnected` or `failed` → remove peer (M 277-282); `callHangup` → remove that peer, window stays (M 80-85) | addon event `connectionState`; neo drops on `failed`, and on `disconnected` only after a grace period (it is often transient) | port (changed, say so) |
| 9 | Hang up | Notify every peer `call-hangup`, close peers, stop tracks, `Call/set endedAt` only if `currentCallId` (never set: dead code, M 347; the server sets `endedAt` in `SfChatChannel/endCall`), destroy window, `onCallEnded` callback for chat (M 324-365). Window close (X) = hang up (CW 45-53). A screen share stream is not stopped (`_screenStream` is separate) | controller `end()` stops every capture (camera, microphone, screen), closes peers, `ended` event; no `Call/set` | port (fixed) |
| 10 | Call window | `go.Window` 480×360, min 320×240, `stateId`, video grid by remote count (1 full, 2 side by side, 3+ 2×2), local video as muted PiP overlay, draggable inside the container (mouse and touch, CW 57-113) | `GO.Window` with core video components (card A1), **pinned to the owner window**: no popout (header button or drag across the edge) because the streams live in that window's addon; `show()` from another window focuses the owner; grid by CSS classes from the remote count; PiP drag in the addon (pointer events) | port |
| 11 | Controls | Toolbar centred: Mute (`mic` / `mic_off`, toggles audio tracks), Camera (`videocam` / `videocam_off`), Switch camera (`switch_camera`, only with 2+ video inputs, cycles devices, replaces the track on every sender), Share screen (`screen_share`, only with `getDisplayMedia`; replaces the video sender's track, browser "stop sharing" reverts the senders but leaves the PiP on the ended screen and the toggle pressed; peers added while sharing get the camera), Hang up (`call_end`, red) (CC, M 367-468). Switch camera ignores the camera-off state | `GO.Toolbar` buttons with the classic glyphs (outlined Material Symbols); the addon tracks the active video source: preview, new peers and the toggles follow it; mute / camera-off survive a switch; `getDisplayMedia()` called in the click's user activation (addon DOM listener on the button, unverified) and picker cancel tested | port (fixed) |
| 12 | Audio-only call | An accepted audio call has no video sender: screen share changes only the local preview, switch camera adds a local track that only later peers get (M 371-405, 444-463; classic limit) | same; a renegotiated `addTrack` is out of scope | gap (classic limit, report) |
| 13 | Declined notification | rtm `callDeclined` → flyout "<name> declined the call" shown at once (name escaped, M 87-94) | a `Notify.mjs` toast in the owner window (plain text) | port |
| 14 | API for sf/chat | `startCall`, `endCall`, `callWindow.show()`, `localStream` / `callWindow` checks, `onCallEnded` callback, installed only in chat's own `openCall()`: a call accepted from the incoming dialog never reaches chat's end logic (CMP 737-979); `_inCall` is set before the media succeeded | an exported call controller with **one active call**: `start({channelId, userIds, callType})` resolving to started / cancelled / failed, `show()`, `leave()`, `stopForEnd()` (received End: stop media and peers, send nothing), `activeChannelId`, events `started` (also for an accepted incoming call) and `ended` | build (module) |
| 15 | Call log entity | `Call` JMAP entity (`sf_webrtc_call`), ACL by chat channel membership, read by chat's call cards (`Message::callDataOf`) | unchanged; no neo view lists calls (classic has none either) | — |

Classic behaviours to note for the owner: starting or joining an embedded huddle offers to the direct members in
`channel.users` (not group-derived members, who do get chat's rtm events), so members not in the huddle are rung
again on every join (CMP 806-818). It is a **star, not a mesh**: two users who each accepted the starter's offer
never connect to each other, so in a three-person huddle they don't hear each other (M 116-136, 185-193; open point
5). The participant check counts the other users only and runs only on a fresh outgoing start (not when the call
runs, not on accept), and chat has its own limit `webrtcMaxParticipants` (1-10, default 3) besides webrtc's
`maxMeshParticipants` (2-8, default 4).

## 2. Media in neo: where it runs

`MediaStream`, `RTCPeerConnection` and `<video>.srcObject` exist only in a browser window, not in the App worker,
and a stream can't be posted to a worker. So:

- **Core addon `GO.main.addon.WebRtc`** (`www/views/neo/src/main/addon/WebRtc.mjs`, cards A1-A3): owns every capture
  of a call (camera, microphone, screen) and stops all of them on every exit, the peer connections (keyed by a
  caller-chosen peer key), track toggles, device list, camera switch, screen share (`replaceTrack`) and attaching a
  stream to a `<video>` by DOM id. It sends `iceCandidate` (the candidate object), `track`, `connectionState` and
  `screenShareEnded` to the App worker as custom DOM events (`DomEvents.sendMessageToApp`, SignaturePad pattern) and
  answers SDP as strings. It loads nothing from a URL and knows no server: ICE servers come in as data from the module
  (`Call/getIceServers`), so STUN / TURN stay module config. A mount token per call (formbuilder Signature rule) so a
  late close of an old call can't end a new one.
- **Core video component** (`GO.component.Video`, card A1): a `<video autoplay playsinline>` with `muted`, `mirror`
  and a `stream` key (`'local'` or a peer key) that asks the addon to attach on mount and detach on destroy.
- **Owner window.** A call lives in the browser window it was started or accepted in (that window's addon). Its
  call window may not pop out (`GO.Window` header popout and drag across the page edge are switched off), `show()`
  from another window focuses the owner, and the worker hangs up idempotently when the owner window goes (neo
  already removes a leaving window's port on `pagehide`, `apps/go/app.mjs`; a last DOM event from `beforeunload` is
  not reliable alone), on logout and on userChanged, also while a capture permission prompt is still open.
- **App worker side** (module, cards W2-W4): one active call, the signalling state machine over `Call/signal` and
  the rtm handlers, the dialogs and the window.

Why core: it is a browser API without a library, the second user is sf/aiassistant's voice input (microphone
capture), and the owner rule puts shared main-thread pieces in core. A dev demo `#dev/core/WebRtc` with two peers in
one window (loopback) proves it without a second user or a TURN server.

## 3. Dependencies

| Module | What webrtc's views use | In neo | Must come first? |
|---|---|---|---|
| sf/rtm | the user channel for the five signalling handlers (`Call/signal` → `rtm\Module::sendMessage`) | core `src/Rtm.mjs` subscribes `private-user.<id>` and dispatches to the registry `rtm` key (done). `dispatch()` calls the handler detached (`fn(args)`), does not await it and catches only synchronous throws: register bound wrappers that catch rejections; `Call/signal` success is no delivery proof (rtm logs and returns) | No (done) |
| sf/rtm presence (card R `20261130-024330`) | not used by webrtc | done (review) | No |
| sf/rtm `sendEntityChange` (card `20261130-024350-neo-ui-rtm-handles-sf-rtm-sendentitychan`) | not used by webrtc (only `sendMessage`) | backlog | No |
| sf/chat | the only caller (`startCall`, `endCall`), channel membership for `Call/signal` and the `Call` ACL | chat neo cards 1-10 (backlog / review) | W2-W4 need nothing of chat; chat card 11 needs chat card 10 and W4 |
| core principals / avatars | caller avatar and name in the incoming dialog | `principalAvatarHtml()`, `GO.Relations` | No |

**What sf/chat card 10 needs from this port:** nothing; it stays "URL providers" and shows embedded huddles as
"join in the classic client" (its open point 1 (a)). The embedded huddle comes with a new chat card 11 after card 10
and W4, which swaps that message for calls through the API of row 14.

**Data rule.** `sf_webrtc_call` and the chat tables stay as they are; everything goes through the existing JMAP
calls. Nothing needs a `neo_*` table: the call window's size is UI state (`stateId`), the PiP position is not kept
(classic did not keep it either).


## 4. Cards

Every card stays at M or below. Browser checks need two users on :8027 with a shared chat channel (two browser
contexts; Playwright `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` gives camera and microphone
without hardware; three contexts for the huddle checks) and Sockudo for the rtm relay; without Sockudo the signalling
handlers can be driven through a debug-only route calling `rtm.dispatch([pkg, module, method, args])` (amd/dms
pattern), which tests handlers, not the relay, and must wait for the controller's observable outcome, not the
dispatch's return value. Compare with `?webclient=classic` (both users classic, then one classic and one neo: the
signalling is the same, so mixed calls must work).

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| A1. `neo-ui: WebRTC addon - media capture, video component, owner window` | M | `GO.main.addon.WebRtc` capture part (getUserMedia `{audio, video}`, error codes for no `mediaDevices` / HTTPS / denied, track enable per kind, stop all captures, mount token), worker helper `src/WebRtc.mjs` (owner window id, events, cleanup on pagehide / logout / userChanged), `GO.component.Video` (attach / detach by stream key), local PiP drag (pointer events); doc section in `docs/neo-core-components.md`; mocha tests for the worker side | — |
| A2. `neo-ui: WebRTC addon - peer connections and ICE` | S | peers by key with ICE servers as data (no URLs), offer / answer / remote description as SDP strings, `addIceCandidate` with the per-peer queue until a remote description exists, candidate events as objects, `connectionState` / `track` events, close one / all; dev demo `#dev/core/WebRtc` (two peers in one window, loopback) | A1 |
| A3. `neo-ui: WebRTC addon - devices and screen share` | S | video input count, camera switch keeping the enabled state, screen share with `replaceTrack` on every video sender, active video source for preview and new peers, `screenShareEnded` (browser stop), `getDisplayMedia()` inside the click's user activation (unverified: a DOM listener in the addon), picker cancel; dev demo extended | A2 |

**sf** (project `~/Projects/groupoffice26-neo-sf`, base `neo`). Each card writes its rows into
`webrtc/views/neo/PORTING.md`:

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| W1 | `sf/webrtc: neo registration and system settings` | S | 1, 2: `views/neo/Index.mjs` (no main view), settings card with the classic glyph (`videocam`), TURN secret write-only (blank keeps, never shown), TTL / participants ranges, `views/neo/PORTING.md` from section 1 | — |
| W2 | `sf/webrtc: neo call controller and signalling` | M | 3, 4, 6-9, 14: one active call per worker; ICE servers per call; start (participant limit) / accept (fresh media with the picked type when no call runs, else only an offer of the active call's channel) / decline; signalling over `Call/signal` with `channelId` on every signal, signals keyed by the server-stamped `userId` and accepted only from expected peers in the expected state, bounded ICE buffer for a ringing offer; huddle connection rule of open point 5; rtm handlers as bound wrappers catching rejections, pending state reserved before awaits and checked (call token, user, owner) after them; hang up, `leave()` / `stopForEnd()`, `started` / `ended` events, start resolving to started / cancelled / failed; state dropped on logout / userChanged; mocha tests of the state machine with a fake addon | A2, W1 |
| W3 | `sf/webrtc: neo incoming call and call window` | M | 5, 10, 13: incoming dialog in a main view (avatar, escaped name, Decline / Audio / Video with `call_end` / `call` / `videocam`, not closable / no Escape / not draggable, closes on the caller's hangup or a cancelled offer, ring per open point 3), declined toast in the owner window, call window pinned to the owner (no popout) with the 1 / 2 / 4 grid and local PiP, a Hang up button, a debug-only `#webrtc-dev/call/<channelId>` start route until chat card 11; browser walk with two and three users, neo↔classic | W2 |
| W4 | `sf/webrtc: neo call controls` | S | 11, 12: Mute, Camera, Switch camera (2+ inputs), Share screen (with `getDisplayMedia`; browser stop reverts preview and toggle), tooltips toggle as classic; narrow (phone) layout of the window; audio-only limit noted | A3, W3 |

**sf/chat** (project `~/Projects/groupoffice26-neo-sf`, base `neo`):

| # | Card | Size | Scope | After |
|---|---|---|---|---|
| 11 | `sf/chat: neo embedded huddles (sf/webrtc)` | S | chat row 21 for the embedded provider: Start / Join call the webrtc API with the channel's other members, the call button shows the window while in the call, bar and button derived from the controller's state for the channel (`started` / `ended`, also for a call accepted from the incoming dialog and for a call of a channel not shown), Leave / Hang up per open point 1, a received `callEnded` runs `stopForEnd()` (no Leave / End sent back), a start whose media fails after `startCall` created the huddle leaves it again (`leaveCall`, or `endCall` for the initiator) and shows the capture error, the repeated participant warning does not enter a call (chat backend card B); only with `ModuleRegistry.isAvailable('sf', 'webrtc')`, otherwise card 10's classic hint stays; three-user walk | chat 10, W4 |

**Classic and backend fixes** (sf repo, `26.0.x`; reach `neo` with the next merge):

| Card | Size | Scope |
|---|---|---|
| F1. `sf/webrtc: classic call auto-accepts offers from another channel; TURN credentials cached past their TTL` | S | `views/extjs3/Module.js`: `callOffer` while in a call auto-accepts any user sharing any channel and the accept reuses the running stream (open point 2): auto-accept only offers of the running call's channel, ring otherwise; `fetchIceServers()` caches TURN credentials for the page's life: fetch per call; stop `_screenStream` in `endCall()` |
| F2. `sf/webrtc: Call/signal trusts answererId / fromId and misses group members without channelId` | S | `controller/Call.php`: stamp `answererId` and `fromId` with the sender as it does `callerId` / `userId` (classic finds the peer by them), and for signals without `channelId` use the full membership (direct or group, `Call::userIsChannelMember()` over the shared channels) instead of the two partial queries; PHPUnit for both; journal 2026-10-29 suggestion 2 (bind signals to an active call) stays open |

Board card ids: section 7.

## 5. Open points for the owner and the coordinator

1. **Leave and End** (CMP 795-806, 834-859, 936-979): chat installs `onCallEnded` only in its own `openCall()`. With
   it, Hang up, Leave and closing the call window all run `endHuddle()` → `SfChatChannel/endCall`, which ends the
   huddle for everyone when the user is the initiator or a channel manager and fails silently for anyone else. A
   call accepted from the incoming dialog skips it entirely. A received End (`chat.callEnded`) only updates the
   channel and its cards: the classic receiver's peer connections stay open. Proposal for neo (card 11): Leave and
   Hang up call `SfChatChannel/leaveCall` (exists, broadcasts `callMemberLeft`) and leave the huddle running; End
   stays the explicit button for the initiator / managers; a received End stops media and peers. Card 11 does this
   unless the owner keeps classic.
2. **Auto-accept while in a call** (row 5): classic auto-accepts an offer from anyone who shares any channel with
   the user, also for another channel (and an offer without `channelId`), and reuses the running stream, so that
   user gets the recipient's camera and microphone without being asked. neo has one active call and auto-accepts
   only an offer whose `channelId` is that call's channel; anything else rings, and an accept while another call
   runs asks first (W2). Classic fix card F1, server card F2. Security-relevant: the owner decides how urgent F1 / F2
   are.
3. **Ringtone** (row 5): `ringtone.mp3` exists neither in classic nor in neo (`resources/sounds` has
   `desktop-login`, `desktop-logout`, `dialog-question`, `message-new-email`). Proposal: W3 plays `dialog-question`
   while the dialog is open, in the owner window, honouring the user's mute setting (classic `mute_sound`), and
   cancels it with the offer. Core `Notifications.playSound()` keeps one sound pending until the first interaction
   and has no cancel: W3 adds a cancel (or a small core change in the same card). A real ringtone needs a sound file
   with a known licence.
4. **Disconnected peers** (row 8): classic drops a peer on `disconnected`, which ICE often recovers from on its own;
   neo waits a grace period (W2 picks it, about 5 s). Say "changed" in PORTING.md.
5. **Star instead of mesh** (section 1): in classic a three-person huddle started by A connects A-B and A-C, never
   B-C. Proposal for W2: a user who accepts or joins offers to every other participant of the active call, with the
   lower user id making the offer between two users to avoid glare (both offering at once); participants are learned
   from the accepted peers' signals and chat's `callMemberJoined`. Mixed calls with a classic user keep classic's star
   for that user. The owner may instead accept the classic limit (two-person calls only work fully).

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`); this task works only in its worktree.

- **Mapping row:** browser media (getUserMedia, `RTCPeerConnection`, `<video>.srcObject`, `getDisplayMedia`) → core
  `GO.main.addon.WebRtc` + `GO.component.Video` (cards A1-A3): streams never reach the App worker; the worker holds
  call state and relays SDP strings and ICE candidate objects. A window that shows a main-thread resource may not pop
  out of its owner browser window.
- **Inventory:** a module that is only an API for another module (webrtc for chat: no main panel) still gets a
  PORTING.md, with the API (row 14) as a row, and its first caller as its own card.
- **Trap:** classic handlers that ring per tab (one rtm socket per tab) ring once per shared App worker in neo: the
  dialog goes to one main view, picked after the awaits. Core `Rtm.dispatch()` does not await or bind the handler.
- **Trap:** a relay that stamps some fields server-side (`Call/signal`) still passes the others through: key on the
  stamped ones.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: A1 `20261130-034420-neo-ui-webrtc-addon-media-capture-video`, A2 `20261130-034421-neo-ui-webrtc-addon-peer-connections-and`,
A3 `20261130-034421-neo-ui-webrtc-addon-devices-and-screen-s`.

sf: W1 `20261130-034421-sf-webrtc-neo-registration-and-system-se`, W2 `20261130-034422-sf-webrtc-neo-call-controller-and-signal`,
W3 `20261130-034422-sf-webrtc-neo-incoming-call-and-call-win`, W4 `20261130-034423-sf-webrtc-neo-call-controls`;
chat 11 `20261130-034423-sf-chat-neo-embedded-huddles-sf-webrtc` (after chat card 10 `20261130-024426-sf-chat-neo-huddles-url-providers`).

Classic / backend (`26.0.x`): F1 `20261130-034425-sf-webrtc-classic-auto-accepts-offers-fr`,
F2 `20261130-034426-sf-webrtc-call-signal-trusts-answererid`.

## 8. Codex review

Codex (gpt-6.2-astra) reviewed the first draft against the sources. All 14 findings were accepted: unverified
`answererId` / `fromId` (F2, W2), auto-accept needs one active call and a stream tied to it (W2, open point 2),
Leave / End and received End (card 11, open point 1), no popout of the call window (section 2), screen capture
lifecycle (A3, W4, row 11), ICE dropped while ringing (row 7, W2), rtm dispatch not awaited (section 3, W2), a
`started` event and start outcome for chat (row 14, card 11), star instead of mesh and the limits (section 1, open
point 5), group members in the fallback check (F2), a cancellable ringtone honouring mute (open point 3), toast
instead of the notification list and a non-dismissable incoming dialog (rows 5, 13), the split of A and W2 into
smaller cards, and wrong line references. One correction to finding 1: the server already stamps `userId` on every
signal, so neo keys on it and does not wait for F2.
