/* 能力の命令と公開盤面から、行動の先で得られるアタックや次のターンの資源を評価する。 */
const MissionAI = (() => {
  const front = ['frontLeft', 'vanguard', 'frontRight'];
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const behind = {frontLeft: 'backLeft', vanguard: 'backCenter', frontRight: 'backRight'};
  const rowFront = {backLeft: 'frontLeft', backCenter: 'vanguard', backRight: 'frontRight'};
  const zones = {ドロップ:'drop', 手札:'hand', 山札:'deck'};
  const name = card => String(card?.name || '').normalize('NFKC').replace(/[\s“”"「」]/g,'');
  const grade = card => Number(card?.grade) || 0;
  const basePower = card => Number(card?.power) || 0;
  const unit = card => /ユニット/.test(card?.cardType || '');
  const critical = card => card?.triggerType === 'クリティカル';
  const ready = (who, slot) => !!who.field[slot] && !who.rested.has(slot) && !who.locked.has(slot);
  const faceUp = who => who.damage.length - who.damageDown.size;

  function canRecycleCritical(who, cards) {
    return !who.divineUsed && [who.field.vanguard, ...who.rideDeck, ...who.hand]
      .some(id => name(cards.get(id)).includes('レザエル'));
  }

  function guardResources(who, cards) {
    return who.hand.reduce((sum,id)=>{
      const card=cards.get(id), shield=Number(card?.shield)||0;
      return sum+(/【永】[:：]守護者/.test(card?.effect||'')&&who.hand.length>1?Math.max(shield,20000):shield);
    },0);
  }

  function criticalDropValue(who, cards) {
    if (!canRecycleCritical(who,cards)) return 0;
    const stocked = who.drop.filter(id=>critical(cards.get(id))).length;
    const reserve = guardResources(who,cards);
    const risk = who.damage.length >= 4 ? .3 : who.damage.length === 3 ? .7 : 1;
    const spareGuards = reserve >= 45000 ? 1 : reserve >= 25000 ? .65 : .3;
    return Math.max(.15,1.55-stocked*.25)*risk*spareGuards;
  }

  function discardScore(who, cards, id, abilities = true) {
    const card = cards.get(id), vg = cards.get(who.field.vanguard);
    const shield = Number(card?.shield) || 0;
    const keepRide = name(card) === name(vg) && grade(card) >= 3 ? .85 : 0;
    const recycle = abilities && critical(card) ? criticalDropValue(who,cards) : 0;
    const sentinel = /【永】[:：]守護者/.test(card?.effect||'') ? 2 : 0;
    return recycle - keepRide - sentinel - shield / (who.damage.length >= 4 ? 12000 : 22000);
  }

  function callSpecs(rule) {
    if (rule.kind === 'rez-call') return [{op:'call',source:'ドロップ',count:2,totalDamage:true,distinctGrade:true}];
    return (rule.program?.steps || []).flatMap(step => step.op === 'veritasCall'
      ? [{op:'call',source:'ドロップ',count:2,minGrade:2,distinctNames:true}]
      : step.op === 'call' ? [step] : []);
  }

  function eligibleCard(id, spec, who, battle, cards) {
    const card = cards.get(id), g = grade(card);
    return unit(card) && (!spec.normalNonSentinel || (card.cardType==='ノーマルユニット' && !battle.skills?.isSentinel(id))) &&
      (spec.minGrade == null || g >= spec.minGrade) && (spec.maxGrade == null || g <= spec.maxGrade) &&
      (!spec.totalDamage || g <= who.damage.length) && (!spec.nameIncludes || name(card).includes(name({name:spec.nameIncludes})));
  }

  function callSlots(who, spec = {}) {
    return rear.filter(slot => !who.locked.has(slot) && (!spec.row || slot.startsWith(spec.row)));
  }

  function hasCallTargets(rule, who, battle, cards) {
    if (rule.kind === 'rez-call' && !faceUp(who)) return false;
    const primary = callSpecs(rule).some(spec => callSlots(who, spec).length && (who[zones[spec.source]] || [])
      .some(id => eligibleCard(id, spec, who, battle, cards)));
    if (primary || !callSlots(who).length) return primary;
    if (rule.kind==='rez-call' && rule.vita) return who.hand.some(id=>grade(cards.get(id))>=3&&name(cards.get(id)).includes('レザエル')) &&
      who.drop.some(id=>unit(cards.get(id))&&grade(cards.get(id))<=3);
    if (rule.program?.steps.some(step=>step.op==='veritasCall')) return who.hand.some(id=>
      (name(cards.get(id))===name(cards.get(rule.id))||name(cards.get(id)).includes('幻真獣')) &&
      [id,...who.drop].some(candidate=>unit(cards.get(candidate))&&grade(cards.get(candidate))<=3));
    return false;
  }

  function attackRules(battle, slot, target) {
    const {state,skills} = battle, own = state.opponent, enemy = state.player;
    if (!skills || state.abilities === false) return [];
    return skills.available('attack', {side:'opponent',slot,targetSlot:target,attackerSlot:slot,
      attackerId:own.field[slot],attackerSide:'opponent',attackerGrade:skills.grade(own,slot),
      targetGrade:skills.grade(enemy,target),battleEndEffects:[]});
  }

  function attackPowerBonus(rules) {
    return rules.reduce((total,rule) => total + (rule.kind === 'ras-attack' ? 10000
      : rule.effect?.op === 'power' ? rule.effect.count
      : (rule.program?.steps || []).reduce((sum,step)=>sum+(step.op === 'stats' ? Math.max(0,step.power||0) : 0),0)),0);
  }

  function attackChoices(battle, cards) {
    const {state} = battle, own = state.opponent, enemy = state.player;
    const attackers = battle.attackers(own);
    const vanguardRules = attackers.includes('vanguard') ? attackRules(battle,'vanguard','vanguard') : [];
    // 前列を使い切る展開と、先にブースターを補充する展開を比較する。
    const usedFronts = {...own,rested:new Set([...own.rested,'frontLeft','frontRight'])};
    const refillFront = vanguardRules.some(rule => {
      if (!hasCallTargets(rule,own,battle,cards)) return false;
      const futureFront=bestRuleCall(battle,cards,usedFronts,enemy,rule,'front');
      const currentBack=bestRuleCall(battle,cards,own,enemy,rule,'back');
      return futureFront>.65 && futureFront>=currentBack+.1;
    });
    const renewFront = refillFront || vanguardRules.some(rule=>rule.kind==='ras-attack'||rule.program?.steps.some(step=>step.op==='retireBothRows'&&step.row==='front'));
    const choices = [{key:'end',value:null,prior:-.2,strategy:-1.3}];
    for (const slot of attackers) {
      const support = battle.booster(slot,own), power = battle.power(own,slot);
      for (const target of front) {
        if (!enemy.field[target] || enemy.locked.has(target)) continue;
        const rules = attackRules(battle,slot,target), defense = battle.power(enemy,target);
        const effectPower = attackPowerBonus(rules);
        const drive = slot==='vanguard' || own.rearDrive;
        const canCall = rules.some(rule=>hasCallTargets(rule,own,battle,cards));
        for (const boost of support ? [true,false] : [false]) {
          const strength = power+effectPower+(boost?battle.power(own,support):0);
          if (strength<defense && !drive && !canCall) continue;
          const hit = strength>=defense;
          const beforeVanguard = renewFront && slot!=='vanguard' && slot.startsWith('front') && hit;
          const saveBooster = refillFront && beforeVanguard && support && power+effectPower>=defense;
          const pressure = hit ? Math.min(.55,(strength-defense)/30000) : -.55;
          const lethal = target==='vanguard' && enemy.damage.length + 1+(own.critical[slot]||0)>=6;
          const strategy = pressure + (beforeVanguard ? 2.5 : 0) + (slot==='vanguard'&&!renewFront ? .55 : 0) +
            (lethal&&hit ? .6 : 0) + (saveBooster ? (boost ? -.75 : .45) : boost ? .12 : 0);
          choices.push({key:slot+'|'+target+'|'+boost,value:{slot,target,boost},prior:target==='vanguard' ? .8 : .25,strategy});
        }
      }
    }
    return choices;
  }

  function canBoost(battle,cards,who,id,slot) {
    return !!id && (grade(cards.get(id))<=1 || battle.skills?.gainsBoostIntercept(who,id) ||
      (who.field[slot]===id && battle.skills?.gainsBoost(who,slot)));
  }

  function projectedCall(who,id,slot) {
    const projected={...who,field:{...who.field,[slot]:id},rested:new Set(who.rested),turnPower:{...who.turnPower},critical:{...who.critical}};
    projected.rested.delete(slot);delete projected.turnPower[slot];delete projected.critical[slot];
    return projected;
  }

  function columnPressure(battle,cards,own,enemy,slot) {
    const id=own.field[slot];
    if (!ready(own,slot)) return 0;
    const support=behind[slot], supportId=own.field[support];
    const boosted=battle.booster(slot,own)===support;
    const strength=basePower(cards.get(id))+(own.turnPower[slot]||0)+(own.persona||0)+
      (boosted?basePower(cards.get(supportId))+(own.turnPower[support]||0):0);
    const defense=basePower(cards.get(enemy.field.vanguard))+(enemy.turnPower.vanguard||0);
    // 追加のアタックだけでなく、届かない列を届かせる・要求シールドを増やす価値も評価する。
    if (strength<defense) return slot==='vanguard'||battle.state.phase!=='battle' ? .3*Math.max(0,strength)/Math.max(1,defense) : 0;
    return 1.65+Math.min(2.3,(strength-defense)/10000*.85)+(own.critical[slot]||0)*.45;
  }

  function callSlotScore(battle,cards,own,enemy,id,slot,entries=[],source='drop') {
    const card=cards.get(id), old=cards.get(own.field[slot]), isFront=slot.startsWith('front');
    if (!card || own.locked.has(slot) || entries.some(entry=>entry.slot===slot)) return -5;
    const inBattle=battle.state.phase==='battle', abilities=battle.state.abilities!==false;
    const sentinel=battle.skills?.isSentinel(id)||/【永】[:：]守護者/.test(card.effect||'');
    const trigger=card.cardType==='トリガーユニット';
    const pressureSlot=isFront?slot:rowFront[slot];
    const projected=projectedCall(own,id,slot);
    const boostable=canBoost(battle,cards,projected,id,slot)||(!isFront&&battle.booster(pressureSlot,projected)===slot);
    const before=columnPressure(battle,cards,own,enemy,pressureSlot), after=columnPressure(battle,cards,projected,enemy,pressureSlot);
    const pressureGain=after-before;
    const vacant=!old, exhausted=inBattle&&own.rested.has(slot);
    const position=vacant ? .45 : exhausted ? -.15 : -.8;
    const role=isFront ? (grade(card)>=2 ? .5 : boostable ? -.15 : 0) : boostable ? .55 : -1.35;
    const entryValue=abilities&&battle.skills?.programs(card.effect||'').some(program=>program.ok&&program.event==='enter') ? .3 : 0;
    const restandSupport=inBattle&&isFront&&name(cards.get(own.field.vanguard)).includes('ヴェリタス')&&battle.skills?.programs(card.effect||'').some(p=>p.ok&&p.steps.some(s=>s.op==='flavStand')) ? 1.15 : 0;
    const urgent=inBattle&&enemy.damage.length>=4&&pressureGain>=1.2;
    const costly=sentinel ? (source==='hand'?5:3.5) : trigger ? (source==='hand'?3.4:2.5) : 0;
    const conserve=costly*(urgent&&source!=='hand' ? .65 : 1)+(abilities&&critical(card)?criticalDropValue(own,cards)*.5:0);
    return pressureGain*1.15+position+role+entryValue+restandSupport-conserve;
  }

  function bestCallScore(battle,cards,own,enemy,id,entries,spec,source='drop') {
    const scores=callSlots(own,spec).map(slot=>callSlotScore(battle,cards,own,enemy,id,slot,entries,source));
    return scores.length?Math.max(...scores):-5;
  }

  function bestRuleCall(battle,cards,own,enemy,rule,row) {
    const scores=[];
    for (const spec of callSpecs(rule)) {
      if (row && spec.row && row!==spec.row) continue;
      const source=zones[spec.source];
      for (const id of own[source]||[]) {
        if (eligibleCard(id,spec,own,battle,cards)) scores.push(bestCallScore(battle,cards,own,enemy,id,[],{...spec,row:row||spec.row},source));
      }
    }
    const extra = rule.kind==='rez-call'&&rule.vita ? own.hand.filter(id=>grade(cards.get(id))>=3&&name(cards.get(id)).includes('レザエル'))
      : rule.program?.steps.some(step=>step.op==='veritasCall') ? own.hand.filter(id=>name(cards.get(id))===name(cards.get(rule.id))||name(cards.get(id)).includes('幻真獣')) : [];
    if (extra.length) {
      const extraTargets=rule.vita ? own.drop : [...own.drop,...extra];
      for (const id of extraTargets) {
        if (unit(cards.get(id))&&grade(cards.get(id))<=3) scores.push(bestCallScore(battle,cards,own,enemy,id,[],{row},'drop')-.65);
      }
    }
    return scores.length?Math.max(...scores):-5;
  }

  function projectSelectedCalls(battle,cards,own,enemy,entries,ids,spec,source) {
    let score=0;
    for (const id of ids) {
      const choices=callSlots(own,spec).map(slot=>({slot,value:callSlotScore(battle,cards,own,enemy,id,slot,entries,source)}));
      const best=choices.sort((a,b)=>b.value-a.value)[0];
      if (!best) break;
      score+=best.value;
      own=projectedCall(own,id,best.slot);
      entries=[...entries,{slot:best.slot}];
    }
    return {own,entries,score};
  }

  function mainCallScore(battle,cards,id,slot) {
    const {opponent:own,player:enemy}=battle.state;
    const reserve=own.damage.length>=4 ? .65 : .25;
    const handCost=(Number(cards.get(id)?.shield)||0)/30000+(own.hand.length<=3 ? .95 : reserve);
    return callSlotScore(battle,cards,own,enemy,id,slot,[],'hand')/1.5-handCost;
  }

  function effectCallScore(battle,cards,id,slot,source) {
    const {opponent:own,player:enemy}=battle.state;
    return callSlotScore(battle,cards,own,enemy,id,slot,[],source);
  }

  function divineStrategy(battle,cards) {
    const {opponent:own,player:enemy}=battle.state;
    const returned=own.drop.filter(id=>critical(cards.get(id))).length+Number(own.soul.some(id=>critical(cards.get(id))));
    const canAttack=battle.attackers(own).includes('vanguard');
    const drives=canAttack ? Math.max(0,battle.skills?.drive(own,'vanguard')??2) : 0;
    const deckAfter=own.deck.length+returned;
    if (canAttack&&deckAfter<=drives+1) return -3.6;
    const support=battle.booster('vanguard',own);
    const attack=battle.power(own,'vanguard')+(support?battle.power(own,support):0);
    const defense=battle.power(enemy,'vanguard');
    const canPressure=canAttack&&attack+10000>=defense;
    const handNeed=own.hand.length<=2 ? .6 : own.hand.length<=4 ? .15 : 0;
    const finishing=canPressure ? Math.max(0,enemy.damage.length-2)*.2 : 0;
    const driveValue=canAttack ? .6+handNeed+finishing+(canPressure ? .2 : 0) : 0;
    const healValue=own.damage.length>=5 ? 1.65 : own.damage.length===4 ? 1.1 : own.damage.length*.12;
    const risk=own.damage.length>=3&&guardResources(own,cards)<25000 ? .35 : 0;
    const recycleValue=Math.min(1.7,returned*.36);
    const deckValue=returned && deckAfter-drives<=6 ? .6 : 0;
    const deckRisk=canAttack&&deckAfter-drives<=3 ? .7 : 0;
    return driveValue+healValue+risk+recycleValue+deckValue-deckRisk-2.05;
  }

  function deferDivine(battle,cards,rule) {
    if (rule.kind!=='rez-divine') return false;
    const own=battle.state.opponent;
    const value=divineStrategy(battle,cards);
    if (value<-.7) return true;
    if (own.deck.length<=5 && own.drop.some(id=>critical(cards.get(id)))) return false;
    const otherRules=[...battle.skills.available('main',{side:'opponent'}).filter(candidate=>candidate.kind!=='rez-divine'),
      ...own.hand.map((_,index)=>battle.skills.normalOrderRule(index)).filter(Boolean)];
    const mayDropCritical=otherRules.some(candidate=>{
      const steps=candidate.program?.steps||[];
      const costs=steps.flatMap(step=>step.op==='chooseCost'?step.options:[step]);
      return (own.hand.some(id=>critical(cards.get(id)))&&costs.some(step=>step.zone==='hand'||step.op==='discardHand'||step.op==='discardIfHand')) ||
        (own.soul.some(id=>critical(cards.get(id)))&&costs.some(step=>step.zone==='soul'));
    });
    return mayDropCritical;
  }

  function abilityStrategy(battle,cards,rule) {
    const own=battle.state.opponent;
    if (rule.kind==='rez-divine') return divineStrategy(battle,cards);
    if (callSpecs(rule).length) {
      const value=bestRuleCall(battle,cards,own,battle.state.player,rule);
      if (hasCallTargets(rule,own,battle,cards) && value>.2) return .65+Math.min(.5,value/5);
      if (rule.kind==='rez-call'||rule.program?.steps.some(s=>s.op==='veritasCall')||rule.program?.steps.every(s=>['cost','call'].includes(s.op))) return -2.3;
    }
    if (rule.kind==='ras-end'||rule.kind==='ras-divine') return 1.2;
    const steps=rule.program?.steps || (rule.effect?[rule.effect]:[]);
    const draw=steps.filter(step=>step.op==='draw').reduce((sum,step)=>sum+step.count,0);
    if (draw>0 && draw>=own.deck.length) return -2.5;
    const effectSteps=steps.filter(step=>!['cost','chooseCost'].includes(step.op));
    if (effectSteps.length && effectSteps.every(step=>step.op==='cc') && !own.damageDown.size) return -2;
    if (effectSteps.some(step=>step.op==='standSelf') && own.rested.has(rule.slot)) return 1.2;
    const damageCost=steps.filter(step=>step.op==='cost'&&step.zone==='damage').reduce((sum,step)=>sum+step.count,0)+(rule.cost?.op==='cb'?rule.cost.count:0);
    if (rule.event==='main' && damageCost>0 && faceUp(own)<=damageCost &&
        attackRules(battle,'vanguard','vanguard').some(attackRule=>hasCallTargets(attackRule,own,battle,cards))) return -1.35;
    return draw>0 ? .35 : 0;
  }

  function skillOptions(battle,cards,rule,title,options,optional,context={}) {
    const learning = typeof MissionLearning !== 'undefined' ? MissionLearning : require('./mission-learning.js');
    const own=context.own||battle.state.opponent, enemy=context.enemy||battle.state.player;
    const entries=[...(context.entries||[]),...(context.motions||[]).filter(move=>move.summon&&move.side==='opponent').map(move=>({slot:move.to}))];
    const spec=context.callStep||{}, callId=context.callId;
    const callCard=context.intent==='callCard'||/ドロップから.*コール/.test(title);
    const callDestination=context.intent==='callDestination';
    const selection=projectSelectedCalls(battle,cards,own,enemy,entries,context.selectedIds||[],spec,zones[spec.source]||'drop');
    const discard=/捨てる|ドロップに置く|ドロップへ|ソウルブラスト|追加コスト.*ソウル/.test(title);
    const takeHand=/手札に加える/.test(title);
    function score(option) {
      const {id,zone,slot}=option, card=cards.get(id);
      if (option.done) return 0;
      if (option.action!=null) return option.action? .55:0;
      if (callDestination) {
        const source=context.callSource||'drop';
        const value=callSlotScore(battle,cards,own,enemy,callId,slot,entries,source);
        if (value<=-5) return value;
        return value+projectSelectedCalls(battle,cards,projectedCall(own,callId,slot),enemy,[...entries,{slot}],context.remainingIds||[],spec,source).score;
      }
      if (callCard) {
        let value=bestCallScore(battle,cards,selection.own,enemy,id,selection.entries,spec,zone);
        if (spec.totalDamage && (context.remainingCalls||0)>1 && options.some(other=>other!==option&&grade(cards.get(other.id))!==grade(card)&&grade(cards.get(other.id))+grade(card)+(context.totalGrade||0)<=own.damage.length&&bestCallScore(battle,cards,selection.own,enemy,other.id,selection.entries,spec,other.zone)>.3)) value+=.55;
        return value;
      }
      if (option.bottom!=null) {
        const top=options.find(o=>o.bottom===false);
        return Boolean(cards.get(top?.id)?.triggerType) !== option.bottom ? 1 : 0;
      }
      if (discard && (zone==='hand'||zone==='soul')) {
        const preserveSoul=zone==='soul'&&name(card)==='奇跡の運命者レザエル'&&name(cards.get(own.field.vanguard)).includes('レザエル')?1.8:0;
        const veritas=rule.program?.steps.some(step=>step.op==='veritasCall');
        if (title.includes('追加コスト') && (rule.kind==='rez-call'||veritas)) {
          const targets=(veritas?[...own.drop,id]:own.drop).filter(dropId=>unit(cards.get(dropId))&&grade(cards.get(dropId))<=3);
          const best=targets.length?Math.max(...targets.map(dropId=>bestCallScore(battle,cards,own,enemy,dropId,entries,{},'drop'))):-5;
          const calledColumns=new Set(entries.map(entry=>entry.slot.startsWith('front')?entry.slot:rowFront[entry.slot]).filter(slot=>slot&&ready(own,slot)));
          const buff=veritas ? .55*calledColumns.size : 0;
          // 追加コストの後に必須コールがある場合も、守護者を消費するだけの展開は避ける。
          if (best<=.15 && buff<.8) return -2.5;
          return best*.65+buff+discardScore(own,cards,id)-.6;
        }
        const costValue=zone==='soul' ? (critical(card)?(rule.kind==='rez-divine'?1.5:criticalDropValue(own,cards)):0) : discardScore(own,cards,id);
        return .65+costValue-preserveSoul;
      }
      if (discard && zone==='deck') return card?.cardType==='ノーマルユニット'? .4+bestCallScore(battle,cards,own,enemy,id,[],{})/3 : -.8;
      if (takeHand) return .6+(Number(card?.shield)||0)/25000+(grade(card)>grade(cards.get(own.field.vanguard)) ? .35 : 0);
      if (zone==='field'&&slot) {
        if (option.side==='player') return basePower(card)/15000+(slot.startsWith('front') ? .6 : 0)+(!enemy.rested.has(slot) ? .3 : 0);
        if (title.includes('ヒットされない')) return slot===rule.targetSlot?2:0;
        if (title.includes('パワー')) {
          if (slot===rule.attackerSlot && battle.state.activeAttacker?.side==='opponent') return 1.8;
          if (ready(own,slot) && (front.includes(slot)||battle.skills?.canAttackRear(own,slot))) return 1.3;
          if (ready(own,slot) && ready(own,rowFront[slot])) return .8;
          return 0;
        }
      }
      if (option.cost) return option.cost.zone==='energy'?(own.energy-option.cost.count)/10:(own.soul.length-option.cost.count)/6;
      return .3;
    }
    const candidates=options.map(option=>({key:learning.skillChoiceKey(rule,title,option),value:option,prior:0,strategy:score(option)}));
    if (optional) candidates.push({key:learning.skillChoiceKey(rule,title,null),value:null,prior:0,strategy:callCard||callDestination ? .25 : -.05});
    return candidates;
  }

  return {attackChoices,discardScore,mainCallScore,effectCallScore,abilityStrategy,skillOptions,canRecycleCritical,criticalDropValue,deferDivine};
})();
if (typeof module !== 'undefined') module.exports = MissionAI;
