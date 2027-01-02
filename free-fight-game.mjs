import FreeFightJanken from './VGミッションファイト/free-fight-janken-rules.js';
import MissionLearning from './VGミッションファイト/mission-learning.js';

const front = ['frontLeft', 'vanguard', 'frontRight'];
const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
const circles = [...front, ...rear.slice(2)];
const zones = ['deck', 'hand', 'ride', 'g', 'crest', ...circles, 'guardian', 'damage', 'drop', 'bind', 'soul', 'order', 'reveal', 'removed'];
const phases = ['ride', 'main', 'battle', 'end'];
const passcodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const passcodePattern = '[A-HJ-NP-Z2-9]{8}';

export class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function requireValid(condition, message, status = 400) {
  if (!condition) throw new RequestError(status, message);
}

function randomInt(max) {
  const buffer = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % max);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}

export function roomExpiresAt(room) {
  return room.touched + (['playing', 'opening'].includes(room.stage) ? 120 : 30) * 60_000;
}

function nameOf(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  requireValid(name.length > 0 && name.length <= 24, '対戦名を24文字以内で入力してください。');
  return name;
}

function deckOf(deck) {
  const cardId = id => typeof id === 'string' && id.length > 0 && id.length <= 100 && !/[\u0000-\u001f]/.test(id);
  requireValid(deck && ['D', 'V', 'P'].includes(deck.format) && cardId(deck.starter), 'デッキの形式が違います。');
  for (const list of [deck.main, deck.ride, deck.g]) {
    requireValid(Array.isArray(list) && list.length <= 100 && list.every(cardId), 'カード構成を確認してください。');
  }
  requireValid(deck.main.length >= 7 && (deck.format === 'D' || !deck.ride.length), 'ファイトに必要なカードが不足しています。');
  return deck;
}

function shuffle(list) {
  for (let index = list.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [list[index], list[other]] = [list[other], list[index]];
  }
}

function makeSeat(room, name, deck) {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join('');
  const card = (id, down = false) => ({id, key:++room.cardKey, down, rest:false, power:0, critical:0});
  const piles = Object.fromEntries(zones.map(zone => [zone, []]));
  piles.deck = deck.main.map(id => card(id));
  shuffle(piles.deck);
  if (!room.janken) piles.hand = piles.deck.splice(0, 5);
  piles.ride = deck.ride.map(id => card(id, true));
  piles.g = deck.g.map(id => card(id, true));
  piles.vanguard = [card(deck.starter, true)];
  const deckName = typeof deck.name === 'string' ? deck.name : undefined;
  return {token, name, deckName, piles, ready:false, energy:0};
}

// 更新前からある対戦では、すでに確定した先攻を引き継ぐ。
function jankenFirst(game) {
  return game?.first === undefined ? game?.result?.winner ?? null : game.first;
}

function learningForSeat(room, seatIndex) {
  const record = room.automatic?.learning?.[seatIndex];
  if (!record || room.stage !== 'ended') return;
  const participant = ({name, deckName}) => ({name, deckName});
  return {...record, match:{
    finishedAt:room.automatic.learningAt,
    player:participant(room.seats[seatIndex]), opponent:participant(room.seats[1 - seatIndex])
  }};
}

