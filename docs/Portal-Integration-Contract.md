# Portal 集成与验证契约

> **文档版本**: 1.2 · **日期**: 2026-12 · **适用**: OpenAN Portal v1.2.0
>
> 本文是 Portal 插件加载、网关、认证作用域、权限与交付校验的权威契约；部署步骤见 [部署方案](./OpenAN-Portal-Deployment.md)，产物契约见 [Bundle 加载](./OpenAN-Portal-Bundle-Loading.md)。

## API 与执行流

- 编排网关为 `/api/orchestrate`，注册网关为 `/api/registry-center`。`/api/registry` 仅作历史兼容：经 `/api/registry/rest/v1/registry/*` 的请求会改写为 `/rest/v1/registry-center/*`；直接 `/rest/v1/registry-center/` 为兼容入口，直接 `/rest/v1/registry/` 不在代理范围内。
- 插件声明 `backend.gateway` 后，REST 使用注入的 `api`，原生 EventSource 使用 `api.getUri({url: '/rest/v1/...'})` 构造地址。客户端兼容已经包含同一 gateway 的 URL，不会重复拼接。
- 未声明 gateway 的旧插件仍使用无 baseURL 的宿主客户端，由插件自己的服务层构造完整 URL。旧组件兼容桥为冻结的 `{mode: 'portal', i18n}`，只暴露宿主共用语言实例，不含任何用户、认证、路由或插件专属 API 对象；新插件仍使用 SDK Context。
- dev、preview、容器 Nginx、独立 Nginx 保持相同接口路径。直接 `/rest/v1/orchestrate/`、`/rest/v1/registry-center/` 为兼容入口。
- 单次执行的 complete/close/cancelled/error/dispatch_error/dispatch_result 会结束流；畸形帧或连接异常也关闭流并提示。禁止自动重连触发式 GET，以免重复执行。这不改变底层 SDK 任务无关通知订阅的长连接规则。

## 插件与认证

- 源码/独立 UMD 都使用同一份宿主 React 和 `@openan/portal-sdk`；独立包必须 externalize React、ReactDOM、ReactI18next、OpenANPortalSDK。SDK 不再通过可变全局变量寻找上下文，以免拿到其他插件的 API。
- 仅支持 manifest 声明式 menu/routes。旧文档中未实现的 onInit/onActivate/onDeactivate 已移除；携带这些字段的插件会显式校验失败。用组件 useEffect 管理挂载、订阅和卸载清理；没有 registerMenu/registerRoute 空实现。
- 单个插件的 manifest、语言资源或运行时错误不应影响其他插件；错误在页面可见。全部禁用后仍能打开管理器恢复。
- 认证保留后端 role；must_change_password 状态不挂载业务页面。完成改密后因后端撤销会话，必须重新登录；普通权限不足的 403 不等同于登录失效。
- `backend.authScope` 默认 `component`：独立网关的 401/403 只返回给组件，不改变宿主身份。只有实际共享 Portal 会话的插件显式填写 `host`，才能触发全局失效/改密门禁；执行中心已明确声明 host。没有自有 gateway 的旧插件仍使用宿主客户端。
- 插件启动总期限默认为 60 秒（`packages/portal-sdk/src/async-resource.js` 的 `DEFAULT_PLUGIN_TIMEOUT_MS`），涵盖源码入口、manifest、JS/CSS 和语言资源；两种模式并发加载。挂起/超时作为单插件失败，健康插件仍可用；HTTP 及 DOM 加载资源会取消清理。源码 import 不可真正撤销，但过期结果不会登记。恢复资源后可重新加载页面，超时不改变 Task-T/Notification-T 的运行时连接周期。
- `validateManifestMetadata` 由发布工具、bundle loader 和运行时共用；运行时另外校验 lazy component 函数。JSON bundle 不携带可执行 locale loader，保持既有标签回退；源码模式的 i18n.resources 必须是函数。

## 本地交付

`portal/bundled-plugins.json` 是唯一 bundle 启用清单。当前默认启用注册中心、编排中心、观测中心、虚拟展厅、场景演示（scenario-showcase）和 AN 本体六个独立插件，旧 `ontology-demo` 已移除。修改启用状态或远程 entry 不再编辑另一份 JS 列表。源码插件方面：执行中心（`execution-center`）与技能中心（`skill-center`，演示数据）在 `plugins/plugin-overrides.json` 中启用；编排中心源码插件已由 bundle 取代而禁用；`hello-portal` 默认禁用。

注册中心、编排中心、虚拟展厅和场景展示在来源项目中构建；观测中心默认使用入库的 v1.22.3 完整插件；AN 本体的薄适配器由本仓 `integrations/` 独立构建并作为默认交付，不复制组件后端或原生编辑器源码；`integrations/observation-center` v0.1.0 仅为可选替代，安装会覆盖完整观测插件并缺少 `/observation/third-party`：

```bash
npm ci
npm run plugins:install -- registry-center=../registry-center/registry-center-web/dist-plugin orchestration-center=../orchestration-center/workflow-designer/dist-plugin
npm run plugins:install -- virtual-showroom=../openan-demo/portal-plugins/virtual-showroom/dist-plugin
npm run integrations:build
# 编辑 integrations/dist-plugin/an-ontology/config.json，appUrl 设置为本体编辑器公开根 URL。
npm run plugins:install -- an-ontology=integrations/dist-plugin/an-ontology
npm run lint
npm test
npm run build:release
```

