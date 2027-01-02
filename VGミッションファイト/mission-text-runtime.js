/* コンパイル済み命令の実行。渡されたドラフトだけを変更し、成功時に呼び出し元が確定する。 */
const MissionTextRuntime = (() => {
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : require('./mission-text-compiler.js');
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : require('../VGカードリスト/card-metadata.js');
  const placementZones = { deck: '山札', hand: '手札', drop: 'ドロップ', soul: 'ソウル' };
  const columnMate = {frontLeft:'backLeft',backLeft:'frontLeft',frontRight:'backRight',backRight:'frontRight'};
  // サークルの左右は各ファイターから見た向きで保存される。
  const facingCircle = {
    frontLeft:'frontRight',backLeft:'backRight',frontRight:'frontLeft',backRight:'backLeft',backCenter:'backCenter'
  };
  const infiniteCount=(who,scope)=>Object.values(who.infiniteMarkers?.[scope]||{}).reduce((sum,n)=>sum+n,0);
  function infiniteColumn(who,slot){
    const markers=who.infiniteMarkers;
    const facing=facingCircle[slot];
    return (markers?.own?.[slot]??0)+(markers?.own?.[columnMate[slot]]??0)+
      (markers?.enemy?.[facing]??0)+(markers?.enemy?.[columnMate[facing]]??0);
  }
  const sentinel = card => /(?:^|\n)[ \t]*【永】[ \t]*[:：]?[ \t]*守護者(?:[（(。\s]|$)/u.test(card.effect || '');
  const regalis = card => /(?:^|\n)[ \t]*【レガリスピース】/u.test(card.effect || '');
  const normalizedName = value => String(value || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
  const overcharge = card => /(?:^|\n)過充填[-‐‑–—―－]/u.test(card?.effect||'');
  function distinctUnits(who,names){
    const lists=Object.entries(who.field).filter(([slot,id])=>id&&!who.locked.has(slot)).map(([slot,id])=>names(id,slot));let max=0;
    for(let mask=1;mask<(1<<lists.length);mask++){const used=new Set();let count=0,valid=true;for(let i=0;i<lists.length;i++)if(mask&(1<<i)){if(lists[i].some(n=>used.has(n))){valid=false;break;}lists[i].forEach(n=>used.add(n));count++;}if(valid)max=Math.max(max,count);}return max;
  }
  const hasKakugetsuMarker = (who, slot, cards) => (who.markers?.[slot] || []).some(id => metadata.isKakugetsuOrder(cards.get(id)));
  const markerDestinations = (who, cards) => rear.filter(slot => !who.locked.has(slot) && !hasKakugetsuMarker(who, slot, cards));
  const automaticSteps = new Set(['draw', 'sc', 'ec','cc', 'stats', 'rowPower','allUnitPower','powerPerUnit','triggerPower','restrictIntercept','reorderTop','peekTop','revealTopCallOrHand','lookCallOrHand','selectCards','topHandDiscardBottom','lookUnitOrder','unitPower','mill','moveSource','returnRear', 'extraTurn', 'extraOptions', 'restrictMagicRest',
    'loseOrderSkill', 'retireBothRows', 'atBattleEnd', 'standSelf', 'standMarkedRear', 'retireSelf', 'orderPlayLimit', 'searchDeckOrderToDrop', 'preventHit', 'discardIfHand', 'moveSelfSoul']);
  function meets(condition, context) {
    const {own,enemy,rule={},grade,state,cards,names,hasRace}=context;
    if (!condition) return true;
    const n=id=>normalizedName(cards?.get(id)?.name);
    const vg=own.field.vanguard,source=rule.id||own.field[rule.slot];
    const compare=(value,amount,mode)=>mode==='以下'?value<=amount:mode==='exact'?value===amount:value>=amount;
    const units=who=>Object.entries(who.field).filter(([slot,id])=>id&&!who.locked.has(slot));
    const record=own.abilityCalled?.[rule.slot];
    switch(condition.kind){
      case 'all':return condition.conditions.every(c=>meets(c,context));
      case 'any':return condition.conditions.some(c=>meets(c,context));
      case 'gauge':return (own.gauge||[]).length>=condition.min;
      case 'gaugePlaced':return own.gaugePlacedTurn===state.turnNumber;
      case 'distinctUnits':return distinctUnits(own,(id)=>names?names(id):[n(id)])>=condition.min;
      case 'infiniteCount':return infiniteCount(own,'own')+infiniteCount(own,'enemy')>=condition.min;
      case 'infiniteColumn':return infiniteColumn(own,rule.slot)>0;
      case 'infiniteEnemy':return infiniteCount(own,'enemy')>0;
      case 'infiniteSlot':return (own.infiniteMarkers?.own?.[rule.slot]||0)>0;
      case 'noCounterCharge':return own.counterChargeTurn!==state.turnNumber;
      case 'magicFused':return own.magicFusedTurn===state.turnNumber;
      case 'overchargeCount':return units(own).filter(([,id])=>overcharge(cards.get(id))).length>=condition.min;
      case 'overchargeSelected':{const selected=own.selectedByVanguard?.[rule.slot];return selected?.turn===state.turnNumber&&selected.kind==='rear'&&n(selected.sourceId).includes('アルグリーヴラ')&&Number(cards.get(selected.sourceId)?.grade)>=3;}
      case 'boundOwnRear':return state.turn===context.side&&rear.includes(rule.transition?.from);
      case 'vanguardBound':{
        const motion=rule.transition;
        return rear.includes(motion?.from)&&motion.causeSide===context.side&&motion.causeSlot==='vanguard'&&(!condition.name||n(motion.causeId).includes(normalizedName(condition.name)))&&(!condition.min||Number(cards.get(motion.causeId)?.grade)>=condition.min)&&(!condition.sameColumn||rule.slot.startsWith('back')&&motion.from==='front'+rule.slot.slice(4));
      }
      case 'calledByDivineVanguard':return (own.abilityCallSources||[]).some(source=>source.turn===state.turnNumber&&source.vanguard&&String(cards.get(source.sourceId)?.effect).includes('ディヴァインスキル'));
      case 'vanguardSoulSource':{
        const motion=rule.transition;
        return (condition.fromSoul?motion?.from==='soul':rear.includes(motion?.from))&&motion.causeSide===context.side&&motion.causeSlot==='vanguard'&&
          (!condition.name||n(motion.causeId).includes(normalizedName(condition.name)))&&(!condition.min||Number(cards.get(motion.causeId)?.grade)>=condition.min);
      }
      case 'turnEntries':return (own.unitsEnteredThisTurn||0)>=condition.min;
      case 'rearRow':return rule.slot.startsWith(condition.row)&&rear.includes(rule.slot);
      case 'centerBack':return rule.slot==='backCenter';
      case 'attackedAllyName':return n(own.field[rule.targetSlot]).includes(normalizedName(condition.name));
      case 'otherAttackedUnit':return !!own.field[rule.targetSlot]&&rule.targetSlot!==rule.slot&&!own.locked.has(rule.targetSlot);
      case 'distinctSoulGrades':return new Set(own.soul.map(id=>Number(cards.get(id)?.grade))).size>=condition.min;
      case 'vanguardSoulBlast':return rule.transition?.causeSlot==='vanguard'&&rule.transition.causeSide===context.side&&
        rule.transition.count>=condition.min&&(!condition.name||n(rule.transition.causeId).includes(normalizedName(condition.name)))&&
        grade(enemy,'vanguard')>=(condition.enemyGrade||0);
      case 'noAbilityStand':return own.abilityStoodTurn!==state.turnNumber;
      case 'unison':return context.isUnison?.(own)===true;
      case 'paradise':return context.isParadise?.(own)===true;
      case 'notParadise':return context.isParadise?.(own)!==true;
      case 'paradiseRevealSource':return rule.transition?.causeSide===context.side&&n(rule.transition.causeId).includes('楽園');
      case 'unboosted':return !rule.boosted;
      case 'unisonRide':return !!rule.rideFrom&&(own.unisonRideFrom===rule.rideFrom||
        n(rule.rideFrom).includes('リアノーン')&&n(rule.rideFrom)!==n(source));
      case 'lowBackRow':return rear.filter(slot=>slot.startsWith('back')&&own.field[slot]&&!own.locked.has(slot)&&grade(own,slot)<=condition.maxGrade).length>=condition.min;
      case 'multiBoostCount':return (own.skillModifiers?.[rule.slot]?.findLast(m=>m.battleBoosters)?.battleBoosters.length||0)>=condition.min;
      case 'enemyGrade':return grade(enemy,'vanguard')>=condition.min;
      case 'targetV':return rule.targetSlot==='vanguard';
      case 'ownGrade':return compare(grade(own,'vanguard'),condition.amount,condition.compare);
      case 'personaWithoutRide':return grade(own,'vanguard')===3&&metadata.personaIcon(cards.get(vg))&&own.lastRideTurn!==state.turnNumber;
      case 'ownVanguard':return grade(own,'vanguard')>=condition.min&&(names?names(vg):[n(vg)]).some(name=>name.includes(normalizedName(condition.name)));
      case 'ownExact':return (names?names(vg):[n(vg)]).includes(normalizedName(condition.name));
      case 'ownNamedDivine':return n(vg).includes(normalizedName(condition.name))&&String(cards.get(vg)?.effect).includes('ディヴァインスキル');
      case 'namedVanguardKeyword':return n(vg).includes(normalizedName(condition.name))&&String(cards.get(vg)?.effect).includes('【'+condition.keyword+'】');
      case 'ownVanguardRace':return !!hasRace?.(vg,condition.race);
      case 'gradeComparison':return grade(own,'vanguard')<=grade(enemy,'vanguard');
      case 'unitCount':return compare(units(condition.side==='enemy'?enemy:own).filter(([slot])=>(!condition.rear||slot!=='vanguard')&&(!condition.other||slot!==rule.slot)).length,condition.amount,condition.compare);
      case 'zoneCount':return compare(((condition.side==='enemy'?enemy:own)[condition.zone]||[]).length,condition.amount,condition.compare);
      case 'enemyRearRetired':return (own.enemyRearRetired||0)>0;
      case 'noRearStand':return own.rearStoodTurn!==state.turnNumber;
      case 'noRearAbilityStand':return own.rearAbilityStoodTurn!==state.turnNumber;
      case 'firstUnboostedBattle':return own.battleCount===1&&!rule.boosted;
      case 'hasOrder':return own.order.some(order=>!order.faceDown&&(n(order.cardId)===normalizedName(condition.name)||condition.name==='SYSTEM CODE:X-ceed'&&n(order.cardId)==='SYSTEMCODEX-ceed'));
      case 'noOrder':return !own.order.some(order=>!order.faceDown&&n(order.cardId)===normalizedName(condition.name));
      case 'hasSetOrder':return own.order.some(order=>!order.faceDown&&metadata.normalizeOrderSubtype(cards.get(order.cardId)).cardType==='セットオーダー');
      case 'magicCount':return new Set(own.order.filter(order=>!order.faceDown&&metadata.isMagicOrder(cards.get(order.cardId))).map(order=>n(order.cardId))).size>=condition.min;
      case 'hasBoundOrder':return own.bind.some(id=>metadata.isOrderCardType(metadata.normalizeOrderSubtype(cards.get(id)).cardType));
      case 'hasZoneType':return own[condition.zone].some(id=>metadata.normalizeOrderSubtype(cards.get(id)).cardType===condition.type);
      case 'subtypeCount':return (own[condition.zone]||[]).filter((id,index)=>(condition.zone!=='bind'||!own.bindDown?.has(index))&&metadata.normalizeOrderSubtype(cards.get(id)).orderSubtype?.split('/').includes(condition.subtype)).length>=condition.min;
      case 'bindCount':return compare(condition.down?(own.bindDown?.size||0):own.bind.length-(own.bindDown?.size||0),condition.amount,condition.compare);
      case 'zoneName':return own[condition.zone].some(id=>n(id)===normalizedName(condition.name));
      case 'zoneNameIncludes':return own[condition.zone].some(id=>n(id).includes(normalizedName(condition.name)));
      case 'zoneNameCount':return own[condition.zone].filter((id,index)=>(condition.zone!=='bind'||!own.bindDown?.has(index))&&n(id).includes(normalizedName(condition.name))).length>=condition.min;
      case 'ownRyujuCircle':return own.ryujuMarkers?.has(rule.slot)===true;
      case 'prisonCount':return (own.prison?.length||0)>=condition.min;
      case 'armsCount':return Object.keys(own.arms||{}).length>=condition.min;
      case 'rideOrMain':return state.phase==='ride'||state.phase==='main';
      case 'noBasePlaced':return own.basePlacedTurn!==state.turnNumber;
      case 'heroSoul':return own.soul.some(id=>n(id)!==n(source)&&n(id).includes('英勇')&&Number(cards.get(id)?.grade)===3);
      case 'boostingHero':return state?.activeAttacker?.boostSlots?.includes(rule.slot)&&state[state.activeAttacker.side]===own&&n(own.field[state.activeAttacker.slot]).includes('英勇');
      case 'ahshaCrest':return !!own.ahshaCrest;
      case 'gFaceUp':return (own.gFaceUp?.size||0)>=condition.min;
      case 'generationBreak':return (own.gFaceUp?.size||0)+Number(!!own.heart)>=condition.min;
      case 'cloneBattleAllowed':return (own.strideTurn!==state.turnNumber||(own.gFaceUp?.size||0)>=2)&&own.rearBattleCallTurn!==state.turnNumber;
      case 'normalBoostTarget':return cards.get(rule.attackerId)?.cardType==='ノーマルユニット'&&!sentinel(cards.get(rule.attackerId));
      case 'hasPrison':return context.hasPrison?.(own)===true;
      case 'capturedThisTurn':return own.capturedTurn===state.turnNumber;
      case 'noSoulCharge':return own.soulChargedTurn!==state.turnNumber;
      case 'noRideThisTurn':return own.lastRideTurn!==state.turnNumber;
      case 'orderSubtypeCount':return own.order.filter(order=>!order.faceDown&&metadata.normalizeOrderSubtype(cards.get(order.cardId)).orderSubtype?.split('/').includes(condition.name)).length>=condition.min;
      case 'boostedToken':return /^トークン(?:ユニット)?$/u.test(cards.get(rule.attackerId)?.cardType||'');
      case 'dress':{
        const dress = rule.dress ?? own.dressUnits?.[rule.slot];
        return dress?.type === condition.type && !!dress.cards.length;
      }
      case 'fromOtherThanDeck':return rule.enterFrom!=='deck';
      case 'sameColumnRace':{
        const mate=columnMate[rule.slot]||(rule.slot==='backCenter'?'vanguard':null);
        return !!mate&&!!own.field[mate]&&!own.locked.has(mate)&&hasRace?.(own.field[mate],condition.race);
      }
      case 'stoodByVanguard':return rule.transition?.slot===rule.slot&&rule.transition?.side===context.side&&rule.transition?.causeSlot==='vanguard'&&rule.transition.causeSide===context.side;
      case 'cindyEntry':return /トリクスタ|トリクムーン/u.test(n(rule.enteredId))&&rule.sourceSlot==='vanguard'&&Number(cards.get(rule.sourceId)?.grade)>=3;
      case 'sameNameZone':{
        const candidates=condition.source==='anyUnit'?units(own).map(([,id])=>n(id)):[n(condition.source==='vanguard'?vg:source)];
        return own[condition.zone].some((id,index)=>(condition.zone!=='bind'||!own.bindDown?.has(index))&&candidates.includes(n(id)));
      }
      case 'noSameRear':return !units(own).some(([slot,id])=>slot!=='vanguard'&&n(id)===n(source));
      case 'noOtherSameRear':return !units(own).some(([slot,id])=>slot!=='vanguard'&&slot!==rule.slot&&n(id)===n(source));
      case 'hasFusionToken':return units(own).some(([slot,id])=>slot!=='vanguard'&&n(id).includes('魔獣合成体ユーバーメンシュ'));
      case 'orderPlayed':{const result=condition.normal?own.normalOrderPlayed:own.normalOrderPlayed||own.setOrderPlayed;return condition.negate?!result:!!result;}
      case 'persona':return own.persona>0;
      case 'divineUsed':return !!own.divineUsed;
      case 'enteredThisTurn':return Object.hasOwn(own.enteredTurn||{},rule.slot)&&own.enteredTurn[rule.slot]===state?.turnNumber;
      case 'calledByVanguard':return !!record?.vanguard&&record.turn===state?.turnNumber&&record.grade>=condition.min&&n(record.sourceId).includes(normalizedName(condition.name));
      case 'anyCalledByVanguard':return (own.abilityCallSources||[]).some(r=>r.vanguard&&r.turn===state?.turnNumber&&n(r.sourceId).includes(normalizedName(condition.name)));
      case 'enemyTrigger':return enemy.triggerCheckedTurn!==undefined&&enemy.triggerCheckedTurn===state?.turnNumber;
      case 'release':return !!own.release?.vanguard;
      case 'battleCount':return compare(own.battleCount||0,condition.amount,condition.compare);
      case 'energySpent':return (own.maxEnergyBlast||0)>=condition.min;
      case 'boosting':return state?.activeAttacker?.boostSlots?.includes(rule.slot)&&state[state.activeAttacker.side]===own||
        state?.activeAttacker?.boostSlot===rule.slot&&state[state.activeAttacker.side]===own;
      case 'wentSecond':return !!state?.firstPlayer&&state.firstPlayer!==context.side;
      default:return false;
    }
  }
  function needsConfirmation(steps, context) {
    return steps.some(step => {
      if (step.op === 'if') return meets(step.condition, context) && needsConfirmation(step.steps, context);
      if (step.op === 'ifMoved') return needsConfirmation(step.steps, context);
      if(step.op==='optionalSteps')return false;
      return !automaticSteps.has(step.op);
    });
  }
  function canPayOpeningCosts(steps, who, cards, { canBind=()=>true, phantom=false, sourceId, nextCbDiscount=0 }={}) {
    const available = {
      energy: who.energy || 0, damage: (who.damage?.length || 0) - (who.damageDown?.size || 0),
      hand: who.hand?.length || 0, soul: who.soul?.length || 0
    };
    function matchesBindFilter(card, filter) {
      if (!filter) return true;
      if (filter.any) return filter.any.some(option=>matchesBindFilter(card,option));
      const name = normalizedName(card.name);
      return (!filter.name || name===normalizedName(filter.name))
        && (!filter.nameIncludes || name.includes(normalizedName(filter.nameIncludes)))
        && (filter.minGrade == null || Number(card.grade)>=filter.minGrade)
        && (filter.type!=='normalOrder' || card.cardType==='ノーマルオーダー');
    }
    function payable(list, balance, discount) {
      for (const [index, step] of list.entries()) {
        if (step.op === 'restOrder') continue;
        if(step.op==='restoreRideCost'){
          if((who.rideOrigins?.soul?.size||0)+(who.rideOrigins?.drop?.size||0)<step.count)return false;
          continue;
        }
        if(step.op==='bindCost'){
          const total=step.sources.flatMap(zone=>who[zone]||[]).filter(id=>{
            const card=metadata.normalizeOrderSubtype(cards.get(id));
            return canBind(id,phantom)&&(!step.subtype||card.orderSubtype?.split('/').includes(step.subtype))
              && matchesBindFilter(card,step.filter);
          }).length;
          if(total<step.min)return false;continue;
        }
        if (step.op === 'chooseCost') return step.options.some(choice => payable([choice, ...list.slice(index + 1)], { ...balance },discount));
        // 後続の処理で手札やソウルが増える場合は、解決時の枚数で判定する。
        if (step.op !== 'cost') break;
        if (step.name && (who[step.zone] || []).filter(id => normalizedName(cards.get(id)?.name) === normalizedName(step.name)).length < step.count) return false;
        if(step.nameIncludes&&(who[step.zone]||[]).filter(id=>normalizedName(cards.get(id)?.name).includes(normalizedName(step.nameIncludes))).length<step.count)return false;
        if(step.type==='order'&&(who[step.zone]||[]).filter(id=>metadata.isOrderCardType(cards.get(id)?.cardType)).length<step.count)return false;
        if(step.type==='arms'&&(who[step.zone]||[]).filter(id=>metadata.normalizeOrderSubtype(cards.get(id)).orderSubtype?.split('/').includes('装備')).length<step.count)return false;
        if(step.otherName&&(who[step.zone]||[]).filter(id=>normalizedName(cards.get(id)?.name)!==normalizedName(cards.get(sourceId)?.name)).length<step.count)return false;
        if(step.distinctGrade&&new Set((who[step.zone]||[]).map(id=>Number(cards.get(id)?.grade))).size<step.count)return false;
        if (step.placeKakugetsuMarker && (!(who.bind || []).some(id => metadata.isKakugetsuOrder(cards.get(id))) || !markerDestinations(who, cards).length)) return false;
        balance[step.zone] -= step.zone==='damage'?Math.max(0,step.count-discount):step.count;
        if(step.zone==='damage')discount=0;
        if (balance[step.zone] < 0) return false;
      }
      return true;
    }
    return payable(steps, available,nextCbDiscount);
  }
  async function execute(rule, ctx) {
    const { own, enemy, side, state, cards, pick, option, retire, stand, entries, motions } = ctx;
    const conditionContext = { own, enemy, rule, grade: ctx.grade,state,cards,side,names:ctx.names,hasRace:ctx.hasRace,isUnison:ctx.isUnison,isParadise:ctx.isParadise,hasPrison:ctx.hasPrison };
    const discountModifiers=()=>rule.sourceZone==='heart'?own.heart?.modifiers||[]:
      rule.slot==='vanguard'&&rule.event!=='normalOrder'?own.skillModifiers?.vanguard||[]:[];
    const discount=()=>discountModifiers().reduce((sum,m)=>sum+(m.nextCbDiscount||0),0);
    const canPay=steps=>canPayOpeningCosts(steps,own,cards,{canBind:ctx.canBind,phantom:!!rule.program.phantom,sourceId:rule.id,nextCbDiscount:discount()});
    const card = id => cards.get(id) || {}, pendingTurns = [], battleEndSteps = [],orderActivations=[],guardianCalls=[],powerEvents=[],selectionEvents=[],damageEvents=[];
    const ridden = state.ridden?.side === side ? state.ridden : null;
    let riddenSoulIndex = ridden?.soulIndex;
    let moved = 0, guardianBonus = 0, effectiveSlot=rule.slot,pendingRide=null;
    async function placeRyujuMarker(unmarked) {
      const choices = rear.filter(slot => !unmarked || !own.ryujuMarkers?.has(slot))
        .map(slot => ({slot,side,label:slot}));
      const chosen = await pick('龍樹マーカーを置くサークル', choices);
      if (!chosen) return !choices.length;
      const {slot} = chosen;
      if (own.ryujuMarkers?.has(slot)) return true;
      (own.ryujuMarkers ??= new Set()).add(slot);
      const marker = metadata.ryujuMarkerId(card(rule.id), own.ryujuMarkerUse, card);
      if (marker) (own.ryujuMarkerArt ??= {})[slot] = marker;
      return true;
    }
    function takeFrom(zone, index) {
      if (zone === 'soul' && Number.isInteger(riddenSoulIndex)) {
        if (index === riddenSoulIndex) riddenSoulIndex = null;
        else if (index < riddenSoulIndex) riddenSoulIndex--;
      }
      if (['bind','gauge','damage'].includes(zone)) {
        const key = zone + 'Down';
        own[key] = new Set([...(own[key] || [])].filter(i => i !== index).map(i => i > index ? i - 1 : i));
      }
      if(zone==='scout'&&own.scoutReturn){
        if(own.scoutReturn.index===index)delete own.scoutReturn;
        else if(own.scoutReturn.index>index)own.scoutReturn.index--;
      }
      if(zone==='gDeck')own.gFaceUp=new Set([...own.gFaceUp].filter(i=>i!==index).map(i=>i>index?i-1:i));
      ctx.takeRideOrigin(own,zone,index);
      return own[zone].splice(index, 1);
    }
    const add = (slot, values) => { own.skillModifiers ??= {}; (own.skillModifiers[slot] ??= []).push({ ...values, owner: side,sourceId:rule.id,sourceSlot:rule.slot }); };
    function markAlgr(slot){(own.selectedByVanguard??={})[slot]={turn:state.turnNumber,sourceId:rule.id,kind:'rear'};selectionEvents.push({side,slot,id:own.field[slot],sourceId:rule.id,sourceSlot:rule.slot});}
    function shuffleDeck() {
      for (let i = own.deck.length - 1; i > 0; i--) {
        const j = Math.floor((state.random ?? Math.random)() * (i + 1));
        [own.deck[i], own.deck[j]] = [own.deck[j], own.deck[i]];
      }
      motions.push({ side, shuffle: true });
    }
    function recordDeckPlacement(deckPosition) {
      motions.push({side, deckPosition});
    }
    function placeDeckCards(ids, position) {
      if (!ids.length) return;
      if (position === 'top') own.deck.unshift(...ids);
      else own.deck.push(...ids);
      recordDeckPlacement(position);
    }
    function placeDeckTopCard(position) {
      placeDeckCards(own.deck.splice(0, 1), position);
    }
    function draw(count, to = 'hand') {
      if (own.deck.length < count) return false;
      const drawn = own.deck.splice(0, count);
      if(to==='soul'&&drawn.length)own.soulChargedTurn=state.turnNumber;
      const firstIndex = own[to].length;
      own[to].push(...drawn);
      for (const [offset, id] of drawn.entries()) {
        const motion = { side, id, from: 'deck', to, soulCharge:to==='soul' };
        if (to === 'damage') motion.pileIndex = firstIndex + offset;
        motions.push(motion);
      }
      return true;
    }
    const name = id => normalizedName(card(id).name);
    const unit = id => /ユニット/.test(card(id).cardType || '');
    const hasOverDress=id=>/(?:^|\n)\s*【オーバードレス】\s*[-‐‑–—―－]/u.test(card(id).effect||'');
    const hasCrossDress=id=>/(?:^|\n)\s*【クロスオーバードレス】\s*[-‐‑–—―－]/u.test(card(id).effect||'');
    const hasAbility=(id,op)=>ctx.programs(card(id).effect).some(p=>p.ok&&p.steps.some(step=>step.op===op));
    const canSelectDeckUnit=id=>unit(id)||hasAbility(id,'deckUnitCandidate');
    const deckCallToHand=id=>hasAbility(id,'deckCallToHand');
    function addEntry(slot,id,source,replacedId){
      const immune=name(own.field.vanguard).includes('ベルクレア')&&String(card(id).effect||'').includes('「回復魔法 エクスルーナス」の【永】能力の影響を受けない');
      entries.push({side,slot,id,enterFrom:source,sourceId:rule.id,sourceSlot:rule.slot,replacedId,suppressAuto:!!rule.suppressCalledAuto&&!immune});
    }
    const zoneOptions = (zone, filter = () => true, limit = Infinity,includeDown=false) => own[zone].slice(0, limit).flatMap((id, index) => {
      const down=zone==='bind'&&own.bindDown?.has(index);
      return filter(id,index)&&(!down||includeDown)&&(zone!=='bind'||down||ctx.canMoveBound?.(id)!==false)?
        [option(id,index,zone,{originated:ctx.rideOrigin(own,zone,index),...(down&&{faceDown:true,label:'裏向きのカード'})})]:[];
    });
    const circles = () => rear.filter(slot => !own.locked.has(slot)).map(slot => ({ slot, side, zone:'circle' }));
    const pickCallDestination = (title, options, id, source, optional = false, decision = {}) =>
      pick(title, options, optional, undefined, {callId:id, callSource:source, ...decision});
    function revealedProduct(id){return metadata.isKakugetsuOrder(card(rule.id))&&ctx.programs(card(id).effect).some(p=>p.ok&&p.steps.some(s=>s.op==='phantomProduct'));}
    const deckGrade=id=>Number(card(id).grade)+ctx.programs(card(id).effect).filter(p=>p.ok&&p.event==='continuous').flatMap(p=>p.steps).filter(s=>s.op==='deckGrade').reduce((sum,s)=>sum+s.amount,0);
    function matchesFilter(id,filter={},asRevealed=false,zone=null){
      if(filter.otherName&&name(id)===name(rule.id))return false;
      if(filter.any)return filter.any.some(f=>matchesFilter(id,f,asRevealed,zone));
      const c=card(id),g=zone==='deck'?deckGrade(id):Number(c.grade),type=metadata.normalizeOrderSubtype(c).cardType;
      const names=zone==='deck'?ctx.names(id,'山札'):[name(id)];
      if(filter.name&&!names.includes(normalizedName(filter.name))||filter.nameIncludes&&!names.some(n=>n.includes(normalizedName(filter.nameIncludes))))return false;
      if((filter.noSameBoard||filter.noSameRear)&&Object.entries(own.field).some(([slot,fieldId])=>!own.locked.has(slot)&&(filter.noSameBoard||slot!=='vanguard')&&name(fieldId)===name(id)))return false;
      if(filter.grade!=null&&g!==filter.grade||filter.minGrade!=null&&g<filter.minGrade||filter.maxGrade!=null&&g>filter.maxGrade||filter.ownGrade&&g>ctx.grade(own,'vanguard'))return false;
      if(filter.noSentinel&&sentinel(c)||filter.noRegalis&&regalis(c))return false;
      if(filter.overcharge&&!overcharge(c))return false;
      if(filter.overDress&&!hasOverDress(id))return false;
      if(filter.crossDress&&!hasCrossDress(id))return false;
      if(filter.arms&&!ctx.armsData?.(id))return false;
      if(filter.armsSide&&ctx.armsData?.(id)?.side!==filter.armsSide)return false;
      if(filter.dressBoost&&!/(?:^|\n)【ドレスブースト】[-‐‑–—―－]/u.test(c.effect||''))return false;
      if(filter.notInOrder&&own.order.some(entry=>!entry.faceDown&&name(entry.cardId)===name(id)))return false;
      if(filter.race&&!ctx.hasRace(id,filter.race)||filter.subtype&&!metadata.normalizeOrderSubtype(c).orderSubtype?.split('/').includes(filter.subtype)&&!(asRevealed&&filter.subtype==='赫月'&&revealedProduct(id)))return false;
      return !filter.type||filter.type==='any'||(filter.type==='unit'&&(zone==='deck'?canSelectDeckUnit(id):unit(id)))||(filter.type==='normal'&&type==='ノーマルユニット')||
        (filter.type==='order'&&metadata.isOrderCardType(type))||({normalOrder:'ノーマルオーダー',blitz:'ブリッツオーダー',setOrder:'セットオーダー'})[filter.type]===type;
    }
    async function callCard(zone, index, optional = false,row=null,rested=false,emptyOnly=false) {
      const id = own[zone][index]; if(!id)return false;
      if(zone==='deck'&&deckCallToHand(id)){moveCard(zone,{id,index},'hand',true);return true;}
      if(!unit(id)||!ctx.allowsCall(own,id,zone,index))return false;
      const dest = await pickCallDestination('コール先のサークル', circles().filter(o=>compiler.matchesRow(row,o.slot)&&(!emptyOnly||!own.field[o.slot])), id, zone, optional, {intent:'callDestination'});
      if (!dest) return false;
      const originated=ctx.rideOrigin(own,zone,index);
      takeFrom(zone, index); retire(own, [dest.slot],'drop',undefined,'rule'); ctx.resetSlot(own, dest.slot);
      own.field[dest.slot] = id;if(rested)own.rested.add(dest.slot);else own.rested.delete(dest.slot);delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
      ctx.putRideOrigin(own,'field',dest.slot,originated);
      motions.push({ side, id, from: zone, index, to: dest.slot, summon: true }); addEntry(dest.slot,id,zone); return true;
    }
    function finishMove(zone,chosen,to,originated,reveal=false,faceDown=false){
      if (faceDown && (to === 'bind' || to === 'gauge')) (own[to + 'Down'] ??= new Set()).add(own[to].length);
      const destination=ctx.appendToPile(own,to,chosen.id,originated);
      motions.push({side,id:chosen.id,from:zone,index:chosen.index,to:destination,pileIndex:own[destination].length-1,
        reveal:reveal||destination==='rideDeck',faceDown:faceDown&&destination!=='rideDeck'});
      return destination;
    }
    function moveCard(zone, chosen, to, reveal = false,faceDown=false) {
      const originated=ctx.rideOrigin(own,zone,chosen.index);
      const [entry]=takeFrom(zone,chosen.index);
      if(!entry)return null;
      return finishMove(zone,{...chosen,id:zone==='order'?entry.cardId:entry},to,originated,reveal,faceDown);
    }
    async function chooseSelfModGauge() {
      const chosen = await pick('自己改修ゲージとして置くカード', zoneOptions('drop'), true, '置かない');
      if (chosen) moveCard('drop', chosen, 'gauge');
    }
    function returnToBottom(zone,selected){
      const entries=selected.map(choice=>({...choice,originated:ctx.rideOrigin(own,zone,choice.index)}));
      for(const choice of [...entries].sort((a,b)=>b.index-a.index))takeFrom(zone,choice.index);
      let deckChanged=false;
      for(const choice of entries){
        if(finishMove(zone,choice,'deck',choice.originated)==='deck')deckChanged=true;
      }
      if(deckChanged)recordDeckPlacement('bottom');
    }
    async function selectCards(step){
      moved=0;
      const original=step.sources.flatMap(zone=>own[zone].slice(0,zone==='deck'?(step.look??Infinity):Infinity).map((id,index)=>{
        const toHand=zone==='deck'&&step.to==='call'&&deckCallToHand(id);
        return option(id,index,zone,{toHand,originated:ctx.rideOrigin(own,zone,index),disabled:!matchesFilter(id,step.filter,zone==='deck'&&step.reveal&&step.to==='hand',zone)||(step.to==='call'&&!toHand&&(!unit(id)||!ctx.allowsCall(own,id,zone,index)))});
      }));
      const selected=[];
      const fieldLimit=circles().length;
      const limit=step.to==='call'?Math.min(step.count,fieldLimit+original.filter(o=>o.toHand&&!o.disabled).length):step.count;
      for(let i=0;i<limit;i++){
        const canCall=step.to!=='call'||selected.filter(o=>!o.toHand).length<fieldLimit;
        const grade=o=>o.zone==='deck'?deckGrade(o.id):Number(card(o.id).grade);
        const pool=original.filter(o=>!selected.includes(o)&&(canCall||o.toHand)&&(!step.distinctName||!selected.some(chosen=>name(chosen.id)===name(o.id)))&&(!step.distinctGrade||!selected.some(chosen=>grade(chosen)===grade(o))));
        if(!pool.some(o=>!o.disabled)&&step.look==null)break;
        const choices=step.look!=null?pool:pool.filter(o=>!o.disabled);
        if(!choices.length)break;
        const choice=await pick('カードを選ぶ '+(i+1)+'/'+step.count,choices,step.optional);
        if(!choice){if(!step.optional&&choices.some(o=>!o.disabled))return false;break;}
        selected.push(choice);
      }
      // 選択完了後に取り除く。同じ山札の選択範囲が途中で広がらないようにする。
      const destinations=new Set();
      for(const choice of selected){
        if(step.to==='call'&&!choice.toHand){
          const dest=await pickCallDestination('コール先のサークル',circles().filter(o=>!destinations.has(o.slot)),choice.id,choice.zone);
          if(!dest)return false;destinations.add(dest.slot);choice.destination=dest.slot;
        }
      }
      for(const choice of [...selected].sort((a,b)=>b.index-a.index))takeFrom(choice.zone,choice.index);
      for(const choice of selected){
        if(choice.toHand){
          own.hand.push(choice.id);
          motions.push({side,id:choice.id,from:choice.zone,index:choice.index,to:'hand',pileIndex:own.hand.length-1,reveal:true});
        }else if(step.to==='call'){
          const slot=choice.destination,replacedId=step.returnReplaced?own.field[slot]:undefined;retire(own,[slot],step.returnReplaced?'hand':'drop',undefined,'rule');ctx.resetSlot(own,slot);own.field[slot]=choice.id;ctx.putRideOrigin(own,'field',slot,choice.originated);if(step.rested)own.rested.add(slot);else own.rested.delete(slot);delete own.turnPower[slot];delete own.critical[slot];
          motions.push({side,id:choice.id,from:choice.zone,index:choice.index,to:slot,summon:true});addEntry(slot,choice.id,choice.zone,replacedId);if(step.bonusCalled||step.protectRetire)add(slot,{power:step.bonusCalled||0,protectRetire:!!step.protectRetire,duration:step.bonusDuration||'turn'});
        }else if(choice.zone==='deck'&&step.to==='hand'&&step.reveal&&revealedProduct(choice.id)){
          own.order.push({cardId:choice.id,rested:false});motions.push({side,id:choice.id,from:'deck',index:choice.index,to:'order',orderIndex:own.order.length-1,reveal:true});
        }else{
          finishMove(choice.zone,choice,step.to,choice.originated,step.reveal);
        }
      }
      moved=selected.length;
      if(step.shuffle&&(step.sources.length===1&&step.sources[0]==='deck'||selected.some(o=>o.zone==='deck')))shuffleDeck();
      if(step.bonus)add(effectiveSlot,{power:step.bonus,duration:'turn'});
      return moved||!step.ifNone?true:steps(step.ifNone);
    }
    async function revealRide() {
      const chosen = await pick('ライドデッキのレザエルを公開する（任意）', zoneOptions('rideDeck', id => name(id).includes('レザエル') && Number(card(id).grade) === 3), true);
      if (chosen) motions.push({ side, id: chosen.id, from: 'rideDeck', index: chosen.index, to: 'rideDeck', reveal: true });
      return !!chosen || ctx.rezVanguard(own);
    }
    async function topSearch(filter, look = 7) {
      const choices = zoneOptions('deck', () => true, look).map(o => ({ ...o, disabled: !filter(o.id) }));
      const chosen = await pick('山札上' + look + '枚から手札に加える（1枚まで）', choices, true);
      if (chosen) moveCard('deck', chosen, 'hand', true);
      shuffleDeck(); return !!chosen;
    }
    function rideBySkill(zone,choice,{rested=false,drive=0,method=zone,oldScout=false}={}){
      const previous=own.field.vanguard,silenced=!!own.vanguardSilenced,originated=ctx.rideOrigin(own,zone,choice.index);
      const oldOrigin=ctx.takeRideOrigin(own,'field','vanguard');
      own.unisonRideFrom=ctx.isUnison(own)?previous:null;
      takeFrom(zone,choice.index);ctx.resetSlot(own,'vanguard');
      const oldTo=ctx.reforgedBind(choice.id,previous)?'bind':'soul';
      ctx.putRideOrigin(own,oldTo,own[oldTo].length,oldOrigin);
      pendingRide={side,id:previous,toId:choice.id,soulIndex:oldTo==='soul'?own.soul.length:null,from:zone,method,silenced};own[oldTo].push(previous);own.field.vanguard=choice.id;
      ctx.pruneArms(own);
      ctx.putRideOrigin(own,'field','vanguard',originated);
      if(rested)own.rested.add('vanguard');else own.rested.delete('vanguard');delete own.turnPower.vanguard;delete own.critical.vanguard;own.driveDelta=0;
      (own.enteredTurn??={}).vanguard=state.turnNumber;
      own.unitsEnteredThisTurn=(own.unitsEnteredThisTurn||0)+1;
      own.lastRideTurn=state.turnNumber;
      if(drive)add('vanguard',{drive,duration:'turn'});
      motions.push({side,id:previous,from:'vanguard',to:oldTo,pileIndex:own[oldTo].length-1,reason:'rule'},{side,id:choice.id,from:zone,index:choice.index,to:'vanguard',summon:true});
      if(oldScout&&baseEntries().length){
        own.scoutReturn={id:previous,index:own.scout.length,turn:state.turnNumber};
        scoutCard(oldTo,{id:previous,index:own[oldTo].length-1});
        pendingRide.soulIndex=null;
      }
      return true;
    }
    async function capture(step){
      moved=0;
      if(!ctx.hasPrison(own))return !step.ifNone||steps(step.ifNone);
      const enemySide=side==='player'?'opponent':'player';
      const zone=step.zone;
      const enemyChooses=step.enemyChooses||zone!=='rear';
      for(let i=0;i<step.count;i++){
        const pool=zone==='rear'?rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)).map(slot=>option(enemy.field[slot],null,'field',{side:enemySide,slot})):
          enemy[zone].flatMap((id,index)=>step.type==='unit'&&!unit(id)?[]:[option(id,index,zone,{side:enemySide})]);
        const chosen=await pick('監獄に収容するカード '+(i+1)+'/'+step.count,pool,!!step.optional,undefined,{chooserSide:enemyChooses?enemySide:side});
        if(!chosen)break;
        const originated=ctx.takeRideOrigin(enemy,chosen.slot?'field':zone,chosen.slot||chosen.index);
        if(chosen.slot){
          ctx.resetSlot(enemy,chosen.slot);delete enemy.field[chosen.slot];enemy.rested.delete(chosen.slot);
          delete enemy.turnPower[chosen.slot];delete enemy.critical[chosen.slot];delete enemy.usedAbilities?.[chosen.slot];
        }else enemy[zone].splice(chosen.index,1);
        if(!/^トークン/u.test(card(chosen.id).cardType)){
          (own.prison??=[]).push({id:chosen.id,originated});
          own.capturedTurn=state.turnNumber;
          moved++;
        }
        motions.push({side:enemySide,id:chosen.id,from:chosen.slot||zone,index:chosen.index,to:'prison',prisonSide:side,reveal:true,pileIndex:(own.prison?.length||0)-1});
      }
      return moved>0||!step.ifNone||steps(step.ifNone);
    }
    function takeDress(slot,index){
      const dress=own.dressUnits[slot],originated=dress.rideOrigins?.has(index);
      if(dress.rideOrigins)dress.rideOrigins=new Set([...dress.rideOrigins].filter(i=>i!==index).map(i=>i>index?i-1:i));
      if(dress.suppressed)dress.suppressed=Object.fromEntries(Object.entries(dress.suppressed).flatMap(([i,turn])=>+i===index?[]:[[+i>index?+i-1:i,turn]]));
      return {id:dress.cards.splice(index,1)[0],originated};
    }
    function addDressFromDrop(slot,items,suppressAuto=false){
      const dress=own.dressUnits[slot];
      if(!dress)return;
      for(const item of [...items].sort((a,b)=>b.index-a.index)){
        const dressIndex=dress.cards.length;
        if(ctx.rideOrigin(own,'drop',item.index))(dress.rideOrigins??=new Set()).add(dressIndex);
        dress.cards.push(...takeFrom('drop',item.index));
        if(suppressAuto)(dress.suppressed??={})[dressIndex]=state.turnNumber;
        motions.push({side,id:item.id,from:'drop',index:item.index,to:slot,dressMaterial:true,dressIndex,suppressAuto});
      }
    }
    const armOptions=(zones,compatible=true)=>zones.flatMap(zone=>zoneOptions(zone,id=>ctx.armsData(id)&&(!compatible||ctx.canEquip(own,id))));
    function moveArm(armSide,to){
      const entry=own.arms?.[armSide];
      if(!entry)return false;
      delete own.arms[armSide];
      ctx.putRideOrigin(own,to,own[to].length,entry.originated);
      own[to].push(entry.id);motions.push({side,id:entry.id,from:'arms',to,pileIndex:own[to].length-1,armSide});
      return true;
    }
    function equipArm(id,zone,index,alreadyPlayed=false){
      if(!ctx.canEquip(own,id))return false;
      const {side:armSide}=ctx.armsData(id);
      const originated=alreadyPlayed?ctx.playedOrderOrigin:ctx.rideOrigin(own,zone,index);
      if(!alreadyPlayed)takeFrom(zone,index);
      moveArm(armSide,'drop');
      (own.arms??={})[armSide]={id,originated};
      for(const key of Object.keys(own.skillUsed||{}))if(key.startsWith('arms:'+armSide+'|'))delete own.skillUsed[key];
      motions.push({side,id,from:zone,index,to:'arms',armSide,reveal:true});
      return true;
    }
    async function operateOne({enemyGrade=false,discount=false}={}){
      const pool=own.order.flatMap((entry,index)=>!entry.faceDown&&matchesFilter(entry.cardId,{subtype:'プロダクト',maxGrade:enemyGrade?ctx.grade(enemy,'vanguard'):undefined})?[option(entry.cardId,index,'order')]:[]);
      const chosen=await pick('稼働させるプロダクト',pool);
      if(!chosen)return true;
      const entry=own.order[chosen.index];
      if(discount){
        if(entry.operateDiscountTurn!==state.turnNumber)entry.operateDiscount=0;
        entry.operateDiscountTurn=state.turnNumber;
        entry.operateDiscount++;
      }
      motions.push({operate:true,side,id:chosen.id,from:'order',to:'order',orderIndex:chosen.index});
      return true;
    }
    async function unitizeOrder(power,boost=false){
      const dest=await pickCallDestination('稼働したプロダクトのコール先',circles().filter(o=>!own.field[o.slot]),rule.id,'order');
      if(!dest)return true;
      const index=rule.orderIndex;
      const originated=ctx.rideOrigin(own,'order',index);
      takeFrom('order',index);ctx.resetSlot(own,dest.slot);
      own.field[dest.slot]=rule.id;ctx.putRideOrigin(own,'field',dest.slot,originated);
      own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
      add(dest.slot,{power,unitized:true,returnOrderEnd:true,boost,duration:'unit'});
      addEntry(dest.slot,rule.id,'order');motions.push({side,id:rule.id,from:'order',index,to:dest.slot,summon:true});
      return true;
    }
    const baseEntries=()=>own.order.flatMap((order,index)=>!order.faceDown&&matchesFilter(order.cardId,{subtype:'基地'})?[option(order.cardId,index,'order')]:[]);
    function scoutCard(zone,chosen){
      if(!baseEntries().length)return false;
      moveCard(zone,chosen,'scout',true);
      return true;
    }
    async function recipeStep(op) {
      switch (op) {
        case 'ahshaCrest':{
          const crest=[...cards.values()].find(c=>c.name==='ラナンキュラスの花乙女 アーシャ'&&hasAbility(c.cardId,'ahshaCrestRide'));
          if(crest&&!own.ahshaCrest){
            own.ahshaCrest=crest.cardId;motions.push({side,id:crest.cardId,from:'external',to:'crest'});
          }
          return true;
        }
        case 'keraDiscount':
          add('vanguard',{nextCbDiscount:1,duration:'turn'});
          return true;
        case 'reisaCall':{
          const payments=[{op:'cost',zone:'damage',count:1,label:'カウンターブラスト1'}];
          if(meets({kind:'ownVanguard',name:'アーシャ',min:0},conditionContext))payments.push({op:'cost',zone:'energy',count:3,label:'エネルギーブラスト3'});
          const selected=await pick('支払うコスト',payments.filter(payment=>canPay([payment])));
          return !!selected&&steps([selected,{op:'selectCards',sources:['drop'],filter:{type:'unit',race:'バイオロイド'},count:1,to:'call'}]);
        }
        case 'reisaPower':
          add(rule.slot,{power:own.abilityCalled?.[rule.slot]?.turn===state.turnNumber&&own.abilityCalled[rule.slot].origin==='deck'?10000:5000,duration:'battle'});
          return true;
        case 'elkisScout':{
          const base=await pick('公開する基地（1枚まで）',zoneOptions('deck',id=>matchesFilter(id,{subtype:'基地'})),true);
          const hero=await pick('公開する英勇（1枚まで）',zoneOptions('deck',(id,index)=>index!==base?.index&&name(id).includes('英勇')),true);
          const selected=[...(base?[{...base,to:'hand'}]:[]),...(hero?[{...hero,to:'scout'}]:[])].sort((a,b)=>b.index-a.index);
          for(const card of selected)if(card.to==='hand')moveCard('deck',card,'hand',true);else scoutCard('deck',card);
          shuffleDeck();return true;
        }
        case 'clotzRide':{
          const options=zoneOptions('scout',id=>unit(id)&&Number(card(id).grade)===3&&name(id)!==name(rule.id)&&ctx.allowsRide(own,id));
          const chosen=await pick('スカウトからスタンドでライドするカード',options);
          if(!chosen)return true;
          return rideBySkill('scout',chosen,{drive:-1,oldScout:true,method:'scoutRide'});
        }
        case 'scoutVanguardReturn':{
          const entry=own.scoutReturn;
          if(!entry||own.scout[entry.index]!==entry.id||!ctx.allowsRide(own,entry.id))return true;
          return rideBySkill('scout',entry,{rested:true,method:'scoutReturn'});
        }
        case 'levinPower':{
          const count=new Set(baseEntries().map(o=>name(o.id))).size;
          add(rule.slot,{power:5000*count,duration:'turn'});return true;
        }
        case 'forierSwap':{
          const lines=[['frontLeft','backLeft'],['frontRight','backRight']];
          const pool=lines.filter(slots=>slots.every(slot=>own.field[slot]&&!own.locked.has(slot))).map(slots=>({slots,label:slots[0]==='frontLeft'?'左列':'右列'}));
          const chosen=await pick('前後を入れ替える縦列',pool);
          if(!chosen)return false;
          own.rested.add(rule.slot);
          ctx.swapRear(own,...chosen.slots);
          for(const [slot,other] of [chosen.slots,[...chosen.slots].reverse()])motions.push({side,id:own.field[slot],from:other,to:slot});
          return true;
        }
        case 'aegisScout':{
          const pool=zoneOptions('deck',()=>true,7).map(o=>({...o,disabled:!name(o.id).includes('英勇')})),selected=[];
          for(let i=0;i<3;i++){
            const choice=await pick('公開する英勇 '+(i+1)+'/3',pool.filter(o=>!selected.includes(o)),true);
            if(!choice)break;
            selected.push(choice);
          }
          const hand=await pick('手札に加える英勇（1枚まで）',selected,true);
          const scout=[];
          for(let i=0;i<2;i++){
            const choice=await pick('基地にスカウトする英勇（2枚まで）',selected.filter(o=>o!==hand&&!scout.includes(o)),true);
            if(!choice)break;
            scout.push(choice);
          }
          for(const choice of [...scout,...(hand?[hand]:[])].sort((a,b)=>b.index-a.index)){
            if(choice===hand)moveCard('deck',choice,'hand',true);else scoutCard('deck',choice);
          }
          shuffleDeck();return true;
        }
        case 'aiasScout':{
          const stationed=new Set([...own.order.filter(o=>!o.faceDown).map(o=>name(o.cardId)),...own.scout.map(name)]);
          const chosen=await pick('ドロップからスカウトする英勇',zoneOptions('drop',id=>!stationed.has(name(id))&&name(id).includes('英勇')));
          return !chosen||scoutCard('drop',chosen);
        }
        case 'aiasDiscount':
          if(name(own.field.vanguard).includes('英勇'))add('vanguard',{nextCbDiscount:1,duration:'turn'});
          return true;
        case 'strazaSearch':
          return selectCards({sources:['deck'],filter:{subtype:'プロダクト',maxGrade:ctx.grade(enemy,'vanguard')},count:1,optional:true,to:'hand',reveal:true,shuffle:true});
        case 'operateOne':return operateOne(rule.program.steps.find(s=>s.op==='operateOne'));
        case 'operateIfTwo':return moved===2?operateOne():true;
        case 'freiheitFind':{
          if(!await selectCards({sources:['deck'],filter:{any:[{name:card(own.field.vanguard).name},{subtype:'プロダクト'}]},count:1,optional:true,to:'hand',reveal:true,shuffle:true}))return false;
          return !name(own.field.vanguard).includes('ヴェルストラ')||placeOrder({sources:['hand'],subtype:'プロダクト',count:1,optional:true});
        }
        case 'heldenSearch':{
          const shown=zoneOptions('deck',()=>true,7),picked=[];
          for(const [label,filter] of [['プロダクト',{subtype:'プロダクト'}],['ブリッツのユニット',{type:'unit',nameIncludes:'ブリッツ',otherName:true}]]){
            const chosen=await pick('山札から公開して手札に加える'+label,shown.filter(o=>!picked.includes(o)&&matchesFilter(o.id,filter,false,'deck')),true);
            if(chosen)picked.push(chosen);
          }
          for(const chosen of picked.sort((a,b)=>b.index-a.index))moveCard('deck',chosen,'hand',true);
          shuffleDeck();return true;
        }
        case 'denyOrderTurn':own.orderDeniedTurn=state.turnNumber;return true;
        case 'valnestRecycle':{
          const chosen=await pick('ドロップのセットオーダー（1枚まで）',zoneOptions('drop',id=>matchesFilter(id,{type:'setOrder'})),true);
          if(!chosen)return true;
          const next=await pick('セットオーダーを置く場所',[{zone:'deck',label:'山札の下'},{zone:'soul',label:'ソウル'}]);
          if(!next)return false;
          const marker=ctx.rideOrigin(own,'drop',chosen.index);
          moveCard('drop',chosen,next.zone);
          if(next.zone==='deck'&&!marker)recordDeckPlacement('bottom');
          return true;
        }
        case 'astilCharge':{
          moveCard('drop',{id:rule.id,index:rule.sourceIndex},'soul');
          const chosen=await pick('チャージの種類を選ぶ',[{op:'cc',count:1,label:'カウンターチャージ1'},{op:'ec',count:2,label:'エネルギーチャージ2'}]);
          return !!chosen&&steps([chosen]);
        }
        case 'maximOperate':{
          if(!await steps([{op:'removeRear',count:1,to:'drop'}]))return false;
          ((enemy.skillModifiers??={}).vanguard??=[]).push({power:-5000,duration:'turn',owner:side});
          const order=own.order[rule.orderIndex],discount=order.operateDiscountTurn===state.turnNumber?order.operateDiscount:0;
          const count=Math.max(0,1-discount);
          const options=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          if(own.damage.length-own.damageDown.size<count)return true;
          const returned=await pick('コールのコストで手札に戻すリアガード（任意）',options,true);
          if(!returned)return true;
          if(!await steps([{op:'cost',zone:'damage',count}]))return false;
          retire(own,[returned.slot],'hand',undefined,'cost');
          return unitizeOrder(23000);
        }
        case 'euryantheOperate':
          if(!await steps([{op:'removeRear',count:1,to:'drop'}]))return false;
          ((enemy.skillModifiers??={}).vanguard??=[]).push({power:-10000,duration:'turn',owner:side});
          if(enemy.damage.length<=4)damageEvents.push({side:side==='player'?'opponent':'player',count:1});
          return true;
        case 'rubezahlOperate':
          if(state.phase==='battle')return draw(1);
          return state.phase!=='main'||selectCards({sources:['deck'],look:5,filter:{type:'unit',ownGrade:true},count:1,optional:true,to:'call',shuffle:true});
        case 'eingartenCall':return unitizeOrder(10000,true);
        case 'eingartenRecover':{
          const choice=await pick('アインガルテンを置く場所',[{zone:'order',label:'オーダーゾーン'},{zone:'soul',label:'ソウル'}]);
          if(!choice)return false;
          const source={id:rule.id,index:rule.sourceIndex};
          if(choice.zone==='soul')moveCard('drop',source,'soul');
          else{
            takeFrom('drop',source.index);
            own.order.push({cardId:source.id,rested:false,placedTurn:state.turnNumber});
            motions.push({side,id:source.id,from:'drop',index:source.index,to:'order',orderIndex:own.order.length-1});
          }
          return true;
        }
        case 'unitizedReturn':{
          const origin=ctx.takeRideOrigin(own,'field',rule.slot);
          ctx.resetSlot(own,rule.slot);
          delete own.field[rule.slot];own.rested.delete(rule.slot);delete own.turnPower[rule.slot];delete own.critical[rule.slot];
          ctx.putRideOrigin(own,'order',own.order.length,origin);
          own.order.push({cardId:rule.id,rested:false,placedTurn:state.turnNumber});
          motions.push({side,id:rule.id,from:rule.slot,to:'order',orderIndex:own.order.length-1});
          return true;
        }
        case 'namokarSearch':{
          const options=[{name:'封焔の剣 ディヤーヴァ',label:'封焔の剣 ディヤーヴァ'},{name:'封焔の盾 ボウダナート',label:'封焔の盾 ボウダナート'}];
          const selected=state.firstPlayer===side?[await pick('山札から探す装備',options)]:options;
          for(const entry of selected.filter(Boolean)){
            const chosen=await pick('手札に加える装備（1枚まで）',zoneOptions('deck',id=>name(id)===normalizedName(entry.name)),true);
            if(chosen)moveCard('deck',chosen,'hand',true);
          }
          shuffleDeck();return true;
        }
        case 'equipPlayed':return equipArm(rule.id,rule.sourceZone,rule.normalIndex,true);
        case 'equipFromDrop':case 'samadhiEquip':{
          const pool=armOptions(op==='samadhiEquip'?['hand','drop']:['drop']);
          const selected=await pick('ヴァンガードに装備するカード',pool,rule.event==='ridden');
          if(!selected)return true;
          if(!equipArm(selected.id,selected.zone,selected.index))return false;
          if(op==='samadhiEquip')own.equipLockedTurn=state.turnNumber;
          return true;
        }
        case 'bavClear':{
          const before=motions.length;
          retire(enemy,rear.filter(slot=>slot.startsWith('front')),'drop',undefined,'effect',false,false);
          add('vanguard',{critical:1,duration:'turn'});
          return motions.slice(before).some(m=>m.to==='drop')||draw(1);
        }
        case 'bavCall':{
          const choices=zoneOptions('drop',id=>unit(id)&&Number(card(id).grade)<=1);
          const chosen=await pick('ドロップから登場させるユニット',choices);
          if(!chosen)return true;
          const bases=name(chosen.id).includes('ヴェルロード')?rear.filter(slot=>!own.locked.has(slot)&&name(own.field[slot])==='トリクムーン'):[];
          const base=await pick('オーバードレスするトリクムーン（任意）',bases.map(slot=>option(own.field[slot],null,'field',{slot})),true);
          if(!base)return !circles().length||callCard('drop',chosen.index);
          const originated=ctx.rideOrigin(own,'drop',chosen.index),materialOrigin=ctx.takeRideOrigin(own,'field',base.slot);
          takeFrom('drop',chosen.index);
          ctx.resetSlot(own,base.slot,null);
          own.field[base.slot]=chosen.id;ctx.putRideOrigin(own,'field',base.slot,originated);
          own.rested.delete(base.slot);delete own.turnPower[base.slot];delete own.critical[base.slot];delete own.usedAbilities?.[base.slot];
          (own.dressUnits??={})[base.slot]={type:'overDress',cards:[base.id],rideOrigins:new Set(materialOrigin?[0]:[])};
          addEntry(base.slot,chosen.id,'overDress');
          motions.push({side,id:chosen.id,from:'drop',index:chosen.index,to:base.slot,summon:true});
          return true;
        }
        case 'diyavaDrive':
          add('vanguard',{drive:1,duration:'battle'});
          own.arms[rule.slot.split(':')[1]].dropEnd=true;
          return true;
        case 'unequipSelf':
          return moveArm(rule.slot.split(':')[1],'drop');
        case 'velordEquip':{
          const pool=armOptions(['hand','drop'],false),selected=[];
          for(let i=0;i<2;i++){
            const picked=await pick('装備に使うカード（2枚まで）',pool.filter(o=>!selected.includes(o)),true);
            if(!picked)break;
            selected.push(picked);
          }
          const eligible=selected.filter(o=>ctx.canEquip(own,o.id));
          const equipped=await pick('ヴァンガードに装備するカード',eligible);
          if(!equipped)return !selected.length;
          for(const picked of [...selected].sort((a,b)=>b.index-a.index)){
            if(picked===equipped){if(!equipArm(picked.id,picked.zone,picked.index))return false;}
            else moveCard(picked.zone,picked,'soul');
          }
          return true;
        }
        case 'velordBoost':
          return steps([{op:'allUnitPower',amount:5000*Object.keys(own.arms||{}).length}]);
        case 'trickmoonBoost':
          add(rule.attackerSlot,{power:10000*Object.keys(own.arms||{}).length,duration:'battle'});return true;
        case 'zamuStand':
          stand(rule.slot);
          if(meets({kind:'ownVanguard',name:'バヴサーガラ',min:3},conditionContext))add(rule.slot,{power:5000,duration:'turn'});
          return true;
        case 'armsToSoul':{
          const pool=Object.entries(own.arms||{}).map(([armSide,entry])=>option(entry.id,null,'arms',{armSide}));
          const selected=await pick('ソウルに置く装備',pool);
          return !!selected&&moveArm(selected.armSide,'soul');
        }
        case 'jhevaCall':{
          const selected=[];
          for(const [label,filter] of [['トリクスタ',{name:'トリクスタ',type:'unit'}],['プレアドラゴン',{race:'プレアドラゴン',type:'unit'}]]){
            const pool=zoneOptions('drop',(id,index)=>!selected.some(o=>o.index===index)&&
              (label==='トリクスタ'?unit(id)&&ctx.names(id,'ドロップ').includes('トリクスタ'):matchesFilter(id,filter)));
            const chosen=await pick('コールする'+label+'（1枚まで）',pool,true);
            if(chosen)selected.push(chosen);
          }
          const used=new Set();
          for(const chosen of selected.sort((a,b)=>b.index-a.index)){
            const pool=circles().filter(o=>!used.has(o.slot));
            if(!pool.length)break;
            const dest=await pickCallDestination('コールするサークル',pool,chosen.id,'drop');
            if(!dest)return false;
            const origin=ctx.rideOrigin(own,'drop',chosen.index);
            takeFrom('drop',chosen.index);retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);
            own.field[dest.slot]=chosen.id;ctx.putRideOrigin(own,'field',dest.slot,origin);
            own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];used.add(dest.slot);
            addEntry(dest.slot,chosen.id,'drop');motions.push({side,id:chosen.id,from:'drop',index:chosen.index,to:dest.slot,summon:true});
          }
          return true;
        }
        case 'jhevaStand':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&own.dressUnits?.[slot]?.type==='crossOverDress'&&own.dressUnits[slot].cards.length).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('スタンドするクロスオーバードレス状態のリアガード',pool);
          if(chosen)stand(chosen.slot);
          return true;
        }
        case 'stravaStand':{
          for(const slot of rear.filter(slot=>own.field[slot]&&!own.locked.has(slot))){
            if(['タリスマン','プレアドラゴン'].some(race=>ctx.hasRace(own.field[slot],race)))stand(slot);
          }
          if((own.dressUnits?.[rule.slot]?.cards.length||0)<5)return true;
          for(const [slot,ids] of Object.entries(enemy.markers||{}))if(rear.includes(slot)){enemy.removed.push(...ids);delete enemy.markers[slot];}
          enemy.ryujuMarkers?.clear();
          enemy.ryujuMarkerArt={};
          if(enemy.infiniteMarkers)enemy.infiniteMarkers.own={};
          if(own.infiniteMarkers)own.infiniteMarkers.enemy={};
          retire(enemy,rear,'drop',undefined,'effect',false,false);
          return true;
        }
        case 'arsCollect':
          addDressFromDrop(rule.slot,zoneOptions('drop'),true);return true;
        case 'arsAttack':{
          add(rule.slot,{power:1000*own.dressUnits[rule.slot].cards.length,duration:'battle'});
          if(own.stoodByAbility?.[rule.slot]?.turn!==state.turnNumber)return true;
          const selected=await pick('クリティカル+1してターン終了時に退却する',[{action:true,label:'クリティカル+1'}],true);
          if(selected?.action){
            add(rule.slot,{critical:1,duration:'battle'});add(rule.slot,{retireEnd:true,duration:'turn'});
          }
          return true;
        }
        case 'bramRetire':{
          const columns=[{label:'相手から見て左列',slots:['frontLeft','backLeft']},{label:'中央列',slots:['backCenter']},{label:'相手から見て右列',slots:['frontRight','backRight']}];
          const chosen=await pick('退却させる相手リアガードの縦列',columns);
          if(chosen)retire(enemy,chosen.slots,'drop',undefined,'effect',false,false);
          return !!chosen;
        }
        case 'bowalPower':
          add(rule.slot,{power:2000*rear.filter(slot=>!enemy.field[slot]||enemy.locked.has(slot)).length,duration:'battle'});return true;
        case 'mirazCollect':{
          const pool=zoneOptions('drop',id=>name(id).includes('ヴェルリーナ')),selected=[];
          for(let i=0;i<2;i++){
            const chosen=await pick('ドレス元にするヴェルリーナ（2枚まで）',pool.filter(o=>!selected.includes(o)),true);
            if(!chosen)break;
            selected.push(chosen);
          }
          addDressFromDrop(rule.slot,selected);return true;
        }
        case 'mirazChoose':{
          const dress=own.dressUnits[rule.slot];
          const pool=dress.cards.flatMap((id,index)=>name(id).includes('ヴェルリーナ')?[option(id,index,'dress')]:[]);
          const chosen=await pick('コストでドロップに置くドレス元（任意）',pool,true);
          if(!chosen)return true;
          const {id,originated}=takeDress(rule.slot,chosen.index);
          ctx.putRideOrigin(own,'drop',own.drop.length,originated);own.drop.push(id);
          motions.push({side,id,from:rule.slot,to:'drop',index:chosen.index,pileIndex:own.drop.length-1,dressMaterial:true});
          const benefit=await pick('行う効果を選ぶ',[{action:'draw',label:'1枚引く'},{action:'cc',label:'カウンターチャージ1'}]);
          return !!benefit&&steps([{op:benefit.action,count:1}]);
        }
        case 'aparlajiaProtect':{
          const slot=rule.slot.split(':')[1];
          if(rear.includes(slot)&&own.dressUnits?.[slot]?.cards.includes(rule.id))add(slot,{cannotSelectEnemy:true,duration:'enemyEnd'});
          return true;
        }
        case 'suendiGuard':{
          const slot=rule.slot.split(':')[1];
          if(!own.dressUnits?.[slot]||own.dressUnits[slot].cards[rule.sourceIndex]!==rule.id)return false;
          const {id,originated}=takeDress(slot,rule.sourceIndex);
          guardianCalls.push({side,id,source:'dress',shieldBonus:5000,rideOrigin:originated});
          motions.push({side,id,from:slot,index:rule.sourceIndex,to:'guardian',dressMaterial:true});
          return true;
        }
        case 'youthEarlySearch':case 'edinSearch':{
          const early=op==='youthEarlySearch';
          const selected=await pick('山札から公開するカード（1枚まで）',zoneOptions('deck',()=>true,early?5:7),true);
          if(selected){
            const actions=[];
            const id=selected.id;
            if(name(id).includes('ユースベルク'))actions.push({zone:'hand',label:'手札に加える'});
            if(unit(id)&&deckGrade(id)<=(early?2:ctx.grade(own,'vanguard'))&&(early||name(id)!==name(rule.id))&&
              ctx.allowsCall(own,id,'deck',selected.index)&&circles().some(o=>early||!own.field[o.slot]))actions.push({zone:'call',label:'リアガードにコールする'});
            const chosen=actions.length===1?actions[0]:await pick('公開したカードの処理を選ぶ',actions);
            if(chosen?.zone==='hand')moveCard('deck',selected,'hand',true);
            else if(chosen?.zone==='call'){
              if(!await callCard('deck',selected.index,false,null,false,!early))return false;
              motions.at(-1).reveal=true;
            }else motions.push({side,id,from:'deck',index:selected.index,to:'deck',reveal:true});
          }
          shuffleDeck();return true;
        }
        case 'revolDress':{
          const pool=zone=>zoneOptions(zone,id=>name(id).includes('反抗黎騎')&&unit(id)&&ctx.allowsRide(own,id));
          const hand=pool('hand'),drop=pool('drop');
          const choices=[{zone:'hand',label:'手札から反抗黎騎にライドする（任意）'}];
          if(drop.length&&own.damage.length>own.damageDown.size)choices.push({zone:'drop',label:'カウンターブラスト1でドロップから反抗黎騎にライドする'});
          const chosen=await pick('レヴォルドレスのライド元を選ぶ',choices);
          if(!chosen)return false;
          if(chosen.zone==='drop'&&!await steps([{op:'cost',zone:'damage',count:1}]))return false;
          const next=await pick('レヴォルドレスするカード',chosen.zone==='drop'?drop:hand,chosen.zone==='hand');
          return !next||rideBySkill(next.zone,next,{drive:-2,method:'revolDress'});
        }
        case 'revolDrive':add('vanguard',{drive:1-ctx.draftDrive('vanguard'),duration:'turn'});return true;
        case 'revolRadiant':{
          if(!await steps([{op:'optionalSteps',steps:[{op:'cost',zone:'energy',count:3},{op:'paradiseStand'}]}]))return false;
          const bound=own.bind.filter((_,index)=>!own.bindDown?.has(index)).map(name);
          if(bound.includes(name(rule.id)))add('vanguard',{critical:1,duration:'turn'});
          return steps([{op:'allUnitPower',amount:bound.some(n=>n.includes('反抗黎騎'))?20000:10000}]);
        }
        case 'revolReturn':{
          const pool=zoneOptions('soul',id=>hasAbility(id,'revolDress')&&ctx.allowsRide(own,id));
          const selected=await pick('レストでライドするレヴォルドレスのカード',pool);
          return !selected||rideBySkill('soul',selected,{rested:true,method:'revolReturn'});
        }
        case 'revolTempest':{
          const shown=own.deck.slice(0,2);
          const eligible=new Set(shown.map(deckGrade));
          const enemySide=side==='player'?'opponent':'player';
          for(const [index,id] of shown.entries())motions.push({side,id,from:'deck',index,to:'deck',reveal:true});
          const pool=rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)&&eligible.has(ctx.grade(enemy,slot))).map(slot=>option(enemy.field[slot],null,'field',{side:enemySide,slot}));
          const target=await pick('山札の下に置く相手リアガード',pool);
          if(target)retire(enemy,[target.slot],'deck');
          for(const id of shown)moveCard('deck',{id,index:0},'hand',true);
          return true;
        }
        case 'edinPower':{
          const bound=own.bind.filter((id,index)=>!own.bindDown?.has(index)&&name(id).includes('ユースベルク')).length;
          const count=bound+(name(own.field.vanguard).includes('ユースベルク')?1:0);
          add(rule.slot,{power:5000*count,duration:'turn'});return true;
        }
        case 'polyphonicShadow':{
          const count=own.order.filter(entry=>!entry.faceDown&&matchesFilter(entry.cardId,{subtype:'楽装'})).length;
          if(count&&!await steps([{op:'externalCall',name:'夜影兵',count,optional:true}]))return false;
          return steps([{op:'allUnitPower',amount:Math.floor(count/2)*5000}]);
        }
        case 'luminoelCall':{
          const choice=await pick('手札から公開するアルティサリア（任意）',zoneOptions('hand',id=>name(id).includes('アルティサリア')&&Number(card(id).grade)>=3),true);
          if(choice)motions.push({side,id:choice.id,from:'hand',index:choice.index,to:'hand',reveal:true});
          if(!choice&&!meets({kind:'ownVanguard',name:'アルティサリア',min:3},conditionContext))return true;
          const start=entries.length;
          if(!await steps([{op:'optionalSteps',steps:[{op:'cost',zone:'energy',count:2},{op:'externalCall',name:'夜影兵',count:1}]}]))return false;
          if(entries.length>start)add(entries.at(-1).slot,{cannotAttack:true,duration:'turn'});
          return true;
        }
        case 'luminoelShield':{
          const pool=rear.filter(slot=>!own.locked.has(slot)&&name(own.field[slot])==='夜影兵'&&/^トークン/u.test(card(own.field[slot]).cardType)).map(slot=>option(own.field[slot],null,'field',{slot}));
          for(let i=0;i<2&&pool.length;i++){
            const selected=await pick('退却させる夜影兵 '+(i+1)+'/2',pool,i>0);
            if(!selected){if(i===0)return false;break;}
            retire(own,[selected.slot],'drop',undefined,'cost');guardianBonus+=10000;
            pool.splice(pool.indexOf(selected),1);
          }
          return true;
        }
        case 'creschelRecover':{
          if(rule.attackerSlot!=='vanguard'||ctx.grade(own,'vanguard')<3||!name(rule.attackerId).includes('アルティサリア'))return true;
          add(rule.slot,{power:2000,duration:'battle'});
          return steps([{op:'optionalSteps',steps:[{op:'cost',zone:'soul',count:1},{op:'creschelGrant'}]}]);
        }
        case 'creschelGrant':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('退却時に手札へ戻るリアガード',pool);
          if(chosen)add(chosen.slot,{recoverWhenRetired:true,duration:'turn'});
          return true;
        }
        case 'maniaLock':{
          const enemySide=side==='player'?'opponent':'player';
          const pool=rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)).map(slot=>option(enemy.field[slot],null,'field',{side:enemySide,slot}));
          const chosen=await pick('呪縛する相手リアガード（1枚まで）',pool,true);
          if(!chosen)return true;
          if(/^トークン(?:ユニット)?$/u.test(card(chosen.id).cardType)){
            retire(enemy,[chosen.slot],'removed',undefined,'rule');
          }else{
            enemy.locked.add(chosen.slot);enemy.rested.delete(chosen.slot);
            motions.push({lock:true,id:chosen.id,slot:chosen.slot,side:enemySide,
              sourceSide:side,sourceSlot:rule.slot,sourceId:rule.id});
          }
          return true;
        }
        case 'clearlightCapture':
          return capture({zone:'rear',count:1,ifNone:[{op:'imprison',zone:'drop',count:1}]});
        case 'clearlightFinish':
          if(rear.includes(rule.slot))battleEndSteps.push({op:'moveSelfSoul'},{op:'draw',count:1});
          return true;
        case 'clearlightSilence':own.prisonSilence=true;return true;
        case 'taserRest':
          if(enemy.field[rule.enteredSlot]===rule.enteredId&&!enemy.locked.has(rule.enteredSlot))enemy.rested.add(rule.enteredSlot);
          return true;
        case 'securityRide':{
          const filter={nameIncludes:'セラス',grade:4,type:'unit'};
          const pool=['deck','hand','drop'].flatMap(zone=>zoneOptions(zone,id=>matchesFilter(id,filter,false,zone)&&ctx.allowsRide(own,id)));
          const chosen=await pick('グレード4のセラスにライドする（任意）',pool,true);
          if(!chosen)return true;
          rideBySkill(chosen.zone,chosen);
          if(chosen.zone==='deck')shuffleDeck();
          add('vanguard',{autoCbDiscount:1,duration:'turn'});
          return capture({zone:'drop',count:1});
        }
        case 'releaseImprisoned':{
          const choices=[{zone:'soul',count:1,label:'ソウルブラスト1で1枚コール'},{zone:'damage',count:2,label:'カウンターブラスト1で2枚コール'}].filter(o=>canPayOpeningCosts([{op:'cost',zone:o.zone,count:1}],own,cards));
          const payment=await pick('収容されたカードをコールするコスト',choices);
          if(!payment||!await steps([{op:'cost',zone:payment.zone,count:1}]))return false;
          const selected=[];
          const candidates=(enemy.prison||[]).map(({id,originated},index)=>option(id,index,'prison',{side:side==='player'?'opponent':'player',originated}));
          for(let i=0;i<payment.count&&candidates.length;i++){
            const chosen=await pick('収容されたカードからコールするカード',candidates);
            if(!chosen)return false;
            selected.push(chosen);candidates.splice(candidates.indexOf(chosen),1);
          }
          const destinations=new Set();
          for(const selectedCard of [...selected].sort((a,b)=>b.index-a.index))enemy.prison.splice(selectedCard.index,1);
          for(const chosen of selected){
            if(!unit(chosen.id)){
              ctx.putRideOrigin(own,'drop',own.drop.length,chosen.originated);
              own.drop.push(chosen.id);
              motions.push({side,id:chosen.id,from:'prison',index:chosen.index,prisonSide:chosen.side,to:'drop',pileIndex:own.drop.length-1});
              continue;
            }
            const dest=await pickCallDestination('コール先のサークル',circles().filter(o=>!destinations.has(o.slot)),chosen.id,'prison');
            if(!dest)return false;
            destinations.add(dest.slot);
            retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);
            own.field[dest.slot]=chosen.id;ctx.putRideOrigin(own,'field',dest.slot,chosen.originated);
            own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
            addEntry(dest.slot,chosen.id,'prison');
            if(enemy.prisonSilence)entries.at(-1).suppressAuto=true;
            motions.push({side,id:chosen.id,from:'prison',index:chosen.index,prisonSide:chosen.side,to:dest.slot,summon:true});
          }
          return true;
        }
        case 'gomanLimit':own.guardHandMinimumTurn=state.turnNumber;return true;
        case 'fujoLimit':add('vanguard',{handGuardMinimum:2,duration:'battle'});return true;
        case 'boshockSearch':
          return selectCards({sources:['deck'],filter:{name:card(rule.id).name},count:1,optional:true,to:'hand',reveal:true,shuffle:true});
        case 'greedonStand':
          stand('vanguard');
          if(own.soul.length>=10)add('vanguard',{power:15000,duration:'turn'});
          return true;
        case 'moushineCall':
          if(!await callCard('soul',rule.sourceIndex))return false;
          add(entries.at(-1).slot,{power:5000,noSoulByVanguard:true,duration:'turn'});return true;
        case 'araclayPower':
          add('vanguard',{power:5000,duration:'turn'});
          if(own.damage.length>=4)add(rule.slot,{power:5000,duration:'turn'});
          return true;
        case 'aqueenSoul':
          return steps([{op:'removeRear',count:1,to:'soul'}]);
        case 'elemeDiscount':
          add('vanguard',{excludeDiscount:1,duration:'turn'});return true;
        case 'noctranCall':{
          const before=entries.length;
          if(!await steps([{op:'callRiddenSelf',optional:true}]))return false;
          if(entries.length===before)return draw(1);
          return selectCards({sources:['drop'],filter:{},to:'soul',count:1,optional:true});
        }
        case 'nanacrilSearch':case 'leavesSearch':{
          const nanacril=op==='nanacrilSearch',look=nanacril?5:ctx.isParadise(own)?7:3;
          const pool=zoneOptions('deck',()=>true,look).map(o=>({...o,disabled:!nanacril&&deckGrade(o.id)>ctx.grade(own,'vanguard')}));
          const selected=await pick('公開するカード（1枚まで）',pool,true);
          if(selected){
            if(unit(selected.id)&&circles().length&&ctx.allowsCall(own,selected.id,'deck',selected.index)){
              if(!await callCard('deck',selected.index))return false;
              motions.at(-1).reveal=true;
              if(nanacril&&name(selected.id).includes('楽園を訪れし者'))add(entries.at(-1).slot,{power:5000,duration:'turn'});
            }else if(name(selected.id)==='花開け、此処は真なる宵の楽園')moveCard('deck',selected,'hand',true);
            else motions.push({side,id:selected.id,from:'deck',index:selected.index,to:'deck',reveal:true});
          }
          shuffleDeck();return true;
        }
        case 'paradiseStand':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const selected=await pick('スタンドするリアガード',pool);
          if(selected)stand(selected.slot);
          return true;
        }
        case 'bernoaAttack':{
          const motion=own.stoodByAbility?.[rule.slot];
          if(motion?.turn===state.turnNumber&&motion.sourceSlot==='vanguard'&&name(motion.sourceId).includes('ナナクリル')&&Number(card(motion.sourceId).grade)>=3&&!ctx.abilityCriticalIncreased(own,rule.slot)){
            add(rule.slot,{critical:1,duration:'battle'});battleEndSteps.push({op:'moveSelfSoul'});
          }
          if(!ctx.isParadise(own))return true;
          const pool=zoneOptions('soul',id=>name(id)===name(own.field.vanguard));
          const paid=await pick('ソウルブラストするヴァンガードと同名のカード（任意）',pool,true);
          if(paid){moveCard('soul',paid,'drop');add(rule.slot,{power:10000,duration:'battle'});}
          return true;
        }
        case 'paradiseOrder':{
          const choice=await pick('花開け、此処は真なる宵の楽園の効果',[
            {action:'call',label:'ドロップから楽園を訪れし者をコールする'},{action:'buff',label:'リアガードにスタンド時能力とパワー+5000を与える'}
          ]);
          if(!choice)return false;
          if(choice.action==='call')return selectCards({sources:['drop'],filter:{type:'unit',nameIncludes:'楽園を訪れし者'},count:1,to:'call'});
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&name(own.field[slot]).includes('楽園を訪れし者')).map(slot=>option(own.field[slot],null,'field',{slot}));
          const selected=await pick('強化する楽園を訪れし者',pool);
          if(selected)add(selected.slot,{power:5000,paradiseCritical:true,duration:'turn'});
          return true;
        }
        case 'paradiseRevealDraw':
          motions.push({side,id:rule.id,from:'hand',index:rule.sourceIndex,to:'hand',reveal:true});
          return draw(1);
        case 'fularsCall':
          if(!meets({kind:'noSameRear'},conditionContext)&&!await steps([{op:'cost',zone:'soul',count:1}]))return false;
          return callCard('drop',rule.sourceIndex);
        case 'fularsPower':{
          const pool=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)&&unit(id)).map(([slot,id])=>option(id,null,'field',{slot}));
          const selected=await pick('パワーを上げるユニット（任意）',pool,true);
          if(selected){add(selected.slot,{power:5000,duration:'turn'});add(rule.slot,{retireEnd:true,duration:'turn'});}
          return true;
        }
        case 'lettusOrder':{
          const nameOfOrder='花開け、此処は真なる宵の楽園';
          const selected=await pick('ドロップからプレイできるようにするオーダー',zoneOptions('drop',id=>name(id)===nameOfOrder));
          if(selected)(own.dropOrderGrants??={})[selected.id]=state.turnNumber;
          return true;
        }
        case 'lettusStand':stand(rule.slot);return true;
        case 'troymentBoost':case 'vivaceBoost':{
          const all=op==='vivaceBoost';
          const slots=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&(all||slot.startsWith('back')&&ctx.hasBoost(own,slot)));
          for(const slot of slots)stand(slot);
          for(const slot of slots)own.rested.add(slot);
          add(rule.slot,{battleBoosters:slots.map(slot=>({slot,id:own.field[slot]})),duration:'battle'});
          return true;
        }
        case 'troymentReprise':{
          const choices=[{action:'rear',label:'後列のリアガードを2枚スタンドする'}];
          if(ctx.grade(enemy,'vanguard')>=3)choices.push({action:'both',label:'ヴァンガードとリアガード1枚をスタンドする'});
          const choice=await pick('トロイメントのバトル終了時効果',choices);
          if(!choice)return false;
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&(choice.action==='both'||slot.startsWith('back'))).map(slot=>option(own.field[slot],null,'field',{slot}));
          if(choice.action==='rear'){
            for(let i=0;i<2&&pool.length;i++){
              const target=await pick('スタンドする後列のリアガード',pool);
              if(!target)return false;
              stand(target.slot);pool.splice(pool.indexOf(target),1);
            }
            return true;
          }
          const target=await pick('スタンドするリアガード',pool);
          if(target)stand(target.slot);
          stand('vanguard');add('vanguard',{power:10000,drive:-3,duration:'turn'});
          const payment=[...zoneOptions('hand',id=>name(id).includes('リアノーン')),...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&name(own.field[slot]).includes('リアノーン')).map(slot=>option(own.field[slot],null,'field',{slot}))];
          const selected=await pick('ドライブ+1の追加コストとしてソウルに置くカード',payment,true);
          if(selected){
            if(selected.zone==='hand')moveCard('hand',selected,'soul');else retire(own,[selected.slot],'soul',undefined,'cost');
            add('vanguard',{drive:1,duration:'turn'});
          }
          return true;
        }
        case 'vivaceReprise':{
          const pool=['vanguard',...rear].filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          for(let i=0;i<3&&pool.length;i++){
            const target=await pick('スタンドするユニット '+(i+1)+'/3',pool);
            if(!target)return false;
            stand(target.slot);add(target.slot,{power:5000,drive:-1,duration:'turn'});
            pool.splice(pool.indexOf(target),1);
          }
          return true;
        }
        case 'borrowBackPower':{
          const pool=rear.filter(slot=>slot.startsWith('back')&&own.field[slot]&&!own.locked.has(slot)&&(!rule.program.steps.at(-1)?.other||slot!==rule.slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const selected=await pick('パワーを参照する後列のリアガード',pool);
          if(selected)add(rule.slot,{power:ctx.draftPower(selected.slot),duration:'battle'});
          return true;
        }
        case 'rosariumToken':
          return steps([{op:'externalCall',name:'プラント',count:2,optional:true}]);
        case 'mersticaChoice':{
          const choices=[{action:'call',label:'ドロップのリアノーンをコールする'}];
          if(own.damage.length>own.damageDown.size)choices.push({action:'order',label:'カウンターブラスト1でドロップのノーマルオーダーを手札に加える'});
          const choice=await pick('メルスティカの効果を選ぶ',choices);
          if(!choice)return false;
          if(choice.action==='call')return selectCards({sources:['drop'],filter:{type:'unit',nameIncludes:'リアノーン'},count:1,to:'call'});
          return steps([{op:'cost',zone:'damage',count:1},{op:'selectCards',sources:['drop'],filter:{type:'normalOrder',noRegalis:true},count:1,to:'hand'}]);
        }
        case 'tolpazCall':
          return selectCards({sources:['deck'],look:5,filter:{type:'unit',ownGrade:true},count:1,optional:true,to:'call',shuffle:true,rested:state.phase!=='main'});
        case 'olpirisRecover':{
          const pool=['soul','drop'].flatMap(zone=>zoneOptions(zone,id=>name(id)===name(own.field.vanguard)));
          const choice=await pick('ヴァンガードと同名のカードを手札に加える',pool);
          if(choice)moveCard(choice.zone,choice,'hand');
          return true;
        }
        case 'magnusZero':{
          const enemySide=side==='player'?'opponent':'player';
          ((enemy.skillModifiers??={}).vanguard??=[]).push({power:-ctx.enemyPower('vanguard'),duration:'turn',owner:side});
          if(ctx.grade(enemy,'vanguard')<3)return true;
          add('vanguard',{critical:1,duration:'turn'});
          if(own.damage.length<4&&own.persona===0)return true;
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&name(own.field[slot]).includes('魔宝竜')).map(slot=>option(own.field[slot],null,'field',{slot}));
          const target=await pick('ドライブチェック能力を与える魔宝竜',pool);
          if(target)add(target.slot,{magnusDriveGrant:true,duration:'turn'});
          return true;
        }
        case 'empusaStand':{
          if(!own.rested.has(rule.slot))return true;
          stand(rule.slot);add(rule.slot,{empusaEnd:true,duration:'turn'});return true;
        }
        case 'corinnaCall':{
          const start=entries.length;
          if(!await selectCards({sources:['soul'],filter:{type:'unit',ownGrade:true,otherName:true},to:'call',count:1,optional:true}))return false;
          if(entries.length>start)add(entries.at(-1).slot,{soelEnd:true,duration:'turn'});
          return true;
        }
        case 'corinnaSoul':{
          const choice=await pick('ソウルに置くカード（1枚まで）',zoneOptions('drop'),true);
          if(choice&&!own.soul.some(id=>Number(card(id).grade)===Number(card(choice.id).grade)))moveCard('drop',choice,'soul');
          return true;
        }
        case 'preziaCall':{
          const magnus='魔宝竜皇ドラジュエルド・マグナス';
          const pool=zoneOptions('rideDeck',id=>name(id)===magnus);
          const choices=pool.length?[{action:'reveal',label:'ライドデッキのマグナスを公開してコール'}]:[];
          if(name(own.field.vanguard)===magnus)choices.push({action:'call',label:'公開せずにコール'});
          const choice=await pick('プレジアストーンをコールする方法',choices);
          if(!choice)return false;
          if(choice.action==='reveal'){
            const revealed=await pick('公開するマグナス',pool);
            if(!revealed)return false;
            motions.push({side,id:revealed.id,from:'rideDeck',index:revealed.index,to:'rideDeck',reveal:true});
          }
          return callCard('drop',rule.sourceIndex);
        }
        case 'preziaDraw':{
          const choices=rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)&&/魔石竜|魔宝竜/u.test(name(own.field[slot]))).map(slot=>option(own.field[slot],null,'field',{slot}));
          const choice=await pick('このユニットと一緒にソウルに置くリアガード',choices);
          if(!choice)return false;
          retire(own,[choice.slot,rule.slot],'soul',undefined,'cost');return draw(1);
        }
        case 'magnoliaCalis':{
          const shown=Math.min(3,own.deck.length);
          if(!await selectCards({sources:['deck'],look:shown,filter:{type:'normal',maxGrade:2},count:1,optional:true,to:'call'}))return false;
          const remaining=own.deck.splice(0,shown-moved);
          if(!remaining.length)return true;
          const choice=await pick('山札から見た残りのカードを処理する',[
            {action:'drop',label:'残りをすべて捨てる'},{action:'bottom',label:'山札の下に置く'}
          ]);
          if(!choice)return false;
          if(choice.action==='drop'){
            for(const id of remaining){own.drop.push(id);motions.push({side,id,from:'deck',to:'drop',pileIndex:own.drop.length-1});}
          }else{
            const ordered=[];
            while(remaining.length){
              const item=await pick('山札の下に置く順番',remaining.map((id,index)=>option(id,index,'deck')));
              if(!item)return false;
              ordered.push(...remaining.splice(item.index,1));
            }
            placeDeckCards(ordered,'bottom');
          }
          return true;
        }
        case 'patriarchRear':
          return steps([{op:'rearAttack',count:ctx.grade(enemy,'vanguard'),optional:true,duration:'turn'}]);
        case 'lillicoiCall':{
          const choices=[{label:'ドロップの樹角獣をコール',filter:{type:'unit',nameIncludes:'樹角獣',ownGrade:true}}];
          if(name(own.field.vanguard)==='厄災の樹角獣王マグノリア・マスクス')choices.push({label:'ドロップの龍樹をコール',filter:{type:'unit',nameIncludes:'龍樹',maxGrade:3}});
          const choice=choices.length===1?choices[0]:await pick('コールするカードの条件を選ぶ',choices);
          return !!choice&&selectCards({sources:['drop'],filter:choice.filter,count:1,to:'call'});
        }
        case 'sanceriteBase':{
          const targets=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const selected=await pick('元々のパワーを変更するリアガード',targets);
          if(selected)add(selected.slot,{powerBase:own.persona>0?20000:15000,duration:'turn'});
          return true;
        }
        case 'alpinPower':{
          const amount=Math.floor(Object.keys(own.field).filter(slot=>!own.locked.has(slot)&&ctx.grade(own,slot)>=2).length/2)*5000;
          add(rule.slot,{power:amount,duration:'battle'});
          if(amount>=10000)battleEndSteps.push({op:'selfCost',to:'bind'},{op:'cc',count:1},{op:'sc',count:1});
          return true;
        }
        case 'gynoslaPower':
          return steps([{op:'unitPower',target:'rear',other:true,amount:ctx.draftPower(rule.slot)}]);
        case 'komadretChoice':{
          const choices=[{action:'soul',label:'ソウルに置いてヴァンガードの起動能力のコストを減らす'}];
          if(circles().length&&!rear.some(slot=>!own.locked.has(slot)&&name(own.field[slot])===name(rule.id)))choices.unshift({action:'call',label:'リアガードにコールする'});
          const choice=await pick('コマドレットの効果を選ぶ',choices);
          if(!choice)return false;
          if(choice.action==='soul'){
            moveCard('drop',option(rule.id,rule.sourceIndex,'drop'),'soul');
            add('vanguard',{actCbDiscount:1,duration:'turn'});
            return true;
          }
          if(!await callCard('drop',rule.sourceIndex))return false;
          if(ctx.grade(enemy,'vanguard')>=3)add(entries.at(-1).slot,{power:5000,duration:'turn'});
          return true;
        }
        case 'malgorSearch':{
          const count=Object.entries(own.field).filter(([slot,id])=>!own.locked.has(slot)&&name(id).includes('樹角獣')).length;
          const chosen=await pick('山札から捨てるカード（1枚まで）',zoneOptions('deck',()=>true,count),true);
          if(chosen)moveCard('deck',chosen,'drop');
          shuffleDeck();
          if(!chosen||!canPayOpeningCosts([{op:'cost',zone:'damage',count:1}],own,cards))return true;
          const pay=await pick('カウンターブラスト1で捨てたカードを手札に加える',[{action:'pay',label:'支払う'}],true);
          if(!pay)return true;
          if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;
          moveCard('drop',{id:chosen.id,index:own.drop.length-1},'hand');
          return true;
        }
        case 'malgorPower':{
          if(ctx.grade(enemy,'vanguard')<3)return true;
          const targets=Object.entries(own.field).filter(([slot,id])=>slot!==rule.slot&&!own.locked.has(slot)&&name(id).includes('樹角獣')).map(([slot,id])=>option(id,null,'field',{slot}));
          const selected=await pick('パワーを上げる他の樹角獣',targets);
          if(selected)add(selected.slot,{power:5000,duration:'turn'});
          return true;
        }
        case 'mayarassyStand':
          stand(rule.slot);add(rule.slot,{cannotAttack:true,duration:'turn'});return true;
        case 'espeCollect':{
          const dressed=own.dressUnits?.[rule.slot];
          if(dressed?.type!=='overDress')return true;
          addDressFromDrop(rule.slot,zoneOptions('drop',id=>name(id)==='トリクスタ'||hasOverDress(id)));
          return true;
        }
        case 'espeStand':
          stand(rule.slot);add(rule.slot,{power:5000*(own.dressUnits?.[rule.slot]?.cards.length||0),duration:'turn'});return true;
        case 'alprulBoost':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&own.dressUnits?.[slot]?.cards.length).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('パワーを上げるドレス状態のユニット',pool);
          if(chosen)add(chosen.slot,{power:5000,duration:'turn'});
          return true;
        }
        case 'baticalCall':
          return selectCards({sources:['deck'],look:5,filter:{type:'unit',maxGrade:1},count:1,optional:true,to:'call',shuffle:true});
        case 'zolgaScavenger':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('コストで退却させるリアガード',pool);
          if(!chosen)return false;
          retire(own,[chosen.slot],'drop',undefined,'cost');
          if(!await callCard(rule.sourceZone,rule.sourceIndex))return false;
          const orders=new Set(own.bind.filter((id,index)=>!own.bindDown?.has(index)&&matchesFilter(id,{type:'normalOrder'})).map(name));
          add(entries.at(-1).slot,{power:5000*orders.size,duration:'turn'});return true;
        }
        case 'zolgaScavengerOrder':{
          const pool=zoneOptions('bind',id=>matchesFilter(id,{type:'normalOrder',noRegalis:true}));
          const chosen=await pick('手札に加えるノーマルオーダー',pool);
          if(chosen)moveCard('bind',chosen,'hand');
          return true;
        }
        case 'tickDown':{
          const options=[{action:'deck',label:'山札の上から7枚を見てグレード3を手札に加える'}];
          const damage=zoneOptions('damage',(id,index)=>!own.damageDown.has(index)&&name(id)==='因果歪曲・断罪');
          if(damage.length&&own.deck.length)options.push({action:'damage',label:'表のダメージから「因果歪曲・断罪」を手札に加える'});
          const choice=await pick('ティックダウン・ドラゴンの効果を選ぶ',options);
          if(choice?.action==='deck')return selectCards({sources:['deck'],look:7,filter:{grade:3,noRegalis:true},count:1,optional:true,to:'hand',reveal:true,shuffle:true});
          if(!choice)return false;
          const selected=await pick('手札に加えるダメージ',damage);
          if(!selected)return false;
          moveCard('damage',selected,'hand');return draw(1,'damage');
        }
        case 'patienceOrder':{
          const filter={grade:3,type:'normalOrder',noRegalis:true};
          const pool=[...zoneOptions('drop',id=>matchesFilter(id,filter)),...zoneOptions('damage',(id,index)=>own.deck.length&&!own.damageDown.has(index)&&matchesFilter(id,filter))];
          const selected=await pick('手札に加えるノーマルオーダー（1枚まで）',pool,true);
          if(!selected)return true;
          moveCard(selected.zone,selected,'hand');return selected.zone!=='damage'||draw(1,'damage');
        }
        case 'mapleStand':
          if(!own.rested.has(rule.slot))return false;
          stand(rule.slot);add(rule.slot,{retireEnd:true,duration:'turn'});return true;
        case 'prannelCall':{
          const id=own.deck[0];if(!id)return true;
          const shown=option(id,0,'deck');
          const canCall=unit(id)&&circles().length&&ctx.allowsCall(own,id,'deck',0);
          const choice=await pick('山札の上のカードを処理する',[
            {...shown,action:'drop',label:card(id).name+'を捨てる'},
            ...(canCall?[{...shown,action:'call',label:card(id).name+'をコールする'}]:[])
          ]);
          if(!choice)return false;
          if(choice.action==='call')return callCard('deck',0);
          moveCard('deck',shown,'drop');return true;
        }
        case 'personaOrder':if(!draw(1))return false;own.persona+=10000;return true;
        case 'twincastGuard':{
          if(own.field[rule.targetSlot])add(rule.targetSlot,{power:ctx.grade(own,rule.targetSlot)*5000,duration:'battle'});
          return true;
        }
        case 'orderVarietyGuard':{
          const orders=[...own.drop,...own.bind.filter((_,index)=>!own.bindDown?.has(index))];
          const count=new Set(orders.filter(id=>metadata.isOrderCardType(metadata.normalizeOrderSubtype(card(id)).cardType)).map(name)).size;
          return steps([{op:'unitPower',amount:count*5000,duration:'battle'}]);
        }
        case 'extraBlitz':own.orderPlayLimit={...own.orderPlayLimit,count:(own.orderPlayLimit?.count??1)+1};return true;
        case 'smallRearOrder':{
          const count=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&ctx.grade(own,slot)<=1).length;
          return steps([{op:'unitPower',target:'rear',amount:count*5000}]);
        }
        case 'darkGamesBoost':{
          const choices=rear.filter(slot=>slot.startsWith('back')&&own.field[slot]&&!own.locked.has(slot))
            .map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('ブーストを与える後列のリアガード',choices);
          if(choices.length&&!chosen)return false;
          if(chosen)add(chosen.slot,{boost:true,darkGamesSelected:true,duration:'turn'});
          return true;
        }
        case 'yamiHyouri':{
          const reveal=await pick('ライドデッキのヴァルガを公開する',zoneOptions('rideDeck',id=>name(id).includes('ヴァルガ')&&Number(card(id).grade)===3),true);
          if(reveal)motions.push({side,id:reveal.id,from:'rideDeck',index:reveal.index,to:'rideDeck',reveal:true});
          const grade=ctx.grade(own,'vanguard');
          if(!reveal&&(grade<3||!name(own.field.vanguard).includes('ヴァルガ')))return true;
          const costs=[{op:'cost',zone:'damage',count:1}];
          if(grade>=3)costs.push({op:'cost',zone:'energy',count:3});
          const options=costs.filter(cost=>canPayOpeningCosts([cost],own,cards))
            .map(cost=>({cost,label:cost.zone==='energy'?'エネルギーブラスト3':'カウンターブラスト1'}));
          const payment=await pick('コール能力のコストを支払う',options,true,'支払わない');
          return !payment||steps([payment.cost,{op:'selectCards',sources:['deck'],look:5,filter:{type:'unit',ownGrade:true},count:1,optional:true,to:'call',shuffle:true}]);
        }
        case 'iltideStand':{
          stand(rule.slot);add(rule.slot,{soelEnd:true,duration:'turn'});
          return true;
        }
        case 'vasgoIntercept':{
          const choices=rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot))
            .map(slot=>option(enemy.field[slot],null,'field',{slot,side:side==='player'?'opponent':'player'}));
          const chosen=await pick('インターセプトできなくするリアガード',choices);
          if(choices.length&&!chosen)return false;
          if(chosen)((enemy.skillModifiers??={})[chosen.slot]??=[]).push({cannotIntercept:true,duration:'turn',owner:side});
          add(rule.slot,{power:5000,duration:'turn'});return true;
        }
        case 'foierStand':{
          const choices=rear.filter(slot=>slot.startsWith('front')&&own.field[slot]&&!own.locked.has(slot)&&overcharge(card(own.field[slot])))
            .map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('スタンドする前列の過充填リアガード',choices);
          if(choices.length&&!chosen)return false;
          if(chosen)stand(chosen.slot);
          return draw(1);
        }
        case 'wolffrontDraw':{
          if(own.gauge.length<4&&!await steps([{op:'cost',zone:'energy',count:2}]))return false;
          return steps([{op:'selfCost',to:'drop'},{op:'draw',count:1}]);
        }
        case 'wolffrontPower':{
          const others=own.gauge.filter((id,index)=>index!==rule.sourceIndex&&!own.gaugeDown?.has(index)&&name(id)===name(rule.id)).length;
          return steps([{op:'unitPower',amount:5000,count:others>=2?2:1}]);
        }
        case 'malramCall':{
          const matches=id=>name(id).includes('レヴィドラス');
          const reveal=await pick('ライドデッキのレヴィドラスを公開する',zoneOptions('rideDeck',id=>matches(id)&&Number(card(id).grade)===3),true);
          if(reveal)motions.push({side,id:reveal.id,from:'rideDeck',index:reveal.index,to:'rideDeck',reveal:true});
          const hasVanguard=ctx.grade(own,'vanguard')>=3&&matches(own.field.vanguard);
          if(!reveal&&!hasVanguard)return true;
          if(!await selectCards({sources:['deck'],look:5,filter:{},count:1,optional:true,to:'drop',shuffle:true}))return false;
          const costs=[{op:'cost',zone:'damage',count:1}];
          if(hasVanguard)costs.push({op:'cost',zone:'soul',count:1,name:'無限の宿命者 レヴィドラス'});
          const choices=costs.filter(cost=>canPayOpeningCosts([cost],own,cards)).map(cost=>({cost,label:cost.zone==='damage'?'カウンターブラスト1':'ソウルから無限の宿命者 レヴィドラスをドロップへ'}));
          const payment=await pick('ドロップからコールするためのコストを選ぶ',choices,true,'支払わない');
          return !payment||steps([payment.cost,{op:'selectCards',sources:['drop'],filter:{type:'unit',ownGrade:true,otherName:true},count:1,to:'call'}]);
        }
        case 'squirrelMove':{
          const destinations=circles().filter(o=>o.slot.startsWith('back')&&!own.field[o.slot]);
          const chosen=await pick('移動先の後列サークル',destinations);
          if(destinations.length&&!chosen)return false;
          if(!chosen)return true;
          ctx.swapRear(own,rule.slot,chosen.slot);
          motions.push({side,id:rule.id,from:rule.slot,to:chosen.slot});
          if(own.infiniteMarkers?.own?.[chosen.slot]>0){stand(chosen.slot);add(chosen.slot,{power:5000,duration:'turn'});}
          return true;
        }
        case 'kikiruEnd':{
          const choices=[{label:'退却させ、ライドデッキのドラコニスを公開してドロー',action:'ride'}];
          if(ctx.grade(own,'vanguard')>=3&&name(own.field.vanguard).includes('ドラコニス'))choices.push(
            {label:'退却させてドロー',action:'drop'},{label:'ソウルに置いてドロー',action:'soul'}
          );
          const chosen=await pick('キキィルの処理を選ぶ',choices);
          if(!chosen)return false;
          retire(own,[rule.slot],chosen.action==='soul'?'soul':'drop');
          if(chosen.action==='ride'){
            const reveal=await pick('ライドデッキのドラコニスを公開する',zoneOptions('rideDeck',id=>name(id).includes('ドラコニス')&&Number(card(id).grade)===3),true);
            if(!reveal)return true;
            motions.push({side,id:reveal.id,from:'rideDeck',index:reveal.index,to:'rideDeck',reveal:true});
          }
          return draw(1);
        }
        case 'yuyuriaRecycle':{
          const units=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)).map(([,id])=>name(id));
          const chosen=await pick('山札の下に置くカード',zoneOptions('drop',id=>units.includes(name(id))),true);
          if(chosen)returnToBottom('drop',[chosen]);
          return true;
        }
        case 'knightOrderCall':case 'highFiveCall':{
          const chosen=await pick('公開する手札を選ぶ',zoneOptions('hand'));
          if(!chosen)return !own.hand.length;
          if(!unit(chosen.id)||Number(card(chosen.id).grade)>ctx.grade(own,'vanguard')){
            moveCard('hand',chosen,'drop',true);return true;
          }
          if(!ctx.allowsCall(own,chosen.id,'hand',chosen.index)||!circles().length)return true;
          if(!await callCard('hand',chosen.index))return false;
          if(op==='knightOrderCall'&&ctx.grade(enemy,'vanguard')>=3)add(entries.at(-1).slot,{cannotSelectEnemy:true,ownTurnPower:5000,duration:'enemyEnd'});
          if(op==='highFiveCall'&&ctx.grade(own,'vanguard')>=3)add(entries.at(-1).slot,{power:5000,rearLeavePower:5000,duration:'turn'});
          return true;
        }
        case 'larchikaGuard':add('vanguard',{handGuardMinimum:2,duration:'turn'});return true;
        case 'sviaRest':
          if(own.rested.has(rule.slot))return false;
          own.rested.add(rule.slot);add(rule.slot,{retireEnd:true,duration:'turn'});
          return steps([{op:'unitPower',amount:10000}]);
        case 'sviaReturn':{
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!ctx.isSentinel(own.field[slot])).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('ターン終了時に手札へ戻すリアガード（1枚まで）',pool,true);
          if(chosen)add(chosen.slot,{returnToHandEnd:true,duration:'turn'});
          return true;
        }
        case 'verstraAnchor':{
          const rearOptions=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&ctx.programs(card(own.field[slot]).effect).some(p=>p.ok&&p.event==='anchor')).map(slot=>option(own.field[slot],null,'field',{slot}));let paid=0;
          for(let i=0;i<Math.min(ctx.grade(enemy,'vanguard'),own.soul.length+paid);i++){const chosen=await pick('ソウルブラストするカード（望む枚数）',zoneOptions('soul'),true);if(!chosen)break;moveCard('soul',chosen,'drop');paid++;}
          const selected=[];for(let i=0;i<Math.min(paid,rearOptions.length);i++){const chosen=await pick('抜錨させるリアガード',rearOptions.filter(o=>!selected.includes(o)));if(!chosen)return false;selected.push(chosen);selectionEvents.push({event:'anchor',side,slot:chosen.slot,id:chosen.id,sourceId:rule.id,sourceSlot:rule.slot});}return true;
        }
        case 'anchorColumn':{
          const other=columnMate[rule.slot]||(rule.slot==='backCenter'?'vanguard':null);for(const slot of [rule.slot,other])if(slot&&own.field[slot]&&!own.locked.has(slot))add(slot,{power:5000,duration:'turn'});return true;
        }
        case 'anchorEnemyPower':((enemy.skillModifiers??={}).vanguard??=[]).push({power:-5000,duration:'turn',owner:side});return true;
        case 'anchorGuard':add(rule.slot,{handGuardMinimum:2,duration:'turn'});return true;
        case 'anchorMulti':add(rule.slot,{multiAttack:'allFront',duration:'turn'});return true;
        case 'anchorTriple':add('vanguard',{driveBase:3,duration:'turn'});add(rule.slot,{power:5000,duration:'turn'});return true;
        case 'vaizGate':{
          const chosen=await pick('能力を使う月の門',own.order.flatMap((o,index)=>!o.faceDown&&name(o.cardId)==='月の門'&&ctx.programs(card(o.cardId).effect).some(p=>p.ok&&p.event==='main')?[option(o.cardId,index,'order')]:[]));if(!chosen)return false;
          const available=ctx.programs(card(chosen.id).effect).filter(p=>p.ok&&p.event==='main'&&compiler.matchesZone(p.zones,'order')),program=available.length===1?available[0]:(await pick('使う起動能力',available.map(p=>({label:p.text,program:p}))))?.program;if(!program)return false;
          const start=entries.length;const nested=await execute({id:chosen.id,slot:'order:'+chosen.index,sourceZone:'order',orderIndex:chosen.index,side,event:'main',text:program.text,program:{...program,steps:program.steps.filter(s=>!['cost','restOrder','bindCost','chooseCost','selfCost','sourceCost'].includes(s.op))}},ctx);if(!nested)return false;
          for(const entry of entries.slice(start)){entry.sourceId=chosen.id;entry.sourceSlot='order:'+chosen.index;}orderActivations.push({id:chosen.id,event:'main'});return true;
        }
        case 'vaizCall':{
          const pool=own.order.flatMap((o,index)=>!o.faceDown&&unit(o.cardId)&&name(o.cardId).includes('幻真獣')&&ctx.allowsCall(own,o.cardId,'order',index)?[option(o.cardId,index,'order')]:[]),chosen=[],pairs=[['frontLeft','backLeft'],['frontRight','backRight']].filter(pair=>pair.every(slot=>!own.locked.has(slot)));
          for(let i=0;i<Math.min(pairs.length?2:1,pool.length);i++){const selected=await pick('コールする幻真獣',pool.filter(o=>!chosen.includes(o)),true);if(!selected)break;chosen.push(selected);}
          const rideCards=new Set(chosen.filter(item=>ctx.rideOrigin(own,'order',item.index)));
          for(const item of [...chosen].sort((a,b)=>b.index-a.index))takeFrom('order',item.index);
          let destinations=circles();if(chosen.length===2)destinations=destinations.filter(o=>pairs.some(pair=>pair.includes(o.slot)));
          for(const item of chosen){const dest=await pickCallDestination('同じ縦列にコールするサークル',destinations,item.id,'order');if(!dest)return false;retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=item.id;ctx.putRideOrigin(own,'field',dest.slot,rideCards.has(item));own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];addEntry(dest.slot,item.id,'order');motions.push({side,id:item.id,from:'order',index:item.index,to:dest.slot,summon:true});destinations=destinations.filter(o=>o.slot!==dest.slot&&pairs.some(pair=>pair.includes(dest.slot)&&pair.includes(o.slot)));}
          own.frontPowerAura=(own.frontPowerAura||0)+5000;return true;
        }
        case 'vaizGuardian':{
          const chosen=await pick('山札の下に置く幻真獣',zoneOptions('drop',id=>name(id).includes('幻真獣')));if(!chosen)return false;
          returnToBottom('drop',[chosen]);guardianBonus+=5000;return true;
        }
        case 'lamsdenSearch':case 'moonGate':{
          const moon=op==='moonGate',vaiz=ctx.grade(own,'vanguard')>=3&&name(own.field.vanguard).includes('ヴェイズルーグ'),limit=moon?(vaiz?3:1):2;
          const pool=zoneOptions('deck',()=>true,7).map(o=>({...o,disabled:!unit(o.id)||!name(o.id).includes('幻真獣')||moon&&Number(card(o.id).grade)>ctx.grade(own,'vanguard')})),selected=[];
          for(let i=0;i<limit;i++){const chosen=await pick('山札の上から幻真獣を選ぶ',pool.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);}
          let hand=null,call=null;
          if(moon){if(!vaiz)call=selected[0]&&ctx.allowsCall(own,selected[0].id,'deck')?selected[0]:null;else call=await pick('コールする幻真獣を1枚まで選ぶ',selected.filter(o=>ctx.allowsCall(own,o.id,'deck')),true);}else hand=await pick('手札に加える幻真獣を1枚まで選ぶ',selected,true);
          for(const chosen of [...selected].sort((a,b)=>b.index-a.index))takeFrom('deck',chosen.index);
          for(const chosen of selected){if(chosen===hand){own.hand.push(chosen.id);motions.push({side,id:chosen.id,from:'deck',index:chosen.index,to:'hand',reveal:true});}else if(chosen===call){const dest=await pickCallDestination('コール先のサークル',circles(),chosen.id,'deck');if(!dest)return false;retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=chosen.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];addEntry(dest.slot,chosen.id,'deck');motions.push({side,id:chosen.id,from:'deck',index:chosen.index,to:dest.slot,summon:true});}else if(!moon||vaiz){own.order.push({cardId:chosen.id,rested:false});motions.push({side,id:chosen.id,from:'deck',index:chosen.index,to:'order',orderIndex:own.order.length-1});}else own.deck.push(chosen.id);}
          shuffleDeck();return true;
        }
        case 'frenelGate':{
          const chosen=await pick('ライドデッキのヴェイズルーグを公開する',zoneOptions('rideDeck',id=>name(id).includes('ヴェイズルーグ')&&Number(card(id).grade)===3));if(!chosen)return false;motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});return placeOrder({sources:['deck','hand'],name:'月の門',count:1,optional:true,drawIfHand:1});
        }
        case 'vaizGoldAura':if(name(own.field.vanguard).includes('ヴェイズルーグ')&&ctx.grade(own,'vanguard')>=3)add('vanguard',{mythAura:5000,mythCalledAura:5000,duration:'turn'});return true;
        case 'vaizWingAura':add('vanguard',{mythAura:5000,duration:'turn'});return true;
        case 'vaizCostGrant':add('vanguard',{vaizCostGrant:true,duration:'turn'});return true;
        case 'roztonirMulti':add(rule.slot,{multiAttack:'chosenFront',duration:'turn'});return true;
        case 'garsProtection':add(rule.slot,{cannotSelectEnemy:true,rearAttack:true,duration:'enemyEnd'});return true;
        case 'helgSearch':{
          const reveal=await pick('ライドデッキからヴェイズルーグを公開する',zoneOptions('rideDeck',id=>name(id).includes('ヴェイズルーグ')&&Number(card(id).grade)===3),true);if(reveal)motions.push({side,id:reveal.id,from:'rideDeck',to:'rideDeck',reveal:true});if(!reveal&&!(name(own.field.vanguard).includes('ヴェイズルーグ')&&ctx.grade(own,'vanguard')>=3))return true;
          const choices=[{label:'山札上5枚から探す',action:'top'}];if(own.persona>0&&own.energy>=3)choices.push({label:'EB3で山札から月天儀を探す',action:'deck'});const chosen=await pick('行う効果',choices);if(!chosen)return false;const moon=id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('月天儀');if(chosen.action==='top'){await topSearch(id=>name(id).includes('ヴェイズルーグ')||moon(id),5);return true;}if(!await steps([{op:'cost',zone:'energy',count:3}]))return false;const found=await pick('月天儀カード',zoneOptions('deck',moon),true);if(found)moveCard('deck',found,'hand',true);shuffleDeck();return true;
        }
        case 'angboldExchange':{
          const chosen=await pick('手札に加える幻真獣',own.order.flatMap((o,index)=>!o.faceDown&&name(o.cardId).includes('幻真獣')&&name(o.cardId)!==name(rule.id)?[option(o.cardId,index,'order')]:[]));if(!chosen)return false;moveCard('order',chosen,'hand');
          if(own.hand[rule.sourceIndex]!==rule.id)return false;takeFrom('hand',rule.sourceIndex);own.order.push({cardId:rule.id,rested:false});motions.push({side,id:rule.id,from:'hand',index:rule.sourceIndex,to:'order',orderIndex:own.order.length-1});return true;
        }
        case 'angboldUnlock':{
          const chosen=[];for(const pattern of ['ロズトニル','ガルズオルムス','[へヘ]ルグヴァール']){
            const match=id=>unit(id)&&new RegExp(pattern,'u').test(name(id));let options=[...zoneOptions('drop',match),...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&match(own.field[slot])).map(slot=>option(own.field[slot],null,'field',{slot}))];if(chosen.length===2&&!chosen.some(o=>o.zone==='field'))options=options.filter(o=>o.zone==='field');const item=await pick('山札の下に置く '+pattern,options);if(!item)return false;chosen.push(item);}
          const ordered=[];
          while(ordered.length<chosen.length){const item=await pick('山札の下に置く順番',chosen.filter(o=>!ordered.includes(o)));if(!item)return false;ordered.push(item);}
          const fromDrop=ordered.filter(item=>item.zone==='drop');
          const rideCards=new Set(fromDrop.filter(item=>ctx.rideOrigin(own,'drop',item.index)));
          for(const item of fromDrop.sort((a,b)=>b.index-a.index))takeFrom('drop',item.index);
          let deckChanged=false;
          for(const item of ordered){
            if(item.zone==='field')retire(own,[item.slot],'deck',undefined,'cost');
            else if(finishMove('drop',item,'deck',rideCards.has(item))==='deck')deckChanged=true;
          }
          if(deckChanged)recordDeckPlacement('bottom');
          own.order[rule.orderIndex].unlockedTurn=state.turnNumber;return true;
        }
        case 'grudgeDiscard':{
          const chosen=await pick('手札から捨てるオーダーカード',zoneOptions('hand',id=>metadata.isOrderCardType(card(id).cardType)),true);if(chosen){moveCard('hand',chosen,'drop');return true;}for(let i=0;i<2&&own.hand.length;i++){const item=await pick('捨てる手札',zoneOptions('hand'));if(!item)return false;moveCard('hand',item,'drop');}return true;
        }
        case 'fusionWaiveSoul':own.fusionWaiveSoul=true;return true;
        case 'fusionReduceCb':own.fusionCbDiscount=(own.fusionCbDiscount||0)+1;return true;
        case 'cursedSouls':{
          const topCount=Math.min(4,own.deck.length);if(!await selectCards({sources:['deck'],look:4,filter:{type:'unit'},count:rule.fused?2:1,optional:true,to:'call',bonusCalled:rule.fused?5000:0}))return false;return draw(topCount-moved,'drop');
        }
        case 'wanderingSouls':{
          const chosen=await pick('ライドデッキから公開するゾルガ',zoneOptions('rideDeck',id=>name(id).includes('ゾルガ')&&Number(card(id).grade)===3),true);if(chosen)motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});if(chosen||ctx.grade(own,'vanguard')>=3&&name(own.field.vanguard).includes('ゾルガ'))add('vanguard',{drive:1,duration:'turn'});return true;
        }
        case 'fusionMiasma':if(rule.fused)add('vanguard',{grantedFrontPower:5000,duration:'turn'});return true;
        case 'deathOrder':{
          if(!draw(1,'drop'))return false;const chosen=await pick('ドロップから選ぶカード',zoneOptions('drop',id=>Number(card(id).grade)<=ctx.grade(own,'vanguard')&&(unit(id)||card(id).cardType==='ノーマルオーダー'&&name(id)!=='死縛の冥令')));if(!chosen)return true;if(unit(chosen.id))return callCard('drop',chosen.index);moveCard('drop',chosen,'hand');return true;
        }
        case 'venomGrant':add('vanguard',{venomGrant:true,duration:'turn'});return true;
        case 'venomAttack':{
          const chosen=await pick('退却させるリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(!chosen)return false;retire(own,[chosen.slot],'drop',undefined,'cost');add(rule.slot,{power:10000,duration:'battle'});return steps([{op:'removeRear',count:1,to:'drop'}]);
        }
        case 'voidGrant':add('vanguard',{voidAura:true,duration:'turn'});return true;
        case 'seabreezeRecover':{
          const chosen=await pick('バインドするオーダー',zoneOptions('drop',id=>metadata.isOrderCardType(card(id).cardType)&&ctx.canBind(id)));if(!chosen)return false;moveCard('drop',chosen,'bind');const recover=await pick('手札に加えるオーダー',zoneOptions('drop',id=>metadata.isOrderCardType(card(id).cardType)));if(recover)moveCard('drop',recover,'hand');return true;
        }
        case 'wanderingDragon':{
          if(!await callCard('drop',rule.sourceIndex,true))return false;const slot=entries.at(-1).slot;if(rule.orderUse?.fused)add(slot,{power:10000,critical:1,duration:'turn'});else{const chosen=await pick('コールしたユニットの効果',[{label:'パワー+10000',power:10000},{label:'クリティカル+1',critical:1}]);if(!chosen)return false;add(slot,{...chosen,duration:'turn'});}return true;
        }
        case 'maskRecover':{
          const chosen=await pick('除外する別名のゾルガ',['hand','soul','drop'].flatMap(zone=>zoneOptions(zone,id=>name(id)!==name(rule.id)&&name(id).includes('ゾルガ'))));if(!chosen)return false;moveCard(chosen.zone,chosen,'removed');const target=await pick('ドロップから選ぶカード',zoneOptions('drop',id=>unit(id)||card(id).cardType==='ノーマルオーダー'));if(target){if(unit(target.id))return callCard('drop',target.index);moveCard('drop',target,'hand');}return true;
        }
        case 'depthMarker':{
          if (!await placeRyujuMarker(true)) return false;
          const mask=await pick('山札から探すマスク・オブ・ヒュドラグルム',zoneOptions('deck',id=>name(id)==='マスク・オブ・ヒュドラグルム'),true);if(mask)moveCard('deck',mask,'hand',true);shuffleDeck();return true;
        }
        case 'zephiGospelRide':{
          const gospel = await pick('ソウルに置く福音カード',zoneOptions('rideDeck',id=>matchesFilter(id,{subtype:'福音'})),true);
          if (gospel) {
            (own.rideGospels ??= []).push(gospel.id);
            moveCard('rideDeck',gospel,'soul',true);
          }
          const grade = ctx.grade(own,'vanguard');
          if (grade===1 && own.generator && !own.generatorActive) {
            const crest = await pick('クレストゾーンに置くカード',[option(own.generator,null,'rideDeck')],true);
            if (crest) {
              own.crest=crest.id;
              own.generatorActive=true;
              motions.push({side,id:crest.id,from:'rideDeck',to:'crest',reveal:true});
              if (state.firstPlayer!==side) await steps([{op:'ec',count:3}]);
            }
          }
          if (grade!==3) return true;
          const candidates = ['deck','hand'].flatMap(zone=>zoneOptions(zone,id=>name(id)==='降誕の龍樹ゼフィロギィラ'&&ctx.allowsRide(own,id)));
          const chosen = await pick('スタンドでライドするゼフィロギィラ',candidates,true);
          if (!chosen) return true;
          rideBySkill(chosen.zone,chosen);
          if (chosen.zone==='deck') shuffleDeck();
          return placeRyujuMarker(true);
        }
        case 'zephiMarkerCharge':{
          const count = own.ryujuMarkers?.size || 0;
          await steps([{op:'ec',count}]);
          add('vanguard',{power:5000,drive:count>=5 ? 1 : 0,duration:'turn'});
          return true;
        }
        case 'ryujuBlitzPower':{
          const griphogila = ctx.names(own.field.vanguard).some(candidate=>candidate.includes('グリフォギィラ'));
          add(rule.targetSlot,{power:griphogila ? 20000 : 10000,duration:'battle'});
          return true;
        }
        case 'trikeSearch':{
          const sameName = own.bind.filter((id,index) => !own.bindDown?.has(index) && name(id) === name(rule.id)).length;
          const look = sameName <= 1 ? own.deck.length : 7;
          await topSearch(id => ctx.names(id,'山札').some(candidate => /マスクス|グリフォギィラ/u.test(candidate)),look);
          return true;
        }
        case 'shadowSearch':{
          const chosen=await pick('公開するオーダーカード',zoneOptions('deck',id=>metadata.isOrderCardType(card(id).cardType)),true);if(chosen){if(!own.drop.some(id=>name(id)===name(chosen.id)))moveCard('deck',chosen,'drop',true);else motions.push({side,id:chosen.id,from:'deck',to:'deck',reveal:true});}shuffleDeck();return true;
        }
        case 'shadowPower':add(rule.slot,{power:5000,duration:'turn'});if(rule.orderUse?.fused){const chosen=await pick('手札に戻す他のリアガード',rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})),true);if(chosen)retire(own,[chosen.slot],'hand');}return true;
        case 'dragonBoneCall':{
          const chosen=await pick('退却させるリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(!chosen)return false;retire(own,[chosen.slot],'drop',undefined,'cost');
          const dest=await pickCallDestination('龍樹マーカーのあるコール先',circles().filter(o=>own.ryujuMarkers?.has(o.slot)),rule.id,'drop');if(!dest)return true;if(own.drop[rule.sourceIndex]!==rule.id)return false;takeFrom('drop',rule.sourceIndex);retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=rule.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];addEntry(dest.slot,rule.id,'drop');motions.push({side,id:rule.id,from:'drop',index:rule.sourceIndex,to:dest.slot,summon:true});return true;
        }
        case 'maskSkillRide':{
          const chosen=await pick('公開してライドするマスクス',zoneOptions('hand',id=>unit(id)&&Number(card(id).grade)===3&&name(id).includes('マスクス')&&ctx.allowsRide(own,id)));if(!chosen)return false;rideBySkill('hand',chosen);if(own.drop[rule.sourceIndex]===rule.id)moveCard('drop',option(rule.id,rule.sourceIndex,'drop'),'soul');if(ctx.grade(enemy,'vanguard')>=3&&!own.persona){own.persona+=10000;return draw(1);}return true;
        }
        case 'neidairCall':case 'gyourinPower':{
          const count=new Set(own.bind.filter((id,index)=>!own.bindDown?.has(index)&&card(id).cardType==='ノーマルオーダー').map(name)).size;
          if(op==='gyourinPower'){add(rule.slot,{power:count*5000,duration:'turn'});return true;}
          const before=entries.length;if(!await selectCards({sources:['drop'],filter:{type:'unit'},count:2,optional:true,to:'call',bonusCalled:count*5000}))return false;for(const entry of entries.slice(before))add(entry.slot,{retireEnd:true,duration:'turn'});return true;
        }
        case 'neidairStand':{
          const choices=[{label:'左列',slots:['frontLeft','backLeft']},{label:'中央列',slots:['backCenter']},{label:'右列',slots:['frontRight','backRight']}],chosen=await pick('スタンドさせる縦列',choices);if(!chosen)return false;for(const slot of chosen.slots)if(own.field[slot]&&!own.locked.has(slot)){stand(slot);add(slot,{retireEnd:true,duration:'turn'});}return true;
        }
        case 'shukuenRecover':return selectCards({sources:['drop'],filter:{type:'normalOrder'},count:1,optional:true,to:'hand'});
        case 'shindanSearch':{
          const pool=zoneOptions('deck',()=>true,7),unitCard=await pick('公開して捨てるユニットカード',pool.map(o=>({...o,disabled:!canSelectDeckUnit(o.id)})),true),order=await pick('公開して手札に加えるノーマルオーダー',pool.map(o=>({...o,disabled:o.index===unitCard?.index||card(o.id).cardType!=='ノーマルオーダー'})),true);
          const selected=[...(unitCard?[{...unitCard,dest:'drop'}]:[]),...(order?[{...order,dest:'hand'}]:[])];for(const item of selected.sort((a,b)=>b.index-a.index))moveCard('deck',item,item.dest,true);shuffleDeck();return true;
        }
        case 'florenceAttack':{
          const milled=own.deck.slice(0,2);if(milled.length<2||!draw(2,'drop')||!draw(1,'soul'))return false;add(rule.slot,{power:milled.every(id=>card(id).cardType!=='ノーマルユニット')?15000:5000,duration:'turn'});const over=await pick('除外するオーバートリガー',zoneOptions('drop',id=>card(id).triggerType==='オーバー'),true);if(over){moveCard('drop',over,'removed');const chosen=await pick('手札に加えるユニット',zoneOptions('drop',unit));if(chosen)moveCard('drop',chosen,'hand');}return true;
        }
        case 'gyourinCall':if(!await callCard('drop',rule.sourceIndex,true))return false;if(ctx.grade(enemy,'vanguard')>=3)add(entries.at(-1).slot,{critical:1,duration:'turn'});return true;
        case 'deepSeaRecover':{
          const pool=rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})),chosen=[];for(let i=0;i<2;i++){const item=await pick('退却させる他のリアガード',pool.filter(o=>!chosen.includes(o)));if(!item)return false;chosen.push(item);}retire(own,chosen.map(o=>o.slot),'drop',undefined,'cost');const order=await pick('手札に加えるノーマルオーダー',zoneOptions('drop',id=>card(id).cardType==='ノーマルオーダー'));if(order)moveCard('drop',order,'hand');return true;
        }
        case 'bragAttack':case 'bragNexusMain':{
          if(op==='bragNexusMain'){
            const alternate=own.soul.some(id=>name(id).includes('ブラグドマイヤー')&&Number(card(id).grade)>=3&&ctx.canBind(id)),payments=[];
            if(own.soul.filter(id=>ctx.canBind(id)).length>=4)payments.push({label:'ソウルから4枚裏でバインド',count:4});if(alternate)payments.push({label:'ソウルからブラグドマイヤー1枚裏でバインド',count:1});const selected=await pick('バインドするコスト',payments);if(!selected)return false;
            if(!await steps([{op:'bindCost',sources:['soul'],min:selected.count,max:selected.count,faceDown:true,...(selected.count===1?{filter:{nameIncludes:'ブラグドマイヤー',minGrade:3}}:{})}]))return false;
          }else if(!await steps([{op:'optionalSteps',steps:[{op:'draw',count:1}]}]))return false;
          if(op==='bragNexusMain'||moved>=4){
            const chosen=[],enemySide=side==='player'?'opponent':'player',pool=rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&ctx.canBind(enemy.field[slot])).map(slot=>option(enemy.field[slot],null,'field',{side:enemySide,slot}));
            for(let i=0;i<Math.min(2,pool.length);i++){const item=await pick('相手が裏でバインドするリアガード',pool.filter(o=>!chosen.includes(o)),false,undefined,{chooserSide:enemySide});if(!item)return false;chosen.push(item);}
            retire(enemy,chosen.map(o=>o.slot),'bind',undefined,'choice',true);add('vanguard',{power:Math.floor(own.bindDown.size/2)*5000,duration:op==='bragNexusMain'?'turn':'battle'});
          }
          if(op==='bragNexusMain'){
            const options=zoneOptions('bind',()=>true,Infinity,true).filter(o=>o.faceDown)
              .map(o=>({...o,inspectFaceDown:true,label:card(o.id).name,context:'裏向きのバインド'}));
            const choice=await pick('公開する裏向きのバインドカード',options,true, '公開しない');
            if(choice){motions.push({side,id:choice.id,from:'bind',to:'bind',index:choice.index,reveal:true});if(unit(choice.id)&&Number(card(choice.id).grade)<=3)return callCard('bind',choice.index);}
            else return steps([{op:'optionalSteps',steps:[{op:'draw',count:1}]}]);
          }return true;
        }
        case 'bragDivine':add('vanguard',{critical:1,duration:'turn'});own.bragDivineCriticalTurn=state.turnNumber;own.blockAllSentinelsTurn=state.turnNumber;enemy.vanguardSilenced=true;enemy.fighterSilenced=true;return true;
        case 'bragRideSoul':{
          const top=zoneOptions('deck',()=>true,3),eligible=top.filter(o=>Number(card(o.id).grade)>=1),remaining=top.filter(o=>Number(card(o.id).grade)<1);
          for(const chosen of [...eligible].sort((a,b)=>b.index-a.index))moveCard('deck',chosen,'soul',true);
          if(rule.text.includes('山札をシャッフル'))shuffleDeck();else{const order=[];while(order.length<remaining.length){const chosen=await pick('山札の下に置く順番',remaining.filter(o=>!order.includes(o)));if(!chosen)return false;order.push(chosen);}own.deck.splice(0,remaining.length);placeDeckCards(order.map(o=>o.id),'bottom');}
          return eligible.length<2||draw(1);
        }
        case 'miloslavaSoul':{
          const chosen=await pick('ソウルから選ぶカード',zoneOptions('soul',id=>Number(card(id).grade)<=ctx.grade(own,'vanguard')));if(!chosen)return true;if(ctx.names(own.field.vanguard).includes(name(chosen.id))){moveCard('soul',chosen,'hand');add(rule.slot,{power:5000,duration:'turn'});return true;}return !unit(chosen.id)||callCard('soul',chosen.index);
        }
        case 'zamugCritical':add(rule.slot,{power:5000,critical:1,duration:'battle'});return true;
        case 'cleansweep':{
          const pool=[...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})),...rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)).map(slot=>option(enemy.field[slot],null,'field',{slot,side:side==='player'?'opponent':'player'}))],chosen=[];
          for(let i=0;i<Math.min(3,pool.length);i++){const item=await pick('ソウルに置くリアガード',pool.filter(o=>!chosen.includes(o)),true);if(!item)break;chosen.push(item);}retire(own,chosen.filter(o=>o.side===side).map(o=>o.slot),'soul');retire(enemy,chosen.filter(o=>o.side!==side).map(o=>o.slot),'soul');if(own.field[rule.slot]===rule.id)add(rule.slot,{power:chosen.length*5000,duration:'turn'});return true;
        }
        case 'evokeBoost':{
          add(rule.slot,{power:2000,duration:'battle'});if(own.bindDown.size<4||own.damage.length===own.damageDown.size)return true;const yes=await pick('CB1で前列のリアガードをスタンドする',[{label:'使う',action:true},{label:'使わない'}],true);if(!yes?.action)return true;if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;const chosen=await pick('スタンドさせる前列リアガード',['frontLeft','frontRight'].filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen){stand(chosen.slot);if(own.bindDown.size>=8)add(chosen.slot,{power:15000,duration:'turn'});}return true;
        }
        case 'vedrockCall':{
          if(!draw(1,'soul'))return false;if(own.damage.length===own.damageDown.size)return true;const yes=await pick('CB1を払ってソウルからコールする',[{label:'使う',action:true},{label:'使わない'}],true);if(!yes?.action)return true;if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;
          const chosen=await pick('ソウルからコールするカード',zoneOptions('soul',id=>unit(id)&&name(id)!==name(rule.id)&&Number(card(id).grade)<=2));if(!chosen)return true;if(!await callCard('soul',chosen.index))return false;if(!name(own.field.vanguard).includes('ブラグドマイヤー'))add(entries.at(-1).slot,{soelEnd:true,duration:'turn'});return true;
        }
        case 'oneHitSoul':add(rule.slot,{power:10000,duration:'battle'});battleEndSteps.push({op:'moveSelfSoul'});return true;
        case 'oneHitBind':case 'bombBind':{
          if(own.soul[rule.sourceIndex]!==rule.id||!ctx.canBind(rule.id))return false;moveCard('soul',option(rule.id,rule.sourceIndex,'soul'),'bind',false,true);
          if(op==='oneHitBind')return draw(1);return steps([{op:'unitPower',target:'rear',amount:own.bindDown.size>=8?10000:5000}]);
        }
        case 'elaborateTop':{
          const chosen=await pick('ソウルに置くカード',zoneOptions('deck',()=>true,2));if(!chosen)return true;const rest=own.deck.length>=2;moveCard('deck',chosen,'soul');if(rest)placeDeckTopCard('bottom');return true;
        }
        case 'elaborateBind':{
          const chosen=await pick('ソウルから手札に加えるノーマルユニット',zoneOptions('soul',id=>card(id).cardType==='ノーマルユニット'));if(chosen)moveCard('soul',chosen,'hand');retire(own,[rule.slot],'bind',undefined,'effect',true);return true;
        }
        case 'alwimSoul':{
          if(!name(own.field.vanguard).includes('ブラグドマイヤー')||ctx.grade(own,'vanguard')<3)return draw(1,'soul');const pool=zoneOptions('deck',()=>true,2),selected=[];for(let i=0;i<pool.length;i++){const chosen=await pick('ソウルに置くカード',pool.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);}for(const chosen of [...selected].sort((a,b)=>b.index-a.index))moveCard('deck',chosen,'soul');if(selected.length!==2)shuffleDeck();return true;
        }
        case 'alwimEnd':{
          const prior=(own.retiredNamesThisTurn||[]).includes(name(rule.id));retire(own,[rule.slot],'drop',undefined,'cost');if(!draw(1))return false;if(!prior)enemy.rideLockPending={id:rule.id};return true;
        }
        case 'rideLockResolve':{
          const chosen=await pick('ライドするために捨てる手札',zoneOptions('hand'),true);if(chosen)moveCard('hand',chosen,'drop');else own.rideBlockedTurn=state.turnNumber;delete own.rideLockPending;return true;
        }
        case 'bombAttack':{
          const count=own.bindDown.size>=4?0:2;if(count&&!await steps([{op:'cost',zone:'energy',count}]))return false;add(rule.slot,{power:10000,duration:'battle'});battleEndSteps.push({op:'bombEnd'});return true;
        }
        case 'bombEnd':{const yes=await pick('このユニットをソウルに置く',[{label:'置く',action:true},{label:'置かない'}],true);if(yes?.action&&own.field[rule.slot]===rule.id)retire(own,[rule.slot],'soul');return true;}
        case 'griCall':if(!await callCard(rule.sourceZone,rule.sourceIndex,true))return false;add(entries.at(-1).slot,{deckBottomEnd:true,duration:'turn'});return true;
        case 'griBoost':{
          add(rule.slot,{power:5000,duration:'turn'});const chosen=await pick('ブーストを与えるリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)add(chosen.slot,{boost:true,duration:'turn'});return true;
        }
        case 'griStand':for(const slot of [rule.slot,columnMate[rule.slot]])if(slot&&own.field[slot]&&!own.locked.has(slot))stand(slot);return true;
        case 'deckBottomEnd':if(own.field[rule.slot]===rule.id)retire(own,[rule.slot],'deck');return true;
        case 'algrMain':case 'algrDivine':case 'algrPhantom':case 'algrGranted':{
          const phantom=op==='algrPhantom',granted=op==='algrGranted',pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&(!(phantom||granted)||overcharge(card(own.field[slot])))).map(slot=>option(own.field[slot],null,'field',{slot}));
          const count=phantom?ctx.grade(enemy,'vanguard'):granted?1:op==='algrMain'?3:2,selected=[];
          for(let i=0;i<Math.min(count,pool.length);i++){const options=pool.filter(o=>!selected.includes(o)&&(!phantom||!selected.some(p=>name(p.id)===name(o.id))));if(!options.length)break;const chosen=await pick('選ぶリアガード',options,phantom||granted);if(!chosen){if(!phantom&&!granted)return false;break;}selected.push(chosen);markAlgr(chosen.slot);add(chosen.slot,{power:5000,duration:'turn'});}
          if(op==='algrMain'&&selected.filter(o=>overcharge(card(o.id))).length>=2){if(!draw(1))return false;add('vanguard',{power:10000,duration:'turn'});}
          if(op==='algrDivine'&&enemy.damage.length<=4)damageEvents.push({side:side==='player'?'opponent':'player',count:1,triggerPowerReduction:10000});
          if(phantom&&selected.length>=3)add('vanguard',{drive:1,duration:'turn'});return true;
        }
        case 'gatlingSearch':{
          const pool=zoneOptions('deck',()=>true,3).map(o=>({...o,disabled:Number(card(o.id).grade)>3})),chosen=await pick('山札から公開して手札に加える',pool,true);
          if(chosen)moveCard('deck',chosen,'hand',true);const rest=pool.filter(o=>o!==chosen);const arranged=[];while(arranged.length<rest.length){const item=await pick('山札の下に置く順番',rest.filter(o=>!arranged.includes(o)));if(!item)return false;arranged.push(item);}
          own.deck.splice(0,rest.length);placeDeckCards(arranged.map(o=>o.id),'bottom');return !chosen||!overcharge(card(chosen.id))||draw(1,'soul');
        }
        case 'racheteCall':if(Number.isInteger(riddenSoulIndex)&&own.soul[riddenSoulIndex]===rule.id&&await callCard('soul',riddenSoulIndex,true))return draw(1,'soul');return true;
        case 'panzerSchlag':add(rule.slot,{power:15000,duration:'battle'});battleEndSteps.push({op:'draw',count:1},{op:'retireSelf'});return true;
        case 'redExalt':{
          const chosen=await pick('退却させる相手リアガード',rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)).map(slot=>option(enemy.field[slot],null,'field',{side:side==='player'?'opponent':'player',slot})));if(chosen)retire(enemy,[chosen.slot]);
          if((!chosen||enemy.field[chosen.slot])&&!draw(1))return false;const over=await pick('除外するオーバートリガー',zoneOptions('drop',id=>card(id).triggerType==='オーバー'),true);if(over){moveCard('drop',over,'removed');add(rule.slot,{power:15000,duration:'battle'});}return true;
        }
        case 'farizaBoost':add(rule.slot,{power:10000,duration:'battle'});battleEndSteps.push({op:'farizaCharge'});return true;
        case 'farizaCharge':{
          if(own.counterChargeTurn===state.turnNumber||own.field[rule.slot]!==rule.id||own.locked.has(rule.slot))return true;const yes=await pick('自身を退却させてカウンターチャージする',[{label:'使う',action:true},{label:'使わない'}],true);if(!yes?.action)return true;retire(own,[rule.slot],'drop',undefined,'cost');return steps([{op:'cc',count:1}]);
        }
        case 'calgafranRetire':{
          const slots=rule.slot.endsWith('Left')?['frontRight','backRight']:rule.slot.endsWith('Right')?['frontLeft','backLeft']:['backCenter'];retire(enemy,slots);return true;
        }
        case 'badiaSearch':{
          const found=await topSearch(id=>name(id)==='世界に秤の均衡を'||name(id)!==name(rule.id)&&overcharge(card(id)),7);if(!found)return true;
          const chosen=await pick('手札から1枚選ぶ',zoneOptions('hand'));if(!chosen)return false;const dest=await pick('選んだカードを置く場所',[{label:'ソウル',zone:'soul'},{label:'ドロップ',zone:'drop'}]);if(!dest)return false;moveCard('hand',chosen,dest.zone);return true;
        }
        case 'raidenGrant':add('vanguard',{algrGranted:1,duration:'turn'});return true;
        case 'algrOperate':{
          const pool=own.order.flatMap((o,index)=>!o.faceDown&&name(o.cardId).includes('裁秤')&&metadata.normalizeOrderSubtype(card(o.cardId)).orderSubtype?.split('/').includes('プロダクト')&&ctx.programs(card(o.cardId).effect).some(p=>p.ok&&p.event==='operate')?[option(o.cardId,index,'order')]:[]),selected=[];
          for(let i=0;i<Math.min(ctx.grade(enemy,'vanguard'),pool.length);i++){const chosen=await pick('稼働させる別名のプロダクト',pool.filter(o=>!selected.some(p=>name(p.id)===name(o.id))),true);if(!chosen)break;selected.push(chosen);}
          for(const chosen of [...selected].sort((a,b)=>b.index-a.index))own.order.splice(chosen.index,1);
          for(const chosen of selected){const operation=ctx.programs(card(chosen.id).effect).find(p=>p.ok&&p.event==='operate')?.steps[0]?.op;const dest=await pickCallDestination('稼働したプロダクトをコールするサークル',circles(),chosen.id,'order');if(!dest)return false;
            retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=chosen.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
            const values=operation==='operateWaveris'?{power:10000,shield:10000,intercept:true}:operation==='operateTrisdia'?{power:13000,shield:5000}:{power:8000,shield:5000,boost:true};add(dest.slot,{...values,unitized:true,duration:'unit'});motions.push({side,id:chosen.id,from:'order',index:chosen.index,to:dest.slot,summon:true});addEntry(dest.slot,chosen.id,'order');
            if(operation==='operateWaveris'&&!await steps([{op:'optionalSteps',steps:[{op:'draw',count:1}]}]))return false;
            if(operation==='operateTrisdia'&&ctx.grade(own,'vanguard')>=3&&name(own.field.vanguard).includes('アルグリーヴラ'))add(dest.slot,{power:10000,duration:'turn'});
            if(operation==='operateRovl'&&ctx.grade(enemy,'vanguard')>=3)((enemy.skillModifiers??={}).vanguard??=[]).push({power:-5000,duration:'turn',owner:side});
          }return true;
        }
        case 'waverisGrant':add(rule.slot,{power:5000,waverisGrant:true,duration:'turn'});return true;
        case 'waverisStand':stand(rule.slot);if(ctx.grade(enemy,'vanguard')>=3)add(rule.slot,{power:10000,duration:'turn'});return true;
        case 'rovlDamage':own.rovlUsed=true;damageEvents.push({side:side==='player'?'opponent':'player',count:1,triggerPowerReduction:0});return true;
        case 'leviMarkers':case 'empyreanMarkers':{
          const scopes=['own','enemy'],map=own.infiniteMarkers??={own:{},enemy:{}};
          const markerChoice=scope=>rear.map(slot=>({slot,scope,side:scope==='own'?side:side==='player'?'opponent':'player',label:slot}));
          let choices,count=2;if(op==='empyreanMarkers'){
            const payments=[];if(own.damage.length>own.damageDown.size)payments.push({label:'カウンターブラスト1',action:'cb'});if(own.hand.length)payments.push({label:'手札をソウルに置く',action:'hand'});const payment=await pick('支払うコスト',payments);if(!payment)return false;
            if(payment.action==='cb'){if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;}else{const chosen=await pick('ソウルに置く手札',zoneOptions('hand'));if(!chosen)return false;moveCard('hand',chosen,'soul');if(name(chosen.id).includes('レヴィドラス')&&Number(card(chosen.id).grade)>=3)count=3;}choices=scopes.flatMap(markerChoice);
          }
          const selected=[];for(let i=0;i<count;i++){const chosen=await pick('無限鱗粉マーカーを置くサークル',op==='leviMarkers'?markerChoice(scopes[i]):choices.filter(o=>!selected.includes(o)));if(!chosen)return false;selected.push(chosen);const markers=map[chosen.scope];markers[chosen.slot]=(markers[chosen.slot]||0)+1;}return true;
        }
        case 'leviMarkerPower':{
          const slot=rule.event==='unitBoost'?rule.boostSlot:rule.attackerSlot,scope=rule.attackerSide===side?'own':'enemy',who=scope==='own'?own:enemy;
          const chosen=await pick('マーカーのあるユニットのパワー',[{label:'+10000',amount:10000},{label:'-10000',amount:-10000}],true);if(!chosen)return true;
          (who.skillModifiers??={})[slot]??=[];who.skillModifiers[slot].push({power:chosen.amount,duration:'battle',owner:side,sourceId:rule.id,sourceSlot:rule.slot});
          if(scope==='enemy'&&chosen.amount<0){own.infiniteMarkers.enemy[slot]--;return draw(1);}return true;
        }
        case 'foxilBoost':{
          add(rule.slot,{power:2000,duration:'battle'});if(own.damage.length===own.damageDown.size)return true;const yes=await pick('CB1で後列リアガードを強化する',[{label:'支払う',action:true},{label:'支払わない'}],true);if(!yes?.action)return true;if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;
          const chosen=await pick('後列のリアガード',rear.filter(slot=>slot.startsWith('back')&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)add(chosen.slot,{power:10000,rearAttack:true,duration:'turn'});return true;
        }
        case 'leviKnowledge':{
          const chosen=await pick('ドロップからコールするカード',zoneOptions('drop',id=>unit(id)&&Number(card(id).grade)<=ctx.grade(own,'vanguard')));if(!chosen)return true;if(!await callCard('drop',chosen.index))return false;const slot=entries.at(-1).slot;add(slot,{power:infiniteColumn(own,slot)*5000,duration:'turn'});return true;
        }
        case 'markyDraw':{
          const available=[];if(own.damage.length>own.damageDown.size)available.push({label:'カウンターブラスト1',action:'cb'});if(infiniteCount(own,'own')+infiniteCount(own,'enemy'))available.push({label:'無限鱗粉マーカーを1つ除外',action:'marker'});const selected=await pick('コストを選ぶ',available);if(!selected)return false;
          if(selected.action==='cb'){if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;}else{const chosen=await pick('除外するマーカー',['own','enemy'].flatMap(scope=>rear.filter(slot=>own.infiniteMarkers?.[scope]?.[slot]>0).map(slot=>({slot,scope,side:scope==='own'?side:side==='player'?'opponent':'player',label:slot}))));if(!chosen)return false;own.infiniteMarkers[chosen.scope][chosen.slot]--;}
          return draw(1)&&steps([{op:'unitPower',target:'rear',amount:5000}]);
        }
        case 'shannetteAttack':{
          const chosen=await pick('退却させる他のリアガード',rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(!chosen)return false;retire(own,[chosen.slot],'drop',undefined,'cost');add(rule.slot,{power:10000,duration:'battle'});battleEndSteps.push({op:'retireSelfCost'},{op:'draw',count:1});return true;
        }
        case 'panzerMarkers':add(rule.slot,{power:5000,duration:'turn'});return !(own.infiniteMarkers?.own?.[columnMate[rule.slot]]>0)||steps([{op:'unitPower',target:'rear',other:true,amount:5000}]);
        case 'krysrainMain':{
          const cadenza=rule.text.includes('このユニットを手札に戻してよい'),selected=[];
          let distinct=distinctUnits(own,(id)=>ctx.names(id));
          if(cadenza){const pool=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)).map(([slot,id])=>option(id,null,'field',{slot}));while(selected.length<pool.length){const chosen=await pick('能力で選ぶユニット',pool.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);(own.selectedByVanguard??={})[chosen.slot]={turn:state.turnNumber,sourceId:rule.id};}const used=new Set();let valid=true;for(const chosen of selected){const list=ctx.names(chosen.id);if(list.some(n=>used.has(n)))valid=false;list.forEach(n=>used.add(n));}distinct=valid?selected.length:0;}
          const actions=[{label:'1枚引き、エネルギーチャージ3',action:'draw'},{label:'ユニット1枚のパワー+15000',action:'power'},{label:'ヴァンガードのクリティカル+1',action:'critical'}];if(cadenza)actions.push({label:'リアガードにターン終了時の手札戻しを与える',action:'return'});
          const count=distinct>=5?actions.length:distinct>=4?2:1;
          for(let i=0;i<count;i++){
            const chosen=await pick('行う効果',actions.filter(o=>!o.used));if(!chosen)return false;chosen.used=true;
            if(chosen.action==='draw'){if(!draw(1))return false;own.energy=Math.min(10,own.energy+3);}
            if(chosen.action==='power'){const target=await pick('パワーを上げるユニット',Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)).map(([slot,id])=>option(id,null,'field',{slot})));if(!target)return false;(own.selectedByVanguard??={})[target.slot]={turn:state.turnNumber,sourceId:rule.id};add(target.slot,{power:15000,duration:'turn'});powerEvents.push({side,slot:target.slot,id:target.id,sourceId:rule.id,sourceSlot:rule.slot});}
            if(chosen.action==='critical')add('vanguard',{critical:1,duration:'turn'});
            if(chosen.action==='return'){const target=await pick('終了時に手札へ戻せるリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(target){(own.selectedByVanguard??={})[target.slot]={turn:state.turnNumber,sourceId:rule.id};add(target.slot,{krysrainReturn:true,duration:'turn'});}}
          }return true;
        }
        case 'krysrainDivine':{
          const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));const selected=[];
          if(rule.text.includes('望む枚数選び')){while(selected.length<choices.length){const chosen=await pick('手札に戻すリアガード',choices.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);}}else selected.push(...choices);
          retire(own,selected.map(o=>o.slot),'hand',undefined,'cost');const chosen=await pick('手札からコールするユニット',zoneOptions('hand',unit),true);if(!chosen)return true;
          if(!await callCard('hand',chosen.index))return false;const slot=entries.at(-1).slot;
          add(slot,{power:ctx.draftPower('vanguard')-ctx.draftPower(slot),critical:ctx.draftCritical('vanguard')-ctx.draftCritical(slot),duration:'turn'});return true;
        }
        case 'agnesCall':return selectCards({sources:['deck'],look:5,filter:{type:'unit',noSameBoard:true},count:1,optional:true,to:'call',shuffle:true});
        case 'yuikaPower':add(rule.slot,{power:5000,duration:'turn'});return true;
        case 'yuikaReturn':if(own.field[rule.attackerSlot]===rule.attackerId&&rear.includes(rule.attackerSlot))retire(own,[rule.attackerSlot],'hand');return true;
        case 'raumGuard':add('vanguard',{guardDistinctGrades:3,duration:'battle'});return true;
        case 'shiyaTop':{
          if(!own.deck.length)return false;
          const id=own.deck[0],options=[{label:'手札に加える',zone:'hand'}];
          if(unit(id)&&circles().some(o=>!own.field[o.slot]))options.unshift({label:'空いているサークルにコール',zone:'field'});
          const chosen=await pick('山札の上のカード',options.map(o=>({id,...o,context:o.label})));
          if(!chosen)return false;
          if(chosen.zone==='field')return callCard('deck',0,false,null,false,true);
          moveCard('deck',option(id,0,'deck'),'hand');
          const discard=await pick('手札から捨てるカード',zoneOptions('hand'));
          if(discard)moveCard('hand',discard,'drop');
          return true;
        }
        case 'rochelleStand':{
          if(own.rearAbilityStoodTurn===state.turnNumber)return true;const chosen=await pick('選ばれているリアガードをスタンドする',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&own.selectedByVanguard?.[slot]?.turn===state.turnNumber&&name(own.selectedByVanguard[slot].sourceId).includes('クリスレイン')).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)stand(chosen.slot);return true;
        }
        case 'armelCall':return selectCards({sources:['drop'],filter:{type:'unit',grade:1,noSentinel:true,noSameRear:true},count:1,to:'call'});
        case 'fransettePower':add('vanguard',{power:10000,duration:'turn'});return true;
        case 'fransetteAttack':{
          const count=distinctUnits(own,id=>ctx.names(id));if(count>=3)add(rule.slot,{power:5000,duration:'turn'});if(count>=4)battleEndSteps.push({op:'fransetteReturn'});return true;
        }
        case 'fransetteReturn':{const chosen=await pick('手札に戻す他のリアガード',rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})),true);if(chosen)retire(own,[chosen.slot],'hand');return true;}
        case 'krysrainReturn':retire(own,[rule.slot],'hand');return true;
        case 'tormanaCall':{
          const chosen=[];for(let i=0;i<2;i++){const selected=await pick('ソウルブラストする別名のカード',zoneOptions('soul',id=>!chosen.some(o=>name(o.id)===name(id))));if(!selected)return false;chosen.push(selected);}
          for(const selected of [...chosen].sort((a,b)=>b.index-a.index))moveCard('soul',selected,'drop');return selectCards({sources:['deck'],filter:{type:'unit',grade:1,noSentinel:true,noSameRear:true},count:1,optional:true,to:'call',shuffle:true,reveal:true,bonusCalled:5000});
        }
        case 'avellajennaPower':add(rule.slot,{power:10000,duration:'battle'});return true;
        case 'ultiniasCall':return callCard('drop',rule.sourceIndex);
        case 'handGaugeCost':{const chosen=await pick('時刻印ゲージに置く手札',zoneOptions('hand'));if(!chosen)return false;moveCard('hand',chosen,'gauge');return true;}
        case 'tigratToken':{
          const chosen=await pick('ライドデッキのリィエルを公開する',zoneOptions('rideDeck',id=>name(id).includes('リィエル')&&Number(card(id).grade)===3));if(!chosen)return false;motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});return steps([{op:'placeOrderToken',name:'時辰儀・宿命之翼'}]);
        }
        case 'gaugePlayedOrder':own.gauge.push(rule.id);motions.push({side,id:rule.id,from:rule.sourceZone,index:rule.normalIndex,to:'gauge',pileIndex:own.gauge.length-1});return true;
        case 'delightSchedule':(own.delayedOrders??=[]).push({id:rule.id,turn:state.turnNumber});return true;
        case 'delightRecover':{
          const chosen=await pick('手札に戻す麗魔館の饗応',zoneOptions('drop',id=>name(id)===name(rule.id)));if(chosen)moveCard('drop',chosen,'hand');own.delayedOrders.splice(rule.delayedIndex,1);return true;
        }
        case 'gaugeUnitCall':{
          const chosen=await pick('ドロップから時刻印ゲージに置くカード',zoneOptions('drop'));if(!chosen)return true;moveCard('drop',chosen,'gauge');if(own.gauge[rule.sourceIndex]!==rule.id)return false;return callCard('gauge',rule.sourceIndex);
        }
        case 'jimryBoost':add(rule.slot,{power:2000,duration:'battle'});battleEndSteps.push({op:'retireSelfCost'},{op:'jimryCharge'});return true;
        case 'jimryCharge':{const chosen=await pick('チャージするリソース',[{label:'カウンターチャージ1',op:'cc',count:1},{label:'エネルギーチャージ3',op:'ec',count:3}]);return !!chosen&&steps([chosen]);}
        case 'lesterSearch':{
          const chosen=await pick('山札からドロップに置くオーダー',zoneOptions('deck',id=>metadata.isOrderCardType(card(id).cardType)&&!String(card(id).effect).includes('レガリスピース')),true);if(chosen){moveCard('deck',chosen,'drop');(own.dropOrderGrants??={})[chosen.id]=state.turnNumber;}shuffleDeck();return true;
        }
        case 'animusCopy':{
          const pool=['soul','drop'].flatMap(zone=>zoneOptions(zone,id=>Number(card(id).grade)===3&&(name(id).includes('オディウム')||name(id).includes('アモルタ'))));const chosen=await pick('カード名と能力を得るカード',pool);if(chosen)own.copiedVanguardId=chosen.id;
          const top=await pick('山札上5枚から1枚まで選ぶ',zoneOptions('deck',()=>true,5),true);if(top){const zones=[{label:'時刻印ゲージ',zone:'gauge'}];if(ctx.canBind(top.id))zones.unshift({label:'バインド',zone:'bind'});const dest=await pick('選んだカードを置く場所',zones);if(!dest)return false;moveCard('deck',top,dest.zone);const remove=await pick('ドロップに置くカード',zoneOptions(dest.zone));if(remove)moveCard(dest.zone,remove,'drop');}shuffleDeck();return true;
        }
        case 'animusGrant':add('vanguard',{animusGrant:true,duration:'turn'});return true;
        case 'animusStand':{
          const chosen=await pick('スタンドするリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)stand(chosen.slot);return true;
        }
        case 'ultSearch':{own.ultSearchedTurn=state.turnNumber;return selectCards({sources:['deck'],look:5,filter:{grade:3,noRegalis:true},count:1,optional:true,to:'hand',reveal:true,shuffle:true});}
        case 'ultAttack':{
          const amount=ctx.grade(enemy,'vanguard')>=3?10000:5000;add(rule.slot,{power:amount,duration:'turn'});
          if(amount===10000){const chosen=await pick('ドロップのノーマルユニット',zoneOptions('drop',id=>card(id).cardType==='ノーマルユニット'&&!sentinel(card(id))),true);if(chosen){const dest=await pick('置く場所',[{label:'山札の下',zone:'deck'},{label:'ソウル',zone:'soul'}]);if(!dest)return false;if(dest.zone==='deck')returnToBottom('drop',[chosen]);else moveCard('drop',chosen,'soul');}}return true;
        }
        case 'ultiniasAttack':{const amount=ctx.grade(enemy,'vanguard')>=3?10000:5000;add(rule.slot,{power:amount+(amount===10000&&own.divineUsedTurn===state.turnNumber?5000:0),duration:'battle'});return true;}
        case 'elgeniaRecycle':{
          const pool=zoneOptions('drop',id=>card(id).cardType==='ノーマルユニット'),selected=[];
          while(selected.length<pool.length){const chosen=await pick('山札の下に置くノーマルユニット（順番）',pool.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);}
          returnToBottom('drop',selected);return selected.length<3||draw(1);
        }
        case 'adolphasDiscard':{
          const normalUnits=zoneOptions('hand',id=>card(id).cardType==='ノーマルユニット');
          if(normalUnits.length){
            const choices=normalUnits.map(option=>({...option,required:true}));
            choices.push({done:true,required:true,label:'代わりに手札から2枚捨てる'});
            const chosen=await pick('2枚引いたあとの手札から、捨てるノーマルユニットを1枚選ぶ',choices);
            if(!chosen)return false;
            if(!chosen.done){moveCard('hand',chosen,'drop');return true;}
          }
          for(let i=0;i<2&&own.hand.length;i++){
            const choices=zoneOptions('hand').map(option=>({...option,required:true}));
            const chosen=await pick('捨てる手札を選ぶ（'+(i+1)+'/2）',choices);
            if(!chosen)return false;
            moveCard('hand',chosen,'drop');
          }
          return true;
        }
        case 'surgesAttack':{
          if(own.deck.length){const chosen=await pick('山札の上のカードを置く場所',[{id:own.deck[0],label:'山札の上',zone:'deck'},{id:own.deck[0],label:'ソウル',zone:'soul'}]);if(!chosen)return false;if(chosen.zone==='soul')moveCard('deck',option(own.deck[0],0,'deck'),'soul');else recordDeckPlacement('top');}
          if(own.damage.length===own.damageDown.size)return true;const cost=await pick('カウンターブラスト1を支払う',[{label:'支払う',action:true},{label:'支払わない'}],true);if(!cost?.action)return true;
          if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;const power=ctx.enemyPower('vanguard');if(power>=14000)add(rule.slot,{power,duration:'battle'});
          const over=await pick('除外するオーバートリガー',zoneOptions('drop',id=>card(id).triggerType==='オーバー'),true);if(over){moveCard('drop',over,'removed');const target=await pick('前列の他のユニット', ['vanguard','frontLeft','frontRight'].filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(target)add(target.slot,{power:15000,duration:'turn'});}return true;
        }
        case 'spiralPeek':{
          const chosen=await pick('手札に加えるカード',zoneOptions('deck',()=>true,2));if(!chosen)return true;const remaining=own.deck.length>=2;moveCard('deck',chosen,'hand');
          if(remaining){const dest=await pick('残りのカードを置く場所',[{label:'山札の上',top:true},{label:'山札の下',top:false}]);if(!dest)return false;placeDeckTopCard(dest.top?'top':'bottom');}return true;
        }
        case 'draconisBind':{
          const filter=id=>card(id).cardType==='ノーマルユニット'&&ctx.canBind(id);
          const chosen=await pick('バインドするノーマルユニット',[...zoneOptions('drop',filter),...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&filter(own.field[slot])).map(slot=>option(own.field[slot],null,'field',{slot}))]);if(!chosen)return false;
          if(chosen.zone==='drop')moveCard('drop',chosen,'bind');else retire(own,[chosen.slot],'bind',undefined,'cost');const discard=await pick('手札から捨てるカード',zoneOptions('hand'));if(discard)moveCard('hand',discard,'drop');add('vanguard',{drive:1,duration:'turn'});return true;
        }
        case 'draconisCall':{
          const chosen=await pick('バインドするリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&ctx.canBind(own.field[slot])).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)retire(own,[chosen.slot],'bind');
          const pool=own.bind.filter((id,index)=>!own.bindDown?.has(index)).map(id=>({name:card(id).name,type:'unit'}));return selectCards({sources:['deck'],filter:{any:pool},count:1,optional:true,to:'call',shuffle:true});
        }
        case 'draconisRide':{
          const pool=['soul','drop'].flatMap(zone=>zoneOptions(zone,id=>name(id).includes('リィエル')&&Number(card(id).grade)>=3));const chosen=await pick('スタンドでライドするカード',pool,true);if(!chosen)return true;rideBySkill(chosen.zone,chosen);add('vanguard',{driveBase:1,duration:'turn'});return true;
        }
        case 'almouveAura':own.rearFrontAura=(own.rearFrontAura||0)+5000;return true;
        case 'servantReturn':if(!await callCard('bind',rule.sourceIndex,false,'back'))return false;add(entries.at(-1).slot,{bindEnd:true,duration:'turn'});return true;
        case 'bindEnd':if(own.field[rule.slot]===rule.id)retire(own,[rule.slot],'bind');return true;
        case 'rishiaSoul':{
          const selected=[];for(let i=0;i<rear.length;i++){const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!selected.includes(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));if(!choices.length)break;const chosen=await pick('ソウルに置くリアガード（2枚以上）',choices,i>=2);if(!chosen){if(i<2)return false;break;}selected.push(chosen.slot);}
          if(selected.length<2)return false;retire(own,selected,'soul',undefined,'cost');add('vanguard',{power:selected.length*5000,drive:1,duration:'turn'});return true;
        }
        case 'rishiaDivine':stand('vanguard');add('vanguard',{drive:-2,duration:'turn'});own.rishiaDivineUsed=true;return true;
        case 'vireaSoul':{
          if(!draw(1))return false;const options=[...zoneOptions('hand'),...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}))];
          const chosen=await pick('ソウルに置くカード',options);if(!chosen)return false;if(chosen.zone==='hand')moveCard('hand',chosen,'soul');else retire(own,[chosen.slot],'soul');add('vanguard',{power:5000,duration:'turn'});return true;
        }
        case 'rishiaSoulPower':add('vanguard',{power:5000,duration:'turn'});return true;
        case 'elverinaStand':stand(rule.slot);if(ctx.grade(enemy,'vanguard')>=3)add(rule.slot,{power:10000,duration:'turn'});return true;
        case 'grantedFrontPower':add('vanguard',{grantedFrontPower:5000,duration:'turn'});return true;
        case 'baratialCharge':if(!draw(1))return false;return own.counterChargeTurn===state.turnNumber||steps([{op:'cc',count:1}]);
        case 'almeriaStand':{
          const chosen=await pick('スタンドする後列のリアガード',rear.filter(slot=>slot.startsWith('back')&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)stand(chosen.slot);return true;
        }
        case 'nerineaSearch':{
          const chosen=await pick('ソウルから手札に加えるカード',zoneOptions('soul',id=>name(id)!==name(rule.id)&&Number(card(id).grade)<=2&&card(id).cardType==='ノーマルユニット'&&!sentinel(card(id))));if(chosen)moveCard('soul',chosen,'hand');return steps([{op:'optionalSteps',steps:[{op:'sc',count:1}]}]);
        }
        case 'aldenCall':return selectCards({sources:['hand'],filter:{type:'unit'},count:1,optional:true,to:'call',returnReplaced:true,bonusCalled:10000,protectRetire:true,bonusDuration:'enemyEnd'});
        case 'aldenDivine':return selectCards({sources:['deck'],look:7,filter:{type:'unit'},count:2,optional:true,to:'call',shuffle:true,returnReplaced:true,protectRetire:true,bonusDuration:'enemyEnd'});
        case 'aldenGrant':add('vanguard',{aldenGrant:true,duration:'turn'});return true;
        case 'aldenGrantedCall':return selectCards({sources:['hand'],filter:{type:'unit'},count:1,optional:true,to:'call',returnReplaced:true});
        case 'racioneReplace':{
          add(rule.slot,{power:10000,duration:'turn'});
          if(ctx.grade(enemy,'vanguard')<3||!own.soul.length)return true;
          const yes=await pick('ソウルブラスト1でリアガードをスタンドする',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(!yes?.action)return true;
          if(!await steps([{op:'cost',zone:'soul',count:1}]))return false;
          const chosen=await pick('スタンドするリアガード',rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(chosen)stand(chosen.slot);return true;
        }
        case 'lightPower':{
          const otherSlot=({frontLeft:'backLeft',backLeft:'frontLeft',frontRight:'backRight',backRight:'frontRight'})[rule.slot];if(!otherSlot||!own.field[otherSlot]||own.locked.has(otherSlot))return false;
          retire(own,[otherSlot],'soul',undefined,'cost');const chosen=await pick('パワーを上げるオールデン',Object.entries(own.field).filter(([slot,id])=>!own.locked.has(slot)&&name(id).includes('オールデン')).map(([slot,id])=>option(id,null,'field',{slot})));if(chosen)add(chosen.slot,{power:10000,duration:'turn'});return true;
        }
        case 'elmacPower':add(rule.slot,{power:own.abilityCalled?.[rule.slot]?.turn===state.turnNumber?15000:5000,duration:'turn'});return true;
        case 'inbaldioMain':{
          await chooseSelfModGauge();
          if(!await selectCards({sources:['deck'],look:5,filter:{type:'unit',maxGrade:3},count:1,optional:true,to:'call',shuffle:true}))return false;
          add('vanguard',{gaugeFrontAura:true,duration:'turn'});return true;
        }
        case 'evoliaGauge':{
          if(own.deck.length && await pick('山札の上から自己改修ゲージを置きますか？', [{label:'置く'}], true, '置かない'))draw(1,'gauge');
          const chosen=await pick('自己改修ゲージから手札に加えるカード',zoneOptions('gauge'),true);if(chosen)moveCard('gauge',chosen,'hand');return true;
        }
        case 'systemCode':{
          const chosen=await pick('ライドデッキのインバルディオを公開する',zoneOptions('rideDeck',id=>name(id).includes('インバルディオ')&&Number(card(id).grade)===3));if(!chosen)return false;
          motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});return steps([{op:'placeOrderToken',name:'SYSTEM CODEX-ceed'}]);
        }
        case 'systemDamage':{
          await chooseSelfModGauge();
          if(own.gauge.length>=4||rule.damageId&&card(rule.damageId).cardType!=='トリガーユニット')add('vanguard',{power:5000,duration:'turn'});return true;
        }
        case 'vinstarDrive':add(rule.slot,{rearDrive:true,drive:-1,duration:'battle'});battleEndSteps.push({op:'vinstarBind'});return true;
        case 'vinstarBind':if(own.field[rule.slot]===rule.id)retire(own,[rule.slot],'bind');return true;
        case 'ladySearch':case 'morphoSearch':{
          const allowSet=own.drop.some(id=>card(id).cardType==='ブリッツオーダー');
          const chosen=await pick('山札からオーダーを探す',zoneOptions('deck',id=>Number(card(id).grade)>=2&&!String(card(id).effect).includes('レガリスピース')&&(card(id).cardType==='ブリッツオーダー'||allowSet&&card(id).cardType===(op==='ladySearch'?'セットオーダー':'ノーマルオーダー'))),true);
          if(chosen)moveCard('deck',chosen,'hand',true);shuffleDeck();return true;
        }
        case 'spacewalkRetire':{
          const chosen=await pick('退却させるグレード1以下のリアガード',rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)&&ctx.grade(enemy,slot)<=1).map(slot=>option(enemy.field[slot],null,'field',{side:side==='player'?'opponent':'player',slot})));if(chosen)retire(enemy,[chosen.slot]);return true;
        }
        case 'meteorGuard':{
          const pool=zoneOptions('drop',id=>unit(id)&&Number(card(id).grade)>=2),selected=[];
          for(let i=0;i<2;i++){const chosen=await pick('ガーディアンにコールするカード',pool.filter(o=>!selected.some(c=>name(c.id)===name(o.id))),true);if(!chosen)break;selected.push(chosen);}
          for(const chosen of [...selected].sort((a,b)=>b.index-a.index))takeFrom('drop',chosen.index);
          for(const chosen of selected){guardianCalls.push({side,id:chosen.id,source:'drop',rideOrigin:chosen.originated});motions.push({side,id:chosen.id,from:'drop',to:'guardian',index:chosen.index});}return true;
        }
        case 'algrProducts':{
          const choices=zoneOptions('hand',id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('プロダクト')),selected=[];
          for(let i=0;i<Math.min(3,choices.length);i++){const choice=await pick('公開してオーダーゾーンに置くプロダクト',choices.filter(o=>!selected.includes(o)),i>0);if(!choice){if(!i)return false;break;}selected.push(choice);}
          if(!selected.length)return false;
          for(const choice of [...selected].sort((a,b)=>b.index-a.index))takeFrom('hand',choice.index);
          for(const choice of selected){own.order.push({cardId:choice.id,rested:false});motions.push({side,id:choice.id,from:'hand',index:choice.index,to:'order',orderIndex:own.order.length-1,reveal:true});}
          if(selected.length>=2)add(rule.slot,{power:5000,duration:'turn'});return draw(1);
        }
        case 'zolgaFusionCall':{
          const count=own.bind.filter((id,index)=>!own.bindDown?.has(index)&&metadata.isKakugetsuOrder(card(id))).length;
          return selectCards({sources:['drop'],filter:{race:'ゲノムゲル'},count,optional:true,to:'call'});
        }
        case 'zolgaFusion':{
          const token=slot=>card(own.field[slot]).cardType==='トークン'&&name(own.field[slot]).includes('魔獣合成体ユーバーメンシュ');
          const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&ctx.hasRace(own.field[slot],'ゲノムゲル')).map(slot=>option(own.field[slot],null,'field',{slot}));
          const fused=[];
          while(fused.length<choices.length){const chosen=await pick('魔獣合成する別名のリアガード',choices.filter(o=>!fused.some(c=>name(c.id)===name(o.id))),true);if(!chosen)break;fused.push(chosen);}
          if(fused.length<2)return true;
          const chosen=await pick('魔獣合成体トークン',rear.filter(slot=>!own.locked.has(slot)&&token(slot)).map(slot=>option(own.field[slot],null,'field',{slot})));if(!chosen)return true;
          let slot=chosen.slot;
          const stack=(own.fusedUnits??={})[slot]??=[];
          for(const item of fused){
            if(ctx.takeRideOrigin(own,'field',item.slot))((own.fusedRideOrigins??={})[slot]??=new Set()).add(stack.length);
            stack.push(item.id);
            ctx.resetSlot(own,item.slot);delete own.field[item.slot];own.rested.delete(item.slot);delete own.turnPower[item.slot];delete own.critical[item.slot];
            motions.push({side,id:item.id,from:item.slot,to:slot});
          }
          const count=own.bind.filter((id,index)=>!own.bindDown?.has(index)&&metadata.isKakugetsuOrder(card(id))).length;
          if(count){const power=count>=3?10000:5000;add(rule.slot,{power,duration:'turn'});add(slot,{power,duration:'turn'});}
          if(!own.skillModifiers?.[slot]?.some(m=>m.fusionStood)){
            stand(slot);add(slot,{fusionStood:true,duration:'turn'});
            const front=slot==='backLeft'?'frontLeft':slot==='backRight'?'frontRight':null;
            if(front&&!own.field[front]&&!own.locked.has(front)){const move=await pick('同じ縦列の前列に移動する',[{slot:front,label:'前列に移動する'}],true);if(move){ctx.swapRear(own,slot,front);motions.push({side,id:chosen.id,from:slot,to:front});slot=front;}}
          }
          for(const item of fused){for(const program of ctx.programs(card(item.id).effect).filter(p=>p.ok&&p.event==='fused')){
            const effect=program.steps[0].op;
            if(effect==='fusionCritical')add(slot,{critical:1,duration:'turn'});
            if(effect==='fusionPower')add(slot,{power:10000,duration:'turn'});
            if(effect==='fusionDraw'){if(!draw(1)||!await steps([{op:'optionalSteps',steps:[{op:'cost',zone:'damage',count:1},{op:'draw',count:1}]}]))return false;}
          }}return true;
        }
        case 'blackTears':{
          const pool=zoneOptions('deck',()=>true,7).map(o=>({...o,disabled:sentinel(card(o.id))})),chosen=[];
          for(let i=0;i<2;i++){const item=await pick('山札から公開するカード',pool.filter(o=>!chosen.includes(o)),true);if(!item)break;chosen.push(item);}
          const hand=chosen.length?await pick('公開したカードから手札に加える',chosen):null;if(chosen.length&&!hand)return false;
          for(const item of [...chosen].sort((a,b)=>b.index-a.index))moveCard('deck',item,item===hand?'hand':'drop',true);
          if(chosen.length<2){const order=await pick('山札から捨てる赫月カード',zoneOptions('deck',id=>metadata.isKakugetsuOrder(card(id))),true);if(order)moveCard('deck',order,'drop');}shuffleDeck();return true;
        }
        case 'researchLab':{
          const chosen=await pick('ライドデッキから公開するゾルガ',zoneOptions('rideDeck',id=>name(id).includes('ゾルガ')&&Number(card(id).grade)===3));if(!chosen)return false;
          motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});return steps([{op:'placeOrderToken',name:'リグレイン生命創成研究所'}]);
        }
        case 'skullCall':{
          if(!await callCard('drop',rule.sourceIndex))return false;const called=entries.at(-1).slot;
          if(name(own.field.vanguard).includes('ゾルガ')&&ctx.grade(own,'vanguard')>=3)add(called,{power:5000,duration:'turn'});return true;
        }
        case 'researchHendrina':{
          if(own.hand[rule.sourceIndex]!==rule.id)return false;takeFrom('hand',rule.sourceIndex);own.order.push({cardId:rule.id,rested:false});motions.push({side,id:rule.id,from:'hand',to:'order',index:rule.sourceIndex,orderIndex:own.order.length-1});return draw(1);
        }
        case 'vanguardDrive3':add('vanguard',{driveBase:3,duration:'turn'});return true;
        case 'brajedDamage':{
          if(!own.deck.length)return false;
          const id=own.deck.shift(),pileIndex=own.damage.length;
          own.damageDown.add(pileIndex);
          own.damage.push(id);
          motions.push({side,id,from:'deck',to:'damage',faceDown:true,pileIndex});
          own.damageRecoverEnd=(own.damageRecoverEnd||0)+1;
          return true;
        }
        case 'brajedRecover':{
          const chosen=await pick('ダメージから手札に加えるカード',zoneOptions('damage'));
          if(chosen)moveCard('damage',chosen,'hand');
          own.damageRecoverEnd=Math.max(0,own.damageRecoverEnd-1);return true;
        }
        case 'latifaPower':{
          const slots=rule.slot.endsWith('Left')?['frontRight','backRight']:rule.slot.endsWith('Right')?['frontLeft','backLeft']:['backCenter'];
          add(rule.slot,{power:slots.filter(slot=>!enemy.field[slot]).length*5000,duration:'battle'});return true;
        }
        case 'outburstSearch':{
          const chosen=await pick('ライドデッキのアルファルドを公開する（任意）',zoneOptions('rideDeck',id=>name(id).includes('アルファルド')&&Number(card(id).grade)===3),true);
          if(chosen)motions.push({side,id:chosen.id,from:'rideDeck',to:'rideDeck',reveal:true});
          if(!chosen&&!(name(own.field.vanguard).includes('アルファルド')&&ctx.grade(own,'vanguard')>=3))return false;
          if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;
          const found=await topSearch(id=>name(id).includes('アルファルド')&&Number(card(id).grade)>=3||metadata.isKakugetsuOrder(card(id)),7);
          return found||steps([{op:'optionalSteps',steps:[{op:'sc',count:2}]}]);
        }
        case 'outburstPower':add(rule.slot,{power:5000,duration:'battle'});return true;
        case 'vitaCall':{
          const start=entries.length;
          if(!await steps([{op:'call',source:'ドロップ',count:2,optional:true,distinctGrade:true,totalDamage:true}]))return false;
          const cost=await pick('追加コスト：レザエルをソウルに置く（任意）',zoneOptions('hand',id=>name(id).includes('レザエル')&&Number(card(id).grade)>=3),true);
          if(cost){moveCard('hand',cost,'soul');const choices=circles().length?zoneOptions('drop',id=>unit(id)&&Number(card(id).grade)<=3):[];const chosen=await pick('追加コール',choices);if(choices.length&&(!chosen||!await callCard('drop',chosen.index)))return false;}
          if(ctx.grade(enemy,'vanguard')>=3)for(const [slot,id] of new Map(entries.slice(start).map(entry=>[entry.slot,entry.id])))if(own.field[slot]===id)add(slot,{power:5000,duration:'turn'});return true;
        }
        case 'amortaCall':{
          const options=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&ctx.canBind(own.field[slot])).map(slot=>option(own.field[slot],null,'field',{slot}));
          const target=await pick('バインドするリアガード',options);if(options.length&&!target)return false;
          if(!target)return true;
          retire(own,[target.slot],'bind');
          const chosen=await pick('同名のカードを山札から探す',zoneOptions('deck',id=>name(id)===name(target.id)&&unit(id)),true);
          if(chosen&&!await callCard('deck',chosen.index))return false;shuffleDeck();return true;
        }
        case 'amortaGuard':{
          const selected=[];
          for(let i=0;i<2;i++){
            const choice=await pick('山札の下に置くバインドカード '+(i+1)+'/2',zoneOptions('bind',()=>true,Infinity,true).filter(o=>!selected.some(item=>item.index===o.index)));
            if(!choice)return false;
            selected.push(choice);
          }
          returnToBottom('bind',selected);
          const choices=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)&&name(id).includes('運命者')).map(([slot,id])=>option(id,null,'field',{slot,preferred:slot===rule.targetSlot,required:true}));
          if(choices.length){const chosen=await pick('ヒットされない運命者を選ぶ',choices);if(!chosen)return false;add(chosen.slot,{preventHit:true,duration:'battle'});}return true;
        }
        case 'amortaRide':{
          const chosen=await pick('同名のカードにライドする',zoneOptions('drop',id=>ctx.names(rule.id).includes(name(id))),true);
          if(!chosen)return false;
          return rideBySkill('drop',chosen,{drive:-1});
        }
        case 'catelsPower':return steps([{op:'unitPower',amount:ctx.calledByVanguard(own,rule.slot)?10000:5000}]);
        case 'gabeDrive':{
          add(rule.slot,{power:5000,duration:'battle'});
          const source=own.abilityCalled?.[rule.slot];
          if(!source||source.turn!==state.turnNumber||!source.vanguard||!name(source.sourceId).includes('運命者')||own.rearDriveCheckedTurn===state.turnNumber||own.damage.length===own.damageDown.size)return true;
          const yes=await pick('CB1でドライブチェックを行う',[{label:'使う',action:true},{label:'使わない',action:false}],true);
          if(yes?.action){if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;add(rule.slot,{power:5000,drive:-1,rearDrive:true,duration:'battle'});}return true;
        }
        case 'recoverDiscard':{
          const discarded=rule.discard;
          if(!discarded||own.drop[discarded.index]!==discarded.id)return false;
          let index=discarded.index;
          if(rule.sourceZone==='drop'){
            if(own.drop[rule.sourceIndex]!==rule.id||rule.sourceIndex===index)return false;
            moveCard('drop',{id:rule.id,index:rule.sourceIndex},'removed');if(rule.sourceIndex<index)index--;
          }else{if(own.field[rule.slot]!==rule.id)return false;retire(own,[rule.slot],'removed',undefined,'cost');}
          moveCard('drop',{id:discarded.id,index},'hand');return true;
        }
        case 'shuuraGrant':{
          add(rule.slot,{power:5000,duration:'battle'});
          const chosen=await pick('退却した時に手札へ戻すリアガード',rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)&&name(own.field[slot])!==name(rule.id)).map(slot=>option(own.field[slot],null,'field',{slot})),true);
          if(chosen)add(chosen.slot,{recoverWhenRetired:true,duration:'turn'});return true;
        }
        case 'shuuraRecall':if(!await callCard('drop',rule.sourceIndex))return false;add(entries.at(-1).slot,{power:10000,duration:'turn'});return true;
        case 'vargaVanguardPower':add('vanguard',{power:5000,duration:'turn'});return true;
        case 'vargaRecover':return steps([{op:'moveSource',to:'hand'}]);
        case 'stormRecall':{
          if(!await callCard('drop',rule.sourceIndex,true,'back',true))return true;
          if(own.release?.vanguard&&own.soul.length){const yes=await pick('SB1でスタンドさせる',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(yes?.action){if(!await steps([{op:'cost',zone:'soul',count:1}]))return false;stand(entries.at(-1).slot);}}return true;
        }
        case 'midhatDraw':case 'rokuseiDraw':return steps([{op:'selfCost',to:'drop'},{op:'draw',count:1}]);
        case 'passGrant':if(rule.attackerSlot&&own.field[rule.attackerSlot])add(rule.attackerSlot,{hitRetire:true,duration:'turn'});return true;
        case 'zalvaStood':{
          add(rule.slot,{power:5000,duration:'turn'});
          if(ctx.uniqueRow(own,rule.slot)&&own.divineUsed&&own.energy>=3){const yes=await pick('EB3でクリティカルを2にする',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(yes?.action){if(!await steps([{op:'cost',zone:'energy',count:3}]))return false;add(rule.slot,{critical:2-ctx.critical(own,rule.slot),duration:'turn'});}}return true;
        }
        case 'phantomGabeCall':{
          const selected=[];
          for(let i=0;i<2;i++){
            const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!selected.includes(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
            const choice=await pick('ソウルに置くリアガード '+(i+1)+'/2',choices);if(!choice)return false;selected.push(choice.slot);
          }
          retire(own,selected,'soul',undefined,'cost');
          const columns=selected.map(slot=>slot.replace(/^front|^back/u,'')),chosen=[];
          const pool=zoneOptions('drop',id=>unit(id)&&Number(card(id).grade)<=3);
          for(let i=0;i<2;i++){const choice=await pick('ドロップからコールするユニット',pool.filter(o=>!chosen.includes(o)),true);if(!choice)break;chosen.push(choice);}
          for(const choice of [...chosen].sort((a,b)=>b.index-a.index))takeFrom('drop',choice.index);
          const used=new Set();
          for(const choice of chosen){
            const options=circles().filter(o=>!used.has(o.slot)&&columns.includes(o.slot.replace(/^front|^back/u,'')));
            const dest=await pickCallDestination('コストと同じ縦列のサークル',options,choice.id,'drop');if(!dest)return false;
            const column=dest.slot.replace(/^front|^back/u,'');columns.splice(columns.indexOf(column),1);used.add(dest.slot);
            retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=choice.id;ctx.putRideOrigin(own,'field',dest.slot,choice.originated);own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];addEntry(dest.slot,choice.id,'drop');motions.push({side,id:choice.id,from:'drop',index:choice.index,to:dest.slot,summon:true});add(dest.slot,{gabeEnd:true,duration:'turn'});
          }return true;
        }
        case 'phantomGabeEffect':own.phantomGabeAura=true;own.phantomGabePending={turn:state.turnNumber,enemyTurnSeen:false};return true;
        case 'phantomBragAura':add('vanguard',{phantomBragAura:true,duration:'turn'});return true;
        case 'phantomBragCall':{
          const choices=zoneOptions('bind',id=>unit(id));const target=await pick('表のバインドカードからコール',choices);return !choices.length||!!target&&await callCard('bind',target.index);
        }
        case 'phantomBragEffect':{
          const count=own.bind.filter((id,index)=>!own.bindDown?.has(index)&&metadata.isKakugetsuOrder(card(id))).length;
          if(count>=2&&!await steps([{op:'call',source:'ドロップ',count:1,optional:true}]))return false;
          if(count>=4){add('vanguard',{critical:1,duration:'turn'});if(own.persona>0&&own.damage.length){const choice=await pick('回復するダメージ',zoneOptions('damage'));if(!choice)return false;moveCard('damage',choice,'drop');}}
          return true;
        }
        case 'zamugPower':{
          const source=own.abilityCalled?.[rule.slot],enhanced=ctx.grade(enemy,'vanguard')>=3&&source?.vanguard&&source.turn===state.turnNumber&&source.phase==='battle';
          add(rule.slot,{power:enhanced?10000:5000,duration:'turn'});
          if(enhanced&&own.energy>=3){const yes=await pick('EB3でクリティカル+1',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(yes?.action){if(!await steps([{op:'cost',zone:'energy',count:3}]))return false;add(rule.slot,{critical:1,duration:'turn'});}}return true;
        }
        case 'phantomMagnolia':{
          const paid=moved;
          const selected=new Set();
          for(let i=0;i<paid;i++){
            const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!selected.has(slot)&&!sentinel(card(own.field[slot]))).map(slot=>option(own.field[slot],null,'field',{slot}));
            const choice=await pick('手札に戻すリアガード',choices,true);if(!choice)break;selected.add(choice.slot);retire(own,[choice.slot],'hand');
          }
          add('vanguard',{lettiaShield:paid*5000,duration:'enemyEnd'});return true;
        }
        case 'latticeRide':{
          const before=entries.length;
          if(!await steps([{op:'call',source:'ドロップ',nameIncludes:'LettiaMateS',maxGrade:2,count:1,optional:true}]))return false;
          if(entries.length===before&&Number.isInteger(riddenSoulIndex)&&own.soul[riddenSoulIndex]===rule.id&&circles().length){if(!await callCard('soul',riddenSoulIndex))return false;return draw(1,'soul');}return true;
        }
        case 'calisRide':{
          const pool=zoneOptions('deck',()=>true,7),first=await pick('LettiaMateSを1枚までドロップへ',pool.map(o=>({...o,disabled:!unit(o.id)||!name(o.id).includes('LettiaMateS')})),true);
          const second=await pick('ノーマルオーダーを1枚までドロップへ',pool.filter(o=>o.index!==first?.index).map(o=>({...o,disabled:metadata.normalizeOrderSubtype(card(o.id)).cardType!=='ノーマルオーダー'})),true);
          for(const choice of [first,second].filter(Boolean).sort((a,b)=>b.index-a.index))moveCard('deck',choice,'drop');shuffleDeck();return true;
        }
        case 'wolbreesiaRear':case 'wolbreesiaGuard':{
          const reveal=await pick('手札のグレード4を公開（任意）',zoneOptions('hand',id=>Number(card(id).grade)===4),true);
          if(reveal)motions.push({side,id:reveal.id,from:'hand',index:reveal.index,to:'hand',reveal:true});
          if(!reveal&&ctx.grade(own,'vanguard')!==4)return true;
          if(op==='wolbreesiaGuard'){guardianBonus+=15000;return true;}
          if(own.damage.length===own.damageDown.size)return true;const yes=await pick('CB1でドローとパワー増加',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(yes?.action){if(!await steps([{op:'cost',zone:'damage',count:1}])||!draw(1))return false;add(rule.slot,{power:10000,duration:'turn'});}return true;
        }
        case 'wolbreesiaDiscard':return draw(1);
        case 'tarnuCall':
          if(!await callCard('drop',rule.sourceIndex,true))return false;
          add(entries.at(-1).slot,{power:5000,duration:'turn'});return true;
        case 'dragDress':{
          const chosen=await pick('ドラグドレスでライドするカード',zoneOptions('hand',id=>name(id).includes('滅龍燎騎')),true);if(!chosen)return true;
          own.dragDressReturn=rule.id;return rideBySkill('hand',chosen,{drive:-2,method:'dragDress'});
        }
        case 'dragDressReturn':{
          const target=own.dragDressReturn;delete own.dragDressReturn;
          const chosen=await pick('ソウルからレストでライドするカード',zoneOptions('soul',id=>name(id)===name(target)));if(!chosen)return true;
          return rideBySkill('soul',chosen,{rested:true,method:'dragDressReturn'});
        }
        case 'youthSearch':{
          const shown=own.deck.slice(0,3),pool=shown.map((id,index)=>option(id,index,'deck',{disabled:!name(id).includes('滅龍燎騎')&&!(unit(id)&&Number(card(id).grade)<=2)}));
          const selected=await pick('山札上3枚から選ぶ（1枚まで）',pool,true);
          if(selected){if(name(selected.id).includes('滅龍燎騎'))moveCard('deck',selected,'hand',true);else if(!await callCard('deck',selected.index))return false;}
          const remaining=own.deck.splice(0,shown.length-(selected?1:0));
          const yes=remaining.length&&await pick('残りをすべて捨てる',[{label:'捨てる',action:true},{label:'山札の下へ',action:false}],true);
          if(yes?.action)for(const id of remaining){own.drop.push(id);motions.push({side,id,from:'deck',to:'drop',pileIndex:own.drop.length-1});}
          else if(remaining.length){
            while(remaining.length){const next=await pick('山札の下に置く順番',remaining.map((id,index)=>option(id,index,'deck')));if(!next)return false;own.deck.push(...remaining.splice(next.index,1));}
            recordDeckPlacement('bottom');
          }return true;
        }
        case 'youthDragonAura':own.youthDragonAura=true;return true;
        case 'youthRideRecover':return selectCards({sources:['drop'],filter:{minGrade:2},count:1,to:'hand'});
        case 'youthDragEnter':{
          const enemyGrade=ctx.grade(enemy,'vanguard')>=3;
          for(const slot of ['frontLeft','frontRight'])if(own.field[slot]&&!own.locked.has(slot))add(slot,{power:enemyGrade?10000:5000,duration:'turn'});
          if(own.damage.length>own.damageDown.size){const yes=await pick('CB1でドライブを増やす',[{label:'使う',action:true},{label:'使わない',action:false}],true);if(yes?.action){if(!await steps([{op:'cost',zone:'damage',count:1}]))return false;add('vanguard',{drive:1,critical:enemyGrade?1:0,duration:'turn'});}}return true;
        }
        case 'youthPhantom':{
          const count=moved;if(!await steps([{op:'removeRear',count,to:'drop'}]))return false;
          const bound=own.bind.filter((id,i)=>!own.bindDown?.has(i)&&metadata.isKakugetsuOrder(card(id))).length;
          return steps([{op:'allUnitPower',amount:bound>=3?10000:5000}]);
        }
        case 'vanishingCall':return callCard('drop',rule.sourceIndex);
        case 'belleOrderPower':return steps([{op:'unitPower',amount:5000}]);
        case 'freeMagic':{
          const choices=own.order.flatMap((order,index)=>!order.faceDown&&!order.rested&&metadata.isMagicOrder(card(order.cardId))?[option(order.cardId,index,'order')]:[]);
          const selected=await pick('コストでレストする魔法',choices);if(!selected)return false;
          const order=own.order[selected.index];order.rested=true;
          const available=ctx.programs(card(order.cardId).effect).filter(p=>p.ok&&p.event==='main'&&compiler.matchesZone(p.zones,'order')&&!order.lostSkills?.has(p.text)&&
            !(p.once&&order.skillUsed?.[p.text]===state.turnNumber)&&meets(p.condition,{...conditionContext,rule:{id:selected.id,slot:'order:'+selected.index}}));
          const program=available.length===1?available[0]:(await pick('コストを払わずに使う起動能力',available.map(p=>({label:p.text,program:p}))))?.program;
          if(!program)return available.length===0;
          const original=program.steps.filter(step=>!['cost','chooseCost','restOrder','selfCost','sourceCost','bindCost'].includes(step.op));
          const first=entries.length;
          const nested=await execute({id:selected.id,slot:'order:'+selected.index,sourceZone:'order',orderIndex:selected.index,side,event:'main',text:program.text,program:{...program,steps:original},suppressCalledAuto:ctx.suppressesCalledAuto(selected.id)},ctx);
          if(!nested)return false;
          if(program.once)(order.skillUsed??={})[program.text]=state.turnNumber;
          for(const entry of entries.slice(first)){entry.sourceId=selected.id;entry.sourceSlot='order:'+selected.index;}
          orderActivations.push({id:selected.id,event:'main'});return true;
        }
        case 'nilsSearch':{const found=await topSearch(id=>name(id).includes('ベルクレア')||metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('極大魔法'),5);return found||draw(1);}
        case 'nilsPower':add(rule.slot,{power:5000,duration:'turn'});return true;
        case 'protectVanguardDrive':add('vanguard',{protectSelfDrive:true,duration:'turn'});return true;
        case 'tidePower':if(!await steps([{op:'unitPower',other:true,amount:10000}]))return false;add(rule.slot,{power:10000,duration:'turn'});return true;
        case 'inletStand':stand(rule.slot);return true;
        case 'alvinaChoose':{
          const options=[{label:'レガリスピース以外のオーダーを手札に加える',filter:{type:'order',noRegalis:true},to:'hand'},{label:'グレード1以下をコールする',filter:{type:'unit',maxGrade:1},to:'call'}];
          const choice=await pick('行う効果を選ぶ',options);return !!choice&&selectCards({sources:['drop'],count:1,filter:choice.filter,to:choice.to});
        }
        case 'phantomZerisToken':{
          const first=entries.length;if(!await steps([{op:'externalCall',name:'泡沫の大魔法師 ゼーリス “幻影”',count:1,row:'backCenter'}]))return false;
          if(entries.length>first)add(entries.at(-1).slot,{rearAttack:true,rearDrive:true,drive:-1,duration:'turn'});return true;
        }
        case 'phantomZerisRecycle':{
          let paid=0;
          for(const zone of ['soul','drop'])for(const choice of zoneOptions(zone,id=>metadata.isKakugetsuOrder(card(id))&&ctx.canBind(id,true)).reverse()){moveCard(zone,choice,'bind');paid++;}
          if(!paid)return false;
          const pool=zoneOptions('drop',id=>card(id).cardType==='トリガーユニット'&&card(id).triggerType!=='オーバー'),selected=[];
          for(let i=0;i<Math.min(paid,pool.length);i++){const choice=await pick('山札に戻すトリガー',pool.filter(o=>!selected.includes(o)),true);if(!choice)break;selected.push(choice);}
          for(const choice of [...selected].sort((a,b)=>b.index-a.index))moveCard('drop',choice,'deck');shuffleDeck();own.phantomZerisUsed=true;return true;
        }
        case 'gridAura':add('vanguard',{gridAura:true,duration:'turn'});return true;
        case 'altisariaMusic':{
          const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!own.rested.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('レストするリアガード',choices);if(!chosen)return false;own.rested.add(chosen.slot);
          const pool=['hand','soul','drop'].flatMap(zone=>zoneOptions(zone,id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('楽装')));
          const music=await pick('オーダーゾーンに置く楽装カード',pool);if(!music)return false;takeFrom(music.zone,music.index);own.order.push({cardId:music.id,rested:false});motions.push({side,id:music.id,from:music.zone,index:music.index,to:'order',orderIndex:own.order.length-1});return music.zone!=='hand'||draw(1);
        }
        case 'altisariaExtra':own.extraBattlePhases=(own.extraBattlePhases||0)+1;return true;
        case 'alphaPower':{
          add(rule.slot,{power:own.damage.length*3000,duration:'turn'});
          if(own.damage.length<3)return true;
          const choices=rear.filter(slot=>enemy.field[slot]&&!enemy.locked.has(slot)&&!ctx.protectedRear(enemy,slot)).map(slot=>option(enemy.field[slot],null,'field',{side:side==='player'?'opponent':'player',slot}));
          const target=await pick('退却させる相手リアガード',choices);if(!target&&choices.length)return false;
          if(target)retire(enemy,[target.slot]);
          if((!target||enemy.field[target.slot]===target.id)&&enemy.hand.length){const enemySide=side==='player'?'opponent':'player';const discard=await pick('手札から捨てるカード',enemy.hand.map((id,index)=>option(id,index,'hand',{side:enemySide})),false,undefined,{chooserSide:enemySide});if(!discard)return false;ctx.putRideOrigin(enemy,'drop',enemy.drop.length,ctx.takeRideOrigin(enemy,'hand',discard.index));enemy.drop.push(...enemy.hand.splice(discard.index,1));motions.push({side:enemySide,id:discard.id,from:'hand',index:discard.index,to:'drop',pileIndex:enemy.drop.length-1});}return true;
        }
        case 'alphaPhantom':add(rule.slot,{critical:1+(moved===4?1:0),power:moved===4?10000:0,drive:moved===4?1:0,blockSentinels:own.persona>0,duration:'battle'});return true;
        case 'rishiaCall':{
          const selected=[];
          for(let i=0;i<rear.length;i++){
            const choices=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&!selected.includes(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
            if(!choices.length)break;const choice=await pick('ソウルに置くリアガード（2枚以上）',choices,i>=2);if(!choice){if(i<2)return false;break;}selected.push(choice.slot);
          }
          if(selected.length<2)return false;retire(own,selected,'soul',undefined,'cost');
          const count=Math.floor(selected.length/2),pool=zoneOptions('deck',id=>unit(id)&&name(id).includes('月華')),chosen=[];
          const pairs=[['frontLeft','backLeft'],['frontRight','backRight']].filter(pair=>pair.every(slot=>!own.locked.has(slot)));
          const limit=Math.min(count,pairs.length?2:circles().length?1:0);
          for(let i=0;i<limit;i++){const choice=await pick('山札から月華を探す',pool.filter(o=>!chosen.includes(o)),true);if(!choice)break;chosen.push(choice);}
          for(const choice of [...chosen].sort((a,b)=>b.index-a.index))takeFrom('deck',choice.index);
          let destinations=circles();if(chosen.length===2)destinations=destinations.filter(o=>pairs.some(pair=>pair.includes(o.slot)));
          for(const choice of chosen){const dest=await pickCallDestination('同じ縦列にコールするサークル',destinations,choice.id,'deck');if(!dest)return false;
            retire(own,[dest.slot],'drop',undefined,'rule');ctx.resetSlot(own,dest.slot);own.field[dest.slot]=choice.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];addEntry(dest.slot,choice.id,'deck');motions.push({side,id:choice.id,from:'deck',index:choice.index,to:dest.slot,summon:true});
            destinations=destinations.filter(o=>o.slot!==dest.slot&&pairs.some(pair=>pair.includes(o.slot)&&pair.includes(dest.slot)));
          }
          shuffleDeck();own.frontPowerAura=(own.frontPowerAura||0)+5000*count;return true;
        }
        case 'rishiaGuard':{
          const choices=zoneOptions('soul',id=>unit(id)&&name(id).includes('月華')),selected=[];
          while(true){const eligible=choices.filter(o=>!selected.some(p=>name(p.id)===name(o.id)));if(!eligible.length)break;const chosen=await pick('ガーディアンにコールする月華（別名）',eligible,true);if(!chosen)break;selected.push(chosen);}
          for(const chosen of [...selected].sort((a,b)=>b.index-a.index))takeFrom('soul',chosen.index);
          for(const chosen of selected){guardianCalls.push({side,id:chosen.id,source:'soul',rideOrigin:chosen.originated});motions.push({side,id:chosen.id,from:'soul',to:'guardian',index:chosen.index});}return true;
        }
        case 'verstraSwap':{
          const pairs=[{label:'左列',front:'frontLeft',back:'backLeft'},{label:'右列',front:'frontRight',back:'backRight'}].filter(o=>own.field[o.front]&&own.field[o.back]&&!own.locked.has(o.front)&&!own.locked.has(o.back));
          const selected=[];
          for(let i=0;i<pairs.length;i++){const chosen=await pick('前後を入れ替える縦列',pairs.filter(o=>!selected.includes(o)),true);if(!chosen)break;selected.push(chosen);}
          const batch={};for(const pair of selected){const a=own.field[pair.front],b=own.field[pair.back];ctx.swapRear(own,pair.front,pair.back);motions.push({side,id:a,from:pair.front,to:pair.back,batch},{side,id:b,from:pair.back,to:pair.front,batch});}
          if(ctx.grade(enemy,'vanguard')>=3)own.frontPowerAura=(own.frontPowerAura||0)+5000;return true;
        }
        case 'unicaFlip':{
          const options=own.order.flatMap((order,index)=>!order.faceDown&&card(order.cardId).triggerType==='クリティカル'?[option(order.cardId,index,'order')]:[]);
          const selected=[];while(selected.length<options.length){const choice=await pick('裏にするクリティカル',options.filter(o=>!selected.includes(o)),true);if(!choice)break;selected.push(choice);}
          const count=selected.length;for(const choice of selected)own.order[choice.index].faceDown=true;
          if(count>=1)add('vanguard',{power:5000,critical:1,duration:'turn'});
          if(count>=3)own.frontPowerAura=(own.frontPowerAura||0)+(ctx.grade(enemy,'vanguard')>=3?10000:5000);
          if(count>=5){if(!await steps([{op:'cc',count:1}]))return false;add('vanguard',{enemyCriticalShield:-5000,duration:'turn'});}return true;
        }
        case 'unicaPhantom':{
          const pool=own.order.flatMap((order,index)=>order.faceDown?[option(order.cardId,index,'order',{faceDown:true,label:'裏向きのカード'})]:[]),selected=[];
          for(let i=0;i<Math.min(3,pool.length);i++){const choice=await pick('表にするカード',pool.filter(o=>!selected.includes(o)),true);if(!choice)break;selected.push(choice);own.order[choice.index].faceDown=false;}
          if(selected.length===3){const choice=await pick('裏のオーダーから山札に戻す',pool.filter(o=>!selected.includes(o)),true);if(choice){moveCard('order',choice,'deck',false,true);shuffleDeck();}}return true;
        }
        case 'matesOrder':{
          own.bind.push(rule.id);motions.push({side,id:rule.id,from:rule.sourceZone,index:rule.normalIndex,to:'bind'});
          own.orderPlayLimit={...(own.orderPlayLimit||{}),count:(own.orderPlayLimit?.count||1)+1};own.onlyKakugetsuOrders=true;
          const pool=zoneOptions('deck',()=>true,3),selected=[];
          for(let i=0;i<pool.length;i++){const target=await pick('山札から捨てるカード（望む枚数）',pool.filter(o=>!selected.includes(o)),true);if(!target)break;selected.push(target);}
          for(const target of [...selected].sort((a,b)=>b.index-a.index))moveCard('deck',target,'drop');shuffleDeck();
          const options=zoneOptions('drop',id=>unit(id)&&name(id).includes('LettiaMateS')&&Number(card(id).grade)<=ctx.grade(own,'vanguard')||metadata.normalizeOrderSubtype(card(id)).cardType==='ノーマルオーダー');
          const chosen=await pick('ドロップから1枚まで選ぶ',options,true);
          if(chosen){if(unit(chosen.id)){if(!await callCard('drop',chosen.index))return false;}else moveCard('drop',chosen,'hand');}
          if(ctx.grade(own,'vanguard')>=3&&name(own.field.vanguard).includes('マグノリア'))return steps([{op:'unitPower',target:'rear',count:own.persona>0?4:2,amount:5000}]);return true;
        }
        case 'piasBind':if(own.soul[rule.sourceIndex]!==rule.id||!ctx.canBind(rule.id))return false;moveCard('soul',{id:rule.id,index:rule.sourceIndex},'bind');return draw(1);
        case 'hekkoOrder':{
          const choice=await pick('山札上5枚から公開する（1枚まで）',zoneOptions('deck',()=>true,5),true);
          if(!choice){shuffleDeck();return draw(1);}
          const actions=[];if(unit(choice.id)&&Number(card(choice.id).grade)<=ctx.grade(own,'vanguard')&&circles().length)actions.push({label:'リアガードにコール',to:'call'});
          const revealOps=ctx.programs(card(choice.id).effect).filter(program=>program.ok).flatMap(program=>program.steps.map(step=>step.op));
          const vanguardName=name(own.field.vanguard);
          const revealedAsKakugetsu=revealOps.includes('youthReveal')&&vanguardName.includes('ユース')||
            revealOps.includes('zereReveal')&&vanguardName.includes('ゼーリス');
          if(metadata.isKakugetsuOrder(card(choice.id))||revealedProduct(choice.id)||revealedAsKakugetsu)actions.push({label:'手札に加える',to:'hand'});
          if(actions.length){
            const action=actions.length===1?actions[0]:await pick('公開したカードの処理',actions);
            if(!action)return false;
            if(action.to==='call'){if(!await callCard('deck',choice.index))return false;}
            else if(revealedProduct(choice.id)){
              takeFrom('deck',choice.index);own.order.push({cardId:choice.id,rested:false});
              motions.push({side,id:choice.id,from:'deck',index:choice.index,to:'order',orderIndex:own.order.length-1,reveal:true});
            }else moveCard('deck',choice,'hand',true);
          }
          shuffleDeck();return true;
        }
        case 'moonToken': return steps([{ op: 'placeOrderToken', name: '月の門' }]);
        case 'ventesta': {
          const found = await topSearch(id => name(id).includes('レザエル') || name(id).includes('幻真獣'));
          if (!found && Number.isInteger(riddenSoulIndex) && own.soul[riddenSoulIndex] === rule.id && circles().length) {
            if (await callCard('soul', riddenSoulIndex, true)) return draw(1, 'soul');
          } return true;
        }
        case 'veritasCall': {
          if (!await steps([{ op: 'call', source: 'ドロップ', minGrade: 2, count: 2, distinctNames: true, optional: true }])) return false;
          const chosen = await pick('追加コスト：自身と同名か幻真獣を捨てる（任意）', zoneOptions('hand', id => name(id) === name(rule.id) || name(id).includes('幻真獣')), true);
          if (!chosen) return true;
          moveCard('hand', chosen, 'drop');
          const choices = circles().length ? zoneOptions('drop', id => unit(id) && Number(card(id).grade) <= 3) : [];
          const target = await pick('ドロップからグレード3以下をコール', choices);
          if (choices.length && !target) return false;
          if (target && !await callCard('drop', target.index)) return false;
          for (const [slot, id] of new Map(entries.map(entry => [entry.slot, entry.id]))) if (own.field[slot] === id) add(slot, { power: 5000, duration: 'turn' });
          return true;
        }
        case 'flavAttack': add(rule.slot, { power: 5000, duration: 'battle' }); return true;
        case 'flavStand': {
          if (own.rested.has(rule.slot) || !own.rested.has('vanguard')) return false;
          const chosenPower = ctx.power(rule.slot);
          const selected = [];
          for (let i = 0; i < 2; i++) {
            const choice = await pick('山札の下に置く幻真獣 ' + (i + 1) + '/2', zoneOptions('drop', id => name(id).includes('幻真獣')).filter(o => !selected.some(s => s.index === o.index)));
            if (!choice) return false; selected.push(choice);
          }
          returnToBottom('drop',selected);
          own.rested.add(rule.slot); stand('vanguard'); add('vanguard', { drive: -3, power: chosenPower, duration: 'turn' }); return true;
        }
        case 'orcadesEnter': {
          if (!await revealRide()) return true;
          const chosen = await pick('山札から守護者以外のノーマルユニットをドロップへ', zoneOptions('deck', id => card(id).cardType === 'ノーマルユニット' && !sentinel(card(id)) && Number(card(id).grade) <= ctx.grade(own, 'vanguard')), true);
          if (chosen) moveCard('deck', chosen, 'drop'); shuffleDeck(); return true;
        }
        case 'orcadesAttack': add(rule.slot, { power: own.divineUsed ? 10000 : 5000, duration: 'battle' }); battleEndSteps.push({ op: 'moveSelfSoul' }, { op: 'draw', count: 1 }); return true;
        case 'imperviousRear': if (await revealRide()) add(rule.slot, { power: ctx.calledByVanguard(own, rule.slot, true) ? 10000 : 5000, duration: 'turn' }); return true;
        case 'imperviousGuard': if (await revealRide()) guardianBonus += rule.enterFrom === 'field' ? 10000 : 5000; return true;
        case 'refistolSearch': {
          const found = await topSearch(id => name(id).includes('レザエル') && Number(card(id).grade) >= 3);
          if (!found && own.damageDown.size) return steps([{ op: 'cc', count: 1 }]); return true;
        }
        case 'refistolAttack': {
          const enhanced = ctx.calledByVanguard(own, rule.slot, true) && own.damage.length >= 4;
          add(rule.slot, { power: enhanced ? 10000 : 5000, duration: 'battle', blockSentinels: enhanced && own.battleCount === 5 }); return true;
        }
        case 'exaltedCall':
          if (own.drop[rule.sourceIndex] !== rule.id) return false;
          if (!await callCard('drop', rule.sourceIndex)) return false;
          if (state.phase === 'battle') add(entries.at(-1).slot, { cannotAttack: true, duration: 'turn' }); return true;
        case 'nilberisEnter': add(rule.slot, { power: 10000, duration: 'turn' }); return true;
        case 'nilberisEnd': {
          if (!await recipeStep('moveSelfSoul') || !draw(1)) return false;
          if (!own.deck.length) return true;
          const choice = await pick('山札の上のカードを置く場所', [option(own.deck[0], 0, 'deck', { label: '山札の上に置く', bottom: false, required: true }), { label: '山札の下に置く', bottom: true, required: true }]);
          if (!choice) return false;
          placeDeckTopCard(choice.bottom ? 'bottom' : 'top');
          return true;
        }
        case 'noviaEnter': {
          const top = own.deck.slice(0, 3).map((id, index) => option(id, index, 'deck'));
          const battlePhase = state.phase === 'battle';
          const chosen = await pick('山札上3枚から選ぶ（1枚まで）', top.map(o => ({ ...o, disabled: !(Number(card(o.id).grade) <= 3 && (battlePhase || unit(o.id))) })), true);
          if (chosen) { if (battlePhase) moveCard('deck', chosen, 'hand', true); else if (!await callCard('deck', chosen.index)) return false; }
          const remaining = own.deck.splice(0, top.length - (chosen ? 1 : 0));
          if (remaining.length) {
            while (remaining.length) { const choices = remaining.map((id, index) => option(id, index, 'deck')); const next = await pick('山札の下に置く順番', choices); if (!next) return false; own.deck.push(...remaining.splice(next.index, 1)); }
            recordDeckPlacement('bottom');
          }
          return true;
        }
        case 'noviaAttack': add(rule.slot, { power: 10000, duration: 'battle' }); return true;
        case 'soelBoost': if (!await steps([{ op: 'cc', count: 1 }])) return false; add(rule.slot, { soelEnd: true, duration: 'turn' }); return true;
        case 'soelProtect': {
          if (rule.sourceZone === 'soul') {
            if (own.soul[rule.sourceIndex] !== rule.id) return false;
            moveCard('soul', { id: rule.id, index: rule.sourceIndex }, 'bind');
          } else { if (own.field[rule.slot] !== rule.id) return false; retire(own, [rule.slot], 'bind'); }
          add(rule.targetSlot, { power: own.bind.filter(id => name(id) === name(rule.id)).length >= 3 ? 10000 : 5000, duration: 'battle' }); return true;
        }
        case 'savelusEnter': for (const slot of ['vanguard', 'frontLeft', 'frontRight']) if (own.field[slot] && !own.locked.has(slot)) add(slot, { power: 5000, duration: 'turn' }); return true;
        case 'savelusEnd': if (own.field[rule.slot] !== rule.id) return false; retire(own, [rule.slot], 'bind'); return draw(1);
        case 'featherBoost': if (!await recipeStep('moveSelfSoul')) return false; return steps([{ op: 'unitPower', amount: 2000 }]);
        case 'moveSelfSoul': if (own.field[rule.slot] === rule.id) retire(own, [rule.slot], 'soul'); return true;
        case 'moonCall': return steps([{ op: 'call', source: '山札', nameIncludes: '幻真獣', count: 1, optional: true }]);
        default: return null;
      }
    }
    async function placeOrder(step) {
      const pool = step.sources.flatMap(zone => own[zone].flatMap((id, index) => {
        const found = card(id);
        const eligible = step.magicOnly ? metadata.isMagicOrder(found) : metadata.normalizeOrderSubtype(found).cardType === 'セットオーダー';
        return eligible&&matchesFilter(id,{name:step.name,subtype:step.subtype},false,zone)&&ctx.allowsOrderPlacement(id,rule.id) ?
          [option(id,index,zone,{originated:ctx.rideOrigin(own,zone,index),label:found.name+'（'+placementZones[zone]+'）',context:placementZones[zone]})]:[];
      }));
      const selected = [];
      for (let i = 0; i < step.count; i++) {
        const choices = pool.filter(value => !selected.includes(value) &&
          (!step.distinctNames || !selected.some(previous => normalizedName(card(previous.id).name) === normalizedName(card(value.id).name))));
        const choice = await pick('オーダーゾーンに置くカード ' + (i + 1) + '/' + step.count, choices, step.optional);
        if (!choice) {
          if (!step.optional) return false;
          break;
        }
        selected.push(choice);
      }
      for (const choice of [...selected].sort((a, b) => b.index - a.index)) takeFrom(choice.zone, choice.index);
      for (const choice of selected) {
        ctx.putRideOrigin(own,'order',own.order.length,choice.originated);
        own.order.push({ cardId: choice.id, rested: false,placedTurn:state.turnNumber });
        motions.push({ side, id: choice.id, from: choice.zone, index: choice.index, to: 'order', orderIndex: own.order.length - 1 });
      }
      const deckOnly = step.sources.length === 1 && step.sources[0] === 'deck';
      moved=selected.length;
      if (deckOnly || selected.some(choice => choice.zone === 'deck')) shuffleDeck();
      return !step.drawIfHand || !selected.some(choice => choice.zone === 'hand') || draw(step.drawIfHand);
    }
    async function steps(list) {
      for (let s of list) {
        if (s.op === 'placeRyujuMarker') {
          if (!await placeRyujuMarker(s.unmarked)) return false;
          continue;
        }
        if (s.op === 'if') {
          if (meets(s.condition, conditionContext)) {
            if (['cost','chooseCost','selfCost','bindCost'].includes(s.steps[0]?.op)) { if(!canPay(s.steps))continue;const yes = await pick('条件を満たしています。追加コストを支払いますか？', [{ label: '支払う', action: true }, { label: '支払わない', action: false }], true); if (!yes?.action) continue; }
            if (!await steps(s.steps)) return false;
          } continue;
        }
        if (s.op === 'ifMoved') { if (moved && !await steps(s.steps)) return false; continue; }
        if(s.op==='optionalSteps'){
          if(!canPay(s.steps))continue;
          const step = s.steps.length === 1 ? s.steps[0] : null;
          const description = step && ({
            draw:step.count+'枚引く', mill:'山札を上から'+step.count+'枚捨てる',
            sc:'ソウルチャージ（'+step.count+'）', cc:'カウンターチャージ（'+step.count+'）',
            ec:'エネルギーチャージ（'+step.count+'）'
          })[step.op];
          const yes=await pick(description ? '追加処理：'+description : '追加の処理を行う',
            [{label:'行う',action:true},{label:'行わない',action:false}],true);
          if(yes?.action&&!await steps(s.steps))return false;continue;
        }
        if(s.op==='revealRideGate'){
          const matches=id=>(s.names||[s.name]).some(expected=>name(id).includes(normalizedName(expected)));
          const chosen=await pick('ライドデッキから公開する（任意）',zoneOptions('rideDeck',id=>matches(id)&&Number(card(id).grade)===s.grade),true);
          if(chosen)motions.push({side,id:chosen.id,from:'rideDeck',index:chosen.index,to:'rideDeck',reveal:true});
          if(chosen||ctx.grade(own,'vanguard')>=s.min&&matches(own.field.vanguard)){
            if(['cost','chooseCost','bindCost','selfCost'].includes(s.steps[0]?.op)){if(!canPayOpeningCosts(s.steps,own,cards,{canBind:ctx.canBind,phantom:!!rule.program.phantom}))continue;const yes=await pick('コストを支払う',[{label:'支払う',action:true},{label:'支払わない',action:false}],true);if(!yes?.action)continue;}
            if(!await steps(s.steps))return false;
          }continue;
        }
        if(s.op==='selectCards'){if(!await selectCards(s))return false;continue;}
        if(s.op==='bindCost'){
          const pool=s.sources.flatMap(zone=>zoneOptions(zone,id=>(!s.subtype||metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes(s.subtype))&&(!s.filter||matchesFilter(id,s.filter))&&ctx.canBind(id,!!rule.program.phantom)));
          if(pool.length<s.min)return false;
          const groupByZone = !!rule.program.phantom && s.subtype === '赫月' && s.sources.length > 1;
          const selected=[];
          for(let i=0;i<Math.min(s.max,pool.length);i++){
            const canFinish = i >= s.min;
            const choice=await pick((s.subtype?'赫月カード':'カード')+'を'+(s.faceDown?'裏で':'')+'バインド '+(i+1)+'/'+s.max,
              pool.filter(o=>!selected.includes(o)),canFinish,groupByZone && canFinish ? 'ここまでで確定' : undefined,{groupByZone});
            if(!choice){if(i<s.min)return false;break;}selected.push(choice);
          }
          for(const choice of [...selected].sort((a,b)=>b.index-a.index))takeFrom(choice.zone,choice.index);
          for(const choice of selected)finishMove(choice.zone,choice,'bind',choice.originated,false,s.faceDown);
          moved=selected.length;continue;
        }
        if(s.op==='reorderTop'){
          const top=own.deck.splice(0,Math.min(s.count,own.deck.length)),ordered=[];
          while(top.length){const choice=await pick('山札の上に置く順番',top.map((id,index)=>option(id,index,'deck')));if(!choice)return false;ordered.push(...top.splice(choice.index,1));}
          placeDeckCards(ordered,'top');continue;
        }
        if(s.op==='peekTop'){
          if(!own.deck.length)continue;
          const id=own.deck[0],targetLabel=s.to==='bottom'?'山札の下に置く':s.to==='drop'?'捨てる':'ソウルに置く';
          const choice=await pick('山札の上のカードを置く場所',[option(id,0,'deck',{label:'山札の上に置く',context:'山札の上',destination:'top',required:true}),option(id,0,'deck',{label:targetLabel,context:targetLabel,destination:s.to,required:true})]);
          if(!choice)return false;
          if(choice.destination==='bottom'){placeDeckTopCard('bottom');if(s.bottomPower)add(effectiveSlot,{power:s.bottomPower,duration:'turn'});}
          else if(choice.destination==='top')recordDeckPlacement('top');
          else if(choice.destination==='soul'||choice.destination==='drop')moveCard('deck',{id,index:0},choice.destination);
          continue;
        }
        if(s.op==='revealTopCallOrHand'){
          for(let i=0;i<s.count&&own.deck.length;i++){
            const id=own.deck[0];
            if(card(id).cardType==='ノーマルユニット'&&Number(card(id).grade)<=s.maxGrade&&circles().length){if(!await callCard('deck',0))return false;}
            else moveCard('deck',{id,index:0},'hand',true);
          }continue;
        }
        if(s.op==='lookCallOrHand'){
          const choice=await pick('山札の上から1枚選ぶ',zoneOptions('deck',()=>true,s.look));
          if(!choice)return false;
          if(unit(choice.id)&&Number(card(choice.id).grade)<=s.maxGrade&&circles().length){if(!await callCard('deck',choice.index))return false;}
          else moveCard('deck',choice,'hand',true);
          shuffleDeck();continue;
        }
        if(s.op==='topHandDiscardBottom'){
          const shown=own.deck.splice(0,Math.min(s.look,own.deck.length));if(!shown.length)continue;
          const hand=await pick('手札に加えるカード',shown.map((id,index)=>option(id,index,'deck')));if(!hand)return false;
          own.hand.push(...shown.splice(hand.index,1));motions.push({side,id:hand.id,from:'deck',to:'hand'});
          const drop=await pick('ドロップに置くカード（1枚まで）',shown.map((id,index)=>option(id,index,'deck')),true);
          if(drop){own.drop.push(...shown.splice(drop.index,1));motions.push({side,id:drop.id,from:'deck',to:'drop',pileIndex:own.drop.length-1});}
          if(shown.length){
            while(shown.length){const next=await pick('山札の下に置く順番',shown.map((id,index)=>option(id,index,'deck')));if(!next)return false;own.deck.push(...shown.splice(next.index,1));}
            recordDeckPlacement('bottom');
          }continue;
        }
        if(s.op==='topRevealHand'||s.op==='topHandRemainder'){
          const shown=own.deck.splice(0,Math.min(s.look,own.deck.length));if(!shown.length)continue;
          const hand=await pick('手札に加えるカード',shown.map((id,index)=>option(id,index,'deck')));if(!hand)return false;
          own.hand.push(...shown.splice(hand.index,1));motions.push({side,id:hand.id,from:'deck',to:'hand',reveal:s.op==='topRevealHand'});
          if(s.op==='topRevealHand'){
            const yes=shown.length&&await pick('残りをすべて捨てる',[{label:'捨てる',action:true},{label:'シャッフルする',action:false}],true);
            if(yes?.action)for(const id of shown){own.drop.push(id);motions.push({side,id,from:'deck',to:'drop',pileIndex:own.drop.length-1});}else{own.deck.unshift(...shown);shuffleDeck();}
          }else if(shown.length){const destination=await pick('残りを置く場所',[{label:'山札の下',to:'deck'},{label:'ソウル',to:'soul'}]);if(!destination)return false;own[destination.to].push(...shown);for(const id of shown)motions.push({side,id,from:'deck',to:destination.to});if(destination.to==='deck')recordDeckPlacement('bottom');}
          continue;
        }
        if(s.op==='lookUnitOrder'){
          const options=zoneOptions('deck',()=>true,s.look).map(o=>({...o,disabled:Number(card(o.id).grade)>ctx.grade(own,'vanguard')}));
          const choice=await pick('山札の上から1枚まで公開',options,true);
          if(choice){if(unit(choice.id)&&circles().length){if(!await callCard('deck',choice.index))return false;}else if(metadata.normalizeOrderSubtype(card(choice.id)).cardType==='ノーマルオーダー')moveCard('deck',choice,'hand',true);}
          shuffleDeck();continue;
        }
        if(s.op==='mill'){
          let count=Math.min(s.count,own.deck.length);
          if(s.optional){const choice=await pick('山札の上から捨てる枚数',Array.from({length:count+1},(_,i)=>({label:i+'枚',count:i})));if(!choice)return false;count=choice.count;}
          for(let i=0;i<count;i++)moveCard('deck',{id:own.deck[0],index:0},'drop');continue;
        }
        if(s.op==='selfCost'){
          if(!rear.includes(rule.slot)||own.field[rule.slot]!==rule.id||own.locked.has(rule.slot))return false;
          retire(own,[rule.slot],s.to,undefined,'cost');continue;
        }
        if(s.op==='sourceCost'||s.op==='moveSource'){
          const zone=rule.sourceZone,index=rule.sourceIndex;
          if(!zone||own[zone]?.[index]!==rule.id)return false;
          if(s.optional){const answer=await pick('このカードを移動しますか？',[{label:'移動する',action:true},{label:'移動しない',action:false}],true);if(!answer?.action)continue;}
          if(s.to==='bottom')returnToBottom(zone,[{id:rule.id,index}]);
          else moveCard(zone,{id:rule.id,index},s.to);
          continue;
        }
        if(s.op==='restoreRideCost'){
          for(let i=0;i<s.count;i++){
            const options=['soul','drop'].flatMap(zone=>zoneOptions(zone,(_,index)=>ctx.rideOrigin(own,zone,index)));
            const chosen=await pick('表でライドデッキに置くカード '+(i+1)+'/'+s.count,options);
            if(!chosen)return false;
            moveCard(chosen.zone,chosen,'rideDeck',true);
          }
          continue;
        }
        if(s.op==='revealRideCost'){
          const revealed=await pick('コストで公開するライドデッキのカード',zoneOptions('rideDeck',id=>matchesFilter(id,{name:s.name,nameIncludes:s.nameIncludes,grade:s.grade})));
          if(!revealed)return false;
          motions.push({side,id:revealed.id,from:'rideDeck',index:revealed.index,to:'rideDeck',reveal:true});
          continue;
        }
        if(s.op==='imprison'){if(!await capture(s))return false;continue;}
        if(s.op==='stride'){
          const pool=zoneOptions('hand',id=>!s.named||name(id).includes(normalizedName(s.named))&&Number(card(id).grade)===3)
            .map(option=>({...option,strideGrade:hasAbility(option.id,'strideGrade3') ? 3 : Number(card(option.id).grade)||0}));
          const strideCost={minimum:3,maxCards:s.named ? 1 : pool.length};
          const title=s.named ? '超越のコストで捨てるアーシャ' : '超越のコストで捨てる手札';
          const choice=await pick(title,pool,false,'超越しない',{strideCost});
          if(!choice)return false;
          const selected=Array.isArray(choice) ? choice : [choice];
          const total=()=>selected.reduce((sum,item)=>sum+item.strideGrade,0);
          // 1枚ずつ選ぶNPCでも、必要なグレードに達するまで続けて支払う。
          if(!Array.isArray(choice)){
            while(total()<strideCost.minimum && selected.length<strideCost.maxCards){
              const next=await pick(title,pool.filter(item=>!selected.includes(item)));
              if(!next)break;
              selected.push(next);
            }
          }
          if(total()<strideCost.minimum || selected.length>strideCost.maxCards)return false;
          for(const choice of selected.sort((a,b)=>b.index-a.index)){
            moveCard('hand',choice,'drop');motions.at(-1).strideDiscard=true;
          }
          const gUnit=own.gDeck[rule.sourceIndex],previous=own.field.vanguard;
          if(gUnit!==rule.id||own.gFaceUp.has(rule.sourceIndex))return false;
          takeFrom('gDeck',rule.sourceIndex);
          const modifiers=own.skillModifiers?.vanguard||[];
          own.heart={id:previous,originated:ctx.takeRideOrigin(own,'field','vanguard'),modifiers,
            turnPower:own.turnPower.vanguard,critical:own.critical.vanguard,driveDelta:own.driveDelta};
          ctx.resetSlot(own,'vanguard');
          own.field.vanguard=gUnit;own.rested.delete('vanguard');own.strideTurn=state.turnNumber;
          delete own.turnPower.vanguard;delete own.critical.vanguard;own.driveDelta=0;
          (own.enteredTurn??={}).vanguard=state.turnNumber;
          own.unitsEnteredThisTurn=(own.unitsEnteredThisTurn||0)+1;
          motions.push({side,id:gUnit,from:'gDeck',index:rule.sourceIndex,to:'vanguard',summon:true,stride:true,reveal:true});
          continue;
        }
        if(s.op==='flipGCost'){
          const selected=await pick('表にするGゾーンのカード',zoneOptions('gDeck',(_,index)=>!own.gFaceUp.has(index)));
          if(!selected)return false;
          own.gFaceUp.add(selected.index);
          motions.push({side,id:selected.id,from:'gDeck',index:selected.index,to:'gDeck',reveal:true});
          continue;
        }
        if(s.op==='cloneFromDeck'){
          const models=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&(!s.otherName||name(own.field[slot])!==name(rule.id))).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosenModels=[];
          for(let i=0;i<s.count&&models.length;i++){
            const chosen=await pick('山札から同名を探すリアガード '+(i+1)+'/'+s.count,models);
            if(!chosen)return false;
            chosenModels.push(chosen);models.splice(models.indexOf(chosen),1);
          }
          const selected=[],destinations=new Set();
          for(const model of chosenModels){
            if(destinations.size>=circles().length)break;
            const chosen=await pick('山札から探す同名カード（1枚まで）',zoneOptions('deck',(id,index)=>unit(id)&&!selected.some(o=>o.index===index)&&ctx.names(id,'山札').some(n=>ctx.names(model.id,'R').includes(n))),true);
            if(!chosen)continue;
            const dest=await pickCallDestination('コール先のサークル',circles().filter(o=>!destinations.has(o.slot)),chosen.id,'deck');
            if(!dest)return false;
            destinations.add(dest.slot);selected.push({...chosen,slot:dest.slot});
          }
          for(const chosen of selected.sort((a,b)=>b.index-a.index)){
            takeFrom('deck',chosen.index);retire(own,[chosen.slot],'drop',undefined,'rule');ctx.resetSlot(own,chosen.slot);
            own.field[chosen.slot]=chosen.id;own.rested.delete(chosen.slot);delete own.turnPower[chosen.slot];delete own.critical[chosen.slot];
            if(s.bonus)add(chosen.slot,{power:s.bonus,duration:'turn'});
            addEntry(chosen.slot,chosen.id,'deck');motions.push({side,id:chosen.id,from:'deck',index:chosen.index,to:chosen.slot,summon:true});
          }
          shuffleDeck();continue;
        }
        if(s.op==='crestBottomCost'){
          const selected=[];
          for(let i=0;i<3;i++){
            const chosen=await pick('山札の下に置くノーマルユニット '+(i+1)+'/3',
              zoneOptions('drop',(id,index)=>!selected.some(o=>o.index===index)&&matchesFilter(id,{type:'normal',noSentinel:true})),i>=2);
            if(!chosen)break;
            selected.push(chosen);
          }
          if(selected.length<2)return false;
          returnToBottom('drop',selected);
          continue;
        }
        if(s.op==='piaBottom'){
          const selected=await pick('山札の下に置くブースト先と同名のカード',zoneOptions('drop',id=>ctx.names(rule.attackerId,'R').includes(name(id))));
          if(!selected)return false;
          returnToBottom('drop',[selected]);
          continue;
        }
        if(s.op==='scoutHandCost'){
          const selected=await pick('手札からスカウトする英勇',zoneOptions('hand',id=>name(id).includes('英勇')));
          if(!selected||!scoutCard('hand',selected))return false;
          continue;
        }
        if(s.op==='heroRearSoul'){
          const pool=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&name(own.field[slot]).includes('英勇')).map(slot=>option(own.field[slot],null,'field',{slot}));
          const selected=[];
          for(let i=0;i<2;i++){
            const choice=await pick('コストでソウルに置く英勇 '+(i+1)+'/2',pool.filter(o=>!selected.includes(o)));
            if(!choice)return false;
            selected.push(choice);
          }
          retire(own,selected.map(o=>o.slot),'soul',undefined,'cost');
          continue;
        }
        if(s.op==='restBaseCost'){
          const selected=await pick('レストさせる基地',baseEntries().filter(o=>ctx.canRestOrder(own,o.index)));
          if(!selected)return false;
          own.order[selected.index].rested=true;
          continue;
        }
        if(s.op==='readyOrderSoulCost'){
          const row=own.order[rule.orderIndex];
          if(!row||row.rested||row.faceDown)return false;
          const origin=ctx.rideOrigin(own,'order',rule.orderIndex);
          takeFrom('order',rule.orderIndex);ctx.putRideOrigin(own,'soul',own.soul.length,origin);
          own.soul.push(rule.id);motions.push({side,id:rule.id,from:'order',index:rule.orderIndex,to:'soul',pileIndex:own.soul.length-1});
          continue;
        }
        if(s.op==='callScout'){
          const pool=zoneOptions('scout',id=>!s.ownGrade||Number(card(id).grade)<=ctx.grade(own,'vanguard'));
          const chosen=await pick('コールするスカウト済みのカード',pool);
          if(!chosen)continue;
          if(!unit(chosen.id))moveCard('scout',chosen,'drop');
          else if(s.guardian){
            const origin=ctx.rideOrigin(own,'scout',chosen.index);
            takeFrom('scout',chosen.index);
            guardianCalls.push({side,id:chosen.id,source:'order',rideOrigin:origin});
            motions.push({side,id:chosen.id,from:'scout',index:chosen.index,to:'guardian'});
          }else{
            if(!await callCard('scout',chosen.index))return false;
            entries.at(-1).enterFrom='order';
          }
          continue;
        }
        if(s.op==='revolRideGate'){
          if(!hasAbility(own.field.vanguard,'revolDress'))return false;
          continue;
        }
        if(s.op==='unisonRevealGate'){
          const choices=zoneOptions('hand',id=>/(?:^|\n)【ユニゾンドレス】[-‐‑–—―－]/u.test(card(id).effect||''));
          const revealed=await pick('ユニゾンドレス能力を持つカードを公開する（任意）',choices,true);
          if(revealed)motions.push({side,id:revealed.id,from:'hand',index:revealed.index,to:'hand',reveal:true});
          if((revealed||ctx.isUnison(own))&&!await steps([{op:'optionalSteps',steps:s.steps}]))return false;
          continue;
        }
        if(s.op==='retireOtherCost'){
          const choices=rear.filter(slot=>slot!==rule.slot&&own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('コストで退却させる他のリアガード',choices);
          if(!chosen)return false;
          retire(own,[chosen.slot],'drop',undefined,'cost');
          continue;
        }
        if(s.op==='standRearSoulCost'){
          const choices=ctx.standingSoulTargets(own).map(slot=>option(own.field[slot],null,'field',{slot}));
          if(choices.length<s.count)return false;
          const selected=[];
          for(let i=0;i<s.count;i++){
            const chosen=await pick('ソウルに置くスタンドしているリアガード '+(i+1)+'/'+s.count,choices.filter(o=>!selected.includes(o.slot)));
            if(!chosen)return false;
            selected.push(chosen.slot);
          }
          retire(own,selected,'soul',undefined,'cost');
          continue;
        }
        if(s.op==='maskExclude'){
          const discount=(own.skillModifiers?.[rule.slot]||[]).filter(m=>m.excludeDiscount);
          if(discount.length){
            own.skillModifiers[rule.slot]=own.skillModifiers[rule.slot].filter(m=>!m.excludeDiscount);
            continue;
          }
          const options=['hand','soul','drop'].flatMap(zone=>zoneOptions(zone,id=>name(id)!==name(rule.id)&&name(id).includes(normalizedName(s.name))));
          const selected=await pick('除外するカード',options);
          if(!selected)return false;
          moveCard(selected.zone,selected,'removed');
          continue;
        }
        if (s.op === 'restOrder') {
          if (!ctx.canRestOrder(own, rule.orderIndex)) return false;
          own.order[rule.orderIndex].rested = true;
          continue;
        }
        if (s.op === 'bindPlayedOrder'||s.op==='playedOrderTo') {
          const to=s.zone||'bind';
          ctx.putRideOrigin(own,to,own[to].length,ctx.playedOrderOrigin);
          own[to].push(rule.id);
          motions.push({side,id:rule.id,from:rule.sourceZone,index:rule.normalIndex,to,pileIndex:own[to].length-1});
          continue;
        }
        if (s.op === 'bindSelf') {
          if (rule.sourceZone !== 'drop' || own.drop[rule.sourceIndex] !== rule.id) return false;
          moveCard('drop',{id:rule.id,index:rule.sourceIndex},'bind');
          continue;
        }
        if (s.op === 'placeOrderToken') {
          const choices = [...cards].filter(([, c]) => c.cardType === 'トークンセットオーダー' && normalizedName(c.name) === normalizedName(s.name));
          if (!choices.length) return false;
          const id = choices[0][0];
          own.order.push({ cardId: id, rested: false });
          motions.push({ side, id, from: 'external', to: 'order', orderIndex: own.order.length - 1 });
          continue;
        }
        if (s.op === 'replaceSelfDamage') {
          const index = rule.sourceIndex;
          if (rule.sourceZone !== 'damage' || own.damage[index] !== rule.id || own.damageDown.has(index) || !own.deck.length) return false;
          moveCard('damage',{id:rule.id,index},'drop');
          if (!draw(1, 'damage')) return false;
          continue;
        }
        if (s.op === 'restrictMagicRest') { own.magicRestRestricted = true; continue; }
        if (s.op === 'loseOrderSkill') { (own.order[rule.orderIndex].lostSkills ??= new Set()).add(rule.text); continue; }
        if (s.op === 'placeOrder') { if (!await placeOrder(s)) return false; continue; }
        if (s.op === 'searchOrderToDrop') {
          const range = await pick('カードを探す場所', [
            { label: '山札', zone: 'deck' }, { label: '表のダメージゾーン', zone: 'damage' }, { label: '探さない', zone: null }
          ], true);
          if (!range?.zone) continue;
          const zone = range.zone;
          const choices = own[zone].flatMap((id, index) => {
            const subtype = metadata.normalizeOrderSubtype(card(id)).orderSubtype;
            if (zone === 'damage' && own.damageDown.has(index)) return [];
            return subtype?.split('/').some(value => s.subtypes.includes(value)) ? [option(id, index, zone)] : [];
          });
          const selected = await pick('ドロップに置くカード（1枚まで）', choices, true);
          if (selected) {
            own[zone].splice(selected.index, 1);
            motions.push({ side, id: selected.id, from: zone, index: selected.index, to: 'drop', pileIndex: own.drop.length });
            own.drop.push(selected.id);
            if (zone === 'damage') {
              own.damageDown = new Set([...own.damageDown].map(index => index > selected.index ? index - 1 : index));
              if (!draw(1, 'damage')) return false;
            }
          }
          if (zone === 'deck') shuffleDeck();
          continue;
        }
        if (s.op === 'orderPlayLimit') {
          own.orderPlayLimit = { count: s.count, distinctNames: s.distinctNames };
          continue;
        }
        if (s.op === 'searchOrder') {
          for (let i = 0; i < s.count; i++) {
            const choices = own.deck.map((id, index) => option(id, index, 'deck'))
              .filter(choice => { const order = metadata.normalizeOrderSubtype(card(choice.id)); return metadata.isOrderCardType(order.cardType) && order.orderSubtype?.split('/').includes(s.subtype); });
            const selected = await pick('山札から' + s.subtype + 'カードを探す', choices, s.optional);
            if (!selected) { if (!s.optional) return false; break; }
            own.hand.push(...own.deck.splice(selected.index, 1));
            motions.push({ side, id: selected.id, from: 'deck', to: 'hand', reveal: true });
          }
          shuffleDeck();
          continue;
        }
        if (s.op === 'searchDeckOrderToDrop') {
          for (let i = 0; i < s.count; i++) {
            const choices = own.deck.map((id, index) => option(id, index, 'deck')).filter(o => {
              const order = metadata.normalizeOrderSubtype(card(o.id));
              return metadata.isOrderCardType(order.cardType) && order.orderSubtype?.split('/').some(type => s.subtypes.includes(type));
            });
            const chosen = await pick('山札からドロップに置くカード', choices, s.optional);
            if (!chosen) { if (!s.optional) return false; break; }
            own.drop.push(...own.deck.splice(chosen.index, 1));
            motions.push({ side, id: chosen.id, from: 'deck', index: chosen.index, to: 'drop', pileIndex: own.drop.length - 1 });
          }
          shuffleDeck(); continue;
        }
        if (s.op === 'recoverDrop') {
          for (let i = 0; i < s.count; i++) {
            const vanguardNames = s.differentVanguard ? ctx.names(own.field.vanguard) : [];
            const choices = own.drop.map((id, index) => option(id, index, 'drop')).filter(o =>
              /ユニット/.test(card(o.id).cardType || '') && Number(card(o.id).grade) === s.grade &&
              normalizedName(card(o.id).name).includes(normalizedName(s.nameIncludes)) &&
              !vanguardNames.includes(normalizedName(card(o.id).name)));
            if (!choices.length) break;
            const chosen = await pick('ドロップから手札に加えるカード', choices);
            if (!chosen) return false;
            moveCard('drop',chosen,'hand');
          }
          continue;
        }
        if (s.op === 'lookTopDiscard') {
          const choices = own.deck.slice(0, s.look).map((id, index) => option(id, index, 'deck'));
          const selected = [];
          while (selected.length < s.count && selected.length < choices.length) {
            const opts = choices.filter(choice => !selected.includes(choice));
            if (s.optional) opts.push({ label: '選択を終える（' + selected.length + '枚）', done: true });
            const choice = await pick('山札の上から' + choices.length + '枚：ドロップに置くカード（' + selected.length + '/' + s.count + '枚）', opts, s.optional);
            if (!choice || choice.done) { if (!s.optional) return false; break; }
            selected.push(choice);
          }
          if (!s.optional && selected.length < s.count) return false;
          for (const choice of [...selected].sort((a, b) => b.index - a.index)) own.deck.splice(choice.index, 1);
          for (const choice of selected) { motions.push({ side, id: choice.id, from: 'deck', to: 'drop', pileIndex: own.drop.length }); own.drop.push(choice.id); }
          shuffleDeck();
          continue;
        }
        if (s.op === 'lookRaceHandAndDrop') {
          const count = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot) && ctx.hasRace(id, s.countRace)).length;
          const seen = own.deck.slice(0, count).map((id, index) => option(id, index, 'deck'));
          if (seen.length) {
            const hand = await pick('山札の上から' + seen.length + '枚：手札に加えるカード1枚', seen);
            if (!hand) return false;
            const remaining = seen.filter(o => o !== hand && (ctx.hasRace(o.id, s.dropRace) || metadata.normalizeOrderSubtype(card(o.id)).cardType === 'ノーマルオーダー'));
            const drop = await pick('残りのカードからドロップに置くカード（1枚まで）', remaining, true);
            const selected = drop ? [hand, drop] : [hand];
            for (const choice of selected.sort((a, b) => b.index - a.index)) own.deck.splice(choice.index, 1);
            own.hand.push(hand.id);
            motions.push({ side, id: hand.id, from: 'deck', index: hand.index, to: 'hand' });
            if (drop) {
              own.drop.push(drop.id);
              motions.push({ side, id: drop.id, from: 'deck', index: drop.index, to: 'drop', pileIndex: own.drop.length - 1 });
            }
          }
          shuffleDeck(); continue;
        }
        if (s.op === 'unitPower') {
          const options = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot) && (unit(id)||ctx.isUnitized(own,slot))&&(!s.other||slot!==rule.slot)&&(s.target!=='rear'||slot!=='vanguard')&&(s.target!=='vanguard'||slot==='vanguard'))
            .map(([slot, id]) => option(id, null, 'field', { slot }));
          const chosen=new Set(),count=Math.min(s.count||1,options.length);
          const amount=s.amount+(s.adjustment&&meets(s.adjustment.condition,conditionContext)?s.adjustment.amount:0);
          for(let i=0;i<count;i++){
            const target=await pick('パワーを上げるユニット '+(i+1)+'/'+count,options.filter(o=>!chosen.has(o.slot)));
            if(!target)return false;chosen.add(target.slot);if(rule.slot==='vanguard')(own.selectedByVanguard??={})[target.slot]={turn:state.turnNumber,sourceId:rule.id,kind:'rear'};add(target.slot,{power:amount,duration:s.duration||'turn'});
          }
          continue;
        }
        if(s.op==='guardTargetPower'){
          if(own.field[rule.targetSlot])add(rule.targetSlot,{power:s.amount,duration:'battle'});
          continue;
        }
        if(s.op==='enemyVanguardCritical'){enemy.skillModifiers??={};(enemy.skillModifiers.vanguard??=[]).push({critical:s.amount,duration:'battle',owner:side});continue;}
        if(s.op==='returnRear'){
          const options=rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)&&
            (!s.excludeTarget||(slot!==rule.targetSlot&&!state.activeAttacker?.targets?.includes(slot)))).map(slot=>option(own.field[slot],null,'field',{slot}));
          const chosen=await pick('手札に戻すリアガード',options);if(options.length&&!chosen)return false;if(chosen)retire(own,[chosen.slot],'hand');continue;
        }
        if (s.op === 'preventHit') {
          const choices = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot))
            .map(([slot, id]) => option(id, null, 'field', { slot, required: true, preferred: slot === rule.targetSlot })).sort((a, b) => Number(b.preferred) - Number(a.preferred));
          if (choices.length) {
            const chosen = await pick('そのバトル中、ヒットされないユニットを選ぶ', choices);
            if (!chosen) return false;
            add(chosen.slot, { preventHit: true, duration: 'battle' });
          }
          continue;
        }
        if (s.op === 'discardIfHand') {
          if (own.hand.length < s.min) continue;
          for (let i = 0; i < s.count && own.hand.length; i++) {
            const chosen = await pick('手札から捨てるカードを選ぶ', own.hand.map((id, index) => option(id, index, 'hand', { required: true })));
            if (!chosen) return false;
            moveCard('hand',chosen,'drop');
          }
          continue;
        }
        if (s.op === 'chooseCost') {
          const labels = { soul: 'ソウルブラスト', damage: 'カウンターブラスト', energy: 'エネルギーブラスト' };
          const options = s.options.filter(cost => canPay([cost]));
          if (!options.length) return false;
          const choice = options.length === 1 ? options[0] : (await pick('支払うコストを選択', options.map(cost => ({ label: labels[cost.zone] + '(' + cost.count + ')', cost }))))?.cost;
          if (!choice || !await steps([choice])) return false;
          continue;
        }
        if (s.op === 'cost') {
          if(s.zone==='damage'&&s.count>0&&discount()){
            s={...s,count:Math.max(0,s.count-discount())};
            const kept=discountModifiers().filter(m=>!m.nextCbDiscount);
            if(rule.sourceZone==='heart')own.heart.modifiers=kept;else own.skillModifiers.vanguard=kept;
          }
          if (s.retireSelf && (!rear.includes(rule.slot) || own.field[rule.slot] !== rule.id || own.locked.has(rule.slot))) return false;
          if (s.zone === 'energy') {
            if ((own.energy || 0) < s.count) return false;
            if (s.placeKakugetsuMarker) {
              const choices = zoneOptions('bind',id=>metadata.isKakugetsuOrder(card(id)));
              const chosen = await pick('赫月マーカーにするカード', choices);
              if (!chosen) return false;
              const slots = markerDestinations(own, cards).map(slot => ({ slot, side, label: slot }));
              const destination = await pick('赫月マーカーを置くリアガードサークル', slots);
              if (!destination) return false;
              takeFrom('bind',chosen.index);
              own.markers ??= {};
              (own.markers[destination.slot] ??= []).push(chosen.id);
              motions.push({ side, id: chosen.id, index: chosen.index, from: 'bind', to: destination.slot, marker: true });
            }
            own.energy -= s.count;own.maxEnergyBlast=Math.max(own.maxEnergyBlast||0,s.count);
          } else if (s.zone === 'damage') {
            if (own.damage.length - own.damageDown.size < s.count) return false;
            for (let i = 0; i < s.count; i++) { const x = await pick('裏向きにするダメージ ' + (i + 1) + '/' + s.count, own.damage.map((id, index) => option(id, index, 'damage')).filter(o => !own.damageDown.has(o.index))); if (!x) return false; own.damageDown.add(x.index); }
          } else {
            const choices = () => own[s.zone].map((id, index) => option(id, index, s.zone))
              .filter(o => (!s.name || normalizedName(card(o.id).name) === normalizedName(s.name))&&(!s.nameIncludes||name(o.id).includes(normalizedName(s.nameIncludes)))&&(s.type!=='order'||metadata.isOrderCardType(card(o.id).cardType))&&(s.type!=='arms'||ctx.armsData(o.id))&&(!s.otherName||name(o.id)!==name(rule.id))&&(!s.distinctGrade||!paidGrades.has(Number(card(o.id).grade))));
            const paidGrades=new Set();
            if (choices().length < s.count) return false;
            const destination=s.to||'drop',label=destination==='soul'?'ソウル':'ドロップ';
            for (let i = 0; i < s.count; i++) {
              const x=await pick(label+'に置くカード '+(i+1)+'/'+s.count,choices());
              if(!x)return false;
              paidGrades.add(Number(card(x.id).grade));
              moveCard(s.zone,x,destination);
              if(s.zone==='soul'&&destination==='drop')motions.at(-1).soulBlast=true;
            }
            if(s.zone==='soul'&&destination==='drop'&&s.count>=4)motions.at(-1).soulBlastCount=s.count;
          }
          if (s.retireSelf) retire(own, [rule.slot],'drop',undefined,'cost');
          continue;
        }
        if (s.op === 'externalCall') {
          const norm = value => String(value || '').normalize('NFKC').replace(/\s/g, '');
          const ids = card(rule.id).relatedCards?.externalCards || [];
          const eligible = [...cards].filter(([id, c]) => norm(c.name) === norm(s.name) && /^トークン(?:ユニット)?$/u.test(c.cardType));
          const configured = eligible.filter(([id]) => ids.includes(id));
          const choices = (configured.length ? configured : eligible).map(([id]) => option(id, null, 'external'));
          if (!choices.length) return false;
          const selected = choices.length === 1 ? choices[0] : await pick('使用する外部カードのイラスト', choices);
          if (!selected) return false;
          const used = new Set();
          for (let i = 0; i < s.count; i++) {
            const dest = await pickCallDestination('外部カードをコールするサークル ' + (i + 1) + '/' + s.count, rear.filter(slot => !own.locked.has(slot) && !used.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot })), selected.id, 'external', s.optional, {intent:'callDestination'});
            if (!dest) { if (s.optional) break; return false; } used.add(dest.slot);
            retire(own, [dest.slot],'drop',undefined,'rule'); ctx.resetSlot(own, dest.slot); own.field[dest.slot] = selected.id; own.rested.delete(dest.slot); delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
            motions.push({ side, id: selected.id, from: 'external', to: dest.slot, summon: true }); addEntry(dest.slot,selected.id,'external');
          } continue;
        }
        if (s.op === 'callRiddenSelf') {
          if(['drop','soul','hand'].includes(rule.sourceZone)){
            if(own[rule.sourceZone][rule.sourceIndex]!==rule.id)return false;
            if(!await callCard(rule.sourceZone,rule.sourceIndex,!!s.optional,s.row))return !!s.optional;
            effectiveSlot=entries.at(-1).slot;continue;
          }
          // ライド時にソウルに置かれた当該カードを使う。同名の別カードは候補にしない。
          if (rule.event !== 'ridden' || rule.ridden !== ridden || !Number.isInteger(riddenSoulIndex) || own.soul[riddenSoulIndex] !== rule.id) continue;
          const choices = rear.filter(slot => !own.locked.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot }));
          if (!choices.length) continue;
          const dest = await pickCallDestination('このカードをコールするサークル', choices, rule.id, 'soul', false, {intent:'callDestination'});
          if (!dest) return false;
          const index = riddenSoulIndex;
          const originated=ctx.rideOrigin(own,'soul',index);
          takeFrom('soul', index);
          retire(own, [dest.slot],'drop',undefined,'rule');
          ctx.resetSlot(own, dest.slot);
          own.field[dest.slot] = rule.id;
          ctx.putRideOrigin(own,'field',dest.slot,originated);
          own.rested.delete(dest.slot);
          delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
          motions.push({ side, id: rule.id, from: 'soul', index, to: dest.slot, summon: true });
          addEntry(dest.slot,rule.id,'soul');
          moved++;
          continue;
        }
        if (s.op === 'call') {
          const source = { ドロップ: 'drop', 手札: 'hand', 山札: 'deck',ソウル:'soul' }[s.source], grades = new Set(), names = new Set(), selected = []; let total = 0;
          // 選択を先に完了する。コール先から退却したカードを同じ選択の候補に混ぜない。
          const pool = own[source].map((id, index) => option(id, index, source,{originated:ctx.rideOrigin(own,source,index)}));
          const destinationCount = rear.filter(slot => !own.locked.has(slot) && compiler.matchesRow(s.row, slot)).length;
          const limit = s.optional ? Math.min(s.count, destinationCount) : s.count;
          for (let i = 0; i < limit; i++) {
            const opts = pool.filter(o => !selected.includes(o) && /ユニット/.test(card(o.id).cardType || '') && (!s.normalNonSentinel || (card(o.id).cardType === 'ノーマルユニット' && !sentinel(card(o.id)))) && (s.maxGrade == null || Number(card(o.id).grade) <= s.maxGrade) && (s.minGrade == null || Number(card(o.id).grade) >= s.minGrade) && (!s.nameIncludes || normalizedName(card(o.id).name).includes(normalizedName(s.nameIncludes))) && (!s.distinctNames || !names.has(normalizedName(card(o.id).name))) && (!s.distinctGrade || !grades.has(Number(card(o.id).grade))) && (!s.totalDamage || total + Number(card(o.id).grade) <= own.damage.length));
            const finishLabel = s.optional && s.count > 1 ? (i ? i + '枚でコールを確定' : 'コールせずに終了') : undefined;
            const x = await pick('コールするユニット ' + (i + 1) + '/' + s.count, opts, s.optional, finishLabel,
              {intent:'callCard',callStep:s,remainingCalls:limit-i,totalGrade:total,selectedIds:selected.map(choice=>choice.id)});
            if (!x) { if (s.optional) break; return false; }
            selected.push(x); grades.add(Number(card(x.id).grade)); names.add(normalizedName(card(x.id).name)); total += Number(card(x.id).grade);
          }
          const destinations = new Set();
          for (const [i,x] of selected.entries()) {
            const dest = await pickCallDestination('コールするサークル', rear.filter(slot => !own.locked.has(slot) && !destinations.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot })), x.id, source, false,
              {intent:'callDestination',callStep:s,remainingIds:selected.slice(i+1).map(choice=>choice.id)}); if (!dest) return false; destinations.add(dest.slot);
            retire(own, [dest.slot],'drop',undefined,'rule'); ctx.resetSlot(own, dest.slot); own.field[dest.slot] = x.id; own.rested.delete(dest.slot); delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
            ctx.putRideOrigin(own,'field',dest.slot,x.originated);
            motions.push({ side, id: x.id, from: source, index: x.index, to: dest.slot, summon: true });
            addEntry(dest.slot,x.id,source);
          }
          for (const x of [...selected].sort((a, b) => b.index - a.index))takeFrom(source,x.index);
          if (source === 'deck') shuffleDeck();
          continue;
        }
        if (s.op === 'rearAttack' || s.op === 'removeRear') {
          const who = s.op === 'rearAttack' ? own : enemy, chosen = new Set();
          for (let i = 0; i < s.count; i++) {
            const opts = rear.filter(slot => who.field[slot] && !who.locked.has(slot) && !chosen.has(slot) && compiler.matchesRow(s.backOnly ? 'back' : s.row, slot) &&
              (who === own || !ctx.protectedRear(who, slot)) && (s.to !== 'bind' || ctx.canBind(who.field[slot]))).map(slot => option(who.field[slot], null, 'field', { side: who === own ? side : (side === 'player' ? 'opponent' : 'player'), slot }));
            if (s.op === 'removeRear' && !opts.length) break;
            const x = await pick('対象のユニット ' + (i + 1) + '/' + s.count, opts, s.optional); if (!x) { if (s.optional) break; return false; } chosen.add(x.slot);
            if (s.op === 'rearAttack') add(x.slot, { rearAttack: true, duration: s.duration }); else retire(who, [x.slot], s.to);
          } continue;
        }
        if (s.op === 'rowPower') { for (const slot of rear.filter(slot => slot.startsWith(s.row) && own.field[slot] && !own.locked.has(slot))) add(slot, { power: s.amount, duration: s.duration }); continue; }
        if (s.op === 'retireBothRows') {
          const slots = rear.filter(slot => compiler.matchesRow(s.row, slot));
          const batch = {};
          retire(own, slots, 'drop', batch); retire(enemy, slots, 'drop', batch); continue;
        }
        if (s.op === 'atBattleEnd') {
          if (!rule.battleEndEffects) return false;
          battleEndSteps.push(...s.steps); continue;
        }
        if (s.op === 'standSelf') { stand(rule.slot); continue; }
        if (s.op === 'standMarkedRear') {
          for (const slot of rear) {
            const id = own.field[slot];
            if (id && !own.locked.has(slot) && hasKakugetsuMarker(own, slot, cards) && ctx.grade(own, slot) === s.grade &&
              normalizedName(card(id).name).includes(normalizedName(s.nameIncludes))) stand(slot);
          }
          continue;
        }
        if (s.op === 'retireSelf') {
          if (rear.includes(rule.slot) && own.field[rule.slot] === rule.id && !own.locked.has(rule.slot)) retire(own, [rule.slot]);
          continue;
        }
        if (s.op === 'retireSelfCost') {
          if (!rear.includes(rule.slot) || own.field[rule.slot] !== rule.id || own.locked.has(rule.slot)) return false;
          retire(own, [rule.slot],'drop',undefined,'cost'); continue;
        }
          if (s.op === 'stats') {
          if(s.sourceMustRemain&&(own.field[effectiveSlot]!==rule.id||entries.some(entry=>entry.slot===effectiveSlot)))continue;
          if(rule.event==='guardianEnter'&&s.shield!=null)guardianBonus+=s.shield;
          else add(s.effectiveVanguard?'vanguard':effectiveSlot, { ...s });
          continue;
        }
        if(s.op==='allUnitPower'){for(const slot of ['frontLeft','vanguard','frontRight'])if(own.field[slot]&&!own.locked.has(slot))add(slot,{power:s.amount,duration:'turn'});continue;}
        if(s.op==='powerPerUnit'){const count=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)&&(!s.other||slot!==rule.slot)).length;add(rule.slot,{power:count*s.amount,duration:s.duration});continue;}
        if(s.op==='triggerPower'){own.driveTriggerPower=(own.driveTriggerPower||0)+s.amount;continue;}
        if(s.op==='restrictIntercept'){own.restrictIntercept=true;continue;}
        if (s.op === 'gauge') {
          own.gauge ??= []; moved = 0;
          for (let i = 0; i < s.count; i++) {
            const opts = [...rear.filter(slot => own.field[slot] && !own.locked.has(slot)).map(slot => option(own.field[slot], null, 'field', { slot })), ...own.hand.map((id, index) => option(id, index, 'hand'))];
            const x = await pick('時刻印ゲージに置くカード', opts); if (!x) return false;
            if(x.zone==='hand')moveCard('hand',x,'gauge');else retire(own,[x.slot],'gauge');
            moved++;
          } continue;
        }
        if (s.op === 'extraTurn') { for (let i = 0; i < s.count; i++)pendingTurns.push({ side, sourceId: rule.id, slot: rule.slot, drive: 0, skip: [] }); continue; }
        if (s.op === 'extraOptions') { if (!pendingTurns.length) return false; for (const t of pendingTurns) { t.drive = s.drive; t.skip = s.skip; } continue; }
        if (s.op === 'draw' || s.op === 'sc') { if (!draw(s.count, s.op === 'draw' ? 'hand' : 'soul')) return false; continue; }
        if(s.op==='ec'){own.energy=Math.min(10,(own.energy||0)+s.count);continue;}
        if (s.op === 'cc') {
          const count=Math.min(own.damageDown.size,s.count);
          for (let i = 0; i < count; i++) { const x = await pick('表向きにするダメージ', own.damage.map((id, index) => option(id, index, 'damage')).filter(o => own.damageDown.has(o.index))); if (!x) return false; own.damageDown.delete(x.index); }if(count)own.counterChargeTurn=state.turnNumber;continue;
        }
        const handled = await recipeStep(s.op);
        if (handled === null || !handled) return false;
      } return true;
    }
    return await steps(rule.program.steps) ? { pendingTurns, battleEndSteps, riddenSoulIndex, guardianBonus,pendingRide,orderActivations,guardianCalls,powerEvents,selectionEvents,damageEvents } : null;
  }
  return { execute, needsConfirmation, canPayOpeningCosts,meets };
})();
if (typeof module !== 'undefined') module.exports = MissionTextRuntime;