function view(room, seatIndex) {
  const board = room.automatic?.board;
  const pending = room.stage === 'playing' ? room.automatic?.pending : null;
  const game = room.janken;
  return {
    revision:room.revision, version:room.version, format:room.format, stage:room.stage, you:seatIndex,
    turn:room.turn, turnNumber:room.turnNumber, phase:room.phase, attack:room.attack,
    winner:room.winner, note:room.note, chat:room.chat,
    abilities:!!room.automatic,
    learning:learningForSeat(room, seatIndex),
    janken:game ? {round:game.round, submitted:!!game.choices[seatIndex], result:game.result, first:jankenFirst(game)} : null,
    waitingFor:pending?.prompt.index ?? null,
    prompt:pending?.prompt.index === seatIndex ? pending.prompt : null,
    menu:!pending && room.stage === 'playing' && room.turn === seatIndex ? board?.menu : null,
    notices:board?.notices || [],
    blangdmireSource:board?.blangdmireSource,
    presentation:(room.automatic?.presentation || []).map(event => presentationForSeat(event, seatIndex)),
    players:room.seats.map(({name, piles, ready, energy}, index) => {
      const current = board?.players[index] || {piles, energy};
      return {
        name, ready, energy:current.energy, generator:current.generator,
        starterId:room.turnNumber > 0 ? piles?.vanguard?.[0]?.id : undefined,
        markers:current.markers, infiniteMarkers:current.infiniteMarkers, gifts:current.gifts,
        ryujuMarkers:current.ryujuMarkers, ryujuMarkerArt:current.ryujuMarkerArt,
        fusedUnits:current.fusedUnits, dressUnits:current.dressUnits,prison:current.prison,arms:current.arms,scout:current.scout,heart:current.heart,ahshaCrest:current.ahshaCrest,
        piles:Object.fromEntries(Object.entries(current.piles).map(([zone, pile]) => {
          if (zone === 'deck' || (zone === 'hand' && index !== seatIndex)) return [zone, Array.isArray(pile) ? pile.length : pile];
          // 先攻決定・引き直し中はファーストヴァンガードを公開しない。
          const publicFace = ['damage', 'order', 'bind'].includes(zone) || (room.turnNumber > 0 && circles.includes(zone));
          return [zone, pile.map(card => (index !== seatIndex && card.down && !publicFace)
            ? {key:card.key, down:true, rest:card.rest} : card)];
        }))
      };
    })
  };
}

function presentationForSeat(event, seatIndex) {
  const own = seatIndex === 0 ? 'player' : 'opponent';
  if (event.type === 'draw' && event.side !== own) {
    const {id, ...visible} = event;
    return visible;
  }
  if (event.type === 'mulligan' && event.side !== own) {
    const {returned, drawn, ...visible} = event;
    return {...visible, count:returned.length};
  }
  if (!event.motions) return event;
  const privateZones = ['deck', 'rideDeck', 'hand', 'gDeck'];
  return {...event, motions:event.motions.map(motion => {
    if (motion.deckPosition) return {side:motion.side, deckPosition:motion.deckPosition};
    if (motion.side === own) return motion;
    const {id, index, ...visible} = motion;
    const concealed = motion.faceDown || !motion.reveal && privateZones.includes(motion.to);
    return {...visible, id:concealed ? undefined : id, faceDown:concealed,
      index:['deck', 'rideDeck'].includes(motion.from) ? undefined : index};
  })};
}

export function savePresentation(room, cues, firstCue) {
  const history = room.automatic.presentation || [];
  const start = firstCue ?? (history.at(-1)?.seq || 0) + 1;
  room.automatic.presentation = [
    ...history.filter(cue => cue.seq < start),
    ...cues.map((cue, index) => ({...cue, seq:start + index}))
  ].slice(-96);
}

function changed(room, board = true) {
  room.revision++;
  if (board) room.version++;
  room.touched = Date.now();
}

function win(room, seat, note) {
  room.stage = 'ended';
  room.attack = null;
  room.winner = seat;
  room.note = note;
}

function startTurn(room, index) {
  const {piles, name} = room.seats[index];
  room.turn = index;
  room.turnNumber++;
  room.phase = 'ride';
  room.note = name + 'のターン';
  for (const pile of Object.values(piles)) for (const card of pile) card.rest = false;
  if (piles.deck.length) piles.hand.push(piles.deck.shift());
  if (!piles.deck.length) win(room, 1 - index, name + 'の山札切れ');
}

