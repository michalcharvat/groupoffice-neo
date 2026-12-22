# neo core member diff: GO 26 core classes vs neo, member by member

`docs/neo-core-map.md` compares the core client file by file. A class there can be **done** while one of its
members is missing (N1: `ifInState` in `data/EntityStore.js`). This doc compares every **done** or **partial**
row member by member: config options and public methods a module can set or call, fired events, JMAP calls and
their arguments, legacy routes, keys, t() texts (buttons, menu items, messages), and branches on permission,
phone width and empty selection.

## How to run it

```sh
# candidates per map row (rerun after core changes; compare the counts on stderr with the last run)
cd www/views/neo && node buildScripts/coreMemberDiff.mjs --md /tmp/member-diff.md --json /tmp/member-diff.json
node buildScripts/coreMemberDiff.mjs --only grid/GridPanel.js   # one row
node buildScripts/coreMemberDiff.mjs --extract <file>...          # what the rules find in a file, as JSON
node buildScripts/coreMemberDiff.mjs --selftest                   # rules against the fixtures, and the diff step
# upstream sync: port list of what a GroupOffice master range changed (docs/neo-upstream-sync.md, "Member port list")
node buildScripts/coreMemberDiff.mjs --merge <sync merge commit> --md /tmp/port-list.md
```

`buildScripts/coreMemberDiff.mjs` reads the done/partial rows of `docs/neo-core-map.md`, extracts the items of the
ExtJS file and its neo counterpart(s) with the ast-grep rules in `www/views/neo/tools/member-diff/` (see "Extraction
rules"; a worktree without `node_modules` or GOUI submodules falls back to the main checkout), follows
`window.groupofficeCore.*` into the GOUI core (`www/views/goui/groupoffice-core/script`) for the JMAP side, and lists
each ExtJS item that the counterpart does not have by name: **missing** (no neo file has it) or **elsewhere** (another
neo file has the name). A member counts only when a module ExtJS file that names the class also names the member
(`www/go/modules`, `www/modules`, sf, amd); minified vendor bundles (more than half of the file in lines over 10,000
characters: chart.js, xlsx, vis-timeline, mammoth) are not scanned (a warning says so).

### Extraction rules

ast-grep (`brew install ast-grep`; 0.51 used; `AST_GREP=<binary>` for another one) runs the rules in
`www/views/neo/tools/member-diff/rules/*.yml`, one rule per kind of item, all in one `ast-grep scan --json=stream` per
batch of files (`sgconfig.yml`). Every rule is written for the typescript grammar, which `languageGlobs` also applies
to `.js` and `.mjs`: it parses the core, legacy, neo and GOUI trees without error nodes (checked 2026-12-17; a
`parse-error` match gives a warning), so one rule covers ExtJS, GOUI and neo, and `.ts` line numbers are exact.

| Rule | Extracts |
|---|---|
| `object-member`, `class-member`, `object`, `class` | object and class members (`$K`, `$FN` for a method); the script puts each into the innermost object or class body around it |
| `ctx-ext-class` (+ `-owner`), `ctx-namespace` | ExtJS class bodies (`Ext.extend/define/apply/applyIf/override`, `go.X = {...}`) and their owner |
| `ctx-static-config`, `export-name` | neo `static config` keys, exported names |
| `event-fire`, `event-add` | `fireEvent()` / `fire()`, `addEvents()` |
| `entity-call`, `entity-property`, `jmap-store-call`, `jmap-store-class`, `ctx-jmap-args`, `string` | entities, JMAP methods, JMAP argument keys |
| `rpc-url`, `key-handler`, `text-t`, `edge-branch`, `core-ref`, `token` | legacy routes, keys, t() texts, permission/phone/selection branches, GOUI delegation, names (neo `.mjs` only) |

The script (`collect()`, `neoMembers()`) normalises what the rules capture (keys, owners, the `PLUMBING` list,
the known JMAP argument names) and does the comparison; the rules only find.

To add a rule: write `rules/<id>.yml` (`language: typescript`, `severity: hint`) with metavariables for what it
captures, add a `case '<id>'` to `collect()` that puts the item into its category, add the construct to a fixture in
`tools/member-diff/fixtures/` (`ext.js`, `goui.ts`, `neo.mjs`), run `--update-fixtures`, review the diff of
`expected.json` and run `--selftest` (also `tests/coreMemberDiff.test.mjs` in the neo mocha suite). Two traps:
- `$F($A, $$$)` needs a second argument; `$F($A $$$)` matches one or more.
- ast-grep lists every node an `inside` / `has` touched in the match's JSON (`metaVariables.multi.secondary`). An
  `inside` a class body or a big object therefore prints the whole body once per member: the output grew past
  Node's 512 MB string limit. Members are matched without `inside`; the object or class around them comes from the
  ranges of the `object` / `class` matches. Capture small nodes, and only use `inside` towards small ones.

### Semgrep rules for fixed gaps

A gap fixed in neo that a pattern can catch gets a Semgrep rule in `scripts/semgrep/neo.yml` (test cases in
`scripts/semgrep/neo.js`), run by CI (`.github/workflows/semgrep.yml`) and `scripts/semgrep.sh` next to
`groupoffice.yml`:
- `neo-jmap-request-outside-client`: a `fetch` / XHR / `sendBeacon` to `jmap.php` outside `src/jmap/Client.mjs` sends
  no `ifInState` (N1, 97f2a5f452). Tests and e2e specs are excluded.
- `neo-toast-unknown-position`: a toast position neo.mjs 14 does not know (`'tc'`, `'bc'`) shows no toast (87f5351d73).

`semgrep --test --metrics=off scripts/semgrep` tests them; `semgrep scan --config scripts/semgrep/neo.yml www` finds
nothing on the 2026-12-17 tree (nor in the sf and amd repositories).

Name matching misses a member that exists by name but behaves differently: judge every candidate by reading both sides.
