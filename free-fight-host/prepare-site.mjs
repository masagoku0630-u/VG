import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const target = process.argv[2];
if (!target) throw Error('Sitesのチェックアウト先を指定してください。');
const checkout = resolve(target);
if (checkout === resolve(root)) throw Error('元のリポジトリとは別のチェックアウト先を指定してください。');
const source = file => readFile(resolve(root, file), 'utf8');
const types = {html:'text/html', css:'text/css', js:'text/javascript', json:'application/json', webp:'image/webp'};
const files = {};
function textAsset(path, content) {
  files['/' + path] = {mime:types[path.split('.').at(-1)] + '; charset=utf-8', content};
}

const missions = 'VGミッションファイト/';
const decks = 'VGデッキ作成/';
const catalog = 'VGカードリスト/';
const view = [
  missions + 'free-fight.css', missions + 'free-fight-chat.css', missions + 'free-fight-chat.js',
  missions + 'free-fight-decks.js', missions + 'free-fight-table.js', missions + 'free-fight.js',
  missions + 'learn-fight.js', missions + 'learn-formats.js', missions + 'learn-dialogue.js', missions + 'mission-data.js',
  decks + 'VG-Deck-rules.js', decks + 'VG-Deck-store.js', decks + 'VG-Recipe-store.js', decks + 'VG-template-store.js',
  catalog + 'card-metadata.js', 'assets/card-catalog.js'
];
await Promise.all(view.map(async path => textAsset(path, await source(path))));
const lobby = (await source(missions + 'free-fight.html')).replace('<body class="free-fight">', '<body class="free-fight" data-hosted-online>');
textAsset(missions + 'free-fight.html', lobby);
const db = JSON.parse(await source(catalog + 'cards_data.json'));
const cards = (Array.isArray(db) ? db : db.cards).map(({cardId, name, grade, cardType, triggerType, effect, power, shield, nation, clan}) =>
  ({cardId, name, grade, cardType, triggerType, effect, power, shield, nation, clan}));
textAsset(catalog + 'cards_data.json', JSON.stringify(cards));
const {recipes, deletedRecipeIds, cardResetRevision} = JSON.parse(await source(decks + 'VG-registered-recipes.json'));
textAsset(decks + 'VG-registered-recipes.json', JSON.stringify({deletedRecipeIds, cardResetRevision,
  recipes:recipes.map(({recipeId, title, character, nation, regulation, rideDeck, mainDeck, gDeck, gZone, editorDeck}) =>
    ({recipeId, title, character, nation, regulation, rideDeck, mainDeck, gDeck, gZone,
      editorDeck:editorDeck && {regulation:editorDeck.regulation, nation:editorDeck.nation, ride:editorDeck.ride, main:editorDeck.main, g:editorDeck.g}}))}));
textAsset(decks + 'VG-trial-decks.json', await source(decks + 'VG-trial-decks.json'));
const back = await readFile(resolve(root, missions, 'mission-card-back.webp'));
files['/' + missions + 'mission-card-back.webp'] = {mime:'image/webp', binary:true, content:back.toString('base64')};

const game = await source('free-fight-game.mjs');
const worker = (await readFile(resolve(here, 'worker.mjs'), 'utf8')).replace(/^import .*;\r?\n/gm, '');
await mkdir(resolve(checkout, 'worker'), {recursive:true});
await cp(resolve(here, 'drizzle'), resolve(checkout, 'drizzle'), {recursive:true});
await writeFile(resolve(checkout, 'worker/index.js'), 'const hostedFiles = ' + JSON.stringify(files) + ';\n' + game + '\n' + worker);
await writeFile(resolve(checkout, 'build.mjs'), `import {cp, mkdir} from 'node:fs/promises';
await mkdir('dist/server', {recursive:true});
await cp('worker/index.js', 'dist/server/index.js');
await cp('.openai', 'dist/.openai', {recursive:true});
await cp('drizzle', 'dist/drizzle', {recursive:true});
`);
await writeFile(resolve(checkout, '.gitignore'), '/dist/\n/.codex/\n');
console.log('公開用の対戦ページとサーバーを用意しました。');
