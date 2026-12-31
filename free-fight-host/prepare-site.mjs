import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {posix, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {battleSource, compactBattleCards} from './battle-source.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const target = process.argv[2];
if (!target) throw Error('Sitesのチェックアウト先を指定してください。');
const checkout = resolve(target);
if (checkout === resolve(root)) throw Error('元のリポジトリとは別のチェックアウト先を指定してください。');
const source = file => readFile(resolve(root, file), 'utf8');
const types = {html:'text/html', css:'text/css', js:'text/javascript', json:'application/json', svg:'image/svg+xml', webp:'image/webp'};
const files = {};
function textAsset(path, content) {
  files['/' + path] = {mime:types[path.split('.').at(-1)] + '; charset=utf-8', content};
}

const missions = 'VGミッションファイト/';
const decks = 'VGデッキ作成/';
const catalog = 'VGカードリスト/';
const view = [
  'assets/bug-report.js', 'assets/bug-report.css',
  missions + 'free-fight.css', missions + 'free-fight-chat.css', missions + 'free-fight-chat.js',
  missions + 'free-fight-decks.js', missions + 'free-fight.js',
  missions + 'learn-fight.js', missions + 'learn-formats.js', missions + 'learn-dialogue.js', missions + 'mission-data.js',
  decks + 'VG-Deck-rules.js', decks + 'VG-Deck-store.js', decks + 'VG-Recipe-store.js', decks + 'VG-template-store.js',
  catalog + 'card-metadata.js', 'assets/card-catalog.js'
];
const arenaPath = missions + 'VG-mission.html';
const arena = await source(arenaPath);
const arenaFiles = [...arena.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map(([, ref]) =>
  posix.normalize(posix.join(missions, ref.split('?')[0])));
await Promise.all([...new Set([...view, ...arenaFiles, missions + 'mission-playmat.svg'])].map(async path =>
  textAsset(path, await source(path))));
textAsset(arenaPath, arena);
const lobby = (await source(missions + 'free-fight.html')).replace('<body class="free-fight">', '<body class="free-fight" data-hosted-online>');
textAsset(missions + 'free-fight.html', lobby);
const db = JSON.parse(await source(catalog + 'cards_data.json'));
const cards = compactBattleCards(Array.isArray(db) ? db : db.cards);
// 埋め込み画像はすでに公開されているカード一覧の該当箇所だけを取得する。
const ref = execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'}).trim();
const file = catalog + 'cards_data.json';
const publishedBytes = execFileSync('git', ['show', ref + ':' + file], {cwd:root, maxBuffer:180 * 1024 * 1024});
const publicCatalog = JSON.parse(publishedBytes.toString('utf8'));
const upstreamRoot = 'https://raw.githubusercontent.com/masagoku0630-u/VG/' + ref + '/';
const upstream = new URL(file, upstreamRoot).href;
const imageRanges = {};
const imageByCard = new Map();
let searchFrom = 0;
for (const card of Array.isArray(publicCatalog) ? publicCatalog : publicCatalog.cards) {
  const source = card.image || '';
  const mime = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(source)?.[1];
  if (mime) {
    const bytes = Buffer.from(source, 'ascii');
    const offset = publishedBytes.indexOf(bytes, searchFrom);
    if (offset < 0) continue;
    searchFrom = offset + bytes.length;
    const assetKey = Buffer.from(card.cardId, 'utf8').toString('base64url');
    imageRanges[assetKey] = [offset, searchFrom - 1, mime];
    imageByCard.set(card.cardId, '/card-art/' + ref + '/' + assetKey);
  } else if (source.startsWith('../VG商品別フォルダ/')) {
    imageByCard.set(card.cardId, new URL(source, new URL(catalog, upstreamRoot)).href);
  }
}
textAsset(file, JSON.stringify(cards.map(card => ({...card, image:imageByCard.get(card.cardId)}))));
const {recipes, deletedRecipeIds, cardResetRevision} = JSON.parse(await source(decks + 'VG-registered-recipes.json'));
textAsset(decks + 'VG-registered-recipes.json', JSON.stringify({deletedRecipeIds, cardResetRevision,
  recipes:recipes.map(({recipeId, title, character, nation, regulation, rideDeck, mainDeck, gDeck, gZone, editorDeck}) =>
    ({recipeId, title, character, nation, regulation, rideDeck, mainDeck, gDeck, gZone,
      editorDeck:editorDeck && {regulation:editorDeck.regulation, nation:editorDeck.nation, ride:editorDeck.ride, main:editorDeck.main, g:editorDeck.g}}))}));
textAsset(decks + 'VG-trial-decks.json', await source(decks + 'VG-trial-decks.json'));
for (const path of [missions+'mission-card-back.webp', missions+'star-vader-sky.webp', 'ヴァンガード(Gユニット).webp']) {
  const image = await readFile(resolve(root, path));
  files['/' + path] = {mime:'image/webp', binary:true, content:image.toString('base64')};
}

const janken = await source(missions + 'free-fight-janken-rules.js');
const game = (await source('free-fight-game.mjs')).replace(/^import .*;\r?\n/gm, '');
const engine = await battleSource();
const abilities = (await source('free-fight-abilities.mjs')).replace(/^import .*;\r?\n/gm, '');
const worker = (await readFile(resolve(here, 'worker.mjs'), 'utf8')).replace(/^import .*;\r?\n/gm, '');
const reports = (await readFile(resolve(here, 'bug-reports.mjs'), 'utf8')).replace(/^import .*;\r?\n/gm, '');
await mkdir(resolve(checkout, 'worker'), {recursive:true});
await cp(resolve(here, 'drizzle'), resolve(checkout, 'drizzle'), {recursive:true});
await writeFile(resolve(checkout, 'worker/index.js'),
  ['const hostedFiles = ' + JSON.stringify(files) + ';',
    'const hostedCardArt = ' + JSON.stringify({ref, upstream, ranges:imageRanges}) + ';',
    janken, game, engine, abilities, reports, worker].join('\n'));
await writeFile(resolve(checkout, 'build.mjs'), `import {cp, mkdir} from 'node:fs/promises';
await mkdir('dist/server', {recursive:true});
await cp('worker/index.js', 'dist/server/index.js');
await cp('.openai', 'dist/.openai', {recursive:true});
await cp('drizzle', 'dist/drizzle', {recursive:true});
`);
await writeFile(resolve(checkout, '.gitignore'), '/dist/\n/.codex/\n');
console.log('公開用の対戦ページとサーバーを用意しました。');
