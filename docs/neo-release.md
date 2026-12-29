# go-neo release package

How we build and install a GroupOffice neo release (tar.gz and Debian package) without
Intermesh's build infrastructure. Intermesh's own release script is `build/build.sh`
(`docs/neo-switch.md` section 2); it needs their business and pro repositories and the
SourceGuardian encoder, which we don't use. The package holds core and the open-source modules of
this repository (`go/modules/community`, `modules`), plus Intermesh's encoded
`go/modules/business/license` (below), and needs no SourceGuardian loader.

## Pipeline

1. **Upstream state.** `neo-ui` follows GroupOffice `master` (`docs/neo-upstream-sync.md`);
   `www/version.php` names the upstream release it contains (e.g. 26.0.62, merged tag `v26.0.62`).
2. **No business and pro modules** (owner decision 2026-12-15): Intermesh's encoded modules are
   not in the package. Where their function is needed we write our own community module (projects
   first). Until 2026-12-17 the build took them from Intermesh's release tarball and could add their
   neo views (`--business-neo`); that step is removed. The build fails if `www/go/modules` holds
   anything besides `community`.
   **Except `go/modules/business/license`** (4 encoded files), taken as shipped from Intermesh's
   release tarball of the same version (`groupoffice-<version>.tar.gz` on
   github.com/Intermesh/groupoffice, checked against the SHA-256 digest GitHub keeps for the asset).
   Core can't run without it: `Environment::sourceIsEncoded()` reads `business/license/model/License.php`
   (a missing file is a fatal error during install), and `install/install.php` and `upgrade.php` call
   `License::isValid()` when the source is not encoded. With the encoded file and no loader core
   sees an encoded installation without SourceGuardian and runs as the community edition, like
   Intermesh's own release on a plain PHP: the installer shows the license page ("No thanks"), the
   business modules are never loaded. The alternative, three guards in core (file exists,
   `class_exists(License::class)`), also works (tested 2026-12-17) but is a core change for upstream.
3. **sf/amd modules** are not in the package; they are deployed per customer as before.
4. **Test**: the neo branch is tested as usual (phpunit, e2e); the package gets the smoke test below.
5. **Build**: `build/build-neo.sh`.

Decisions (owner, 2026-12-10):

- The classic client stays in the package (`--webclient=all` steps). Without the business and pro
  modules `strip-classic.sh --check-only` passes (2026-12-17: every module with a classic UI has
  `views/neo`), so a neo-only package is now possible when the owner wants one.
- Debian package `groupoffice-neo` (Provides, Replaces and Conflicts `groupoffice`), version
  `<version>+neo.<n>`, so apt doesn't replace it with Intermesh's next `groupoffice`. The
  maintainer scripts keep `groupoffice` as the dbconfig-common and Apache conf name, so paths
  (`/usr/share/groupoffice`, `/etc/groupoffice/config.php`, `/var/lib/groupoffice`) stay the same.

## Building

```bash
# from a checkout of this repository (a worktree works too); builds HEAD unless --ref is given
build/build-neo.sh --release=1 --ref=neo-ui
```

Output in `build/deploy/neo/<version>+neo.<n>/`: `groupoffice-neo-<version>+neo.<n>.tar.gz` and
`groupoffice-neo_<version>+neo.<n>-1_all.deb`. The script clones the ref into a
temporary `build/deploy/neo/source.*` folder (with submodules from GitHub) and uses that clone's
`scripts/` and `build/debian`, so uncommitted changes are not built. The tarball's files are owned by root.
It needs git, curl, node, npm and composer; the Debian package is built with `debuild` when it is
installed, otherwise in a `debian:12` container (works on a Mac with Docker). The build refuses a
ref whose `version.php` doesn't contain the tag `v<version>` (when the tag is fetched locally).

The modules' tests (`<module>/tests` and `<module>/views/neo/tests`) are removed from the package, and the
build fails when one is left, like for the Playwright specs (`views/neo/e2e`). The module `community/test`
and the core unit tests in `views/neo/tests` stay in it. The deb depends on `php-zip` (`ZipArchive`: demo
data, e-mail templates, text extraction, marketplace). Checked 2026-12-22 (test build, not published) in a clean
`debian:13` container without installing `php-zip` by hand: `core/System/install`, `core/System/demo` and
`core/Neo/build` pass.

The installation needs no SourceGuardian loader. An existing installation that has business or pro
modules installed loses their files when it switches to this package; uninstall them first (not
tested).

## Installing a demo server (Debian 13)

After `apt install ./groupoffice-neo_<version>_all.deb`, as root in `/usr/share/groupoffice`,
each command as `runuser -u www-data -- php cli.php …`: `core/System/install --adminEmail=… --url=…`,
`core/System/setPassword --username=admin`, `core/System/demo`, `core/Neo/build`.

- **PHP-FPM:** Debian's `pm.max_children = 5` is too low. Every signed-in browser holds one process for its push
  connection (`api/sse.php`, up to 120 s; its tabs share it), so a few users take them all and requests end after
  30 s with "The request timed out". The FPM log says `server reached pm.max_children`. Set it to the number of
  signed-in browsers plus a reserve for ordinary requests (40 for a demo).

## Smoke test (2026-12-17, 26.0.68+neo.1, without business and pro)

`apt install ./groupoffice-neo_26.0.68+neo.1-1_all.deb` in a plain `debian:13` container (PHP 8.4,
no SourceGuardian loader) with `mariadb-server`, `apache2` and `libapache2-mod-php`; dbconfig-common
created the database non-interactively. Then, over HTTP:

- `dpkg-deb -c`: `go/modules` holds `community` and `business/license` (4 files) only, no pro modules;
- `install/install.php` POST installs and redirects to `license.php?install=true` (license page
  with "No thanks", as in Intermesh's release on a plain PHP); `cli.php core/Neo/build` built the tree;
- `api/auth.php` login of the admin returns an access token; JMAP `Module/get` lists core and the
  22 installed community and legacy modules;
- the start page answers 200; no PHP errors in the Apache log.

Without `business/license` the same install dies in `Environment::sourceIsEncoded()` (see Pipeline).
Not checked this time: the neo start page in a browser after login, and the "No thanks" submit.

Earlier (2026-12-10, 26.0.62+neo.1, still with the encoded business modules): the tarball in the
`intermesh/groupoffice` image with SourceGuardian; the browser installer, `text/javascript` for
`app.mjs` and the workers, and login to the neo start page without console errors were checked.

Not tested yet: replacing an
installed Intermesh `groupoffice` package with `groupoffice-neo` (the old package's `prerm` runs
dbconfig-common's remove step; the database and `/etc/groupoffice/config.php` should stay, as they
are only removed on purge). Do that on a test VM before the first live upgrade.
The `postinst` runs `cli.php core/System/upgrade` and then `core/Neo/build` (a failed build doesn't stop the
installation: pages load the unminified files and the first one after 10 minutes builds again) only on an upgrade of the same package name, so after
replacing `groupoffice` with `groupoffice-neo` run both by hand (as www-data). The deb still declares
PHP >= 8.1 like Intermesh's, although GroupOffice 26 needs 8.2.
