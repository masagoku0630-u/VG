import {readBody, requireValid} from '../free-fight-game.mjs';

const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reportModes = ['', 'npc', 'online', 'mission'];
const reportPageSize = 20;
const reportHour = 60 * 60 * 1000;

function reportText(value, limit) {
  const content = typeof value === 'string' ? value.trim() : '';
  requireValid(content.length <= limit && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(content),
    '入力内容の長さと文字を確認してください。');
  return content;
}

async function reportRateKey(request, secret, time) {
  const hour = Math.floor(time / reportHour);
  const address = request.headers.get('CF-Connecting-IP');
  if (!address) return String(hour);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode('bug-report:' + hour + ':' + address));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function submitBugReport(request, db, origin, secret) {
  requireValid(request.method === 'POST', '使えない操作です。', 405);
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(secret || ''), '報告の受付を準備中です。', 503);
  const data = await readBody(request);
  const {id, mode = ''} = data;
  const title = reportText(data.title, 100), description = reportText(data.description, 1500);
  const expected = reportText(data.expected, 600), page = reportText(data.page, 1200), phase = reportText(data.phase, 80);
  requireValid(typeof id === 'string' && reportId.test(id) && title && description && reportModes.includes(mode) &&
    /^\/(?!\/)[^?#\\\s]*$/.test(page), '件名、不具合の内容、発生ページを確認してください。');
  const time = Date.now();
  const rateKey = await reportRateKey(request, secret, time);
  const saved = await db.prepare(`INSERT INTO bug_reports (id, received_at, origin, page, mode, phase, title, description, expected, rate_key)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT count(*) FROM bug_reports WHERE rate_key = ?) < 8
    ON CONFLICT(id) DO NOTHING`).bind(id, time, origin, page, mode, phase, title, description, expected, rateKey, rateKey).run();
  if (!saved.meta.changes) {
    const prior = await db.prepare('SELECT 1 FROM bug_reports WHERE id = ?').bind(id).first();
    requireValid(prior, '短時間に報告が続いています。時間をおいて再送してください。', 429);
  }
  return Response.json({received:true}, {status:201, headers:{'Cache-Control':'no-store'}});
}

export async function readBugReports(url, db) {
  const beforeTime = Number(url.searchParams.get('beforeTime') ?? Number.MAX_SAFE_INTEGER);
  const beforeId = url.searchParams.get('beforeId') ?? '~';
  requireValid(Number.isSafeInteger(beforeTime) && beforeTime > 0 && (beforeId === '~' || reportId.test(beforeId)),
    '不具合報告のページ指定が不正です。');
  const {results} = await db.prepare(`SELECT id, received_at AS receivedAt, origin, page, mode, phase, title, description, expected
    FROM bug_reports WHERE (received_at, id) < (?, ?) ORDER BY received_at DESC, id DESC LIMIT ?`)
    .bind(beforeTime, beforeId, reportPageSize + 1).all();
  const reports = results.slice(0, reportPageSize), last = reports.at(-1);
  return {reports, next:results.length > reports.length ? {time:last.receivedAt, id:last.id} : null};
}
