# OpenAN Portal

[English](./README.md) | [中文](./README_zh.md)

> **Issue**: [#77 — Provide a Unified Web Framework (Pluggable Portal)](https://github.com/project-openan/orchestration-center/issues/77)
>
> **Current release**: v1.2.0 (Winter 2026)

OpenAN Portal is the pluggable web shell for OpenAN components. It provides
navigation, authentication and guest mode, theme, i18n, routing, error
isolation and API gateway clients. Component pages run as **plugins**, in one of
two loading modes:

- **Source plugins** under `plugins/<id>/` are compiled with the shell by Vite.
- **Bundle plugins** are independently built UMD artifacts installed under
  `portal/public/plugins/<id>/` and loaded at runtime by `portal/src/bundle-loader.js`.

> **Implementing a plugin?** Start from [`plugins/hello-portal/`](./plugins/hello-portal/) —
> the reference implementation of the plugin contract. Copy the folder as a
> starting point: it declares menus, routes and i18n, reads framework services
> through `usePortalContext()`, and runs standalone. See its
> [setup guide](./plugins/hello-portal/README.md).

## Winter compatibility

Registry plugin 0.3.0 supports agent registration and operation logs. Creating users, changing roles and resetting passwords require Orchestration Center [#248](https://github.com/project-openan/orchestration-center/pull/248) and PostgreSQL or MySQL. A reset revokes existing sessions and clears the pending password change. Guest browsing requires [#250](https://github.com/project-openan/orchestration-center/pull/250). Both changes are in Orchestration Center commit `5d4778e2` (v1.2.0). When using a Portal session, registration and the full review workflow also require the registry proxy update after that commit. Upgrade the center before enabling those actions.

Guest browsing is off by default. Set `auth.guest.allowed=true` in the center's `etc/conf/server.properties` and restart only where anonymous access to internal data is acceptable. This enables anonymous reads on supported internal endpoints even before a visitor selects guest mode. Writes, execution, dispatch and administrator actions still require authorization.

The release build preserves the component's `portal/public/plugins/observation-center/mock-collab-tasks.json` for observability plugin 1.22.3. If absent, the build supplies one synthetic task labelled `[Demo]` and hashes the file in the release inventory. For live data, set `window.__OPENAN_OBS_DATA_URL__` to a compatible task feed before loading the plugin.

## Quick start

Prerequisites: Node.js 20.19 or newer (CI uses Node 22) and npm. Python 3.9+ is
needed only by the standalone deployment verification scripts.

```bash
npm ci

# Main Portal on http://127.0.0.1:3003 (backend services are separate; see below)
npm run dev

# Backend-free SDK reference on http://127.0.0.1:3004
npm -w @openan-plugins/hello-portal run dev

# Execution Center standalone on http://127.0.0.1:5102 (MockPortal, browser language)
npm -w @openan-plugins/execution-center run dev
```

The full Portal proxies `/api/orchestrate` to the orchestration center (`:5001`),
`/api/registry-center` (legacy `/api/registry`) to the registry center (`:5000`),
and read-only `/api/observe` to the Observability Center (`:5002`). Override the
upstreams with `BACKEND_URL`, `REGISTRY_URL` and `OBSERVATION_URL`. Without the
backends the shell still opens; plugin panels show empty or error states.

> **Current delivery:** **6** independent bundles are enabled in
> `portal/bundled-plugins.json`: `registry-center`, `orchestration-center`,
> `observation-center`, `virtual-showroom`, `an-ontology` and `scenario-showcase`.
> Execution Center (`execution-center`) and Skill Center (`skill-center`, demo
> data) are source plugins compiled into the shell. Install all enabled bundle
> artifacts before `npm run build:release`; building only the shell does not
> validate a complete delivery. See the [deployment guide](./scripts/README-DEPLOY-EN.md).

## Documentation

| Document | Contents |
|---|---|
| [Documentation index](./docs/README.md) | Current guides and archived designs |
| [Portal integration contract](./docs/Portal-Integration-Contract.md) | Plugin loading, gateways, auth scopes, permissions, delivery verification |
| [Component parity and native page contract](./docs/Component-Parity.md) | How component pages map into the Portal and how they are accepted |
| [Bundle loading](./docs/OpenAN-Portal-Bundle-Loading.md) | UMD artifact format, local/remote loading, registration, validation |
| [Deployment](./docs/OpenAN-Portal-Deployment.md) · [deploy package](./scripts/README-DEPLOY-EN.md) | Build, install, nginx/container deployment, verification, rollback |
| [Component adapter setup](./integrations/README.md) | Observability Center and AN Ontology iframe adapters |

The documents in `docs/` with a 2026-08 date (`OpenAN-Portal-Design.md`,
`OpenAN-Portal-Remote-Loading.md`, `OpenAN-Portal-PPT.md`,
`OpenAN-Portal-Share*.md`) are historical design and presentation material.
Their banners point to the current contracts.

## How it works

```text
plugins/*/plugin.manifest.js ─────┐
                                  ├─> portal/src/plugins.config.js ─> PortalApp
portal/bundled-plugins.json ──────┘          │
                                             ├─ source plugins: compiled by Vite (lazy routes)
                                             └─ bundle plugins: UMD files injected by bundle-loader
```

**Core idea**: the shell contains no business logic. Each plugin declares its
identity, menus, routes, permissions and i18n through a manifest. The Portal
generates navigation from plugin menus, mounts routes lazily behind an error
boundary, isolates plugin failures, and injects framework services through
`usePortalContext()`. Plugins communicate through backend APIs rather than a
frontend event bus.

## Workspace packages

The root workspace is private. The packages below are private npm workspaces and
are **not published to npm**; integration happens inside this repository through
source plugins or installed bundle artifacts.

| Package | Exports | Purpose |
|---|---|---|
| `@openan/portal` | `PortalApp`, `style.css` | Portal shell: `BrowserRouter`, auth/guest state, theme, i18n, Header, routing, error boundaries and plugin manager |
| `@openan/portal-sdk` | `PortalContext`, `usePortalContext`, `PortalProvider`, `validateManifest`, `validateManifestMetadata`, `loadEnabledPlugins`, `withPluginDeadline`; `MockPortal` via `@openan/portal-sdk/standalone` | Plugin contract and shared framework services |
| `@openan/shared-workflow` | `UnifiedWorkflow`, `transformWorkflowToReactFlow` | Shared workflow canvas used by the orchestration and execution plugins |

`@openan/portal` peer dependencies: `react`, `react-dom`, `react-router-dom`,
`react-i18next`, `i18next`, `i18next-browser-languagedetector` (React 18).

## Repository structure

```text
openan-portal/
├── package.json / package-lock.json        ← npm workspaces root (openan-website)
├── eslint.config.js / vitest.config.js
├── Dockerfile / docker-compose.yml         ← container image and local verification
├── default.conf.template / 15-openan-backends.envsh  ← container nginx template and backend URLs
├── docs/                                   ← current contracts and historical designs
├── integrations/                           ← observation-center and an-ontology adapters
├── packages/
│   ├── portal-sdk/                         ← @openan/portal-sdk
│   └── shared-workflow/                    ← @openan/shared-workflow
├── plugins/
│   ├── plugin-overrides.json               ← source-plugin enable/disable
│   ├── hello-portal/                       ← reference source plugin (disabled by default)
│   ├── execution-center/                   ← Execution Center source plugin
│   ├── skill-center/                       ← Skill Center source plugin (demo data)
│   └── orchestration-center/               ← Orchestration Center source plugin (disabled; bundle is used)
├── portal/
│   ├── bundled-plugins.json                ← single bundle delivery registry
│   ├── public/plugins/<id>/                ← tracked bundle artifacts (six by default)
│   ├── vite.config.js                      ← dev server, proxy table, source-plugin discovery
│   └── src/                                ← PortalApp, auth, theme, i18n, service, bundle-loader, components
├── scripts/                                ← artifact validation, deployment, release checks, dev helpers
└── tests/                                  ← Vitest and browser regression tests
```

`.github/workflows/ci.yml` runs lint, tests with a 95% line-coverage threshold,
adapter builds, the shell build and Linux browser regressions.
`.github/workflows/plugin-sync.yml` syncs bundle releases into
`portal/public/plugins/<id>/` and `portal/bundled-plugins.json`.

## Plugin delivery

| Mode | Location | Registration / switch | Built by | Notes |
|---|---|---|---|---|
| Source plugin | `plugins/<id>/plugin.manifest.js` | `plugins/plugin-overrides.json` (`enabled: false` removes the import) | Vite, with the shell | Compiled into `assets/`; supports `i18n` loader functions, icons and standalone entries |
| Local bundle | `portal/public/plugins/<id>/` | `portal/bundled-plugins.json` with `entry: "/plugins/<id>"` | Component repository (`npm run build:plugin`), installed with `npm run plugins:install` | Tracked delivery artifact; validated by `npm run plugins:validate` / `build:release` |
| Remote bundle | URL on the plugin's own server | `portal/bundled-plugins.json` with an `http(s)://` entry | Plugin server | Loaded at runtime with CORS; local release validation rejects remote entries and does not certify them |

Current state: the six bundles above are enabled; `execution-center` and
`skill-center` are enabled source plugins; `orchestration-center` exists in
`plugins/` but is disabled because its bundle supersedes it; `hello-portal` is a
disabled example.

Bundle artifacts are intentionally tracked: `.gitignore` excludes `dist/`,
`integrations/dist-plugin/` and `portal/public/` except `portal/public/plugins/`.
`npm run build:release` validates every enabled bundle, writes
`portal/public/plugins.release.json` and `portal/public/plugins.enabled`, and then
builds `portal/dist/`. Do not edit minified files under `portal/public/plugins/`
by hand; rebuild the component artifact and reinstall it.

### Permissions and access control

- Every entry in `routes[].permissions` and `menu[].permissions` must be
  satisfied. Only administrators hold `portal:admin`; unknown permissions deny
  access. Restricted routes are not mounted, and direct navigation redirects to an
  enabled route. Backend authorization remains independent.
- A plugin can declare `backend.gateway` and `backend.authScope`. `authScope`
  defaults to `component`, so a 401/403 from that gateway stays inside the
  component. `host` is only for plugins that share the Portal session (for
  example, the Execution Center); it enables the global login-expired and forced
  password-change gates.
- Registry plugin requests carrying a `session_token` cookie and no explicit
  `Authorization` header are routed through the orchestration center's
  `/rest/v1/orchestrate/registry/` session check. Explicit credentials keep the
  direct registry path. Keep registry credentials server-side. Upgrade the
  orchestration center before the Portal.
- Per-user plugin visibility preferences are stored through the orchestration
  center for authenticated users, with a local fallback for guest sessions.

## Plugin manifest

A plugin exports a default manifest object. The implementation in
`plugins/execution-center/plugin.manifest.js` is a current example (abridged):

```js
import { PlayCircle } from 'lucide-react';

export default {
    id: 'execution-center',
    name: 'Execution Center',
    version: '0.2.4',
    backend: { gateway: '/api/orchestrate', authScope: 'host' },
    menu: [{
        id: 'execution',
        labelKey: 'execution-center:execution.title',
        label: 'Workflow Execution',
        icon: PlayCircle,
        order: 3,
        route: '/execution',
        group: 'Execution Center',
    }],
    routes: [{
        path: '/execution',
        component: () => import('./src/index.jsx'),
        menuId: 'execution',
    }],
    i18n: {
        namespace: 'execution-center',
        resources: {
            en: () => import('./src/locales/en.json'),
            zh: () => import('./src/locales/zh.json'),
        },
    },
};
```

Manifest rules enforced by
[`packages/portal-sdk/src/plugin-manifest.js`](./packages/portal-sdk/src/plugin-manifest.js):

- `id`, `name` and `version` are required strings. `routes` is required and each
  path must be absolute and unique.
- `menu[]` entries require `id`, `labelKey` and an absolute `route`; `icon`,
  `order`, `label`, `group` and `permissions` are optional. JSON bundle manifests
  cannot carry icon components, so the bundle loader falls back to `label` or the
  plugin name and registers menu labels in the Portal base translations.
- `routes[]` accepts `menuId`, `permissions`, `componentExport` (named UMD export;
  defaults to `default`) and `keepMounted` (retain a stateful native editor while
  switching routes; session-only, not data persistence).
- `backend.gateway` must be a same-origin path or an absolute URL;
  `backend.authScope` is `component` (default) or `host`.
- `i18n` is for source plugins; `resources` values must be loader functions.
  Bundle manifests are JSON and must not contain locale loaders.
- Lifecycle hooks (`onInit`, `onActivate`, `onDeactivate`) and imperative
  registration are rejected. Use React `useEffect` and cleanup instead.
- `requiredRoutes` is a **config** field on a `portal/bundled-plugins.json` entry,
  not a manifest field. Runtime loading and release validation reject a bundle
  whose manifest does not provide every configured route.

## PortalContext — shared services

Plugins read framework services through `usePortalContext()`:

| Service | Type | What it provides |
|---|---|---|
| `api` | axios instance | `withCredentials: true`, 120s timeout, response interceptor unwrapping `.data`. A plugin with `backend.gateway` receives a dedicated instance scoped to that gateway; otherwise the shared default client (no `baseURL`) is injected, so callers use full paths such as `/api/orchestrate/rest/v1/orchestrate/workflows`. Only `host` auth scope dispatches `auth-expired` / forced password-change events on 401/403. |
| `auth` | object | `user`, `role`, `isAuthenticated`, `isGuest`, `login(username, password)`, `logout()`, `check()`. The backend `/auth/check` response also controls guest browsing, self-registration and forced password change. Administrators manage users at `/users`. |
| `theme` | object | `isDark`, `toggle()`, `setDark(boolean)`; persisted to `localStorage` and applied as the `dark` class on `<html>`. |
| `i18n` | i18next instance | Use `useTranslation('your-namespace')`. The Portal loads source-plugin locales at startup; bundle menus use the label fallback described above. |
| `navigate` | function | React Router `navigate(path)`. |
| `router` | object | `{ location, navigate }`. |

## Integrating a component

**As a source plugin**: copy [`plugins/hello-portal/`](./plugins/hello-portal/) to
`plugins/<id>/`, update the package name, manifest `id`, menu ids and routes, then
enable the entry in `plugins/plugin-overrides.json`. Vite discovers
`plugins/<id>/plugin.manifest.js` automatically. Optional standalone development
uses `MockPortal` from `@openan/portal-sdk/standalone`; no second provider is
created inside the full Portal.

**As a bundle plugin**: build the artifact in its component repository (for
example `npm run build:plugin` in `registry-center`, `orchestration-center`,
`openan-demo` or `openan-demo/scenario-showcase-framework`), then install and
validate it from this repository:

```bash
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin
npm run plugins:install -- orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
npm run integrations:build
# Configure integrations/dist-plugin/an-ontology/config.json before installing the AN ontology adapter.
# The default delivery keeps the full observation-center 1.22.3 bundle; the
# integrations/observation-center adapter is optional and would replace it.
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
npm run plugins:validate
```

`plugins:install` validates the manifest, required files, UMD global and asset
types, rejects hidden files, private keys and symlinks, and copies the whole
publication directory (including `cards.json`, images and `config.json`). Add a
new bundle to `portal/bundled-plugins.json`; update an existing one by replacing
its artifact directory. The `plugin-sync` workflow automates artifact sync PRs.

For remote loading, set the bundle's `entry` in `portal/bundled-plugins.json` to
an `http(s)://` URL served with CORS. Remote entries are not accepted by
`npm run plugins:validate` / `build:release`; verify them separately before
deployment. See [Bundle loading](./docs/OpenAN-Portal-Bundle-Loading.md) and
[Component parity](./docs/Component-Parity.md).

## Development and verification

```bash
npm ci
npm run lint                 # ESLint
npm test                     # Vitest + v8 coverage; 95% line threshold
npm run integrations:build   # build observability/ontology adapters to integrations/dist-plugin
npm run plugins:validate     # validate enabled bundles; writes plugins.release.json / plugins.enabled
npm run build                # build shell + source plugins into portal/dist (no bundle validation)
npm run build:release        # plugins:validate, then build; required for release and Docker
npm run verify:release       # serve portal/dist; check all six plugin routes and HTTP assets
npm run test:browser         # Playwright regressions; run `npx playwright install chromium` first
npm run check:deps           # enforce axios/js-yaml/follow-redirects floors
```

`npm run build` is suitable for local shell development. Release and container
builds must use `npm run build:release`; CI then runs `npm run verify:release` against
the complete six-plugin build. `npm run test:browser` covers the shell and the two
adapter fixtures; it does not replace the live backend FIT.

## Design decisions

1. **Source plugins and independently built UMD bundles.** The repository mixes
   both modes: source plugins are compiled with the shell, while component-owned
   bundles are built and versioned in their own repositories and installed into
   `portal/public/plugins/`. `portal/bundled-plugins.json` is the single bundle
   registry; runtime loading uses the UMD `bundle-loader`. A Module Federation
   prototype (`portal/src/remote-loader.js`) and the federation Vite plugin exist
   in the tree, but `PortalApp` does not use `remote-loader.js` for plugin loading.
2. **Route-driven navigation.** Navigation is generated from manifest `menu[]`
   and mapped to React Router routes, so URLs are shareable and bookmarkable.
3. **Backend isolation.** Plugins do not share frontend state or an event bus.
   Cross-plugin communication uses backend APIs and per-plugin gateways.
4. **JSX in `.jsx`, plain JS in `.js`.** The Portal follows the existing project
   convention; `portal-sdk` keeps a `.js` shim that re-exports its JSX context.
5. **Peer dependencies for the shell packages.** React and related libraries are
   peers of `@openan/portal`, so the consumer provides a single React instance.
6. **Explicit release inventory.** Enabled bundles are validated and hashed into
   the release inventory; missing or malformed artifacts fail the build instead of
   being silently skipped.

## History

The project started as Issue #77, a migration from the monolithic
`workflow-designer/` frontend to a reusable Portal shell with composable plugins.
The migration extracted the shared workflow canvas into
`@openan/shared-workflow` and replaced the original consumer-repository model
with this repository's mixed source/bundle delivery. The original design and
presentations are preserved with historical status banners in
[`docs/OpenAN-Portal-Design.md`](./docs/OpenAN-Portal-Design.md),
[`docs/OpenAN-Portal-Remote-Loading.md`](./docs/OpenAN-Portal-Remote-Loading.md),
[`docs/OpenAN-Portal-PPT.md`](./docs/OpenAN-Portal-PPT.md) and
[`docs/OpenAN-Portal-Share.md`](./docs/OpenAN-Portal-Share.md).

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
