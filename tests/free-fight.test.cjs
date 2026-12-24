const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '..');

test('自作デッキを公開JSONに送らず、保存したブラウザの一覧だけに表示する', async () => {
  const source = readFileSync(resolve(root, 'VGデッキ作成/VG-Deck-store.js'), 'utf8');
  function browser(storage, backup = []) {
    return vm.runInNewContext(source + '\nVGDeckStore', {
      localStorage:{getItem:key => storage.get(key)},
      BrowserData:{fallback:async () => backup, save:async (key, data) => storage.set(key, JSON.stringify(data))},
      navigator:{}, crypto, structuredClone,
      fetch:() => assert.fail('公開JSONを読み込んではいけません'),
      JsonPublisher:{publish:() => assert.fail('公開JSONを更新してはいけません')}
    });
  }
  const a = new Map();
  const {deck} = await browser(a).save({name:'このブラウザのデッキ', nation:'ストイケイア', ride:{}, main:{}, g:{}});
  const [reloaded] = await browser(a).load();
  assert.equal(reloaded.id, deck.id);
  assert.equal(reloaded.name, deck.name);
  assert.equal((await browser(new Map()).load()).length, 0);

  const legacyInSharedJson = JSON.parse(readFileSync(resolve(root, 'VGデッキ作成/VG-decks_data.json'), 'utf8'));
  assert.equal(legacyInSharedJson.length, 0);
  const legacy = {...deck, id:"87136540-21ab-4b9f-9ce3-4578f348395f", name:'旧公開JSONからコピーされたデッキ'};
  delete legacy.savedLocally;
  const key = 'vanguard.savedDecks.v1';
  const other = new Map([[key, JSON.stringify([legacy])]]);
  assert.equal((await browser(other).load()).length, 0);
  assert.equal((await browser(new Map(), [legacy]).load()).length, 0);

  await browser(a).importFile({text:async () => JSON.stringify([legacy])});
  const restored = await browser(a, [legacy]).load();
  assert.ok(restored.some(saved => saved.id === legacy.id));
  assert.equal((await browser(other).load()).length, 0);
});

test('3種類のデッキを既存のカードデータからNPC・オンライン対戦用に読み込む', async () => {
  const catalog = JSON.parse(readFileSync(resolve(root, 'VGカードリスト/cards_data.json'), 'utf8'));
  const deckData = file => JSON.parse(readFileSync(resolve(root, 'VGデッキ作成', file), 'utf8'));
  const sources = {
    recipe:deckData('VG-registered-recipes.json').recipes,
    trial:deckData('VG-trial-decks.json').decks.filter(deck => !deck.draft && deck.published),
    own:[]
  };
  sources.own.push({...sources.trial.find(deck => deck.regulation === 'Dスタンダード' && deck.ride?.[0]),
    id:'local-fixture', name:'テスト用自作デッキ'});
  const original = sources.recipe.find(recipe => recipe.recipeId === 'masanori-001');
  assert.equal(original.mainDeck.reduce((sum, entry) => sum + (entry.quantity ?? 1), 0), 46);
  const crest = catalog.find(card => card.cardType === 'ライドデッキクレスト');
  const adjusted = {
    ...original, recipeId:'current-overdress',
    rideDeck:[...original.rideDeck, {cardNumber:crest.cardId, quantity:1}],
    mainDeck:[...original.mainDeck, {cardNumber:original.mainDeck[0].cardNumber, quantity:4}]
  };
  sources.recipe.push(adjusted);
  const scripts = ['learn-formats.js', 'learn-fight.js', 'free-fight-decks.js'].map(file =>
    readFileSync(resolve(root, 'VGミッションファイト', file), 'utf8'));
  const api = vm.runInNewContext(scripts.join('\n') + '\nFreeFightDecks', {
    VGDeckRules:require('../VGデッキ作成/VG-Deck-rules.js'),
    MissionData:{cards:async () => catalog},
    VGRecipeStore:{load:async () => sources.recipe},
    VGTemplateStore:{load:async () => sources.trial, isListedTrial:() => true},
    VGDeckStore:{load:async () => sources.own}
  });
  const {decks} = await api.load();
  for (const category of Object.keys(sources)) {
    const deck = decks.find(deck => deck.category === category && deck.format === 'D');
    assert.ok(deck, category);
    const wire = api.onlineDeck(deck);
    assert.equal(wire.starter, deck.board.field.vanguard);
    assert.ok(wire.main.length >= 7);
    assert.equal(wire.name, undefined);
  }
  assert.ok(!decks.some(deck => deck.id === 'recipe:masanori-001'));
  assert.ok(decks.some(deck => deck.id === 'recipe:current-overdress'));
});

