import {readFile} from 'node:fs/promises';
import {requireValid} from '../free-fight-game.mjs';

const pathBase = '/登録・開発/learning-history';
const indexPath = '/登録・開発/index.html';
const privateSources = '/free-fight-development/';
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
    <p>この開発サーバーを開いたブラウザに保存されたNPC戦・オンライン戦の履歴を確認できます。</p>
    <button id="learning-data" type="button" aria-haspopup="dialog">学習履歴を開く</button>
  </main>
  <script src="../assets/card-catalog.js" data-card-folder="../VGカードリスト/"></script>
  <script src="../VGミッションファイト/mission-data.js"></script>
  <script src="../VGミッションファイト/mission-learning.js?v=development-history"></script>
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
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'SAMEORIGIN',
    'X-Robots-Tag':'noindex, nofollow'
  });
  response.end(request.method === 'HEAD' ? undefined : content);
  return true;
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

  const asset = files.get(path.slice(pathBase.length));
  requireValid(asset, 'ページが見つかりません。', 404);
  return send(request, response, await readFile(new URL(asset[0], import.meta.url), 'utf8'), asset[1]);
}