function janken(room, index, {hand, round}) {
  const game = room.janken;
  requireValid(room.stage === 'opening' && game && game.result?.winner == null &&
    game.round === round && !game.choices[index], 'このじゃんけんの手は確定済みです。', 409);
  requireValid(FreeFightJanken.label(hand), 'グー、チョキ、パーのどれかを選んでください。');
  game.choices[index] = hand;
  room.note = 'じゃんけんの手がそろうのを待っています。';
  if (!game.choices.every(Boolean)) return;
  const winner = FreeFightJanken.winner(...game.choices);
  game.result = {hands:game.choices, winner};
  game.choices = [null, null];
  if (winner === null) {
    game.round++;
    room.note = 'あいこです。もう一度じゃんけんをしてください。';
    return;
  }
  game.first = null;
  room.note = room.seats[winner].name + 'が先攻・後攻を選んでいます。';
}

function chooseJankenOrder(room, index, {round, order}) {
  const game = room.janken;
  requireValid(room.stage === 'opening' && game?.round === round && game?.result?.winner === index &&
    jankenFirst(game) === null, 'じゃんけんの勝者が先攻・後攻を選ぶ番です。', 409);
  requireValid(FreeFightJanken.orders.some(option => option.value === order), '先攻か後攻を選んでください。');
  game.first = FreeFightJanken.firstSeat(index, order);
  for (const seat of room.seats) seat.piles.hand = seat.piles.deck.splice(0, 5);
  room.note = room.seats[game.first].name + 'が先攻です。初期手札を確定してください。';
}

async function mulligan(room, index, keys, abilities) {
  const seat = room.seats[index], {hand, deck} = seat.piles;
  requireValid(room.stage === 'opening' && !seat.ready, '初期手札は確定済みです。', 409);
  requireValid(!room.janken || jankenFirst(room.janken) !== null, '先攻・後攻を決めてから初期手札を確定してください。', 409);
  requireValid(Array.isArray(keys) && keys.length <= hand.length &&
    new Set(keys).size === keys.length && keys.every(key => hand.some(card => card.key === key)), '引き直すカードを確認してください。');
  const returned = hand.filter(card => keys.includes(card.key));
  const kept = hand.filter(card => !keys.includes(card.key));
  if (deck.length < returned.length) {
    deck.push(...returned);
    shuffle(deck);
    seat.piles.hand = kept.concat(deck.splice(0, returned.length));
  } else {
    seat.piles.hand = kept.concat(deck.splice(0, returned.length));
    deck.push(...returned);
    shuffle(deck);
  }
  if (room.automatic && returned.length) {
    savePresentation(room, [{
      type:'mulligan', side:index === 0 ? 'player' : 'opponent',
      returned:hand.flatMap((card, index) => keys.includes(card.key) ? [{id:card.id, index}] : []),
      drawn:seat.piles.hand.slice(kept.length).map(card => card.id)
    }]);
  }
  seat.ready = true;
  room.note = seat.name + 'が初期手札を確定しました。';
  if (room.seats.every(player => player.ready)) {
    room.stage = 'playing';
    for (const player of room.seats) player.piles.vanguard[0].down = false;
    const first = jankenFirst(room.janken) ?? randomInt(2);
    if (room.automatic) await abilities.start(room, first);
    else startTurn(room, first);
  }
}

function move(room, index, action) {
  const {from, to} = action;
  requireValid(zones.includes(from) && zones.includes(to) && from !== to, '移動先を選び直してください。');
  const {piles, name} = room.seats[index];
  const position = from === 'deck' ? 0 : piles[from].findIndex(card => card.key === action.key);
  const card = piles[from][position];
  requireValid(card, '選択したカードが見つかりません。', 409);
  const occupied = (circles.includes(to) || to === 'crest') && piles[to][0];
  piles[from].splice(position, 1);
  if (occupied) {
    piles[to].shift();
    if (rear.includes(from) && rear.includes(to)) piles[from].push(occupied);
    else {
      occupied.down = false;
      occupied.rest = false;
      occupied.power = occupied.critical = 0;
      piles[to === 'vanguard' ? 'soul' : 'drop'].push(occupied);
    }
  }
  const staysOnField = circles.includes(from) && circles.includes(to);
  card.down = ['deck', 'ride'].includes(to) || action.down === true && !['hand', 'reveal'].includes(to);
  if (!staysOnField) {
    card.rest = false;
    card.power = card.critical = 0;
  }
  if (to === 'deck' && action.bottom !== true) piles.deck.unshift(card);
  else piles[to].push(card);
  room.note = name + 'が盤面を更新しました。';
  if (piles.damage.length >= 6) win(room, 1 - index, name + 'が6ダメージに達しました。');
  else if (!piles.deck.length) win(room, 1 - index, name + 'の山札切れ');
}

