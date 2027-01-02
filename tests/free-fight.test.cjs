const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {readFileSync} = require('node:fs');
const {get} = require('node:http');
const {resolve} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '..');

test('カード画像の白い縁と四隅を透明にし、白い絵柄を残す', () => {
  const {trim} = require('../VGミッションファイト/fight-card-art.js');
  const width = 100, height = 150;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const at = (x, y) => (y * width + x) * 4;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const border = x < 4 || x >= 97 || y < 5 || y >= 148;
    const corners = (x < 8 || x >= 93) && (y < 9 || y >= 144);
    const artwork = x >= 48 && x <= 52;
    const color = border || corners || artwork ? 255 : 30;
    pixels.set([color, color, color, 255], at(x, y));
  }
  assert.deepEqual(trim(pixels, width, height), {left:4, top:5, width:93, height:143});
  for (const [x,y] of [[4,5],[96,5],[4,147],[96,147]]) assert.equal(pixels[at(x,y)+3], 0);
  assert.equal(pixels[at(50,75)+3], 255);
});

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
  const spinner = catalog.find(card => card.cardId === 'DZ-SS22/127');
  assert.match(decodeURIComponent(spinner.image), /\/イントレピッド・スピナー\.webp$/);
  assert.ok(readFileSync(resolve(root, 'VGカードリスト', decodeURIComponent(spinner.image))).length);
  const sources = {
    recipe:deckData('VG-registered-recipes.json').recipes,
    trial:deckData('VG-trial-decks.json').decks,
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
  const templateStore = readFileSync(resolve(root,'VGデッキ作成/VG-template-store.js'),'utf8');
  const api = vm.runInNewContext([templateStore,...scripts,'FreeFightDecks'].join('\n'), {
    VGDeckRules:require('../VGデッキ作成/VG-Deck-rules.js'),
    MissionData:{cards:async () => catalog},
    VGRecipeStore:{load:async () => sources.recipe},
    URL, document:{currentScript:{src:'http://localhost/VG-template-store.js'}},
    fetch:async () => Response.json({decks:sources.trial}), localStorage:{getItem:()=>null},
    CardCatalog:{productImageReference:ref=>ref},
    VGDeckStore:{load:async () => sources.own}
  });
  const {decks} = await api.load();
  for (const category of Object.keys(sources)) {
    const deck = decks.find(deck => deck.category === category && deck.format === 'D');
    assert.ok(deck, category);
    const wire = api.onlineDeck(deck);
    assert.equal(wire.starter, deck.board.field.vanguard);
    assert.ok(wire.main.length >= 7);
    assert.equal(wire.name, deck.name);
  }
  assert.ok(!decks.some(deck => deck.id === 'recipe:masanori-001'));
  assert.ok(decks.some(deck => deck.id === 'recipe:current-overdress'));
  assert.ok(decks.some(deck=>deck.id==='trial:DZ-SS13'));
  assert.ok(!decks.some(deck=>deck.id==='trial:DZ-SS20'));
  const ahsha=decks.find(deck=>deck.id==='trial:DZ-SS21');
  assert.ok(ahsha);
  const wire=api.onlineDeck(ahsha);
  assert.equal(wire.starter,'DZ-SS21/004');
  assert.equal(wire.main.length,50);
  assert.deepEqual(Array.from(wire.g),[...Array(4).fill('DZ-SS21/017'),...Array(4).fill('DZ-SS21/018')]);
  const Battle=require('../VGミッションファイト/mission-battle.js');
  const battle=Battle.start({player:ahsha.board,opponent:ahsha.board},new Map(catalog.map(card=>[card.cardId,card])));
  assert.deepEqual(Array.from(battle.state.player.gDeck),Array.from(wire.g));
  assert.deepEqual(Array.from(battle.state.opponent.gDeck),Array.from(wire.g));
});

