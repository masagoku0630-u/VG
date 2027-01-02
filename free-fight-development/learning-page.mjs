import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {finishEdgeReview, startEdgeReview} from './edge-bug-repair.mjs';
import {readBody, requireValid} from '../free-fight-game.mjs';
import {readRepairCheck, readRepairPatch, readRepairQueue, readRepairState, repairApprovalDraft, repairReportId, saveRepairQueue} from './bug-repair-store.mjs';

const pathBase = '/登録・開発/learning-history';
const reportPath = '/登録・開発/bug-reports';
const abilityReviewPage = '/登録・開発/ability-review.html';
const abilityReviewDir = '/登録・開発/ability-review/';
const reportScreenshotPath = reportPath + '/screenshot/';
const reportStatusPath = reportPath + '/status/';
const reportRepairPath = reportPath + '/repair/';
const edgeRepairPath = reportRepairPath + 'edge/';
const repairApprovalPath = reportRepairPath + 'approve/';
const reportIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const indexPath = '/登録・開発/index.html';
const serverStatusPath = '/登録・開発/server-status';
const privateSources = '/free-fight-development/';
const remoteApi = 'https://vg-free-fight-server.classicaloes64.chatgpt.site/free-fight-api/';
const files = new Map([
  ['/view.js', ['learning-view.mjs', 'text/javascript']],
  ['/judgments.js', ['learning-judgments.mjs', 'text/javascript']],
  ['/style.css', ['learning.css', 'text/css']]
]);
const document = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>NPCの学習データ | 登録・開発</title>
  <link rel="stylesheet" href="../admin.css">
  <link rel="stylesheet" href="learning-history/style.css">
</head>
<body>
  <main id="learning-page">
    <a href="index.html">登録・開発トップに戻る</a>
    <h1>NPCの学習データ</h1>
    <div class="learning-actions" role="group" aria-label="履歴の保存先">
      <button type="button" id="learning-public" aria-pressed="true">公開サイト</button>
      <button type="button" id="learning-local" aria-pressed="false">ローカル</button>
    </div>
    <p id="learning-stats" role="status">公開サイトの学習履歴を読み込み中…</p>
    <section id="learning-history-panel" aria-labelledby="learning-history-title">
      <h2 id="learning-history-title">フリーファイトの学習履歴</h2>
      <p id="learning-empty" hidden>NPC・オンライン対戦の記録がまだありません。</p>
      <ol id="learning-history" role="list"></ol>
      <button type="button" id="learning-older" hidden>過去の公開対戦を表示</button>
    </section>
    <section id="learning-review" aria-labelledby="learning-review-title" hidden>
      <button type="button" id="learning-back">学習履歴に戻る</button>
      <h2 id="learning-review-title">判断とNPCへの反映</h2>
      <p id="learning-review-match"></p>
      <p id="learning-review-rules"></p>
      <p id="learning-review-shared" hidden></p>
      <ol id="learning-judgments" role="list"></ol>
      <button type="button" id="learning-more" hidden>さらに表示</button>
    </section>
    <p id="learning-message" role="status"></p>
    <div class="learning-actions" id="learning-local-actions" hidden>
      <button type="button" id="learning-export">JSONを書き出す</button>
      <button type="button" id="learning-import">JSONを読み込む</button>
      <input type="file" accept=".json,application/json" hidden>
    </div>
  </main>
  <script src="../assets/card-catalog.js" data-card-folder="../VGカードリスト/"></script>
  <script src="../VGミッションファイト/mission-data.js"></script>
  <script src="../VGミッションファイト/mission-learning.js?v=public-archive"></script>
  <script src="../VGミッションファイト/free-fight-connection.js"></script>
  <script src="learning-history/judgments.js"></script>
  <script src="learning-history/view.js"></script>
