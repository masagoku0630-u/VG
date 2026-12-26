import {RequestError, fightRequest, roomExpiresAt} from '../free-fight-game.mjs';
import {hostedFiles} from './hosted-files.generated.mjs';
import {createOnlineAbilities} from '../free-fight-abilities.mjs';
import {onlineBattleEngine} from './battle-engine.generated.mjs';
import {hostedCardArt} from './card-art.generated.mjs';

const apiPath = '/free-fight-api/';
const allowedOrigin = 'https://masagoku0630-u.github.io';
const abilities = createOnlineAbilities(onlineBattleEngine, JSON.parse(hostedFiles['/VGカードリスト/cards_data.json'].content));

function roomStore(db) {
  const store = {
    async saveLearning(id, time, records) {
      await db.prepare(`INSERT INTO fight_learning (id, collected_at, records) VALUES (?, ?, ?)
        ON CONFLICT(id) DO NOTHING`).bind(id, time, JSON.stringify(records)).run();
    },
    async recentLearning() {
      const {results} = await db.prepare('SELECT records FROM fight_learning ORDER BY collected_at DESC, id DESC LIMIT 20').all();
      return results.map(row => JSON.parse(row.records));
    },
    async get(code) {
      const row = await db.prepare('SELECT state FROM fight_rooms WHERE code = ? AND expires_at > ?')
        .bind(code, Date.now()).first();
      return row ? JSON.parse(row.state) : undefined;
    },
    async create(code, room) {
      await db.prepare('DELETE FROM fight_rooms WHERE expires_at <= ?').bind(Date.now()).run();
      const result = await db.prepare(`INSERT INTO fight_rooms (code, revision, expires_at, state)
        SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM fight_rooms) < 500
        ON CONFLICT(code) DO NOTHING`)
        .bind(code, room.revision, roomExpiresAt(room), JSON.stringify(room)).run();
      return result.meta.changes === 1;
    },
    async update(code, revision, room) {
      const result = await db.prepare(`UPDATE fight_rooms SET revision = ?, expires_at = ?, state = ?
        WHERE code = ? AND revision = ? AND expires_at > ?`)
        .bind(room.revision, roomExpiresAt(room), JSON.stringify(room), code, revision, Date.now()).run();
      return result.meta.changes === 1;
    },
    async wait(code, revision, signal) {
      // ロングポーリングを短く区切り、再接続時もDB上の盤面を再取得する。
      let room;
      for (let i = 0; i < 8 && !signal.aborted; i++) {
        await new Promise(resolve => setTimeout(resolve, 650));
        room = await store.get(code);
        if (!room || room.revision !== revision) return room;
      }
      return room || store.get(code);
    }
  };
  return store;
}

function withCors(response, origin) {
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Vary', 'Origin');
  return new Response(response.body, {status:response.status, headers});
}

function fail(message, status) {
  return Response.json({message}, {status, headers:{'Cache-Control':'no-store'}});
}

async function serveCardArt(path, url) {
  const prefix = '/card-art/' + hostedCardArt.ref + '/';
  const id = path.slice(prefix.length);
  if (!path.startsWith(prefix) || !Object.hasOwn(hostedCardArt.ranges, id)) return fail('カード画像が見つかりません。', 404);
  const [start, end, mime] = hostedCardArt.ranges[id];
  const headers = {Range:'bytes=' + start + '-' + end, 'Accept-Encoding':'identity'};
  try {
    const response = await fetch(hostedCardArt.upstream, {headers});
    if (response.status !== 206 || !response.headers.get('Content-Range')?.startsWith('bytes ' + start + '-' + end + '/')) {
      await response.body?.cancel();
      throw Error('カード画像の範囲を読み込めません。');
    }
    const encoded = await response.text();
    const marker = 'data:' + mime + ';base64,';
    if (!encoded.startsWith(marker) || encoded.length !== end - start + 1) throw Error('カード画像が不完全です。');
    const data = Uint8Array.from(atob(encoded.slice(marker.length)), char => char.charCodeAt(0));
    return new Response(data, {headers:{'Content-Type':mime, 'Cache-Control':'public, max-age=31536000, immutable', 'X-Content-Type-Options':'nosniff'}});
  } catch {
    return Response.redirect(new URL('/VGミッションファイト/mission-card-back.webp', url), 302);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); }
    catch { return fail('URLの形式が違います。', 400); }
    if (path.startsWith(apiPath)) {
      const origin = request.headers.get('Origin');
      if (origin && ![url.origin, allowedOrigin].includes(origin)) return fail('このサイトからは接続できません。', 403);
      if (request.method === 'OPTIONS') {
        return withCors(new Response(null, {status:204, headers:{
          'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers':'Authorization, Content-Type',
          'Access-Control-Max-Age':'600'
        }}), origin);
      }
      try {
        const db = env.DB.withSession?.('first-primary') || env.DB;
        return withCors(await fightRequest(request, path.slice(apiPath.length), roomStore(db), abilities), origin);
      } catch (error) {
        if (error instanceof RequestError) return withCors(fail(error.message, error.status), origin);
        console.error(error);
        return withCors(fail('対戦サーバーで処理に失敗しました。', 500), origin);
      }
    }

    if (!['GET', 'HEAD'].includes(request.method)) return fail('使えない操作です。', 405);
    if (path.startsWith('/card-art/')) return serveCardArt(path, url);
    if (path === '/') return Response.redirect(new URL('/VGミッションファイト/free-fight.html?mode=online', url), 302);
    if (!Object.hasOwn(hostedFiles, path)) return fail('ページが見つかりません。', 404);
    const {mime, content, binary} = hostedFiles[path];
    const bytes = binary ? Uint8Array.from(atob(content), character => character.charCodeAt(0)) : content;
    return new Response(request.method === 'HEAD' ? null : bytes, {headers:{
      'Content-Type':mime, 'X-Content-Type-Options':'nosniff', 'Cache-Control':'public, max-age=120'
    }});
  }
};