test('オンラインの能力、コール先とゲージを同期し、裏向きのカードの公開範囲を守る', async () => {
  const {battleSource, compactBattleCards} = await import('../free-fight-host/battle-source.mjs');
  const {createOnlineAbilities} = await import('../free-fight-abilities.mjs');
  const {fightRequest} = await import('../free-fight-game.mjs');
  const raw = compactBattleCards(JSON.parse(readFileSync(resolve(root, 'VGカードリスト/cards_data.json'), 'utf8')));
  const engine = vm.runInNewContext(await battleSource() + '\nonlineBattleEngine', {structuredClone});
  const catalog = engine.metadata.fillOrderSubtypes(raw);
  const cards = new Map(catalog.map(card => [card.cardId, card]));
  const abilities = createOnlineAbilities(engine, catalog);
  const starter = 'DZ-BT14/113', light = 'DZ-BT13/055', fusionUnit = 'DZ-BT13/039';
  const entries = (...ids) => ids.map(cardId => ({cardId, count:1}));
  async function fixture(player, opponent, firstAction = {type:'advance'}) {
    const base = {field:{vanguard:starter}, remainingMain:entries(starter, starter), damage:entries(starter)};
    const battle = engine.Battle.start({player:{...base, ...player}, opponent:{...base, ...opponent}}, cards, engine.custom, engine.blocks);
    Object.assign(battle.state, {phase:'ride', turn:'player', turnNumber:5});
    if(player.ahshaCrest)battle.state.player.ahshaCrest=player.ahshaCrest;
    const seats = [{name:'A', token:'seat-a'}, {name:'B', token:'seat-b'}];
    let room = {format:'D', stage:'playing', seats, revision:0, version:0, chat:[],
      automatic:{state:JSON.stringify(battle.state, (_, value) =>
        Object.prototype.toString.call(value) === '[object Set]' ? {$set:[...value]} : value)}};
    const store = {get:async () => room, update:async (_code, _revision, next) => { room = next; return true; }};
    const request = async (data, index = 0) => {
      const route = data ? 'TESTCASE/action' : 'TESTCASE';
      const response = await fightRequest(new Request('http://localhost/' + route, {
        method:data ? 'POST' : 'GET',
        headers:{Authorization:'Bearer ' + seats[index].token, 'Content-Type':'application/json'},
        body:data && JSON.stringify({...data, version:room.version})
      }), route, store, abilities);
      return response.json();
    };
    const initial = await request(firstAction);
    return {initial, request, choose:index => request({type:'choose', values:[index]})};
  }

  const lagras = 'DZ-SS22/296', rianorn = 'DZ-SS22/273';
  for (const reveal of [true, false]) {
    const search = await fixture({field:{vanguard:rianorn}, hand:entries(lagras), remainingMain:entries(starter,rianorn,fusionUnit)});
    let result = await search.request({type:'call', index:0, zone:'hand', slot:'frontLeft'});
    for (let step = 0; step < 2 && /コスト|カウンターブラスト/.test(result.prompt?.title); step++) {
      result = await search.choose(0);
    }
    const candidate = result.prompt.options.findIndex(option => option.id === rianorn);
    assert.ok(candidate >= 0);
    const waiting = await search.request(null, 1);
    assert.equal(waiting.prompt, null);
    assert.ok(!waiting.presentation.some(cue => cue.motions?.some(motion => motion.id === rianorn && motion.to === 'hand')));
    result = await search.request({type:'choose', values:reveal ? [candidate] : []});
    const publicView = await search.request(null, 1);
    const handMove = view => view.presentation.findLast(cue => cue.type === 'skill' && cue.id === lagras).motions.find(motion => motion.to === 'hand');
    assert.equal(handMove(result).id, result.players[0].piles.hand[0].id);
    const move = handMove(publicView);
    assert.equal(move.id, reveal ? rianorn : undefined);
    assert.equal(Boolean(move.reveal), reveal);
    assert.equal(move.faceDown, !reveal);
    assert.equal(move.index, undefined);
    assert.equal(publicView.players[0].piles.hand, 1);
  }

  const yuika='D-LBT03/014',gradeThree='DZ-BT01/010',gradeTwo='DZ-BT14/014',magnolia='DZ-SS22/272',komadret='DZ-SS22/289';
  const column=await fixture({field:{vanguard:gradeThree,backLeft:yuika},hand:entries(starter)},{field:{vanguard:gradeThree}});
  const initialPower=column.initial.players[0].piles.backLeft[0].attackPower;
  const called=await column.request({type:'call',zone:'hand',index:0,slot:'frontLeft'});
  assert.equal(called.players[0].piles.backLeft[0].attackPower,initialPower+5000,'登場したサークルとは別のユイカが誘発する');

  const rideIntoMagnolia=await fixture({field:{vanguard:gradeTwo},hand:entries(magnolia),drop:entries(komadret)},
    {field:{vanguard:gradeThree}},{type:'ride',zone:'hand',index:0});
  let riding=rideIntoMagnolia.initial;
  if(riding.prompt?.optional)riding=await rideIntoMagnolia.request({type:'choose',values:[]});
  assert.equal(riding.prompt.title,'コマドレットの効果を選ぶ');
  const placed=await rideIntoMagnolia.choose(riding.prompt.options.findIndex(option=>option.label.includes('ソウル')));
  assert.ok(placed.players[0].piles.soul.some(card=>card.id===komadret));
  assert.equal(placed.phase,'main');

  const virea = 'DZ-BT04/115', lutika = 'DZ-BT04/114';
  for (const zone of ['hand', 'field']) {
    const fight = await fixture({field:{vanguard:virea, frontLeft:starter}, hand:entries(lutika, starter)}, {},
      {type:'ride', zone:'hand', index:0});
    const {prompt} = fight.initial;
    assert.equal(prompt.title, 'ソウルに置くカード');
    assert.deepEqual(prompt.options.map(option => [option.id, option.zone, option.slot, option.side]), [
      [starter, 'hand', undefined, undefined], [starter, 'hand', undefined, undefined], [starter, 'field', 'frontLeft', 'player']
    ]);
    const result = await fight.choose(prompt.options.findIndex(option => option.zone === zone));
    assert.equal(result.players[0].piles.frontLeft[0]?.id, zone === 'field' ? undefined : starter);
    assert.equal(result.players[0].piles.hand.length, zone === 'hand' ? 1 : 2);
    assert.equal(result.players[0].piles.soul.at(-1).id, starter);
  }

  const unica = 'DZ-BT16/018', criticalTrigger = 'DZ-SD04/014', gaugeOrder = 'DZ-BT14/T02';
  const faceDown = cardId => ({cardId, count:1, faceDown:true});
  const publicCards = await fixture({field:{vanguard:unica, frontLeft:starter}, fieldConditions:{frontLeft:'locked'},
    damage:[faceDown(starter)], order:[faceDown(criticalTrigger)], hand:entries(light)},
  {field:{vanguard:starter, frontRight:fusionUnit}, fieldConditions:{frontRight:'locked'},
    damage:[faceDown(light)], order:[faceDown(gaugeOrder)]});
  for (const seat of [0, 1]) {
    const {players} = await publicCards.request(null, seat);
    for (const [index, zone, id] of [[0, 'damage', starter], [1, 'damage', light], [0, 'order', criticalTrigger],
      [1, 'order', gaugeOrder], [0, 'frontLeft', starter], [1, 'frontRight', fusionUnit]]) {
      const [card] = players[index].piles[zone];
      assert.equal(card.id, id, zone);
      assert.equal(card.down, true, zone);
    }
  }
  const phantom = publicCards.initial.menu.skills.find(rule => rule.id === unica && rule.label.includes('ファントム'));
  assert.ok(phantom);
  const flip = await publicCards.request({type:'ability', index:phantom.index});
  assert.equal(flip.prompt.title, '表にするカード');
  assert.deepEqual(flip.prompt.options.map(({id, label, faceDown}) => [id, label, faceDown]),
    [[criticalTrigger, cards.get(criticalTrigger).name, true]]);
  assert.equal((await publicCards.choose(0)).players[0].piles.order[0].down, false);

  {
    const hekko = 'DZ-BT14/046', gabelius = 'DZ-BT14/005';
    const zones = ['hand','drop','soul'];
    const resources = Object.fromEntries(zones.map(zone => [zone, entries(hekko,starter)]));
    for (const zone of zones) {
      const fight = await fixture({field:{vanguard:gabelius}, ...resources});
      const skill = fight.initial.menu.skills.find(rule => rule.id === gabelius && rule.label.includes('ファントム'));
      assert.ok(skill);
      const pending = await fight.request({type:'ability', index:skill.index});
      assert.equal(pending.prompt.groupByZone, true);
      assert.deepEqual(pending.prompt.options.map(({id,zone}) => [id,zone]),
        [[hekko,'hand'],[hekko,'soul'],[hekko,'drop']]);
      assert.equal((await fight.request(null, 1)).prompt, null);
      const finished = await fight.choose(pending.prompt.options.findIndex(option => option.zone === zone));
      assert.equal(finished.players[0].piles.bind[0].id, hekko);
      for (const source of zones) {
        assert.deepEqual(finished.players[0].piles[source].map(card => card.id), source === zone ? [starter] : [hekko,starter]);
      }
    }

    const bragdmire = 'DZ-BT13/011';
    const fight = await fixture({field:{vanguard:bragdmire}, ...resources, drop:entries(hekko), energy:3});
    const skill = fight.initial.menu.skills.find(rule => rule.id === bragdmire && rule.label.includes('ファントム'));
    assert.ok(skill);
    let result = await fight.request({type:'ability', index:skill.index});
    for (const zone of ['drop','soul']) {
      assert.equal(result.prompt.groupByZone, true);
      assert.equal(result.prompt.optional, false);
      result = await fight.choose(result.prompt.options.findIndex(option => option.zone === zone));
    }
    assert.equal(result.prompt.skipLabel, 'ここまでで確定');
    result = await fight.request({type:'choose', values:[]});
    assert.deepEqual(result.players[0].piles.bind.map(card => card.id), [hekko,hekko]);
    assert.deepEqual(result.players[0].piles.hand.map(card => card.id), [hekko,starter]);
  }

  const damageFight = await fixture({damage:entries(starter, light, starter), remainingMain:entries(criticalTrigger, criticalTrigger)});
  const damageSkill = damageFight.initial.menu.skills.find(rule => rule.id === light && rule.slot === 'damage:1');
  assert.ok(damageSkill);
  const damageResult = await damageFight.request({type:'ability', index:damageSkill.index});
  const damageMotion = damageResult.presentation.find(cue => cue.type === 'skill' && cue.id === light).motions.find(motion => motion.to === 'damage');
  assert.equal(damageMotion.from, 'deck');
  assert.equal(damageMotion.pileIndex, 2);
  assert.deepEqual(damageResult.players[0].piles.damage.map(card => card.id), [starter, starter, criticalTrigger]);
  assert.equal(damageResult.prompt, null);
  assert.ok(!damageResult.presentation.some(cue => cue.type === 'check' || cue.type === 'checkResult'));
  const [before] = damageFight.initial.players[0].piles.vanguard;
  const [after] = damageResult.players[0].piles.vanguard;
  assert.equal(after.attackPower, before.attackPower);
  assert.equal(after.criticalValue, before.criticalValue);

  const brediark = 'DZ-SS01/008', alphard = 'DZ-BT13/001';
  for (const [deckPosition, label] of [['top', '山札の上に置く'], ['bottom', '山札の下に置く']]) {
    const peek = await fixture({field:{vanguard:alphard}, hand:entries(brediark)}, {field:{vanguard:alphard}});
    let pending = await peek.request({type:'call', zone:'hand', index:0, slot:'frontLeft'});
    if (pending.prompt?.title.endsWith('の能力を使いますか？')) pending = await peek.choose(0);
    assert.equal(pending.prompt.title, '山札の上のカードを置く場所');
    assert.equal((await peek.request(null, 1)).prompt, null);
    const index = pending.prompt.options.findIndex(option => option.label === label);
    assert.ok(index >= 0);
    await peek.choose(index);
    const spectator = await peek.request(null, 1);
    assert.deepEqual(spectator.presentation.flatMap(cue => cue.motions || []).filter(motion => motion.deckPosition),
      [{side:'player', deckPosition}]);
  }

  const nexus = 'DZ-BT08/004';
  const hidden = await fixture({field:{vanguard:nexus}, soul:entries('DZ-BT02/004'),
    bind:[{cardId:fusionUnit, count:1, faceDown:true}]});
  assert.equal(hidden.initial.players[0].piles.bind[0].id, fusionUnit);
  const opponentBind = (await hidden.request(null, 1)).players[0].piles.bind[0];
  assert.equal(opponentBind.id, fusionUnit);
  assert.equal(opponentBind.down, true);
  const skill = hidden.initial.menu.skills.find(rule => rule.id === nexus);
  const reveal = await hidden.request({type:'ability', index:skill.index});
  assert.match(reveal.prompt.title, /裏向きのバインド/);
  assert.deepEqual(reveal.prompt.options.map(option => option.id), [fusionUnit, 'DZ-BT02/004']);
  assert.equal(reveal.prompt.options[0].label, cards.get(fusionUnit).name);
  assert.equal((await hidden.request(null, 1)).prompt, null);
  const nexusCircle = await hidden.choose(0);
  assert.equal(nexusCircle.prompt.circles, true);
  assert.equal(nexusCircle.prompt.callId, fusionUnit);
  assert.equal((await hidden.request(null, 1)).prompt, null);
  assert.equal((await hidden.choose(0)).players[0].piles.frontLeft[0].id, fusionUnit);
  const ended = await hidden.request({type:'concede'});
  assert.ok(ended.learning.steps.some(step => step.kind === 'abilityCost'));
  assert.deepEqual((await hidden.request(null, 1)).learning.steps, []);

  const drawTrigger = raw.find(card=>card.cardType==='トリガーユニット'&&card.triggerType==='ドロー').cardId;
  const finalAttack = await fixture({}, {damage:entries(...Array(5).fill(starter)),
    remainingMain:[{cardId:drawTrigger,count:1,positions:[1]},...entries(starter)],
    order:entries('DZ-BT14/T02'),drop:entries(starter)});
  await finalAttack.request({type:'advance'});
  const victory = await finalAttack.request({type:'attack', from:'vanguard', to:'vanguard'});
  assert.equal(victory.winner, 0);
  assert.equal(victory.prompt, null);
  assert.equal(victory.players[1].piles.damage.at(-1).id, drawTrigger);
  assert.equal(victory.players[1].piles.hand, 0);
  assert.equal(victory.players[1].piles.deck, 1);
  assert.equal(victory.players[1].piles.gauge.length, 0);
  assert.equal(victory.presentation.findLast(cue=>cue.type==='checkResult').skipTrigger, true);
  assert.equal(victory.learning.won, false);
  assert.equal(victory.learning.steps.at(-1).action, 'vanguard|vanguard|false');
  assert.equal((await finalAttack.request(null, 1)).learning.steps[0].mode, 'take');

  const greedonMasks = 'DZ-SS22/075';
  const greedonFight = await fixture({field:{vanguard:greedonMasks}, damage:entries(...Array(5).fill(starter)),
    remainingMain:entries(starter,starter,starter)},
  {field:{vanguard:'DZ-SS22/076',frontLeft:'DZ-BT01/010'}, damage:[], remainingMain:entries(starter,starter,starter,starter,starter)});
  for(let step=0;step<3;step++)await greedonFight.request({type:'advance'});
  for(let step=0;step<2;step++)await greedonFight.request({type:'advance'},1);
  const sixth = await greedonFight.request({type:'attack',from:'vanguard',to:'vanguard'},1);
  assert.equal(sixth.players[0].piles.damage.length,6);
  assert.equal(sixth.stage,'playing');
  const seventh = await greedonFight.request({type:'attack',from:'frontLeft',to:'vanguard'},1);
  assert.equal(seventh.players[0].piles.damage.length,7);
  assert.equal(seventh.stage,'ended');
  assert.equal(seventh.winner,1);
  assert.equal(seventh.note,'Aが7ダメージに達しました。');
  assert.equal(seventh.learning.won,true);

  const zeris = 'DZ-BT17/015', firstPhantom = 'DZ-BT13/001', secondPhantom = 'DZ-BT14/016';
  const divine = await fixture({field:{vanguard:zeris}, soul:entries(zeris), drop:entries(firstPhantom, secondPhantom)});
  const divineRule = divine.initial.menu.skills.find(rule => rule.id === zeris && rule.label.includes('ディヴァイン'));
  assert.ok(divineRule);
  let divineChoice = await divine.request({type:'ability', index:divineRule.index});
  for (const id of [firstPhantom, secondPhantom]) {
    assert.ok(!divineChoice.prompt.circles);
    const choiceIndex = divineChoice.prompt.options.findIndex(option => option.id === id);
    assert.ok(choiceIndex >= 0);
    divineChoice = await divine.choose(choiceIndex);
  }
  for (const [id, slot] of [[firstPhantom, 'frontLeft'], [secondPhantom, 'frontRight']]) {
    assert.equal(divineChoice.prompt.circles, true);
    assert.equal(divineChoice.prompt.callId, id);
    assert.equal((await divine.request(null, 1)).prompt, null);
    divineChoice = await divine.choose(divineChoice.prompt.options.findIndex(option => option.slot === slot));
  }
  assert.equal(divineChoice.players[0].piles.frontLeft[0].id, firstPhantom);
  assert.equal(divineChoice.players[0].piles.frontRight[0].id, secondPhantom);

  const inbaldio = 'DZ-BT04/008';
  const nebula = 'DZ-BT04/029', sentinel = 'D-BT06/050';
  const guardBatch = await fixture({}, {field:{vanguard:inbaldio}, gauge:entries(starter,starter,starter,starter),
    hand:entries(nebula,sentinel,starter,starter,light,fusionUnit)});
  await guardBatch.request({type:'advance'});
  await guardBatch.request({type:'attack', from:'vanguard', to:'vanguard'});
  const guardSelection = await guardBatch.request(null, 1);
  assert.equal(guardSelection.prompt.multiple, true);
  assert.equal(guardSelection.prompt.options.find(option=>option.id===nebula).shield, 20000);
  assert.equal(guardSelection.players[1].piles.guardian.length, 0);
  let guardsPlaced = await guardBatch.request({type:'choose',values:[0,1,2,3]},1);
  assert.deepEqual(guardsPlaced.players[1].piles.guardian.map(card=>card.id), [nebula,sentinel,starter,starter]);
  assert.ok(guardsPlaced.prompt);
  assert.ok(!guardsPlaced.presentation.some(cue=>cue.type==='check'));
  while (guardsPlaced.prompt) guardsPlaced = await guardBatch.request({type:'choose',values:[0]},1);
  const placedCue = guardsPlaced.presentation.find(cue=>cue.type==='guardiansPlaced');
  const sentinelCue = guardsPlaced.presentation.find(cue=>cue.type==='skill'&&cue.id===sentinel);
  const guardCue = guardsPlaced.presentation.find(cue=>cue.type==='guard');
  assert.ok(placedCue.seq < sentinelCue.seq && sentinelCue.seq < guardCue.seq);
  assert.equal(guardCue.guarded.hitPrevented, true);
  assert.ok(guardsPlaced.presentation.find(cue=>cue.type==='guardResult').blocked);

  const gauge = await fixture({field:{vanguard:inbaldio}, order:entries('DZ-BT14/T02'), drop:entries(light, starter),
    gauge:[...entries(starter), {cardId:fusionUnit, count:1, faceDown:true}]});
  assert.deepEqual(gauge.initial.players[0].piles.gauge.map(({id, down}) => [id, down]),
    [[starter, false], [fusionUnit, true]]);
  const spectator = await gauge.request(null, 1);
  assert.deepEqual(spectator.players[0].piles.gauge.map(({id, down}) => [id, down]),
    [[starter, false], [undefined, true]]);
  const gaugeSkill = gauge.initial.menu.skills.find(rule => rule.id === inbaldio);
  assert.ok(gaugeSkill);
  assert.equal(gaugeSkill.event,'main');
  const chooseGauge = await gauge.request({type:'ability', index:gaugeSkill.index});
  assert.match(chooseGauge.prompt.title, /自己改修ゲージ/);
  assert.equal(chooseGauge.prompt.source.id, inbaldio);
  assert.match(chooseGauge.prompt.source.text, /ゲージ/);
  assert.equal((await gauge.request(null, 1)).prompt, null);
  assert.equal(chooseGauge.prompt.skipLabel, '置かない');
  assert.equal(chooseGauge.prompt.options[0].id, light);
  const chooseCall = await gauge.choose(0);
  if (chooseCall.prompt) await gauge.request({type:'choose', values:[]});
  for (const seat of [0, 1]) {
    const updated = await gauge.request(null, seat);
    assert.equal(updated.players[0].piles.gauge.at(-1).id, light);
    const motion = updated.presentation.flatMap(cue => cue.motions || []).find(move => move.to === 'gauge');
    assert.equal(motion?.id, light);
    assert.ok(!motion.faceDown);
  }

  const skipGauge = await fixture({field:{vanguard:inbaldio}, drop:entries(light), gauge:entries(starter, starter)});
  const skipGaugeSkill = skipGauge.initial.menu.skills.find(rule => rule.id === inbaldio);
  const oneGaugeOption = await skipGauge.request({type:'ability', index:skipGaugeSkill.index});
  assert.equal(oneGaugeOption.prompt.optional, true);
  assert.equal(oneGaugeOption.prompt.skipLabel, '置かない');
  assert.deepEqual(oneGaugeOption.prompt.options.map(option => option.id), [light]);
  const callAfterSkip = await skipGauge.request({type:'choose', values:[]});
  const pickCallCircle = await skipGauge.choose(0);
  assert.match(callAfterSkip.prompt.title, /カードを選ぶ/);
  assert.equal(callAfterSkip.prompt.source.id, inbaldio);
  assert.equal(pickCallCircle.prompt.source.id, inbaldio);
  const finishedWithoutGauge = await skipGauge.choose(0);
  assert.equal(finishedWithoutGauge.players[0].piles[pickCallCircle.prompt.options[0].slot][0].id, starter);
  assert.ok(!finishedWithoutGauge.menu.skills.some(rule=>rule.id===inbaldio && rule.event==='main'));
  assert.equal(finishedWithoutGauge.players[0].piles.gauge.length, 2);
  assert.equal(finishedWithoutGauge.players[0].piles.drop.at(-1).id, light);

  const causalityOrder = 'DZ-BT05/051';
  const causality = await fixture({field:{vanguard:'DZ-BT05/005'}, hand:entries(causalityOrder)});
  const optionalCharge = await causality.request({type:'order', zone:'hand', index:0});
  assert.equal(optionalCharge.prompt.title, '追加処理：ソウルチャージ（1）');
  assert.equal(optionalCharge.prompt.source.id, causalityOrder);
  assert.match(optionalCharge.prompt.source.text, /時刻印ゲージ/);
  const settledOrder = await causality.choose(0);
  assert.ok(settledOrder.presentation.some(cue => cue.type === 'skill' && cue.id === causalityOrder));

  const damageGauge = await fixture({field:{vanguard:inbaldio}, remainingMain:entries(starter, starter, starter, starter)},
    {order:entries('DZ-BT14/T02'), drop:entries(light)});
  await damageGauge.request({type:'advance'});
  const attackWaiting = await damageGauge.request({type:'attack', from:'vanguard', to:'vanguard'});
  assert.equal(attackWaiting.prompt, null);
  const damageGaugePrompt = await damageGauge.request(null, 1);
  assert.equal(damageGaugePrompt.prompt?.skipLabel, '置かない', JSON.stringify({stage:attackWaiting.stage, note:attackWaiting.note, cues:attackWaiting.presentation.map(cue => cue.type)}));
  assert.deepEqual(damageGaugePrompt.prompt.options.map(option => option.id), [light]);
  const damageGaugeSkipped = await damageGauge.request({type:'choose', values:[]}, 1);
  assert.equal(damageGaugeSkipped.players[1].piles.damage.length, 2);
  assert.equal(damageGaugeSkipped.players[1].piles.gauge.length, 0);
  assert.equal(damageGaugeSkipped.players[1].piles.drop[0].id, light);

  const trickstar = 'D-SD01/009', erger = 'D-BT02/002', expecta = 'D-BT03/001';
  const dressFight = await fixture({field:{vanguard:inbaldio,frontLeft:trickstar}, hand:entries(erger,expecta),
    markers:{frontLeft:[light]}});
  const callErger = dressFight.initial.menu.cards.find(card => card.index === 0 && card.type === 'call');
  assert.deepEqual(callErger.dress, {frontLeft:[{type:'overDress', sources:['frontLeft']}]});
  const dressed = await dressFight.request({type:'call', zone:'hand', index:0, slot:'frontLeft', dress:['frontLeft']});
  assert.equal(dressed.players[0].piles.frontLeft[0].id, erger);
  const redressed = await dressFight.request({type:'call', zone:'hand', index:0, slot:'frontLeft', dress:['frontLeft']});
  assert.equal(redressed.players[0].piles.frontLeft[0].id, expecta);
  for (const seat of [0, 1]) {
    const updated = await dressFight.request(null, seat);
    assert.deepEqual(updated.players[0].dressUnits.frontLeft.cards, [trickstar, erger]);
    assert.deepEqual(updated.players[0].markers.frontLeft, [light]);
    assert.deepEqual(updated.presentation.filter(cue => cue.type === 'place').at(-1).dressCards, [trickstar, erger]);
    assert.equal(updated.presentation.filter(cue => cue.type === 'place').at(-1).retired, undefined);
    assert.ok(!updated.players[0].piles.drop.some(card => card.id === trickstar));
  }
  const moved = await dressFight.request({type:'swap', slot:'frontLeft'});
  assert.equal(moved.players[0].piles.backLeft[0].id, expecta);
  assert.deepEqual(moved.players[0].dressUnits.backLeft.cards, [trickstar, erger]);
  assert.deepEqual(moved.players[0].markers.frontLeft, [light]);

  const dragon = 'D-BT13/019', bram = 'DZ-SS22/009';
  const crossFight = await fixture({field:{vanguard:inbaldio,frontLeft:trickstar,backLeft:dragon}, hand:entries(bram)});
  const crossCall = crossFight.initial.menu.cards.find(card => card.type === 'call');
  assert.deepEqual(crossCall.dress.frontRight, [{type:'crossOverDress', sources:['frontLeft','backLeft']}]);
  const cross = await crossFight.request({type:'call', zone:'hand', index:0, slot:'frontRight', dress:['frontLeft','backLeft']});
  assert.equal(cross.players[0].piles.frontRight[0].id, bram);
  assert.deepEqual(cross.players[0].dressUnits.frontRight.cards, [trickstar, dragon]);
  assert.equal(cross.players[0].piles.frontLeft.length + cross.players[0].piles.backLeft.length, 0);

  const phantomZeris='DZ-BT14/016',zerisToken='D-PR/1673';
  const tokenFight=await fixture({field:{vanguard:phantomZeris},remainingMain:entries(starter,starter,starter)},
    {remainingMain:entries(starter,starter,starter)});
  const summonRule=tokenFight.initial.menu.skills.find(skill=>skill.id===phantomZeris&&skill.label.includes('トークン'));
  assert.ok(summonRule);
  const summon=await tokenFight.request({type:'ability',index:summonRule.index});
  assert.equal(summon.prompt.options[0].slot,'backCenter');
  const summoned=await tokenFight.choose(0);
  assert.equal(summoned.players[0].piles.backCenter[0].attackPower,13000);
  const advance=(seat)=>tokenFight.request({type:'advance'},seat);
  const battlePhase=await advance(0);
  assert.ok(battlePhase.menu.attackers.some(attacker=>attacker.slot==='backCenter'));
  const attack=await tokenFight.request({type:'attack',from:'backCenter',to:'vanguard'});
  const drive=attack.presentation.filter(cue=>cue.type==='check'&&cue.label==='ドライブチェック');
  assert.deepEqual(drive.map(cue=>[cue.id,cue.number,cue.total]),[[starter,1,1]]);
  assert.deepEqual(attack.players[0].piles.hand.map(card=>card.id),[starter]);
  assert.equal(attack.players[0].piles.backCenter[0].rest,true);
  await advance(0);
  const opponentRide=await advance(0);
  assert.equal(opponentRide.turn,1);
  assert.equal(opponentRide.players[0].piles.backCenter[0].id,zerisToken);
  await advance(1);
  await advance(1);
  await advance(1);
  await advance(1);
  const nextTurn=await tokenFight.request(null,0);
  assert.equal(nextTurn.turn,0);
  assert.deepEqual(nextTurn.players[0].piles.backCenter,[]);
  assert.ok(!nextTurn.players[0].piles.drop.some(card=>card.id===zerisToken));

  const ahsha='DZ-SS21/001',dream='DZ-SS21/017',arborea='DZ-SS21/018',padmini='DZ-SS21/008',crest='DZ-SS21/T01';
  const stride=await fixture({field:{vanguard:ahsha},damage:[],hand:entries(padmini,ahsha),gDeck:entries(dream,arborea,arborea),ahshaCrest:crest},
    {field:{vanguard:inbaldio}});
  assert.equal(stride.initial.prompt.title,'超越するGユニットを選択');
  assert.deepEqual(stride.initial.prompt.options.map(option=>option.id),[dream,arborea]);
  const beforeStride=await stride.request(null,1);
  assert.equal(beforeStride.prompt,null);
  assert.equal(beforeStride.players[0].piles.g.length,3);
  assert.ok(beforeStride.players[0].piles.g.every(card=>card.down&&!card.id));
  const strideCost=await stride.choose(1);
  assert.match(strideCost.prompt.title,/超越のコスト/);
  assert.deepEqual(strideCost.prompt.strideCost,{minimum:3,maxCards:2});
  const strideGradeIndex = strideCost.prompt.options.findIndex(option=>option.id===padmini);
  assert.equal(strideCost.prompt.options[strideGradeIndex].strideGrade,3);
  await stride.choose(strideGradeIndex);
  const duringStride=(await stride.request(null,1)).players[0];
  assert.deepEqual(duringStride.heart,{id:ahsha});
  assert.equal(duringStride.piles.vanguard[0].id,arborea);
  assert.equal(duringStride.piles.g.length,2);
  assert.ok(duringStride.piles.g.every(card=>card.down&&!card.id));
  assert.ok(duringStride.piles.drop.some(card=>card.id===padmini));
  await stride.request({type:'advance'});
  await stride.request({type:'advance'});
  const returned=(await stride.request(null,1)).players[0];
  assert.equal(returned.heart,null);
  assert.equal(returned.piles.vanguard[0].id,ahsha);
  assert.deepEqual(returned.piles.g.map(card=>[card.down,card.id]),[[true,undefined],[true,undefined],[false,arborea]]);

  const grade1='DZ-SS21/003',grade2='DZ-SS21/002';
  const multipleStride=await fixture({field:{vanguard:ahsha},hand:entries(grade1,grade2,grade1),
    gDeck:entries(arborea),ahshaCrest:crest,generator:entries('DZ-SD01/005')},{field:{vanguard:inbaldio}});
  const cost=await multipleStride.choose(0);
  const options=cost.prompt.options;
  assert.deepEqual(options.map(option=>option.strideGrade),[1,2,1]);
  await assert.rejects(multipleStride.choose(0),/グレードや枚数/);
  const paid=await multipleStride.request({type:'choose',values:[0,1,2]});
  assert.equal(paid.players[0].piles.vanguard[0].id,arborea);
  assert.equal(paid.players[0].generator,'DZ-SD01/005');
  assert.equal(paid.players[0].piles.drop.filter(card=>card.id===grade1 || card.id===grade2).length,3);

  for (const [vanguard, resources, target] of [
    ['DZ-BT13/008', {hand:entries(light), drop:entries(fusionUnit)}, fusionUnit],
    ['DZ-BT02/013', {energy:5, drop:entries('D-BT01/055', starter)}, starter],
    ['D-BT01/009', {drop:entries(starter)}, starter],
    ['D-BT10/013', {soul:entries('DZ-BT13/008'), drop:entries(starter)}, starter]
  ]) {
    const fight = await fixture({field:{vanguard}, ...resources});
    const rule = fight.initial.menu.skills.find(rule => rule.id === vanguard);
    assert.ok(rule, vanguard);
    let position = await fight.request({type:'ability', index:rule.index});
    if (position.prompt?.options[0]?.id === target) position = await fight.choose(0);
    assert.equal(position.prompt.circles, true, vanguard);
    assert.deepEqual(position.prompt.options.find(option => option.slot === 'backRight'),
      {label:'右後列', side:'player', zone:'circle', slot:'backRight'});
    const chosen = position.prompt.options.findIndex(option => option.slot === 'backRight');
    const resolved = await fight.choose(chosen);
    assert.equal(resolved.players[0].piles.backRight[0].id, target, vanguard);
    assert.ok(!resolved.menu.skills.some(skill => skill.id === vanguard), vanguard);
  }

  engine.custom.push({id:'test-lock', cardId:starter, kind:'lock', from:'hand', target:'own', amount:0});
  const lockFight = await fixture({field:{vanguard:starter, frontLeft:fusionUnit}, fieldConditions:{frontLeft:'rest'}});
  const lockSkill = lockFight.initial.menu.skills.find(skill => skill.slot === 'vanguard' && skill.label === '呪縛');
  assert.ok(lockSkill);
  const lockChoice = await lockFight.request({type:'ability', index:lockSkill.index});
  assert.equal(lockChoice.prompt.options[0].id, fusionUnit);
  await lockFight.choose(0);
  for (const seat of [0, 1]) {
    const locked = await lockFight.request(null, seat);
    const motion = locked.presentation.find(cue => cue.type === 'skill' && cue.title === '呪縛').motions[0];
    assert.deepEqual([motion.sourceSide, motion.sourceSlot, motion.side, motion.slot, motion.lock],
      ['player', 'vanguard', 'player', 'frontLeft', true]);
    assert.equal(locked.players[0].piles.frontLeft[0].down, true);
    assert.equal(locked.players[0].piles.frontLeft[0].rest, false);
  }
  await lockFight.request({type:'advance'});
  const beforeUnlock = await lockFight.request({type:'advance'});
  assert.equal(beforeUnlock.players[0].piles.frontLeft[0].down, true);
  const unlocked = await lockFight.request({type:'advance'});
  const unlockCue = unlocked.presentation.find(cue => cue.type === 'unlock');
  assert.deepEqual(unlockCue.slots, ['frontLeft']);
  assert.equal(unlockCue.side, 'player');
  assert.ok(unlocked.presentation.some(cue => cue.type === 'turn' && cue.seq > unlockCue.seq));
  assert.equal(unlocked.players[0].piles.frontLeft[0].down, false);

  engine.custom.at(-1).target = 'enemy';
  const enemyLock = await fixture({}, {field:{vanguard:starter, backRight:fusionUnit}});
  const enemyLockSkill = enemyLock.initial.menu.skills.find(skill => skill.label === '呪縛');
  await enemyLock.request({type:'ability', index:enemyLockSkill.index});
  await enemyLock.choose(0);
  const enemyView = await enemyLock.request(null, 1);
  const enemyMotion = enemyView.presentation.find(cue => cue.type === 'skill' && cue.title === '呪縛').motions[0];
  assert.deepEqual([enemyMotion.sourceSide, enemyMotion.sourceSlot, enemyMotion.side, enemyMotion.slot, enemyMotion.lock],
    ['player', 'vanguard', 'opponent', 'backRight', true]);
  await enemyLock.request({type:'advance'});
  await enemyLock.request({type:'advance'});
  const enemyTurn = await enemyLock.request({type:'advance'});
  assert.equal(enemyTurn.players[1].piles.backRight[0].down, true);
  assert.ok(!enemyTurn.presentation.some(cue => cue.type === 'unlock'));

  const altisaria = 'DZ-SS22/356', mania = 'DZ-SS22/412';
  const maniaFight = await fixture({field:{vanguard:altisaria}, hand:entries(mania), energy:3},
    {field:{vanguard:altisaria, frontRight:fusionUnit}, fieldConditions:{frontRight:'rest'}});
  const musicSkill = maniaFight.initial.menu.skills.find(skill => skill.id === altisaria);
  assert.ok(musicSkill);
  let music = await maniaFight.request({type:'ability', index:musicSkill.index});
  for (let step = 0; music.prompt && step < 4; step++) {
    const choice = music.prompt.options.findIndex(option => option.id === mania || option.slot === 'frontRight');
    music = await maniaFight.choose(choice >= 0 ? choice : 0);
  }
  assert.equal(music.prompt, null);
  for (const seat of [0, 1]) {
    const view = await maniaFight.request(null, seat);
    const lockCue = view.presentation.find(cue => cue.type === 'skill' && cue.id === mania);
    const lockMotion = lockCue.motions.find(motion => motion.lock);
    assert.deepEqual([lockMotion.sourceSide, lockMotion.sourceSlot, lockMotion.sourceId, lockMotion.side, lockMotion.slot, lockMotion.id],
      ['player', 'order:0', mania, 'opponent', 'frontRight', fusionUnit]);
    assert.ok(view.presentation.some(cue => cue.seq < lockCue.seq && cue.motions?.some(motion => motion.id === mania && motion.to === 'order')));
    assert.equal(view.players[1].piles.frontRight[0].down, true);
  }

  const overcall = await fixture({field:{vanguard:fusionUnit,frontLeft:starter}, hand:entries(fusionUnit)});
  await overcall.request({type:'call',zone:'hand',index:0,slot:'frontLeft'});
  for (const seat of [0, 1]) {
    const view = await overcall.request(null,seat);
    const placement = view.presentation.find(cue => cue.type === 'place');
    assert.equal(placement.id, fusionUnit);
    assert.equal(placement.retired, starter);
    assert.ok(!view.presentation.some(cue => cue.type === 'toDrop' && cue.zone === 'field'));
    assert.equal(view.players[0].piles.drop.at(-1).id, starter);
  }

  engine.custom.push({id:'test-overcall',cardId:starter,kind:'call',from:'hand',target:'own',amount:0});
  const skillOvercall = await fixture({field:{vanguard:starter,frontLeft:starter},hand:entries(fusionUnit)});
  const callSkill = skillOvercall.initial.menu.skills.find(skill=>skill.label==='コール');
  const callTargets = await skillOvercall.request({type:'ability',index:callSkill.index});
  const calledOver = await skillOvercall.choose(callTargets.prompt.options.findIndex(option=>option.slot==='frontLeft'));
  const motions = calledOver.presentation.find(cue=>cue.type==='skill' && cue.title==='コール').motions;
  assert.deepEqual(motions.map(({id,from,to,reason})=>[id,from,to,reason]),[
    [starter,'frontLeft','drop','rule'], [fusionUnit,'hand','frontLeft',undefined]
  ]);

  const shadow = 'DZ-SS22/T02', shout = 'DZ-SS22/411';
  const shadowFight = await fixture({field:{vanguard:altisaria, frontLeft:starter, backLeft:zerisToken, backRight:shadow},
    hand:entries(shout,starter), drop:entries(fusionUnit), energy:3, remainingMain:entries(starter,starter,starter,starter)});
  const shadowSummon = shadowFight.initial.menu.skills.find(skill => skill.id === altisaria);
  assert.ok(shadowSummon);
  let tokens = await shadowFight.request({type:'ability', index:shadowSummon.index});
  for (let step = 0; tokens.prompt && step < 5; step++) {
    const option = tokens.prompt.options.findIndex(option => option.id === shout || option.slot === 'backLeft');
    tokens = await shadowFight.choose(option >= 0 ? option : 0);
  }
  assert.equal(tokens.prompt, null);
  const externalCall = tokens.presentation.find(cue => cue.id === shout).motions;
  assert.ok(externalCall.some(motion => motion.id === shadow && motion.from === 'external' && motion.to === 'backLeft'));
  assert.equal(tokens.players[0].piles.backLeft[0].id, shadow);
  assert.deepEqual(tokens.players[0].piles.drop.map(card => card.id), [fusionUnit]);
  tokens = await shadowFight.request({type:'call', zone:'hand', index:0, slot:'backRight'});
  assert.equal(tokens.presentation.findLast(cue => cue.type === 'place').retired, shadow);
  assert.deepEqual(tokens.players[0].piles.drop.map(card => card.id), [fusionUnit]);
  tokens = await shadowFight.request({type:'advance'});
  assert.equal(tokens.menu.attackers.find(unit => unit.slot === 'frontLeft').boost, true);
  tokens = await shadowFight.request({type:'attack', from:'frontLeft', to:'vanguard', boost:true});
  assert.equal(tokens.players[0].piles.backLeft[0].rest, true);
  assert.equal(tokens.presentation.findLast(cue => cue.type === 'guard').declared.units.player.frontLeft,
    Number(cards.get(starter).power) + Number(cards.get(shadow).power));

  const customTokenCall = await fixture({field:{vanguard:starter,frontLeft:shadow}, hand:entries(fusionUnit)});
  const replacementSkill = customTokenCall.initial.menu.skills.find(skill => skill.label === 'コール');
  const replacementTargets = await customTokenCall.request({type:'ability', index:replacementSkill.index});
  const replacement = await customTokenCall.choose(replacementTargets.prompt.options.findIndex(option => option.slot === 'frontLeft'));
  assert.equal(replacement.players[0].piles.frontLeft[0].id, fusionUnit);
  assert.deepEqual(replacement.players[0].piles.drop, []);

  for (const restoreByRide of [true, false]) {
    const brag = 'DZ-BT02/004', nextVanguard = 'D-BT01/021';
    const divineFight = await fixture({field:{vanguard:brag},bind:[{cardId:starter,count:8,faceDown:true}],remainingMain:[{cardId:starter,count:8}]},
      {hand:entries(nextVanguard),remainingMain:[{cardId:starter,count:8}]});
    await divineFight.request({type:'advance'});
    const activation = await divineFight.request({type:'attack',from:'vanguard',to:'vanguard'});
    assert.match(activation.prompt.title,/ブラグドマイヤー/);
    let resolved = await divineFight.choose(0);
    if (resolved.waitingFor === 1) resolved = await divineFight.request({type:'choose',values:[]},1);
    assert.equal(resolved.blangdmireSource,'player');
    const fieldCue = resolved.presentation.find(cue=>cue.type==='blangdmireField');
    assert.equal(fieldCue.side,'player');
    assert.ok(resolved.presentation.some(cue=>cue.type==='skill' && cue.divine && cue.seq<fieldCue.seq));
    assert.equal((await divineFight.request(null,1)).blangdmireSource,'player');
    await divineFight.request({type:'advance'});
    const opponentTurn = await divineFight.request({type:'advance'});
    assert.equal(opponentTurn.blangdmireSource,'player');

    let restored;
    if (restoreByRide) {
      restored = await divineFight.request({type:'ride',zone:'hand',index:0},1);
    } else {
      for (let i=0;i<4;i++) restored = await divineFight.request({type:'advance'},1);
    }
    assert.equal(restored.blangdmireSource,null);
    const restoredCue = restored.presentation.findLast(cue=>cue.type==='blangdmireField');
    assert.equal(restoredCue.side,null);
    if (restoreByRide) {
      assert.equal(restoredCue.expired,undefined);
      assert.ok(restored.presentation.some(cue=>cue.type==='place' && cue.id===nextVanguard && cue.seq<restoredCue.seq));
    } else {
      assert.equal(restoredCue.expired,true);
      assert.ok(restored.presentation.some(cue=>cue.type==='turn' && cue.seq>restoredCue.seq));
    }
  }
});

