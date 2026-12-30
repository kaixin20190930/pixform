import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

// Only fixed read queries. Never include Wrangler output, command arguments or emails in reports.
function query(database, config, sql) {
  try {
    const output = execFileSync('node_modules/.bin/wrangler', [
      'd1', 'execute', database, '--profile', 'pixform-ops', '--config', config, '--remote', '--json', '--command', sql,
    ], { encoding: 'utf8', timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_LOG_SANITIZE: 'true', WRANGLER_SEND_METRICS: 'false',
        WRANGLER_LOG_PATH: path.resolve('.cache/operations/wrangler') } });
    const [result] = JSON.parse(output);
    if (result?.success && Array.isArray(result.results)) return result.results;
  } catch { /* Wrangler errors may contain the full SQL. */ }
  throw new Error(`无法读取 ${database} 生产 D1，请检查 Wrangler 的 pixform-ops 配置、续期和 D1 权限`);
}

export function backlinks(config) {
  const file = path.join(config.sharedBacklinksRoot, 'apps/backlink-workbench/wrangler.jsonc');
  const records = query('backlink-workbench', file, `
    SELECT p.id, r.domain AS platform, p.state, p.disposition, p.submitted_at, t.url AS target,
      CASE WHEN p.state IN ('published','surviving') THEN p.public_url END AS public_url,
      e.http_status, e.rel, e.exact_target, e.indexable, e.captured_at
    FROM products b
    LEFT JOIN placements p ON p.workspace_id=b.workspace_id AND p.product_id=b.id
    LEFT JOIN resources r ON r.workspace_id=p.workspace_id AND r.id=p.resource_id
    LEFT JOIN targets t ON t.workspace_id=p.workspace_id AND t.id=p.target_id
    LEFT JOIN evidence e ON e.workspace_id=p.workspace_id AND e.id=(
      SELECT id FROM evidence WHERE workspace_id=p.workspace_id AND placement_id=p.id
      ORDER BY captured_at DESC,id DESC LIMIT 1)
    WHERE b.workspace_id='me' AND b.domain='pixform.ai'
    ORDER BY p.updated_at DESC`);
  if (!records.length) throw new Error('LinkOps 未找到 Pixform 产品');
  const all = records.filter(r => r.id);
  const published = all.filter(r => ['published','surviving'].includes(r.state));
  const pending = all.filter(r => r.state === 'submitted' && r.disposition === 'open');
  const qualified = published.filter(r => r.platform && r.public_url && r.target === config.backlinks.priorityPages[0]
    && r.http_status === 200 && r.rel === 'dofollow' && r.exact_target === 1 && r.indexable === 1);
  return { counts: { published: published.length, pending: pending.length,
    qualifiedDomains: new Set(qualified.map(r => r.platform)).size },
    states: Object.fromEntries(Object.entries(Object.groupBy(all, r => r.state + '/' + r.disposition))
      .map(([key, rows]) => [key, rows.length])), attempts: [...published, ...pending] };
}

export function business(endExclusive = new Date().toISOString().slice(0, 10)) {
  const local = '.env.ops.local';
  const emails = (process.env.PIXFORM_TEAM_EMAILS ??
    (fs.existsSync(local) ? parseEnv(fs.readFileSync(local, 'utf8')).PIXFORM_TEAM_EMAILS : '') ?? '')
    .split(',').map(s => s.trim().toLowerCase());
  if (emails.some(s => !/^[a-z0-9._+-]+@[a-z0-9.-]+$/.test(s)))
    throw new Error('请在 .env.ops.local 配置 PIXFORM_TEAM_EMAILS（逗号分隔）');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endExclusive)) throw new Error('无效截止日');
  const windows = query('pixform', 'wrangler.jsonc', `
    WITH periods(label,lo,hi) AS (VALUES ('week',-7,0),('recent',-28,0),('prior',-56,-28)),
    windows AS (
      SELECT label, (unixepoch('${endExclusive}')+lo*86400)*1000 AS start,
        (unixepoch('${endExclusive}')+hi*86400)*1000 AS stop FROM periods
    ), users AS (
      SELECT id, unixepoch(createdAt)*1000 AS joined,
        lower(trim(email)) IN (${emails.map(s => `'${s}'`).join(',')}) AS team FROM user
    ), cohort AS (
      SELECT w.label, u.id, u.team, u.joined+86400000<=w.stop AS mature1,
        u.joined+604800000<=w.stop AS mature7,
        EXISTS(SELECT 1 FROM credit_grants g WHERE g.user_id=u.id AND g.source='signup'
          AND g.created_at<w.stop AND g.credits>0) AS granted,
        count(r.job_id) AS submitted,
        count(*) FILTER (WHERE r.state='captured' AND r.resolved_at<u.joined+86400000) AS day1,
        count(*) FILTER (WHERE r.state='captured' AND r.resolved_at<u.joined+604800000) AS week1
      FROM windows w JOIN users u ON u.joined>=w.start AND u.joined<w.stop
      LEFT JOIN credit_reservations r ON r.user_id=u.id AND r.created_at>=u.joined AND r.created_at<w.stop
      GROUP BY w.label,u.id
    ), jobs AS (
      SELECT w.label, r.state, u.team FROM windows w JOIN credit_reservations r
        ON r.created_at>=w.start AND r.created_at<w.stop LEFT JOIN users u ON u.id=r.user_id
    )
    SELECT w.label, date(start/1000,'unixepoch') AS start, date(stop/1000-1,'unixepoch') AS end,
      (SELECT count(*) FROM users WHERE joined IS NULL) AS invalidDates,
      count(c.id) AS allSignups, count(*) FILTER (WHERE c.team=0) AS signups,
      count(*) FILTER (WHERE c.team=0 AND granted) AS grants,
      count(*) FILTER (WHERE c.team=0 AND submitted>0) AS submitters,
      count(*) FILTER (WHERE c.team=0 AND mature1) AS mature24h,
      count(*) FILTER (WHERE c.team=0 AND mature1 AND day1>0) AS success24h,
      count(*) FILTER (WHERE c.team=0 AND mature7) AS mature7d,
      count(*) FILTER (WHERE c.team=0 AND mature7 AND week1>=2) AS repeat7d,
      (SELECT count(*) FROM jobs WHERE label=w.label AND team=0) AS reservations,
      (SELECT count(*) FROM jobs WHERE label=w.label AND team=0 AND state='captured') AS captured,
      (SELECT count(*) FROM jobs WHERE label=w.label AND team=0 AND state='released') AS released,
      (SELECT count(*) FROM jobs WHERE label=w.label AND team=1) AS teamReservations,
      (SELECT count(*) FROM jobs WHERE label=w.label AND team IS NULL) AS unattributed,
      (SELECT count(*) FROM billing_orders WHERE created_at>=w.start AND created_at<w.stop) AS orders,
      (SELECT count(*) FROM billing_orders WHERE paid_at>=w.start AND paid_at<w.stop) AS payments
    FROM windows w LEFT JOIN cohort c ON c.label=w.label GROUP BY w.label`);
  if (windows.length !== 3 || windows.some(w => w.invalidDates)) throw new Error('统计窗口缺失或注册时间无法解析');
  return { timezone: 'UTC', windows };
}
