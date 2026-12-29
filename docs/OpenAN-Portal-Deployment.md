# OpenAN Portal 部署方案（构建产物与插件交付）

> **文档版本**: 1.2 · **日期**: 2026-12 · **适用**: OpenAN Portal v1.2.0
>
> 相关文档：[集成契约](./Portal-Integration-Contract.md) · [Bundle 加载](./OpenAN-Portal-Bundle-Loading.md) · [部署包说明](../scripts/README-DEPLOY.md) · [组件原生页面契约](./Component-Parity.md)

本文说明 Portal 的交付物组成、三种插件交付模式、构建与制品安装、独立服务器与容器部署、验证和回滚。部署包中的命令与文件以 `scripts/README-DEPLOY.md` 和 `scripts/README-DEPLOY-EN.md` 为准。

---

## 1. 交付模型

Portal 的部署产物由 **Portal 壳 + 插件交付物** 两部分组成：

```text
                     ┌─ 源码插件 (plugins/*/src) ──> 随壳层编译进 assets/ ─┐
                     │                                                    ▼
Portal 部署产物 =    ├─ 本地 Bundle (portal/public/plugins/<id>/) ──> dist/plugins/<id>/
Portal 壳构建        │                                                    ▲
+ 插件制品           └─ 远程 Bundle (插件自有服务器) ── 运行时按 entry URL 加载
```

- **源码插件**：位于 `plugins/<id>/`，由 `plugin-overrides.json` 控制启用；随 `npm run build` 编译进 `portal/dist/assets/`。
- **本地 Bundle**：组件仓独立构建的 UMD 制品，经 `npm run plugins:install` 校验后安装到 `portal/public/plugins/<id>/`，由 `portal/bundled-plugins.json` 登记；这些制品有意入库（见 `.gitignore`），构建时随 `public/` 进入 `portal/dist/plugins/`。
- **远程 Bundle**：`portal/bundled-plugins.json` 中 `entry` 为 `http(s)://` 的插件，由浏览器运行时跨域加载；`npm run plugins:validate` / `build:release` 仅接受本地 `/plugins/<id>` 制品，远程产物需单独验证。

当前发布默认启用 **6** 个 bundle：`registry-center`、`orchestration-center`、`observation-center`、`virtual-showroom`、`an-ontology`、`scenario-showcase`；另外 `execution-center` 与 `skill-center`（演示数据）是源码插件。`hello-portal` 与编排中心源码插件默认禁用。版本以各插件 `plugin.manifest.json` 为准，见 `portal/public/plugins/README.md`。

---

## 2. 配置与登记

### 2.1 源码插件：`plugins/plugin-overrides.json`

```json
{
  "hello-portal": { "enabled": false },
  "skill-center": { "enabled": true },
  "execution-center": { "enabled": true },
  "orchestration-center": { "enabled": false }
}
```

`enabled: false` 时 Vite 不生成该插件的 import，代码不会进入产物。新增源码插件只需在 `plugins/<id>/` 放置 `plugin.manifest.js`，再在 `plugin-overrides.json` 中声明（默认启用）。

### 2.2 Bundle 插件：`portal/bundled-plugins.json`

唯一 bundle 启用清单，`portal/src/plugins.config.js` 直接导入，并与自动发现的源码插件合并：

```json
[
  { "id": "registry-center", "mode": "bundle", "entry": "/plugins/registry-center", "enabled": true },
  { "id": "orchestration-center", "mode": "bundle", "entry": "/plugins/orchestration-center", "enabled": true, "requiredRoutes": ["/orchestration", "/orchestration-builder"] },
  { "id": "observation-center", "mode": "bundle", "entry": "/plugins/observation-center", "enabled": true, "requiredRoutes": ["/observation", "/observation/third-party"] },
  { "id": "virtual-showroom", "mode": "bundle", "entry": "/plugins/virtual-showroom", "enabled": true },
  { "id": "an-ontology", "mode": "bundle", "entry": "/plugins/an-ontology", "enabled": true, "requiredRoutes": ["/an-ontology"] },
  { "id": "scenario-showcase", "mode": "bundle", "entry": "/plugins/scenario-showcase", "enabled": true }
]
```

