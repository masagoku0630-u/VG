/* トリガーの出ない1ターン問題用。表示用データや保存したデッキは変更しない。 */
const MissionBattle = (() => {
  const front = ['frontLeft', 'vanguard', 'frontRight'];
  const back = ['backLeft', 'backCenter', 'backRight'];
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : (typeof module !== 'undefined' ? require('../VGカードリスト/card-metadata.js') : null);
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : require('./mission-text-compiler.js');
  const rideRules = typeof VGDeckRules !== 'undefined' ? VGDeckRules : require('../VGデッキ作成/VG-Deck-rules.js');
  const expand = entries => (entries || []).flatMap(e => Array(e.count).fill(e.cardId));
  const faceDownIndices = entries => new Set((entries || []).flatMap(entry => Array(entry.count).fill(!!entry.faceDown))
    .flatMap((down, index) => down ? [index] : []));
  function startingDeck(entries = []) {
    const deck = Array(entries.reduce((sum, e) => sum + e.count, 0)).fill(null);
    const random = [];
    for (const { cardId, count, positions = [] } of entries) {
      if (positions.length > count) throw Error('山札の固定位置が配置枚数を超えています。');
      for (const pos of positions) {
        if (!Number.isInteger(pos) || pos < 1 || pos > deck.length || deck[pos - 1] !== null)
          throw Error('山札の固定位置を確認してください：' + pos + '枚目');
        deck[pos - 1] = cardId;
      }
      for (let i = positions.length; i < count; i++) random.push(cardId);
    }
    for (let i = random.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [random[i], random[j]] = [random[j], random[i]];
    }
    return deck.map(id => id === null ? random.pop() : id);
  }
  function start(mission, cards, customRules = [], abilityBlocks, {restored, random} = {}) {
    const lookup = id => cards.get(id);
    function side(data) {
      const rideDeck = expand(data.remainingRide).filter(id => cards.get(id)?.name !== 'エネルギージェネレーター');
      const hand = expand(data.hand), deck = startingDeck(data.remainingMain || data.remainingDeck);
      // 配置で指定された順序を使い、追加のオーバートリガーを一番下に置く。
      rideDeck.sort((a, b) => Number(rideRules.isOverTrigger(cards.get(a))) - Number(rideRules.isOverTrigger(cards.get(b))));
      return {
        gauge: expand(data.gauge), gaugeDown: faceDownIndices(data.gauge),
        removed: [], bind: expand(data.bind), bindDown: faceDownIndices(data.bind),
        field: { ...data.field }, markers: { ...data.markers }, hand, damage: expand(data.damage),
        ryujuMarkerUse: data.ryujuMarkerUse ?? metadata.ryujuDeckUse(data.field?.vanguard, rideDeck, [...deck,...hand], lookup),
        dressUnits: structuredClone(data.dressUnits || {}),
        damageDown: faceDownIndices(data.damage),
        energy: Number.isInteger(data.energy) && data.energy >= 0 ? data.energy : 0,
        generatorActive:Number(cards.get(data.field?.vanguard)?.grade)>0||Number(data.energy)>0,
        generator: expand(data.generator || data.ride).find(id => cards.get(id)?.name === 'エネルギージェネレーター'),
        gospelRideStarter:rideRules.rideOrderSubtype(lookup(data.field?.vanguard))==='福音',
        soul: expand(data.soul), standRestricted: new Set(data.standRestricted || []), gifts: [],
        rideDeck, gDeck:expand(data.gDeck || data.g), drop: expand(data.drop), deck, fixedDeckOrder: (data.remainingMain || data.remainingDeck || []).some(e => e.positions?.length),
        rideDeckFaceUp:new Set(),gFaceUp:new Set(),scout:[],
        rideOrigins:{field:new Set(rideDeck.length&&Number(cards.get(data.field?.vanguard)?.grade)===0?['vanguard']:[])},
        order: (data.order || []).flatMap(e => Array.from({ length: e.count }, () => ({ cardId: e.cardId, rested: e.condition === 'rest',faceDown:!!e.faceDown||e.condition==='down',standRestricted: !!e.standRestricted }))),
        locked: new Set(Object.keys(data.fieldConditions || {}).filter(slot => data.fieldConditions[slot] === 'locked')),
        rested: new Set(Object.keys(data.fieldConditions || {}).filter(slot => data.fieldConditions[slot] === 'rest')), turnPower: {}, critical: {}, attackCounts: {}, persona: 0
      };
    }
    let player = restored?.player ?? side(mission.player), opponent = restored?.opponent ?? side(mission.opponent);
    for (const who of [player,opponent]) {
      who.scout??=[];
      who.gFaceUp??=new Set();
      who.ryujuMarkerUse ??= metadata.ryujuDeckUse(who.field.vanguard, who.rideDeck,
        [...who.deck,...who.hand,...who.soul,...who.drop,...who.bind], lookup);
    }
    const giftMarkers = new Map();
    if (mission.learnRules?.imaginaryGifts && metadata) {
      for (const [id, card] of cards) {
        const type = metadata.markerGift(card);
        if (type && !giftMarkers.has(type)) giftMarkers.set(type, id);
      }
    }
    const state = restored ?? { abilities: mission.abilities !== false, learningSteps: [], learningId: globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random(), player, opponent, firstPlayer: mission.learn ? 'opponent' : 'player', turn: 'player', phase: 'setup', result: '', log: [] };
    const observeHuman = (kind, key, actor = state.turn) => {
      if ((actor === 'player' || state.learningMode === 'online') && typeof MissionLearning !== 'undefined') {
        MissionLearning.observe(state, cards, kind, key, actor);
      }
    };
    if (mission.freeFight && !restored) state.firstPlayer = Math.random() < .5 ? 'player' : 'opponent';
    if (random) Object.defineProperty(state, 'random', {value:random});
    const skillRuntime=typeof MissionSkillEngine!=='undefined'?MissionSkillEngine:(typeof require==='function'?require('./mission-skill-engine.js'):null);
    const skills=skillRuntime?.create(state,cards,abilityBlocks,power);
    const card = (who, slot) => cards.get(who.field[slot]);
    // 独立した【永】能力を行単位で解釈。未知の条件を無条件として扱わない。
    const parsedEffects = new Map();
    function continuousRules(effect = '') {
      if (mission.abilities === false) return [];
      if (parsedEffects.has(effect)) return parsedEffects.get(effect);
      const rules = [];
      for (const program of skills.programs(effect)) {
        const step = program.ok && program.event === 'continuous' && program.steps.find(entry => entry.op === 'continuousStats');
        if (step) {
          rules.push({
            zones: program.zones,
            applies: (who,slot,id) => {
              if (step.turn !== 'both' && ((state[state.turn] === who) !== (step.turn !== '相手'))) return false;
              return skills.conditionApplies(who,slot,id,program.condition);
            },
            power: step.stat === 'パワー' ? step.amount : 0,
            shield: step.stat === 'シールド' ? step.amount : (step.shield ?? 0),
            adjustment:step.adjustment,stat:step.stat==='パワー'?'power':'shield'
          });
          continue;
        }
        if (program.registered) continue;
        const line = program.text.normalize('NFKC').replace(/[ \t]*\n[ \t]*/g, '');
        const header = compiler.readHeader(line);
        if (header?.kind !== '永' || !header.zones?.length || header.once || header.divine) continue;
        const parts = /^(.*?)このユニットの(パワー|シールド)([+-]\d+)(?:\/シールド([+-]\d+))?。(?:\(相手ターンも有効\))?$/.exec(header.body);
        if (!parts) continue;
        const [, condition, stat, value, shieldValue] = parts;
        let applies;
        let match;
        if (!condition) applies = () => true;
        else if ((match = /^あなたのソウルに「([^」]+)」があるなら、$/.exec(condition)))
          applies = who => who.soul.some(id => cards.get(id)?.name === match[1]);
        else if (condition === 'このターンにあなたがオーダーをプレイしているなら、')
          applies = who => state[state.turn] === who && (who.setOrderPlayed || who.normalOrderPlayed);
        else if (condition === 'あなたのターン中、' || condition === '自分のターン中、') applies = who => state[state.turn] === who;
        else if (condition === '相手のターン中、') applies = who => state[state.turn] !== who;
        else continue;
        rules.push({
          zones: header.zones, applies, power: stat === 'パワー' ? Number(value) : 0,
          shield: stat === 'シールド' ? Number(value) : Number(shieldValue || 0)
        });
      }
      parsedEffects.set(effect, rules);
      return rules;
    }
    function continuousBonus(unit, who, slot, stat) {
      if(slot==='vanguard'&&who.vanguardSilenced)return 0;
      return continuousRules(unit?.effect || '').reduce((sum, rule) =>
        sum + (compiler.matchesZone(rule.zones, slot) && rule.applies(who,slot,unit?.cardId) ? rule[stat]+(rule.stat===stat&&rule.adjustment&&skills.conditionApplies(who,slot,unit?.cardId,rule.adjustment.condition)?rule.adjustment.amount:0) : 0), 0);
    }
    function power(who, slot) {
      const unit = card(who, slot);
      let bonus = (skills?.bonus(who,slot,'power')||0) + continuousBonus(unit, who, slot, 'power');
      if (customRules.length) bonus += MissionAbilities.bonus(customRules, who.field[slot], 'power');
      if (mission.abilities !== false && who === state[state.turn] && unit) {
        if (slot === 'vanguard' && !who.vanguardSilenced&&unit.name === '奇跡の運命王 レザエル・ヴィータ') {
          bonus += 5000 * who.soul.filter(id => cards.get(id)?.name === '奇跡の運命者 レザエル').length;
        }
        if (vargaRear(who, slot)) bonus += 5000;
      }
      const persona=front.includes(slot)||back.includes(slot)&&skills?.rearPersona(who)?who.persona:0;
      return (skills?.powerBase(who,slot)??(Number(unit?.power)||0)) + bonus + persona + (who.turnPower[slot] || 0);
    }
    function fieldStats() {
      const statsFor = who => Object.fromEntries(Object.keys(who.field).filter(slot => who.field[slot] && !who.locked.has(slot))
        .map(slot => [slot, {power:power(who,slot), critical:skills?.critical(who,slot) ?? 1+(who.critical[slot]||0)}]));
      return {player:statsFor(state.player), opponent:statsFor(state.opponent)};
    }
    function vargaRear(who, slot) {
      const vg = card(who, 'vanguard');
      return mission.abilities !== false && slot !== 'vanguard' && card(who, slot)?.name === '無双の幻真獣 ザルヴァ・ドラグニア' &&
        Number(vg?.grade) >= 3 && vg.name.includes('ヴァルガ');
    }
    function shield(id, defender = opponent) {
      const unit = cards.get(id);
      return Math.max(0,(Number(unit?.shield) || 0) + continuousBonus(unit, defender, 'guardian', 'shield') + (skills?.orderShield(defender,id)||0) + (customRules.length ? MissionAbilities.bonus(customRules, id, 'shield') : 0));
    }
    function attackers(who=player) {
      return [...front,...back.filter(slot=>skills?.canAttackRear(who,slot))].filter(slot => who.field[slot] && !who.locked.has(slot) && !who.rested.has(slot)&&!skills?.cannotAttack(who,slot));
    }
    function driveChecks(who,slot) {
      const unit=card(who,slot);
      if(!unit||slot!=='vanguard'&&!who.rearDrive&&!skills?.canDriveRear(who,slot))return 0;
      return skills?.drive(who,slot)??Math.max(0,(Number(unit.grade)>=3?2:1)+(who.driveDelta||0));
    }
    function booster(slot, who = player) {
      const behind = back[front.indexOf(slot)], unit = card(who, behind);
      if (!unit || who.locked.has(behind) || who.rested.has(behind)) return null;
      const gainsBoost = vargaRear(who, behind) && back.every(other =>
        other === behind || who.locked.has(other) || card(who, other)?.name !== unit.name);
      return Number(unit.grade)<=1||gainsBoost||skills?.hasBoost(who,behind)?behind:null;
    }
    function triggerResolution(who, other, type, destination) {
      const finalDamage = destination === 'damage' && who.damage.length + 1 >= (skills?.damageLimit(who)??6);
      const canHeal = who.damage.length > 0 && who.damage.length >= other.damage.length;
      const rezaHeal = finalDamage && type !== 'ヒール' && mission.abilities !== false && who.rezaHeal && !who.fighterSilenced;
      const losingDamage = finalDamage && type !== 'オーバー' && !(type === 'ヒール' && canHeal) && !rezaHeal;
      return { canHeal, rezaHeal, losingDamage };
    }
    async function placeCheckedDamage(who, id, view) {
      const side = who === state.player ? 'player' : 'opponent';
      const index = who.damage.push(id) - 1;
      const lost = who.damage.length >= (skills?.damageLimit(who)??6);
      if (lost) state.result = side === 'player' ? who.damage.length+'ダメージで敗北' : 'ミッションクリア！';
      view.refreshPiles?.();
      if (lost) return;
      await view.damagePlaced?.({side,id,index});
      await view.skill?.('damagePlaced',{side,damageId:id});
    }
    async function resolveRezaHeal(who, view) {
      const side = who === state.player ? 'player' : 'opponent';
      const index = (side === 'player' || view.twoPlayers) && view.chooseHeal ? await view.chooseHeal(who) : 0;
      if (!Number.isInteger(index) || index < 0 || index >= who.damage.length) return;
      await view.heal?.(side, index, who.damage[index]);
      skills?.transferRideOrigin(who,'damage',index,'drop');
      who.drop.push(...who.damage.splice(index, 1));
      who.damageDown = new Set([...who.damageDown].filter(i => i !== index).map(i => i > index ? i - 1 : i));
      who.rezaHeal = false;
    }
    async function attack(slot, boost, targetSlot = 'vanguard', manualGuards, chooseTrigger, view = {}) {
      if (state.result || !attackers().includes(slot) || !front.includes(targetSlot) || !opponent.field[targetSlot] || opponent.locked.has(targetSlot)) return;
      const multi=skills?.multiAttack(player,slot);
      const rear=['frontLeft','frontRight'];
      let otherTargets=[];
      if(multi==='allFront'||multi==='chosenFront'){
        if(multi==='allFront')otherTargets=rear;
        else if(targetSlot!=='vanguard')otherTargets=[targetSlot];
        else{
          const choice=await view.chooseMultiTarget?.(opponent===state.player?'player':'opponent',rear);
          otherTargets=[rear.includes(choice)?choice:rear.find(s=>opponent.field[s])||rear[0]];
        }
        targetSlot='vanguard';
        otherTargets=otherTargets.filter(s=>opponent.field[s]&&!opponent.locked.has(s));
      }
      try {return await resolveAttack(slot,boost,targetSlot,manualGuards,chooseTrigger,view,otherTargets);}
      finally {finishGuardians();skills?.endBattle();state.activeAttacker=null;}
    }
    function finishGuardians(){
      const guarding=state.guarding;
      function dropGuardian(who,entry){
        skills?.putRideOrigin(who,'drop',who.drop.length,entry.rideOrigin);
        who.drop.push(entry.id);
        for(const [index,id] of (entry.dress?.cards||[]).entries()){
          skills?.putRideOrigin(who,'drop',who.drop.length,entry.dress.rideOrigins?.has(index));who.drop.push(id);
        }
      }
      for(const entry of state.pendingAbilityGuardians||[])dropGuardian(state[entry.side],entry);
      state.pendingAbilityGuardians=[];
      if(!guarding)return;
      for(const entry of guarding.cards)dropGuardian(state[guarding.side],entry);
      state.guarding=null;
    }
    async function resolveAttack(slot, boost, targetSlot, manualGuards, chooseTrigger, view, otherTargets=[]) {
      observeHuman('attack', slot + '|' + targetSlot + '|' + Boolean(boost && booster(slot)), player === state.player ? 'player' : 'opponent');
      player.rested.add(slot);
      player.attackCounts[slot] = (player.attackCounts[slot] || 0) + 1;
      player.battleCount=(player.battleCount||0)+1;
      state.activeAttacker={side:player===state.player?'player':'opponent',slot,targets:[targetSlot,...otherTargets]};
      state.pendingAbilityGuardians=[];
      const abilityContext = {
        side:player===state.player?'player':'opponent',slot,targetSlot,otherTargets,battleEndEffects:[],boosted:!!(boost&&booster(slot)),
        attackerId:player.field[slot],attackerSlot:slot,attackerSide:player===state.player?'player':'opponent',
        attackerGrade:skills?.grade(player,slot)??grade(player.field[slot]),targetGrade:skills?.grade(opponent,targetSlot) ?? grade(opponent.field[targetSlot])
      };
      await view.skill?.('attack',abilityContext);
      await view.skill?.('unitAttack',{...abilityContext,slot:undefined});
      await view.skill?.('unitAttack',{...abilityContext,side:opponent===state.player?'player':'opponent',slot:undefined});
      await view.skill?.('attacked',{...abilityContext,side:opponent===state.player?'player':'opponent',slot:undefined});
      for(const rear of otherTargets)await view.skill?.('attacked',{...abilityContext,side:opponent===state.player?'player':'opponent',slot:undefined,targetSlot:rear,targetGrade:skills?.grade(opponent,rear)??grade(opponent.field[rear])});
      if(!player.field[slot]||!opponent.field[targetSlot])return;
      const attacker = card(player, slot);
      const regularSupport=boost&&booster(slot);
      const supporters=skills?.battleBoosters(player,slot)|| (regularSupport?[{slot:regularSupport,id:player.field[regularSupport]}]:[]);
      const support=supporters[0]?.slot;
      const activeSupport=entry=>player.field[entry.slot]===entry.id&&!player.locked.has(entry.slot);
      const boosting=target=>supporters.some(entry=>entry.slot===target&&activeSupport(entry));
      const attackPower=()=>power(player,slot)+supporters.filter(activeSupport).reduce((sum,entry)=>sum+power(player,entry.slot),0);
      const boostContext=(context,entry)=>({...context,boostSlot:entry.slot,boostId:entry.id});
      if(support){
        Object.assign(abilityContext,boostContext(abilityContext,supporters[0]),{boosted:true});
        state.activeAttacker.boostSlot=support;
        state.activeAttacker.boostSlots=supporters.map(entry=>entry.slot);
      }
      player.rested.add(slot);
      for(const entry of supporters)if(activeSupport(entry))player.rested.add(entry.slot);
      for(const entry of supporters)if(activeSupport(entry)){
        const context=boostContext(abilityContext,entry);
        await view.boost?.(abilityContext.side,entry.slot);
        await view.skill?.('boost',{...context,slot:entry.slot});
        await view.skill?.('unitBoost',{...context,slot:undefined,boostEvent:true});
        await view.skill?.('unitBoost',{...context,side:opponent===state.player?'player':'opponent',slot:undefined,boostEvent:true});
      }
      await view.skill?.('guardStart',abilityContext);
      let strength = attackPower();
      const checks = [];
      const guardians = [];
      const guardIndices = [];
      const guardSources = [];
      const defendingSide = opponent === state.player ? 'player' : 'opponent';
      const log = [attacker.name + 'がパワー' + strength + 'でアタック。'];
      let defense = power(opponent, targetSlot);
      function reading() {
        const unitStats = fieldStats();
        const units = {};
        for (const [side, who] of [['player', player], ['opponent', opponent]]) {
          const stats = unitStats[who === state.player ? 'player' : 'opponent'];
          units[side] = Object.fromEntries(Object.keys(who.field).map(key => [key, stats[key]?.power ?? power(who,key)]));
        }
        units.player[slot] = strength;
        units.opponent[targetSlot] = defense;
        return { slot, targetSlot, units, unitStats, hitPrevented:skills?.isHitPrevented(opponent,targetSlot)||false };
      }
      const declared = reading();
      state.guarding={side:defendingSide,cards:[]};
      function placeAbilityGuardians(){
        const pending=(state.pendingAbilityGuardians||[]).filter(entry=>entry.side===defendingSide);state.pendingAbilityGuardians=[];
        for(const entry of pending){guardians.push(entry.id);guardIndices.push(null);guardSources.push({source:entry.source});defense+=shield(entry.id,opponent);state.guarding.cards.push({...entry,resolved:false});}
        return pending;
      }
      const pending=placeAbilityGuardians();
      if(pending.length){const indices=pending.map((_,index)=>index);if(view.guardianAbilities)await view.guardianAbilities({side:defendingSide,targetSlot,guardianIndices:indices});else for(const i of indices)await view.skill?.('guardianEnter',{side:defendingSide,targetSlot,slot:'guardian:'+i,enterFrom:pending[i].source});for(const i of indices){const entry=state.guarding.cards[i];entry.resolved=true;defense+=entry.shieldBonus||0;}}
      const availableGuards = guardOptions(opponent, targetSlot);
      const humanDefender = defendingSide === 'player' || view.twoPlayers;
      if(humanDefender && view.chooseGuards)manualGuards=await view.chooseGuards(slot,{strength,support,options:availableGuards,defense,multipleTargets:otherTargets.length>0,hitPrevented:skills?.isHitPrevented(opponent,targetSlot)},targetSlot,defendingSide);
      const manual = Array.isArray(manualGuards);
      let learningChoice;
      const guardContext = {
        target: targetSlot === 'vanguard' ? 'vanguard' : 'rear', damage: opponent.damage.length,
        critical: skills?.critical(player,slot)??1+(player.critical[slot]||0), drives: driveChecks(player,slot),
        attack: strength, defense, hand: opponent.hand.length, remaining: attackers().length, abilities: mission.abilities !== false
      };
      let chosenIndices;
      const effectiveShield=option=>option.perfectGuard?strength+10000:option.source==='blitz'&&!option.generalBlitz?10000:option.shield;
      if (manual) {
        chosenIndices = [...new Set(manualGuards)].filter(i => availableGuards.some(o => o.index === i));
      } else if (mission.learn && opponent === state.opponent && !state.tutorialGuardDone) {
        // 最初のガード説明を学習AIの「受ける」判断より優先する。
        const options = availableGuards.map(o => ({ ...o, value: effectiveShield(o) }))
          .filter(o => (guardEligible(o.id)||o.source==='blitz'||o.source==='field') && o.value > 0).sort((a, b) => b.value - a.value);
        chosenIndices = [];
        let estimate = defense;
        const driveMargin = guardContext.drives * 10000;
        for (const o of options) {
          chosenIndices.push(o.index); estimate += o.value;
          if (estimate > strength + driveMargin) break;
        }
        if (chosenIndices.length) state.tutorialGuardDone = true;
      } else if (typeof MissionLearning !== 'undefined' && !view.twoPlayers) {
        const vg = card(opponent, 'vanguard');
        const recycleCritical = opponent === state.opponent && state.abilities && typeof MissionAI !== 'undefined' ? MissionAI.criticalDropValue(opponent,cards) : 0;
        const options = availableGuards.flatMap(option => {
          const {id,index,source}=option,value=effectiveShield(option);
          const unit = cards.get(id);
          if ((!guardEligible(id)&&source!=='blitz'&&source!=='field') || value <= 0) return [];
          const keep = unit?.name === vg?.name && Number(unit.grade) === 3 ? 0.8 : Number(unit?.grade) > Number(vg?.grade) ? 0.35 : 0;
          const recycle = source === 'hand' && unit?.triggerType === 'クリティカル' ? Math.min(.4,recycleCritical*.3) : 0;
          return [{ index, shield: value, keep: keep + (source === 'field' ? 0.15 : 0) - recycle }];
        });
        learningChoice = MissionLearning.choose(guardContext, options);
        chosenIndices = learningChoice.indices;
      } else {
        chosenIndices = [];
        let estimate = defense;
        const options = availableGuards.filter(o => effectiveShield(o)>0).sort((a,b)=>effectiveShield(b)-effectiveShield(a));
        if (estimate <= strength && estimate + options.reduce((n,o)=>n+effectiveShield(o),0)>strength) {
          for (const o of options) { chosenIndices.push(o.index); estimate += effectiveShield(o); if (estimate > strength) break; }
        }
      }
      const deferredGuardianBatches=[];
      async function resolveGuardianBatch(guardianIndices){
        const handSize=opponent.hand.length,handGains=state.guarding.handGains||0;
        const beforeDefense=power(opponent,targetSlot);
        if(view.guardianAbilities){
          await view.guardianAbilities({side:defendingSide,targetSlot,guardianIndices});
        }else for(const i of guardianIndices){
          if(state.result)break;
          await view.skill?.('guardianEnter',{side:defendingSide,targetSlot,slot:'guardian:'+i,enterFrom:state.guarding.cards[i].source});
        }
        for(const i of guardianIndices){const entry=state.guarding.cards[i];entry.resolved=true;defense+=entry.shieldBonus||0;}
        defense+=power(opponent,targetSlot)-beforeDefense;
        strength=attackPower();
        return opponent.hand.length>handSize||(state.guarding.handGains||0)>handGains;
      }
      async function placeGuardBatch(options,indices,defer=false){
        const handIndices=opponent.hand.map((_,i)=>i), first=state.guarding.cards.length;
        let playedBlitz=false;
        indices=[...new Set(indices)];
        if(!validGuardSelection(options,indices)){
          if(!manual){const grades=new Set(options.filter(o=>o.source==='hand'&&indices.includes(o.index)).map(o=>o.grade));for(const option of options.filter(o=>o.source==='hand').sort((a,b)=>b.shield-a.shield)){if(validGuardSelection(options,indices))break;if(!indices.includes(option.index)&&(!grades.has(option.grade)||option.handGroup)){indices.push(option.index);grades.add(option.grade);}}}
          if(!validGuardSelection(options,indices))indices=indices.filter(i=>{const option=options.find(o=>o.index===i);return !option?.gradeGroup&&!option?.handGroup;});
        }
        const sorted=[...new Set(indices)].sort((a,b)=>Number(options.find(o=>o.index===a)?.source==='blitz')-Number(options.find(o=>o.index===b)?.source==='blitz'));
        for(const index of sorted){
          const choice=options.find(o=>o.index===index);if(!choice)continue;
          const {id}=choice;
          if(choice.source==='blitz'){
            const at=handIndices.indexOf(index);
            const general=at>=0&&skills?.blitzOrderRule(defendingSide,at,targetSlot);
            if(general){
              const before=power(opponent,targetSlot),beforeAttack=attackPower();
              const used=view.playBlitz?await view.playBlitz(general):await skills.run(general,async(title,choices)=>choices.find(o=>o.slot===targetSlot)||choices[0]);
              if(used){handIndices.splice(at,1);playedBlitz=true;defense+=power(opponent,targetSlot)-before;strength+=attackPower()-beforeAttack;placeAbilityGuardians();log.push(cards.get(id).name+'をプレイ。');}
              continue;
            }
            if(choice.generalBlitz)continue;
            if(at<0||opponent.energy<2||!(skills?skills.canPlayOrder(opponent,id):!opponent.blitzPlayed))continue;
            handIndices.splice(at,1);skills?.transferRideOrigin(opponent,'hand',at,'drop');opponent.drop.push(...opponent.hand.splice(at,1));opponent.energy-=2;opponent.blitzPlayed=true;playedBlitz=true;
            skills?.recordOrderPlay(opponent,id);
            await view.skillActivation?.({side:defendingSide,id,event:'blitz',sourceZone:'hand',sourceIndex:index});
            const top=opponent.deck[0];if(!top)continue;
            const eligible=guardEligible(top);
            const decision=humanDefender&&view.chooseBlitz?await view.chooseBlitz(top,eligible,defendingSide):eligible;
            const call=eligible&&decision;
            if(call){
              opponent.deck.shift();guardians.push(top);guardIndices.push(null);guardSources.push({source:'deck',...view.guardSource?.(defendingSide,{source:'deck',id:top,index:0})});
              defense+=shield(top,opponent)+10000;state.guarding.cards.push({id:top,source:'deck',resolved:false});
              log.push(cards.get(id).name+'：'+cards.get(top).name+'をコール。');
              if(!opponent.deck.length)state.result=defendingSide==='player'?'山札切れで敗北':'相手の山札切れ';
            } else await view.deckPlacement?.({side:defendingSide, deckPosition:'top'});
            continue;
          }
          const visualSource=view.guardSource?.(defendingSide,choice);
          guardians.push(id);defense+=choice.shield;guardSources.push({...choice,...visualSource});
          guardIndices.push(choice.source==='hand'?index:null);
          let rideOrigin,dress;
          if(choice.source==='field'){
            rideOrigin=skills?.takeRideOrigin(opponent,'field',choice.slot);
            dress=opponent.dressUnits?.[choice.slot];
            delete opponent.field[choice.slot];opponent.rested.delete(choice.slot);
            delete opponent.turnPower[choice.slot];delete opponent.critical[choice.slot];
            skills?.resetSlot(opponent,choice.slot,null);
            if(opponent.usedAbilities)delete opponent.usedAbilities[choice.slot];
          }else{
            const at=handIndices.indexOf(index);handIndices.splice(at,1);
            rideOrigin=skills?.takeRideOrigin(opponent,'hand',at);opponent.hand.splice(at,1);
          }
          state.guarding.cards.push({id,source:choice.source,resolved:false,rideOrigin,dress});
          log.push(cards.get(id).name+(choice.source==='field'?'がインターセプト。':'でガード。'));
        }
        const guardianIndices=state.guarding.cards.slice(first).map((_,i)=>first+i);
        if(defer){deferredGuardianBatches.push({target:targetSlot,guardianIndices,playedBlitz});return false;}
        const drew=await resolveGuardianBatch(guardianIndices);
        return playedBlitz||drew;
      }
      async function additionalGuards(drew){
        while(drew&&!state.result){
          const options=guardOptions(opponent,targetSlot);
          if(!options.length)break;
          let extra=[];
          if(humanDefender&&view.chooseGuards){
            extra=await view.chooseGuards(slot,{strength,support,options,defense,additional:true,multipleTargets:otherTargets.length>0,hitPrevented:skills?.isHitPrevented(opponent,targetSlot)},targetSlot,defendingSide);
          }else if(!manual&&defense<=strength&&!skills?.isHitPrevented(opponent,targetSlot)){
            let estimate=defense;
            const available=options.filter(o=>effectiveShield(o)>0).sort((a,b)=>effectiveShield(b)-effectiveShield(a));
            if(estimate+available.reduce((sum,o)=>sum+effectiveShield(o),0)>strength){
              for(const o of available){extra.push(o.index);estimate+=effectiveShield(o);if(estimate>strength)break;}
            }
          }
          if(!extra?.length)break;
          drew=await placeGuardBatch(options,extra);
        }
      }
      await additionalGuards(await placeGuardBatch(availableGuards,chosenIndices,otherTargets.length>0));
      const primaryTarget=targetSlot;
      let primaryShield=defense-power(opponent,targetSlot);
      const rearDefenses=[];
      for(const rear of otherTargets){
        if(state.result||!opponent.field[rear])continue;
        targetSlot=rear;
        defense=power(opponent,rear);
        {
          const options=guardOptions(opponent,rear);
          let indices=[];
          if(humanDefender&&view.chooseGuards){
            indices=await view.chooseGuards(slot,{strength,support,options,defense,multipleTargets:true,hitPrevented:skills?.isHitPrevented(opponent,rear)},rear,defendingSide);
          }else if(!manual&&defense<=strength&&!skills?.isHitPrevented(opponent,rear)){
            let estimate=defense;
            const available=options.filter(o=>effectiveShield(o)>0).sort((a,b)=>effectiveShield(b)-effectiveShield(a));
            if(estimate+available.reduce((sum,o)=>sum+effectiveShield(o),0)>strength){
              for(const o of available){indices.push(o.index);estimate+=effectiveShield(o);if(estimate>strength)break;}
            }
          }
          if(indices?.length)await placeGuardBatch(options,indices,true);
        }
        rearDefenses.push({slot:rear,shield:defense-power(opponent,rear)});
      }
      // 複数のユニットに対するガーディアンをすべて置いた後で登場時能力を解決する。
      const additionalTargets=[];
      for(const {target,guardianIndices,playedBlitz} of deferredGuardianBatches){
        if(state.result)break;
        targetSlot=target;
        const rear=rearDefenses.find(entry=>entry.slot===target);
        defense=power(opponent,target)+(rear?rear.shield:primaryShield);
        const drew=await resolveGuardianBatch(guardianIndices);
        if(drew||playedBlitz)additionalTargets.push(target);
        if(rear)rear.shield=defense-power(opponent,target);else primaryShield=defense-power(opponent,target);
      }
      for(const target of additionalTargets){
        targetSlot=target;
        const rear=rearDefenses.find(entry=>entry.slot===target);
        defense=power(opponent,target)+(rear?rear.shield:primaryShield);
        await additionalGuards(true);
        if(rear)rear.shield=defense-power(opponent,target);else primaryShield=defense-power(opponent,target);
      }
      targetSlot=primaryTarget;
      defense=power(opponent,primaryTarget)+primaryShield;
      const guardMode = !guardians.length && !chosenIndices.length ? 'take' :
        guardContext.drives && defense > strength + 10000 ? 'reserve' : 'minimum';
      const guarded = reading();
      function orient(snapshot) {
        if (defendingSide === 'opponent') return snapshot;
        return {
          ...snapshot,
          slot: snapshot.targetSlot, targetSlot: snapshot.slot,
          units: { player: snapshot.units.opponent, opponent: snapshot.units.player }
        };
      }
      await view.guard?.({ guardians, guardIndices, guardSources, defendingSide, declared: orient(declared), guarded: orient(guarded) });
      async function check(who, destination, label, number, total) {
        // トリガーが出ない問題では、チェック可能な先頭の通常カードをめくる。
        const noTriggers = mission.objective?.includes('トリガーは出ない');
        const index = noTriggers && !who.fixedDeckOrder ? who.deck.findIndex(id => cards.get(id)?.cardType !== 'トリガーユニット') : 0;
        if (index < 0 && who.deck.length) {
          state.result = '設定を確認してください：山札にチェックできる通常カードがありません。';
          return;
        }
        const [id] = who.deck.splice(Math.max(index, 0), 1);
        if (id) {
          const revealed = cards.get(id);
          const type = revealed.cardType === 'トリガーユニット' ? revealed.triggerType : null;
          const finalZone = type === 'オーバー' ? 'removed' : destination;
          const defending = who === player ? opponent : player;
          const {canHeal, rezaHeal, losingDamage} = triggerResolution(who, defending, type, destination);
          async function applyEffect() {
            if (type && !losingDamage) {
              const slots = Object.keys(who.field).filter(key => who.field[key] && !who.locked.has(key));
              const pick = async purpose => {
                if ((who === state.player || view.twoPlayers) && chooseTrigger) {
                  const target = await chooseTrigger(revealed, purpose, slots, who === state.player ? 'player' : 'opponent');
                  if (slots.includes(target)) observeHuman('trigger', purpose + '|' + target, who === state.player ? 'player' : 'opponent');
                  return target;
                }
                if (who === state.opponent && !view.twoPlayers && typeof MissionLearning !== 'undefined') {
                  return MissionLearning.action(state, cards, 'trigger', slots.map(key => ({
                    key: purpose + '|' + key, value: key, prior: (key === (who === player ? slot : targetSlot) ? 0.9 : 0.2) + (!who.rested.has(key) ? 0.1 : 0),
                    strategy: who === player
                      ? (key === slot && (purpose.startsWith('クリティカル') ? strength >= defense : strength < defense && strength + amount >= defense) ? 2 :
                        !who.rested.has(key) && attackers(who).includes(key) ? 1 : 0)
                      : key === targetSlot ? 1 : 0
                  })));
                }
                const primary = who === player ? slot : targetSlot;
                return slots.includes(primary) ? primary : slots[0];
              };
              const beforeAttack=attackPower(),beforeDefense=power(opponent,targetSlot);
              who.triggerCheckedTurn=state.turnNumber;
              strength+=attackPower()-beforeAttack;
              defense+=power(opponent,targetSlot)-beforeDefense;
              let suppressed=null;
              if(type==='クリティカル'&&destination==='hand'&&defending.phantomGabePending&&who!==defending&&mission.abilities!==false){
                suppressed=(defending===state.player||view.twoPlayers)&&view.chooseSuppressedTrigger?await view.chooseSuppressedTrigger(defending===state.player?'player':'opponent'):strength<defense&&strength+10000>=defense?'power':'critical';
                if(suppressed){defending.phantomGabeStolen=suppressed;defending.phantomGabePending=null;}
              }
              const amount = (type === 'オーバー' ? 100000000 : 10000)+(destination==='hand'?(who.driveTriggerPower||0):0);
              const targets = suppressed==='power'?[]:type === 'フロント' ? slots.filter(key => front.includes(key)) : [await pick('パワー＋' + amount.toLocaleString())];
              for (const target of targets) {
                who.turnPower[target] = (who.turnPower[target] || 0) + amount;
                if (who === player && (target === slot || boosting(target))) strength += amount;
                if (who === opponent && target === targetSlot) defense += amount;
              }
              if (type === 'クリティカル'&&suppressed!=='critical') {
                const target = await pick('クリティカル＋1');
                who.critical[target] = (who.critical[target] || 0) + 1;
              }
              if (type === 'ドロー' && who.deck.length) who.hand.push(who.deck.shift());
              let extraHeal=false;
              if(type==='オーバー'){
                if(who.deck.length)who.hand.push(who.deck.shift());
                if(mission.abilities!==false&&destination==='hand'&&revealed.name==='栄典の光竜神 アマルティノア')who.rearDrive=true;
                if(mission.abilities!==false&&destination==='hand'){
                  const ops=skills?.programs(revealed.effect).flatMap(p=>p.steps?.map(s=>s.op)||[])||[];
                  if(ops.includes('overExtraPower')){
                    const target=await pick('追加効果：パワー＋1億');
                    who.turnPower[target]=(who.turnPower[target]||0)+100000000;
                    if(who===player&&(target===slot||boosting(target)))strength+=100000000;
                  }
                  if(ops.includes('overStandVanguard')&&who.rested.delete('vanguard')){
                    who.vanguardStoodTurn=state.turnNumber;const side=who===state.player?'player':'opponent';
                    await view.skill?.('unitStood',{side,transition:{side,slot:'vanguard',id:who.field.vanguard,stand:true,causeId:id}});
                  }
                  if(ops.includes('overVanguardAura')){who.overVanguardAura=(who.overVanguardAura||0)+1;if(who===player&&slot==='vanguard')strength+=10000;}
                  if(ops.includes('overRearAura')){who.overRearAura=(who.overRearAura||0)+1;if(who===player){if(slot!=='vanguard')strength+=10000;strength+=10000*supporters.filter(activeSupport).length;}}
                  if(ops.includes('overAllTriggers')){
                    if(who.deck.length)who.hand.push(who.deck.shift());
                    const criticalTarget=await pick('クリティカル＋1');who.critical[criticalTarget]=(who.critical[criticalTarget]||0)+1;
                    for(const target of slots.filter(key=>front.includes(key))){who.turnPower[target]=(who.turnPower[target]||0)+10000;if(who===player&&(target===slot||boosting(target)))strength+=10000;}
                    extraHeal=true;
                  }
                  if(ops.includes('overDoubleFront'))for(const target of slots.filter(key=>front.includes(key))){
                    const currentPower=power(who,target),currentCritical=skills?.critical(who,target)??1+(who.critical[target]||0);
                    who.turnPower[target]=(who.turnPower[target]||0)+currentPower;who.critical[target]=(who.critical[target]||0)+currentCritical;
                    if(who===player&&(target===slot||boosting(target)))strength+=currentPower;
                  }
                }
              }
              if ((type === 'ヒール'||extraHeal) && canHeal) {
                const index = (who === state.player || view.twoPlayers) && who.damage.length > 1 && view.chooseHeal
                  ? await view.chooseHeal(who) : who === state.opponent && !view.twoPlayers && typeof MissionLearning !== 'undefined'
                    ? MissionLearning.action(state, cards, 'heal', who.damage.map((cardId, i) => ({
                      key: (who.damageDown.has(i) ? 'down|' : 'up|') + cardId, value: i, prior: who.damageDown.has(i) ? 0.8 : 0.1
                    }))) : ([...who.damageDown][0] ?? who.damage.length - 1);
                if (who.damage[index]) observeHuman('heal', (who.damageDown.has(index) ? 'down|' : 'up|') + who.damage[index], who === state.player ? 'player' : 'opponent');
                await view.heal?.(who === state.player ? 'player' : 'opponent', index, who.damage[index]);
                skills?.transferRideOrigin(who,'damage',index,'drop');who.drop.push(...who.damage.splice(index, 1));
                who.damageDown = new Set([...who.damageDown].filter(i => i !== index).map(i => i > index ? i - 1 : i));
              }
              if (rezaHeal) await resolveRezaHeal(who, view);
            }
            return {
              reading: orient(reading()),
              damageIndex: finalZone === 'damage' ? who.damage.length : undefined
            };
          }
          const hasMore = number < total && who.deck.length > 0 && (destination !== 'damage' || who.damage.length < 5);
          if (view.reveal) await view.reveal({ id, label, side: who === state.player ? 'player' : 'opponent', number, total, hasMore,
            ...(type && losingDamage && {skipTrigger:true}) }, applyEffect);
          else await applyEffect();
          checks.push({
            id, label, reading: reading(), side: who === player ? 'player' : 'opponent',
            damageIndex: finalZone === 'damage' ? who.damage.length : undefined
          });
          if (finalZone === 'damage') await placeCheckedDamage(who,id,view);
          else {
            who[finalZone].push(id);
            view.refreshPiles?.();
          }
          log.push(label + '：' + revealed.name + (finalZone === 'removed' ? '（除外）' : ''));
        }
        if (!state.result && !who.deck.length) state.result = who === state.player ? '山札切れで敗北' : '相手の山札切れ';
      }
      async function runChecks(who, destination, label, count) {
        try {
          for (let number = 1; number <= count && !state.result; number++) {
            await check(who, destination, label, number, count);
          }
        } finally {
          await view.checksFinished?.();
        }
      }
      const drives=driveChecks(player,slot);
      if(drives>0){
        if(slot!=='vanguard')player.rearDriveCheckedTurn=state.turnNumber;
        await runChecks(player, 'hand', 'ドライブチェック', drives);
      }
      const blocked = skills?.isHitPrevented(opponent,targetSlot)||defense>strength;
      const hitRears=rearDefenses.filter(({slot:rear,shield})=>opponent.field[rear]&&!skills?.isHitPrevented(opponent,rear)&&power(opponent,rear)+shield<=strength);
      if (typeof MissionLearning !== 'undefined') {
        MissionLearning.guard(state, defendingSide, guardContext, learningChoice?.mode ?? guardMode, guardians.length, blocked);
      }
      await view.guardResult?.(blocked);
      const battleRetirements=[];
      async function retireHitRear(rear){
        const retired = opponent.field[rear];
        if(!retired)return;
        const rearLeavePower=skills?.rearLeavePower(opponent,rear);
        const dropIndex=opponent.drop.length;
        const originated=skills?.takeRideOrigin(opponent,'field',rear);
        const token=/^トークン(?:ユニット)?$/u.test(cards.get(retired)?.cardType);
        if(!token){
          skills?.putRideOrigin(opponent,'drop',dropIndex,originated);opponent.drop.push(retired);
        }
        (opponent.retiredNamesThisTurn??=[]).push(String(cards.get(retired)?.name||'').normalize('NFKC').replace(/[\s“”"「」]/g,''));
        player.enemyRearRetired=(player.enemyRearRetired||0)+1;
        skills?.resetSlot(opponent,rear);
        opponent.rested.delete(rear);
        delete opponent.field[rear];
        delete opponent.turnPower[rear]; delete opponent.critical[rear];
        delete opponent.attackCounts[rear];
        await view.retire?.({side:opponent===state.player?'player':'opponent',id:retired,
          from:rear,to:'drop',pileIndex:dropIndex});
        battleRetirements.push({side:defendingSide,id:retired,from:rear,to:'drop',
          index:token?-1:dropIndex,reason:'battle',rearLeavePower});
        log.push(cards.get(retired).name+'にヒット。');
      }
      if(!state.result)for(const {slot:rear} of hitRears)await retireHitRear(rear);
      if (!state.result && !blocked && targetSlot !== 'vanguard') {
        await retireHitRear(targetSlot);
      } else if (!state.result && !blocked) {
        const hits = skills?.critical(player,slot)??1+(player.critical[slot]||0);
        await runChecks(opponent, 'damage', 'ダメージチェック', hits);
      } else if (!state.result) log.push('アタックはヒットしませんでした。');

      finishGuardians();
      state.log = log;
      if(!state.result)for(const transition of battleRetirements){
        if(transition.rearLeavePower?.length)await view.skill?.('rearLeft',{side:transition.side,transition});
        if(transition.index>=0)await view.skill?.('retired',{side:transition.side,transition});
        for(const side of ['player','opponent'])await view.skill?.('rearRetired',{side,transition});
      }
      if(!state.result&&(!blocked||hitRears.length)){
        const hitContext=blocked?{...abilityContext,targetSlot:hitRears[0].slot}:abilityContext;
        await view.skill?.('attackHit',hitContext);
        for(const entry of supporters)if(activeSupport(entry))await view.skill?.('boostHit',{...boostContext(hitContext,entry),slot:entry.slot});
      }
      if(!state.result)await view.skill?.('battleEnd',abilityContext);
      if(!state.result&&slot==='vanguard')await view.skill?.('vanguardBattleEnd',{...abilityContext,slot:undefined});
      for(const entry of supporters)if(!state.result&&activeSupport(entry))await view.skill?.('boostEnd',{...boostContext(abilityContext,entry),slot:entry.slot});
      return { checks, guardians, guardIndices, guardSources, declared, guarded, defendingSide: 'opponent', blocked, support, hitRears:hitRears.map(entry=>entry.slot) };
    }
    const rearSlots = [...front, ...back].filter(s => s !== 'vanguard');
    const grade = id => Number(cards.get(id)?.grade);
    const unit = id => /ユニット/.test(cards.get(id)?.cardType || '');
    // 通常のターン開始チャージは10まで。効果で超過済みの値を減らさない。
    // 効果による増加は chargeEnergy(side, amount, {limit: Infinity}) を使用可能。
    function chargeEnergy(which, amount, {limit = 10} = {}) {
      const who = state[which];
      if (!who || !Number.isInteger(amount) || amount < 0 || !(limit === Infinity || Number.isInteger(limit) && limit >= 0)) throw Error('エネルギーの指定が不正です');
      const before = who.energy;
      who.energy = Math.max(before, Math.min(limit, before + amount));
      return who.energy - before;
    }
    function chargeTurnEnergy(which) {
      const who = state[which], turn = state.turnNumber;
      if (!who?.generator || !who.generatorActive || state.turn !== which || !Number.isInteger(turn) || turn <= 1 || who.energyChargedTurn === turn) return 0;
      who.energyChargedTurn = turn;
      return chargeEnergy(which, 3);
    }
    function standForTurn(which) {
      state.player.usedAbilities = {}; state.opponent.usedAbilities = {}; state.turn = which;
      state.player.attackCounts = {}; state.opponent.attackCounts = {};
      state.player.magicRestRestricted = false; state.opponent.magicRestRestricted = false;
      for (const who of [state.player, state.opponent]) {
        who.phantomGabeAura=false;who.phantomGabeActive=null;
        if(who===state[which]){
          if(who.phantomGabePending?.enemyTurnSeen)who.phantomGabePending=null;
          if(who.phantomGabeStolen){who.phantomGabeActive=who.phantomGabeStolen;delete who.phantomGabeStolen;}
        }else if(who.phantomGabePending)who.phantomGabePending.enemyTurnSeen=true;
        who.abilityCalled={};who.abilityCallSources=[];who.abilityCallCount=0;who.enteredTurn={};who.selectedByVanguard={};who.delayedOrders=[];who.dropOrderGrants={};who.battleCount=0;who.rearDrive=false;who.blitzPlayed=false;who.maxEnergyBlast=0;who.driveTriggerPower=0;who.restrictIntercept=false;
        who.setOrderPlayed = false;
        who.normalOrderPlayed = false;
        who.onlyKakugetsuOrders=false;who.youthDragonAura=false;who.frontPowerAura=0;who.rearFrontAura=0;who.enemyRearRetired=0;who.retiredNamesThisTurn=[];who.phantomUses=[];who.fusionWaiveSoul=false;who.fusionCbDiscount=0;who.mythDeckBattle=null;
        who.playedOrderNames = [];
        who.unitsEnteredThisTurn=0;
        delete who.orderPlayLimit;
      }
      const who = state[which];
      for (const slot of who.rested) if (!who.standRestricted.has(slot)) who.rested.delete(slot);
      for (const order of who.order) if (!order.standRestricted) order.rested = false;
      who.turnStartGrade=skills?.grade(who,'vanguard')??grade(who.field.vanguard);
    }
    function drawForTurn(which) {
      const who = state[which];
      if (who.deck.length) who.hand.push(who.deck.shift());
      if (!who.deck.length) state.result = which === 'player' ? '山札切れで敗北' : '相手の山札切れ';
      state.phase = 'ride';
    }
    function orderCard(id) {
      const card = cards.get(id);
      return card && (metadata?.normalizeOrderSubtype(card) ?? card);
    }
    function canSetOrder(index) {
      const who = state[state.turn], id = who.hand[index];
      const card = orderCard(id);
      if (state.phase !== 'main' || card?.cardType !== 'セットオーダー') return false;
      return (skills ? skills.canPlayOrder(who,id) : !who.setOrderPlayed) && grade(id) <= (skills ? skills.grade(who,'vanguard') : grade(who.field.vanguard));
    }
    function setOrder(index) {
      if (!canSetOrder(index)) return false;
      const who = state[state.turn], id = who.hand[index];
      observeHuman('order', id);
      const originated=skills?.takeRideOrigin(who,'hand',index);
      who.hand.splice(index, 1);
      skills?.putRideOrigin(who,'order',who.order.length,originated);
      who.order.push({ cardId: id, rested: false,placedTurn:state.turnNumber });
      who.orderPlacedTurn=state.turnNumber;
      if(orderCard(id)?.orderSubtype?.split('/').includes('基地'))who.basePlacedTurn=state.turnNumber;
      if (skills) skills.recordOrderPlay(who,id);
      else who.setOrderPlayed = true;
      return true;
    }
    const oppositeRow = { frontLeft: 'backLeft', backLeft: 'frontLeft', frontRight: 'backRight', backRight: 'frontRight' };
    function rearMoveTarget(slot) {
      const who = state[state.turn], target = oppositeRow[slot];
      if (state.phase !== 'main' || state.result || !target || !who.field[slot] || who.locked.has(slot) || who.locked.has(target)) return null;
      return target;
    }
    function moveRear(slot) {
      const target = rearMoveTarget(slot);
      if (!target) return false;
      const who = state[state.turn];
      const front = slot.startsWith('front') ? slot : target, back = slot.startsWith('back') ? slot : target;
      observeHuman('move', 'swap|' + (who.field[front] || 'empty') + '|' + (who.field[back] || 'empty'));
      skills.swapRear(who,slot,target);
      return true;
    }
    function canCall(index) {
      const who = state[state.turn], id = who.hand[index];
      return state.phase === 'main' && unit(id) && (!skills||skills.allowsNormalCall(who,id,index)) && grade(id) <= (skills?skills.grade(who,'vanguard'):grade(who.field.vanguard))
        && rearSlots.some(slot => !who.locked.has(slot));
    }
    function dressOptions(index, slot) {
      const who = state[state.turn];
      if (state.abilities === false || !canCall(index) || !rearSlots.includes(slot) || who.locked.has(slot)) return [];
      const line = (cards.get(who.hand[index])?.effect || '').normalize('NFKC').split('\n')
        .find(text => /^【(?:クロス)?オーバードレス】\s*[-‐–—―]/u.test(text.trim()));
      if (!line) return [];
      const requirement = line.split('((R)')[0];
      const sources = rearSlots.filter(source => who.field[source] && !who.locked.has(source) &&
        !/^トークン(?:ユニット)?$/u.test(cards.get(who.field[source])?.cardType));
      const nameAt = source => cards.get(who.field[source])?.name;
      const namesAt = source => who.field[source] ? skills.names(who.field[source], 'R', who) : [];
      const type = requirement.includes('【クロスオーバードレス】') ? 'crossOverDress' : 'overDress';
      if (type === 'overDress') {
        const limit = /グレード(\d+)以下/u.exec(requirement);
        const hasNamedBase = [...requirement.matchAll(/「([^」]+)」/gu)].some(match => namesAt(slot).includes(match[1]));
        const dressed = requirement.includes('【オーバードレス】状態') && who.dressUnits?.[slot]?.type === type &&
          who.dressUnits[slot].cards.length && (!limit || skills.grade(who,slot) <= Number(limit[1]));
        return sources.includes(slot) && (hasNamedBase || dressed) ? [{type, sources:[slot]}] : [];
      }
      if (!requirement.includes('「トリクスタ」') || !requirement.includes('〈プレアドラゴン〉')) return [];
      const minimum = Number(/(\d+)枚以上/u.exec(requirement)?.[1] || 1);
      const dragons = sources.filter(source => cards.get(who.field[source])?.race?.includes('プレアドラゴン'));
      const groups = dragons.reduce((groups, source) => [...groups,
        ...groups.filter(group => group.every(other => nameAt(other) !== nameAt(source))).map(group => [...group,source])], [[]]);
      return sources.filter(source => namesAt(source).includes('トリクスタ')).flatMap(base => {
        const countsAsTwo = cards.get(who.field[base])?.effect?.includes('合計2枚分として選んでよい');
        return groups.filter(group => {
          if (group.includes(base) && !countsAsTwo) return false;
          return requirement.includes('望む枚数') ? group.length >= minimum : group.length === minimum;
        }).map(group => ({type, sources:[base,...group.filter(source => source !== base)]}));
      });
    }
    function call(index, slot, sources) {
      const who = state[state.turn];
      if (!canCall(index) || !rearSlots.includes(slot) || who.locked.has(slot)) return false;
      const dress = sources !== undefined && Array.isArray(sources) && dressOptions(index, slot).find(option =>
        option.sources.length === sources.length && option.sources.every((source, index) => source === sources[index]));
      if (sources !== undefined && !dress) return false;
      const callKey = slot + '|' + who.hand[index];
      observeHuman('call', dress ? dress.type + '|' + callKey + '|' + dress.sources.join(',') : callKey);
      const materialOrigins=new Set();
      const materialSuppressed={};
      const newMaterials=[];
      let materialCount=0;
      const materials = dress && dress.sources.flatMap(source => {
        const currentDress=who.dressUnits?.[source],under=currentDress?.cards||[];
        const ids = [...under,who.field[source]];
        for(const index of currentDress?.rideOrigins||[])materialOrigins.add(materialCount+index);
        for(const [index,turn] of Object.entries(currentDress?.suppressed||{}))materialSuppressed[materialCount+Number(index)]=turn;
        if(skills.takeRideOrigin(who,'field',source))materialOrigins.add(materialCount+under.length);
        newMaterials.push({id:who.field[source],index:materialCount+under.length});
        materialCount+=ids.length;
        skills.resetSlot(who,source,null);
        delete who.field[source];
        delete who.turnPower[source];
        delete who.critical[source];
        delete who.usedAbilities?.[source];
        who.rested.delete(source);
        return ids;
      });
      if (who.field[slot]){
        const originated=skills?.takeRideOrigin(who,'field',slot);
        if(!/^トークン(?:ユニット)?$/u.test(cards.get(who.field[slot])?.cardType)){
          skills?.putRideOrigin(who,'drop',who.drop.length,originated);who.drop.push(who.field[slot]);
        }
        (who.retiredNamesThisTurn??=[]).push(String(cards.get(who.field[slot])?.name||'').normalize('NFKC').replace(/[\s“”"「」]/g,''));
        state[state.turn==='player'?'opponent':'player'].enemyRearRetired=(state[state.turn==='player'?'opponent':'player'].enemyRearRetired||0)+1;
      }
      if (who.usedAbilities) delete who.usedAbilities[slot];
      skills?.resetSlot(who,slot);
      skills?.putRideOrigin(who,'field',slot,skills.takeRideOrigin(who,'hand',index));
      who.field[slot] = who.hand.splice(index, 1)[0];
      if (dress) (who.dressUnits ??= {})[slot] = {type:dress.type, cards:materials,rideOrigins:materialOrigins,suppressed:materialSuppressed,newMaterials,
        toDrop:cards.get(who.field[slot])?.effect?.includes('ドロップ以外に置かれるなら、このユニットのドレス元すべてをドロップに置く') === true};
      (who.enteredTurn??={})[slot]=state.turnNumber;
      who.unitsEnteredThisTurn=(who.unitsEnteredThisTurn||0)+1;
      who.rested.delete(slot); delete who.critical[slot]; delete who.turnPower[slot]; return true;
    }
    function canRide(id, fromDeck,index=null) {
      const who = state[state.turn], diff = grade(id) - (skills?skills.grade(who,'vanguard'):grade(who.field.vanguard));
      return who.rideBlockedTurn!==state.turnNumber&&(!who.rezaRideOnly || cards.get(id)?.name.includes('レザエル')) && (!skills || skills.allowsRide(who,id)) && state.phase === 'ride' && unit(id)
        && (fromDeck ? !rideRules.isOverTrigger(cards.get(id)) && diff === 1 && (who.hand.length > 0||skills?.rideDiscardFree(who,id))&&
          (index==null?who.rideDeck.some((candidate,i)=>candidate===id&&!who.rideDeckFaceUp?.has(i)):!who.rideDeckFaceUp?.has(index)) : diff === 0 || diff === 1);
    }
    function hasRideOption() {
      const who = state[state.turn];
      return who.hand.some(id => canRide(id, false)) || who.rideDeck.some(id => canRide(id, true));
    }
    function ride(index, fromDeck, discard) {
      const who = state[state.turn], source = fromDeck ? who.rideDeck : who.hand;
      const free=fromDeck&&discard==null&&skills?.rideDiscardFree(who,source[index]);
      if (!canRide(source[index],fromDeck,index) || (fromDeck && !free&&!who.hand[discard])) return false;
      observeHuman('ride', (fromDeck ? 'deck|' : 'hand|') + source[index]);
      if (fromDeck && !free) observeHuman('rideCost', who.hand[discard]);
      state.rideDiscard=null;
      if (fromDeck&&!free) {
        const originated=skills?.takeRideOrigin(who,'hand',discard);
        const id=who.hand.splice(discard,1)[0];
        state.rideDiscard={side:state.turn,id,index:who.drop.length,resolved:false};
        skills?.putRideOrigin(who,'drop',who.drop.length,originated);
        who.drop.push(id);
      }
      if (who.usedAbilities) delete who.usedAbilities.vanguard;
      const previous = cards.get(who.field.vanguard);
      const next = cards.get(source[index]);
      const persona = !fromDeck && (skills ? skills.persona(who.field.vanguard, source[index],who)
        : previous?.personaRideIcon === true && next?.personaRideIcon === true && previous.name === next.name);
      who.unisonRideFrom=skills?.isUnison(who)?who.field.vanguard:null;
      const silenced=!!who.vanguardSilenced,releasePersona=skills?.onRide(who,who.field.vanguard,source[index]);
      state.lastPersona = mission.learnRules?.personaRide !== false && (persona || releasePersona);
      if (state.lastPersona) who.persona += 10000;
      delete who.turnPower.vanguard;
      delete who.critical.vanguard;
      const oldTo=skills?.reforgedBind(source[index],who.field.vanguard)?'bind':'soul';
      state.ridden = who.field.vanguard ? {side: state.turn, id: who.field.vanguard,toId:source[index],soulIndex:oldTo==='soul'?who.soul.length:null,silenced} : null;
      const originated=skills?.takeRideOrigin(who,fromDeck?'rideDeck':'hand',index);
      skills?.putRideOrigin(who,oldTo,who[oldTo].length,skills.takeRideOrigin(who,'field','vanguard'));
      who[oldTo].push(who.field.vanguard); who.field.vanguard = source.splice(index, 1)[0];
      skills?.putRideOrigin(who,'field','vanguard',originated);
      skills?.pruneArms(who);
      (who.enteredTurn??={}).vanguard=state.turnNumber;
      who.unitsEnteredThisTurn=(who.unitsEnteredThisTurn||0)+1;
      who.lastRideTurn=state.turnNumber;
      if(who.generator&&!who.generatorActive){who.generatorActive=true;who.crest=who.generator;if(state.turn!==state.firstPlayer)chargeEnergy(state.turn,3);}
      const gift = mission.learnRules?.imaginaryGifts && metadata?.gift(next);
      if (gift) who.gifts.push({ type: gift, cardId: giftMarkers.get(gift) });
      skills?.checkDamageLimit();
      who.rested.delete('vanguard'); return true;
    }
    function drawForPersona() {
      if (!state.lastPersona) return;
      state.lastPersona = false;
      const who = state[state.turn];
      if (who.deck.length) who.hand.push(who.deck.shift());
      if (!who.deck.length) state.result = state.turn === 'player' ? '山札切れで敗北' : '相手の山札切れ';
    }
    function featherTargets(support) {
      const who = state[state.turn];
      if (mission.abilities === false || state.result || !support || card(who, support)?.name !== 'ブレードフェザー・ドラゴン') return [];
      return [...front, ...back].filter(slot => slot !== support && who.field[slot] && !who.locked.has(slot));
    }
    function resolveFeather(support, target) {
      if (!featherTargets(support).includes(target)) return false;
      const who = state[state.turn];
      observeHuman('feather', target);
      skills?.putRideOrigin(who,'soul',who.soul.length,skills.takeRideOrigin(who,'field',support));
      who.soul.push(who.field[support]);
      skills?.resetSlot(who,support,'soul');
      delete who.field[support];
      delete who.turnPower[support];
      who.rested.delete(support);
      who.turnPower[target] = (who.turnPower[target] || 0) + 2000;
      return true;
    }
    function guardEligible(id) { return /ユニット/.test(cards.get(id)?.cardType || ''); }
    async function effectDamage({side,count=1,triggerPowerReduction=0},chooseTrigger,view={}){
      const who=state[side],other=state[side==='player'?'opponent':'player'];if(!who)return false;
      try{for(let number=1;number<=count&&!state.result;number++){
        const id=who.deck.shift(),revealed=cards.get(id);if(!revealed){state.result=side==='player'?'山札切れで敗北':'相手の山札切れ';break;}
        const type = revealed.cardType === 'トリガーユニット' ? revealed.triggerType : null;
        const over = type === 'オーバー';
        const {canHeal, rezaHeal, losingDamage} = triggerResolution(who, other, type, 'damage');
        async function apply(){
          if(type && !losingDamage){
            who.triggerCheckedTurn=state.turnNumber;
            const available=Object.keys(who.field).filter(slot=>who.field[slot]&&!who.locked.has(slot));
            const choose=async purpose=>{
              if ((side==='player'||view.twoPlayers)&&chooseTrigger) {
                const target=await chooseTrigger(revealed,purpose,available,side);
                if (available.includes(target)) observeHuman('trigger',purpose+'|'+target,side);
                return target;
              }
              return available.includes('vanguard')?'vanguard':available[0];
            };
            const amount=Math.max(0,(over?100000000:10000)-triggerPowerReduction);
            const targets=type==='フロント'?available.filter(s=>front.includes(s)):[await choose('パワー＋'+amount.toLocaleString())];
            for(const slot of targets)if(available.includes(slot))who.turnPower[slot]=(who.turnPower[slot]||0)+amount;
            if(type==='クリティカル'){const slot=await choose('クリティカル＋1');if(available.includes(slot))who.critical[slot]=(who.critical[slot]||0)+1;}
            if((type==='ドロー'||over)&&who.deck.length)who.hand.push(who.deck.shift());
            if(type==='ヒール'&&canHeal){
              const index=(side==='player'||view.twoPlayers)&&who.damage.length>1&&view.chooseHeal
                ? await view.chooseHeal(who) : ([...who.damageDown][0]??who.damage.length-1);
              if(Number.isInteger(index)&&index>=0&&index<who.damage.length){
                observeHuman('heal',(who.damageDown.has(index)?'down|':'up|')+who.damage[index],side);
                await view.heal?.(side,index,who.damage[index]);
                skills?.transferRideOrigin(who,'damage',index,'drop');who.drop.push(...who.damage.splice(index,1));
                who.damageDown=new Set([...who.damageDown].filter(i=>i!==index).map(i=>i>index?i-1:i));
              }
            }
            if (rezaHeal) await resolveRezaHeal(who, view);
          }
          return {
            reading: null,
            unitStats: type && !losingDamage ? fieldStats() : undefined,
            damageIndex: over ? undefined : who.damage.length
          };
        }
        if(view.reveal)await view.reveal({id,label:'ダメージチェック',side,number,total:count,hasMore:number<count&&!losingDamage,
          ...(type && losingDamage && {skipTrigger:true})},apply);else await apply();
        if(over){who.removed.push(id);view.refreshPiles?.();}else await placeCheckedDamage(who,id,view);
        if(!state.result&&!who.deck.length)state.result=side==='player'?'山札切れで敗北':'相手の山札切れ';
        state.log.push('ダメージチェック：'+revealed.name);
      }}finally{await view.checksFinished?.();}return true;
    }
    function validGuardSelection(options,indices){
      const selected=options.filter(o=>indices.includes(o.index)&&o.source==='hand');const required=Math.max(0,...selected.map(o=>o.gradeGroup||0));
      const minimum=Math.max(0,...selected.map(o=>o.handGroup||0));return (!required||new Set(selected.map(o=>o.grade)).size>=required)&&(!minimum||selected.length>=minimum);
    }
    function guardOptions(who, targetSlot = 'vanguard') {
      const attack=state.activeAttacker,blocked=attack&&(skills?.blocksSentinels(state[attack.side],attack.slot)||state[attack.side].blockAllSentinelsTurn===state.turnNumber);
      const group=attack?skills?.guardDistinctGrades(state[attack.side],attack.slot)||0:0;
      const minimum=attack?skills?.handGuardMinimum(state[attack.side],attack.slot)||0:0;
      const hand = who.hand.flatMap((id, index) => {
        if(blocked&&skills?.isSentinel(id))return [];
        if(guardEligible(id)&&!(blocked&&skills?.isSentinel(id)))return [{id,index,shield:shield(id,who),source:'hand',grade:grade(id),gradeGroup:skills?.isSentinel(id)?0:group,handGroup:minimum,perfectGuard:skills?.hasPerfectGuard(id,'hand')||false}];
        const side=who===state.player?'player':'opponent',general=skills?.blitzOrderRule(side,index,targetSlot);
        if(general){
          const steps=general.program.steps;
          const estimate=steps.filter(s=>s.op==='unitPower'||s.op==='guardTargetPower').reduce((sum,s)=>sum+s.amount,0);
          return [{id,index,shield:estimate,source:'blitz',generalBlitz:true,perfectGuard:steps.some(step=>step.op==='preventHit')}];
        }
        if(mission.abilities!==false&&who.energy>=2&&(skills?skills.canPlayOrder(who,id):!who.blitzPlayed)&&who.deck.length&&Number(cards.get(id)?.grade)<=(skills?.grade(who,'vanguard')??grade(who.field.vanguard))&&cards.get(id)?.name==='天来せしは奇跡の階')return [{id,index,shield:0,source:'blitz'}];
        return [];
      });
      const intercept = (attack&&state[attack.side].restrictIntercept?[]:['frontLeft', 'frontRight', ...back]).flatMap((slot, i) => {
        const id = who.field[slot];
        if(skills?.cannotIntercept(who,slot))return [];
        const unitized=skills?.isUnitized(who,slot),granted=skills?.gainsBoostIntercept(who,id)||(slot.startsWith('front')&&skills?.gainsIntercept(who,id))||skills?.canInterceptRear(who,slot);
        const interceptable=unitized?slot.startsWith('front')&&skills?.unitizedIntercept(who,slot):guardEligible(id)&&(granted||slot.startsWith('front')&&grade(id)===2);
        return slot !== targetSlot && !attack?.targets?.includes(slot) && id && !who.locked.has(slot) && interceptable
          ? [{ id, index: who.hand.length + i, shield: unitized?skills.unitizedShield(who,slot):shield(id, who)+(skills?.dressShield(who,slot)||0), source: 'field', slot,perfectGuard:skills?.hasPerfectGuard(id,'field')||false }] : [];
      });
      const grades=new Set(hand.filter(o=>o.source==='hand').map(o=>o.grade));
      return [...hand.filter(o=>(!o.gradeGroup||grades.size>=o.gradeGroup)&&(!o.handGroup||hand.filter(c=>c.source==='hand').length>=o.handGroup)), ...intercept];
    }
    function incomingAttack(slot, boost = true, targetSlot = 'vanguard') {
      const who = state.opponent, support = boost && booster(slot, who);
      return {
        support, strength: power(who, slot) + (support ? power(who, support) : 0),
        options: guardOptions(state.player, targetSlot)
      };
    }
    async function enemyAttack(slot, manualGuards = [], targetSlot = "vanguard", chooseTrigger, view, boost = true) {
      [player, opponent] = [opponent, player];
      try {
        const sequence = await attack(slot, boost, targetSlot, manualGuards, chooseTrigger, view);
        if (view?.twoPlayers) return sequence;
        if (sequence) {
          sequence.defendingSide = 'player';
          for (const check of sequence.checks) check.side = check.side === 'player' ? 'opponent' : 'player';
          for (const reading of [sequence.declared, sequence.guarded, ...sequence.checks.map(c => c.reading)]) {
            [reading.slot, reading.targetSlot] = [reading.targetSlot, reading.slot];
            [reading.units.player, reading.units.opponent] = [reading.units.opponent, reading.units.player];
          }
        }
        return sequence;
      } finally { [player, opponent] = [opponent, player]; }
    }
    const hasStrideOption = () => !!skills?.available('strideStep',{side:state.turn}).length;
    return { skills, state, chargeEnergy, chargeTurnEnergy, standForTurn, drawForTurn, canSetOrder, setOrder, canCall, dressOptions, call, rearMoveTarget, moveRear, canRide, hasRideOption, hasStrideOption, ride, drawForPersona, incomingAttack, guardOptions,validGuardSelection, enemyAttack,effectDamage, featherTargets, resolveFeather, attackers, driveChecks, booster, attack, power, shield };
  }
  return { start };
})();
if (typeof module !== 'undefined') module.exports = MissionBattle;