test('能力ありのオンライン対戦で、入力の担当、能力の解決、チェック、チャットを同期する', {timeout:30_000}, async t => {
  const server = spawn(process.execPath, ['free-fight-server.mjs'], {cwd:root,
    env:{...process.env, PORT:'0', HOST:'127.0.0.1'}, stdio:['ignore', 'pipe', 'inherit']});
  t.after(() => server.kill());
  const [output] = await once(server.stdout, 'data');
  const base = /http:\/\/127\.0\.0\.1:\d+/.exec(output.toString())?.[0];
  assert.ok(base, output.toString());
  const rules = await fetch(base + '/VG-rule.html').then(response => response.text());
  assert.match(rules, /id="mission-title"[\s\S]+id="free-fight-title"/);
  const lobby = await fetch(base + '/VGミッションファイト/free-fight.html?mode=online').then(response => response.text());
  assert.doesNotMatch(lobby, /free-fight-table|id="room"/);
  const arena = await fetch(base + '/VGミッションファイト/VG-mission.html?free=online').then(response => response.text());
  const npcArena = await fetch(base + '/VGミッションファイト/VG-mission.html?free=npc').then(response => response.text());
  assert.equal(arena, npcArena);
  for (const page of [lobby, arena]) {
    assert.doesNotMatch(page, /id="learning-data"|learning-(?:view|judgments)\.js|mission-learning\.css/);
  }
  const development = base + '/登録・開発/';
  async function requestPublicHost(url) {
    const response = await new Promise((resolve, reject) => {
      get(new URL(url), {headers:{Host:'public.example'}}, resolve).on('error', reject);
    });
    response.setEncoding('utf8');
    let body = '';
    for await (const chunk of response) body += chunk;
    return {body, status:response.statusCode};
  }
  const developmentIndex = await fetch(development + 'index.html').then(response => response.text());
  assert.doesNotMatch(developmentIndex, /<template id="local-development-tools">/);
  assert.match(developmentIndex, /href="登録・開発\/learning-history"/);
  const panel = await fetch(development + 'learning-history');
  assert.equal(panel.status, 200);
  assert.equal(panel.headers.get('Cache-Control'), 'no-store');
  const learningPage = await panel.text();
  assert.match(learningPage, /<main id="learning-page">[\s\S]*id="learning-history"/);
  assert.doesNotMatch(learningPage, /<dialog\b|aria-haspopup="dialog"|学習履歴を開く/);
  const learningView = await fetch(development + 'learning-history/view.js').then(response => response.text());
  assert.match(learningView, /void loadPublic\(\)/);
  assert.doesNotMatch(learningView, /showModal\(/);
  for (const file of ['view.js', 'judgments.js', 'style.css']) {
    assert.equal((await fetch(development + 'learning-history/' + file)).status, 200);
    assert.equal((await requestPublicHost(development + 'learning-history/' + file)).status, 404);
  }
  const publicIndex = await requestPublicHost(development + 'index.html');
  const localTemplate = /<template id="local-development-tools">[\s\S]*?<\/template>/.exec(publicIndex.body)?.[0] ?? '';
  assert.match(localTemplate, /href="登録・開発\/learning-history"/);
  assert.match(localTemplate, /href="登録・開発\/bug-reports"/);
  assert.doesNotMatch(publicIndex.body.replace(localTemplate, ''), /href="登録・開発\/(?:learning-history|bug-reports)"/);
  assert.equal((await requestPublicHost(development + 'server-status')).status, 404);
  for (const origin of ['null', 'http://localhost:3000', 'https://public.example']) {
    const response = await fetch(development + 'server-status', {headers:{Origin:origin}});
    assert.equal(await response.text(), 'VG development server');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin === 'https://public.example' ? null : origin);
    for (const path of ['learning-history', 'bug-reports']) {
      const page = await fetch(development + path, {headers:{Origin:origin}});
      assert.equal(page.headers.get('Access-Control-Allow-Origin'), null);
      await page.body.cancel();
    }
  }
  assert.equal((await requestPublicHost(development + 'learning-history')).status, 404);
  assert.match(developmentIndex, /href="登録・開発\/bug-reports"/);
  for (const path of ['bug-reports', 'bug-reports/view.js', 'bug-reports/style.css']) {
    assert.equal((await fetch(development + path)).status, 200);
    assert.equal((await requestPublicHost(development + path)).status, 404);
  }
  assert.equal((await requestPublicHost(development + 'bug-reports/public')).status, 404);
  assert.equal((await fetch(development + 'bug-reports/public', {headers:{'Sec-Fetch-Site':'cross-site'}})).status, 404);
  const screenshotPath = development + 'bug-reports/screenshot/12345678-0000-4000-8000-123456789abc';
  assert.equal((await requestPublicHost(screenshotPath)).status, 404);
  assert.equal((await fetch(screenshotPath, {headers:{'Sec-Fetch-Site':'cross-site'}})).status, 404);
  assert.equal((await fetch(base + '/free-fight-development/learning.css')).status, 404);
  const learnArena = await fetch(base + '/VGミッションファイト/VG-mission.html?learn=D').then(response => response.text());
  assert.equal(arena, learnArena);
  assert.match(arena, /id="field"/);
  assert.match(arena, /id="online-room-invite" hidden/);
  assert.match(arena, /free-fight-chat\.js/);
  assert.match(arena, /free-fight-arena\.js/);
  assert.match(arena, /free-fight-janken-rules\.js/);
  assert.match(lobby, /bug-report\.js/);
  assert.match(arena, /data-bug-report hidden/);
  const jankenScript = await fetch(base + '/VGミッションファイト/free-fight-janken-rules.js').then(response => response.text());
  assert.match(jankenScript, /✊.*\r?\n.*✌️.*\r?\n.*✋/u);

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
  const deck = id => ({format:'D', starter:'DZ-BT14/113', main:Array(50).fill(id),
    ride:['DZ-BT14/112', 'DZ-BT14/110', 'DZ-BT17/015'], g:[]});
  const host = await request('create', {data:{name:'ホスト', deck:deck('DZ-BT14/116')}, status:201});
  const path = host.code;
  assert.match(path, /^[A-HJ-NP-Z2-9]{8}$/);
  const source = readFileSync(resolve(root, 'VGミッションファイト/free-fight-arena.js'), 'utf8');
  let roomUpdate, watchUpdate;
  const client = vm.runInNewContext(source + '\nFreeFightArena', {
    AbortController, AbortSignal,
    sessionStorage:{getItem:() => host.token},
    FreeFightConnection:{
      validCode:() => true,
      tokenKey:code => code,
      request:(url, {auth}) => request(url, {token:auth}),
      watch(_code, _token, _signal, handler) { watchUpdate = handler.update; }
    },
    FreeFightChat:{create:() => ({update() {}})}
  }).connect(path, {update:state => { roomUpdate = state; }, status() {}});
  client.start(await client.load());
  assert.equal(roomUpdate.stage, 'waiting');
  assert.equal(client.board.state.player.deck.length, 50);
  assert.equal(client.board.state.opponent.deck.length, 0);
  assert.equal(client.board.state.opponent.field.vanguard, undefined);
  assert.equal(client.canAct, false);

  const guest = await request(path + '/join', {data:{name:'ゲスト', deck:deck('DZ-BT13/143')}});
  const poll = (seat, since) => request(path + '?since=' + since, {token:seat.token});
  const action = (seat, version, data, status) => request(path + '/action', {token:seat.token, data:{...data, version}, status});
  const throwHand = (hand, round = 1) => ({type:'janken', hand, round});
  const chooseOrder = (order, round = 2) => ({type:'jankenOrder', order, round});
  assert.deepEqual(await request(path), {format:'D', stage:'opening'});
  await request(path + '?since=0', {token:'invalid', status:401});
  const opening = await poll(host, host.state.revision);
  watchUpdate(opening);
  assert.equal(roomUpdate.stage, 'opening');
  assert.equal(client.board.state.opponent.field.vanguard, client.hidden);
  assert.equal(opening.players[1].piles.hand, 0);
  assert.equal(opening.players[0].piles.hand.length, 0);
  assert.deepEqual(Array.from(client.board.state.player.rideDeck), deck('DZ-BT14/116').ride);
  assert.deepEqual(Array.from(client.board.state.opponent.rideDeck), Array(3).fill(client.hidden));
  assert.equal(opening.players[1].piles.ride[0].id, undefined);
  assert.equal(opening.players[1].piles.vanguard[0].id, undefined);
  assert.ok(opening.players.every(player => player.starterId === undefined));
  assert.ok(guest.state.players.every(player => player.starterId === undefined));
  assert.equal(guest.state.players[0].piles.deck, 50);
  await action(host, opening.version, {type:'mulligan', keys:[]}, 409);
  await action(host, opening.version, chooseOrder('first', 1), 409);
  const chosen = await action(host, opening.version, throwHand('rock'));
  assert.deepEqual(chosen.janken, {round:1, submitted:true, result:null, first:null});
  const guestWaiting = await request(path, {token:guest.token});
  assert.deepEqual(guestWaiting.janken, {round:1, submitted:false, result:null, first:null});
  await action(host, chosen.version, throwHand('paper'), 409);
  const draw = await action(guest, opening.version, throwHand('rock'));
  assert.deepEqual(draw.janken, {round:2, submitted:false, result:{hands:['rock', 'rock'], winner:null}, first:null});
  await action(guest, draw.version, throwHand('paper'), 409);
  await Promise.all([
    action(host, draw.version, throwHand('paper', 2)),
    action(guest, draw.version, throwHand('rock', 2))
  ]);
  const result = await request(path, {token:host.token});
  assert.deepEqual(result.janken, {round:2, submitted:false, result:{hands:['paper', 'rock'], winner:0}, first:null});
  assert.equal(result.players[0].piles.hand.length, 0);
  assert.equal(result.players[1].piles.hand, 0);
  await action(guest, result.version, chooseOrder('first'), 409);
  await action(host, result.version, chooseOrder('first', 1), 409);
  await action(host, result.version, chooseOrder('invalid'), 400);
  await action(host, result.version, {type:'mulligan', keys:[]}, 409);
  const losingView = poll(guest, result.revision);
  const dealt = await action(host, result.version, chooseOrder('second'));
  assert.equal(dealt.janken.first, 1);
  assert.deepEqual((await losingView).janken, dealt.janken);
  await action(host, dealt.version, chooseOrder('first'), 409);
  assert.equal(dealt.players[1].piles.hand, 5);
  assert.ok(dealt.players[0].piles.hand.every(card => card.id === 'DZ-BT14/116'));

  const replaced = dealt.players[0].piles.hand[0].key;
  await Promise.all([
    action(host, dealt.version, {type:'mulligan', keys:[replaced]}),
    action(guest, dealt.version, {type:'mulligan', keys:[]})
  ]);
  const playing = await request(path, {token:host.token});
  assert.equal(playing.stage, 'playing');
  assert.equal(playing.players[1].piles.vanguard[0].id, 'DZ-BT14/113');
  assert.deepEqual(playing.players.map(player => player.starterId), ['DZ-BT14/113', 'DZ-BT14/113']);
  assert.equal(playing.abilities, true);
  assert.equal(playing.turn, 1);
  assert.ok(!playing.players[0].piles.hand.some(card => card.key === replaced));
  assert.deepEqual(playing.presentation.map(cue => cue.type), ['mulligan', 'turn', 'draw', 'phase']);
  assert.deepEqual(playing.presentation.slice(1).map(cue => cue.turnNumber), [1, 1, 1]);
  const mulligan = playing.presentation[0];
  assert.deepEqual(mulligan.returned, [{id:'DZ-BT14/116', index:0}]);
  assert.deepEqual(mulligan.drawn, ['DZ-BT14/116']);
  assert.equal(playing.presentation.find(cue => cue.type === 'draw').id, undefined);
  const guestBoard = await request(path, {token:guest.token});
  assert.deepEqual(guestBoard.presentation[0], {type:'mulligan', side:'player', seq:mulligan.seq, count:1});
  assert.equal(guestBoard.presentation.find(cue => cue.type === 'draw').id, 'DZ-BT13/143');

  const waitingForChat = poll(guest, playing.revision);
  const chat = await action(host, playing.version, {type:'chat', message:'よろしくお願いします！'});
  assert.equal(chat.version, playing.version);
  assert.equal((await waitingForChat).chat.at(-1).message, 'よろしくお願いします！');
  const seats = [host, guest];
  const firstIndex = playing.turn, secondIndex = 1 - firstIndex;
  const first = seats[firstIndex], second = seats[secondIndex];
  const ride = {type:'ride', zone:'ride', index:0};
  const choose = values => ({type:'choose', values});
  const firstWait = poll(second, chat.revision);
  let board = await action(first, chat.version, ride);
  assert.match(board.prompt.title, /ライドコスト/);
  assert.equal((await firstWait).prompt, null);
  await action(second, board.version, choose([0]), 409);
  board = await action(first, board.version, choose([0]));
  assert.equal(board.players[firstIndex].piles.vanguard[0].id, 'DZ-BT14/112');
  assert.equal(board.presentation.findLast(cue => cue.type === 'place').soulUnder, 'DZ-BT14/113');
  assert.deepEqual(board.players[firstIndex].piles.ride.map(card => card.id), ['DZ-BT14/110', 'DZ-BT17/015']);
  const otherView = await request(path, {token:second.token});
  assert.deepEqual(otherView.players[firstIndex].piles.ride.map(card => card.id), [undefined, undefined]);
  assert.equal(otherView.players[firstIndex].starterId, 'DZ-BT14/113');
  if (board.prompt) board = await action(first, board.version, choose([]));
  assert.equal(board.phase, 'main');
  board = await action(first, board.version, {type:'advance'});
  assert.equal(board.phase, 'end');
  board = await action(first, board.version, {type:'advance'});
  assert.equal(board.turn, secondIndex);
  assert.equal(board.phase, 'ride');

  board = await action(second, board.version, ride);
  const beforeRide = board.players[secondIndex].piles.hand.length;
  board = await action(second, board.version, choose([0]));
  if (board.prompt) board = await action(second, board.version, choose([]));
  assert.equal(board.phase, 'main');
  // 後攻のグレード0の自動能力で、ライドコストに使った分を引く。
  assert.equal(board.players[secondIndex].piles.hand.length, beforeRide);
  assert.ok(board.notices.some(note => note.includes('未来の魔法師 ゼーリス')));
  const rearDraw = board.presentation.findLast(cue => cue.type === 'skill' && cue.event === 'ridden');
  assert.equal(rearDraw.motions.find(motion => motion.from === 'deck' && motion.to === 'hand').id, 'DZ-BT14/116');
  const otherRearDraw = (await request(path, {token:first.token})).presentation.find(cue => cue.seq === rearDraw.seq);
  const hiddenDraw = otherRearDraw.motions.find(motion => motion.from === 'deck' && motion.to === 'hand');
  assert.equal(hiddenDraw.id, undefined);
  assert.equal(hiddenDraw.faceDown, true);

  board = await action(second, board.version, {type:'order', index:0});
  assert.equal(board.players[secondIndex].piles.order.length, 1);
  const orderCue = board.presentation.findLast(cue => cue.type === 'setOrder');
  assert.deepEqual(orderCue, {type:'setOrder', side:'player', id:'DZ-BT14/116', index:0, orderIndex:0, seq:orderCue.seq});
  const beforePower = board.players[secondIndex].piles.vanguard[0].attackPower;
  const skill = board.menu.skills.find(rule => rule.id === board.players[secondIndex].piles.order[0].id);
  assert.ok(skill);
  board = await action(second, board.version, {type:'ability', index:skill.index});
  if (board.prompt) board = await action(second, board.version, choose([0]));
  assert.equal(board.players[secondIndex].piles.vanguard[0].attackPower, beforePower + 5000);
  assert.equal((await request(path, {token:first.token})).players[secondIndex].piles.vanguard[0].attackPower, beforePower + 5000);
  await action(second, board.version, {type:'move', from:'deck', to:'damage'}, 400);

  board = await action(second, board.version, {type:'advance'});
  assert.equal(board.phase, 'battle');
  board = await action(second, board.version, {type:'attack', from:'vanguard', to:'vanguard'});
  if (board.waitingFor !== null) {
    assert.equal(board.waitingFor, firstIndex);
    board = await action(first, board.version, choose([]));
  }
  assert.equal(board.attack, null);
  assert.equal(board.players[firstIndex].piles.damage.length, 1);
  assert.equal(board.players[secondIndex].piles.reveal.length, 1);
  assert.ok(board.notices.some(note => note.includes('ダメージチェック')));
  assert.deepEqual(board.presentation.filter(cue => cue.type === 'check').map(cue => cue.label),
    ['ドライブチェック', 'ダメージチェック']);
  assert.equal(board.presentation.filter(cue => cue.type === 'checkResult').at(-1).damageIndex, 0);
  assert.equal(board.players[secondIndex].piles.order[0].rest, true);
  for (const seat of [second, second, first, first, first, first]) {
    board = await action(seat, board.version, {type:'advance'});
  }
  assert.equal(board.turn, secondIndex);
  assert.equal(board.players[secondIndex].piles.order[0].rest, false);
  assert.deepEqual(board.presentation.findLast(cue => cue.type === 'turn').stoodOrders, [0]);

  const criticalDeck = deck('D-BT01/063');
  const guardHost = await request('create', {data:{name:'ガード確認A', deck:{...criticalDeck, name:'デッキ確認A'}}, status:201});
  const guardGuest = await request(guardHost.code + '/join', {data:{name:'ガード確認B', deck:{...criticalDeck, name:'デッキ確認B'}}});
  const guardSeats = [guardHost, guardGuest];
  const guardAction = (player, version, data) =>
    request(guardHost.code + '/action', {token:guardSeats[player].token, data:{...data, version}});
  await guardAction(0, guardGuest.state.version, throwHand('rock'));
  const guardWinner = await guardAction(1, guardGuest.state.version, throwHand('scissors'));
  const guardDealt = await guardAction(0, guardWinner.version, chooseOrder('first', 1));
  await guardAction(0, guardDealt.version, {type:'mulligan', keys:[]});
  let fight = await guardAction(1, guardDealt.version, {type:'mulligan', keys:[]});
  assert.equal(fight.turn, 0);
  const defender = fight.turn, attacker = 1 - defender;
  for (const seat of [defender, defender, defender, attacker]) {
    fight = await guardAction(seat, fight.version, {type:'advance'});
  }
  fight = await guardAction(attacker, fight.version, {type:'call', index:0, slot:'frontLeft'});
  const placed = fight.presentation.at(-1);
  assert.equal(placed.type, 'place');
  assert.equal(placed.slot, 'frontLeft');
  fight = await guardAction(attacker, fight.version, {type:'swap', slot:'frontLeft'});
  const swap = fight.presentation.at(-1);
  assert.equal(swap.type, 'swap');
  assert.equal(swap.target, 'backLeft');
  assert.equal(fight.players[attacker].piles.backLeft[0].id, placed.id);
  fight = await guardAction(attacker, fight.version, {type:'swap', slot:'backLeft'});
  fight = await guardAction(attacker, fight.version, {type:'advance'});
  fight = await guardAction(attacker, fight.version, {type:'attack', from:'vanguard', to:'vanguard'});
  assert.equal(fight.prompt, null);
  assert.equal(fight.waitingFor, defender);
  const guardPrompt = await request(guardHost.code, {token:guardSeats[defender].token});
  assert.match(guardPrompt.prompt.title, /ガード/);
  assert.ok(guardPrompt.prompt.options.every(option => option.id === 'D-BT01/063'));
  const attackCue = guardPrompt.presentation.at(-1);
  assert.equal(attackCue.type, 'attack');
  fight = await guardAction(defender, guardPrompt.version, choose([]));
  const firstCheck = fight.presentation.at(-1);
  assert.equal(firstCheck.type, 'check');
  assert.equal(firstCheck.label, 'ドライブチェック');
  assert.equal(fight.waitingFor, attacker);
  assert.equal(fight.attack.strength, fight.presentation.findLast(cue=>cue.type==='guard').guarded.units[attackCue.side].vanguard);
  const chooseVanguard = async () => {
    const pending = await request(guardHost.code, {token:guardSeats[attacker].token});
    const option = pending.prompt.options.findIndex(option => option.label === 'ヴァンガード');
    assert.ok(option >= 0);
    assert.equal(pending.prompt.options[option].zone, 'field');
    assert.equal(pending.prompt.options[option].slot, 'vanguard');
    assert.equal(pending.prompt.options[option].side, attacker === 0 ? 'player' : 'opponent');
    return guardAction(attacker, pending.version, choose([option]));
  };
  fight = await chooseVanguard();
  fight = await chooseVanguard();
  assert.equal(fight.players[defender].piles.damage.length, 2);
  assert.equal(fight.players[attacker].piles.vanguard[0].criticalValue, 2);
  assert.deepEqual(fight.presentation.filter(cue => cue.seq <= firstCheck.seq).at(-1), firstCheck);
  const sequence = fight.presentation.filter(cue => cue.seq >= attackCue.seq);
  assert.deepEqual(sequence.map(cue => cue.type), [
    'attack', 'guard', 'check', 'checkResult', 'guardResult',
    'check', 'checkResult', 'check', 'checkResult', 'attackEnd'
  ]);
  const [driveResult, firstDamageResult, secondDamageResult] = sequence.filter(cue => cue.type === 'checkResult');
  assert.equal(driveResult.check, firstCheck.seq);
  assert.equal(driveResult.reading.attackSide, attackCue.side);
  assert.equal(firstDamageResult.reading.attackSide, undefined);
  assert.deepEqual([firstDamageResult.damageIndex, secondDamageResult.damageIndex], [0, 1]);
  const attackSide = attacker === 0 ? 'player' : 'opponent';
  const defendSide = defender === 0 ? 'player' : 'opponent';
  const guardStats = sequence.find(cue => cue.type === 'guard').guarded.unitStats;
  const attackBefore = guardStats[attackSide].vanguard;
  const defenseBefore = guardStats[defendSide].vanguard;
  const afterDrive = driveResult.reading.unitStats;
  assert.deepEqual(afterDrive[attackSide].vanguard, {power:attackBefore.power+10000, critical:attackBefore.critical+1});
  assert.deepEqual(afterDrive[defendSide].vanguard, defenseBefore);
  assert.deepEqual(firstDamageResult.reading.unitStats[defendSide].vanguard, {power:defenseBefore.power+10000, critical:defenseBefore.critical+1});
  assert.deepEqual(secondDamageResult.reading.unitStats[defendSide].vanguard, {power:defenseBefore.power+20000, critical:defenseBefore.critical+2});

  fight = await guardAction(attacker, fight.version, {type:'attack', from:'frontLeft', to:'vanguard'});
  fight = await guardAction(defender, fight.version, choose([0]));
  const lastAttack = fight.presentation.findLastIndex(cue => cue.type === 'attack');
  const block = fight.presentation.slice(lastAttack);
  assert.deepEqual(block.map(cue => cue.type), ['attack', 'guard', 'guardResult', 'attackEnd']);
  assert.deepEqual(block[1].guardians, ['D-BT01/063']);
  assert.equal(block[2].blocked, true);
  assert.deepEqual((await request(guardHost.code, {token:guardSeats[attacker].token})).presentation.slice(lastAttack), block);
  assert.equal(fight.learning, undefined);
  assert.doesNotMatch(JSON.stringify(fight), /デッキ確認/);
  assert.deepEqual(await request('learning'), {version:4, recordIds:[], model:{}});

  const beforeEnd = Date.now();
  const ended = await guardAction(defender, fight.version, {type:'concede'});
  assert.equal(ended.winner, attacker);
  assert.equal(ended.learning.won, true);
  const {finishedAt, player, opponent} = ended.learning.match;
  assert.ok(Number.isInteger(finishedAt));
  assert.ok(finishedAt >= beforeEnd - 1000 && finishedAt <= Date.now() + 1000);
  assert.deepEqual(player, {name:'ガード確認A', deckName:'デッキ確認A'});
  assert.deepEqual(opponent, {name:'ガード確認B', deckName:'デッキ確認B'});
  assert.deepEqual(ended.learning.steps.filter(step => step.context).map(step => [step.actor, step.mode, step.blocked]),
    [['player', 'take', false], ['player', 'minimum', true]]);
  const won = (await request(guardHost.code, {token:guardSeats[attacker].token})).learning;
  assert.deepEqual(won.match, {finishedAt, player:opponent, opponent:player});
  assert.ok(won.steps.every(step => step.actor === 'opponent'));
  assert.deepEqual(won.steps.filter(step => step.kind === 'attack').map(step => step.action),
    ['vanguard|vanguard|false', 'frontLeft|vanguard|false']);
  assert.ok(won.steps.some(step => step.kind === 'call'));
  assert.equal(won.steps.filter(step => step.kind === 'trigger').length, 2);
  assert.deepEqual((await request(guardHost.code, {token:guardSeats[defender].token})).learning, ended.learning);
  assert.deepEqual((await request(guardHost.code)).learning, undefined);

  const feed = await request('learning');
  assert.equal(feed.version, 4);
  assert.deepEqual(feed.recordIds, [ended.learning.id, won.id].sort());
  assert.ok(Object.keys(feed.model).some(key => key.startsWith('attack|')));
  assert.ok(Object.keys(feed.model).every(key => !/^ability(?:Cost)?\|/.test(key)));
  assert.doesNotMatch(JSON.stringify(feed), /"steps"|"won"|"match"/);
  assert.doesNotMatch(JSON.stringify(feed), /ガード確認|デッキ確認|Bearer|ルーム/);

  const abandoned = await action(second, board.version, {type:'leave'});
  assert.equal(abandoned.stage, 'ended');
  assert.equal(abandoned.learning, undefined);
  assert.deepEqual(await request('learning'), feed);
});

