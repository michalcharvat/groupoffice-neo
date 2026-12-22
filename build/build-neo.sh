#!/usr/bin/env bash
#
# GroupOffice neo release package (go-neo)
#
# Builds an installable tar.gz and Debian package of the neo branch: core and the open-source
# modules of this repository (go/modules/community, modules). Intermesh's business and pro modules
# are not in it (owner decision 2026-12-15), so it needs no SourceGuardian loader. Only
# go/modules/business/license is added, as shipped (encoded) in Intermesh's release tarball of the
# same version (www/version.php of the ref): core needs it to detect an encoded installation
# (Environment::sourceIsEncoded()) and fails without it; without the loader core then runs as the
# community edition, like Intermesh's own release does.
#
# Usage: build/build-neo.sh --release=<n> [--ref=neo-ui]
#
#   --release       neo release number of this GroupOffice version: 26.0.62 + --release=1 builds
#                   26.0.62+neo.1.
#   --ref           Commit, branch or tag of this repository to build. (default: HEAD)
#
# Nothing is published. Output: build/deploy/neo/<version>/groupoffice-neo-<version>.tar.gz and
# groupoffice-neo_<version>-1_all.deb. Needs git, curl, node, npm, composer and debuild or docker
# (the Debian package is then built in a debian:12 container). See docs/neo-release.md.

set -euo pipefail

BUILD_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$BUILD_ROOT")"
UPSTREAM_REPO="Intermesh/groupoffice"

REF=HEAD
RELEASE=""

for arg in "$@"; do
	case "$arg" in
		--ref=*) REF="${arg#*=}" ;;
		--release=*) RELEASE="${arg#*=}" ;;
		*) echo "Unknown argument: $arg" >&2; exit 1 ;;
	esac
done

log() { echo; echo "==> $*"; echo; }
die() { echo "ERROR: $*" >&2; exit 1; }

[[ "$RELEASE" =~ ^[0-9]+$ ]] || die "--release=<n> is required (a number)"

WORK_DIR="$BUILD_ROOT/deploy/neo"
mkdir -p "$WORK_DIR"
# own clone per run: builds of two refs at the same time don't mix their sources
SRC="$(mktemp -d "$WORK_DIR/source.XXXXXX")"
trap 'rm -rf "$SRC"' EXIT

log "Checking out $REF"
git clone -q "$REPO_DIR" "$SRC"
git -C "$SRC" checkout -q "$(git -C "$REPO_DIR" rev-parse "$REF^{commit}")"
# the submodule URLs are relative to the GroupOffice repository, not to this local clone
git -C "$SRC" remote set-url origin "https://github.com/$UPSTREAM_REPO.git"
git -C "$SRC" submodule update -q --init

VERSION="$(sed -nE 's/^return "([0-9.]+)";/\1/p' "$SRC/www/version.php")"
[[ -n "$VERSION" ]] || die "Could not read the version from www/version.php"
if git -C "$REPO_DIR" rev-parse -q --verify "refs/tags/v$VERSION" >/dev/null \
	&& ! git -C "$SRC" merge-base --is-ancestor "$(git -C "$REPO_DIR" rev-parse "v$VERSION^{commit}")" HEAD; then
	die "$REF says version $VERSION but doesn't contain tag v$VERSION"
fi

NEO_VERSION="$VERSION+neo.$RELEASE"
PACKAGE_NAME="groupoffice-neo-$NEO_VERSION"
BUILD_DIR="$WORK_DIR/$NEO_VERSION"
PACKAGE_DIR="$BUILD_DIR/$PACKAGE_NAME"

# Intermesh's release of the same version, checked against the digest GitHub keeps for the asset
UPSTREAM_TAR="$WORK_DIR/upstream/groupoffice-$VERSION.tar.gz"
log "Getting upstream groupoffice-$VERSION.tar.gz"
digest="$(curl -fsSL "https://api.github.com/repos/$UPSTREAM_REPO/releases/tags/v$VERSION" \
	| node -e 'const r = JSON.parse(require("fs").readFileSync(0)), a = (r.assets || []).find(a => a.name === process.argv[1]);
		console.log(a?.digest?.replace(/^sha256:/, "") ?? "")' "groupoffice-$VERSION.tar.gz")"
[[ -n "$digest" ]] || die "No release asset groupoffice-$VERSION.tar.gz with a digest on github.com/$UPSTREAM_REPO"
if [[ ! -f "$UPSTREAM_TAR" ]] || ! shasum -a 256 -c <<< "$digest  $UPSTREAM_TAR" >/dev/null 2>&1; then
	mkdir -p "$(dirname "$UPSTREAM_TAR")"
	curl -fL -o "$UPSTREAM_TAR" "https://github.com/$UPSTREAM_REPO/releases/download/v$VERSION/groupoffice-$VERSION.tar.gz"
	shasum -a 256 -c <<< "$digest  $UPSTREAM_TAR" || die "Checksum of $UPSTREAM_TAR doesn't match"
