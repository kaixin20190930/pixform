import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { backlinks, business } from './operations-metrics.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const config = read('operations/config.json');
const materials = read('operations/materials.json');
const queue = read('operations/social-queue.json');
const output = path.join(root, '.cache/operations');
const eventsFile = path.join(output, 'social-events.jsonl');
const events = () => fs.existsSync(eventsFile)
  ? fs.readFileSync(eventsFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
const escape = (value) => String(value ?? '未核实').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone,
  year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function readSource(source, get) {
  try { return { source, available: true, ...get() }; }
  catch (error) { return { source, available: false, error: error.message }; }
}

function socialDispatch() {
  const cwd = config.coordinationRoot;
  const file = (name) => JSON.parse(fs.readFileSync(path.resolve(cwd, name), 'utf8'));
  const { activeJobs, lastCompleted } = file('coordination/ACTIVE_JOBS.json');
  const gate = file('coordination/control.browser.json');
  const jobs = activeJobs.filter(j => j.beneficiary === 'pixform' && j.platform === 'reddit.com');
  if (!jobs.length) {
    const last = lastCompleted?.beneficiary === 'pixform' && lastCompleted.platform === 'reddit.com'
      ? file(lastCompleted.result) : null;
    return { status: activeJobs.length || gate.enabled !== true || gate.allowed_product !== null
      ? '等待共享排班' : '暂无派单，代管前须核实共享锁与历史', taskId: null,
      lastResult: last && { taskId: last.taskId, status: last.status, reason: last.reason, at: lastCompleted.completedAt } };
  }
  if (jobs.length !== 1) throw new Error('社媒卡不唯一，请总控确认');
  const job = jobs[0];
  const card = file(job.card);
  const owner = card.executor === 'social_media' ? 'controller' : config.social.idleDelegation.thread;
  if (!['social_media', 'pixform'].includes(card.executor) || job.executor !== card.executor || card.delegatedBy !== owner ||
      card.beneficiary !== 'pixform' || card.platform.id !== 'reddit.com' ||
      card.taskId !== (job.jobId ?? job.taskId)) throw new Error('当前卡与 Pixform Reddit 派单不匹配');
  const details = { taskId: card.taskId, action: card.action, card: job.card };
  if (fs.existsSync(path.resolve(cwd, card.receiptPath))) return { ...details, status: '已有回执，禁止重跑' };
  const check = JSON.parse(execFileSync('python3', ['-B', 'coordination/task_cards.py', 'check', job.card],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  let status = '等待总控核实';
  if (check.active_claims?.length) status = '执行方已占用，等待回执';
  else if (gate.enabled !== true || gate.allowed_product !== 'pixform') status = '等待共享浏览器排班';
  else if (check.decision === 'verify_only_no_submission') status = '只读核验待认领';
  else if (check.decision === 'asset_preflight_required_check_asset_and_claim') status = '待执行方核验发布条件并认领';
  return { ...details, status, decision: check.decision };
}

function record(file) {
  if (!file) throw new Error('用法：npm run ops:record -- /absolute/path/event.json');
  const event = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const key of ['id', 'at', 'status', 'platform', 'account', 'evidence', 'note']) {
    if (typeof event[key] !== 'string' || !event[key].trim()) throw new Error(`缺少 ${key}`);
  }
  if (!/^[\w.-]+$/.test(event.id)) throw new Error('事件 ID 只允许字母数字、下划线、点或连字符');
  if (!['draft', 'blocked', 'pending', 'unknown', 'published', 'removed'].includes(event.status)) throw new Error('未知状态');
  if (!Number.isFinite(Date.parse(event.at)) || Date.parse(event.at) > Date.now() + 60000) throw new Error('实际时间无效或在未来');
  if (events().some((x) => x.id === event.id)) throw new Error('重复事件 ID，不重复追加');
  if (!fs.existsSync(path.resolve(root, event.evidence)) && !/^https:\/\//.test(event.evidence)) throw new Error('证据必须是已有文件或 HTTPS 来源');
  if (event.status === 'published' && (event.publicVerified !== true || !/^https:\/\//.test(event.url ?? ''))) throw new Error('published 需要公开直链及独立核验；否则使用 pending/unknown');
  fs.mkdirSync(output, { recursive: true });
  fs.appendFileSync(eventsFile, `${JSON.stringify(event)}\n`, { mode: 0o600 });
  console.log(`已记录 ${event.id}：${event.status}；这是本地索引，不替代统一协调回执。`);
}

function refresh() {
  fs.mkdirSync(path.join(output, 'runs'), { recursive: true });
  const snapshot = { capturedAt: new Date().toISOString(), day,
    backlinks: readSource(config.backlinks.source, () => backlinks(config)),
    business: readSource('Pixform / production D1', business),
    dispatch: readSource('coordination/ACTIVE_JOBS.json', socialDispatch), socialEvents: events() };
  fs.writeFileSync(path.join(output, 'snapshot.json'), JSON.stringify(snapshot, null, 2));
  if (snapshot.backlinks.available && snapshot.business.available) {
    fs.writeFileSync(path.join(output, 'last-success.json'), JSON.stringify({
      capturedAt: snapshot.capturedAt, backlinks: snapshot.backlinks.counts, business: snapshot.business.windows,
    }, null, 2));
  }
  const rows = (items) => items.map((cells) => `<tr>${cells.map((c) => `<td>${escape(c)}</td>`).join('')}</tr>`).join('');
  const list = (items) => `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;
  const { backlinks: b, business: m, dispatch: d } = snapshot;
  const unavailable = (data) => `<p class="warning">不可用 · ${escape(data.error)}</p>`;
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pixform 运营看板</title><style>body{font:16px/1.65 system-ui;max-width:1100px;margin:32px auto;padding:0 24px;color:#172033;background:#f8fafc}section{background:white;border:1px solid #dce3ed;border-radius:12px;padding:24px;margin:20px 0}h1,h2{line-height:1.3}table{border-collapse:collapse;width:100%;font-size:14px}td,th{text-align:left;padding:9px;border-bottom:1px solid #e5e7eb;vertical-align:top}code{background:#eef2ff;padding:3px 5px}small{color:#526076}li{margin:8px 0}.warning{color:#9f3610}a{color:#244acf}</style>
  <h1>Pixform 运营看板</h1><p>外链沿用共享账本 · 社媒以有效帮助和公开证据验收</p><small>快照 ${escape(snapshot.capturedAt)} · 本地文件，不对外部署</small>
  <section><h2>执行节奏</h2><p>08:55 原外链总控（仅总控分发和验收；产品线程只读，不独立申请）<br>09:15 原 SEO 健康任务<br>11:30 Pixform 运营检查与社媒；周五在同一次运行复盘</p><p>授权：${escape(config.authorization)}</p><p>前两周截至 11/30 不主动附产品链接；12/01 起仍须版规允许和关系披露。当前个人主页投稿存在已知阻塞，不重复尝试。</p></section>
  <section><h2>LinkOps 生产账本</h2>${b.available ? `
  <p>公开记录 ${b.counts.published} 条 · 开放待审 ${b.counts.pending} 条 · 合格多人换脸来源域 ${b.counts.qualifiedDomains} 个</p>
  <p>按账本最新证据筛选 HTTP 200、可索引、dofollow、精确目标并按来源域去重。缺证不计入，未核实 Google 收录。</p>
  <table><tr><th>平台</th><th>状态</th><th>目标页</th><th>提交时间</th><th>rel</th><th>可索引</th><th>精确</th><th>证据时间</th></tr>${rows(b.attempts.map(a => [a.platform,a.state,a.target,a.submitted_at,a.rel,a.indexable,a.exact_target,a.captured_at]))}</table>
  <details><summary>全部状态，含历史</summary><table>${rows(Object.entries(b.states))}</table></details>` : unavailable(b)}</section>
  <section><h2>经营数据 · UTC 完整自然日</h2>${m.available ? `
  <table><tr><th>日期</th><th>全部注册</th><th>非团队注册</th><th>获赠</th><th>提交</th><th>24h 成功/满期</th><th>7天复用/满期</th><th>预留/扣费/返还</th><th>团队预留</th><th>归属未知</th><th>全站建单/付款</th></tr>
  ${rows(m.windows.map(w => [w.start+' 至 '+w.end,w.allSignups,w.signups,w.grants,w.submitters,
    w.success24h+'/'+w.mature24h,w.repeat7d+'/'+w.mature7d,[w.reservations,w.captured,w.released].join('/'),
    w.teamReservations,w.unattributed,w.orders+'/'+w.payments]))}</table>
  <p>获赠和提交按新注册非团队人数计算。成功按实际扣费时间，复用指注册后 7 天内至少成功两次。未满观察期不计分母。预留按期内全体非团队任务及当前结算状态统计，建单与付款各按发生时间计数。</p>` : unavailable(m)}</section>
  <section><h2>Reddit 共享任务</h2>${d.available ? `<p>${escape(d.status)} · ${escape(d.taskId ?? '暂无当前卡')}</p>` : unavailable(d)}
  ${d.lastResult ? `<p>上次核验 ${escape(d.lastResult.at)} · ${escape(d.lastResult.status)} · ${escape(d.lastResult.reason)}</p>` : ''}
  <p>只显示协调状态。执行方须核验身份、全账号配额、社区规则和实际占用。</p></section>
  <section><h2>准确产品材料</h2><p>${escape(materials.shortDescription)}</p><table><tr><th>工具</th><th>积分</th><th>能力边界</th></tr>${rows(materials.tools.map((t) => [t.name, t.credits ?? `${t.creditsPerFace}/脸`, t.limit]))}</table><p>10 credits 一次性，需 Google 登录；Pro $9/月 300 credits。换脸模型商用授权仍待确认。</p></section>
  <section><h2>社媒选题队列</h2><p>${escape(queue.note)}</p><table><tr><th>选题</th><th>所需素材</th><th>状态</th></tr>${rows(queue.topics.map((t) => [t.angle, t.asset, t.status]))}</table><p>研究入口均待当天版规核实：${queue.researchEntrypoints.map((x) => escape(x.url)).join(' · ')}</p></section>
  <section><h2>本地社媒事件</h2><p>以下只索引本地已记录事件；空表表示本地尚未建档，不代表外部历史为零。</p><table><tr><th>时间</th><th>平台 / ID</th><th>状态</th><th>结果</th></tr>${rows(snapshot.socialEvents.map((x) => [x.at, `${x.platform} / ${x.id}`, x.status, x.note]))}</table></section>
  <section><h2>操作手册与验收</h2>${list(config.runbook)}<h3>社媒边界</h3>${list(config.social.rules)}<h3>材料禁止口径</h3>${list(materials.avoid)}<p>更新看板：<code>npm run ops:refresh</code><br>材料与政策：operations/config.json、materials.json、social-queue.json<br>执行日志：.cache/operations/runs/；事件索引：.cache/operations/social-events.jsonl</p></section></html>`;
  fs.writeFileSync(path.join(output, 'index.html'), html);
  console.log(JSON.stringify({ day, backlinks: b.available ? b.counts : b.error,
    business: m.available ? m.windows : m.error, dispatch: d.available ? d.status : d.error,
    dashboard: path.join(output, 'index.html'), socialEventsRecordedLocally: snapshot.socialEvents.length }, null, 2));
  if (!b.available || !m.available || !d.available) process.exitCode = 1;
}

try {
  const command = process.argv[2] ?? 'refresh';
  if (command === 'refresh') refresh();
  else if (command === 'record') record(process.argv[3]);
  else throw new Error('只支持 refresh 或 record；此脚本不会联网发布，也不写共享外链库。');
} catch (error) { console.error(error.message); process.exitCode = 1; }
