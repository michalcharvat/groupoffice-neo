# neo: the phone breakpoint

One width decides "phone" in the neo client: **576px** (GOUI `$breakpointSmall`). At most 576 CSS px is a phone,
577 and up is not. It lives in two places that a unit test keeps equal (`www/views/neo/tests/phoneBreakpoint.test.mjs`):

| Where | What | Use |
|---|---|---|
| `src/util/device.mjs` | `PHONE_WIDTH`, `isPhone()`, `watchPhone()` | behaviour in JS (core and modules import it) |
| `resources/scss/go/_go.scss` | `go.$phone-width`, `@include go.phone { … }`, `@include go.not-phone { … }` | core SCSS |
| `src/util/device.mjs` `watchPhoneBodyCls()`, called by `GO.view.Viewport` and `GO.view.PopupView` | `body.go-phone` of each window | module CSS, which is plain CSS without the mixin |

## Rules

- Core SCSS never writes its own width media query: `@include go.phone` / `go.not-phone`. Overlays under
  `resources/scss/go` get `go.` injected (`buildScripts/generateGoTheme.mjs`); partials and `resources/scss/src`
  files `@use` `_go.scss` themselves.
- **Modules never write `@media` for the phone**, and never their own `576`/`600` constant. In module CSS a phone
  rule is `body.go-phone .my-thing { … }` (it reaches dialogs too: they hang off `document.body`); in module JS
  `import {PHONE_WIDTH, isPhone, watchPhone} from '…/views/neo/src/util/device.mjs'`. Better still, the phone look
  comes from the core component the module composes, with no module CSS at all.
- A layout that depends on the panel's own width, not the window's, uses a container query (`@container`), as
  `GO.modules.ModulePanel` and sf/chat do; that is not a phone breakpoint.
- Height queries (`max-height`, a phone held sideways) are not covered by this and stay as they are
  (`dialog/Base.scss` 576px, `LoginView.scss` 600px).

## Allowed exceptions (listed in the unit test)

- `go/toolbar/Base.scss` 600px: it undoes neo's own `toolbar/Base.css` rule, which neo writes at 600px. It has to
  match neo's width, not GO's.
- `src/apps/go/MainView.scss` 1199px: GOUI's medium breakpoint (narrower module tabs), not the phone.

body.go-phone is set once the window's viewport has mounted and measured itself (loading and login card included);
before that, and in a page without the neo client, only a `go.phone` media rule applies. Use the mixin for anything
visible on the first paint. `go.not-phone` is `(width > 576px)`, not `min-width: 577px`, so a fractional window
width (576.5px) falls on one side, as `watchPhone()` does.

## Touch screens: no hover tooltips

A tap fires mouseenter and focus, so neo's shared tooltip (`Neo.tooltip.Base`, the `tooltip` config) and
`htmlTooltips()` (`.go-html-tooltip`) showed on a phone and stayed until the next tap. `go/shared/_components.scss`
hides both under `@media (hover: none) and (pointer: coarse)` (device capability, not width: a narrow desktop window
keeps them, a touch laptop with a mouse too). `title` and `aria-label` stay. Tests: `tests/touchTooltips.test.mjs`,
`e2e/touchTooltips.spec.mjs` (a toolbar's tooltip is wired a moment after the module shows: the spec waits before
tapping, or it passes even without the rule).

## Desktop: a tooltip only for the user's own pointing

neo's shared tooltip shows on every mouseenter and focusin of a target, so it also showed on its own: Chrome
dispatches mouseenter when a layout moves an element under a still pointer (a maximized dialog put "Open in new
window" there), and code moving the focus (maximize, a dialog opening, a menu closing) fired focusin. Two patches,
in force for every component:

- `src/main/hoverGate.mjs` (wired in `src/main/DomEvents.mjs`, main thread): a mouseenter at the coordinates of the
  last mousemove (or before any) is held back and goes out to the app at the pointer's next real move, if it is still
  inside the element (with that move's `buttons`); the leave of a held enter is dropped, and so is a held element
  that left the DOM. An enter with a mouse button held always goes out (drag and drop follows boundary events). A real move dispatches its enters before its mousemove,
  so the comparison works; a synthetic mousemove at unchanged coordinates is ignored. This holds back every app-side
  mouseenter of a still pointer, not only the tooltip's.
- `src/tooltip.mjs` (app worker, imported by `apps/go/app.mjs`): `Neo.tooltip.Base` shows on focusin only when the
  focus is keyboard focus (`focusVisible`, which the patched `DomEvents.onFocusIn` adds from `:focus-visible`), and
  not on an enter while a mouse button is held (a window drag or resize); a mousedown anywhere hides it, a pending
  show included. `focusWithoutTooltip()` stays for focus
  moved by code after a key press, which is `:focus-visible`.

Tests: `tests/tooltipShowCondition.test.mjs`, `e2e/tooltipShowCondition.spec.mjs` (the tool's position is read
after the maximize animation: read during it, the pointer ends up over the editor and the test proves nothing).
