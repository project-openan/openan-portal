#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Sourced by both variants; never starts deployment on its own.
OPENAN_DEPLOY_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
validate_deploy_args() {
    [[ "$WEB_ROOT" =~ ^/[a-zA-Z0-9_./\ -]+$ ]] && [[ "$WEB_ROOT" != *'/../'* && "$WEB_ROOT" != */.. ]] || {
        echo 'ERROR: WEB_ROOT must be an absolute, literal directory path'; return 1;
    }
    WEB_ROOT="$(realpath -m -- "$WEB_ROOT")"
    [[ "$WEB_ROOT" != / && "$WEB_ROOT" != /home && "$WEB_ROOT" != /root && "$WEB_ROOT" != /etc && "$WEB_ROOT" != /usr ]] || {
        echo 'ERROR: unsafe WEB_ROOT'; return 1;
    }
    local port
    for port in "$PORT1" "$PORT2"; do
        [[ "$port" =~ ^[0-9]{1,5}$ ]] && ((10#$port > 0 && 10#$port <= 65535)) || {
            echo 'ERROR: port must be in 1..65535'; return 1;
        }
    done
    PORT1=$((10#$PORT1))
    PORT2=$((10#$PORT2))
    [[ "$PORT1" != "$PORT2" ]] || { echo 'ERROR: ports must differ'; return 1; }
}

render_nginx() {
    sed -e "s/__PORT1__/$PORT1/g" -e "s/__PORT2__/$PORT2/g" -e "s|__WEB_ROOT__|$WEB_ROOT|g" "$NGINX_CONF_SRC"
}

verify_release_files() {
    "${PYTHON_BIN:-python3}" "$OPENAN_DEPLOY_SCRIPT_DIR/verify-release.py" "$WEB_ROOT" --site
}

check_plugins() {
    "${PYTHON_BIN:-python3}" "$OPENAN_DEPLOY_SCRIPT_DIR/verify-release.py" "$WEB_ROOT" --url "http://127.0.0.1:$PORT1"
}

# Restore static content only. The active Nginx configuration stays in place.
rollback_site() {
    local backup="$1" stage previous
    [[ -d "$WEB_ROOT" && ! -L "$WEB_ROOT" && -d "$backup" && ! -L "$backup" &&
       "$backup" == "$WEB_ROOT".bak-* && "$backup" =~ \.bak-[0-9]{14}$ &&
       "$(realpath -- "$backup")" == "$backup" ]] || {
        echo 'ERROR: expected a matching deployment backup' >&2; return 1;
    }
    stage=$(mktemp -d -- "$WEB_ROOT.restore.XXXXXXXX") || return 1
    cp -a -- "$backup/." "$stage/" || return 1
    # Older releases have no inventory. Always check their HTML entry point.
    "${PYTHON_BIN:-python3}" "$OPENAN_DEPLOY_SCRIPT_DIR/verify-release.py" "$stage" --restore || return 1
    previous="$WEB_ROOT.previous.${stage##*.}"
    [[ ! -e "$previous" && ! -L "$previous" ]] || return 1
    mv -T -- "$WEB_ROOT" "$previous" || return 1
    if ! mv -T -- "$stage" "$WEB_ROOT"; then
        mv -T -- "$previous" "$WEB_ROOT" || echo "ERROR: recover from $previous" >&2
        return 1
    fi
    echo "Restored $backup. Previous site retained at $previous"
}
