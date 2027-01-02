import {RequestError, requireValid, savePresentation} from './free-fight-game.mjs';

const battleSides = ['player', 'opponent'];
const attackTargets = ['frontLeft', 'vanguard', 'frontRight'];
const rearCircles = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
const circleNames = {vanguard:'ヴァンガード', frontLeft:'左前列', frontRight:'右前列',
  backLeft:'左後列', backCenter:'中央後列', backRight:'右後列'};
const opposing = side => battleSides[1 - battleSides.indexOf(side)];
const asEntries = ids => ids.map(cardId => ({cardId, count:1}));

function presentationMotions(motions) {
  const batches = new Map();
  return motions.map(({side, id, from, to, index, pileIndex, orderIndex, stand, slot, summon, shuffle, reveal, faceDown, batch, deckPosition, reason,prisonSide,armSide,lock,sourceSide,sourceSlot,sourceId}) => {
    if (deckPosition) return {side, deckPosition};
    if (batch && !batches.has(batch)) batches.set(batch, batches.size + 1);
    return {side, id, from, to, index, pileIndex, orderIndex, stand, slot, summon, shuffle, reveal, faceDown, prisonSide,armSide,lock,batch:batches.get(batch),
      ...(lock && {sourceSide, sourceSlot, sourceId}),
      ...(reason === 'rule' && {reason})};
  });
}

// 能力の途中で待っても、部屋を処理するインスタンスに依存しない。
const saveBattle = state => JSON.stringify(state, (_, value) =>
  Object.prototype.toString.call(value)==='[object Set]' ? {$set:[...value]} : value);
const restoreBattle = json => JSON.parse(json, (_, value) => value?.$set ? new Set(value.$set) : value);

class BattleInput extends Error {
  constructor(prompt, board) {
    super('対戦相手の入力を待っています。');
    this.prompt = prompt;
    this.board = board;
  }
}

