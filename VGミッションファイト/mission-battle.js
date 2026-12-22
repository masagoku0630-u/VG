/* トリガーの出ない1ターン問題用。表示用データや保存したデッキは変更しない。 */
const MissionBattle = (() => {
  const front = ['frontLeft', 'vanguard', 'frontRight'];
  const back = ['backLeft', 'backCenter', 'backRight'];
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : (typeof module !== 'undefined' ? require('../VGカードリスト/card-metadata.js') : null);
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : require('./mission-text-compiler.js');
  const rideRules = typeof VGDeckRules !== 'undefined' ? VGDeckRules : require('../VGデッキ作成/VG-Deck-rules.js');
  const expand = entries => (entries || []).flatMap(e => Array(e.count).fill(e.cardId));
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
  function start(mission, cards, customRules = [], abilityBlocks) {
    function side(data) {
      const rideDeck = expand(data.remainingRide).filter(id => cards.get(id)?.name !== 'エネルギージェネレーター');
      // 配置で指定された順序を使い、追加のオーバートリガーを一番下に置く。
      rideDeck.sort((a, b) => Number(rideRules.isOverTrigger(cards.get(a))) - Number(rideRules.isOverTrigger(cards.get(b))));
      return {
        gauge: expand(data.gauge), removed: [], bind: expand(data.bind), field: { ...data.field }, markers: { ...data.markers }, hand: expand(data.hand), damage: expand(data.damage),
        damageDown: new Set((data.damage || []).flatMap(e => Array(e.count).fill(!!e.faceDown)).flatMap((down, i) => down ? [i] : [])),
        energy: Number.isInteger(data.energy) && data.energy >= 0 ? data.energy : 0,
        generatorActive:Number(cards.get(data.field?.vanguard)?.grade)>0||Number(data.energy)>0,
        generator: expand(data.generator || data.ride).find(id => cards.get(id)?.name === 'エネルギージェネレーター'),
        soul: expand(data.soul), standRestricted: new Set(data.standRestricted || []), gifts: [],
        rideDeck, drop: expand(data.drop), deck: startingDeck(data.remainingMain || data.remainingDeck), fixedDeckOrder: (data.remainingMain || data.remainingDeck || []).some(e => e.positions?.length),
        order: (data.order || []).flatMap(e => Array.from({ length: e.count }, () => ({ cardId: e.cardId, rested: e.condition === 'rest', standRestricted: !!e.standRestricted }))),
        locked: new Set(Object.keys(data.fieldConditions || {}).filter(slot => data.fieldConditions[slot] === 'locked')),
        rested: new Set(Object.keys(data.fieldConditions || {}).filter(slot => data.fieldConditions[slot] === 'rest')), turnPower: {}, critical: {}, attackCounts: {}, persona: 0
      };
    }
    let player = side(mission.player), opponent = side(mission.opponent);
    const giftMarkers = new Map();
    if (mission.learnRules?.imaginaryGifts && metadata) {
      for (const [id, card] of cards) {
        const type = metadata.markerGift(card);
        if (type && !giftMarkers.has(type)) giftMarkers.set(type, id);
      }
    }
    const state = { abilities: mission.abilities !== false, learningSteps: [], learningId: globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random(), player, opponent, firstPlayer: mission.learn ? 'opponent' : 'player', turn: 'player', phase: 'setup', result: '', log: [] };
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
            applies: who => {
              if (step.turn !== 'both' && ((state[state.turn] === who) !== (step.turn !== '相手'))) return false;
              const condition = program.condition;
              if (!condition) return true;
              if (condition.kind === 'enemyGrade') {
                const enemy=who===state.player?state.opponent:state.player;
                return skills.grade(enemy,'vanguard') >= condition.min;
              }
              return condition.kind === 'ownVanguard' && skills.grade(who, 'vanguard') >= condition.min &&
                skills.names(who.field.vanguard).some(name => name.includes(condition.name.replace(/\s/g, '')));
            },
            power: step.stat === 'パワー' ? step.amount : 0,
            shield: step.stat === 'シールド' ? step.amount : (step.shield ?? 0)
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
      return continuousRules(unit?.effect || '').reduce((sum, rule) =>
        sum + (compiler.matchesZone(rule.zones, slot) && rule.applies(who) ? rule[stat] : 0), 0);
    }
    function power(who, slot) {
      const unit = card(who, slot);
      let bonus = (skills?.bonus(who,slot,'power')||0) + continuousBonus(unit, who, slot, 'power');
      if (customRules.length) bonus += MissionAbilities.bonus(customRules, who.field[slot], 'power');
      if (mission.abilities !== false && who === state[state.turn] && unit) {
        if (slot === 'vanguard' && unit.name === '奇跡の運命王 レザエル・ヴィータ') {
          bonus += 5000 * who.soul.filter(id => cards.get(id)?.name === '奇跡の運命者 レザエル').length;
        }
        if (vargaRear(who, slot)) bonus += 5000;
      }
      return (Number(unit?.power) || 0) + bonus + (front.includes(slot) ? who.persona : 0) + (who.turnPower[slot] || 0);
    }
    function vargaRear(who, slot) {
      const vg = card(who, 'vanguard');
      return mission.abilities !== false && slot !== 'vanguard' && card(who, slot)?.name === '無双の幻真獣 ザルヴァ・ドラグニア' &&
        Number(vg?.grade) >= 3 && vg.name.includes('ヴァルガ');
    }
    function shield(id, defender = opponent) {
      const unit = cards.get(id);
      return (Number(unit?.shield) || 0) + continuousBonus(unit, defender, 'guardian', 'shield') + (skills?.orderShield(defender,id)||0) + (customRules.length ? MissionAbilities.bonus(customRules, id, 'shield') : 0);
    }
    function attackers(who=player) {
      return [...front,...back.filter(slot=>skills?.canAttackRear(who,slot))].filter(slot => who.field[slot] && !who.locked.has(slot) && !who.rested.has(slot)&&!skills?.cannotAttack(who,slot));
    }
    function booster(slot, who = player) {
      const behind = back[front.indexOf(slot)], unit = card(who, behind);
      if (!unit || who.locked.has(behind) || who.rested.has(behind)) return null;
      const gainsBoost = vargaRear(who, behind) && back.every(other =>
        other === behind || who.locked.has(other) || card(who, other)?.name !== unit.name);
      return Number(unit.grade) <= 1 || gainsBoost || skills?.gainsBoostIntercept(who,who.field[behind]) || skills?.gainsBoost(who,behind) ? behind : null;
    }
    async function attack(slot, boost, targetSlot = 'vanguard', manualGuards, chooseTrigger, view = {}) {
      if (state.result || !attackers().includes(slot) || !front.includes(targetSlot) || !opponent.field[targetSlot] || opponent.locked.has(targetSlot)) return;
      try {return await resolveAttack(slot,boost,targetSlot,manualGuards,chooseTrigger,view);}
      finally {finishGuardians();skills?.endBattle();state.activeAttacker=null;}
    }
    function finishGuardians(){
      const guarding=state.guarding;
      if(!guarding)return;
      state[guarding.side].drop.push(...guarding.cards.map(entry=>entry.id));
      state.guarding=null;
    }
    async function resolveAttack(slot, boost, targetSlot, manualGuards, chooseTrigger, view) {
      if (player === state.player && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'attack', slot + '|' + targetSlot + '|' + Boolean(boost && booster(slot)));
      player.rested.add(slot);
      player.attackCounts[slot] = (player.attackCounts[slot] || 0) + 1;
      player.battleCount=(player.battleCount||0)+1;
      state.activeAttacker={side:player===state.player?'player':'opponent',slot};
      const abilityContext = {
        side:player===state.player?'player':'opponent',slot,targetSlot,battleEndEffects:[],
        attackerId:player.field[slot],attackerSlot:slot,attackerSide:player===state.player?'player':'opponent',
        attackerGrade:skills?.grade(player,slot)??grade(player.field[slot]),targetGrade:skills?.grade(opponent,targetSlot) ?? grade(opponent.field[targetSlot])
      };
      await view.skill?.('attack',abilityContext);
      await view.skill?.('unitAttack',{...abilityContext,slot:undefined});
      await view.skill?.('unitAttack',{...abilityContext,side:opponent===state.player?'player':'opponent',slot:undefined});
      await view.skill?.('attacked',{...abilityContext,side:opponent===state.player?'player':'opponent',slot:undefined});
      if(!player.field[slot]||!opponent.field[targetSlot])return;
      const attacker = card(player, slot);
      const support = boost && booster(slot);
      const supportId = support ? player.field[support] : null;
      if (support) {abilityContext.boostSlot=support;abilityContext.boostId=supportId;}
      player.rested.add(slot);
      if (support) {
        player.rested.add(support);
        await view.boost?.(abilityContext.side,support);
        await view.skill?.('boost',{...abilityContext,slot:support});
      }
      let strength = power(player, slot);
      if (support && player.field[support]===supportId) strength += power(player, support);
      const checks = [];
      const guardians = [];
      const guardIndices = [];
      const guardSources = [];
      const availableGuards = guardOptions(opponent, targetSlot);
      const defendingSide = opponent === state.player ? 'player' : 'opponent';
      const log = [attacker.name + 'がパワー' + strength + 'でアタック。'];
      let defense = power(opponent, targetSlot);
      function reading() {
        const units = {};
        for (const [side, who] of [['player', player], ['opponent', opponent]]) {
          units[side] = Object.fromEntries(Object.keys(who.field).map(key => [key, power(who, key)]));
        }
        units.player[slot] = strength;
        units.opponent[targetSlot] = defense;
        return { slot, targetSlot, units,hitPrevented:skills?.isHitPrevented(opponent,targetSlot)||false };
      }
      const declared = reading();
      if(opponent===state.player && view.chooseGuards)manualGuards=await view.chooseGuards(slot,{strength,support,options:guardOptions(opponent,targetSlot),hitPrevented:skills?.isHitPrevented(opponent,targetSlot)},targetSlot);
      const manual = Array.isArray(manualGuards);
      let learningChoice;
      const playerGuardContext = opponent === state.player ? {
        target: targetSlot === 'vanguard' ? 'vanguard' : 'rear', damage: opponent.damage.length,
        critical: 1 + (player.critical[slot] || 0), drives: slot === 'vanguard' ? (Number(attacker.grade) >= 3 ? 2 : 1) : 0,
        attack: strength, defense, hand: opponent.hand.length, remaining: attackers().length, abilities: mission.abilities !== false
      } : null;
      let chosenIndices;
      const effectiveShield=option=>option.perfectGuard?strength+10000:option.source==='blitz'?10000:option.shield;
      if (manual) {
        chosenIndices = [...new Set(manualGuards)].filter(i => availableGuards.some(o => o.index === i));
      } else if (mission.learn && opponent === state.opponent && !state.tutorialGuardDone) {
        // 最初のガード説明を学習AIの「受ける」判断より優先する。
        const options = availableGuards.map(o => ({ ...o, value: effectiveShield(o) }))
          .filter(o => (guardEligible(o.id)||o.source==='blitz') && o.value > 0).sort((a, b) => b.value - a.value);
        chosenIndices = [];
        let estimate = defense;
        const driveMargin = slot === 'vanguard' ? (Number(attacker.grade) >= 3 ? 2 : 1) * 10000 : 0;
        for (const o of options) {
          chosenIndices.push(o.index); estimate += o.value;
          if (estimate > strength + driveMargin) break;
        }
        if (chosenIndices.length) state.tutorialGuardDone = true;
      } else if (typeof MissionLearning !== 'undefined') {
        const vg = card(opponent, 'vanguard');
        const options = availableGuards.flatMap(option => {
          const {id,index,source}=option,value=effectiveShield(option);
          const unit = cards.get(id);
          if ((!guardEligible(id)&&source!=='blitz') || value <= 0) return [];
          const keep = unit?.name === vg?.name && Number(unit.grade) === 3 ? 0.8 : Number(unit?.grade) > Number(vg?.grade) ? 0.35 : 0;
          return [{ index, shield: value, keep: keep + (source === 'field' ? 0.15 : 0) }];
        });
        learningChoice = MissionLearning.choose({
          target: targetSlot === 'vanguard' ? 'vanguard' : 'rear', damage: opponent.damage.length,
          critical: 1 + (player.critical[slot] || 0), drives: slot === 'vanguard' ? (Number(attacker.grade) >= 3 ? 2 : 1) : 0,
          attack: strength, defense, hand: opponent.hand.length, remaining: attackers().length, abilities: mission.abilities !== false
        }, options);
        chosenIndices = learningChoice.indices;
      } else {
        chosenIndices = [];
        let estimate = defense;
        const options = availableGuards.filter(o => effectiveShield(o)>0).sort((a,b)=>effectiveShield(b)-effectiveShield(a));
        if (estimate <= strength && estimate + options.reduce((n,o)=>n+effectiveShield(o),0)>strength) {
          for (const o of options) { chosenIndices.push(o.index); estimate += effectiveShield(o); if (estimate > strength) break; }
        }
      }
      state.guarding={side:defendingSide,cards:[]};
      async function placeGuardBatch(options,indices){
        const handIndices=opponent.hand.map((_,i)=>i), first=state.guarding.cards.length;
        let playedBlitz=false;
        for(const index of new Set(indices)){
          const choice=options.find(o=>o.index===index);if(!choice)continue;
          const {id}=choice;
          if(choice.source==='blitz'){
            const at=handIndices.indexOf(index);
            if(at<0||opponent.energy<2||!(skills?skills.canPlayOrder(opponent,id):!opponent.blitzPlayed))continue;
            handIndices.splice(at,1);opponent.drop.push(...opponent.hand.splice(at,1));opponent.energy-=2;opponent.blitzPlayed=true;playedBlitz=true;
            skills?.recordOrderPlay(opponent,id);
            await view.skillActivation?.({side:defendingSide,id,event:'blitz',sourceZone:'hand',sourceIndex:index});
            const top=opponent.deck[0];if(!top)continue;
            const eligible=guardEligible(top);
            const decision=defendingSide==='player'&&view.chooseBlitz?await view.chooseBlitz(top,eligible):eligible;
            const call=eligible&&decision;
            if(call){
              opponent.deck.shift();guardians.push(top);guardIndices.push(null);guardSources.push({source:'deck',...view.guardSource?.(defendingSide,{source:'deck',id:top,index:0})});
              defense+=shield(top,opponent)+10000;state.guarding.cards.push({id:top,source:'deck',resolved:false});
              log.push(cards.get(id).name+'：'+cards.get(top).name+'をコール。');
              if(!opponent.deck.length)state.result=defendingSide==='player'?'山札切れで敗北':'相手の山札切れ';
            }
            continue;
          }
          const visualSource=view.guardSource?.(defendingSide,choice);
          guardians.push(id);defense+=choice.shield;guardSources.push({...choice,...visualSource});
          guardIndices.push(choice.source==='hand'?index:null);
          if(choice.source==='field'){
            delete opponent.field[choice.slot];opponent.rested.delete(choice.slot);
            delete opponent.turnPower[choice.slot];delete opponent.critical[choice.slot];
            skills?.resetSlot(opponent,choice.slot);
            if(opponent.usedAbilities)delete opponent.usedAbilities[choice.slot];
          }else{
            const at=handIndices.indexOf(index);handIndices.splice(at,1);opponent.hand.splice(at,1);
          }
          state.guarding.cards.push({id,source:choice.source,resolved:false});
          log.push(cards.get(id).name+(choice.source==='field'?'がインターセプト。':'でガード。'));
        }
        const handSize=opponent.hand.length,handGains=state.guarding.handGains||0;
        const guardianIndices=state.guarding.cards.slice(first).map((_,i)=>first+i);
        if(view.guardianAbilities){
          await view.guardianAbilities({side:defendingSide,targetSlot,guardianIndices});
        }else for(const i of guardianIndices){
          if(state.result)break;
          await view.skill?.('guardianEnter',{side:defendingSide,targetSlot,slot:'guardian:'+i,enterFrom:state.guarding.cards[i].source});
        }
        for(const i of guardianIndices){const entry=state.guarding.cards[i];entry.resolved=true;defense+=entry.shieldBonus||0;}
        return playedBlitz||opponent.hand.length>handSize||(state.guarding.handGains||0)>handGains;
      }
      let drew=await placeGuardBatch(availableGuards,chosenIndices);
      while(drew&&!state.result){
        const options=guardOptions(opponent,targetSlot);
        if(!options.length)break;
        let extra=[];
        if(defendingSide==='player'&&view.chooseGuards){
          extra=await view.chooseGuards(slot,{strength,support,options,defense,additional:true,hitPrevented:skills?.isHitPrevented(opponent,targetSlot)},targetSlot);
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
      const playerGuardMode = !guardians.length ? 'take' : defense > strength + 10000 ? 'reserve' : 'minimum';
      const guarded = reading();
      function orient(snapshot) {
        if (defendingSide === 'opponent') return snapshot;
        return {
          slot: snapshot.targetSlot, targetSlot: snapshot.slot,
          units: { player: snapshot.units.opponent, opponent: snapshot.units.player },hitPrevented:snapshot.hitPrevented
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
          const finalZone = revealed.cardType === 'トリガーユニット' && revealed.triggerType === 'オーバー' ? 'removed' : destination;
          async function applyEffect() {
            if (revealed.cardType === 'トリガーユニット') {
              const type = revealed.triggerType;
              const slots = Object.keys(who.field).filter(key => who.field[key] && !who.locked.has(key));
              const pick = async purpose => {
                if (who === state.player && chooseTrigger) {
                  const target = await chooseTrigger(revealed, purpose, slots);
                  if (slots.includes(target) && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'trigger', purpose + '|' + target);
                  return target;
                }
                if (who === state.opponent && typeof MissionLearning !== 'undefined') {
                  return MissionLearning.action(state, cards, 'trigger', slots.map(key => ({
                    key: purpose + '|' + key, value: key, prior: (key === (who === player ? slot : targetSlot) ? 0.9 : 0.2) + (!who.rested.has(key) ? 0.1 : 0)
                  })));
                }
                const primary = who === player ? slot : targetSlot;
                return slots.includes(primary) ? primary : slots[0];
              };
              const amount = type === 'オーバー' ? 100000000 : 10000;
              const targets = type === 'フロント' ? slots.filter(key => front.includes(key)) : [await pick('パワー＋' + amount.toLocaleString())];
              for (const target of targets) {
                who.turnPower[target] = (who.turnPower[target] || 0) + amount;
                if (who === player && (target === slot || target === support)) strength += amount;
                if (who === opponent && target === targetSlot) defense += amount;
              }
              if (type === 'クリティカル') {
                const target = await pick('クリティカル＋1');
                who.critical[target] = (who.critical[target] || 0) + 1;
              }
              if (type === 'ドロー' && who.deck.length) who.hand.push(who.deck.shift());
              if(type==='オーバー'){
                if(who.deck.length)who.hand.push(who.deck.shift());
                if(mission.abilities!==false&&destination==='hand'&&revealed.name==='栄典の光竜神 アマルティノア')who.rearDrive=true;
              }
              const other = who === player ? opponent : player;
              if (type === 'ヒール' && who.damage.length && who.damage.length >= other.damage.length) {
                const index = who === state.player && who.damage.length > 1 && view.chooseHeal
                  ? await view.chooseHeal(who) : who === state.opponent && typeof MissionLearning !== 'undefined'
                    ? MissionLearning.action(state, cards, 'heal', who.damage.map((cardId, i) => ({
                      key: (who.damageDown.has(i) ? 'down|' : 'up|') + cardId, value: i, prior: who.damageDown.has(i) ? 0.8 : 0.1
                    }))) : ([...who.damageDown][0] ?? who.damage.length - 1);
                if (who === state.player && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'heal', (who.damageDown.has(index) ? 'down|' : 'up|') + who.damage[index]);
                await view.heal?.(who === state.player ? 'player' : 'opponent', index, who.damage[index]);
                who.drop.push(...who.damage.splice(index, 1));
                who.damageDown = new Set([...who.damageDown].filter(i => i !== index).map(i => i > index ? i - 1 : i));
              }
            }
            if(mission.abilities!==false && destination==='damage' && who.rezaHeal && revealed.cardType==='トリガーユニット' && revealed.triggerType!=='ヒール' && who.damage.length>=5){
              const index=who===state.player && view.chooseHeal?await view.chooseHeal(who):0;
              if(Number.isInteger(index)&&index>=0&&index<who.damage.length){await view.heal?.(who===state.player?'player':'opponent',index,who.damage[index]);who.drop.push(...who.damage.splice(index,1));who.damageDown=new Set([...who.damageDown].filter(i=>i!==index).map(i=>i>index?i-1:i));who.rezaHeal=false;}
            }
            return { reading: orient(reading()), damageIndex: finalZone === 'damage' ? who.damage.length : undefined };
          }
          const hasMore = number < total && who.deck.length > 0 && (destination !== 'damage' || who.damage.length < 5);
          if (view.reveal) await view.reveal({ id, label, side: who === state.player ? 'player' : 'opponent', number, total, hasMore }, applyEffect);
          else await applyEffect();
          checks.push({
            id, label, reading: reading(), side: who === player ? 'player' : 'opponent',
            damageIndex: finalZone === 'damage' ? who.damage.length : undefined
          });
          who[finalZone].push(id);
          view.refreshPiles?.();
          if (finalZone === 'damage') {
            await view.damagePlaced?.({side:who===state.player?'player':'opponent',id,index:who.damage.length-1});
            if (who.damage.length >= 6) state.result = who === state.player ? '6ダメージで敗北' : 'ミッションクリア！';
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
      if (slot === 'vanguard'||player.rearDrive) {
        const drives = (skills?skills.drive(player,slot):Math.max(0,(Number(attacker.grade)>=3?2:1)+(player.driveDelta||0)));
        await runChecks(player, 'hand', 'ドライブチェック', drives);
      }
      const blocked = skills?.isHitPrevented(opponent,targetSlot)||defense>strength;
      if (learningChoice && opponent === state.opponent) state.learningSteps.push({
        context: learningChoice.context, mode: learningChoice.mode, spent: guardians.length, blocked
      });
      if (playerGuardContext) state.learningSteps.push({ actor: 'player', context: playerGuardContext, mode: playerGuardMode, spent: guardians.length, blocked });
      await view.guardResult?.(blocked);
      if (!state.result && !blocked && targetSlot !== 'vanguard') {
        const retired = opponent.field[targetSlot];
        opponent.drop.push(retired);
        delete opponent.field[targetSlot];
        delete opponent.turnPower[targetSlot]; delete opponent.critical[targetSlot];
        delete opponent.attackCounts[targetSlot];
        await view.retire?.({side:opponent===state.player?'player':'opponent',id:retired,
          from:targetSlot,to:'drop',pileIndex:opponent.drop.length-1});
      } else if (!state.result && !blocked) {
        const hits = 1 + (player.critical[slot] || 0);
        await runChecks(opponent, 'damage', 'ダメージチェック', hits);
      } else if (!state.result) log.push('アタックはヒットしませんでした。');

      finishGuardians();
      state.log = log;
      if(!state.result)await view.skill?.('battleEnd',abilityContext);
      if(!state.result&&slot==='vanguard')await view.skill?.('vanguardBattleEnd',{...abilityContext,slot:undefined});
      if(!state.result && support && player.field[support]===supportId) {
        await view.skill?.('boostEnd',{...abilityContext,slot:support});
      }
      return { checks, guardians, guardIndices, guardSources, declared, guarded, defendingSide: 'opponent', blocked, support };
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
        who.abilityCalled={};who.abilityCallCount=0;who.battleCount=0;who.rearDrive=false;who.blitzPlayed=false;
        who.setOrderPlayed = false;
        who.normalOrderPlayed = false;
        who.playedOrderNames = [];
        delete who.orderPlayLimit;
      }
      const who = state[which];
      for (const slot of who.rested) if (!who.standRestricted.has(slot)) who.rested.delete(slot);
      for (const order of who.order) if (!order.standRestricted) order.rested = false;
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
      if (state.turn === 'player' && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'order', id);
      who.hand.splice(index, 1);
      who.order.push({ cardId: id, rested: false });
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
      if (state.turn === 'player' && typeof MissionLearning !== 'undefined') {
        const front = slot.startsWith('front') ? slot : target, back = slot.startsWith('back') ? slot : target;
        MissionLearning.observe(state, cards, 'move', 'swap|' + (who.field[front] || 'empty') + '|' + (who.field[back] || 'empty'));
      }
      for (const values of [who.field, who.turnPower, who.critical, who.usedAbilities, who.skillModifiers, who.attackCounts,who.abilityCalled]) {
        if (!values) continue;
        const from = values[slot], to = values[target];
        delete values[slot];
        delete values[target];
        if (from !== undefined) values[target] = from;
        if (to !== undefined) values[slot] = to;
      }
      // 同じユニットのターン1回制限も、前後移動に追従させる。
      const movedUses={};
      for(const [key,value] of Object.entries(who.skillUsed||{})){
        const prefix=key.split('|')[0];movedUses[(prefix===slot?target:prefix===target?slot:prefix)+key.slice(prefix.length)]=value;
      }
      who.skillUsed=movedUses;
      for (const flags of [who.rested, who.standRestricted]) {
        const from = flags.delete(slot), to = flags.delete(target);
        if (from) flags.add(target);
        if (to) flags.add(slot);
      }
      return true;
    }
    function canCall(index) {
      const who = state[state.turn], id = who.hand[index];
      return state.phase === 'main' && unit(id) && grade(id) <= (skills?skills.grade(who,'vanguard'):grade(who.field.vanguard))
        && rearSlots.some(slot => !who.locked.has(slot));
    }
    function call(index, slot) {
      const who = state[state.turn];
      if (!canCall(index) || !rearSlots.includes(slot) || who.locked.has(slot)) return false;
      if (state.turn === 'player' && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'call', slot + '|' + who.hand[index]);
      if (who.field[slot]) who.drop.push(who.field[slot]);
      if (who.usedAbilities) delete who.usedAbilities[slot];
      skills?.resetSlot(who,slot);
      who.field[slot] = who.hand.splice(index, 1)[0];
      who.rested.delete(slot); delete who.critical[slot]; delete who.turnPower[slot]; return true;
    }
    function canRide(id, fromDeck) {
      const who = state[state.turn], diff = grade(id) - (skills?skills.grade(who,'vanguard'):grade(who.field.vanguard));
      return (!who.rezaRideOnly || cards.get(id)?.name.includes('レザエル')) && (!skills || skills.allowsRide(who,id)) && state.phase === 'ride' && unit(id)
        && (fromDeck ? !rideRules.isOverTrigger(cards.get(id)) && diff === 1 && who.hand.length > 0 : diff === 0 || diff === 1);
    }
    function hasRideOption() {
      const who = state[state.turn];
      return who.hand.some(id => canRide(id, false)) || who.rideDeck.some(id => canRide(id, true));
    }
    function ride(index, fromDeck, discard) {
      const who = state[state.turn], source = fromDeck ? who.rideDeck : who.hand;
      if (!canRide(source[index], fromDeck) || (fromDeck && !who.hand[discard])) return false;
      if (state.turn === 'player' && typeof MissionLearning !== 'undefined') {
        MissionLearning.observe(state, cards, 'ride', (fromDeck ? 'deck|' : 'hand|') + source[index]);
        if (fromDeck) MissionLearning.observe(state, cards, 'rideCost', who.hand[discard]);
      }
      state.rideDiscard=null;
      if (fromDeck) {
        const id=who.hand.splice(discard,1)[0];
        state.rideDiscard={side:state.turn,id,index:who.drop.length,resolved:false};
        who.drop.push(id);
      }
      if (who.usedAbilities) delete who.usedAbilities.vanguard;
      const previous = cards.get(who.field.vanguard);
      const next = cards.get(source[index]);
      const persona = !fromDeck && (skills ? skills.persona(who.field.vanguard, source[index])
        : previous?.personaRideIcon === true && next?.personaRideIcon === true && previous.name === next.name);
      const releasePersona=skills?.onRide(who,who.field.vanguard,source[index]);
      state.lastPersona = mission.learnRules?.personaRide !== false && (persona || releasePersona);
      if (state.lastPersona) who.persona += 10000;
      delete who.turnPower.vanguard;
      delete who.critical.vanguard;
      state.ridden = who.field.vanguard ? {side: state.turn, id: who.field.vanguard,toId:source[index],soulIndex:who.soul.length} : null;
      who.soul.push(who.field.vanguard); who.field.vanguard = source.splice(index, 1)[0];
      if(who.generator&&!who.generatorActive){who.generatorActive=true;if(state.turn!==state.firstPlayer)chargeEnergy(state.turn,3);}
      const gift = mission.learnRules?.imaginaryGifts && metadata?.gift(next);
      if (gift) who.gifts.push({ type: gift, cardId: giftMarkers.get(gift) });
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
      if (state.turn === 'player' && typeof MissionLearning !== 'undefined') MissionLearning.observe(state, cards, 'feather', target);
      who.soul.push(who.field[support]);
      delete who.field[support];
      delete who.turnPower[support];
      who.rested.delete(support);
      who.turnPower[target] = (who.turnPower[target] || 0) + 2000;
      return true;
    }
    function guardEligible(id) { return /ユニット/.test(cards.get(id)?.cardType || ''); }
    function guardOptions(who, targetSlot = 'vanguard') {
      const attack=state.activeAttacker,blocked=attack&&skills?.blocksSentinels(state[attack.side],attack.slot);
      const hand = who.hand.flatMap((id, index) => {
        if(guardEligible(id)&&!(blocked&&skills?.isSentinel(id)))return [{id,index,shield:shield(id,who),source:'hand',perfectGuard:skills?.hasPerfectGuard(id,'hand')||false}];
        if(mission.abilities!==false&&who.energy>=2&&(skills?skills.canPlayOrder(who,id):!who.blitzPlayed)&&who.deck.length&&Number(cards.get(id)?.grade)<=(skills?.grade(who,'vanguard')??grade(who.field.vanguard))&&cards.get(id)?.name==='天来せしは奇跡の階')return [{id,index,shield:0,source:'blitz'}];
        return [];
      });
      const intercept = ['frontLeft', 'frontRight', ...back].flatMap((slot, i) => {
        const id = who.field[slot];
        const granted=skills?.gainsBoostIntercept(who,id)||(slot.startsWith('front')&&skills?.gainsIntercept(who,id));
        return slot !== targetSlot && id && !who.locked.has(slot) && (granted || (slot.startsWith('front')&&grade(id)===2)) && guardEligible(id)
          ? [{ id, index: who.hand.length + i, shield: shield(id, who), source: 'field', slot,perfectGuard:skills?.hasPerfectGuard(id,'field')||false }] : [];
      });
      return [...hand, ...intercept];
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
    return { skills, state, chargeEnergy, chargeTurnEnergy, standForTurn, drawForTurn, canSetOrder, setOrder, canCall, call, rearMoveTarget, moveRear, canRide, hasRideOption, ride, drawForPersona, incomingAttack, guardOptions, enemyAttack, featherTargets, resolveFeather, attackers, booster, attack, power, shield };
  }
  return { start };
})();
if (typeof module !== 'undefined') module.exports = MissionBattle;