test('オンラインの判断をNPCの選択に反映し、同じ試合の個人記録と共有記録を重ねて学習しない', async () => {
  const storage = new Map();
  const script = readFileSync(resolve(root, 'VGミッションファイト/mission-learning.js'), 'utf8');
  const browser = () => vm.runInNewContext(script + '\nMissionLearning', {
    structuredClone, localStorage:{getItem:key => storage.get(key), setItem:(key, value) => storage.set(key, value)}
  });
  const learning = browser();
  const side = () => ({field:{vanguard:'G3'}, hand:[], damage:[], damageDown:new Set(), rested:new Set()});
  const state = {phase:'battle', player:side(), opponent:side(), learningSteps:[]};
  const cards = new Map([['G3', {grade:3}]]);
  const candidates = [
    {key:'vanguard|vanguard|true', value:'boost', prior:0.2},
    {key:'vanguard|vanguard|false', value:'attack', prior:0.15}
  ];
  const choose = api => api.action(state, cards, 'attack', candidates, () => 0.5);
  assert.equal(choose(learning), 'boost');
  state.learningSteps = [];
  learning.observe(state, cards, 'attack', candidates[1].key, 'player');
  const record = {id:'online-test-online-0', won:false, steps:structuredClone(state.learningSteps), mode:'online'};
  const match = {finishedAt:2000, player:{name:'対戦名A', deckName:'デッキA'}, opponent:{name:'対戦名B', deckName:'デッキB'}};
  learning.useShared(learning.publicSummary([record]));
  assert.equal(choose(learning), 'attack');
  assert.equal(learning.history().length, 0);
  const cost = {...record.steps[0], kind:'abilityCost', action:'cost-card'};
  await learning.complete(record.id, [...record.steps, cost], record.won, record.mode, match);
  await learning.complete(record.id, [record.steps[0]], record.won, record.mode, match);
  const model = Object.values(learning.exportData().model)[0];
  assert.equal(model[candidates[1].key].count, 1);
  assert.equal(model[candidates[1].key].total, 1);
  const detail = learning.matchDetails('online-test', record.id);
  assert.equal(detail.judgments[0].sharedCount, 1);
  assert.equal(detail.judgments[0].without.count, 0);
  assert.equal(detail.judgments[1].sharedCount, 0);
  const guestMatch = {finishedAt:match.finishedAt, player:match.opponent, opponent:match.player};
  await learning.complete('online-test-online-1', [], false, 'online', guestMatch);
  assert.equal(browser().stats().matches, 1);
  assert.equal(browser().stats().online, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(browser().history(record.id)[0].match)), match);
  const guestHistory = browser().history('online-test-online-1')[0];
  assert.equal(guestHistory.bothSeats, false);
  assert.deepEqual(JSON.parse(JSON.stringify(guestHistory.match)), guestMatch);
  assert.equal(browser().matchDetails('online-test', 'online-test-online-1').judgments[0].samples[0].side, 'opponent');
  const npc = {finishedAt:1000, player:{deckName:'自分のデッキ'}, opponent:{name:'NPC', deckName:'NPCのデッキ'}};
  await learning.complete('npc-test', [], true, 'npc', npc);
  assert.equal(await learning.importData({version:2, records:[{id:'old-npc', won:false, steps:[], mode:'npc'}]}), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(browser().history())), [
    {id:'online-test', mode:'online', decisions:2, match, bothSeats:true},
    {id:'npc-test', mode:'npc', decisions:0, match:npc, bothSeats:false},
    {id:'old-npc', mode:'npc', decisions:0, bothSeats:false}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(browser().exportData())).records[0].match, match);
  assert.equal(await learning.importData(JSON.parse(JSON.stringify(learning.exportData()))), 0);
  assert.equal(learning.opponentWon('相手の山札切れ'), false);
  assert.equal(learning.opponentWon('山札切れで敗北'), true);
  assert.equal(learning.opponentWon('設定を確認してください'), null);
});

