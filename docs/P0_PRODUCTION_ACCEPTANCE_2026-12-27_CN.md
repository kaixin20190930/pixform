# P0 生产发布验收（2026-12-27）

状态：已部署，最小线上验收通过。

- 正式站：https://pixform.ai
- 发布提交：`d8d565d686d5c8737ede14c5eab697907264c2d9`
- 新 Worker 版本：`92bda1e2-e2d2-4bf9-8cb9-118722d44c04`
- 发布前回滚点：`f450bc7a-ab1e-4524-9502-627a28c8d177`，来自部署前只读查询。
- Next.js：16.4.5；OpenNext Cloudflare：1.20.12。

## 发布范围

已发布 P0 提交中的 restricted key Webhook 模式兼容、安全补丁和完整生产基线。保留现有五个工具、积分费率、旧换脸地址 301 与分享图片行为。`ANTIGRAVITY_GUIDE_PUBLISHED=false` 保持不变。

部署前，36 个代码/配置/依赖文件均与 Git 提交和发布 manifest 对齐；Cloudflare 构建通过。部署使用 `--keep-vars` 保留现有变量，没有执行 Secret put/delete、密钥轮换、D1 迁移或付款操作。

## 最小线上验收

| 项目 | 实测 |
|---|---|
| 仓库实际 SEO smoke | 通过；Pricing 正文 698 词；公开页、FAQ 对齐、规范地址、301、robots/sitemap 与图片 noindex 均按现有脚本检查 |
| 教程 | `/nano-banana-3-antigravity` 返回 404，HTML 含 noindex |
| 教程入口 | About 没有教程链接，sitemap 没有教程 |
| Sitemap | 200，9 个公开页面，不含旧 `/face-swap` |
| 发布产物 | 线上 `/BUILD_ID` 与本次本地构建相同 |
| Webhook 无签名请求 | 400，`Missing signature` |
| Webhook 错误签名请求 | 400，`Invalid signature` |

Webhook 探针均在写入账务数据之前被拒绝，没有发送有效付款事件。四种 key 模式、幂等与失败重试复用发布准备阶段的本地验收证据，不能把本轮拒绝路径检查称为生产付款闭环验收。

初次线上检查发生 TLS `ECONNRESET`；运行相同仓库 smoke、仅对传输错误做有限重试后通过，成功轮记录 1 次传输重试，未修改检查断言。未将传输错误当作 HTTP 验收通过。

## 执行限制与保留事项

- 本次真实付款、退款、收费模型调用、密钥轮换、有效 Stripe 事件发送均为 0。
- 没有重测 Google 登录、真实出图、积分消耗或新生成结果下载。
- OpenNext 包装命令遇到本机 registry 写权限和网络错误；缓存步骤确认无需填充后，最终使用构建产物直接执行标准 Wrangler 部署并成功。没有修改产品代码或系统 DNS。
- 其他依赖告警、换脸商用授权及教程成功出图验收仍按既有台账处理。
- 本报告仅归档上述发布提交的生产验收证据；报告归档不触发重新部署，原有运营改动和历史素材不纳入本次提交。

结构化证据：`docs/P0_PRODUCTION_ACCEPTANCE_2026-12-27.json`。