async function act(room, index, action, abilities) {
  const seat = room.seats[index];
  if (action.type === 'chat') {
    const message = typeof action.message === 'string' ? action.message.trim() : '';
    requireValid(message.length > 0 && message.length <= 300, 'メッセージを300文字以内で入力してください。');
    requireValid(Date.now() - (seat.lastChat || 0) >= 350, '少し待ってから送信してください。', 429);
    seat.lastChat = Date.now();
    room.chat.push({id:room.revision + 1, index, name:seat.name, message});
    room.chat = room.chat.slice(-60);
    return changed(room, false);
  }
  if (action.type === 'leave') {
    if (room.stage === 'waiting') {
      room.stage = 'ended';
      room.note = 'ルームが閉じられました。';
    } else if (room.stage !== 'ended') win(room, 1 - index, seat.name + 'が退出しました。');
    return changed(room);
  }
  if (action.type === 'mulligan') {
    await mulligan(room, index, action.keys, abilities);
    return changed(room);
  }
  if (action.type === 'janken') {
    janken(room, index, action);
    return changed(room);
  }
  if (action.type === 'jankenOrder') {
    chooseJankenOrder(room, index, action);
    return changed(room);
  }
  requireValid(action.version === room.version, '盤面が更新されました。もう一度操作してください。', 409);
  requireValid(room.stage === 'playing', 'ファイトを開始してから操作してください。', 409);
  if (room.automatic && action.type !== 'concede') {
    await abilities.act(room, action, index);
    return changed(room);
  }
  const {piles} = seat;
  switch (action.type) {
    case 'move':
      move(room, index, action);
      break;
    case 'card': {
      requireValid(zones.includes(action.zone) && !['deck', 'hand'].includes(action.zone), 'このカードは操作できません。');
      const card = piles[action.zone].find(entry => entry.key === action.key);
      requireValid(card, '選択したカードが見つかりません。', 409);
      if (action.change === 'flip') card.down = !card.down;
      else if (action.change === 'rest') card.rest = !card.rest;
      else {
        const {change, value} = action;
        requireValid(['power', 'critical'].includes(change) && Number.isInteger(value) &&
          (change === 'power' ? Math.abs(value) <= 100_000_000 : Math.abs(value) <= 99), '補正値を確認してください。');
        card[change] = value;
      }
      break;
    }
    case 'energy':
      requireValid(Number.isInteger(action.value) && action.value >= 0 && action.value <= 10, 'エネルギーは0〜10で入力してください。');
      seat.energy = action.value;
      break;
    case 'shuffle':
      shuffle(piles.deck);
      room.note = seat.name + 'が山札をシャッフルしました。';
      break;
    case 'advance': {
      requireValid(room.turn === index && !room.attack, 'アタックを終えてから自分のターンを進めてください。', 409);
      const next = phases[phases.indexOf(room.phase) + 1];
      if (!next) {
        for (const player of room.seats) for (const zone of circles) {
          for (const card of player.piles[zone]) card.power = card.critical = 0;
        }
        startTurn(room, 1 - index);
      } else room.phase = next === 'battle' && room.turnNumber === 1 ? 'end' : next;
      break;
    }
    case 'attack': {
      const {from, to, boost} = action;
      requireValid(room.turn === index && room.phase === 'battle' && !room.attack, 'アタックできるタイミングではありません。', 409);
      requireValid(front.includes(from) && front.includes(to), '前列のユニットを選んでください。');
      const attacker = piles[from][0];
      const target = room.seats[1 - index].piles[to][0];
      const booster = piles[['backLeft', 'backCenter', 'backRight'][front.indexOf(from)]][0];
      requireValid(attacker && !attacker.rest && !attacker.down && target && !target.down, 'アタックできるユニットを選んでください。');
      requireValid(boost !== true || booster && !booster.rest && !booster.down, 'ブーストできるユニットがいません。');
      attacker.rest = true;
      if (boost === true) booster.rest = true;
      room.attack = {index, from, to, boost:boost === true, attacker:attacker.id, defender:target.id};
      room.note = seat.name + 'がアタックしました。';
      break;
    }
    case 'attackEnd': {
      requireValid(room.attack?.index === index, '進行中のアタックがありません。', 409);
      for (const player of room.seats) {
        for (const card of player.piles.guardian.splice(0)) {
          card.down = card.rest = false;
          card.power = card.critical = 0;
          player.piles.drop.push(card);
        }
      }
      room.attack = null;
      room.note = 'アタックを終了しました。';
      break;
    }
    case 'concede':
      win(room, 1 - index, seat.name + 'が投了しました。');
      if (room.automatic) abilities.finishLearning(room);
      break;
    default:
      throw new RequestError(400, 'この操作は使えません。');
  }
  changed(room);
}