test('同じ条件のガードをまとめ、対戦分を除いた場合と含めた場合の評価を表示する', async () => {
  const script = readFileSync(resolve(root, 'VGミッションファイト/mission-learning.js'), 'utf8');
  const learning = vm.runInNewContext(script + '\nMissionLearning', {
    structuredClone, localStorage:{getItem:() => null, setItem:() => {}}
  });
  const context = {target:'vanguard', damage:4, critical:1, drives:0,
    attack:18000, defense:13000, hand:5, remaining:2, abilities:true};
  const state = {};
  learning.guard(state, 'opponent', context, 'minimum', 1, true);
  await learning.complete('prior', state.learningSteps, false, 'npc');
  state.learningSteps = [];
  learning.guard(state, 'player', context, 'minimum', 2, true);
  learning.guard(state, 'opponent', {...context, attack:20000, hand:4}, 'minimum', 1, false);
  await learning.complete('observed', state.learningSteps, false, 'npc');
  const {judgments:[guard, ...others]} = learning.matchDetails('observed');
  assert.equal(others.length, 0);
  assert.equal(guard.kind, 'guard');
  assert.deepEqual(Array.from(guard.samples, ({side, won, blocked, spent}) => [side, won, blocked, spent]), [
    ['player', true, true, 2], ['opponent', false, false, 1]
  ]);
  assert.ok(Math.abs(guard.points - (-0.36)) < 1e-9);
  assert.equal(guard.without.count, 1);
  assert.ok(Math.abs(guard.without.total - 0.24) < 1e-9);
  assert.equal(guard.count, 3);
  assert.equal(guard.total, Object.values(learning.exportData().model)[0].minimum.total);
});

