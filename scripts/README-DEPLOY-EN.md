# OpenAN Portal Standalone Deployment Package

> Chinese documentation: [README-DEPLOY.md](./README-DEPLOY.md) / 中文版部署文档见同目录
>
> Applies to: OpenAN Portal v1.2.0 (Winter 2026)

This package contains the **production build artifacts** of OpenAN Portal (the pluggable unified portal) and one-click deployment scripts, ready to deploy standalone on any fresh server.

- Build from reviewed source and independently built component artifacts. A historical deployment is not validation of the current revision.
- Enabled bundle plugins are declared in `portal/bundled-plugins.json`.

## Winter compatibility

Registry plugin 0.3.0 supports agent registration and operation logs. Creating users, changing roles and resetting passwords require Orchestration Center [#248](https://github.com/project-openan/orchestration-center/pull/248) and PostgreSQL or MySQL. A reset revokes existing sessions and clears the pending password change. Guest browsing requires [#250](https://github.com/project-openan/orchestration-center/pull/250). Both changes are in Orchestration Center commit `5d4778e2` (v1.2.0). When using a Portal session, registration and the full review workflow also require the registry proxy update after that commit. Upgrade the center before enabling those actions.

Guest browsing is off by default. Set `auth.guest.allowed=true` in the center's `etc/conf/server.properties` and restart only where anonymous access to internal data is acceptable. This enables anonymous reads on supported internal endpoints even before a visitor selects guest mode. Writes, execution, dispatch and administrator actions still require authorization.

The release build preserves the component's `portal/public/plugins/observation-center/mock-collab-tasks.json` for observability plugin 1.22.3. If absent, the build supplies one synthetic task labelled `[Demo]` and hashes the file in the release inventory. For live data, set `window.__OPENAN_OBS_DATA_URL__` to a compatible task feed before loading the plugin.

## Package Contents

| File | Description |
|---|---|
| `openan-portal-dist.tar.gz` | Portal production build (index.html + favicon.ico + assets/ + plugins/ + plugins.release.json + plugins.enabled) |
| `deploy-zh.sh` | One-click deploy script (Chinese output): copy backup and print rollback command when an old directory exists → overlay extract → install nginx config → self-check |
| `deploy-en.sh` | One-click deploy script (English output) |
| `deploy-common.sh` | Shared argument validation, template rendering, rollback and inventory-based checks; upload with both scripts |
| `verify-release.py` | Required Python standard-library verifier for all plugin asset hashes and HTTP content |
| `apply-plugin-registration.sh` | Compatibility tool for older prebuilt packages; requires Python 3.9+ |
| `openan-portal.nginx.conf` | nginx config template (ports parametrizable) |
| `README-DEPLOY-EN.md` | This document |

## Prerequisites (target server)

1. **nginx** (`apt install nginx` or `yum install nginx`)
2. **Backend services** (Portal is a pure frontend + gateway; business data comes from the backends below — deploy as needed):

| Gateway path | Upstream | Description |
|---|---|---|
| `/api/orchestrate/`, `/rest/v1/orchestrate/` | `127.0.0.1:5001` | Orchestration Center FastAPI |
| `/api/registry-center/`, `/api/registry/` | `127.0.0.1:5000` | Registry Center FastAPI |
| `/api/observe/` (read-only GET/HEAD) | `127.0.0.1:5002` | Observability Center (optional; returns 502 when absent) |

> Without backends the Portal still opens; the corresponding plugin panels just show empty data / errors. Deploying the Orchestration backend (5001) alone enables "Orchestration Center + Execution Center".

3. **Firewall / security group**: open the Portal port (default 9003).
4. **Python 3.9+**: required for pre-reload and HTTP checks (python3 by default; override with PYTHON_BIN). Missing assets, hash/inventory mismatches and wrong JS/CSS MIME types fail; manifest HTTP 200 alone is not success.

## Deployment Steps (target server)

```bash
# 1. Upload the whole directory to the target server, e.g. /tmp/openan-portal-release/
scp -r portal-release/ user@<server>:/tmp/openan-portal-release/

# 2. Run on the target server (deploys to /OpenA2A-T/openan-portal-frontend, ports 9003+3003 by default)
sudo bash /tmp/openan-portal-release/deploy-en.sh    # English output
sudo bash /tmp/openan-portal-release/deploy-zh.sh    # 中文提示

# Custom path and ports (both scripts take identical arguments):
sudo bash deploy-en.sh /data/openan-portal-frontend 8080 8081
```

The script automatically: copies a backup when an old directory exists and prints the rollback command (a first deployment has no backup) → **overlay**-extracts the new build → generates the nginx config → validates with `nginx -t` → reloads → self-checks page / main bundle / plugin manifests.

## Post-deployment Verification

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/                      # expect 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/plugins/registry-center/plugin.manifest.json   # expect 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/api/orchestrate/rest/v1/orchestrate/workflows  # expect 401 without a session (the proxy reached backend auth)
# After signing in through the Portal (or with an authenticated client), the same URL should return 200 JSON.
```

Open `http://<server-ip>:9003/` in a browser. The default bundle plugins are Registry Center, Orchestration Center (Workflow Management / Workflow Builder), Observability Center (including third-party observability), Virtual Showroom, Scenario Showcase and AN Ontology; Execution Center and Skill Center are built in. Deliver every enabled artifact. Skill Center is marked as demo data. The obsolete `ontology-demo` must not be re-registered.

## Rollback

The deployment script creates `<WEB_ROOT>.bak-<timestamp>` only when an old directory exists and prints the rollback command:

```bash
sudo bash deploy-en.sh --rollback /OpenA2A-T/openan-portal-frontend /OpenA2A-T/openan-portal-frontend.bak-<timestamp>
```

Rollback first copies the backup to a temporary directory, verifies its entry point and release inventory, then switches it with the current directory. The previous version is retained as `<WEB_ROOT>.previous.<random-suffix>`, the backup is kept, and nginx is not reloaded (only static content changes; the nginx configuration stays in place). A first deployment has no backup and therefore prints no rollback command; never delete the current directory before copying the backup.

> Deployment is **overlay mode**: old hash-named chunks stay in the web root so browser sessions opened before the deploy transition smoothly; stale files accumulate over time and can be cleaned periodically (the script prints the cleanup command when it finishes).

## Rebuild from Source (optional)

```bash
git clone <openan-portal repository> && cd openan-portal
npm ci
# Build independently in each component project, then install its dist-plugin:
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
npm run integrations:build
# Set appUrl in integrations/dist-plugin/an-ontology/config.json. The default delivery keeps the full observation-center 1.22.3 bundle; the observability adapter is optional.
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
npm run build:release  # checks required plugins first, then builds portal/dist/
npm run verify:release # serves the build and checks all six plugin routes/assets over HTTP
# portal/dist/plugins.release.json records versions and hashes for all assets; plugins.enabled drives the deployment self-check.
tar -czf openan-portal-dist.tar.gz index.html favicon.ico assets plugins plugins.release.json plugins.enabled
# Package openan-portal-dist.tar.gz with the deployment scripts.
```

`npm run build` builds the shell, not a complete release. Release and Docker builds require every enabled bundle (six by default); missing artifacts fail rather than silently disabling a plugin. For a reduced delivery, explicitly edit the JSON registry and rebuild. Remote runtime bundles need separate delivery verification.

Set `OBSERVATION_URL` for dev/preview (default `http://127.0.0.1:5002`); containers also accept `OBSERVATION_HOST/PORT/SCHEME`. Adjust standalone Nginx's target separately. Deploy the native T-Box service and configure its browser-reachable dedicated origin root; HTTPS Portal requires an HTTPS editor. See [adapter setup](../integrations/README.md) for access control, embedding policy and verification boundaries.

Installation copies and hashes auxiliary files such as `cards.json`, images and JS chunks, and rejects symlinks and non-public files. Upload `deploy-common.sh` with both language scripts; checks use the generated `plugins.enabled` inventory.

Legacy compatibility: `bash apply-plugin-registration.sh WEB_ROOT [APP_URL]` restores missing registrations and optionally configures an HTTP(S) AN Ontology URL. It is idempotent, preserves `.bak-plugins` recovery copies, and rejects unknown or ambiguous builds without changing deployed files. It does not install artifacts or certify an older package. Prefer rebuilding from the JSON registry instead of modifying hashed bundles.
