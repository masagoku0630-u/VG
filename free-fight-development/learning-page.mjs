import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {requireValid} from '../free-fight-game.mjs';

const pathBase = '/登録・開発/learning-history';
const indexPath = '/登録・開発/index.html';
const privateSources = '/free-fight-development/';
const remoteHistory = 'https://vg-free-fight-server.classicaloes64.chatgpt.site/free-fight-api/development-learning';
const devLink = '<a href="登録・開発/learning-history"><strong>NPCの学習データ</strong><span>対戦ごとの判断とNPCへの反映を確認します。</span></a>';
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

function loopbackRequest(request, listenHost) {
  return ['127.0.0.1', '::1', 'localhost', '[::1]'].includes(listenHost) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress) &&
    /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(request.headers.host || '');
}

function send(request, response, content, mime) {
  response.writeHead(200, {
    'Content-Type':mime + '; charset=utf-8',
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

async function readPublicHistory(request, response) {
  const token = (process.env.VG_LEARNING_HISTORY_TOKEN ||
    await readFile(join(homedir(), '.vg', 'learning-history-token'), 'utf8').catch(() => '')).trim();
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(token), '公開履歴の開発者認証を設定してください。', 503);
  const query = new URL(request.url, 'http://localhost').searchParams;
  const upstream = new URL(remoteHistory);
  for (const key of ['beforeTime', 'beforeId']) {
    if (query.has(key)) upstream.searchParams.set(key, query.get(key));
  }
  const result = await fetch(upstream, {
    headers:{Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(8000)
  }).catch(() => null);
  requireValid(result?.ok, '公開サイトの学習履歴に接続できませんでした。', 502);
  return send(request, response, await result.text(), 'application/json');
}

export async function serveLearningDevelopment(request, response, path, listenHost) {
  if (path.startsWith(privateSources)) requireValid(false, 'ページが見つかりません。', 404);
  if (path !== indexPath && path !== pathBase && !path.startsWith(pathBase + '/')) return false;

  const allowed = loopbackRequest(request, listenHost);
  if (path === indexPath && !allowed) return false;
  requireValid(allowed, 'ページが見つかりません。', 404);
  requireValid(['GET', 'HEAD'].includes(request.method), '使えない操作です。', 405);
  if (path === indexPath) {
    const index = await readFile(new URL('../登録・開発/index.html', import.meta.url), 'utf8');
    return send(request, response, index.replace('<!-- local-learning-tool -->', devLink), 'text/html');
  }
  if (path === pathBase) return send(request, response, document, 'text/html');
  if (path === pathBase + '/public') {
    requireValid(!['cross-site', 'same-site'].includes(request.headers['sec-fetch-site']), 'ページが見つかりません。', 404);
    return readPublicHistory(request, response);
  }

  const asset = files.get(path.slice(pathBase.length));
  requireValid(asset, 'ページが見つかりません。', 404);
  return send(request, response, await readFile(new URL(asset[0], import.meta.url), 'utf8'), asset[1]);
}
