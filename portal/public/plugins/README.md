# Bundled plugin artifacts

本目录存放 LOCAL BUNDLE 模式插件的构建产物（UMD），由 `portal/bundled-plugins.json`
注册、构建时随 `portal/public/` 一起进入产物（Vite 复制 public/ → dist/）。

Plugins under this directory are LOCAL BUNDLE artifacts (UMD), registered in
`portal/bundled-plugins.json` and shipped inside the build output via Vite's
public-dir copy.

| 目录 / id | 版本（以 `plugin.manifest.json` 为准） | 说明 |
|---|---|---|
| registry-center | 0.2.0 | Agent/Skill 注册中心 |
| orchestration-center | 0.5.0 | 编排中心（管理页 + 构建页） |
| observation-center | 1.19.5 | 观测中心（含第三方观测入口；完整插件默认保留） |
| virtual-showroom | 1.1.0 | 数字展厅（Demo Showcase） |
| an-ontology | 1.1.0 | AN 本体（读取 config.json，保留工作区） |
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

> `an-ontology` 的当前入库制品（v1.1.0，`/an-ontology`）与 `integrations/an-ontology` 源清单一致，可通过 `npm run integrations:build` 后安装覆盖。`observation-center` 默认保留本目录的 v1.19.5 完整插件；`integrations/observation-center` v0.1.0 仅为可选替代（缺少 `/observation/third-party`），默认不要安装。安装前请核对[组件原生页面契约](../../../docs/Component-Parity.md)。
