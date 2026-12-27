# P0 发布准备验收（2026-12-27）

状态：本地发布候选已准备；未部署生产、未推送 GitHub、未更换/撤销密钥、未做真实付款或模型调用。

## 已完成

- 将此前已上线、尚未纳入 Git 的换衣页面/API、模型任务、10-credit 费率、入口、隐私说明和生产开关纳入同一发布范围；保留原生产验收与结果图。
- 纳入 `/face-swap` → `/multiple-face-swap` 的 301、首页/导航与 sitemap 迁移，以及原分享图 200 + noindex 行为。保留现有五个工具。
- 修复 Stripe Webhook：`sk_live_` 和 `rk_live_` 均识别为正式；`sk_test_` 和 `rk_test_` 均识别为测试。未知 key 返回 503；模式混用仍返回 400；原始 body 验签和幂等处理未移除。
- Next.js manifest、lockfile 与本地实际构建版本均为 16.4.5，保留此前安全升级；本轮没有全量更新依赖。
- 新增默认关闭的 `ANTIGRAVITY_GUIDE_PUBLISHED`，同时控制教程页面、About 入口和 sitemap。未完成成功实测的教程保持 404，不随安全补丁顺带上线。生产 sitemap 预期仍为 9 条。

## 最小验证结果

| 检查 | 结果与边界 |
|---|---|
| 账务、密钥模式、301、换衣定向测试 | 12 项通过，供应商全部 mock |
| 实际 Webhook route 本地验证 | 13 场景通过；使用 Stripe SDK 本地生成签名，DB/业务 handler 为 fixture，禁止外部 fetch |
| Webhook 覆盖 | 四种 key 模式、相反模式拒绝、无/错误签名、重复事件不再处理、业务失败 500 后可重试、无效 key 拒绝 |
| TypeScript | 通过 |
| OpenNext Cloudflare 构建 | 通过，Next 16.4.5 / OpenNext 1.20.12 |
| 隔离本地 workerd | 10 项通过：五工具 200/canonical、About 无教程链接、教程 404、sitemap 9 条、301、分享图图片/noindex |
| 来源口径检查 | `seo:source-audit` 通过，79 个文件 |
| 差异检查 | `git diff --check` 通过 |
| 生产只读抽查 | 换衣 200、旧地址 301、教程 404、sitemap 9 条、分享图 200/noindex；无生产写入 |

本地 workerd 使用独立本地 D1/R2 和假模型凭据；没有导入生产账户、付款或出图数据。测试服务已停止。首次本地启动遇到端口占用及 Wrangler 本机 registry 写权限问题，改用空闲端口并经系统批准启动；最终验证通过，未部署远程 Worker。

## 安全审计范围

使用官方 `registry.npmjs.org` 重新审计，Next 16.4.5 没有返回漏洞项。但整个依赖树仍有 15 个受影响包条目：1 critical、5 high、9 moderate；这不是 15 个生产可利用漏洞的结论，也不能宣称全项目漏洞清零。

- Better Auth 的 high 公告涉及电话验证插件，当前认证只启用 Google，没有启用该插件。
- cross-spawn 的 critical 公告涉及 Windows batch spawning，生产目标为 Cloudflare workerd。
- 其余适配器、CLI、压缩器与间接依赖告警列在 JSON 报告，需独立评估使用路径；本轮未运行 `npm audit fix`，未扩大为跨依赖升级。
- 构建存在依赖 PNG 编码代码的既有 `??` 警告，未阻断构建，未改动供应商代码。

## 后续授权部署时

1. 从本次完整提交构建，不能从缺换衣/301 的历史 clean main 直接发布。
2. 记录当时线上 Worker 版本作为回滚点，核对当日安全公告及剩余依赖影响。
3. 经用户授权后部署安全补丁；正式密钥当前类型、权限和 Webhook 投递需单独核验。本轮没有轮换 key。
4. 部署后只验证受影响路由和支付事件处理证据；不自动真实付款或调用收费模型。

换脸模型商用书面授权仍待闭环。教程仍待成功出图/后续编辑/保存验收。这两项没有被本次代码修复宣称完成。

详细文件哈希、只读生产证据、测试结果及依赖告警：`docs/P0_RELEASE_PREPARATION_2026-12-27.json`。运营队列及无关历史模型对照素材保持原样，未混入发布提交。
