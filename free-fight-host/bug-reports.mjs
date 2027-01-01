import {readBody, readRequestBytes, requireValid} from '../free-fight-game.mjs';

const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reportReceipt = /^[0-9a-f]{64}$/;
const reportModes = ['', 'npc', 'online', 'mission'];
const reportPageSize = 20;
const reportHour = 60 * 60 * 1000;
const screenshotLimit = 1_500_000;
const screenshotTypes = ['image/png', 'image/jpeg', 'image/webp'];
const reportStatusFields = 'handling_status AS status, response_text AS response, status_revision AS revision, responded_at AS respondedAt';

async function receiptHash(receipt) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(receipt));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readReportForm(request) {
  const type = request.headers.get('Content-Type');
  if (type?.split(';')[0].trim().toLowerCase() !== 'multipart/form-data') return readBody(request);
  const body = await readRequestBytes(request, screenshotLimit + 16_384);
  try {
    const form = await new Response(body, {headers:{'Content-Type':type}}).formData();
    return Object.fromEntries(form);
  } catch {
    requireValid(false, '添付の送信データを読み取れませんでした。');
  }
}

function screenshotType(bytes) {
  const tag = (at, end) => String.fromCharCode(...bytes.subarray(at, end));
  if (bytes.length >= 33 && bytes[0] === 137 && tag(1, 8) === 'PNG\r\n\x1a\n' && tag(12, 16) === 'IHDR') return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
    bytes.at(-2) === 255 && bytes.at(-1) === 217) return 'image/jpeg';
  if (bytes.length >= 20 && tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(tag(12, 16))) return 'image/webp';
}