- `entry` 以 `/` 开头为本地模式（同源）；以 `http(s)://` 开头为远程模式。
- `requiredRoutes` 是交付约束，不是 manifest 字段；发布校验（`plugins:validate` / `build:release`）和运行加载会拒绝缺少这些路由的旧制品。`plugins:install` 只校验清单身份和资产完整性。
- 精简交付由交付者显式禁用条目（`enabled: false`）后重建，不要通过手工修改压缩产物绕过校验。

---

## 3. 构建与制品安装

### 3.1 安装依赖

```bash
npm ci
```

### 3.2 组件制品

注册中心、编排中心、虚拟展厅、场景展示在各自组件仓构建（通常为 `npm run build:plugin`，产物为 `dist-plugin/`），然后在本仓校验并安装：

```bash
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin
npm run plugins:install -- orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
```

AN 本体的薄适配器由本仓 `integrations/` 构建；观测中心默认保留入库的 v1.22.3 完整插件，`integrations/observation-center` 仅为可选替代（安装会覆盖完整插件并缺少 `/observation/third-party`）：

```bash
npm run integrations:build
# 安装前配置 integrations/dist-plugin/an-ontology/config.json 的 appUrl（编辑器独立公开根 URL）
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
```

`plugins:install` 校验 manifest、必需文件、UMD 全局变量和文件类型，拒绝隐藏文件、私钥、符号链接，并复制整个发布目录（含 `cards.json`、图片、`config.json` 等附属资源）。`scenario-showcase` 产物由组件仓发布或 `plugin-sync` 工作流同步，不再单独手工构建。

观测插件 1.22.3 在发布构建时优先保留组件提供的 `portal/public/plugins/observation-center/mock-collab-tasks.json`。文件缺失时构建工具会生成一条带有 `[Demo]` 标记的示例任务，并将文件哈希写入发布清单。示例仅供页面演示。接入真实数据时，在加载插件前将 `window.__OPENAN_OBS_DATA_URL__` 指向兼容的任务数据接口。

### 3.3 发布构建

```bash
npm run plugins:validate   # 校验已启用 bundle，写出 portal/public/plugins.release.json 和 plugins.enabled
npm run build:release      # plugins:validate + portal build
npm run verify:release     # 启动 portal/dist 静态服务，校验六个插件的路由与 HTTP 资产
```

CI 在 Linux/Windows 上执行 `build:release`，并在同一构建上执行 `verify:release`；浏览器回归另行执行。

- `npm run build` 只构建壳层与源码插件，不校验 bundle 制品，适用于本地开发。
- `npm run build:release` 是发布和 Docker 构建的唯一入口；缺少任一已启用 bundle 或其资产时会失败。
- `portal/dist/plugins.release.json` 记录每个插件的版本和全部资产 SHA-256；`portal/dist/plugins.enabled` 驱动部署自检。

---

## 4. 部署

### 4.1 部署产物结构

```text
<portal-dist>/
├── index.html
├── favicon.ico
├── assets/                          ← 壳层与源码插件的构建产物
├── plugins/                         ← 已启用 bundle 制品（本地模式）
│   ├── <id>/plugin.manifest.json
│   ├── <id>/index.js                ← UMD，挂载 window.__OPENAN_PLUGIN__<id 下划线>
│   ├── <id>/index.css
│   └── <id>/<附属资源>               ← 如 cards.json、images/、config.json
├── plugins.release.json             ← 版本与资产哈希清单
└── plugins.enabled                  ← 启用插件列表（部署自检）
```

### 4.2 独立服务器（nginx）

使用发布包中的 `deploy-zh.sh` / `deploy-en.sh`（逻辑一致，仅提示语言不同）：

