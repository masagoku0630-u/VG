import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {readBody, requireValid} from '../free-fight-game.mjs';

const pathBase = '/登録・開発/learning-history';
const reportPath = '/登録・開発/bug-reports';
const reportScreenshotPath = reportPath + '/screenshot/';
const reportStatusPath = reportPath + '/status/';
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
  <link rel="stylesheet" href="bug-reports/style.css?v=status">
</head>
<body>
  <main class="bug-inbox">
    <a href="index.html">登録・開発トップに戻る</a>
    <div class="bug-inbox-heading"><h1>不具合報告</h1><button id="bug-refresh" type="button">更新</button></div>
    <p id="bug-status" role="status">報告を読み込み中…</p>
    <ul id="bug-list" aria-label="受信した不具合報告"></ul>
    <button id="bug-more" type="button" hidden>さらに読み込む</button>
  </main>
  <script src="bug-reports/view.js?v=status"></script>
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
  const token = (process.env.VG_LEARNING_HISTORY_TOKEN ||
    await readFile(join(homedir(), '.vg', 'learning-history-token'), 'utf8').catch(() => '')).trim();
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(token), '公開サイトの開発者認証を設定してください。', 503);
  return fetch(upstream, {
    ...options, headers:{...options.headers, Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(8000)
  }).catch(() => null);
}

async function readPublicData(request, response, endpoint, label) {
  const query = new URL(request.url, 'http://localhost').searchParams;
  const upstream = new URL(endpoint, remoteApi);
  for (const key of ['beforeTime', 'beforeId']) {
    if (query.has(key)) upstream.searchParams.set(key, query.get(key));
  }
  const result = await fetchPublicData(request, upstream);
  requireValid(result?.ok, '公開サイトの' + label + 'に接続できませんでした。', 502);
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

async function setPublicReportStatus(request, response, id) {
  requireValid(reportIdPattern.test(id), '報告が見つかりません。', 404);
  requireValid(request.headers.origin === 'http://' + request.headers.host &&
    !['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']), 'ページが見つかりません。', 404);
  const body = await readBody(new Request('http://localhost/', {
    method:'POST', headers:request.headers, body:Readable.toWeb(request), duplex:'half'
  }), 8192);
  const result = await fetchPublicData(request, new URL('bug-reports/status/' + id, remoteApi), {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await result?.json().catch(() => null);
  requireValid(result?.ok && data, data?.message || '対応状況を保存できませんでした。',
    [400, 404, 409, 413].includes(result?.status) ? result.status : 502);
  return send(request, response, JSON.stringify(data), 'application/json');
}

export async function serveDevelopmentTools(request, response, path, listenHost) {
  if (path.startsWith(privateSources)) requireValid(false, 'ページが見つかりません。', 404);
  const report = path === reportPath || path.startsWith(reportPath + '/');
  if (!report && path !== indexPath && path !== serverStatusPath && path !== pathBase && !path.startsWith(pathBase + '/')) return false;

  const allowed = loopbackRequest(request, listenHost);
  if (path === indexPath && !allowed) return false;
  requireValid(allowed, 'ページが見つかりません。', 404);
  if (path.startsWith(reportStatusPath)) {
    requireValid(request.method === 'POST', '使えない操作です。', 405);
    return setPublicReportStatus(request, response, path.slice(reportStatusPath.length));
  }
  requireValid(['GET', 'HEAD'].includes(request.method), '使えない操作です。', 405);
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
    if (path.startsWith(reportScreenshotPath)) return readPublicScreenshot(request, response, path.slice(reportScreenshotPath.length));
    if (path === reportPath + '/view.js') {
      return send(request, response, await readFile(new URL('bug-report-view.mjs', import.meta.url), 'utf8'), 'text/javascript');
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
