# OpenAN Portal

[English](./README.md) | [中文](./README_zh.md)

> **Issue**: [#77 — Provide a Unified Web Framework (Pluggable Portal)](https://github.com/project-openan/orchestration-center/issues/77)
>
> **当前版本**：v1.2.0（Winter 2026）

OpenAN Portal 是 OpenAN 组件的可插拔 Web 外壳，提供导航、认证与访客模式、主题、国际化、路由、错误隔离和 API 网关客户端。组件页面以**插件**方式接入，支持两种加载模式：

- `plugins/<id>/` 下的**源码插件**随外壳由 Vite 一起编译；
- **Bundle 插件**是独立构建的 UMD 制品，安装到 `portal/public/plugins/<id>/`，由 `portal/src/bundle-loader.js` 在运行时加载。

> **要实现一个插件？** 请从 [`plugins/hello-portal/`](./plugins/hello-portal/) 开始——它是插件契约的参考实现。复制该目录作为起点：它演示了如何声明菜单、路由与 i18n，如何通过 `usePortalContext()` 读取框架服务，以及如何以独立模式运行。详见[示例说明](./plugins/hello-portal/README.md)。

## Winter 配套要求

注册中心插件 0.3.0 提供智能体注册和操作审计。管理员创建用户、修改角色、重置密码需要包含 [#248](https://github.com/project-openan/orchestration-center/pull/248) 的编排中心和 PostgreSQL 或 MySQL。重置密码会注销用户的已有会话并清除待改密标记。访客浏览需要包含 [#250](https://github.com/project-openan/orchestration-center/pull/250) 的编排中心。编排中心 v1.2.0（`5d4778e2`）已包含这两项改动。使用 Portal 会话注册智能体或执行完整审核流程，还需升级到包含后续注册代理修复的编排中心。

默认关闭访客浏览。仅当部署方允许匿名读取内部业务数据时，才在编排中心的 `etc/conf/server.properties` 设置 `auth.guest.allowed=true` 并重启。该开关会允许匿名读取部分内部接口，即使用户没有点击访客入口。写入、执行、派发及管理员操作仍需授权。

观测插件 1.19.5 在发布构建时优先保留组件提供的 `portal/public/plugins/observation-center/mock-collab-tasks.json`。文件缺失时构建工具会生成一条带有 `[Demo]` 标记的示例任务，并将文件哈希写入发布清单。示例仅供页面演示。接入真实数据时，在加载插件前将 `window.__OPENAN_OBS_DATA_URL__` 指向兼容的任务数据接口。

## 快速开始

前置条件：Node.js 20.19 或更高版本（CI 使用 Node 22）及 npm。仅独立部署校验脚本需要 Python 3.9+。

```bash
npm ci

# 完整 Portal，访问 http://127.0.0.1:3003（后端服务另行部署，见下文）
npm run dev

# 无需后端的 SDK 参考例，访问 http://127.0.0.1:3004
npm -w @openan-plugins/hello-portal run dev

# 执行中心独立页面，访问 http://127.0.0.1:5102（MockPortal，按浏览器语言显示）
npm -w @openan-plugins/execution-center run dev
```

完整 Portal 将 `/api/orchestrate` 代理到编排中心（`:5001`），将 `/api/registry-center`（历史路径 `/api/registry`）代理到注册中心（`:5000`），将只读的 `/api/observe` 代理到观测中心（`:5002`）。可使用 `BACKEND_URL`、`REGISTRY_URL`、`OBSERVATION_URL` 覆盖上游地址。后端未启动时 Portal 仍可打开，对应插件面板显示空数据或错误状态。

> **当前交付**：`portal/bundled-plugins.json` 默认启用 **6** 个独立 bundle：`registry-center`、`orchestration-center`、`observation-center`、`virtual-showroom`、`an-ontology` 和 `scenario-showcase`。执行中心（`execution-center`）与技能中心（`skill-center`，演示数据）是随外壳编译的源码插件。执行 `npm run build:release` 前必须安装全部已启用 bundle 的制品；仅构建壳层不等于完整交付通过。操作见[部署指南](./scripts/README-DEPLOY.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [文档索引](./docs/README.md) | 当前有效文档与历史设计文档 |
| [Portal 集成契约](./docs/Portal-Integration-Contract.md) | 插件加载、网关、认证作用域、权限与交付校验 |
| [组件原生页面与集成契约](./docs/Component-Parity.md) | 组件页面如何映射进 Portal 及验收边界 |
| [Bundle 加载](./docs/OpenAN-Portal-Bundle-Loading.md) | UMD 制品格式、本地/远程加载、登记与校验 |
| [部署方案](./docs/OpenAN-Portal-Deployment.md) · [部署包说明](./scripts/README-DEPLOY.md) | 构建、制品安装、nginx/容器部署、验证与回滚 |
| [组件适配器说明](./integrations/README.md) | 观测中心与 AN 本体 iframe 适配器 |

`docs/` 中标注 2026-08 日期的文档（`OpenAN-Portal-Design.md`、`OpenAN-Portal-Remote-Loading.md`、`OpenAN-Portal-PPT.md`、`OpenAN-Portal-Share*.md`）为历史设计与宣讲材料，其顶部说明已指向当前契约。

## 工作原理

```text
plugins/*/plugin.manifest.js ─────┐
                                  ├─> portal/src/plugins.config.js ─> PortalApp
portal/bundled-plugins.json ──────┘          │
                                             ├─ 源码插件：由 Vite 编译，懒加载路由
                                             └─ bundle 插件：由 bundle-loader 注入 UMD 文件
```

**核心理念**：外壳不包含业务逻辑。每个插件通过清单声明标识、菜单、路由、权限和 i18n；Portal 根据菜单生成导航，将路由懒加载并包裹在错误边界内，隔离单个插件故障，并通过 `usePortalContext()` 注入框架服务。插件之间通过后端 API 通信，不共享前端状态或事件总线。

## 工作区包

根工作区为私有包。以下包是私有 npm workspace，**不发布到 npm**；组件通过本仓库内的源码插件或已安装的 bundle 制品集成。

| 包名 | 导出 | 用途 |
|---|---|---|
| `@openan/portal` | `PortalApp`, `style.css` | Portal 外壳：`BrowserRouter`、认证/访客状态、主题、i18n、导航、路由、错误边界与插件管理 |
| `@openan/portal-sdk` | `PortalContext`、`usePortalContext`、`PortalProvider`、`validateManifest`、`validateManifestMetadata`、`loadEnabledPlugins`、`withPluginDeadline`；`MockPortal` 经 `@openan/portal-sdk/standalone` 导出 | 插件契约与框架共享服务 |
| `@openan/shared-workflow` | `UnifiedWorkflow`、`transformWorkflowToReactFlow` | 编排与执行插件共用的工作流画布 |

`@openan/portal` 的 peerDependencies：`react`、`react-dom`、`react-router-dom`、`react-i18next`、`i18next`、`i18next-browser-languagedetector`（React 18）。

## 仓库结构

```text
openan-portal/
├── package.json / package-lock.json        ← npm workspaces 根（openan-website）
├── eslint.config.js / vitest.config.js
├── Dockerfile / docker-compose.yml         ← 容器镜像与本地验证
├── default.conf.template / 15-openan-backends.envsh  ← 容器 nginx 模板与后端地址
├── docs/                                   ← 当前契约与历史设计文档
├── integrations/                           ← observation-center 与 an-ontology 适配器
├── packages/
│   ├── portal-sdk/                         ← @openan/portal-sdk
│   └── shared-workflow/                    ← @openan/shared-workflow
├── plugins/
│   ├── plugin-overrides.json               ← 源码插件启用/禁用
│   ├── hello-portal/                       ← 参考源码插件（默认禁用）
│   ├── execution-center/                   ← 执行中心源码插件
│   ├── skill-center/                       ← 技能中心源码插件（演示数据）
│   └── orchestration-center/               ← 编排中心源码插件（已禁用，由 bundle 提供）
├── portal/
│   ├── bundled-plugins.json                ← 唯一 bundle 交付注册表
│   ├── public/plugins/<id>/                ← 入库的 bundle 制品（默认六个）
│   ├── vite.config.js                      ← 开发服务器、代理表、源码插件发现
│   └── src/                                ← PortalApp、认证、主题、i18n、服务、bundle-loader、组件
├── scripts/                                ← 制品校验、部署、发布检查、开发辅助脚本
└── tests/                                  ← Vitest 与浏览器回归测试
```

`.github/workflows/ci.yml` 执行 lint、带 95% 行覆盖率门禁的测试、适配器构建、壳层构建和 Linux 浏览器回归；`.github/workflows/plugin-sync.yml` 将 bundle 发布同步到 `portal/public/plugins/<id>/` 和 `portal/bundled-plugins.json`。

## 插件交付

| 模式 | 位置 | 登记 / 开关 | 构建方 | 说明 |
|---|---|---|---|---|
| 源码插件 | `plugins/<id>/plugin.manifest.js` | `plugins/plugin-overrides.json`（`enabled: false` 时不再导入） | Vite，随壳层构建 | 编译进 `assets/`；支持 `i18n` loader 函数、图标与独立入口 |
| 本地 bundle | `portal/public/plugins/<id>/` | `portal/bundled-plugins.json`，`entry` 为 `/plugins/<id>` | 组件仓（`npm run build:plugin`），再经 `npm run plugins:install` 安装 | 入库的交付制品；由 `npm run plugins:validate` / `build:release` 校验 |
| 远程 bundle | 插件自有服务器 URL | `portal/bundled-plugins.json`，`entry` 以 `http(s)://` 开头 | 插件服务器 | 运行时跨域加载；本地发布校验拒绝远程条目，也不替其背书 |

当前状态：上述六个 bundle 已启用；`execution-center` 与 `skill-center` 为启用的源码插件；`orchestration-center` 源码插件存在但已禁用（由 bundle 取代）；`hello-portal` 为默认禁用的示例。

Bundle 制品有意纳入版本管理：`.gitignore` 排除 `dist/`、`integrations/dist-plugin/` 以及除 `portal/public/plugins/` 之外的 `portal/public/`。`npm run build:release` 会校验全部已启用 bundle，生成 `portal/public/plugins.release.json` 和 `portal/public/plugins.enabled`，再构建 `portal/dist/`。不要手工修改 `portal/public/plugins/` 下的压缩文件；应重新构建组件制品并重新安装。

### 权限与访问控制

- `routes[].permissions` 与 `menu[].permissions` 中的每一项都必须满足。当前仅管理员拥有 `portal:admin`，未知权限一律拒绝访问。受限路由不挂载，直接访问时重定向到可用路由。后端独立鉴权。
- 插件可声明 `backend.gateway` 与 `backend.authScope`。`authScope` 默认 `component`，该网关的 401/403 仅返回给组件；只有实际共享 Portal 会话的插件（例如执行中心）才声明 `host`，以启用全局登录失效与强制改密门禁。
- 带 `session_token` cookie 且未显式携带 `Authorization` 的注册中心插件请求，经编排中心 `/rest/v1/orchestrate/registry/` 做会话校验；显式凭据仍走注册中心直连路径。注册中心凭据仅保存在服务端。先升级编排中心，再升级门户。
- 已登录用户的插件可见性偏好经编排中心保存；访客会话使用本地回退。

## 插件清单

插件默认导出清单对象，`plugins/execution-center/plugin.manifest.js` 是当前示例（节选）：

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

[`packages/portal-sdk/src/plugin-manifest.js`](./packages/portal-sdk/src/plugin-manifest.js) 校验以下规则：

- `id`、`name`、`version` 为必填字符串；`routes` 必填，路径必须以 `/` 开头且不重复。
- `menu[]` 条目需有 `id`、`labelKey` 和绝对 `route`；`icon`、`order`、`label`、`group`、`permissions` 可选。JSON bundle 清单无法携带图标组件，bundle loader 会用 `label` 或插件名回退，并将菜单标签注册到 Portal 基础翻译。
- `routes[]` 支持 `menuId`、`permissions`、`componentExport`（UMD 具名导出，默认 `default`）与 `keepMounted`（切换路由时保留有状态原生编辑器；仅会话级，不是数据持久化）。
- `backend.gateway` 必须是同源路径或绝对 URL；`backend.authScope` 为 `component`（默认）或 `host`。
- `i18n` 仅用于源码插件，`resources` 的值必须是 loader 函数；bundle 清单为 JSON，不能包含语言 loader。
- 生命周期钩子（`onInit`、`onActivate`、`onDeactivate`）与命令式注册会被拒绝；请使用 React `useEffect` 及清理函数。
- `requiredRoutes` 是 `portal/bundled-plugins.json` 条目的**配置字段**，不是清单字段；运行加载和发布校验都会拒绝缺少已声明路由的 bundle。

## PortalContext——共享服务

插件通过 `usePortalContext()` 获取框架服务：

| 服务 | 类型 | 提供内容 |
|---|---|---|
| `api` | axios 实例 | `withCredentials: true`、120s 超时、响应拦截器自动解包 `.data`。声明 `backend.gateway` 的插件获得绑定该网关的独立实例，否则注入共享默认客户端（无 `baseURL`；请使用完整路径，例如 `/api/orchestrate/rest/v1/orchestrate/workflows`）。仅 `host` 认证作用域会在 401/403 时触发 `auth-expired` / 强制改密事件。 |
| `auth` | object | `user`、`role`、`isAuthenticated`、`isGuest`、`login(username, password)`、`logout()`、`check()`。后端 `/auth/check` 同时决定访客浏览、自助注册和强制改密状态；管理员在 `/users` 管理用户。 |
| `theme` | object | `isDark`、`toggle()`、`setDark(boolean)`；持久化到 `localStorage`，并在 `<html>` 上应用 `dark` class。 |
| `i18n` | i18next 实例 | 使用 `useTranslation('your-namespace')`；源码插件语言资源在启动时加载，bundle 菜单使用上述标签回退。 |
| `navigate` | function | React Router 的 `navigate(path)`。 |
| `router` | object | `{ location, navigate }`。 |

## 集成组件

**作为源码插件**：将 [`plugins/hello-portal/`](./plugins/hello-portal/) 复制为 `plugins/<id>/`，同步修改包名、清单 `id`、菜单 id 与路由，再在 `plugins/plugin-overrides.json` 中启用。Vite 会自动发现 `plugins/<id>/plugin.manifest.js`。独立开发可选 `MockPortal`（`@openan/portal-sdk/standalone`）；完整 Portal 内不要再创建第二个 Provider。

**作为 bundle 插件**：在组件仓构建制品（例如 `registry-center`、`orchestration-center`、`openan-demo`、`openan-demo/scenario-showcase-framework` 的 `npm run build:plugin`），然后在本仓安装并校验：

```bash
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin
npm run plugins:install -- orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
npm run integrations:build
# 安装 AN 本体适配器前先配置 integrations/dist-plugin/an-ontology/config.json 的 appUrl。
# 默认交付保留观测中心 1.19.5 完整插件；integrations/observation-center 适配器为可选替代，安装会覆盖它。
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
npm run plugins:validate
```

`plugins:install` 会校验清单、必需文件、UMD 全局变量与文件类型，拒绝隐藏文件、私钥和符号链接，并复制整个发布目录（包括 `cards.json`、图片与 `config.json`）。新增 bundle 时在 `portal/bundled-plugins.json` 增加条目；更新现有 bundle 时替换对应制品目录。`plugin-sync` 工作流可自动提交制品同步 PR。

远程加载时，将 `portal/bundled-plugins.json` 中对应条目的 `entry` 设为带 CORS 的 `http(s)://` URL。`npm run plugins:validate` / `build:release` 不接受远程条目；部署前须单独验证。详见 [Bundle 加载](./docs/OpenAN-Portal-Bundle-Loading.md) 与 [组件原生页面契约](./docs/Component-Parity.md)。

## 开发与验证

```bash
npm ci
npm run lint                 # ESLint
npm test                     # Vitest + v8 覆盖率，行覆盖门禁 95%
npm run integrations:build   # 构建观测/本体适配器到 integrations/dist-plugin
npm run plugins:validate     # 校验已启用 bundle，写出 plugins.release.json / plugins.enabled
npm run build                # 构建壳层与源码插件到 portal/dist（不校验 bundle）
npm run build:release        # 先 plugins:validate 再构建；发布与 Docker 必须使用
npm run verify:release       # 启动 portal/dist 静态服务，校验六个插件的路由与 HTTP 资产
npm run test:browser         # Playwright 回归；首次先执行 npx playwright install chromium
npm run check:deps           # 校验 axios/js-yaml/follow-redirects 版本下限
```

`npm run build` 适用于本地壳层开发；发布与容器构建必须使用 `npm run build:release`，CI 随后执行 `npm run verify:release` 校验完整六插件构建。`npm run test:browser` 覆盖壳层与两个适配器夹具，不替代真实后端 FIT。

## 设计决策

1. **源码插件与独立 UMD bundle 并存。** 源码插件随壳层编译，组件自有 bundle 在各自仓库构建并安装到 `portal/public/plugins/`。`portal/bundled-plugins.json` 是唯一 bundle 注册表，运行时由 UMD `bundle-loader` 加载。仓内存在 Module Federation 原型（`portal/src/remote-loader.js`）及插件的 federation Vite 配置，但 `PortalApp` 不使用 `remote-loader.js` 加载插件。
2. **路由驱动导航。** 导航由清单 `menu[]` 生成并映射到 React Router 路由，URL 可分享、可收藏。
3. **后端隔离。** 插件不共享前端状态或事件总线，跨插件协作通过后端 API 与独立网关完成。
4. **JSX 放 `.jsx`，纯 JS 放 `.js`。** 遵循项目既有约定；`portal-sdk` 保留 `.js` 垫片再导出 JSX 上下文。
5. **壳层包使用 peerDependencies。** React 及相关库由消费方提供单一实例，避免重复 React 导致 hooks 失效。
6. **显式发布清单。** 已启用 bundle 经校验与哈希写入发布清单；缺失或非法制品会使构建失败，而不是静默跳过。

## 历史说明

项目源于 Issue #77：将单体 `workflow-designer/` 前端迁移为可复用 Portal 外壳与可组合插件。迁移已抽取共享工作流画布为 `@openan/shared-workflow`，并由此前的“消费方仓库接入框架包”模式演进为本仓混合源码/bundle 交付模式。原始设计与宣讲材料保留在 [`docs/OpenAN-Portal-Design.md`](./docs/OpenAN-Portal-Design.md)、[`docs/OpenAN-Portal-Remote-Loading.md`](./docs/OpenAN-Portal-Remote-Loading.md)、[`docs/OpenAN-Portal-PPT.md`](./docs/OpenAN-Portal-PPT.md) 与 [`docs/OpenAN-Portal-Share.md`](./docs/OpenAN-Portal-Share.md)，顶部均有历史状态说明。

## 许可证

Apache License 2.0，详见 [LICENSE](./LICENSE)。