```bash
# 构建完成后，在 portal/dist/ 内打包（包含 index.html 引用的 favicon.ico）：
tar -czf openan-portal-dist.tar.gz index.html favicon.ico assets plugins plugins.release.json plugins.enabled

# 目标服务器（与 deploy-*.sh、deploy-common.sh、verify-release.py、openan-portal.nginx.conf 放在同一目录）：
sudo bash deploy-zh.sh                        # 默认部署到 /OpenA2A-T/openan-portal-frontend，端口 9003/3003
sudo bash deploy-zh.sh /data/web 8080 8081    # 自定义目录与端口；英文提示改用 deploy-en.sh
```

脚本行为：

1. 已有旧目录时用 `cp -a` 备份（保留旧 hash chunk，旧会话可平滑过渡）并打印回滚命令；首次部署跳过备份 → **叠加**解压新包；
2. 运行 `verify-release.py --site` 校验入口、引用资产（含 `favicon.ico`）、发布清单与全部资产哈希；
3. 渲染 `openan-portal.nginx.conf` 模板并写入 `/etc/nginx/conf.d/openan-portal.conf`；
4. `nginx -t` 校验后 reload；
5. 自检首页、主包和 `plugins.enabled` 中各插件清单，全部通过时退出码为 0。

回滚：部署输出会打印 `bash deploy-zh.sh --rollback <WEB_ROOT> <WEB_ROOT>.bak-<时间戳>`（英文脚本同理）。回滚先把备份复制到临时目录，校验入口与发布清单后再与当前目录切换，当前版本保留为 `<WEB_ROOT>.previous.<随机后缀>`，不删除备份，也不需要 reload nginx（仅切换静态内容，nginx 配置保持不变）。首次部署没有旧目录时不会创建备份，也不会输出回滚命令；不要手工先删除当前目录再复制备份。叠加部署会累积历史 chunk，可按脚本提示清理 30 天前文件。

nginx 模板（`scripts/openan-portal.nginx.conf`）的关键路径：

| 路径 | 作用 |
|---|---|
| `/api/orchestrate/`、`/rest/v1/orchestrate/` | 编排中心后端（默认 `127.0.0.1:5001`），关闭缓冲并设置 300s 超时以支持 SSE |
| `/api/registry-center/`、`/api/registry/`、`/rest/v1/registry-center/` | 注册中心后端（默认 `127.0.0.1:5000`）；保留历史 `/api/registry` 兼容 |
| `/rest/v1/orchestrate/registry/*` | 带 `session_token` cookie 且无 `Authorization` 时，注册中心 UI 请求经编排中心会话校验；显式凭据直连注册中心 |
| `/api/observe/` | 观测服务只读入口（仅 GET/HEAD，默认 `127.0.0.1:5002`） |
| `/plugins/` | bundle 制品，`Cache-Control: no-cache` |
| `/` | SPA 回退到 `index.html` |

`deploy-zh.sh`/`deploy-en.sh` 的默认路径与端口可通过参数覆盖；修改后端地址须同步修改 nginx 模板或容器环境变量。

### 4.3 容器

`Dockerfile` 以 Node 22 构建（构建阶段执行 `npm ci && npm run build:release`，因此构建镜像前必须确保全部已启用 bundle 制品已经安装并位于 `portal/public/plugins/`），运行阶段为 nginx 1.27-alpine、非 root UID 101、监听 `8080`。容器使用 `default.conf.template` 和 `15-openan-backends.envsh`：

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `BACKEND_URL` / `BACKEND_HOST`、`BACKEND_PORT`、`BACKEND_SCHEME` | `http://orchestration-center:5001` | 编排中心 |
| `REGISTRY_URL` / `REGISTRY_HOST`、`REGISTRY_PORT`、`REGISTRY_SCHEME` | `http://registry-center:5000` | 注册中心 |
| `OBSERVATION_URL` / `OBSERVATION_HOST`、`OBSERVATION_PORT`、`OBSERVATION_SCHEME` | `http://observation-center:5002` | 观测中心（只读 `/api/observe/`） |