</body>
</html>`;
const reportsDocument = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>不具合報告 | 登録・開発</title>
  <link rel="stylesheet" href="../admin.css">
  <link rel="stylesheet" href="bug-reports/style.css?v=batch">
</head>
<body>
  <main class="bug-inbox">
    <a href="index.html">登録・開発トップに戻る</a>
    <div class="bug-inbox-heading"><h1>不具合報告</h1><button id="bug-refresh" type="button">更新</button></div>
    <p id="bug-status" role="status">報告を読み込み中…</p>
    <section class="bug-edge-check" aria-label="Edge内蔵AIの定期調査">
      <form id="bug-edge-settings">
        <label>能力の不具合報告 <input name="bugs" type="number" min="0" max="100" step="1" value="20"> 件</label>
        <label>未処理のカード能力 <input name="abilities" type="number" min="0" max="100" step="1" value="20"> 件</label>
        <button type="submit">件数を保存</button>
      </form>
      <p>Edgeでこの受信箱を開いている間、12時間ごとに実行します。0件にするとその項目を休止します。</p>
      <button id="bug-edge-run" type="button">Edge内蔵AIで今すぐ巡回</button>
      <p id="bug-edge-status" role="status">Edge内蔵AIを確認しています…</p>
      <p id="bug-edge-load"></p>
      <a href="ability-review.html">未処理能力の結果は「カード能力の検査」へ</a>
    </section>
    <p id="bug-repair-check" class="bug-response-note" hidden></p>
    <ul id="bug-list" aria-label="受信した不具合報告"></ul>
    <button id="bug-more" type="button" hidden>さらに読み込む</button>
  </main>
  <script src="bug-reports/view.js?v=approval"></script>
  <script src="../assets/card-catalog.js" data-card-folder="../VGカードリスト/"></script>
  <script src="../VGミッションファイト/ability-vocabulary-data.js"></script>
  <script src="../VGミッションファイト/ability-vocabulary.js"></script>
  <script src="../VGミッションファイト/ability-blocks.js?v=batch"></script>
  <script src="../VGミッションファイト/mission-text-compiler.js"></script>
  <script src="../VGミッションファイト/ability-ai-examples.js"></script>
  <script src="bug-reports/edge-abilities.js?v=examples"></script>
  <script src="bug-reports/edge-review.js?v=audit"></script>
</body>
</html>`;

function loopbackRequest(request, listenHost) {
  return ['127.0.0.1', '::1', 'localhost', '[::1]'].includes(listenHost) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress) &&
    /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(request.headers.host || '');
}

function send(request, response, content, mime, headers = {}) {
  response.writeHead(200, {
    'Content-Type':Buffer.isBuffer(content) ? mime : mime + '; charset=utf-8',
    'Content-Length':Buffer.byteLength(content),
    'Cache-Control':'no-store',
    'Cross-Origin-Resource-Policy':'same-origin',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'SAMEORIGIN',
    'X-Robots-Tag':'noindex, nofollow',
    ...headers
  });
  response.end(request.method === 'HEAD' ? undefined : content);
  return true;
}

async function fetchPublicData(request, upstream, options = {}) {
  requireValid(!['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']), 'ページが見つかりません。', 404);
  return fetchDevelopmentData(upstream, options);
}

async function fetchDevelopmentData(upstream, options = {}) {
  const token = (process.env.VG_LEARNING_HISTORY_TOKEN ||
    await readFile(join(homedir(), '.vg', 'learning-history-token'), 'utf8').catch(() => '')).trim();
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(token), '公開サイトの開発者認証を設定してください。', 503);
  return fetch(upstream, {
    ...options, headers:{...options.headers, Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(8000)
  }).catch(() => null);
}

export function startBugRepairSync() {
  let running = false;
  async function sync() {
    if (running) return;
    running = true;
    try {
      const upstream = new URL('bug-reports', remoteApi);
      const reports = [];
      for (;;) {
        const result = await fetchDevelopmentData(upstream);
        if (!result?.ok) return;
        const page = await result.json();
        if (!Array.isArray(page.reports)) return;
        for (const {id, title, description, expected, page:location, mode, phase, status, receivedAt, hasScreenshot} of page.reports) {
          if (status === 'open' && repairReportId.test(id)) reports.push({id, title, description, expected, page:location, mode, phase, receivedAt, hasScreenshot});
        }
        if (!page.next) break;
        upstream.searchParams.set('beforeTime', page.next.time);
        upstream.searchParams.set('beforeId', page.next.id);
      }
      await saveRepairQueue(reports.reverse());
    } catch (error) {
      console.warn('AI調査用の報告を同期できませんでした。', error.code || error.message);
    } finally { running = false; }
  }
  void sync();
  const timer = setInterval(sync, 5 * 60_000).unref();
  return () => clearInterval(timer);
}

