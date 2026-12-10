# go-neo release package

How we build and install a GroupOffice neo release (tar.gz and Debian package) without
Intermesh's build infrastructure. Intermesh's own release script is `build/build.sh`
(`docs/neo-switch.md` section 2); it needs their business and pro repositories and the
SourceGuardian encoder, which we don't use.

## Pipeline

1. **Upstream state.** `neo-ui` follows GroupOffice `master` (`docs/neo-upstream-sync.md`);
   `www/version.php` names the upstream release it contains (e.g. 26.0.62, merged tag `v26.0.62`).
2. **Business and pro modules** come as shipped, SourceGuardian-encoded, from Intermesh's public
   release tarball of that version (`groupoffice-<version>.tar.gz` on github.com/Intermesh/groupoffice).
   The build checks it against the SHA-256 digest GitHub keeps for the asset. Not from
   git.intermesh.nl: we may not ship their source unencoded and we don't encode.
3. **Their neo UI** (owner decision 2026-12-10) lives in our own repository, one folder per
   module: `<module>/views/neo`. The build copies only those `views/neo` folders over
   `go/modules/business/<module>`; the encoded PHP is never changed. A module's neo tables go in
   `views/neo/install/updates.php` (`docs/neo-upstream-sync.md`). The repository doesn't exist
   yet; no business module has a neo UI so far.
4. **Test**: the neo branch is tested as usual (phpunit, e2e); the package gets the smoke test below.
5. **Build**: `build/build-neo.sh`.

Decisions (owner, 2026-12-10):

- Core only: our sf/amd modules are not in the package; they are deployed per customer as before.
- The classic client stays in the package (`--webclient=all` steps). A neo-only package is not
  possible yet: the business and pro modules have no neo UI, so `strip-classic.sh` would fail.
- Debian package `groupoffice-neo` (Provides, Replaces and Conflicts `groupoffice`), version
  `<version>+neo.<n>`, so apt doesn't replace it with Intermesh's next `groupoffice`. The
  maintainer scripts keep `groupoffice` as the dbconfig-common and Apache conf name, so paths
  (`/usr/share/groupoffice`, `/etc/groupoffice/config.php`, `/var/lib/groupoffice`) stay the same.
- Nothing is published yet (no apt repository, no GitHub release): the files are copied to the server.

## Building

```bash
# from a checkout of this repository (a worktree works too); builds HEAD unless --ref is given
build/build-neo.sh --release=1 --ref=neo-ui
# with the neo views of business modules (a checkout of our repository, <module>/views/neo):
build/build-neo.sh --release=1 --ref=neo-ui --business-neo=../business-neo
```

Output in `build/deploy/neo/<version>+neo.<n>/`: `groupoffice-neo-<version>+neo.<n>.tar.gz` and
`groupoffice-neo_<version>+neo.<n>-1_all.deb`. The script clones the ref into a
temporary `build/deploy/neo/source.*` folder (with submodules from GitHub) and uses that clone's
`scripts/` and `build/debian`, so uncommitted changes are not built. The tarball's files are owned by root.
It needs git, curl, node, npm and composer; the Debian package is built with `debuild` when it is
installed, otherwise in a `debian:12` container (works on a Mac with Docker). The build refuses a
ref whose `version.php` doesn't contain the tag `v<version>` (when the tag is fetched locally) and
a business neo folder for a module the upstream release doesn't have.

The installation needs the SourceGuardian loader for the encoded modules, like an Intermesh install.

## Smoke test (2026-12-10, 26.0.62+neo.1)

The tarball was mounted as `/usr/local/share/groupoffice` in the `intermesh/groupoffice` image
(PHP 8.4 with SourceGuardian) with MariaDB 11.8, the same way `build.sh run_tests()` does:

- browser installer (`install/install.php`) ran; `cli.php core/Neo/build` built the tree;
- `app.mjs` and the neo.mjs workers are served as `text/javascript`;
- the encoded business classes load (`business\finance\model\Debtor`, `business\license\model\License`);
- login (with the forced password change) opens the neo start page without console errors.

The deb was checked with `dpkg-deb -f` (name, version, Provides/Replaces/Conflicts) and contains
the encoded business and pro modules. Not tested yet: `apt install` of the deb, and replacing an
installed Intermesh `groupoffice` package with `groupoffice-neo` (the old package's `prerm` runs
dbconfig-common's remove step; the database and `/etc/groupoffice/config.php` should stay, as they
are only removed on purge). Do that on a test VM before the first live upgrade.
The `postinst` runs `cli.php core/System/upgrade` only on an upgrade of the same package name, so after
replacing `groupoffice` with `groupoffice-neo` run it by hand (as www-data). The deb still declares
PHP >= 8.1 like Intermesh's, although GroupOffice 26 needs 8.2.

## Deploying (lessons from the intranet.smartflows.io test, 2026-12-09)

- Run `php cli.php core/Neo/build` again after every file upload: a new build id has no tree
  until it runs.
- A data folder shared with an older install serves its old classic scripts: delete
  `<file_storage_path>/cache/clientscripts`.
- With Apache `AllowOverride None` the `.htaccess` is skipped: enable
  `conf-available/groupoffice.conf` (the Debian package does), which serves `.mjs` as
  `text/javascript` and sets `Cache-Control: no-cache` on the neo files, and enable `mod_headers`.
