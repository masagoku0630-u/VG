import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {RequestError, requireValid, fightRequest, roomExpiresAt} from './free-fight-game.mjs';
import {createReadStream} from 'node:fs';
import {readFile, realpath, stat} from 'node:fs/promises';
import {extname, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createOnlineAbilities} from './free-fight-abilities.mjs';
import {battleSource, compactBattleCards} from './free-fight-host/battle-source.mjs';
import {serveDevelopmentTools, startBugRepairSync} from './free-fight-development/learning-page.mjs';

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));
const [source, cardJson] = await Promise.all([
  battleSource(), readFile(new URL('./VGカードリスト/cards_data.json', import.meta.url), 'utf8')
]);
const {default:engine} = await import('data:text/javascript;base64,' +
  Buffer.from(source + '\nexport default onlineBattleEngine;').toString('base64'));
const catalog = JSON.parse(cardJson);
const abilities = createOnlineAbilities(engine, compactBattleCards(Array.isArray(catalog) ? catalog : catalog.cards));
const rooms = new Map();
const pending = new Map();
const learning = new Map();

const memory = {
  saveLearning(id, time, records) {
    if (learning.has(id)) return;
    learning.set(id, {time, records});
    if (learning.size > 20) {
      const oldest = [...learning].sort(([, a], [, b]) => a.time - b.time)[0][0];
      learning.delete(oldest);
    }
  },
  recentLearning() {
    return [...learning.values()].sort((a, b) => b.time - a.time).map(entry => entry.records);
  },
  get(code) {
    const room = rooms.get(code);
    if (room && roomExpiresAt(room) <= Date.now()) rooms.delete(code);
    return structuredClone(rooms.get(code));
  },
  create(code, room) {
    for (const [key, existing] of rooms) if (roomExpiresAt(existing) <= Date.now()) rooms.delete(key);
    if (rooms.size >= 500 || rooms.has(code)) return false;
    rooms.set(code, room);
    return true;
  },
  update(code, revision, room) {
    if (rooms.get(code)?.revision !== revision) return false;
    rooms.set(code, room);
    for (const wake of pending.get(code) || []) wake();
    return true;
  },
  async wait(code, revision, signal) {
    if (rooms.get(code)?.revision !== revision || signal.aborted) return memory.get(code);
    await new Promise(resolve => {
      const waiters = pending.get(code) || new Set();
      const wake = () => {
        clearTimeout(timer);
        waiters.delete(wake);
        if (!waiters.size) pending.delete(code);
        signal.removeEventListener('abort', wake);
        resolve();
      };
      const timer = setTimeout(wake, 20_000);
      waiters.add(wake);
      pending.set(code, waiters);
      signal.addEventListener('abort', wake, {once:true});
    });
    return memory.get(code);
  }
};
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.webp':'image/webp', '.png':'image/png',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.avif':'image/avif', '.ico':'image/x-icon', '.gif':'image/gif',
  '.woff2':'font/woff2', '.mp4':'video/mp4', '.webm':'video/webm'
};

function json(res, value, status = 200) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}

async function sendApi(req, res, url, path) {
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  const options = {method:req.method, headers:req.headers, signal:controller.signal};
  if (!['GET', 'HEAD'].includes(req.method)) {
    options.body = Readable.toWeb(req);
    options.duplex = 'half';
  }
  const response = await fightRequest(new Request(url, options), path.slice('/free-fight-api/'.length), memory, abilities);
  if (!res.destroyed) {
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  }
}

async function serve(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = decodeURIComponent(url.pathname).replace(/^\/VG(?=\/)/, '');
  if (path.startsWith('/free-fight-api/')) return sendApi(req, res, url, path);
  if (await serveDevelopmentTools(req, res, path, host)) return;
  requireValid(['GET', 'HEAD'].includes(req.method), '使えない操作です。', 405);
  const parts = path.split('/').filter(Boolean);
  requireValid(parts.every(segment => !segment.startsWith('.') && !/[\\:\u0000]/.test(segment)), 'ページが見つかりません。', 404);
  if (!parts.length) parts.push('index.html');
  const type = types[extname(parts.at(-1)).toLowerCase()];
  requireValid(type, 'ページが見つかりません。', 404);
  const file = await realpath(resolve(root, ...parts)).catch(() => '');
  const location = file && relative(root, file);
  requireValid(location && location.toLowerCase() !== ['vgデッキ作成', 'vg-decks_data.json'].join(sep) &&
    !location.startsWith('..' + sep) &&
    location.split(sep).every(segment => !segment.startsWith('.')), 'ページが見つかりません。', 404);
  const info = await stat(file);
  requireValid(info.isFile(), 'ページが見つかりません。', 404);
  res.writeHead(200, {'Content-Type':type, 'Content-Length':info.size, 'X-Content-Type-Options':'nosniff'});
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const server = createServer((req, res) => {
  serve(req, res).catch(error => {
    if (res.destroyed) return;
    if (error instanceof RequestError) json(res, {message:error.message}, error.status);
    else if (error instanceof URIError) json(res, {message:'URLの形式が違います。'}, 400);
    else {
      console.error(error);
      if (!res.headersSent) json(res, {message:'通信処理に失敗しました。'}, 500);
      else res.destroy();
    }
  });
});
const port = Number(process.env.PORT || 8080), host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log('VG: http://' + host + ':' + server.address().port + '/VG-rule.html#free-fight-title');
  if (process.env.VG_BUG_REPAIR_SYNC === '1' && ['127.0.0.1', 'localhost', '::1'].includes(host)) {
    server.once('close', startBugRepairSync());
  }
});