async function readPublicData(request, response, endpoint, label) {
  const query = new URL(request.url, 'http://localhost').searchParams;
  const upstream = new URL(endpoint, remoteApi);
  for (const key of ['beforeTime', 'beforeId']) {
    if (query.has(key)) upstream.searchParams.set(key, query.get(key));
  }
  const result = await fetchPublicData(request, upstream);
  requireValid(result?.ok, '公開サイトの' + label + 'に接続できませんでした。', 502);
  if (endpoint === 'bug-reports') {
    const data = await result.json();
    await Promise.all(data.reports.map(async report => {
      const repair = await readRepairState(report.id).catch(() => undefined);
      if (repair) {
        report.repair = repair;
        report.approvalDraft = repairApprovalDraft(repair);
      }
    }));
    const [check, queue] = await Promise.all([
      readRepairCheck().catch(() => undefined), readRepairQueue().catch(() => undefined)
    ]);
    data.repairStatus = {lastCheck:check, syncedAt:queue?.syncedAt};
    return send(request, response, JSON.stringify(data), 'application/json');
  }
  return send(request, response, await result.text(), 'application/json');
}

async function readPublicScreenshot(request, response, id) {
  requireValid(reportIdPattern.test(id), '添付画像が見つかりません。', 404);
  const upstream = new URL('bug-reports/screenshot/' + id, remoteApi);
  const result = await fetchPublicData(request, upstream);
  requireValid(result?.status !== 404, '添付画像が見つかりません。', 404);
  const mime = result?.headers.get('Content-Type');
  requireValid(result?.ok && ['image/png', 'image/jpeg', 'image/webp'].includes(mime), '添付画像を読み込めませんでした。', 502);
  return send(request, response, Buffer.from(await result.arrayBuffer()), mime);
}

function requireLocalPost(request) {
  requireValid(request.method === 'POST', '使えない操作です。', 405);
  requireValid(request.headers.origin === 'http://' + request.headers.host &&
    !['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']), 'ページが見つかりません。', 404);
}

function readLocalPost(request) {
  return readBody(new Request('http://localhost/', {
    method:'POST', headers:request.headers, body:Readable.toWeb(request), duplex:'half'
  }), 8192);
}

async function sendPublicReportStatus(request, response, id, fields) {
  const result = await fetchPublicData(request, new URL('bug-reports/status/' + id, remoteApi), {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(fields)
  });
  const data = await result?.json().catch(() => null);
  requireValid(result?.ok && data, data?.message || '対応状況を保存できませんでした。',
    [400, 404, 409, 413].includes(result?.status) ? result.status : 502);
  return send(request, response, JSON.stringify(data), 'application/json');
}

async function updateReportStatus(request, response, id, approveRepair) {
  requireLocalPost(request);
  requireValid(reportIdPattern.test(id), '報告が見つかりません。', 404);
  const body = await readLocalPost(request);
  if (!approveRepair) return sendPublicReportStatus(request, response, id, body);
  requireValid(Number.isSafeInteger(body.revision) && body.revision >= 0, '受信箱を更新してやり直してください。');
  const draft = repairApprovalDraft(await readRepairState(id));
  requireValid(draft, '承認できる修正案が見つかりません。', 404);
  return sendPublicReportStatus(request, response, id, {...draft, revision:body.revision});
}

async function handleEdgeRepair(request, response, route) {
  requireLocalPost(request);
  if (route === 'next') {
    const options = await readLocalPost(request);
    return send(request, response, JSON.stringify(await startEdgeReview(options.abilitiesOnly === true)), 'application/json');
  }
  requireValid(repairReportId.test(route), '調査対象が見つかりません。', 404);
  const outcome = await readLocalPost(request);
  const result = await finishEdgeReview(route, outcome);
  requireValid(result, '進行中の調査が見つかりません。', 409);
  return send(request, response, JSON.stringify(result), 'application/json');
}