`OBSERVATION_URL` 指向的服务是可选的：nginx 按请求解析，缺失时仅 `/api/observe/` 返回 502，不阻止容器启动。本地验证可用：

```bash
docker compose up --build
# 或：docker build -t openan-portal . && docker run -p 8080:8080 openan-portal
```

`docker-compose.yml` 默认把后端指向宿主机（`host.docker.internal:5000/5001`），可通过环境变量覆盖。容器内同样执行发布清单校验；远程 bundle 不受本地校验保护。

---

## 5. 单插件更新与回滚

**Bundle 插件**（不重建壳层源码，只需重装制品并重建发布产物）：

```bash
# 在组件仓构建新制品后，于本仓执行：
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin
npm run build:release
# 重新打包 portal/dist 并部署（或由 plugin-sync 工作流提交制品同步 PR）
```

更新制品后若不重新生成 `plugins.release.json`，`verify-release.py` 会因哈希不一致而失败；正式交付必须重新执行 `npm run build:release`。浏览器侧产物为 `no-cache`，刷新即可加载新版。

**源码插件**：修改 `plugins/<id>/` 后必须重新执行 `npm run build:release` 并整体发布 `portal/dist`；源码插件与壳层共享语言块，不允许只上传单个 chunk。

**回滚**：保留上一版 `<WEB_ROOT>.bak-<时间戳>`，执行第 4.2 节 `deploy-*.sh --rollback` 命令；该命令校验备份入口与清单、切换静态目录并保留当前版本为 `<WEB_ROOT>.previous.<随机后缀>`，不删除备份，也不需要 reload nginx。容器镜像回滚到上一镜像标签。回滚后仍需满足当时 `plugins.release.json` 的自洽性。

**发布前校验**：

```bash
npm run verify:release
python3 scripts/verify-release.py portal/dist --url https://portal.example.org
```

本地校验全部清单与资产哈希；带 `--url` 时额外核对 HTTP 响应内容哈希与 JS/CSS/JSON MIME。该检查不验证插件服务器身份签名，也不替代真实后端联调。

---

## 6. 验收边界

- `npm test`、`npm run verify:release` 与 `npm run test:browser` 验证壳层、源码插件、适配器、六插件发布路由/资产与受控 HTTP fixture；不替代真实业务后端、真实身份/TLS 配置和真实 Agent 执行的端到端验收。
- 观测适配器与 AN 本体编辑器目前没有与 Portal 共用的后端鉴权协议。Portal 登录不是它们的服务端访问控制；生产环境须由受控网关/网络 ACL 保护，并为编辑器配置 `frame-ancestors`。不要把 Portal cookie/token 拼入 iframe URL。
- 技能中心当前使用样例数据，不能据此判断技能库服务已实现；观测原生回放使用演示数据，实时监控须单独验证真实服务。
- 默认交付固定为：编排中心 v0.5.0（含 `/orchestration-builder`）、观测中心 v1.22.3（observability-center v1.0.0；含 `/observation/third-party`）、AN 本体 v1.1.0（`/an-ontology`，读取 `config.json`）；组件升级后须按 [组件原生页面契约](./Component-Parity.md) 重新构建并安装，再执行 `build:release` 与 `verify:release`。`integrations/observation-center` v0.1.0 是可选替代，默认不要安装。

---

## 7. 相关文档

- [Portal 集成契约](./Portal-Integration-Contract.md)
- [Bundle 加载（产物契约与加载器）](./OpenAN-Portal-Bundle-Loading.md)
- [组件原生页面与 Portal 集成契约](./Component-Parity.md)
- [部署包说明（中文）](../scripts/README-DEPLOY.md) / [English](../scripts/README-DEPLOY-EN.md)
- [组件适配器说明](../integrations/README.md)
