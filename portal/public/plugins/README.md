# Bundled plugin artifacts

本目录存放 LOCAL BUNDLE 模式插件的构建产物（UMD），由 `portal/bundled-plugins.json`
注册、构建时随 `portal/public/` 一起进入产物（Vite 复制 public/ → dist/）。

Plugins under this directory are LOCAL BUNDLE artifacts (UMD), registered in
`portal/bundled-plugins.json` and shipped inside the build output via Vite's
public-dir copy.

| 目录 / id | 版本（以 `plugin.manifest.json` 为准） | 说明 |
|---|---|---|
| registry-center | 0.2.0 | Agent/Skill 注册中心 |
| orchestration-center | 0.1.0 | 编排中心 |
| observation-center | 1.19.5 | 观测中心 |
| virtual-showroom | 1.1.0 | 数字展厅（Demo Showcase） |
| an-ontology | 1.0.0 | AN 本体 |
| scenario-showcase | 0.1.0 | 场景展示 |

插件版本独立于 Portal 版本（Portal v1.2.0），以各目录 `plugin.manifest.json` 的 `version` 为准。

## 更新方式 / How to update

1. 在组件仓构建插件（通常为 `npm run build:plugin`，产物为 `dist-plugin/`，含
   `plugin.manifest.json`、`index.js`、`index.css` 及静态资源）。
2. 在仓库根目录执行 `npm run plugins:install -- <id>=<dist-plugin 目录>`，由脚本校验后复制到本目录对应子目录。
3. 执行 `npm run plugins:validate`（或 `npm run build:release`）校验全部已启用 bundle 并生成发布清单。
4. 提交 PR；`portal/bundled-plugins.json` 已注册全部插件，通常无需改动。组件发布也可由
   `.github/workflows/plugin-sync.yml` 自动同步。

Independent builds overwrite the matching sub-directory here, bump the
manifest version, and open a PR. The JSON registry rarely changes.

> `observation-center` 与 `an-ontology` 另有 `integrations/` 适配器实现，可通过
> `npm run integrations:build` 及 `plugins:install` 覆盖本目录对应制品；其清单版本、路由与当前入库版本可能不同，安装前请核对[组件原生页面契约](../../../docs/Component-Parity.md)。
