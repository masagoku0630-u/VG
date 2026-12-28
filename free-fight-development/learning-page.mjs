import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {requireValid} from '../free-fight-game.mjs';

const pathBase = '/登録・開発/learning-history';
const reportPath = '/登録・開発/bug-reports';
const reportScreenshotPath = reportPath + '/screenshot/';
const indexPath = '/登録・開発/index.html';
const privateSources = '/free-fight-development/';
const remoteApi = 'https://vg-free-fight-server.classicaloes64.chatgpt.site/free-fight-api/';
const devLink = '<a href="登録・開発/learning-history"><strong>NPCの学習データ</strong><span>対戦ごとの判断とNPCへの反映を確認します。</span></a>';
const reportLink = '<a href="登録・開発/bug-reports"><strong>不具合報告</strong><span>公開サイトから届いた報告を確認します。</span></a>';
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
  <main>
    <a href="index.html">登録・開発トップに戻る</a>
    <h1>NPCの学習データ</h1>
    <p>公開サイトとローカルで行ったNPC戦・オンライン戦の履歴を確認できます。</p>
    <button id="learning-data" type="button" aria-haspopup="dialog">学習履歴を開く</button>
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
  <link rel="stylesheet" href="bug-reports/style.css?v=screenshot">
</head>
<body>
  <main class="bug-inbox">
    <a href="index.html">登録・開発トップに戻る</a>
    <div class="bug-inbox-heading"><h1>不具合報告</h1><button id="bug-refresh" type="button">更新</button></div>
    <p id="bug-status" role="status">報告を読み込み中…</p>
    <ul id="bug-list" aria-label="受信した不具合報告"></ul>
    <button id="bug-more" type="button" hidden>さらに読み込む</button>
  </main>
  <script src="bug-reports/view.js?v=screenshot"></script>
</body>
</html>`;

function loopbackRequest(request, listenHost) {
  return ['127.0.0.1', '::1', 'localhost', '[::1]'].includes(listenHost) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress) &&
    /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(request.headers.host || '');
}

function send(request, response, content, mime) {
  response.writeHead(200, {
    'Content-Type':Buffer.isBuffer(content) ? mime : mime + '; charset=utf-8',
    'Content-Length':Buffer.byteLength(content),
    'Cache-Control':'no-store',
    'Cross-Origin-Resource-Policy':'same-origin',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'SAMEORIGIN',
    'X-Robots-Tag':'noindex, nofollow'
  });
  response.end(request.method === 'HEAD' ? undefined : content);
  return true;
}

async function fetchPublicData(request, upstream) {
  requireValid(!['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']), 'ページが見つかりません。', 404);
  const token = (process.env.VG_LEARNING_HISTORY_TOKEN ||
    await readFile(join(homedir(), '.vg', 'learning-history-token'), 'utf8').catch(() => '')).trim();
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(token), '公開サイトの開発者認証を設定してください。', 503);
  return fetch(upstream, {
    headers:{Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(8000)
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
  requireValid(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), '添付画像が見つかりません。', 404);
  const upstream = new URL('bug-reports/screenshot/' + id, remoteApi);
  const result = await fetchPublicData(request, upstream);
  requireValid(result?.status !== 404, '添付画像が見つかりません。', 404);
  const mime = result?.headers.get('Content-Type');
  requireValid(result?.ok && ['image/png', 'image/jpeg', 'image/webp'].includes(mime), '添付画像を読み込めませんでした。', 502);
  return send(request, response, Buffer.from(await result.arrayBuffer()), mime);
}

export async function serveDevelopmentTools(request, response, path, listenHost) {
  if (path.startsWith(privateSources)) requireValid(false, 'ページが見つかりません。', 404);
  const report = path === reportPath || path.startsWith(reportPath + '/');
  if (!report && path !== indexPath && path !== pathBase && !path.startsWith(pathBase + '/')) return false;

  const allowed = loopbackRequest(request, listenHost);
  if (path === indexPath && !allowed) return false;
  requireValid(allowed, 'ページが見つかりません。', 404);
  requireValid(['GET', 'HEAD'].includes(request.method), '使えない操作です。', 405);
  if (path === indexPath) {
    const index = await readFile(new URL('../登録・開発/index.html', import.meta.url), 'utf8');
    return send(request, response, index.replace('<!-- local-learning-tool -->', devLink + '\n      ' + reportLink), 'text/html');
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