export function createOnlineAbilities(engine, catalog) {
  const {Battle, Events, Registered, Learning, blocks, metadata, custom} = engine;
  const cards = new Map(metadata.fillOrderSubtypes(catalog).map(card => [card.cardId, card]));
  const cardName = id => cards.get(id)?.name || id || 'カード';
  const rules = format => ({useRideDeck:format === 'D', personaRide:format === 'D', imaginaryGifts:format !== 'D'});

  function validateDeck(deck) {
    requireValid([deck.starter, ...deck.main, ...deck.ride, ...deck.g].every(id => cards.has(id)),
      '対戦サーバーに未登録のカードがデッキに含まれています。');
  }

  function setup(room, first) {
    function placement({piles}) {
      const ride = piles.ride.map(card => card.id);
      const starter = piles.vanguard[0].id;
      return {
        field:{vanguard:starter},
        ryujuMarkerUse:metadata.ryujuDeckUse(starter, ride, [...piles.deck,...piles.hand].map(card=>card.id), id=>cards.get(id)),
        ride:asEntries(ride),
        remainingRide:asEntries(ride.filter(id => cards.get(id)?.cardType !== 'ライドデッキクレスト')),
        hand:asEntries(piles.hand.map(card => card.id))
      };
    }
    const battle = Battle.start({
      player:placement(room.seats[0]), opponent:placement(room.seats[1]), learnRules:rules(room.format)
    }, cards, custom, blocks);
    battle.state.firstPlayer = first;
    battle.state.turn = first;
    for (const [index, side] of battleSides.entries()) {
      const {piles} = room.seats[index];
      battle.state[side].deck = piles.deck.map(card => card.id);
      battle.state[side].gDeck = piles.g.map(card => card.id);
      if (!battle.state[side].gospelRideStarter) {
        battle.state[side].crest = piles.ride.find(card => cards.get(card.id)?.cardType === 'ライドデッキクレスト')?.id;
      }
    }
    return saveBattle(battle.state);
  }

  function finishLearning(room) {
    if (!room.automatic.state || room.automatic.learning) return;
    const state = restoreBattle(room.automatic.state);
    const {learningId, learningSteps = []} = state;
    if (!learningId) return;
    room.automatic.learningAt = Date.now();
    // 学習モデルの勝敗は、プレイヤー2を基準に保存する。
    room.automatic.learning = battleSides.map((side, index) => ({
      id:learningId + '-online-' + index,
      mode:'online',
      won:room.winner === 1,
      steps:learningSteps.filter(step => step.actor === side)
    }));
    state.learningSteps = [];
    room.automatic.state = saveBattle(state);
  }

  function mainOptions(battle) {
    const {state, skills} = battle, side = state.turn;
    const parsed = skills.available('main', {side}).map(rule => ({rule}));
    const registered = custom.filter(rule => rule.trigger !== 'enter').flatMap(rule =>
      [...new Set(Registered.options(state, cards, rule, undefined, skills).map(option => option.source))]
        .map(slot => ({registered:rule, slot})));
    return [...parsed, ...registered];
  }

  function actions(battle) {
    const {state, skills} = battle, who = state[state.turn], hand = who.hand;
    const menu = {cards:[], skills:[], attackers:[], targets:[]};
    if (state.phase === 'ride') {
      if (battle.hasStrideOption()) menu.canStride = true;
      for (const [zone, ids] of [['hand', hand], ['ride', who.rideDeck]]) {
        ids.forEach((id, index) => {
          if (battle.canRide(id, zone === 'ride',index)) menu.cards.push({zone, index, type:'ride'});
        });
      }
    } else if (state.phase === 'main') {
      const destinations = rearCircles.filter(slot => !who.locked.has(slot));
      hand.forEach((id, index) => {
        if (battle.canCall(index)) {
          const dress = Object.fromEntries(destinations.map(slot => [slot,battle.dressOptions(index,slot)])
            .filter(([, options]) => options.length));
          menu.cards.push({zone:'hand', index, type:'call', destinations, ...(Object.keys(dress).length ? {dress} : {})});
        }
        const setOrder = battle.canSetOrder(index);
        if (setOrder || skills.normalOrderRule(index)) menu.cards.push({zone:'hand', index, type:'order', setOrder});
      });
      for (const slot of rearCircles) if (battle.rearMoveTarget(slot)) menu.cards.push({zone:slot, index:0, type:'swap'});
      menu.skills = mainOptions(battle).map(({rule, registered, slot}, index) => ({
        index, id:rule?.id ?? registered.cardId, label:rule?.title ?? Registered.labels[registered.kind],
        slot:rule?.slot ?? slot, event:rule?.event ?? 'main'
      }));
    } else if (state.phase === 'battle') {
      const enemy = state[opposing(state.turn)];
      menu.attackers = battle.attackers(who).map(slot => ({slot, boost:!!battle.booster(slot, who)}));
      menu.targets = attackTargets.filter(slot => enemy.field[slot] && !enemy.locked.has(slot));
    }
    return menu;
  }

  function boardOf(battle, checks, announcements, pending = false) {
    const {state, skills} = battle;
    const pack = (zone, list, flags = () => ({})) => list.map((id, index) => ({
      id, key:zone + '-' + index, index, ...flags(index)
    }));
    const players = battleSides.map(side => {
      const who = state[side];
      const piles = {
        deck:who.deck.length, hand:pack('hand', who.hand), ride:pack('ride', who.rideDeck, index => ({down:!who.rideDeckFaceUp?.has(index)})),
      g:pack('g',who.gDeck||[],index=>({down:!who.gFaceUp?.has(index)})),crest:pack('crest',[who.crest,who.ahshaCrest].filter(Boolean)),
        guardian:pack('guardian', state.guarding?.side === side ? state.guarding.cards.map(card => card.id) : []),
        damage:pack('damage', who.damage, index => ({down:who.damageDown.has(index)})),
        drop:pack('drop', who.drop), bind:pack('bind', who.bind, index => ({down:who.bindDown.has(index)})),
        soul:pack('soul', who.soul), gauge:pack('gauge', who.gauge, index => ({down:!!who.gaugeDown?.has(index)})),
        removed:pack('removed', who.removed),
        order:pack('order', who.order.map(row => row.cardId), index => ({down:who.order[index].faceDown, rest:who.order[index].rested})),
        reveal:pack('reveal', checks[side])
      };
      for (const slot of Object.keys(circleNames)) {
        piles[slot] = who.field[slot] ? pack(slot, [who.field[slot]], () => ({
          rest:who.rested.has(slot), down:who.locked.has(slot),
          attackPower:who.locked.has(slot) ? null : battle.power(who, slot),
          criticalValue:who.locked.has(slot) ? null : skills.critical(who, slot),
          friend:!who.locked.has(slot) && skills.isFriend(who, slot)
        })) : [];
      }
      return {energy:who.energy, generator:who.generatorActive ? who.generator : undefined, piles, markers:who.markers, infiniteMarkers:who.infiniteMarkers, gifts:who.gifts,prison:(who.prison||[]).map(({id})=>({id})),scout:who.scout,
        arms:Object.fromEntries(Object.entries(who.arms||{}).map(([side,{id}])=>[side,{id}])),heart:who.heart?{id:who.heart.id}:null,ahshaCrest:who.ahshaCrest,
        ryujuMarkers:[...(who.ryujuMarkers || [])], ryujuMarkerArt:who.ryujuMarkerArt,
        fusedUnits:who.fusedUnits, dressUnits:Object.fromEntries(Object.entries(who.dressUnits||{}).map(([slot,{type,cards}])=>[slot,{type,cards}]))};
    });
    const active = state.activeAttacker;
    const defender = active && opposing(active.side);
    const target = active?.targets?.[0];
    const attack = active && {index:battleSides.indexOf(active.side), from:active.slot, to:target, targets:active.targets, boost:!!active.boostSlot,
      attacker:state[active.side].field[active.slot], defender:state[defender].field[target]};
    return {players, attack, turn:battleSides.indexOf(state.turn), phase:state.phase, turnNumber:state.turnNumber,
      blangdmireSource:skills.blangdmireFieldSource(),
      notices:announcements.slice(-12), menu:pending || state.result ? null : actions(battle)};
  }

  async function advanceFight(room, input, index, initializing = false) {
    const previous = room.automatic?.pending;
    let command = input;
    let answers = [], randomValues = [];
    if (previous) {
      requireValid(input.type === 'choose' && index === previous.prompt.index, '選択を行うプレイヤーを待っています。', 409);
      command = previous.command;
      answers = [...previous.answers, input.values];
      randomValues = [...previous.randomValues];
    } else {
      requireValid(initializing || input.type !== 'choose', 'すでに解決済みです。', 409);
    }
    let cursor = 0, choiceNumber = 0;
    const random = () => {
      if (cursor === randomValues.length) randomValues.push(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
      return randomValues[cursor++];
    };
    const state = restoreBattle(room.automatic.state);
    state.learningMode = 'online';
    const observe = (side, kind, key) => Learning.observe(state, cards, kind, key, side);
    const battle = Battle.start({learnRules:rules(room.format)}, cards, custom, blocks, {restored:state, random});
    const {skills} = battle;
    const checks = {player:[], opponent:[]};
    const announcements = [];
    const note = text => { announcements.push(text); };
    let attackPowerReading;
    function recordAttackPower(reading) {
      const {attackSide, slot, targetSlot, units} = reading || {};
      if (!attackSide) return;
      const from = attackSide === 'player' ? slot : targetSlot;
      const to = attackSide === 'player' ? targetSlot : slot;
      attackPowerReading = {to,strength:units[attackSide][from],defense:units[opposing(attackSide)][to]};
    }
    // 回答後は同じ処理をやり直すので、公開済みの演出にも同じ番号を割り当てる。
    const history = room.automatic.presentation || [];
    const firstCue = previous?.firstCue ?? (history.at(-1)?.seq || 0) + 1;
    const extendedPresentation = !previous || previous.extendedPresentation === true;
    const guardianPlacement = !previous || previous.guardianPlacement === true;
    const strictChoices = !previous || previous.strictChoices === true;
    const cues = [];
    function cue(type, data = {}) {
      const seq = firstCue + cues.length;
      cues.push({type, ...data});
      return seq;
    }
    let blangdmireSource = skills.blangdmireFieldSource();
    function syncBlangdmireField({expired = false} = {}) {
      const source = skills.blangdmireFieldSource();
      if (source === blangdmireSource) return;
      blangdmireSource = source;
      cue('blangdmireField', {side:source, ...(!source && expired && {expired:true})});
    }
    const choiceLabel = option => option.label && option.label !== option.slot ? option.label :
      circleNames[option.slot] || cardName(option.id);
    const abilitySource = rule => {
      const isOrder = rule.event === 'normalOrder' || rule.event === 'blitz';
      const text = rule.effectText || rule.text || rule.program?.text || (isOrder && cards.get(rule.id)?.effect) || rule.title;
      return {id:rule.id, text};
    };

    async function choose(side, title, options, settings = {}) {
      const available = options.filter(option => !option.disabled);
      const {multiple = false, optional = false, skipLabel, validate, guard, callId, groupByZone, source, strideCost} = settings;
      if (!available.length) return multiple ? [] : null;
      const circles = !guard && available.every(option => !option.id && circleNames[option.slot] && option.zone !== 'field');
      if (available.length === 1 && !optional && !multiple && !(circles && strictChoices)) return available[0];
      const prompt = {index:battleSides.indexOf(side), title, multiple, optional, skipLabel, guard, circles, source,
        ...(strideCost && {strideCost}),
        ...(groupByZone && {groupByZone:true}),
        callId:circles ? callId : undefined,
        options:available.map(option => {
          const publicFaceDown = option.faceDown && (option.zone === 'damage' || option.zone === 'order');
          const canInspect = publicFaceDown || (option.zone === 'bind' && option.inspectFaceDown && option.side === side);
          const hidden = option.faceDown && !canInspect;
          return {
            id:hidden ? undefined : option.id,
            label:hidden ? '裏向きのカード' : publicFaceDown ? cardName(option.id) : choiceLabel(option),
            ...(publicFaceDown && {faceDown:true}),
            context:option.context,
            shield:option.shield,
            ...(strideCost && {strideGrade:option.strideGrade}),
            zone:circles ? 'circle' : option.zone,
            ...(option.slot || option.zone === 'damage' ? {
              slot:option.slot, side:option.side || side, index:option.index
            } : {}),
            ...(guard && {index:option.index, slot:option.slot, source:option.source, grade:option.grade,
              gradeGroup:option.gradeGroup, handGroup:option.handGroup, perfectGuard:option.perfectGuard})
          };
        })};
      if (choiceNumber >= answers.length) {
        const board = boardOf(battle, checks, announcements, true);
        if (board.attack) Object.assign(board.attack, guard ? {to:guard.target,strength:guard.strength,defense:guard.defense} : attackPowerReading);
        throw new BattleInput(prompt, board);
      }
      const values = answers[choiceNumber++];
      requireValid(Array.isArray(values) && new Set(values).size === values.length &&
        (optional || multiple || values.length === 1) && (multiple || values.length <= 1) &&
        values.every(value => Number.isInteger(value) && value >= 0 && value < available.length),
      '選択肢を確認してください。');
      const selected = values.map(value => available[value]);
      if (strideCost && selected.length) {
        requireValid(selected.length <= strideCost.maxCards &&
          selected.reduce((sum,option)=>sum+option.strideGrade,0) >= strideCost.minimum,'超越コストのグレードや枚数を確認してください。');
      }
      requireValid(!validate || validate(selected), 'ガードの条件を満たすカードを選んでください。');
      return multiple ? selected : selected[0] ?? null;
    }

    async function execute(rule, announceFailure = false) {
      if (rule.event === 'normalOrder') observe(rule.side, 'order', rule.id);
      const resolved = await skills.run(rule, async (title, options, optional, finishLabel, context) => {
        const side = context?.chooserSide || rule.side;
        const strideCost = context?.strideCost;
        const selected = await choose(side, title, options, {
          optional:!!strideCost || (!strictChoices || optional) && !options.every(option => option.required),
          multiple:!!strideCost,
          strideCost,
          skipLabel:finishLabel ?? (optional ? '選ばずに進む' : 'キャンセル'),
          groupByZone:context?.groupByZone,
          source:side === rule.side ? abilitySource(context?.rule || rule) : undefined,
          callId:context?.callSource && context.callSource !== 'hand' ? context.callId : undefined
        });
        if (options.some(option => !option.disabled)) {
          for (const choice of Array.isArray(selected) && selected.length ? selected : [strideCost ? null : selected]) {
            const visible = choice?.faceDown && choice.side !== side ? {...choice, inspectFaceDown:false} : choice;
            observe(side, 'abilityCost', Learning.skillChoiceKey(context?.rule || rule, title, visible));
          }
        }
        return selected;
      });
      const events = Events.consume(state, resolved);
      const motions = presentationMotions(state.skillMotions);
      state.skillMotions = [];
      if (resolved) {
        cue('skill', {side:rule.side, id:rule.id, slot:rule.slot, event:rule.event, title:rule.title,
          text:abilitySource(rule).text, sourceZone:rule.sourceZone, sourceIndex:rule.sourceIndex, normalIndex:rule.normalIndex,
          motions,
          divine:rule.divine || rule.program?.divine, phantom:rule.program?.phantom || rule.text?.startsWith('【ファントムスキル】')});
        syncBlangdmireField();
        note(cardName(rule.id) + 'の能力を解決しました。');
        await Events.dispatch(battle, rule, events, {skillEvent, entryAbilities, riddenAbilities, effectDamage});
      } else if (announceFailure) {
        note(cardName(rule.id) + 'の能力は解決できませんでした。コストや対象を確認してください。');
      }
      return resolved;
    }

    async function skillEvent(event, ctx) {
      return Events.resolve(battle, event, ctx, async candidates => {
        if(event==='strideStep'){
          return (await choose(ctx.side,'超越するGユニットを選択',candidates.map(rule=>({id:rule.id,rule})),
            {optional:true,skipLabel:'超越しない'}))?.rule;
        }
        if (candidates.length === 1 || !(event === 'attack' || event === 'guardianEnter')) return candidates[0];
        return (await choose(ctx.side, '解決する能力を選択', candidates.map(rule => ({
          id:rule.id, label:rule.title, rule
        }))))?.rule;
      }, async rule => {
        if (rule.optional && event !== 'strideStep') {
          const used = await choose(rule.side, cardName(rule.id) + 'の能力を使いますか？',
            [{id:rule.id, label:rule.title || '能力を使う'}], {optional:true, skipLabel:'使わない', source:abilitySource(rule)});
          observe(rule.side, 'ability', Learning.abilityKey(rule, !!used));
          if (!used) return false;
        }
        return execute(rule);
      });
    }

    async function riddenAbilities(side) {
      const ridden = state.ridden;
      if (ridden?.side !== side) return;
      await skillEvent('ridden', {side, slot:'vanguard'});
      if (state.ridden === ridden) state.ridden = null;
    }

    async function registeredAbility(rule, entered, sourceSlot, used = []) {
      const side = state.turn, who = state[side];
      const source = {id:rule.cardId, text:Registered.labels[rule.kind]};
      const available = Registered.options(state, cards, rule, entered, skills)
        .filter(option => !sourceSlot || option.source === sourceSlot);
      const movement = Registered.movement(rule.kind);
      const choice = await choose(side, cardName(rule.cardId) + 'の能力', available.map(option => ({
        ...option,
        ...(option.id && !movement && {
          context:[rule.target === 'enemy' ? '相手の盤面' : '自分の盤面', circleNames[option.slot]].filter(Boolean).join('・')
        }),
        label:option.skip ? '0枚を選ぶ' : cardName(option.id) +
          (option.slot ? ' → ' + circleNames[option.slot] : '')
      })), {optional:true, skipLabel:'使わない', source});
      if (!choice) {
        if (available.length) observe(side, 'ability', rule.id + '|decline');
        return;
      }
      if (choice.skip) {
        observe(side, 'ability', rule.id + '|skip');
        return;
      }
      const cost = rule.cb ? await choose(side, '裏向きにするダメージを選択', who.damage.flatMap((id, index) =>
        who.damageDown.has(index) ? [] : [{id, index}]), {source}) : undefined;
      const rideFrom = who.field.vanguard;
      const replaced = who.field[choice.slot];
      const dropIndex = who.drop.length;
      const motions = [];
      if (!Registered.apply(state, cards, rule, choice, entered, cost?.index, skills, motions)) return;
      if (extendedPresentation) {
        if (movement) {
          if (replaced) motions.push({side, id:replaced, from:choice.slot, to:rule.kind === 'ride' ? 'soul' : 'drop',
            pileIndex:rule.kind === 'call' ? dropIndex : undefined, reason:'rule'});
          motions.push({side, id:choice.id, from:rule.from, index:choice.index, to:choice.slot,
            summon:rule.kind !== 'set', orderIndex:rule.kind === 'set' ? who.order.length - 1 : undefined});
          if (rule.from === 'deck') motions.push({side, shuffle:true});
        } else if (rule.kind !== 'lock') {
          motions.push({side:rule.target === 'enemy' ? opposing(side) : side, id:choice.id, from:choice.slot,
            to:rule.kind === 'bind' ? 'bind' : 'drop'});
        }
        cue('skill', {side, id:rule.cardId, slot:choice.source, event:rule.trigger === 'enter' ? 'enter' : 'main',
          title:Registered.labels[rule.kind], motions});
      }
      note(cardName(rule.cardId) + 'の能力を解決しました。');
      if (rule.kind === 'ride') await riddenAbilities(side);
      if (rule.kind === 'call') skills.recordAbilityCall(who, choice.slot, rule.cardId, choice.source === 'vanguard');
      if (['ride', 'call'].includes(rule.kind)) {
        await entryAbilities(choice.slot, [...used, rule.id]);
        const ctx = {side, slot:choice.slot, rideFrom, enterFrom:rule.from};
        await skillEvent('enter', ctx);
        await Events.unitEntered(battle,{...ctx,id:choice.id},skillEvent);
      }
    }

    async function entryAbilities(slot, used = []) {
      const id = state[state.turn].field[slot];
      for (const rule of custom) if (rule.trigger === 'enter' && rule.cardId === id && !used.includes(rule.id)) {
        await registeredAbility(rule, slot, undefined, used);
      }
    }

    const trigger = async (card, purpose, slots, side) =>
      (await choose(side, purpose + 'を適用するユニットを選択',
        slots.map(slot => ({slot, side, zone:'field', id:state[side].field[slot]})), {source:{id:card.cardId}}))?.slot;
    const callbacks = {
      twoPlayers:true,
      async skill(event, ctx) {
        if (event === 'attack') {
          const {side, slot, targetSlot, otherTargets, attackerId} = ctx;
          cue('attack', {side, slot, targetSlot, otherTargets, attackerId});
        }
        if (event === 'battleEnd') cue('attackEnd');
        await skillEvent(event, ctx);
      },
      guardianAbilities:ctx => skillEvent('guardianEnter', ctx),
      guardiansPlaced(data) { if (guardianPlacement) cue('guardiansPlaced', data); },
      playBlitz:execute,
      skillActivation(rule) {
        if (extendedPresentation) cue('skill', rule);
      },
      boost: (side, slot) => cue('boost', {side, slot}),
      guard({guardians, guardIndices, guardSources, defendingSide, declared, guarded}) {
        recordAttackPower(guarded);
        cue('guard', {guardians:[...guardians], guardIndices:[...guardIndices], side:defendingSide, declared, guarded,
          sources:guardSources.map(({source, slot, index}) => ({source, slot, index}))});
      },
      guardResult(blocked) {
        attackPowerReading = undefined;
        cue('guardResult', {blocked:!!blocked});
      },
      retire:({side, id, from}) => cue('toDrop', {side, id, zone:'field', slot:from}),
      heal:(side, index, id) => cue('toDrop', {side, id, zone:'damage', index}),
      async chooseGuards(slot, incoming, target, side) {
        const chosen = await choose(side, (incoming.additional ? '追加ガード' : 'ガード') + ' ・ ' +
          circleNames[target] + '（アタック ' + incoming.strength + ' / 防御 ' + incoming.defense + '）',
          incoming.options.map(option => ({...option, context:option.source === 'field' ? 'インターセプト' :
            option.source === 'blitz' ? 'ブリッツオーダー' : option.perfectGuard ? '守護者' : '手札'})), {
          multiple:true, skipLabel:'ガードしない',
          guard:{slot, target, strength:incoming.strength, defense:incoming.defense, multipleTargets:incoming.multipleTargets,
            additional:incoming.additional, hitPrevented:incoming.hitPrevented},
          validate:options => battle.validGuardSelection(incoming.options, options.map(option => option.index))
        });
        return chosen.map(option => option.index);
      },
      async chooseMultiTarget(defender, slots) {
        return (await choose(opposing(defender), '同時にアタックする相手の前列', slots.flatMap(slot =>
          state[defender].field[slot] && !state[defender].locked.has(slot) ? [{slot, side:defender, zone:'field', id:state[defender].field[slot]}] : [])))?.slot;
      },
      async chooseBlitz(id, eligible, side) {
        return eligible && !!await choose(side, '山札の上をガーディアンにコールしますか？', [{id, label:cardName(id)}],
          {optional:true, skipLabel:'山札の上に置く'});
      },
      deckPlacement:placement => cue('deckPlacement', placement),
      async chooseSuppressedTrigger(side) {
        return (await choose(side, '無効にするトリガー効果', [
          {value:'power', label:'パワー＋10000'}, {value:'critical', label:'クリティカル＋1'}
        ]))?.value;
      },
      async chooseHeal(who, trigger) {
        const side = who === state.player ? 'player' : 'opponent';
        const title = (trigger?.additional ? '追加効果：' : '') + '回復するダメージを選択';
        return (await choose(side, title, who.damage.map((id, index) => ({id, index, side, zone:'damage'})),
          {source:trigger && {id:trigger.id}}))?.index;
      },
      async reveal(data, apply) {
        checks[data.side].push(data.id);
        note(data.label + ' ・ ' + cardName(data.id));
        const check = cue('check', data);
        const {reading, damageIndex, unitStats} = await apply();
        recordAttackPower(reading);
        cue('checkResult', {check, id:data.id, side:data.side, reading, damageIndex, unitStats,
          ...(data.skipTrigger && {skipTrigger:true})});
      }
    };

    async function effectDamage(damage) {
      await battle.effectDamage(damage, trigger, callbacks);
    }

    async function nextPhase(phase) {
      if(phase==='main'&&state.phase==='ride'){
        await skillEvent('strideStep',{side:state.turn});
        if(state.result)return;
      }
      if(phase==='end')skills.endStride(state.turn);
      state.phase = phase;
      cue('phase', {phase, side:state.turn, turnNumber:state.turnNumber});
      if (phase === 'ride') {
        battle.chargeTurnEnergy(state.turn);
        await skillEvent('rideStart', {side:state.turn});
      }
      if (phase === 'main') await skillEvent('mainStart', {side:state.turn});
      if (phase === 'battle') await skillEvent('battleStart', {side:state.turn});
    }

    async function startTurn(side) {
      state.turnNumber = (state.turnNumber || 0) + 1;
      const rested = [...state[side].rested];
      const restedOrders = state[side].order.map(order => order.rested);
      battle.standForTurn(side);
      cue('turn', {side, turnNumber:state.turnNumber, stood:rested.filter(slot => !state[side].rested.has(slot)),
        stoodOrders:restedOrders.flatMap((rested, index) => rested && !state[side].order[index].rested ? [index] : [])});
      const id = state[side].deck[0];
      if (id) cue('draw', {side, id, turnNumber:state.turnNumber});
      battle.drawForTurn(side);
      if (!state.result) await nextPhase(state.activeExtra?.skip.includes('ride') ? 'battle' : 'ride');
    }

    async function play() {
      const side = state.turn, who = state[side];
      const {type, zone, slot, from, to, boost, dress, index:cardIndex} = command;
      if (['ride', 'call', 'order', 'ability'].includes(type)) {
        requireValid(Number.isInteger(cardIndex) && cardIndex >= 0, 'カードまたは能力を選び直してください。');
      }
      if (type === 'start') return startTurn(side);
      if (type === 'advance') {
        if (state.phase === 'ride') {
          if (battle.hasRideOption()) observe(side, 'ride', 'skip');
          return nextPhase('main');
        }
        if (state.phase === 'main') return nextPhase(state.turnNumber === 1 ? 'end' : 'battle');
        if (state.phase === 'battle' && battle.attackers(who).length) observe(side, 'attack', 'end');
        if (state.phase === 'battle' && who.extraBattlePhases > 0) {
          who.extraBattlePhases--;
          return nextPhase('battle');
        }
        if (state.phase === 'battle') return nextPhase('end');
        requireValid(state.phase === 'end', 'フェイズを確認してください。');
        await skillEvent('turnEnd', {side});
        await skillEvent('turnEndOther', {side:opposing(side)});
        if (state.result) return;
        if (who.locked.size) cue('unlock', {side, slots:[...who.locked]});
        who.locked.clear();
        for (const owner of battleSides) Object.assign(state[owner], {
          turnPower:{}, critical:{}, persona:0, driveDelta:0, rasPending:false, rasStood:null
        });
        const next = skills.endTurn(side);
        syncBlangdmireField({expired:true});
        return startTurn(next);
      }
      if (type === 'ride' || type === 'call') {
        const ride = type === 'ride';
        const fromDeck = ride && zone === 'ride';
        const id = (fromDeck ? who.rideDeck : who.hand)[cardIndex];
        const target = ride ? 'vanguard' : slot;
        requireValid(id && (ride ? ['ride', 'hand'].includes(zone) && battle.canRide(id, fromDeck,cardIndex) :
          rearCircles.includes(target) && !who.locked.has(target) && battle.canCall(cardIndex)), 'このカードは配置できません。');
        const discard = fromDeck && !skills.rideDiscardFree(who, id) ? await choose(side, 'ライドコストとして捨てる手札',
          who.hand.map((id, index) => ({id, index, zone:'hand'})), {optional:true, skipLabel:'ライドをやめる'}) : null;
        if (fromDeck && !discard && !skills.rideDiscardFree(who, id)) return;
        const previous = who.field[target], dropIndex = who.drop.length;
        const rearLeavePower = !ride && previous ? skills.rearLeavePower(who, target) : [];
        requireValid(ride ? battle.ride(cardIndex, fromDeck, discard?.index) : battle.call(cardIndex, target, dress), 'このカードは配置できません。');
        const dressed = !ride && dress !== undefined ? who.dressUnits[target] : null;
        const replaced = !ride && previous && !(dressed && dress.includes(target)) ? previous : null;
        if (discard) cue('toDrop', {side, id:discard.id, zone:'hand', index:discard.index});
        cue('place', {side, id, slot:target, zone:fromDeck ? 'ride' : 'hand', index:cardIndex,
          ...(ride && previous && {soulUnder:previous}), ...(replaced && {retired:replaced}),
          ...(dressed ? {materials:dress, dressCards:dressed.cards} : {})});
        syncBlangdmireField();
        note(cardName(id) + (ride ? 'にライド' : dressed?.type === 'overDress' ? 'をオーバードレス' :
          dressed?.type === 'crossOverDress' ? 'をクロスオーバードレス' : 'をコール'));
        if (ride) {
          if (state.lastPersona && who.deck.length) cue('draw', {side, id:who.deck[0]});
          battle.drawForPersona();
          const event = state.rideDiscard;
          if (event) {
            await skillEvent('rideDiscard', {side, slot:'rideDiscard', enterFrom:'hand'});
            const index = who.drop[event.index] === event.id ? event.index : who.drop.lastIndexOf(event.id);
            if (index >= 0) await skillEvent('otherDiscard', {side, discard:{id:event.id, index}});
            state.rideDiscard = null;
          }
          await riddenAbilities(side);
        } else if (replaced) {
          const wentToDrop = !metadata.isAbilityExternalCard(cards.get(replaced));
          const transition = {side, id:replaced, index:wentToDrop ? dropIndex : -1, from:target, to:'drop', reason:'rule',rearLeavePower};
          if(rearLeavePower.length)await skillEvent('rearLeft',{side,transition});
          if (wentToDrop) await skillEvent('retired', {side, transition});
          for (const owner of battleSides) await skillEvent('rearRetired', {side:owner, transition});
        }
        const ctx = {side, slot:target, rideFrom:ride ? previous : undefined, enterFrom:dressed?.type || (fromDeck ? 'rideDeck' : 'hand')};
        await entryAbilities(target);
        await skillEvent('enter', ctx);
        await Events.unitEntered(battle,{...ctx,id},skillEvent);
        if (ride) {
          if (!state.result) await nextPhase('main');
        }
        return;
      }
      if (type === 'order') {
        const id = who.hand[cardIndex];
        const normal = skills.normalOrderRule(cardIndex);
        if (normal) return execute(normal);
        requireValid(battle.setOrder(cardIndex), 'このオーダーはプレイできません。');
        if (extendedPresentation) cue('setOrder', {side, id, index:cardIndex, orderIndex:who.order.length - 1});
        note(cardName(id) + 'をプレイ');
        await skillEvent('orderPlaced',{side,slot:'order:'+(who.order.length-1)});
        return skillEvent('orderUsed', {side, orderUse:{id, event:'setOrder'}});
      }
      if (type === 'ability') {
        const option = state.phase === 'main' && mainOptions(battle)[cardIndex];
        requireValid(option, 'この能力は使えません。');
        if (option.rule) {
          observe(side, 'ability', Learning.abilityKey(option.rule, true));
          return execute(option.rule, true);
        }
        return registeredAbility(option.registered, undefined, option.slot);
      }
      if (type === 'swap') {
        const target = battle.rearMoveTarget(slot);
        requireValid(battle.moveRear(slot), 'このリアガードは移動できません。');
        if (extendedPresentation) cue('swap', {side, slot, target});
        return;
      }
      if (type === 'attack') {
        const enemy = state[opposing(side)];
        requireValid(state.phase === 'battle' && battle.attackers(who).includes(from) &&
          attackTargets.includes(to) && enemy.field[to] && !enemy.locked.has(to) &&
          (!boost || battle.booster(from, who)), 'このアタックは宣言できません。');
        note(cardName(who.field[from]) + 'がアタック');
        const result = side === 'player' ? await battle.attack(from, !!boost, to, [], trigger, callbacks) :
          await battle.enemyAttack(from, [], to, trigger, callbacks, !!boost);
        if (result) note(result.blocked && !result.hitRears.length ? 'アタックを防ぎました。' : 'アタックがヒットしました。');
        return;
      }
      throw new RequestError(400, 'この操作は使えません。');
    }

    if (!previous && !initializing) {
      requireValid(index === battleSides.indexOf(state.turn) && input.type !== 'start', '自分のターンに操作してください。', 409);
    }
    try {
      await play();
      syncBlangdmireField();
      state.log = [];
      room.automatic.state = saveBattle(state);
      room.automatic.pending = null;
      room.automatic.board = boardOf(battle, checks, announcements);
    } catch (error) {
      if (!(error instanceof BattleInput)) throw error;
      room.automatic.pending = {command, answers, randomValues, prompt:error.prompt, firstCue, extendedPresentation, strictChoices, guardianPlacement};
      room.automatic.board = error.board;
    }
    savePresentation(room, cues, firstCue);
    const {board, pending} = room.automatic;
    Object.assign(room, {turn:board.turn, turnNumber:board.turnNumber, attack:board.attack, phase:board.phase});
    room.note = pending ? room.seats[pending.prompt.index].name + 'の選択を待っています。' :
      board.notices.at(-1) || room.seats[room.turn].name + 'のターン';
    if (!pending && state.result) {
      room.stage = 'ended';
      room.attack = null;
      const opponentWon = Learning.opponentWon(state.result);
      room.winner = opponentWon === false ? 0 : 1;
      const loser = 1 - room.winner;
      const reason = state.result.includes('山札切れ') ? 'が山札切れになりました。' :
        'が' + state[battleSides[loser]].damage.length + 'ダメージに達しました。';
      room.note = room.seats[loser].name + reason;
      if (opponentWon !== null) finishLearning(room);
    }
  }

  return {
    validateDeck, finishLearning,
    async start(room, index) {
      room.automatic.state = setup(room, battleSides[index]);
      return advanceFight(room, {type:'start'}, index, true);
    },
    act:advanceFight
  };
}
