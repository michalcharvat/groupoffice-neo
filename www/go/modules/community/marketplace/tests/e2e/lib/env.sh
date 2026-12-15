# Shared environment for the mp-e2e pair (host side).
#
# TWO dedicated Group-Office instances defined by ../compose.yaml, plus their
# shared MariaDB. They serve this checkout's www/, against their own databases
# and data dirs — never a dev instance (groupoffice26-neo/db26) and never any
# other harness's instance.

if [ -z "${BASH_SOURCE[0]:-}" ]; then
    echo "lib/env.sh must be sourced from bash (run.sh does that)" >&2
    return 1 2>/dev/null || exit 1
fi

MP_SERVER=mpserver
MP_CLIENT=mpclient
MP_DB=mpdb
MP_PROJECT=mp-e2e
MP_SERVER_DB=mpserver
MP_CLIENT_DB=mpclient
MP_SERVER_URL=http://localhost:8081
MP_CLIENT_URL=http://localhost:8082
export MP_CLIENT_URL
# What each instance calls the other ON THE COMPOSE NETWORK. The client stores
# this as the repository URL, so it is also the host the license binds to.
MP_SERVER_INTERNAL=http://mpserver
export MP_SERVER_INTERNAL
MP_CLIENT_INTERNAL=http://mpclient

# The package the vendor publishes into, and the demo module it ships. The
# package name is also the compose bind-mount path, so changing it here means
# changing it in compose.yaml too.
MP_PACKAGE=mpe2e
MP_MODULE=mpdemo
MP_VERSION=1.0.0
export MP_PACKAGE MP_MODULE MP_VERSION

MP_COMPOSE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/compose.yaml"
export MP_COMPOSE
# lib -> e2e -> tests -> marketplace -> community -> modules -> go -> www
export MP_WWW="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../../../../.." && pwd)"
export MP_DATA_ROOT="$HOME/Projects/docker/mp-e2e"
# A git worktree has no vendor/ of its own: fall back to the main checkout's.
if [ -z "${MP_VENDOR:-}" ]; then
    MP_VENDOR="$MP_WWW/vendor"
    if [ ! -f "$MP_VENDOR/autoload.php" ]; then
        MP_VENDOR="$(cd "$(git -C "$MP_WWW" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)/www/vendor"
    fi
fi
export MP_VENDOR
# The headless installer belongs to the amd package's e2e harness (not part of this repo).
export MP_INSTALLER="${MP_INSTALLER:-$HOME/Projects/groupoffice26-neo-amd/tests/e2e/container/install.php}"

sphp() { docker exec -u www-data "$MP_SERVER" php "$@"; }   # PHP in the vendor instance
cphp() { docker exec -u www-data "$MP_CLIENT" php "$@"; }   # PHP in the customer instance