`plugins:install` 校验 manifest 身份及全部静态资源后复制整个发布目录，包括 `cards.json`、图片和辅助 JS；拒绝隐藏文件、私钥等非发布文件及符号链接。`build:release` 对已启用的本地制品作强校验，生成全部文件的版本/哈希清单；缺少任一启用插件会失败，不会静默关闭它。精简部署应由交付者显式修改 JSON 后重建。

源码、构建产物和业务数据分离：`dist/`、`dist-bundle/`、`integrations/dist-plugin/` 被 gitignore 排除；`portal/public/plugins/` 下的 bundle 交付产物（与 `bundled-plugins.json` 注册一致的插件清单、index.js/index.css 及附属资源）属正式交付内容，有意保留入库（见 `.gitignore` 注释）。不向本仓复制其他组件源码。容器构建同样执行发布校验，需提前安装制品。远程运行时模式仍支持，但离线发布命令拒绝替未经检查的远程产物背书。

部署脚本须携带 deploy-common.sh；目录和端口先校验，Nginx root 按实际 WEB_ROOT 渲染，自检只访问发布清单中的启用插件。完整端到端联调仍需真实后端、正确 TLS/身份配置，不由单元测试替代。

部署还须携带 `verify-release.py` 并提供 Python 3.9+（默认 python3，PYTHON_BIN 可覆盖）。解压后、重载前核对全部插件清单资产 SHA-256；HTTP 自检访问全部清单文件，比较响应内容哈希，并核对 JS/CSS/JSON MIME。不把缺 JS 的 manifest 200 或 SPA fallback 当成成功。部署脚本用 `--site` 校验入口及引用资产（含 `favicon.ico`）；回滚先校验备份的入口与清单，再切换静态目录。本检查不替代发布者身份/签名验证。

`npm run test:browser` 在隔离临时包中编译真实壳层和两个适配器，用受控 HTTP fixture 验证滚轮/键盘、小窗口、认证域隔离、挂起恢复及最小 SDK 示例，不替代真实业务后端的端到端验收。首次执行先 `npx playwright install chromium`；也可设置 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 使用本机测试浏览器。Linux CI 执行该回归；Windows/Linux 均执行单元测试、`npm run build:release` 与 `npm run verify:release`：后者启动静态服务，核对六个启用插件的清单、必需路由、资产 SHA-256、MIME 与 SPA 路由响应，仍不替代真实业务后端 E2E。

`apply-plugin-registration.sh` 仅作为旧预构建制品的兼容工具，保留补回三类插件及设置 AN 本体 URL 的接口。它支持旧反引号和当前 JSON 风格，幂等且拒绝歧义/未知结构，不依赖 `zu` 等压缩变量名。新源码已经登记六个插件，应重建而非修改 hash 产物；兼容脚本不能替代制品安装和发布校验。

## GitCode 组件适配

详见 [适配器构建、服务配置与验证边界](../integrations/README.md)。观测网关为 `/api/observe`，开发/预览通过 `OBSERVATION_URL` 指向观测后端；容器还支持 `OBSERVATION_HOST/PORT/SCHEME`。独立 Nginx 默认 5002，可按部署环境调整。该入口仅允许 GET/HEAD，不代理事件上报写操作。

观测适配器读取 `/rest/v1/observe/traces` 及详情，展示真实会话、拓扑节点/连线、指标与最近 200 条交互。请求完成后间隔 5 秒刷新快照，不是 SSE，也不控制任何 Task-T 或 Notification-T 订阅；不会根据某条通知的 completed 状态断开引擎订阅。切换会话和卸载取消旧请求，失败明确显示，不把 SPA HTML 或错误包络当作空数据。

AN 本体通过独立 origin 的原生 T-Box 编辑器嵌入，继续使用原服务的工作区协议和 `/static` 资产，不把这些通用根路径代理进 Portal。`config.json` 的 `appUrl` 必须是无凭据、无查询参数的 HTTP(S) 根 URL；HTTPS Portal 不允许降级到 HTTP，禁止同源递归嵌入。旧 `__OPENAN_ONTOLOGY_APP_URL__` 注入优先兼容。未配置时明确报错；不伪造编辑器或 A-Box 菜单。由 `integrations/` 构建的 AN 本体适配器声明 `keepMounted: true`，切走菜单仅隐藏容器、保留已打开工作区（不提供数据持久化）；主题/语言保留原编辑器行为。当前入库的 `an-ontology` v1.1.0 与 `integrations/an-ontology` 源清单一致（`/an-ontology`、`keepMounted: true`、读取 `config.json`）；安装前仍应核对版本与路由，见 [部署方案](./OpenAN-Portal-Deployment.md) 的验收边界。

这些服务目前没有与 Portal 共用的后端鉴权协议。Portal 登录页面不是它们的服务端访问控制：生产环境需由受控网关/网络 ACL 保护观测读取与编辑器 origin，并为编辑器配置允许 Portal 的 `frame-ancestors`。禁止把 Portal cookie/token 拼入 iframe URL；观测后端的 Langfuse 密钥也不会带到浏览器。