test('オンラインの盤面、手札引き直し、秘匿情報、チャットを2人の視点から確認する', {timeout:30_000}, async t => {
  const server = spawn(process.execPath, ['free-fight-server.mjs'], {cwd:root,
    env:{...process.env, PORT:'0', HOST:'127.0.0.1'}, stdio:['ignore', 'pipe', 'inherit']});
  t.after(() => server.kill());
  const [output] = await once(server.stdout, 'data');
  const base = /http:\/\/127\.0\.0\.1:\d+/.exec(output.toString())?.[0];
  assert.ok(base, output.toString());
  const rules = await fetch(base + '/VG-rule.html').then(response => response.text());
  assert.match(rules, /id="mission-title"[\s\S]+id="free-fight-title"/);
  const lobby = await fetch(base + '/VGミッションファイト/free-fight.html?mode=online').then(response => response.text());
  assert.match(lobby, /id="chat-form"/);

  async function request(path, {token, data, status = 200} = {}) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (data) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + '/free-fight-api/' + path, {
      method:data ? 'POST' : 'GET', headers, body:data ? JSON.stringify(data) : undefined, signal:AbortSignal.timeout(5000)
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  const deck = id => ({format:'D', starter:id + '/starter', main:Array.from({length:20}, (_, i) => id + '/' + i),
    ride:[id + '/ride'], g:[]});
  const host = await request('create', {data:{name:'ホスト', deck:deck('A')}, status:201});
  const path = host.code;
  assert.match(path, /^[A-HJ-NP-Z2-9]{8}$/);
  const guest = await request(path + '/join', {data:{name:'ゲスト', deck:deck('B')}});
  const poll = (seat, since) => request(path + '?since=' + since, {token:seat.token});
  const action = (seat, version, data, status) => request(path + '/action', {token:seat.token, data:{...data, version}, status});
  assert.deepEqual(await request(path), {format:'D', stage:'opening'});
  await request(path + '?since=0', {token:'invalid', status:401});
  const opening = await poll(host, host.state.revision);
  assert.equal(opening.players[1].piles.hand, 5);
  assert.equal(opening.players[1].piles.ride[0].id, undefined);
  assert.equal(opening.players[1].piles.vanguard[0].id, undefined);
  assert.equal(guest.state.players[0].piles.deck, 15);
  assert.ok(opening.players[0].piles.hand.every(card => card.id.startsWith('A/')));

  const replaced = opening.players[0].piles.hand[0].key;
  await Promise.all([
    action(host, opening.version, {type:'mulligan', keys:[replaced]}),
    action(guest, opening.version, {type:'mulligan', keys:[]})
  ]);
  const playing = await request(path, {token:host.token});
  assert.equal(playing.stage, 'playing');
  assert.equal(playing.players[1].piles.vanguard[0].id, 'B/starter');
  assert.ok(!playing.players[0].piles.hand.some(card => card.key === replaced));

  const waitingForChat = poll(guest, playing.revision);
  const chat = await action(host, playing.version, {type:'chat', message:'よろしくお願いします！'});
  assert.equal(chat.version, playing.version);
  assert.equal((await waitingForChat).chat.at(-1).message, 'よろしくお願いします！');
  const waitingForMove = poll(guest, chat.revision);
  await action(host, chat.version, {type:'move', from:'deck', to:'reveal'});
  const moved = await waitingForMove;
  assert.equal(moved.players[0].piles.reveal.length, 1);
  assert.ok(moved.players[0].piles.reveal[0].id.startsWith('A/'));
  await action(host, chat.version, {type:'move', from:'deck', to:'reveal'}, 409);
  const seats = [host, guest];
  const first = seats[moved.turn], second = seats[1 - moved.turn];
  let board = moved;
  for (const phase of ['main', 'end', 'ride']) {
    board = await action(first, board.version, {type:'advance'});
    assert.equal(board.phase, phase);
  }
  assert.equal(board.turn, 1 - moved.turn);
  board = await action(second, board.version, {type:'advance'});
  board = await action(second, board.version, {type:'advance'});
  board = await action(second, board.version, {type:'attack', from:'vanguard', to:'vanguard'});
  assert.equal(board.attack.index, board.turn);
  const guarding = await request(path, {token:first.token});
  const guardCard = guarding.players[guarding.you].piles.hand[0];
  board = await action(first, board.version, {type:'move', from:'hand', to:'guardian', key:guardCard.key});
  assert.equal(board.players[guarding.you].piles.guardian[0].id, guardCard.id);
  board = await action(second, board.version, {type:'attackEnd'});
  assert.equal(board.attack, null);
  assert.equal(board.players[guarding.you].piles.drop[0].id, guardCard.id);
  for (let damage = 0; damage < 6; damage++) {
    board = await action(first, board.version, {type:'move', from:'deck', to:'damage'});
  }
  assert.equal(board.stage, 'ended');
  assert.equal((await request(path, {token:second.token})).winner, board.turn);
});