export async function readRequestBytes(request, limit) {
  requireValid(request.body, '送信データが空です。');
  requireValid(!(Number(request.headers.get('content-length')) > limit), '送信データが大きすぎます。', 413);
  const bytes = new Uint8Array(limit);
  const reader = request.body.getReader();
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel().catch(() => {});
        throw new RequestError(413, '送信データが大きすぎます。');
      }
      bytes.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return bytes.subarray(0, size);
}

export async function readBody(request, limit = 16_384) {
  requireValid(request.headers.get('content-type')?.split(';')[0] === 'application/json' && request.body,
    'JSONで送信してください。');
  const bytes = await readRequestBytes(request, limit);
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new RequestError(400, '送信データを読み取れませんでした。'); }
  requireValid(data && typeof data === 'object' && !Array.isArray(data), '送信データの形式が違います。');
  return data;
}

function json(data, status = 200) {
  return Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
}

function seatIndex(room, token) {
  const index = room.seats.findIndex(seat => token === 'Bearer ' + seat.token);
  requireValid(index >= 0, 'ルームに入り直してください。', 401);
  return index;
}

async function saveSharedLearning(store, room) {
  if (!room.automatic?.learning || !store.saveLearning) return;
  const records = room.automatic.learning.map(record => ({
    ...record,
    steps:record.steps.filter(MissionLearning.isPublicStep)
  }));
  const privateRecords = room.seats.map((_, index) => learningForSeat(room, index));
  try { await store.saveLearning(records[0].id, room.automatic.learningAt, records, privateRecords); }
  catch (error) { console.warn('対戦の学習データを共有できませんでした。', error); }
}

async function saveNpcLearning(request, store) {
  requireValid(store.saveNpcLearning, '学習履歴の保存先がありません。', 404);
  const data = await readBody(request, 1_500_000);
  requireValid(data.version === 3 && data.records?.length === 1, '対戦記録の形式が不正です。');
  let record;
  try { [record] = MissionLearning.validate(data); }
  catch { throw new RequestError(400, '対戦記録の形式が不正です。'); }
  const nameFields = [record.match?.player.deckName, record.match?.opponent.name, record.match?.opponent.deckName];
  requireValid(record.mode === 'npc' && /^[a-zA-Z0-9.-]{1,100}$/.test(record.id) &&
    nameFields.every(value => value === undefined || value.length <= 1000) &&
    (record.match?.finishedAt || 0) <= Date.now() + 86_400_000, 'NPC対戦の記録を確認してください。');
  const match = record.match && {
    finishedAt:record.match.finishedAt, player:{deckName:record.match.player.deckName},
    opponent:{name:record.match.opponent.name, deckName:record.match.opponent.deckName}
  };
  const steps = record.steps.map(step => step.kind ?
    {kind:step.kind, situation:step.situation, action:step.action, actor:step.actor} :
    {mode:step.mode, blocked:step.blocked, spent:step.spent, actor:step.actor,
      context:Object.fromEntries(['target', 'damage', 'critical', 'drives', 'attack', 'defense', 'hand', 'remaining', 'abilities']
        .map(key => [key, step.context[key]]))});
  await store.saveNpcLearning({id:record.id, mode:'npc', won:record.won, match, steps});
  return json({stored:true});
}

