# OpenAN Portal documentation

Current release: **v1.2.0** (Winter 2026). Documentation reviewed on 2026-12-16 against `main`.

## Current documents

| Document | Audience | Contents |
|---|---|---|
| [Portal integration contract](./Portal-Integration-Contract.md) | Integrators, maintainers | Plugin loading, gateways, auth scopes, permissions, delivery and verification rules |
| [Component parity and native page contract](./Component-Parity.md) | Component maintainers, integrators | How component pages map into the Portal, bundle routing, update workflow and acceptance boundaries |
| [Bundle loading](./OpenAN-Portal-Bundle-Loading.md) | Plugin developers, release engineers | UMD artifact contract, local and remote loading, registration, validation, release checks |
| [Deployment](./OpenAN-Portal-Deployment.md) | Deployment engineers, operators | Build and artifact installation, nginx/container deployment, verification, update and rollback |
| [Standalone deployment package](../scripts/README-DEPLOY.md) ([English](../scripts/README-DEPLOY-EN.md)) | Deployment engineers | Files and commands shipped with the release tarball |
| [Component adapter setup](../integrations/README.md) | Integrators | Observability Center and AN Ontology adapter build, configuration and security boundaries |
| [Hello Portal example](../plugins/hello-portal/README.md) | Plugin developers | Minimal source-plugin reference |

Project overview, quick start, plugin manifest and PortalContext: [README.md](../README.md) ([中文](../README_zh.md)).

## Historical material

These documents describe the 2026-08 design and presentations. They are kept for
design history only; their banners state where the current implementation differs.

| Document | Date | Status |
|---|---|---|
| [OpenAN-Portal-Design.md](./OpenAN-Portal-Design.md) | 2026-08-26 | Original architecture design; partly superseded |
| [OpenAN-Portal-Remote-Loading.md](./OpenAN-Portal-Remote-Loading.md) | 2026-08-26 | Module Federation proposal; not adopted — runtime loading uses UMD bundles |
| [OpenAN-Portal-PPT.md](./OpenAN-Portal-PPT.md) | 2026-08-26 | Presentation snapshot |
| [OpenAN-Portal-Share.md](./OpenAN-Portal-Share.md) / [Share-EN.md](./OpenAN-Portal-Share-EN.md) | 2026-08 | Bilingual presentation snapshot |

## Documentation rules

- Every technical statement must be traceable to code, configuration or tests on
  the current branch; verification status is stated explicitly when a check was
  not executed.
- Version numbers in this repository refer to the Portal release in
  `package.json` / `portal/package.json`. Bundle and component versions are
  independent and listed in each `plugin.manifest.json`.
- Update the deploy package docs, adapter README and component parity table in
  the same change whenever plugin loading, bundle count, gateway paths or
  artifacts change.
