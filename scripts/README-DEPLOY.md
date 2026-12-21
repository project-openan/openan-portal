# OpenAN Portal 独立部署包

> 适用：OpenAN Portal v1.2.0（Winter 2026）

本包内含 OpenAN Portal（插件化统一门户）的**生产构建产物**与一键部署脚本，可在任意新服务器上独立部署。

- 从当前审核过的源码和独立组件制品构建，不把历史发布包等同于当前 main；启用的插件统一由 `portal/bundled-plugins.json` 声明。

## Winter 配套要求

注册中心插件 0.3.0 提供智能体注册和操作审计。管理员创建用户、修改角色、重置密码需要包含 [#248](https://github.com/project-openan/orchestration-center/pull/248) 的编排中心和 PostgreSQL 或 MySQL。重置密码会注销用户的已有会话并清除待改密标记。访客浏览需要包含 [#250](https://github.com/project-openan/orchestration-center/pull/250) 的编排中心。编排中心 v1.2.0（`5d4778e2`）已包含这两项改动。使用 Portal 会话注册智能体或执行完整审核流程，还需升级到包含后续注册代理修复的编排中心。

默认关闭访客浏览。仅当部署方允许匿名读取内部业务数据时，才在编排中心的 `etc/conf/server.properties` 设置 `auth.guest.allowed=true` 并重启。该开关会允许匿名读取部分内部接口，即使用户没有点击访客入口。写入、执行、派发及管理员操作仍需授权。

观测插件 1.22.3 在发布构建时优先保留组件提供的 `portal/public/plugins/observation-center/mock-collab-tasks.json`。文件缺失时构建工具会生成一条带有 `[Demo]` 标记的示例任务，并将文件哈希写入发布清单。示例仅供页面演示。接入真实数据时，在加载插件前将 `window.__OPENAN_OBS_DATA_URL__` 指向兼容的任务数据接口。

## 包内容

| 文件 | 说明 |
|---|---|
| `openan-portal-dist.tar.gz` | Portal 生产构建产物（index.html + favicon.ico + assets/ + plugins/ + plugins.release.json + plugins.enabled） |
| `deploy-zh.sh` | 一键部署脚本（中文提示）：已有目录时复制备份并打印回滚命令 → 叠加解压 → 装 nginx 配置 → 自检 |
| `deploy-en.sh` | One-click deploy script (English output) |
| `deploy-common.sh` | 两个语言脚本共用的参数校验、模板渲染、回滚与插件自检，必须一起上传 |
| `verify-release.py` | Python 3 标准库校验全部插件资产哈希及 HTTP 内容，必须一起上传 |
| `apply-plugin-registration.sh` | 旧预构建制品的兼容注册工具，需 Python 3.9+；正常交付优先使用 JSON 清单重建 |
| `openan-portal.nginx.conf` | nginx 配置模板（端口可参数化） |
| `README-DEPLOY.md` | 本文档 |

## 前置条件（目标服务器）

1. **nginx**（`apt install nginx` 或 `yum install nginx`）
2. **后端服务**（Portal 是纯前端 + 网关，业务数据来自以下后端，按需部署）：

| 网关路径 | 上游 | 说明 |
|---|---|---|
| `/api/orchestrate/`、`/rest/v1/orchestrate/` | `127.0.0.1:5001` | 编排中心 FastAPI（`python -m orchestrate.start`） |
| `/api/registry-center/`、`/api/registry/` | `127.0.0.1:5000` | 注册中心 FastAPI |
| `/api/observe/`（只读 GET/HEAD） | `127.0.0.1:5002` | 观测中心（可选；未部署时该路径返回 502） |

> 后端未部署时 Portal 仍可打开，只是对应插件的列表数据为空/报错；至少部署编排中心（5001）即可使用「编排中心 + 执行中心」。

3. **防火墙/安全组**：放行 Portal 端口（默认 9003）。
4. **Python 3.9+**：部署前和 HTTP 自检均需要；默认命令 python3，可用 PYTHON_BIN 指定。缺文件、哈希不符、清单不一致或错误 JS/CSS MIME 会失败，不能仅以 manifest 200 判成功。

## 部署步骤（目标服务器）

```bash
# 1. 上传整个目录到目标服务器，例如 /tmp/openan-portal-release/
scp -r portal-release/ user@<server>:/tmp/openan-portal-release/

# 2. 在目标服务器上执行（默认部署到 /OpenA2A-T/openan-portal-frontend，端口 9003+3003）
sudo bash /tmp/openan-portal-release/deploy-zh.sh    # 中文提示
sudo bash /tmp/openan-portal-release/deploy-en.sh    # English output

# 自定义路径与端口（两个脚本参数相同）：
sudo bash deploy-zh.sh /data/openan-portal-frontend 8080 8081
```

脚本会自动：已有旧目录时复制备份并打印回滚命令（首次部署没有旧目录，跳过备份）→ **叠加**解压新版 → 生成 nginx 配置 → `nginx -t` 校验 → reload → 自检页面/主包/插件清单。

## 部署后验证

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/                      # 期望 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/plugins/registry-center/plugin.manifest.json   # 期望 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9003/api/orchestrate/rest/v1/orchestrate/workflows  # 未登录期望 401（已到达后端鉴权）
# 登录后（浏览器会话 Cookie 或带 Authorization 的客户端）请求同一 URL，期望 200 JSON
```

浏览器访问 `http://<服务器IP>:9003/`，导航包括注册中心、编排中心（工作流管理 / 工作流构建）、观测中心（含第三方观测）、虚拟展厅、场景演示（scenario-showcase）、AN 本体，以及内置的执行中心和技能中心。独立插件必须交付对应制品；技能中心当前标注为演示数据。旧 `ontology-demo` 插件已移除，不应重新注册。

## 回滚

部署脚本只在已有旧目录时创建 `<WEB_ROOT>.bak-<时间戳>`，并在输出中打印回滚命令：

```bash
sudo bash deploy-zh.sh --rollback /OpenA2A-T/openan-portal-frontend /OpenA2A-T/openan-portal-frontend.bak-<时间戳>
```

回滚会先把备份复制到临时目录，校验入口和发布清单，再与当前目录切换；当前版本保留为 `<WEB_ROOT>.previous.<随机后缀>`，不删除备份，也不需要 reload nginx（仅切换静态内容，nginx 配置保持不变）。首次部署没有备份，因此不会输出回滚命令；不要手工先删除当前目录再复制备份。

> 部署为**叠加式**：旧 hash 命名的 chunk 会保留在 web root，部署前打开的浏览器会话可平滑过渡；历史文件会累积，可定期清理（脚本结束时打印清理命令）。

## 从源码重新构建（可选）

```bash
git clone <openan-portal 仓库> && cd openan-portal
npm ci
# 在各组件仓先执行 npm ci && npm run build:plugin，明确指定其制品目录：
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
npm run integrations:build
# 配置 integrations/dist-plugin/an-ontology/config.json 的 appUrl；默认保留观测中心 1.22.3 完整插件，观测适配器为可选替代。
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
npm run build:release  # 先检查必需插件，再构建 portal/dist/
npm run verify:release # 启动静态服务，核对六个插件的路由与 HTTP 资产
# portal/dist/plugins.release.json 记录版本与 SHA-256；plugins.enabled 用于部署自检。
tar -czf openan-portal-dist.tar.gz index.html favicon.ico assets plugins plugins.release.json plugins.enabled
# 将 openan-portal-dist.tar.gz 与本目录脚本一起交付。
```

> `npm run build` 只构建开发用壳层，不是完整交付验收。正式交付和 Docker 使用 `build:release`，缺少已启用插件或其资产时会失败；禁用的可选插件不参与自检。远程 bundle 仍可在运行时加载，但本地离线发布校验不替远程制品作可用性承诺。

观测网关配置 `OBSERVATION_URL`（开发/预览默认 `http://127.0.0.1:5002`）；容器也支持 `OBSERVATION_HOST/PORT/SCHEME`。独立 Nginx 按模板调整目标地址。本体必须另行部署原生 T-Box 服务并配置浏览器可达的独立根 URL；HTTPS Portal 需要 HTTPS 编辑器。两组件生产访问控制、编辑器嵌入策略及验证边界见 [适配说明](../integrations/README.md)。

启用清单只有 `portal/bundled-plugins.json` 一处。默认六个 bundle（含场景演示 scenario-showcase）均需交付；如需精简，由交付者显式禁用并重建，不要手改压缩主包。虚拟展厅的 `cards.json` 和 `images/` 会由安装工具一并复制并记录哈希。

旧包兼容：`bash apply-plugin-registration.sh WEB_ROOT [APP_URL]` 可补回新插件注册、设置 HTTP(S) AN 本体 URL。已完整注册时不重复追加，未知或歧义结构会拒绝且不改变部署文件；修改前保留 `.bak-plugins` 恢复副本。该操作不安装插件制品，也不证明旧包已通过当前发布验收。