export async function fightRequest(request, route, store, abilities) {
  const {method, headers, signal} = request;
  if (method === 'GET' && route === 'health') return json({online:true});
  if (method === 'GET' && route === 'learning') {
    return json(MissionLearning.publicSummary((await store.recentLearning?.() || []).flat()));
  }
  if (method === 'POST' && route === 'npc-learning') return saveNpcLearning(request, store);
  const data = method === 'POST' ? await readBody(request) : {};
  if (method === 'POST' && route === 'create') {
    const name = nameOf(data.name), deck = deckOf(data.deck);
    abilities?.validateDeck(deck);
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), value => passcodeAlphabet[value % passcodeAlphabet.length]).join('');
      const room = {format:deck.format, stage:'waiting', seats:[], note:'対戦相手を待っています。', chat:[],
        turn:null, turnNumber:0, phase:null, attack:null, winner:null, cardKey:0, revision:0, version:0,
        touched:Date.now(), janken:{round:1, choices:[null, null], result:null, first:null}};
      if (abilities) room.automatic = {state:null, pending:null, board:null};
      room.seats.push(makeSeat(room, name, deck));
      if (await store.create(code, room)) return json({code, token:room.seats[0].token, state:view(room, 0)}, 201);
    }
    throw new RequestError(503, 'ルームが混み合っています。しばらく待ってから作成してください。');
  }

  const match = new RegExp('^(' + passcodePattern + ')(?:/(join|action))?$').exec(route);
  requireValid(match, '8文字のパスコードを確認してください。', 404);
  const [, code, operation] = match;
  const token = headers.get('authorization');
  const missing = 'ルームが見つかりません。パスコードを確認してください。';
  if (method === 'POST' && ['join', 'action'].includes(operation)) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const room = await store.get(code);
      requireValid(room, missing, 404);
      const revision = room.revision;
      if (operation === 'join') {
        requireValid(room.stage === 'waiting', 'このルームは参加受付を終了しています。', 409);
        const name = nameOf(data.name), deck = deckOf(data.deck);
        requireValid(deck.format === room.format, '対戦相手と同じレギュレーションを選んでください。', 409);
        if (room.automatic) abilities.validateDeck(deck);
        room.seats.push(makeSeat(room, name, deck));
        room.stage = 'opening';
        room.note = room.janken ? 'じゃんけんで先攻・後攻を決めます。' : '引き直すカードを選び、初期手札を確定してください。';
        changed(room);
        if (await store.update(code, revision, room)) return json({code, token:room.seats[1].token, state:view(room, 1)});
      } else {
        const index = seatIndex(room, token);
        const wasEnded = room.stage === 'ended';
        await act(room, index, data, abilities);
        if (await store.update(code, revision, room)) {
          if (!wasEnded && room.stage === 'ended') await saveSharedLearning(store, room);
          return json(view(room, index));
        }
      }
    }
    throw new RequestError(409, '盤面が更新されました。もう一度操作してください。');
  }

  requireValid(method === 'GET' && !operation, '使えない操作です。', 405);
  let room = await store.get(code);
  requireValid(room, missing, 404);
  if (!token) return json({format:room.format, stage:room.stage});
  seatIndex(room, token);
  const since = new URL(request.url).searchParams.get('since');
  if (since === null && room.stage === 'ended') await saveSharedLearning(store, room);
  if (since !== null && Number(since) === room.revision) {
    room = await store.wait(code, room.revision, signal);
    requireValid(room, missing, 404);
  }
  return json(view(room, seatIndex(room, token)));
}

