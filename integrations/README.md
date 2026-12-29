# GitCode component adapters / GitCode 组件适配器

These are Portal-owned presentation adapters, not copies of component backends.
这两个适配器只负责 Portal 展示与集成；业务服务、数据与原生编辑器仍归组件仓维护。

## Build / 构建

```bash
npm ci
npm run integrations:build
# Configure integrations/dist-plugin/an-ontology/config.json before installing:
# { "appUrl": "https://ontology.example.org/" }
# The default delivery keeps the committed observation-center 1.22.3 plugin;
# the observability adapter below is an optional replacement, not installed by default.
# Optional native demo UI: integrations/dist-plugin/observation-center/config.json
# { "appUrl": "https://observation-demo.example.org/" }
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
```

Both outputs contain a real UMD component, scoped CSS and a manifest. React,
react-i18next and the Portal SDK are external host singletons. They are outside
`plugins/` source discovery to avoid registering source and bundle modes twice.
构建输出不提交 Git；重复构建保留输出目录已有的 `config.json`，不会覆盖部署地址。
Installing into `portal/public/plugins` copies the sidecar too. Configure before
`build:release` so the published inventory hashes the final config. After any
post-deployment configuration edit, regenerate the release inventory and rebuild.

The default delivery keeps the committed `observation-center` v1.22.3 bundle
from its component repository, alongside `registry-center`, `orchestration-center`,
`virtual-showroom` and `scenario-showcase`. Only the AN ontology adapter is
installed from `integrations/` by default; the observability adapter is an optional
replacement that does not provide `/observation/third-party`. `npm run build:release`
validates all six enabled bundles; these adapters do not bypass missing third-party
artifacts or certify backend availability.

The manifests under `integrations/<id>/plugin.manifest.json` are the source for
adapter builds. Installing an adapter replaces the matching directory under
`portal/public/plugins/`, including its version and routes. The committed
`an-ontology` v1.1.0 matches this source (`/an-ontology`, `keepMounted: true`,
`config.json`); installing the observability adapter would replace the full
v1.22.3 plugin and fail the `/observation/third-party` required route unless the
release registry and documentation are changed explicitly.

## Observability / 可观测

Source contract: [GitCode observability-center](https://gitcode.com/OpenAN/observability-center),
verified against `7fa64877328d2a539889716d52a61d39452b2bf6`.

Start the existing service on 5002 using its own instructions. For Vite dev and
preview, set `OBSERVATION_URL` in the process environment before starting Vite
(default `http://127.0.0.1:5002`). Containers accept `OBSERVATION_URL` or
`OBSERVATION_HOST/PORT/SCHEME`; standalone Nginx uses the address in its template.

- `/api/observe/rest/v1/observe/traces`: real session list.
- `/api/observe/rest/v1/observe/traces/{session_id}`: real topology, summary,
  metrics and interactions. IDs are URL-encoded.
- Snapshot refresh runs 5 seconds **after** the preceding request finishes.
  Refresh can be paused or requested manually; old requests are aborted on
  session change/unmount. It does not start workflows or subscribe/unsubscribe
  engine notification channels. This live view does not claim an SSE topology
  animation or a full trace replay editor.
- Up to 200 recent interactions are rendered. Full history remains owned by
  the observability service / its configured Langfuse backend.

观测服务未配置 Langfuse 时仍能展示它的内存实时上报数据；历史持久化能力取决于服务端。
Portal gateway denies non-GET/HEAD requests; agents ingest directly into the
observability service through its separately managed network boundary.

The optional `observation-center/config.json` points to the component's original
`observation-web` UI on a dedicated browser-reachable origin. “Native replay
(demo)” opens it in an isolated frame; “Back to live data” restores the
real service view. Replay data is explicitly labelled demo data. It is not
evidence that a real agent execution or telemetry pipeline succeeded. The URL
policy is the same origin-root/HTTPS policy described below for the editor.
The committed observation-center v1.22.3 bundle is the default delivery; this
adapter is only for an explicit replacement and does not include the
third-party observability entry.

## Ontology / 本体

Source: [GitCode an-ontology](https://gitcode.com/OpenAN/an-ontology), verified
against `a93a04291904895d7e972a08eaa0b8611eeb9b40` (master).

```bash
python -m pip install -r tbox-editor/backend/requirements.txt
python -m uvicorn tbox_editor.server:app --app-dir tbox-editor/backend --host 127.0.0.1 --port 8000
```

Use the component's own environment, writable workspace store and deployment
instructions. It currently requires a single worker for its in-process contexts.

`config.json` must specify the editor's **browser-reachable dedicated origin**,
e.g. `https://ontology.example.org/`; for local HTTP development only,
`http://127.0.0.1:8000/` works. A remote browser's localhost is not the server.
Only origin-root URLs are accepted because the native app owns root `/api` and
`/static` paths. HTTPS Portal requires an HTTPS editor. Credentials, queries,
fragments and Portal's own origin are rejected. Legacy deployment script URL
injection remains supported and takes precedence.

The iframe supports native editing, upload and download without copying or
changing its workspace protocol. Switching Portal menus retains the embedded
workspace through the route's `keepMounted: true` contract. Reloading, logging
out or disabling the plugin closes it: **download work first**, or use “Open
separately” to keep editing independently. This is session retention, not
persistent or distributed workspace storage.
The native editor manages its own theme/language; no unimplemented A-Box menu is
advertised. Cross-origin iframe failures cannot be reliably detected by its host;
the UI provides a separate-page link and troubleshooting guidance, not a false
“connected” status.

## Security and verification / 安全与验收

Portal login is not backend authorization for these currently independent
services. Restrict observation reads and the editor using an authenticated edge
gateway / network ACL. Configure editor `frame-ancestors` to allow the Portal;
do not forward host credentials into the frame or place tokens in URLs. Only
trusted editor origins should be configured. Frame isolation is not a replacement
for backend authorization.

Unit tests cover envelopes, error states, cancellation, non-overlapping refresh,
editor URL policy and iframe configuration. Real UMD tests compile both adapters
and render with the host SDK context. Proxy tests exercise dev and preview.
CI builds both adapters and runs `build:release` / `verify:release` on Linux and
Windows. Full release and live-service checks must additionally start the real
backends and exercise the six-plugin routes; successful shell compilation alone
is not full acceptance.