export async function serveDevelopmentTools(request, response, path, listenHost) {
  if (path.startsWith(privateSources)) requireValid(false, 'ページが見つかりません。', 404);
  const report = path === reportPath || path.startsWith(reportPath + '/');
  const abilityReview = path === abilityReviewPage || path.startsWith(abilityReviewDir);
  if (!report && !abilityReview && path !== indexPath && path !== serverStatusPath && path !== pathBase && !path.startsWith(pathBase + '/')) return false;

  const allowed = loopbackRequest(request, listenHost);
  if (path === indexPath && !allowed) return false;
  requireValid(allowed, 'ページが見つかりません。', 404);
  if (path.startsWith(edgeRepairPath)) return handleEdgeRepair(request, response, path.slice(edgeRepairPath.length));
  if (path.startsWith(repairApprovalPath)) return updateReportStatus(request, response, path.slice(repairApprovalPath.length), true);
  if (path.startsWith(reportStatusPath)) return updateReportStatus(request, response, path.slice(reportStatusPath.length), false);
  if (path === abilityReviewDir + 'evidence' && request.method === 'POST') {
    requireValid(request.headers.origin === 'http://' + request.headers.host &&
      request.headers['x-vg-ability-audit'] === '1', '使えない操作です。', 403);
    const {startAbilityAudit} = await import('./ability-audit.mjs');
    startAbilityAudit();
    return send(request, response, JSON.stringify({running:true}), 'application/json');
  }
  requireValid(['GET', 'HEAD'].includes(request.method), '使えない操作です。', 405);
  if (abilityReview) {
    if (path === abilityReviewDir + 'evidence') {
      const {readAbilityAudit} = await import('./ability-audit.mjs');
      return send(request, response, JSON.stringify(await readAbilityAudit()), 'application/json');
    }
    const file = ({
      [abilityReviewPage]:['ability-review.html', 'text/html'],
      [abilityReviewDir + 'view.js']:['ability-review-view.js', 'text/javascript'],
      [abilityReviewDir + 'style.css']:['ability-review.css', 'text/css']
    })[path];
    requireValid(file, 'ページが見つかりません。', 404);
    return send(request, response, await readFile(new URL(file[0], import.meta.url), 'utf8'), file[1]);
  }
  if (path === serverStatusPath) {
    const origin = request.headers.origin;
    const preview = origin === 'null' || /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(origin || '');
    const headers = {'Vary':'Origin'};
    if (preview) headers['Access-Control-Allow-Origin'] = origin;
    return send(request, response, 'VG development server', 'text/plain', headers);
  }
  if (path === indexPath) {
    const index = await readFile(new URL('../登録・開発/index.html', import.meta.url), 'utf8');
    const page = index.replace(/<template id="local-development-tools">([\s\S]*?)<\/template>/, '$1');
    return send(request, response, page, 'text/html');
  }
  if (report) {
    if (path === reportPath) return send(request, response, reportsDocument, 'text/html');
    if (path === reportPath + '/public') return readPublicData(request, response, 'bug-reports', '不具合報告');
    if (path.startsWith(reportRepairPath) && path.endsWith('/patch')) {
      const id = path.slice(reportRepairPath.length, -6);
      requireValid(repairReportId.test(id) && !['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']),
        '修正差分が見つかりません。', 404);
      const patch = await readRepairPatch(id);
      requireValid(patch, '修正差分が見つかりません。', 404);
      return send(request, response, patch, 'text/plain', {'Content-Disposition':'attachment; filename="VG-' + id + '.patch"'});
    }
    if (path.startsWith(reportScreenshotPath)) return readPublicScreenshot(request, response, path.slice(reportScreenshotPath.length));
    if (path === reportPath + '/view.js') {
      return send(request, response, await readFile(new URL('bug-report-view.mjs', import.meta.url), 'utf8'), 'text/javascript');
    }
    if (path === reportPath + '/edge-review.js') {
      return send(request, response, await readFile(new URL('edge-bug-review.js', import.meta.url), 'utf8'), 'text/javascript');
    }
    if (path === reportPath + '/edge-abilities.js') {
      return send(request, response, await readFile(new URL('edge-ability-review.js', import.meta.url), 'utf8'), 'text/javascript');
    }
    requireValid(path === reportPath + '/style.css', 'ページが見つかりません。', 404);
    return send(request, response, await readFile(new URL('bug-reports.css', import.meta.url), 'utf8'), 'text/css');
  }
  if (path === pathBase) return send(request, response, document, 'text/html');
  if (path === pathBase + '/public') {
    return readPublicData(request, response, 'development-learning', '学習履歴');
  }

  const asset = files.get(path.slice(pathBase.length));
  requireValid(asset, 'ページが見つかりません。', 404);
  return send(request, response, await readFile(new URL(asset[0], import.meta.url), 'utf8'), asset[1]);
}