async function reportScreenshot(file) {
  if (file === undefined) return {type:null, bytes:null};
  requireValid(file instanceof Blob && file.size > 0, '添付するスクリーンショットを選び直してください。');
  requireValid(file.size <= screenshotLimit, 'スクリーンショットは1.5MB以下で送信してください。', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = screenshotType(bytes);
  requireValid(type && (file.type === type || file.type === 'application/octet-stream'), 'PNG・JPEG・WebPの画像を添付してください。', 415);
  return {type, bytes};
}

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
  const data = await readReportForm(request);
  const {id, mode = '', receipt} = data;
  const title = reportText(data.title, 100), description = reportText(data.description, 1500);
  const expected = reportText(data.expected, 600), page = reportText(data.page, 1200), phase = reportText(data.phase, 80);
  requireValid(typeof id === 'string' && reportId.test(id) && title && description && reportModes.includes(mode) &&
    /^\/(?!\/)[^?#\\\s]*$/.test(page), '件名、不具合の内容、発生ページを確認してください。');
  requireValid(receipt === undefined || typeof receipt === 'string' && reportReceipt.test(receipt), '報告の控えが無効です。');
  const hash = receipt === undefined ? null : await receiptHash(receipt);
  const screenshot = await reportScreenshot(data.screenshot);
  const time = Date.now();
  const rateKey = await reportRateKey(request, secret, time);
  const saved = await db.prepare(`INSERT INTO bug_reports
    (id, received_at, origin, page, mode, phase, title, description, expected, rate_key, screenshot_type, screenshot, receipt_hash)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT count(*) FROM bug_reports WHERE rate_key = ?) < 8
    ON CONFLICT(id) DO NOTHING`).bind(id, time, origin, page, mode, phase, title, description, expected,
    rateKey, screenshot.type, screenshot.bytes, hash, rateKey).run();
  if (!saved.meta.changes) {
    const prior = await db.prepare('SELECT receipt_hash FROM bug_reports WHERE id = ?').bind(id).first();
    requireValid(prior, '短時間に報告が続いています。時間をおいて再送してください。', 429);
    requireValid(prior.receipt_hash === hash, '報告を送信し直してください。', 409);
  }
  return Response.json({received:true, trackable:hash !== null}, {status:201, headers:{'Cache-Control':'no-store'}});
}

export async function readBugReports(url, db) {
  const beforeTime = Number(url.searchParams.get('beforeTime') ?? Number.MAX_SAFE_INTEGER);
  const beforeId = url.searchParams.get('beforeId') ?? '~';
  requireValid(Number.isSafeInteger(beforeTime) && beforeTime > 0 && (beforeId === '~' || reportId.test(beforeId)),
    '不具合報告のページ指定が不正です。');
  const {results} = await db.prepare(`SELECT id, received_at AS receivedAt, origin, page, mode, phase, title, description, expected,
    screenshot_type IS NOT NULL AS hasScreenshot, receipt_hash IS NOT NULL AS trackable, ${reportStatusFields}
    FROM bug_reports WHERE (received_at, id) < (?, ?) ORDER BY received_at DESC, id DESC LIMIT ?`)
    .bind(beforeTime, beforeId, reportPageSize + 1).all();
  const reports = results.slice(0, reportPageSize), last = reports.at(-1);
  return {reports, next:results.length > reports.length ? {time:last.receivedAt, id:last.id} : null};
}

export async function readBugReportUpdates(request, db) {
  requireValid(request.method === 'POST', '使えない操作です。', 405);
  const {receipts} = await readBody(request, 4096);
  requireValid(Array.isArray(receipts) && receipts.length > 0 && receipts.length <= 25 &&
    receipts.every(entry => typeof entry?.id === 'string' && reportId.test(entry.id) &&
      typeof entry.receipt === 'string' && reportReceipt.test(entry.receipt)), '報告の控えが無効です。');
  const keys = await Promise.all(receipts.map(async ({id, receipt}) => [id, await receiptHash(receipt)]));
  const pairs = keys.map(() => '(?, ?)').join(', ');
  const {results} = await db.prepare(`SELECT id, title, received_at AS receivedAt, ${reportStatusFields}
    FROM bug_reports WHERE (id, receipt_hash) IN (VALUES ${pairs})`).bind(...keys.flat()).all();
  return Response.json({reports:results}, {headers:{'Cache-Control':'private, no-store'}});
}

export async function updateBugReport(request, db, id) {
  requireValid(reportId.test(id), '報告が見つかりません。', 404);
  const {status, revision, response} = await readBody(request, 8192);
  requireValid(status === 'open' || status === 'resolved', '対応状況を選択してください。');
  requireValid(Number.isSafeInteger(revision) && revision >= 0, '受信箱を更新してからやり直してください。');
  requireValid(typeof response === 'string', '返信を確認してください。');
  const text = reportText(response, 1000);
  requireValid(status === 'open' || text, '対応済みにする場合は対応内容を入力してください。');

  const updated = await db.prepare(`UPDATE bug_reports SET handling_status = ?, response_text = ?, responded_at = ?,
    status_revision = status_revision + 1 WHERE id = ? AND status_revision = ?
    AND (handling_status <> ? OR response_text <> ?) RETURNING ${reportStatusFields}`)
    .bind(status, text, Date.now(), id, revision, status, text).first();
  if (updated) return updated;
  const current = await db.prepare(`SELECT ${reportStatusFields} FROM bug_reports WHERE id = ?`).bind(id).first();
  requireValid(current, '報告が見つかりません。', 404);
  requireValid(current.status === status && current.response === text, '別の画面で更新されました。受信箱を更新してやり直してください。', 409);
  return current;
}

export async function readReportScreenshot(db, id) {
  requireValid(reportId.test(id), '添付画像が見つかりません。', 404);
  const row = await db.prepare('SELECT screenshot, screenshot_type AS type FROM bug_reports WHERE id = ?').bind(id).first();
  requireValid(row?.screenshot && screenshotTypes.includes(row.type), '添付画像が見つかりません。', 404);
  return new Response(Uint8Array.from(row.screenshot), {headers:{
    'Content-Type':row.type, 'Cache-Control':'private, no-store', 'Cross-Origin-Resource-Policy':'same-origin',
    'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex, nofollow'
  }});
}