test('公開NPC戦の履歴は保存先にだけ渡し、クライアントが送った余分な項目を保存しない', async () => {
  const {fightRequest} = await import('../free-fight-game.mjs');
  const saved = [];
  const store = {saveNpcLearning:async record => saved.push(record)};
  const record = {id:'npc-record', won:true, mode:'npc', notes:'private notes', match:{finishedAt:1000,
    player:{deckName:'デッキA', name:'unused'}, opponent:{name:'NPC名', deckName:'デッキB'}},
    steps:[{kind:'attack', situation:'battle', action:'vanguard|vanguard|false', actor:'player', private:'unused'}]};
  const submit = record => fightRequest(new Request('https://example.com/npc-learning', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({version:3, records:[record]})
  }), 'npc-learning', store);
  assert.deepEqual(await (await submit(record)).json(), {stored:true});
  assert.equal(saved[0].match.opponent.name, 'NPC名');
  assert.equal(Object.hasOwn(saved[0], 'notes'), false);
  assert.equal(Object.hasOwn(saved[0].match.player, 'name'), false);
  assert.equal(Object.hasOwn(saved[0].steps[0], 'private'), false);
  await assert.rejects(submit({...record, mode:'online'}), {status:400});
  assert.equal(saved.length, 1);
  const feed = await fightRequest(new Request('https://example.com/learning'), 'learning', store);
  assert.deepEqual(await feed.json(), {version:4, recordIds:[], model:{}});
});