fi

log "Building $PACKAGE_NAME"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"
cp -R "$SRC/www" "$PACKAGE_DIR"

# go/modules of this repository holds community only (no business, no sf/amd); fail if that changes
extra="$(find "$PACKAGE_DIR/go/modules" -mindepth 1 -maxdepth 1 ! -name community)"
[[ -z "$extra" ]] || die "Only go/modules/community may come from this repository, found: $extra"
up="groupoffice-$VERSION"
tar xzf "$UPSTREAM_TAR" -C "$PACKAGE_DIR" --strip-components=1 "$up/go/modules/business/license"
echo "From upstream: go/modules/business/license"

# The same steps as build_package() and build_tar() of build.sh with --webclient=all
"$SRC/scripts/install-npm.sh" nodev "$PACKAGE_DIR"
(cd "$PACKAGE_DIR" && npm prune --omit=dev --ignore-scripts --audit=false --fund=false)
(cd "$PACKAGE_DIR/views/neo" && node buildScripts/release.mjs --in-place "$PACKAGE_DIR")
rm -rf "$PACKAGE_DIR/views/neo/resources/css" "$PACKAGE_DIR/views/neo/resources/scss/theme-go"
# unit and integration tests of the modules: <module>/tests and <module>/views/neo/tests
find "$PACKAGE_DIR/go/modules" "$PACKAGE_DIR/modules" -type d -name tests -prune -exec rm -rf {} +
leftover="$(find "$PACKAGE_DIR" \( -path '*/views/neo/e2e' -o -path '*/node_modules/@playwright' \
	-o -path "$PACKAGE_DIR/go/modules/*/tests" -o -path "$PACKAGE_DIR/modules/*/tests" \) -print -prune)"
[[ -z "$leftover" ]] || die "Test code in the package: $leftover"

"$SRC/scripts/install-composer.sh" --no-dev "$PACKAGE_DIR"
# remove sensitive files OWASP WSTG - WSTG-INFO-05
rm "$PACKAGE_DIR"/composer.json "$PACKAGE_DIR"/composer.lock "$PACKAGE_DIR"/vendor/composer/installed.json

log "Creating $PACKAGE_NAME.tar.gz"
# root-owned in the archive, like Intermesh's: not the builder's uid on the server
if tar --version | grep -q bsdtar; then owner=(--uid 0 --gid 0 --uname root --gname root); else owner=(--owner=0 --group=0 --numeric-owner); fi
tar czf "$BUILD_DIR/$PACKAGE_NAME.tar.gz" "${owner[@]}" -C "$BUILD_DIR" "$PACKAGE_NAME"

log "Building Debian package"
deb_dir="$BUILD_DIR/debian"
cp -R "$SRC/build/debian" "$deb_dir"
# Own package name, so apt doesn't replace it with Intermesh's next groupoffice version. The maintainer
# scripts keep "groupoffice" as the dbconfig-common and Apache conf name: same database settings and paths.
perl -pi -e 's/^Source: groupoffice$/Source: groupoffice-neo/; s/^Package: groupoffice$/Package: groupoffice-neo/;
	s/^Conflicts: groupoffice-com,/Provides: groupoffice\nReplaces: groupoffice\nConflicts: groupoffice, groupoffice-com,/;
	s/^Description: GroupOffice groupware and CRM$/Description: GroupOffice groupware and CRM with the neo web client/' \
	"$deb_dir/debian/control"
grep -q '^Package: groupoffice-neo$' "$deb_dir/debian/control" && grep -q '^Replaces: groupoffice$' "$deb_dir/debian/control" \
	|| die "debian/control has changed, adapt the package rename"
cat > "$deb_dir/debian/changelog" <<EOF
groupoffice-neo ($NEO_VERSION-1) neo; urgency=medium

  * GroupOffice $VERSION with the neo web client, release $RELEASE

 -- GroupOffice neo <noreply@localhost>  $(date -R)
EOF
cp -R "$PACKAGE_DIR"/. "$deb_dir/usr/share/groupoffice"

if command -v debuild >/dev/null; then
	(cd "$deb_dir" && debuild --no-lintian -us -uc -A)
else
	docker run --rm -v "$BUILD_DIR:/build" -w /build/debian debian:12 sh -ec "
		trap 'chown -R $(id -u):$(id -g) /build' EXIT
		apt-get update -qq && apt-get install -qq -y --no-install-recommends build-essential devscripts debhelper >/dev/null
		debuild --no-lintian -us -uc -A"
fi

log "Done. Nothing was published."
ls -1 "$BUILD_DIR"/*.tar.gz "$BUILD_DIR"/*.deb
