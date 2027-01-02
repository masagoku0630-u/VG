/* テキストから確実に解釈できる能力と、複合能力の専用処理。未知の文章は実行しない。 */
const MissionSkillEngine = (() => {
  const norm = s => String(s || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
  const vita = '奇跡の運命王レザエル・ヴィータ', rez = '奇跡の運命者レザエル', veritas = '月の奇跡レザエル・ヴェリタス', ras = '無双の魔刃竜ヴァルガ・ドラグレス羅刹';
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : (typeof require === 'function' ? require('./mission-text-compiler.js') : null);
  const runtime = typeof MissionTextRuntime !== 'undefined' ? MissionTextRuntime : (typeof require === 'function' ? require('./mission-text-runtime.js') : null);
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : (typeof module !== 'undefined' ? require('../VGカードリスト/card-metadata.js') : null);
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  function create(state, cards, registrations, getPower) {
    const card = id => cards.get(id) || {}, name = id => norm(card(id).name), other = s => s === 'player' ? 'opponent' : 'player';
    const enabled = () => state.abilities !== false;
    const programsByEffect = new Map();
    function programs(effect = '') {
      if (!programsByEffect.has(effect)) programsByEffect.set(effect, compiler.compile(effect, registrations));
      return programsByEffect.get(effect);
    }
    const hasOp = (id, op) => programs(card(id).effect).some(p => p.ok && p.steps.some(step => step.op === op));
    function rideOrigin(who,zone,index){
      return zone==='rideDeck'||!!who.rideOrigins?.[zone]?.has(index);
    }
    function takeRideOrigin(who,zone,index){
      const originated=rideOrigin(who,zone,index);
      const positions=zone==='rideDeck'?who.rideDeckFaceUp:who.rideOrigins?.[zone];
      if(positions){
        positions.delete(index);
        if(Number.isInteger(index))for(const position of [...positions].sort((a,b)=>a-b)){
          if(position>index){positions.delete(position);positions.add(position-1);}
        }
      }
      return originated;
    }
    function putRideOrigin(who,zone,index,originated){
      if(zone==='rideDeck'){
        if(originated)(who.rideDeckFaceUp??=new Set()).add(index);
      }else if(originated){
        ((who.rideOrigins??={})[zone]??=new Set()).add(index);
      }
    }
    function transferRideOrigin(who,from,index,to){
      putRideOrigin(who,to,who[to].length,takeRideOrigin(who,from,index));
    }
    function appendToPile(who,to,id,originated){
      const destination=to==='deck'&&originated?'rideDeck':to;
      putRideOrigin(who,destination,who[destination].length,originated);
      who[destination].push(id);
      return destination;
    }
    function names(id, zone = 'V', who) {
      const out = [name(id)];
      const vanguard = who?.field.vanguard === id && zone === 'V';
      if (!enabled() || (vanguard && who.vanguardSilenced)) return out;
      if(vanguard&&who.heart)out.push(name(who.heart.id));
      if(who&&zone==='山札'&&name(who.field.vanguard).includes('グリードン')&&hasOp(id,'sarshalNames')){
        out.push(...who.soul.map(name).filter(n=>n.includes('デザイアデビル')));
      }
      if (vanguard && who.copiedVanguardId) out.push(name(who.copiedVanguardId));
      for (const line of (card(id).effect || '').split(/\r?\n/)) {
        const alias = /^【永】(?:【([^】]+)】)?:この(?:ユニット|カード)は「([^」]+)」としても扱(?:う|い、)/u.exec(line);
        if (alias && (!alias[1] || alias[1].split('/').some(scope => scope === zone || scope === '(' + zone + ')'))) out.push(norm(alias[2]));
      }
      return out;
    }
    function persona(oldId, newId,who) {
      const hasIcon = id => metadata ? metadata.personaIcon(card(id)) : card(id).personaRideIcon === true;
      if(enabled()&&hasOp(newId,'animusRide')&&Number(card(oldId).grade)===3&&names(oldId,'V',who).some(n=>n.includes('オディウム')||n.includes('アモルタ')))return true;
      return hasIcon(oldId) && hasIcon(newId) && names(oldId,'V',who).some(n => names(newId).includes(n));
    }
    function effectivePrograms(who,slot,id){
      if(slot==='vanguard'&&who.vanguardSilenced)return [];
      const compiled=[...programs(card(id).effect)];
      if(slot==='vanguard'&&who.field.vanguard===id){
        if(who.copiedVanguardId)compiled.push(...programs(card(who.copiedVanguardId).effect));
        if(hasOp(id,'leviEmpyrean'))for(const soulId of who.soul.filter(id=>name(id)==='無限の宿命者レヴィドラス'))for(const program of programs(card(soulId).effect).filter(p=>p.ok&&p.divine))if(!compiled.some(p=>p.text===program.text))compiled.push(program);
        if(hasOp(id,'bragNexusAura')&&state[state.turn]===who)for(const soulId of who.soul.filter(id=>names(id).includes('零の運命者ブラグドマイヤー')))for(const program of programs(card(soulId).effect).filter(p=>p.ok&&p.divine))if(!compiled.some(p=>p.text===program.text))compiled.push(program);
      }return compiled;
    }
    const infiniteTotal=who=>['own','enemy'].reduce((sum,scope)=>sum+Object.values(who.infiniteMarkers?.[scope]||{}).reduce((n,v)=>n+v,0),0);
    const onfallActive=who=>enabled()&&state[state.turn]===who&&grade(who,'vanguard')>=3&&name(who.field.vanguard).includes('レヴィドラス')&&infiniteTotal(who)>=3;
    const rideDiscardFree=(who,id)=>enabled()&&name(id)==='マンティサイス・ドラゴン'.replace(/\s/g,'')&&hasOp(who.field.vanguard,'scorpiaFreeRide')&&who.soul.some(id=>name(id)==='スタグニッパー・ドラゴン');
    function resetSlot(who, slot, dressDestination = 'drop') {
      if(slot==='vanguard'){delete who.copiedVanguardId;delete who.vanguardSilenced;}
      if(who.selectedByVanguard)delete who.selectedByVanguard[slot];
      if(who.stoodByAbility)delete who.stoodByAbility[slot];
      if(who.fusedUnits?.[slot]){
        for(const [index,id] of who.fusedUnits[slot].entries())appendToPile(who,'drop',id,who.fusedRideOrigins?.[slot]?.has(index));
        delete who.fusedUnits[slot];
        if(who.fusedRideOrigins)delete who.fusedRideOrigins[slot];
      }
      const dress = who.dressUnits?.[slot];
      if (dress) {
        const suendiDrop=['deck','bind'].includes(dressDestination)&&dress.cards.some(id=>hasOp(id,'suendiRelease'));
        if(dressDestination)for(const [index,id] of dress.cards.entries()){
          const originated=dress.rideOrigins?.has(index);
          appendToPile(who,dress.toDrop||suendiDrop?'drop':dressDestination,id,originated);
        }
        delete who.dressUnits[slot];
      }
      if (who.skillModifiers) delete who.skillModifiers[slot];
      if (who.attackCounts) delete who.attackCounts[slot];
      if (who.abilityCalled) delete who.abilityCalled[slot];
      if(who.enteredTurn)delete who.enteredTurn[slot];
      for (const key of Object.keys(who.skillUsed || {})) if (key.startsWith(slot + '|')) delete who.skillUsed[key];
    }
    function swapRear(who,slot,target){
      for(const values of [who.field,who.turnPower,who.critical,who.usedAbilities,who.skillModifiers,who.attackCounts,who.abilityCalled,who.enteredTurn,who.fusedUnits,who.fusedRideOrigins,who.dressUnits,who.selectedByVanguard,who.stoodByAbility]){
        if(!values)continue;const a=values[slot],b=values[target];delete values[slot];delete values[target];if(a!==undefined)values[target]=a;if(b!==undefined)values[slot]=b;
      }
      const originA=takeRideOrigin(who,'field',slot),originB=takeRideOrigin(who,'field',target);
      putRideOrigin(who,'field',slot,originB);putRideOrigin(who,'field',target,originA);
      const uses={};for(const [key,value]of Object.entries(who.skillUsed||{})){const prefix=key.split('|')[0];uses[(prefix===slot?target:prefix===target?slot:prefix)+key.slice(prefix.length)]=value;}who.skillUsed=uses;
      for(const flags of [who.rested,who.standRestricted]){const a=flags.delete(slot),b=flags.delete(target);if(a)flags.add(target);if(b)flags.add(slot);}
    }
    function onRide(who, oldId, newId) {
      resetSlot(who, 'vanguard'); const previous = !!who.release?.vanguard; who.release ??= {}; delete who.release.vanguard;
      if (enabled() && name(newId) === ras && ((name(oldId).includes('ヴァルガ') && name(oldId) !== name(newId)) || previous)) { who.release.vanguard = true; return true; } return false;
    }
    function granted(who, slot) {
      if (!enabled() || slot !== 'vanguard' || state[state.turn] !== who) return [];
      const source = name(who.field[slot]);
      const pool = source === vita ? who.soul : hasOp(who.field[slot], 'veritasAura') ? [...who.soul, ...who.drop] : [];
      return pool.filter(id => name(id) === rez).flatMap(id => (card(id).effect || '').split(/\r?\n/).filter(l => l.includes('【ディヴァインスキル】')));
    }
    function markKey(r) { return r.slot + '|' + r.kind + '|' + (r.text || ''); }
    function used(who, r) {
      if (r.divine && who.divineUsed) return true;
      if (!r.once) return false;
      const marks = r.orderIndex == null ? who.skillUsed : who.order[r.orderIndex]?.skillUsed;
      const key = r.orderIndex == null ? markKey(r) : r.text;
      return Object.hasOwn(marks || {}, key) && marks[key] === state.turnNumber;
    }
    function canRestOrder(who, index) {
      const order = who.order[index];
      return !!order && !order.faceDown&&!order.rested && !(who.magicRestRestricted && metadata?.isMagicOrder(card(order.cardId)));
    }
    function suppressesCalledAuto(id) {
      return programs(card(id).effect).some(rule => rule.ok && rule.event === 'continuous' &&
        compiler.matchesZone(rule.zones, 'order') && rule.steps.some(step => step.op === 'suppressCalledAuto'));
    }
    function orderEffects(who, op) {
      if (!enabled()) return [];
      return who.order.filter(order=>!order.faceDown).flatMap(order => programs(card(order.cardId).effect).flatMap(program =>
        program.ok && program.event === 'continuous' && compiler.matchesZone(program.zones, 'order') && !order.lostSkills?.has(program.text)
          ? program.steps.filter(step => step.op === op) : []));
    }
    const hasRace = (id, race) => String(card(id).race || '').normalize('NFKC').split(/[\s/、,]+/u).includes(race);
    const hasMoon = who => who.order.some(order => !order.faceDown&&name(order.cardId) === '月の門');
    const hasPrison=who=>who.order.some(order=>!order.faceDown&&hasOp(order.cardId,'prisonRelease'));
    const isBase=id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('基地')===true;
    const hasBase=who=>who.order.some(entry=>!entry.faceDown&&isBase(entry.cardId));
    const hasDuplicateRears=who=>{
      const units=rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)).map(slot=>name(who.field[slot]));
      return new Set(units).size<units.length;
    };
    const ahshaVanguard=who=>names(who.field.vanguard,'V',who).some(n=>n.includes('アーシャ'));
    const allowsOrderPlacement=(id,sourceId)=>!enabled()||!hasOp(id,'altisariaOnlyOrder')||name(sourceId).includes('アルティサリア')&&/ユニット/u.test(card(sourceId).cardType);
    function armsData(id){
      const match=/^([左右])神装備[\s\-‐‑–—―－]+「([^」]+)」/u.exec(card(id).effect||'');
      return match?{side:match[1]==='左'?'left':'right',name:norm(match[2])}:null;
    }
    const canEquip=(who,id)=>!!armsData(id)&&who.equipLockedTurn!==state.turnNumber&&names(who.field.vanguard,'V',who).includes(armsData(id).name);
    function pruneArms(who){
      const vanguardNames=names(who.field.vanguard,'V',who);
      for(const [armSide,entry] of Object.entries(who.arms||{}))if(!vanguardNames.includes(armsData(entry.id)?.name)){
        delete who.arms[armSide];
        putRideOrigin(who,'drop',who.drop.length,entry.originated);who.drop.push(entry.id);
      }
    }
    const vargaVanguard=who=>grade(who,'vanguard')>=3&&name(who.field.vanguard).includes('ヴァルガ');
    const uniqueRow=(who,slot)=>Object.entries(who.field).every(([otherSlot,id])=>otherSlot===slot||otherSlot==='vanguard'||(slot.startsWith('front')!==otherSlot.startsWith('front'))||who.locked.has(otherSlot)||name(id)!==name(who.field[slot]));
    const rezVanguard = who => grade(who, 'vanguard') >= 3 && name(who.field.vanguard).includes('レザエル');
    function called(who, slot) {
      const source = who.abilityCalled?.[slot];
      return source && source.turn === state.turnNumber ? source : null;
    }
    function recordAbilityCall(who, slot, sourceId, vanguard,origin) {
      who.abilityCalled ??= {};
      const record={ turn: state.turnNumber, phase:state.phase,sourceId, vanguard, grade: Number(card(sourceId).grade || 0),origin };
      who.abilityCalled[slot] = record;
      (who.abilityCallSources??=[]).push(record);
      if(vanguard)(who.selectedByVanguard??={})[slot]={turn:state.turnNumber,sourceId,kind:'call'};
      if(vanguard&&name(who.field[slot]).includes('幻真獣')){const grant=modifiers(who,'vanguard').find(m=>m.vaizCostGrant&&!m.used);if(grant){grant.used=true;(who.skillModifiers[slot]??=[]).push({autoCbDiscount:1,duration:'turn',owner:state.turn});}}
      (who.enteredTurn??={})[slot]=state.turnNumber;
      who.abilityCallCount = (who.abilityCallCount || 0) + 1;
      who.unitsEnteredThisTurn = (who.unitsEnteredThisTurn || 0) + 1;
    }
    const calledByVanguard = (who, slot, rezOnly = false) => { const source = called(who, slot); return !!source?.vanguard && source.grade >= 3 && (!rezOnly || name(source.sourceId).includes('レザエル')); };
    const isSentinel = id => programs(card(id).effect).some(p => p.ok && p.event === 'deckRule' && p.sentinel) || /【永】[:：]守護者/.test(card(id).effect || '');
    function recipeEligible(op, who, slot, id, ctx, sourceZone) {
      switch (op) {
        case 'moonToken': return name(state.ridden?.toId) === rez && Number(card(state.ridden?.toId).grade) === 3;
        case 'ventesta': return name(state.ridden?.toId) === '真勇の騎士アゼンシオル';
        case 'flavAttack': return hasMoon(who) && grade(state[other(ctx.side || state.turn)], 'vanguard') >= 3;
        case 'flavStand': return hasMoon(who) && name(who.field.vanguard) === veritas && ctx.attackerSlot === 'vanguard' && slot.startsWith('front') && called(who, slot)?.vanguard && who.vanguardStoodTurn !== state.turnNumber && !who.rested.has(slot) && who.drop.filter(id => name(id).includes('幻真獣')).length >= 2;
        case 'orcadesAttack': case 'refistolAttack': case 'nilberisEnd': case 'noviaEnter': return rezVanguard(who);
        case 'noviaAttack': return rezVanguard(who) && ctx.targetGrade >= 3;
        case 'exaltedCall': return state[state.turn] === who && grade(who, 'vanguard') >= 2 && sourceZone === 'drop';
        case 'nilberisEnter': return calledByVanguard(who, slot);
        case 'savelusEnter': case 'savelusEnd': return calledByVanguard(who, slot, true);
        case 'soelBoost': return who.damageDown.size > 0 && ctx.attackerSlot === 'vanguard' && rezVanguard(who);
        case 'soelProtect': return who.field[ctx.targetSlot] && name(who.field[ctx.targetSlot]).includes('レザエル') && grade(who, ctx.targetSlot) >= 3;
        case 'orcadesEnter': case 'imperviousRear': case 'imperviousGuard': return rezVanguard(who) || who.rideDeck.some(id => name(id).includes('レザエル') && Number(card(id).grade) === 3);
        case 'amortaGuard':return who.bind.filter((id,index)=>who.bindDown?.has(index)||canMoveBound(id)).length>=2;
        case 'amortaRide':return who.drop.some(cardId=>names(id,'V',who).includes(name(cardId)));
        case 'recoverDiscard':return ctx.discard&&who.drop[ctx.discard.index]===ctx.discard.id&&(sourceZone!=='drop'||ctx.discard.index!==Number(slot.slice(5)));
        case 'shuuraRecall':case 'vargaVanguardPower':case 'vargaRecover':case 'stormRecall':return ctx.transition?.reason==='effect'&&ctx.transition.causeSide===ctx.side&&ctx.transition.causeSlot==='vanguard'&&name(ctx.transition.causeId).includes('ヴァルガ')&&Number(card(ctx.transition.causeId).grade)>=3;
        case 'rokuseiDraw':{
          const column=slot.replace(/^front|^back/u,'');
          const expected=ctx.transition?.side===ctx.side?column:column==='Left'?'Right':column==='Right'?'Left':column;
          return state[state.turn]===who&&ctx.transition?.from?.startsWith('front')&&ctx.transition.from.slice(5)===expected;
        }
        case 'midhatDraw':return ctx.transition?.side===ctx.side;
        case 'zalvaStood':return ctx.transition?.side===ctx.side&&ctx.transition.slot==='vanguard'&&state.phase==='battle'&&vargaVanguard(who);
        case 'phantomGabeCall':return rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)).length>=2;
        case 'piasBind':return ctx.transition?.causeSide===ctx.side&&ctx.transition?.causeSlot==='vanguard'&&name(ctx.transition.causeId).includes('ガブエリウス')&&Number(card(ctx.transition.causeId).grade)>=3;
        case 'wolbreesiaRear':case 'wolbreesiaGuard':return grade(who,'vanguard')===4||who.hand.some(id=>Number(card(id).grade)===4);
        case 'wolbreesiaDiscard':return Number(card(state.ridden?.toId).grade)===3;
        case 'tarnuCall':return state.phase==='ride'&&grade(who,'vanguard')>=3&&name(who.field.vanguard).includes('マグノリア');
        case 'mapleStand':case 'lettusStand':{
          const mate={backLeft:'frontLeft',backCenter:'vanguard',backRight:'frontRight'}[slot];
          return !!mate&&who.rested.has(slot)&&ctx.transition?.side===ctx.side&&ctx.transition.slot===mate;
        }
        case 'fularsCall':return who.soul.length>0||rear.every(slot=>who.locked.has(slot)||name(who.field[slot])!==name(id));
        case 'sviaRest':return !who.rested.has(slot);
        case 'zolgaScavenger':return rear.some(slot=>who.field[slot]&&!who.locked.has(slot));
        case 'baticalCall':return ctx.transition?.side!==ctx.side;
        case 'empusaStand':return who.rested.has(slot);
        case 'preziaCall':return name(who.field.vanguard)==='魔宝竜皇ドラジュエルド・マグナス'||who.rideDeck.some(id=>name(id)==='魔宝竜皇ドラジュエルド・マグナス');
        case 'preziaDraw':return rear.some(other=>other!==slot&&who.field[other]&&!who.locked.has(other)&&/魔石竜|魔宝竜/u.test(name(who.field[other])));
        case 'taserRest':return ctx.enterFrom!=='hand'&&rear.includes(ctx.enteredSlot);
        case 'luminoelShield':return rear.some(slot=>!who.locked.has(slot)&&name(who.field[slot])==='夜影兵');
        case 'zamuStand':return slot.startsWith('back')&&slot!=='backCenter'&&ctx.transition?.side===ctx.side&&ctx.transition.slot==='front'+slot.slice(4);
        case 'equipFromDrop':return state.phase!=='main'||who.drop.some(id=>canEquip(who,id));
        case 'samadhiEquip':return ['hand','drop'].some(zone=>who[zone].some(id=>canEquip(who,id)));
        case 'clotzRide':return who.scout.some(cardId=>Number(card(cardId).grade)===3&&name(cardId)!==name(id)&&allowsRide(who,cardId))&&
          rear.filter(slot=>!who.locked.has(slot)&&name(who.field[slot]).includes('英勇')).length>=2;
        case 'forierSwap':return !who.rested.has(slot)&&[['frontLeft','backLeft'],['frontRight','backRight']].some(pair=>pair.every(slot=>who.field[slot]&&!who.locked.has(slot)));
        case 'euryantheOperate':return ctx.transition?.causeSlot==='vanguard'&&ctx.transition.causeSide===ctx.side&&
          name(ctx.transition.causeId).includes('ヴェルストラ')&&String(card(ctx.transition.causeId).effect).includes('【ディヴァインスキル】')&&
          who.order[ctx.transition.orderIndex]?.placedTurn!==state.turnNumber;
        case 'youthRideRecover':return Number(card(state.ridden?.toId).grade)===3&&String(card(state.ridden?.toId).effect||'').includes('ドラグドレス');
        case 'youthDragEnter':return ctx.enterFrom==='dragDress';
        case 'vanishingCall':return state.phase!=='battle';
        case 'belleOrderPower':return !!ctx.orderUse&&(ctx.orderUse.event==='normalOrder'?metadata.normalizeOrderSubtype(card(ctx.orderUse.id)).orderSubtype?.split('/').includes('極大魔法'):ctx.orderUse.event==='main'&&metadata.isMagicOrder(card(ctx.orderUse.id)));
        case 'freeMagic':return who.order.some(order=>!order.faceDown&&!order.rested&&metadata.isMagicOrder(card(order.cardId)));
        case 'nilsPower':return ctx.attackerSide===ctx.side&&ctx.attackerSlot==='vanguard'&&ctx.attackerGrade>=3;
        case 'inletStand':return who.battleCount===1;
        case 'phantomZerisRecycle':return !who.phantomZerisUsed&&['soul','drop'].some(zone=>who[zone].some(id=>metadata.isKakugetsuOrder(card(id))&&canBind(id,true)));
        case 'altisariaMusic':return rear.some(slot=>who.field[slot]&&!who.locked.has(slot)&&!who.rested.has(slot))&&['hand','soul','drop'].some(zone=>who[zone].some(id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('楽装')));
        case 'altisariaExtra':return ['vanguard','frontLeft','frontRight'].every(slot=>!who.field[slot]||who.rested.has(slot));
        case 'rishiaCall':return rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)).length>=2;
        case 'rishiaGuard':return ctx.targetSlot==='vanguard';
        case 'unicaFlip':return who.order.some(order=>!order.faceDown&&card(order.cardId).triggerType==='クリティカル');
        case 'outburstSearch':return who.damage.length>who.damageDown.size&&(name(who.field.vanguard).includes('アルファルド')&&grade(who,'vanguard')>=3||who.rideDeck.some(id=>name(id).includes('アルファルド')&&Number(card(id).grade)===3));
        case 'outburstPower':return (who.phantomUses||[]).some(id=>name(id).includes('アルファルド')&&Number(card(id).grade)>=3);
        case 'researchLab':return who.rideDeck.some(id=>name(id).includes('ゾルガ')&&Number(card(id).grade)===3);
        case 'skullCall':return name(ctx.enteredId).includes('魔獣合成体ユーバーメンシュ')&&rear.every(slot=>name(who.field[slot])!==name(id));
        case 'researchHendrina':return who.orderPlacedTurn!==state.turnNumber&&who.order.some(o=>!o.faceDown&&name(o.cardId)==='リグレイン生命創成研究所')&&who.order.every(o=>o.faceDown||name(o.cardId)!==name(id));
        case 'algrProducts':return who.hand.some(id=>metadata.normalizeOrderSubtype(card(id)).orderSubtype?.split('/').includes('プロダクト'));
        case 'systemCode':return who.rideDeck.some(id=>name(id).includes('インバルディオ')&&Number(card(id).grade)===3);
        case 'systemDamage':return state.turn!==ctx.side;
        case 'vinstarDrive':return who.rearDriveCheckedTurn!==state.turnNumber;
        case 'racioneReplace':return name(ctx.sourceId).includes('オールデン')&&Number(card(ctx.sourceId).grade)>=3&&who.field[slot]===ctx.enteredId;
        case 'lightPower':{const other=({frontLeft:'backLeft',backLeft:'frontLeft',frontRight:'backRight',backRight:'frontRight'})[slot];return !!other&&!!who.field[other]&&!who.locked.has(other);}
        case 'elmacPower':return Object.entries(who.field).some(([slot,id])=>!who.locked.has(slot)&&name(id).includes('オールデン'));
        case 'rishiaSoul':return !ctx.boosted&&rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)).length>=2;
        case 'rishiaSoulPower':case 'almeriaStand':case 'baratialCharge':return ctx.transition?.causeSide===ctx.side&&ctx.transition?.causeSlot==='vanguard'&&name(ctx.transition.causeId).includes('リシアフェール')&&(op==='baratialCharge'||Number(card(ctx.transition.causeId).grade)>=3);
        case 'elverinaStand':return ['frontLeft','frontRight'].every(site=>site===slot||!who.field[site]||who.locked.has(site));
        case 'draconisBind':return who.drop.some(id=>card(id).cardType==='ノーマルユニット'&&canBind(id))||rear.some(slot=>who.field[slot]&&!who.locked.has(slot)&&card(who.field[slot]).cardType==='ノーマルユニット'&&canBind(who.field[slot]));
        case 'servantReturn':return state.turn===ctx.side&&ctx.transition?.causeSide===ctx.side&&ctx.transition?.causeSlot==='vanguard'&&name(ctx.transition.causeId).includes('リィエル');
        case 'tigratToken':return who.rideDeck.some(id=>name(id).includes('リィエル')&&Number(card(id).grade)===3);
        case 'gaugeUnitCall':return !!who.drop.length&&who.order.some(o=>!o.faceDown&&name(o.cardId)==='時辰儀・宿命之翼');
        case 'ultSearch':return who.ultSearchedTurn!==state.turnNumber&&ctx.transition?.causeSide===ctx.side&&ctx.transition?.causeSlot==='vanguard'&&name(ctx.transition.causeId).includes('リィエル')&&Number(card(ctx.transition.causeId).grade)>=3;
        case 'ultiniasAttack':return who.selectedByVanguard?.[slot]?.turn===state.turnNumber||called(who,slot)&&name(called(who,slot).sourceId)===name(id);
        case 'yuikaPower':return ctx.enteredSlot!==slot&&({vanguard:'Center',backCenter:'Center',frontLeft:'Left',backLeft:'Left',frontRight:'Right',backRight:'Right'})[ctx.enteredSlot]===({vanguard:'Center',backCenter:'Center',frontLeft:'Left',backLeft:'Left',frontRight:'Right',backRight:'Right'})[slot];
        case 'fransettePower':return ctx.sourceSlot==='vanguard'&&name(ctx.sourceId).includes('クリスレイン')&&Number(card(ctx.sourceId).grade)>=3;
        case 'tormanaCall':return new Set(who.soul.map(name)).size>=2;
        case 'avellajennaPower':return who.divineUsed&&name(who.divineUsedId).includes('クリスレイン');
        case 'ultiniasCall':return who.divineUsedTurn===state.turnNumber&&who.divineUsedBattle===who.battleCount&&ctx.attackerSide===ctx.side&&ctx.attackerGrade>=3&&name(ctx.attackerId).includes('クリスレイン');
        case 'leviMarkerPower':return (who.infiniteMarkers?.[ctx.attackerSide===ctx.side?'own':'enemy']?.[ctx.boostEvent?ctx.boostSlot:ctx.attackerSlot]||0)>0;
        case 'empyreanMarkers':return who.hand.length>0||who.damage.length>who.damageDown.size;
        case 'markyDraw':return infiniteTotal(who)>0||who.damage.length>who.damageDown.size;
        case 'algrOperate':return who.order.some(o=>!o.faceDown&&name(o.cardId).includes('裁秤')&&programs(card(o.cardId).effect).some(p=>p.ok&&p.event==='operate'));
        case 'rovlDamage':return slot==='backCenter'&&!who.rovlUsed&&who.persona>0&&state[other(ctx.side)].damage.length<=4;
        case 'bragNexusMain':return who.soul.filter(id=>canBind(id)).length>=4||who.soul.some(id=>name(id).includes('ブラグドマイヤー')&&Number(card(id).grade)>=3&&canBind(id));
        case 'zamugCritical':return critical(who,slot)<=1;
        case 'oneHitBind':case 'bombBind':return ctx.transition?.causeSide===ctx.side&&canBind(id);
        case 'alwimEnd':return slot.startsWith('back')&&who.bragDivineCriticalTurn===state.turnNumber;
        case 'bombAttack':return who.bindDown.size>=4||who.energy>=2;
        case 'griStand':return who.divineUsed&&name(who.divineUsedId).includes('ブラグドマイヤー')&&who.rearStoodTurn!==state.turnNumber;
        case 'wanderingDragon':return ctx.orderUse?.event==='normalOrder';
        case 'shadowPower':return ['normalOrder','blitz','setOrder'].includes(ctx.orderUse?.event);
        case 'maskRecover':return ['hand','soul','drop'].some(zone=>who[zone].some(cardId=>name(cardId).includes('ゾルガ')&&name(cardId)!==name(id)));
        case 'dragonBoneCall':return !!who.ryujuMarkers?.size&&rear.some(slot=>who.field[slot]&&!who.locked.has(slot));
        case 'maskSkillRide':return grade(who,'vanguard')===3&&!name(who.field.vanguard).includes('マスクス')&&who.hand.some(id=>name(id).includes('マスクス')&&Number(card(id).grade)===3&&allowsRide(who,id));
        case 'shukuenRecover':return name(state.ridden?.toId).includes('ゾルガ')&&String(card(state.ridden?.toId).effect).includes('ディヴァインスキル');
        case 'florenceAttack':return who.deck.length>=2;
        case 'deepSeaRecover':return rear.filter(site=>site!==slot&&who.field[site]&&!who.locked.has(site)).length>=2;
        case 'vaizGate':return who.order.some(o=>!o.faceDown&&name(o.cardId)==='月の門'&&programs(card(o.cardId).effect).some(p=>p.ok&&p.event==='main'));
        case 'iltideStand': {
          if(!slot.startsWith('back')||!who.rested.has(slot))return false;
          if(ctx.enteredSlot)return rear.includes(ctx.enteredSlot)&&ctx.enteredSlot!==slot;
          const front={backLeft:'frontLeft',backCenter:'vanguard',backRight:'frontRight'}[slot];
          return ctx.transition?.slot===front;
        }
        case 'wolffrontDraw':return who.gauge.length>=4||who.energy>=2;
        case 'wolffrontPower':return ctx.transition?.causeEvent==='main'&&ctx.transition.causeSlot==='vanguard'&&
          ctx.transition.causeSide===ctx.side&&name(ctx.transition.causeId).includes('インバルディオ')&&
          Number(card(ctx.transition.causeId).grade)>=3;
        case 'squirrelMove':return rear.some(slot=>slot.startsWith('back')&&!who.field[slot]&&!who.locked.has(slot));
        case 'frenelGate':return who.rideDeck.some(id=>name(id).includes('ヴェイズルーグ')&&Number(card(id).grade)===3);
        case 'angboldExchange':return who.order.some(o=>!o.faceDown&&name(o.cardId).includes('幻真獣')&&name(o.cardId)!==name(id));
        case 'angboldUnlock':return ctx.attackerSide===ctx.side&&ctx.attackerSlot==='vanguard'&&name(ctx.attackerId).includes('ヴェイズルーグ')&&who.mythDeckBattle!==who.battleCount;
        default: return true;
      }
    }
    function allowsRide(who, id) {
      if(enabled()&&hasOp(id,'waywardRestriction'))return false;
      if(enabled()&&who.ahshaCrest&&Number(card(id).grade)>=3&&!name(id).includes('アーシャ'))return false;
      if(enabled()&&hasOp(id,'greedonMaskRide')&&(grade(who,'vanguard')!==3||!name(who.field.vanguard).includes('グリードン')))return false;
      if(enabled()&&hasOp(id,'angboldRestriction'))return false;
      if (enabled() && !who.vanguardSilenced && hasOp(who.field.vanguard,'zephiRideRestriction')
        && !name(id).includes('ゼフィロギィラ')) return false;
      if (enabled() && hasOp(id, 'veritasRide') && !name(who.field.vanguard).includes('レザエル')) return false;
      if (orderEffects(who, 'moonRide').length && name(id) !== veritas) return false;
      if(orderEffects(who,'researchRide').length&&Number(card(id).grade)>=3&&!name(id).includes('ゾルガ'))return false;
      if(orderEffects(who,'systemRide').length&&Number(card(id).grade)>=3&&!name(id).includes('インバルディオ'))return false;
      if(orderEffects(who,'odiuRideRestrict').length&&Number(card(id).grade)>=3&&!name(id).includes('リィエル'))return false;
      if(enabled()&&hasOp(id,'animusRide')&&(grade(who,'vanguard')!==3||!names(who.field.vanguard,'V',who).some(n=>n.includes('オディウム')||n.includes('アモルタ'))))return false;
      if(enabled()&&hasOp(id,'maskRideRestrict')&&(grade(who,'vanguard')!==3||!name(who.field.vanguard).includes('ゾルガ')))return false;
      return orderEffects(who, 'restrictRide').every(step => Number(card(id).grade) < step.minGrade || name(id) === norm(step.name));
    }
    function allowsCall(who,id,zone,index){return !enabled()||!hasOp(id,'angboldRestriction')||zone==='order'&&who.order[index]?.unlockedTurn===state.turnNumber;}
    const allowsNormalCall=(who,id,index)=>allowsCall(who,id,'hand',index)&&(!enabled()||!hasOp(id,'waywardRestriction'));
    const reforgedBind=(next,previous)=>enabled()&&hasOp(next,'reforgedBind')&&Number(card(previous).grade)===3&&name(previous).includes('反抗黎騎');
    function gainsBoostIntercept(who, id) {
      return card(id).cardType === 'ノーマルユニット' && orderEffects(who, 'grantBoostIntercept').some(step => name(id) !== norm(step.exceptName) && hasRace(id, step.race));
    }
    function isFriend(who,slot){
      if(!enabled()||!who.field[slot]||who.locked.has(slot))return false;
      const otherSlot=({vanguard:'backCenter',backCenter:'vanguard',frontLeft:'backLeft',backLeft:'frontLeft',frontRight:'backRight',backRight:'frontRight'})[slot];
      return !!otherSlot&&!!who.field[otherSlot]&&!who.locked.has(otherSlot)&&((slot!=='vanguard'&&hasOp(who.field[slot],'friend'))||(otherSlot!=='vanguard'&&hasOp(who.field[otherSlot],'friend')));
    }
    function conditionApplies(who,slot,id,condition,context={}){
      const side=who===state.player?'player':'opponent';
      return runtime.meets(condition,{own:who,enemy:state[other(side)],rule:{...context,slot,id},grade,state,cards,side,names:(id)=>names(id,'V',who),hasRace,isUnison,isParadise,hasPrison});
    }
    const isUnison=who=>enabled()&&(modifiers(who,'vanguard').some(m=>m.unison)||!who.vanguardSilenced&&hasOp(who.field.vanguard,'unisonState'));
    const isParadise=(who,side=who===state.player?'player':'opponent')=>enabled()&&state.turn===side&&!who.vanguardSilenced&&hasOp(who.field.vanguard,'nanacrilWorld')&&
      rear.filter(slot=>!who.locked.has(slot)&&name(who.field[slot]).includes('楽園を訪れし者')).length>=3;
    const standingSoulTargets=who=>rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)&&!who.rested.has(slot)&&!modifiers(who,slot).some(m=>m.noSoulByVanguard));
    const troymentRear=(who,slot)=>enabled()&&!who.vanguardSilenced&&rear.includes(slot)&&name(who.field[slot]).includes('リアノーン')&&hasOp(who.field.vanguard,'troymentRear');
    const isCrossDressed=(who,slot)=>who.dressUnits?.[slot]?.type==='crossOverDress'&&who.dressUnits[slot].cards.length>0&&!who.locked.has(slot);
    const stravaFront=who=>enabled()&&!who.vanguardSilenced&&name(who.field.vanguard).includes('ニルヴァーナ')&&state[state.turn]===who?
      rear.filter(slot=>slot.startsWith('front')&&isCrossDressed(who,slot)&&hasOp(who.field[slot],'stravaAura')).length:0;
    function keyword(who,slot,type,rearOnly=false){
      const id=who.field[slot];
      return enabled()&&programs(card(id).effect).some(p=>p.ok&&p.event==='continuous'&&compiler.matchesZone(p.zones,slot)&&
        conditionApplies(who,slot,id,p.condition)&&p.steps.some(s=>s.op==='grantKeyword'&&s.keyword===type&&(!rearOnly||s.rearIntercept)&&
          (s.turn==='both'||(s.turn==='相手')!==(state[state.turn]===who))));
    }
    const gainsBoost = (who, slot) => keyword(who,slot,'ブースト') || troymentRear(who,slot) || (enabled() && hasOp(who.field[slot], 'exaltedBoost') && (who.abilityCallCount || 0) > (called(who, slot) ? 1 : 0)) || (enabled()&&hasOp(who.field[slot],'zalvaAura')&&vargaVanguard(who)&&uniqueRow(who,slot))||(enabled()&&state[state.turn]===who&&who.gauge.length>=4&&hasOp(who.field[slot],'araneaAura'))||(enabled()&&hasOp(who.field[slot],'lightBoost')&&Object.entries(who.field).some(([site,id])=>!who.locked.has(site)&&name(id).includes('オールデン')))||modifiers(who,slot).some(m=>m.boost);
    const keraBoost=(who,slot)=>enabled()&&hasOp(who.field[slot],'keraProtect')&&ahshaVanguard(who)&&hasDuplicateRears(who);
    function hasBoost(who, slot) {
      const id = who.field[slot];
      if (!id) return false;
      const shadowSoldier = name(id) === '夜影兵' && metadata.isAbilityExternalCard(card(id));
      return Number(card(id).grade) <= 1 || shadowSoldier || gainsBoostIntercept(who,id) || gainsBoost(who,slot) || keraBoost(who,slot);
    }
    const isUnitized=(who,slot)=>modifiers(who,slot).some(m=>m.unitized);
    const gainsIntercept = (who, id) => enabled() && hasOp(id, 'flavShield') && hasMoon(who);
    const patriarch=who=>enabled()&&!who.vanguardSilenced&&hasOp(who.field.vanguard,'patriarchAura');
    const patriarchActive=who=>patriarch(who)&&grade(who===state.player?state.opponent:state.player,'vanguard')>=3;
    const canInterceptRear=(who,slot)=>keyword(who,slot,'インターセプト',true)||
      (rear.includes(slot)&&(patriarchActive(who)||isUnison(who)&&hasOp(who.field[slot],'rearInterceptPermission'))&&(Number(card(who.field[slot]).grade)===2||keyword(who,slot,'インターセプト')));
    const rearPersona=who=>enabled()&&grade(who,'vanguard')===3&&name(who.field.vanguard).includes('マグノリア')&&
      rear.some(slot=>!who.locked.has(slot)&&hasOp(who.field[slot],'serolPersona'));
    function orderShield(who, id) {
      const enemy=who===state.player?state.opponent:state.player;
      return (enabled() && hasOp(id, 'flavShield') ? 10000 : 0) + (enabled()&&hasOp(id,'dropDefense')&&enemy.drop.length>=4?(enemy.drop.length>=8?10000:5000):0) + (enabled()&&name(id).includes('LettiaMateS')?modifiers(who,'vanguard').reduce((sum,m)=>sum+(m.lettiaShield||0),0):0)+(enabled()&&card(id).triggerType==='クリティカル'?modifiers(enemy,'vanguard').reduce((sum,m)=>sum+(m.enemyCriticalShield||0),0):0)+ orderEffects(who, 'raceShield').filter(step => Number(card(id).grade) >= step.minGrade && name(id).includes(norm(step.nameIncludes)) && hasRace(id, step.race))
        .reduce((sum, step) => sum + step.amount, 0);
    }
    function markedRearEffects(who, slot) {
      const id = who.field[slot];
      if (!rear.includes(slot) || !id || who.locked.has(slot) || !(who.markers?.[slot] || []).some(marker => metadata.isKakugetsuOrder(card(marker)))) return [];
      return orderEffects(who, 'markedRearProtection').filter(step => name(id).includes(norm(step.nameIncludes)) && grade(who, slot) === step.grade);
    }
    const protectedRear = (who, slot) => markedRearEffects(who, slot).length > 0||modifiers(who,slot).some(m=>m.cannotSelectEnemy)||
      enabled()&&(hasOp(who.field[slot],'unselectableRear')||hasOp(who.field[slot],'keraProtect')&&ahshaVanguard(who)||isCrossDressed(who,slot)&&hasOp(who.field[slot],'crossDressProtection'));
    const retireProtected=(who,slot,owner,active)=>enabled()&&((who!==owner&&modifiers(who,slot).some(m=>m.protectRetire))||(hasOp(who.field[slot],'uniqueFrontProtection')&&active&&slot.startsWith('front')&&uniqueRow(who,slot))||
      (who===owner&&hasOp(who.field[slot],'zalvaAura')&&vargaVanguard(who)&&uniqueRow(who,slot)));
    const canBind = (id,phantom=false) => !enabled() || !programs(card(id).effect).some(p => p.ok && p.event === 'restriction' && p.steps.some(step => step.op === 'protectBind'||(!phantom&&step.op==='phantomBindOnly')));
    const canMoveBound=id=>!enabled()||!hasOp(id,'protectBound');
    function available(event, ctx = {}) {
      if (!enabled() || state.result) return []; const side = ctx.side || state.turn, who = state[side]; if (!who) return [];
      if (event === 'main' && (state.turn !== side || state.phase !== 'main')) return [];
      const result = [];
      const enemy = state[other(side)];
      function add(rule) {
        rule = {
          side, event, targetSlot: ctx.targetSlot, battleEndEffects: ctx.battleEndEffects,
          attackerId: ctx.attackerId, attackerSlot: ctx.attackerSlot, attackerSide: ctx.attackerSide, attackerGrade: ctx.attackerGrade, targetGrade: ctx.targetGrade, boostId: ctx.boostId,boostSlot:ctx.boostSlot,boostEvent:ctx.boostEvent, boosted:ctx.boosted, enterFrom: ctx.enterFrom, transition:ctx.transition,discard:ctx.discard,orderUse:ctx.orderUse,enteredId:ctx.enteredId,enteredSlot:ctx.enteredSlot,damageId:ctx.damageId,replacedId:ctx.replacedId,sourceId:ctx.sourceId,sourceSlot:ctx.sourceSlot,armSide:ctx.armSide,equippedId:ctx.equippedId,...rule
        };
        if (!used(who, rule)) result.push(rule);
      }
      if (['battleEnd', 'boostEnd'].includes(event)) {
        for (const effect of ctx.battleEndEffects || []) {
          const { id, slot, text, steps } = effect;
          const resolveRetirement = steps.some(step => step.op === 'retireSelf');
          if ((effect.event || 'battleEnd') !== event || effect.side !== side || slot !== ctx.slot || (!resolveRetirement && (who.field[slot] !== id || who.locked.has(slot)))) continue;
          if(!runtime.canPayOpeningCosts(steps,who,cards,{canBind,sourceId:id}))continue;
          add({
            id, slot, text, title: (event === 'boostEnd' ? 'ブースト時能力' : 'アタック時能力') + 'のバトル終了時処理', kind: 'program',
            program: { steps }, pendingEffect: effect, optional: steps.some(step => ['retireSelfCost','selfCost','cost','chooseCost'].includes(step.op))
          });
        }
      }
      function addPrograms(slot, id, orderIndex = null, sourceZone = null, sourceIndex = null) {
        const scope = sourceZone==='arms'||sourceZone==='heart'?'vanguard':sourceZone || (orderIndex === null ? slot : 'order');
        const compiled = event==='ridden'?programs(card(id).effect):effectivePrograms(who,slot,id);
        const order = orderIndex === null ? null : who.order[orderIndex];
        if(order?.faceDown)return;
        const suppressCalledAuto = !!order && suppressesCalledAuto(id);
        for (const originalProgram of compiled) {
          let program=originalProgram;
          const discountKey=event==='main'?'actCbDiscount':event!=='continuous'?'autoCbDiscount':null;
          if(!sourceZone&&!order&&discountKey&&program.ok){
            const discount=modifiers(who,slot).reduce((sum,m)=>sum+(m[discountKey]||0),0);
            if(discount){
              const reduce=steps=>steps.map(step=>step.op==='cost'&&step.zone==='damage'?{...step,count:Math.max(0,step.count-discount)}:{...step,...(step.steps?{steps:reduce(step.steps)}:{}),...(step.options?{options:reduce(step.options)}:{})});
              program={...program,steps:reduce(program.steps)};
            }
          }
          if (!program.ok || (program.event !== event && !(event === 'rideDiscard' && program.event === 'handDiscard')) || !compiler.matchesZone(program.zones, scope)) continue;
          if(!!program.armsSource!==(sourceZone==='arms'))continue;
          if(!!program.heartSource!==(sourceZone==='heart'))continue;
          if(program.sharedOnce&&who.sharedSkillUsed?.[program.text]===state.turnNumber)continue;
          if (['rezDivine','rasRelease','rasAttack','rasDivine'].includes(program.steps.at(-1)?.op) || !recipeEligible(program.steps.at(-1)?.op, who, slot, id, ctx, sourceZone)) continue;
          if (event === 'battleEnd' && ctx.attackerId && ctx.attackerId !== id) continue;
          if (['boost', 'boostEnd'].includes(event) && (ctx.slot !== slot || ctx.boostId !== id)) continue;
          const enterFrom = event === 'guardianEnter' ? state.guarding?.cards[sourceIndex]?.source : ctx.enterFrom;
          if (program.enterFrom && program.enterFrom !== enterFrom) continue;
          if(program.ownTurn&&state.turn!==side)continue;
          if(program.phaseOnly&&(program.phaseOnly==='notBattle'?state.phase==='battle':state.phase!==program.phaseOnly))continue;
          if(program.rideFromGrade!=null&&Number(card(ctx.rideFrom).grade)!==program.rideFromGrade)continue;
          if(program.enterBy){const source=called(who,slot);if(program.enterBy.notUnit){if(source&&/ユニット/.test(card(source.sourceId).cardType||''))continue;}else if(!source||program.enterBy.vanguard&&!source.vanguard||source.grade<program.enterBy.min||program.enterBy.name&&!name(source.sourceId).includes(norm(program.enterBy.name)))continue;}
          if(program.targetMinGrade&&!(ctx.targetGrade>=program.targetMinGrade))continue;
          if(program.boostRestricted){const target=program.boostRestricted;if(!ctx.attackerSlot||target.vanguard&&ctx.attackerSlot!=='vanguard'||target.rear&&ctx.attackerSlot==='vanguard'||grade(who,ctx.attackerSlot)<target.min||target.name&&!name(ctx.attackerId).includes(norm(target.name)))continue;}
          if (program.boostTarget && (!ctx.attackerSlot || who.field[ctx.attackerSlot] !== ctx.attackerId ||
            grade(who, ctx.attackerSlot) < program.boostTarget.minGrade || !hasRace(ctx.attackerId, program.boostTarget.race))) continue;
          if (program.attackTarget && (!ctx.attackerId || !(ctx.attackerGrade >= program.attackTarget.minGrade) ||
            program.attackTarget.race&&!hasRace(ctx.attackerId, program.attackTarget.race)||
            program.attackTarget.ownVanguard&&(ctx.attackerSide!==side||ctx.attackerSlot!=='vanguard')||
            program.attackTarget.name&&!name(ctx.attackerId).includes(norm(program.attackTarget.name)))) continue;
          if (program.triggerZone && !compiler.matchesZone([program.triggerZone], scope)) continue;
          if (program.targetV && ctx.targetSlot !== 'vanguard') continue;
          if (program.rideFrom && name(ctx.rideFrom) !== norm(program.rideFrom)) continue;
          if (program.rideTo) {
            const target = state.ridden?.toId || who.field.vanguard;
            if (!compiler.matchesRideTarget(program.rideTo, names(target), card(target).grade)) continue;
          }
          if (order?.lostSkills?.has(program.text)) continue;
          if (program.steps.some(step => step.op === 'restOrder') && !canRestOrder(who, orderIndex)) continue;
          const c = program.condition;
          if(c?.kind!=='gradedAttackEnd'&&!conditionApplies(who,slot,id,c,ctx))continue;
          if (program.steps.some(step => step.op === 'placeOrderToken' && ![...cards.values()].some(c => c.cardType === 'トークンセットオーダー' && norm(c.name) === norm(step.name)))) continue;
          if (program.steps.some(step => step.op === 'replaceSelfDamage') && !who.deck.length) continue;
          if(program.steps.some(step=>step.op==='revealRideCost'&&!who.rideDeck.some(id=>(!step.name||name(id)===norm(step.name))&&
            (!step.nameIncludes||name(id).includes(norm(step.nameIncludes)))&&(step.grade==null||Number(card(id).grade)===step.grade))))continue;
          if(program.steps.some(step=>step.op==='retireOtherCost'&&!rear.some(other=>other!==slot&&who.field[other]&&!who.locked.has(other))))continue;
          if(program.steps.some(step=>step.op==='revolRideGate'&&!hasOp(state.ridden?.toId,'revolDress')))continue;
          if(program.steps.some(step=>step.op==='standRearSoulCost'&&standingSoulTargets(who).length<step.count))continue;
          if(program.steps.some(step=>step.op==='callScout'&&!who.scout.some(id=>!step.ownGrade||Number(card(id).grade)<=grade(who,'vanguard'))))continue;
          if(program.steps.some(step=>step.op==='readyOrderSoulCost')&&!canRestOrder(who,orderIndex))continue;
          if(program.steps.some(step=>step.op==='restBaseCost'&&!who.order.some((entry,index)=>isBase(entry.cardId)&&canRestOrder(who,index))))continue;
          if(program.steps.some(step=>step.op==='scoutHandCost')&&!who.hand.some(id=>name(id).includes('英勇')))continue;
          if(program.steps.some(step=>step.op==='flipGCost')&&who.gDeck.length<=(who.gFaceUp?.size||0))continue;
          if(program.steps.some(step=>step.op==='piaBottom')&&!who.drop.some(id=>names(ctx.attackerId,'R',who).includes(name(id))))continue;
          if(program.steps.some(step=>step.op==='crestBottomCost')&&who.drop.filter(id=>card(id).cardType==='ノーマルユニット'&&!isSentinel(id)).length<2)continue;
          if(program.steps.some(step=>step.op==='maskExclude'&&!modifiers(who,slot).some(m=>m.excludeDiscount)&&
            !['hand','soul','drop'].some(zone=>who[zone].some(otherId=>name(otherId)!==name(id)&&name(otherId).includes(norm(step.name))))))continue;
          if (c?.kind === 'gradedAttackEnd' && (ctx.slot !== slot || ctx.attackerId !== id ||
            !(ctx.targetGrade >= c.grade && enemy.damage.length >= c.damage && (who.attackCounts?.[slot] || 0) >= c.attacks))) continue;
          const nextCbDiscount=(sourceZone==='heart'?who.heart?.modifiers||[]:slot==='vanguard'?modifiers(who,slot):[]).reduce((sum,m)=>sum+(m.nextCbDiscount||0),0);
          if (!runtime.canPayOpeningCosts(program.steps, who, cards,{canBind,phantom:!!program.phantom,sourceId:id,nextCbDiscount})) continue;
          const optional = !program.forced && (event === 'main' || runtime.needsConfirmation(program.steps, { own: who, enemy, rule: {...ctx,slot,id}, grade,state,cards,side,names,hasRace }));
          add({
            id, slot, orderIndex, sourceZone, sourceIndex, suppressCalledAuto, rideFrom: ctx.rideFrom, enterFrom, kind: 'program',
            text: program.text, title: program.text, program, once: program.once, divine: program.divine,phantom:program.phantom, optional
          });
        }
      }
      if (event === 'ridden') {
        const ridden = state.ridden;
        if (side === state.turn && ridden?.side === side && !ridden.silenced && (!ctx.slot || ctx.slot === 'vanguard')) {
          addPrograms('vanguard', ridden.id);
          return result.map(rule => ({ ...rule, ridden }));
        }
        return [];
      }
      if (event === 'rideDiscard') {
        const discard = state.rideDiscard;
        if (discard?.side === side && !discard.resolved) {
          addPrograms('rideDiscard', discard.id, null, 'drop', discard.index);
          return result.map(rule => ({ ...rule, rideDiscard: discard }));
        }
        return [];
      }
      if (['handDiscard','deckDiscard','orderDiscard','strideDiscard'].includes(event)) {
        const discard = ctx.discard;
        if (discard && who.drop[discard.index] === discard.id) addPrograms('drop:' + discard.index, discard.id, null, 'drop', discard.index);
        return result.map(rule => ({ ...rule, discard }));
      }
      if(event==='retired'){
        const motion=ctx.transition;
        if(motion&&who.drop[motion.index]===motion.id){
          addPrograms('drop:'+motion.index,motion.id,null,'drop',motion.index);
          if(motion.recoverWhenRetired)add({id:motion.id,slot:'drop:'+motion.index,sourceZone:'drop',sourceIndex:motion.index,kind:'program',text:'退却したカードを手札に加える',title:'退却したカードを手札に加える',program:{steps:[{op:'moveSource',to:'hand'}]},optional:false});
        }return result;
      }
      if(event==='soulPlaced'){
        const motion=ctx.transition;if(motion&&who.soul[motion.index]===motion.id)addPrograms('soul:'+motion.index,motion.id,null,'soul',motion.index);return result;
      }
      if(event==='soulBlastedCard'){
        const motion=ctx.transition;
        if(motion&&who.drop[motion.index]===motion.id)addPrograms('drop:'+motion.index,motion.id,null,'drop',motion.index);
        return result;
      }
      if(event==='returnedToHand'||event==='revealedToHand'){
        const motion=ctx.transition;
        if(motion&&who.hand[motion.index]===motion.id)addPrograms('hand:'+motion.index,motion.id,null,'hand',motion.index);
        return result;
      }
      if(event==='dressSource'||event==='attacked')for(const [dressSlot,dress] of Object.entries(who.dressUnits||{})){
        if(who.locked.has(dressSlot))continue;
        for(const [index,id] of dress.cards.entries()){
          const slot='dress:'+dressSlot+':'+index;
          if((!ctx.slot||ctx.slot===slot)&&dress.suppressed?.[index]!==state.turnNumber)addPrograms(slot,id,null,'dress',index);
        }
      }
      if(event==='dressSource')return result;
      if(event==='strideStep'){
        if(state.turn!==side||state.phase!=='ride'||!who.ahshaCrest||who.heart||grade(who,'vanguard')<3||
          grade(enemy,'vanguard')<3&&(who.turnStartGrade||0)<3)return result;
        for(const [index,id] of who.gDeck.entries()){
          const slot='g:'+index;
          if(who.gFaceUp.has(index)||ctx.slot&&ctx.slot!==slot)continue;
          const stride=programs(card(id).effect).find(p=>p.event==='strideStep')?.steps[0];
          if(!stride)continue;
          const payable=stride.named?who.hand.some(id=>name(id).includes(norm(stride.named))&&Number(card(id).grade)===3):
            who.hand.reduce((sum,id)=>sum+(hasOp(id,'strideGrade3')?3:Number(card(id).grade)||0),0)>=3;
          if(payable&&!result.some(rule=>rule.id===id))addPrograms(slot,id,null,'gDeck',index);
        }
        return result;
      }
      if(event==='strided'&&who.heart&&(!ctx.slot||ctx.slot==='heart'))addPrograms('heart',who.heart.id,null,'heart');
      if(['attack','attacked','turnEnd','equipped'].includes(event)){
        const equipped=event==='equipped'&&ctx.armSide&&ctx.equippedId?[[ctx.armSide,{id:ctx.equippedId}]]:Object.entries(who.arms||{});
        for(const [armSide,arm] of equipped){
          const slot='arms:'+armSide;
          if(ctx.slot&&ctx.slot!=='vanguard'&&ctx.slot!==slot)continue;
          addPrograms(slot,arm.id,null,'arms');
          if(event==='turnEnd'&&arm.dropEnd)add({id:arm.id,slot,kind:'program',title:'ターン終了時に装備をドロップへ置く',text:'ディヤーヴァの終了時処理',program:{steps:[{op:'unequipSelf'}]},optional:false});
        }
      }
      if(event==='rearLeft'){
        const motion=ctx.transition;
        if(motion?.rearLeavePower&&!who.fighterSilenced)for(const [index,amount] of motion.rearLeavePower.entries()){
          add({id:motion.id,slot:motion.from,kind:'program',text:'High Five! '+(index+1),title:'リアガードが離れた時：パワー+'+amount,program:{steps:[{op:'unitPower',amount}]},optional:false});
        }
        return result;
      }
      if(event==='bound'||event==='gaugePlaced'){
        const motion=ctx.transition,zone=event==='bound'?'bind':'gauge';if(motion&&(zone==='gauge'||who[zone][motion.index]===motion.id&&!who.bindDown?.has(motion.index)))addPrograms(zone+':'+motion.index,motion.id,null,zone,motion.index);return result;
      }
      if (event === 'guardianEnter') {
        const guarding = state.guarding;
        if (guarding?.side !== side) return [];
        for (const [index, entry] of guarding.cards.entries()) {
          const slot = 'guardian:' + index;
          const supportSlot='guardianSupport:'+index;
          if (entry.resolved || (ctx.slot && ctx.slot !== slot&&ctx.slot!==supportSlot) || (ctx.guardianIndices && !ctx.guardianIndices.includes(index))) continue;
          if(!ctx.slot||ctx.slot===slot)addPrograms(slot, entry.id, null, 'guardian', index);
          if(name(entry.id).includes('幻真獣')&&who.drop.some(id=>name(id).includes('幻真獣'))&&(!ctx.slot||ctx.slot===slot||ctx.slot===supportSlot))for(const program of effectivePrograms(who,'vanguard',who.field.vanguard).filter(p=>p.ok&&p.event==='guardianPlaced'))add({id:who.field.vanguard,slot:supportSlot,sourceIndex:index,kind:'program',text:program.text,title:program.text,program,optional:true});
        }
        return result.map(rule => ({ ...rule, guardianEntry: guarding.cards[rule.sourceIndex] }));
      }
      if(event==='replaced'){if(ctx.replacedId&&ctx.slot)addPrograms(ctx.slot,ctx.replacedId);return result;}
      if(event==='rideStart'&&who.rideLockPending&&!who.fighterSilenced&&(!ctx.slot||ctx.slot==='fighter'))add({id:who.rideLockPending.id,slot:'fighter',kind:'program',title:'ライドするための手札コスト',text:'スチームアーティスト アルウィムの付与能力',program:{steps:[{op:'rideLockResolve'}]},optional:false});
      for (const [slot, id] of Object.entries(who.field)) {
        if (!id || who.locked.has(slot) || (ctx.slot && ctx.slot !== slot)||slot==='vanguard'&&who.vanguardSilenced) continue; const text = card(id).effect || '', n = name(id);
        const abilityText = fragment => programs(text).find(program => program.text?.includes(fragment))?.text;
        if (slot === 'vanguard' && event === 'attack' && ctx.targetSlot === 'vanguard') {
          if (n === vita&&!hasOp(id,'vitaCall')) add({ id, slot, kind: 'rez-call', title: 'アタック時：ドロップからコール', effectText: abilityText('それぞれ異なるグレードを2枚まで選び'), vita: n === vita, optional: true });
          if (n === ras && who.release?.vanguard) add({ id, slot, kind: 'ras-attack', title: '邪竜解放：前列を退却・パワー+10000', effectText: abilityText('前列のリアガードすべてを退却')?.split('そのバトル終了時、')[0], once: true });
        }
        if (slot === 'vanguard' && event === 'battleEnd' && n === ras) {
          if (who.damage.length > who.damageDown.size) {
            if (who.rasPending) add({ id, slot, kind: 'ras-end', title: 'CB①：後列を退却・スタンド・ドライブ-2', effectText: abilityText('前列のリアガードすべてを退却')?.match(/そのバトル終了時、[\s\S]+/)?.[0], optional: true });
            if (who.rasStood === state.turnNumber) add({ id, slot, kind: 'ras-divine', title: 'ディヴァインスキル：CB①でスタンド・ドライブ+2', effectText: abilityText('そのターン中、ドライブ+2'), divine: true, optional: true });
          }
        }
        if (slot === 'vanguard' && event === 'main' && state.turn === side && state.phase === 'main' && who.soul.length && (n === rez || granted(who, slot).length)) add({ id, slot, kind: 'rez-divine', title: 'ディヴァインスキル：SB①・クリティカルを山札へ戻す・ドライブ+1', effectText: n === rez ? abilityText('あなたのドロップから【クリティカル】すべてを山札に戻してシャッフル') : granted(who, slot)[0], divine: true });
        if (event === 'turnEnd' && modifiers(who, slot).some(m => m.soelEnd||m.gabeEnd)) add({ id, slot, kind: 'program', title: 'ターン終了時：ソウルに置く', text: 'ターン終了時：ソウルに置く', effectText: 'そのターン終了時、このユニットをソウルに置く。', program: { steps: [{ op: 'moveSelfSoul' }] }, optional: false });
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.bindEnd))add({id,slot,kind:'program',title:'ターン終了時：バインドする',text:'ターン終了時：バインドする',program:{steps:[{op:'bindEnd'}]},optional:false});
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.deckBottomEnd))add({id,slot,kind:'program',title:'ターン終了時：山札の下に置く',text:'ターン終了時：山札の下に置く',program:{steps:[{op:'deckBottomEnd'}]},optional:false});
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.retireEnd))add({id,slot,kind:'program',title:'ターン終了時：退却させる',text:'ターン終了時：退却',program:{steps:[{op:'retireSelf'}]},optional:false});
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.krysrainReturn))add({id,slot,kind:'program',title:'ターン終了時：手札に戻す',text:'クリスレインの能力で得た終了時能力',program:{steps:[{op:'krysrainReturn'}]},optional:true});
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.returnOrderEnd))add({id,slot,kind:'program',title:'ターン終了時：オーダーゾーンに置く',text:'プロダクトの終了時処理',program:{steps:[{op:'unitizedReturn'}]},optional:false});
        if(event==='unitStood'&&ctx.transition?.side===side&&ctx.transition.slot===slot&&ctx.transition.id===id&&isParadise(who)&&modifiers(who,slot).some(m=>m.paradiseCritical))add({
          id,slot,kind:'program',once:true,title:'スタンド時にクリティカル+1',text:'真なる宵の楽園で得た能力',
          program:{steps:[{op:'stats',critical:1,duration:'turn'}]},optional:false
        });
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.returnToHandEnd))add({id,slot,kind:'program',title:'ターン終了時：手札に戻す',text:'スヴィアの能力で得た終了時能力',program:{steps:[{op:'krysrainReturn'}]},optional:false});
        if(event==='turnEnd'&&modifiers(who,slot).some(m=>m.empusaEnd))add({
          id,slot,kind:'program',title:'ターン終了時：退却してソウルのカードを手札に加える',text:'エンプーサの終了時能力',
          program:{steps:[{op:'selfCost',to:'drop'},{op:'selectCards',sources:['soul'],filter:{type:'unit',minGrade:2},count:1,to:'hand'}]},optional:true
        });
        if(event==='attack'&&slot!=='vanguard'&&who.hand.length&&modifiers(who,slot).some(m=>m.magnusDriveGrant))add({
          id,slot,kind:'program',once:true,title:'手札を1枚捨ててドライブチェックを行う',text:'マグナスで得たアタック時能力',
          program:{steps:[{op:'cost',zone:'hand',count:1},{op:'stats',driveBase:1,rearDrive:true,duration:'battle'}]},optional:true
        });
        if(event==='battleEnd'&&slot==='vanguard'&&modifiers(who,slot).some(m=>m.animusGrant))add({id,slot,kind:'program',once:true,title:'リアガードをスタンドする',text:'アニムスで得たバトル終了時能力',program:{steps:[{op:'animusStand'}]},optional:false});
        if(event==='attackHit'&&ctx.targetSlot==='vanguard'&&modifiers(who,slot).some(m=>m.hitRetire))add({id,slot,kind:'program',title:'ヒット時：相手リアガードを退却',text:'ブーストで得たヒット時能力',program:{steps:[{op:'removeRear',count:1,to:'drop'}]},optional:false});
        if(event==='attack'&&slot==='vanguard'&&modifiers(who,slot).some(m=>m.phantomBragAura))add({id,slot,kind:'program',title:'アタック時：表のバインドからコール',text:'ブラグドマイヤーの起動能力で得た能力',program:{steps:[{op:'phantomBragCall'}]},optional:false});
        if(event==='attack'&&slot==='vanguard'&&modifiers(who,slot).some(m=>m.aldenGrant)&&who.damage.length>who.damageDown.size)add({id,slot,kind:'program',title:'CB①：手札からコール',text:'守護の刃に決意を込めてで得た能力',program:{steps:[{op:'cost',zone:'damage',count:1},{op:'aldenGrantedCall'}]},optional:true});
        if(event==='attack'&&slot==='vanguard')modifiers(who,slot).filter(m=>m.algrGranted).forEach((m,index)=>add({id,slot,kind:'program',title:'過充填リアガードを選んでパワー+5000',text:'ライデンシャフトで得た能力 '+(index+1),program:{steps:[{op:'algrGranted'}]},optional:false}));
        if(event==='attack'&&slot==='vanguard'&&ctx.targetSlot==='vanguard'&&rear.some(site=>who.field[site]&&!who.locked.has(site)))modifiers(who,slot).filter(m=>m.venomGrant).forEach((m,index)=>add({id,slot,kind:'program',title:'リアガードを退却して攻撃を強化',text:'怨毒の握撃で得た能力 '+(index+1),program:{steps:[{op:'venomAttack'}]},optional:true}));
        if(event==='unitAttack'&&slot!=='vanguard'&&ctx.attackerSide===side&&ctx.attackerSlot==='vanguard'&&modifiers(who,slot).some(m=>m.waverisGrant)&&who.energy>=3)add({id,slot,kind:'program',once:true,title:'EB③：スタンドする',text:'ウェイバリスの過充填で得た能力',program:{steps:[{op:'cost',zone:'energy',count:3},{op:'waverisStand'}]},optional:true});
        if(event==='attack'&&slot==='vanguard'&&who.youthDragonAura){const count=who.drop.filter(id=>String(card(id).race||'').includes('ドラゴン')).length;add({id,slot,kind:'program',title:'ドラゴンのドロップ枚数に応じてパワー増加',text:'ユースベルクのメイン開始時能力',program:{steps:[{op:'stats',power:count*1000,duration:'battle'}]},optional:false});}
        if(event==='turnEnd'&&slot==='vanguard'&&who.dragDressReturn)add({id,slot,kind:'program',title:'ドラグドレスの終了時ライド',text:'ドラグドレスの終了時処理',program:{steps:[{op:'dragDressReturn'}]},optional:false});
        if(event==='turnEnd'&&slot==='vanguard'&&who.damageRecoverEnd)add({id,slot,kind:'program',title:'ダメージゾーンから手札に加える',text:'ブラジェドのターン終了時処理',program:{steps:[{op:'brajedRecover'}]},optional:false});
        addPrograms(slot, id);
        // 単純な起／自能力のみ全体を照合。残りの文章を読み飛ばして一部分だけ実行しない。
        for (const program of programs(text)) {
          if (program.ok) continue;
          const line = program.text;
          const header = compiler.readHeader(line.normalize('NFKC'));
          if (!header?.zones?.length || header.kind === '永' || header.zones.some(zone => zone.circle === 'G') || !compiler.matchesZone(header.zones, slot)) continue;
          let body = header.body, ev = header.kind === '起' ? 'main' : null;
          for (const [phrase, timing] of [['このユニットがアタックした時、', 'attack'], ['あなたのバトルフェイズ開始時、', 'battleStart'], ['バトルフェイズ開始時、', 'battleStart'], ['このユニットが登場した時、', 'enter'], ['このユニットがアタックしたバトル終了時、', 'battleEnd']]) if (body.startsWith(phrase)) { ev = timing; body = body.slice(phrase.length); break; }
          if (ev !== event || (ev === 'main' && (state.turn !== side || state.phase !== 'main'))) continue;
          const cost = /^【コスト】\[【(カウンターブラスト|ソウルブラスト)】\((\d+)\)\]することで、/.exec(body); if (cost) body = body.slice(cost[0].length);
          let effect;
          let a; if ((a = /^そのターン中、このユニットのパワー([+-]\d+)。$/.exec(body))) effect = { op: 'power', count: Number(a[1]) };
          else if ((a = /^(?:あなたは)?(?:山札から)?(\d+)枚引く。$/.exec(body))) effect = { op: 'draw', count: Number(a[1]) };
          else if ((a = /^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。$/.exec(body))) effect = { op: a[1] === 'ソウルチャージ' ? 'sc' : 'cc', count: Number(a[2]) };
          else if ((a = /^相手のリアガードを(\d+)枚選び、(退却させる|バインドする|除外する)。$/.exec(body))) effect = { op: ({ 退却させる: 'retire', バインドする: 'bind', 除外する: 'remove' })[a[2]], count: Number(a[1]) };
          if (!effect) continue;
          const payment = cost && { op: cost[1] === 'カウンターブラスト' ? 'cb' : 'sb', count: Number(cost[2]) };
          if (payment && !runtime.canPayOpeningCosts([{ op: 'cost', zone: payment.op === 'cb' ? 'damage' : 'soul', count: payment.count }], who, cards)) continue;
          const optional = event === 'main' || !!payment || !['power', 'draw', 'sc'].includes(effect.op);
          add({ id, slot, kind: 'simple', text: line, title: line, effect, cost: payment, once: header.once, divine: header.divine, optional });
        }
      }
      if (event === 'attacked') for (const zone of ['soul','drop']) for (const [index,id] of who[zone].entries()) {
        const slot=zone+':'+index;
        if(!ctx.slot||ctx.slot===slot)addPrograms(slot,id,null,zone,index);
      }
      if(event==='otherDiscard')for(const [index,id] of who.drop.entries())if(index!==ctx.discard?.index&&(!ctx.slot||ctx.slot==='drop:'+index))addPrograms('drop:'+index,id,null,'drop',index);
      if(event==='vanguardEntered')for(const [index,id]of who.drop.entries())if(!ctx.slot||ctx.slot==='drop:'+index)addPrograms('drop:'+index,id,null,'drop',index);
      if(event==='equipped')for(const [index,id]of who.drop.entries())if(!ctx.slot||ctx.slot==='drop:'+index)addPrograms('drop:'+index,id,null,'drop',index);
      if(event==='unitEntered')for(const [index,id]of who.drop.entries())if(!ctx.slot||ctx.slot==='drop:'+index)addPrograms('drop:'+index,id,null,'drop',index);
      if(['orderUsed','unitAttack','battleStart'].includes(event))for(const [index,id]of who.drop.entries())if(!ctx.slot||ctx.slot==='drop:'+index)addPrograms('drop:'+index,id,null,'drop',index);
      if(event==='unitAttack'&&ctx.attackerSide===side&&ctx.attackerSlot==='vanguard')for(const [index,id]of who.soul.entries())if(!ctx.slot||ctx.slot==='soul:'+index)addPrograms('soul:'+index,id,null,'soul',index);
      if(event==='unitAttack'&&ctx.attackerSide===side&&ctx.attackerSlot==='vanguard')for(const [index,id]of who.hand.entries())if(!ctx.slot||ctx.slot==='hand:'+index)addPrograms('hand:'+index,id,null,'hand',index);
      if(event==='vanguardBattleEnd')for(const [index,id]of who.drop.entries())if(!ctx.slot||ctx.slot==='drop:'+index)addPrograms('drop:'+index,id,null,'drop',index);
      if(event==='turnEnd'&&who.scoutReturn?.turn===state.turnNumber&&who.scout[who.scoutReturn.index]===who.scoutReturn.id){
        const slot='scout:'+who.scoutReturn.index;
        if(!ctx.slot||ctx.slot===slot)add({id:who.scoutReturn.id,slot,kind:'program',title:'ターン終了時：スカウトしたカードにライド',text:'クロツァードの終了時処理',program:{steps:[{op:'scoutVanguardReturn'}]},optional:false});
      }
      if(event==='battleStart')for(const [index,id]of who.gauge.entries())if(!ctx.slot||ctx.slot==='gauge:'+index)addPrograms('gauge:'+index,id,null,'gauge',index);
      if(event==='mainStart')for(const zone of ['soul','drop'])for(const [index,id]of who[zone].entries())if(!ctx.slot||ctx.slot===zone+':'+index)addPrograms(zone+':'+index,id,null,zone,index);
      if(event==='turnEnd')for(const [index,entry]of (who.delayedOrders||[]).entries())if(entry.turn===state.turnNumber&&(!ctx.slot||ctx.slot==='delayedOrder:'+index)&&who.hand.length)add({id:entry.id,slot:'delayedOrder:'+index,delayedIndex:index,kind:'program',title:'麗魔館の饗応を回収する',text:'麗魔館の饗応のターン終了時処理',program:{steps:[{op:'cost',zone:'hand',count:1},{op:'delightRecover'}]},optional:true});
      if (event === 'main' && who.generator && who.generatorActive && (!ctx.slot || ctx.slot === 'crest')) addPrograms('crest', who.generator);
      if(event==='main'&&who.ahshaCrest&&(!ctx.slot||ctx.slot==='ahshaCrest'))addPrograms('ahshaCrest',who.ahshaCrest,null,'crest');
      if(event==='main'&&enemy.prison?.length&&rear.some(slot=>!who.locked.has(slot))&&
        (who.soul.length||who.damage.length>who.damageDown.size)){
        enemy.order.forEach((entry,index)=>{
          const slot='enemyOrder:'+index;
          if(!entry.faceDown&&hasOp(entry.cardId,'prisonRelease')&&(!ctx.slot||ctx.slot===slot)){
            add({id:entry.cardId,slot,kind:'program',title:'監獄からコールする',text:'監獄からコールする',program:{steps:[{op:'releaseImprisoned'}]},optional:true});
          }
        });
      }
      for (const [index, order] of who.order.entries()) {
        const slot = 'order:' + index;
        if (!ctx.slot || ctx.slot === slot||event==='attack'&&ctx.slot==='vanguard'&&hasOp(order.cardId,'angboldUnlock')) addPrograms(slot, order.cardId, index);
      }
      if (event === 'main') for (const zone of ['drop', 'damage','soul','hand']) {
        for (const [index, id] of who[zone].entries()) {
          if (zone === 'damage' && who.damageDown.has(index)) continue;
          const slot = zone + ':' + index;
          if (ctx.slot && ctx.slot !== slot) continue;
          addPrograms(slot, id, null, zone, index);
          if (zone === 'drop') {
            const play = normalOrderRule(index, zone);
            if (play) result.push(play);
          }
        }
      }
      return result;
    }
    function canPlayOrder(who, id) {
      if(enabled()&&(who.orderDeniedTurn===state.turnNumber||hasOp(id,'altisariaOnlyOrder')||hasOp(id,'orderNoPlay')))return false;
      if(who.onlyKakugetsuOrders&&!metadata.isKakugetsuOrder(card(id)))return false;
      const limit = who.orderPlayLimit;
      if (!limit) return !who.setOrderPlayed && !who.normalOrderPlayed;
      const playedNames = who.playedOrderNames || [];
      return playedNames.length < limit.count && (!limit.distinctNames || !playedNames.includes(name(id)));
    }
    function recordOrderPlay(who, id) {
      const type = metadata.normalizeOrderSubtype(card(id)).cardType;
      if (type === 'セットオーダー') who.setOrderPlayed = true;
      else who.normalOrderPlayed = true;
      (who.playedOrderNames ??= []).push(name(id));
    }
    function orderPlan(who,primary,secondary=null,bindNew=false){
      const regalis=!!(primary.regalis||secondary?.regalis);
      if(regalis&&who.regalisUsed)return {...primary,regalis,steps:[],bindPlayed:false,placePlayed:false};
      function split(program){const boundary=program.steps.findIndex(s=>s.op!=='cost');return boundary<0?[program.steps,[]]:[program.steps.slice(0,boundary),program.steps.slice(boundary)];}
      const [costA,effectA]=split(primary),[costB,effectB]=secondary?split(secondary):[[],[]];
      const divine=!who.vanguardSilenced&&String(card(who.field.vanguard).effect||'').includes('【ディヴァインスキル】');
      let discount=((primary.bindDiscount||0)+(secondary?.bindDiscount||0))*(who.bind.length+(bindNew?1:0))+(secondary?who.fusionCbDiscount||0:0);
      const costs=[];
      const payable=(program,steps)=>divine&&program?.divineCbWaiver?steps.filter(step=>step.zone!=='damage'):steps;
      for(const step of [...payable(primary,costA),...payable(secondary,costB)]){if(secondary&&who.fusionWaiveSoul&&step.zone==='soul')continue;let count=step.count;if(step.zone==='damage'&&discount>0){const used=Math.min(count,discount);count-=used;discount-=used;}if(count>0)costs.push({...step,count});}
      return {...primary,regalis,bindPlayed:primary.bindPlayed||secondary?.bindPlayed,placePlayed:primary.placePlayed||secondary?.placePlayed,steps:[...costs,...effectA,...effectB]};
    }
    function normalOrderRule(index, sourceZone = 'hand') {
      if (!['hand', 'drop'].includes(sourceZone)) return null;
      const side = state.turn, who = state[side], id = who[sourceZone][index];
      const order = metadata.normalizeOrderSubtype(card(id));
      if (state.phase !== 'main' || state.result || order.cardType !== 'ノーマルオーダー' || !canPlayOrder(who, id) ||
        !(Number(order.grade) <= grade(who, 'vanguard'))) return null;
      const program = enabled() ? compiler.compileNormalOrder(order.effect) : { steps: [] };
      if(program?.arms&&!canEquip(who,id))return null;
      const grantedFromDrop=sourceZone==='drop'&&who.dropOrderGrants?.[id]===state.turnNumber;
      if (!program || program.blitz || (sourceZone === 'drop' && !grantedFromDrop&&(!program.fromDrop||!conditionApplies(who,'vanguard',id,program.fromDropCondition))) || (program.vanguardName && name(who.field.vanguard) !== norm(program.vanguardName)) || !conditionApplies(who,'vanguard',id,program.condition)) return null;
      const balance={...who,[sourceZone]:who[sourceZone].filter((_,i)=>i!==index)},basePlan=orderPlan(balance,program),basePayable=runtime.canPayOpeningCosts(basePlan.steps,balance,cards),fusionChoices=[];
      if(enabled()&&!who.vanguardSilenced){const vg=who.field.vanguard,zone=hasOp(vg,'fusionBind')?'bind':hasOp(vg,'fusionDropDistinct')||hasOp(vg,'fusionDropAny')?'drop':null;
        if(zone)for(const [index,otherId]of balance[zone].entries()){
          if(zone==='bind'&&who.bindDown?.has(index)||zone==='drop'&&!canBind(otherId)||card(otherId).cardType!=='ノーマルオーダー'||!hasOp(vg,'fusionDropAny')&&name(otherId)===name(id))continue;
          const secondary=compiler.compileNormalOrder(card(otherId).effect);if(!secondary||secondary.blitz||!conditionApplies(who,'vanguard',otherId,secondary.condition))continue;
          const plan=orderPlan(balance,program,secondary,zone==='drop');if(runtime.canPayOpeningCosts(plan.steps,balance,cards))fusionChoices.push({id:otherId,index,zone,side,label:card(otherId).name,plan});
        }
      }
      if(!basePayable&&!fusionChoices.length)return null;
      return { id, side, event: 'normalOrder', slot: sourceZone === 'drop' ? 'drop:' + index : 'normalOrder', kind: 'program', title: sourceZone === 'drop' ? 'ドロップからオーダーをプレイ' : 'オーダーをプレイ', normalIndex: index, sourceZone, program,basePlan,basePayable,fusionChoices,grantedFromDrop, optional: sourceZone === 'drop' };
    }
    function blitzOrderRule(side,index,targetSlot='vanguard'){
      const who=state[side],id=who?.hand[index],order=metadata.normalizeOrderSubtype(card(id));
      if(!enabled()||state.phase!=='battle'||state.result||!id||order.cardType!=='ブリッツオーダー'||!canPlayOrder(who,id)||Number(order.grade)>grade(who,'vanguard'))return null;
      const printed=compiler.compileNormalOrder(order.effect);
      if(!printed?.blitz||!conditionApplies(who,targetSlot,id,printed.condition))return null;
      const enemy=state[other(side)];
      const hasTripleDrive=driveBase(enemy,'vanguard')===3&&!enemy.vanguardSilenced;
      const program=printed.regalis&&who.regalisUsed?{...printed,steps:[],bindPlayed:false,placePlayed:false}:
        printed.waiveHandCostOnTripleDrive&&hasTripleDrive?{...printed,steps:printed.steps.filter(step=>step.op!=='cost')}:printed;
      if(!runtime.canPayOpeningCosts(program.steps,{...who,hand:who.hand.filter((_,i)=>i!==index)},cards))return null;
      return {id,side,event:'blitz',slot:'blitz',kind:'program',title:'ブリッツオーダーをプレイ',sourceZone:'hand',normalIndex:index,targetSlot,program,optional:false};
    }
    async function run(rule, choose) {
      state.skillMotions = [];
      const side = rule.side, original = state[side];
      const current = rule.event === 'normalOrder' ? normalOrderRule(rule.normalIndex, rule.sourceZone) : rule.event==='blitz'?blitzOrderRule(rule.side,rule.normalIndex,rule.targetSlot):available(rule.event, {
        side, slot: rule.slot, targetSlot: rule.targetSlot, rideFrom: rule.rideFrom,
        battleEndEffects: rule.battleEndEffects, attackerId: rule.attackerId, attackerSlot: rule.attackerSlot, attackerSide: rule.attackerSide, attackerGrade: rule.attackerGrade, targetGrade: rule.targetGrade, boostId: rule.boostId,boostSlot:rule.boostSlot,boostEvent:rule.boostEvent,boosted:rule.boosted, enterFrom: rule.enterFrom, discard: rule.discard,transition:rule.transition,orderUse:rule.orderUse,enteredId:rule.enteredId,enteredSlot:rule.enteredSlot,damageId:rule.damageId,replacedId:rule.replacedId,sourceId:rule.sourceId,sourceSlot:rule.sourceSlot,armSide:rule.armSide,equippedId:rule.equippedId
      })
        .find(candidate => candidate.id === rule.id && candidate.kind === rule.kind && candidate.text === rule.text &&
          candidate.ridden === rule.ridden && candidate.pendingEffect === rule.pendingEffect &&
          candidate.rideDiscard === rule.rideDiscard && candidate.guardianEntry === rule.guardianEntry);
      if (!current || current.id !== rule.id || current.side !== side) return false;
      rule = current;
      const own = structuredClone(original), enemy = structuredClone(state[other(side)]), entries = [], motions = [];
      // 解決中に移動するカードにも、使用済みの情報を引き継ぐ。
      if (rule.once) {
        const source = rule.orderIndex == null ? own : own.order[rule.orderIndex];
        const key = rule.orderIndex == null ? markKey(rule) : rule.text;
        (source.skillUsed ??= {})[key] = state.turnNumber;
      }
      const ridden = state.ridden?.side === side ? state.ridden : null;
      let riddenSoulIndex = ridden?.soulIndex;
      const played=rule.event==='normalOrder'||rule.event==='blitz';
      const playedOrderOrigin=played&&takeRideOrigin(own,rule.sourceZone,rule.normalIndex);
      if(played)own[rule.sourceZone].splice(rule.normalIndex,1);
      let pendingTurns = [], battleEndSteps = [], guardianBonus = 0,pendingRide=null,orderActivations=[],guardianCalls=[],powerEvents=[],selectionEvents=[],damageEvents=[];
      const option = (id, index, zone, extra = {}) => ({ id, index, zone, side, label: card(id).name || id, ...extra });
      async function pick(title, options, optional = false, finishLabel, decision = {}) {
        if (!options.length) return null;
        const choice = await choose(title, options, optional, finishLabel, {own,enemy,rule,entries,motions,...decision});
        if (decision.strideCost && Array.isArray(choice)) {
          return new Set(choice).size === choice.length && choice.every(item=>options.includes(item) && !item.disabled) ? choice : null;
        }
        return options.includes(choice) && !choice.disabled ? choice : null;
      }
      async function spend(op, n) { for (let k = 0; k < n; k++) { const zone = op === 'sb' ? 'soul' : 'damage'; const opts = own[zone].map((id, index) => option(id, index, zone)).filter(o => op === 'sb' || !own.damageDown.has(o.index)); const x = await pick((op === 'sb' ? 'ソウルブラスト' : 'カウンターブラスト') + '：' + (k + 1) + '/' + n, opts); if (!x) return false; if (op === 'sb') { if (Number.isInteger(riddenSoulIndex)) { if (x.index === riddenSoulIndex) riddenSoulIndex = null; else if (x.index < riddenSoulIndex) riddenSoulIndex--; } motions.push({ side, id: x.id, from: 'soul', to: 'drop' }); transferRideOrigin(own,'soul',x.index,'drop');own.drop.push(...own.soul.splice(x.index, 1)); } else own.damageDown.add(x.index); } return true; }
      function retire(who, slots, to = 'drop', batch,reason='effect',faceDown=false,targeted=true) {
        const owner = who === own ? side : other(side);
        for (const slot of slots) {
          const id = who.field[slot];
          if (!id || who.locked.has(slot) || (reason==='effect'&&targeted&&who === enemy && protectedRear(who, slot)) || (to === 'bind' && !canBind(id)) || (to==='drop'&&reason==='effect'&&retireProtected(who,slot,own,(who===own?side:other(side))===state.turn))) continue;
          const originated=takeRideOrigin(who,'field',slot), external=metadata.isAbilityExternalCard(card(id));
          let destination=to,pileIndex;
          if(!external){
            if(to==='bind'&&faceDown)(who.bindDown??=new Set()).add(who.bind.length);
            destination=appendToPile(who,to,id,originated);
            pileIndex=who[destination].length-1;
          }
          motions.push({side:owner,id,from:slot,to:destination,pileIndex,batch,reason,faceDown:faceDown&&destination!=='rideDeck',reveal:destination==='rideDeck',rearLeavePower:rearLeavePower(who,slot),recoverWhenRetired:to==='drop'&&modifiers(who,slot).some(m=>m.recoverWhenRetired)});
          if(!external&&destination==='deck')motions.push({side:owner,deckPosition:'bottom'});
          resetSlot(who, slot, to);
          if(to==='drop'&&who===enemy)own.enemyRearRetired=(own.enemyRearRetired||0)+1;
          if(to==='drop'&&who===own)enemy.enemyRearRetired=(enemy.enemyRearRetired||0)+1;
          if(to==='drop')(who.retiredNamesThisTurn??=[]).push(name(id));
          delete who.field[slot];
          delete who.turnPower[slot];
          delete who.critical[slot];
          who.rested.delete(slot);
          if (who.usedAbilities) delete who.usedAbilities[slot];
          if (who.release) delete who.release[slot];
        }
      }
      function stand(slot) {
        if (own.rested.delete(slot)) { motions.push({ side, id: own.field[slot], slot, stand: true });own.abilityStoodTurn=state.turnNumber;(own.stoodByAbility??={})[slot]={turn:state.turnNumber,sourceId:rule.id,sourceSlot:rule.slot};if(slot!=='vanguard')own.rearAbilityStoodTurn=state.turnNumber;if(state.phase==='battle'){if(slot==='vanguard')own.vanguardStoodTurn=state.turnNumber;else own.rearStoodTurn=state.turnNumber;} }
      }
      if(rule.event==='normalOrder'){
        const chosen=rule.fusionChoices?.length?await pick('魔合成するノーマルオーダー',rule.fusionChoices,!!rule.basePayable,'魔合成しない'):null;
        if(!chosen&&!rule.basePayable)return false;
        if(chosen){if(chosen.zone==='drop'){transferRideOrigin(own,'drop',chosen.index,'bind');own.drop.splice(chosen.index,1);own.bind.push(chosen.id);motions.push({side,id:chosen.id,from:'drop',index:chosen.index,to:'bind',pileIndex:own.bind.length-1});}own.magicFusedTurn=state.turnNumber;delete own.fusionWaiveSoul;delete own.fusionCbDiscount;rule={...rule,program:chosen.plan,fused:true,title:rule.title+'・魔合成 '+card(chosen.id).name};}
        else rule={...rule,program:rule.basePlan||rule.program,fused:false};
      }
      async function calls(max, filter, bonus) {
        let total = 0;
        const grades = new Set();
        for (let n = 0; n < max; n++) {
          const opts = own.drop.map((id, index) => option(id, index, 'drop'))
            .filter(o => /ユニット/.test(card(o.id).cardType || '') && filter(card(o.id), total, grades));
          const finishLabel = n ? n + '枚でコールを確定' : 'コールせずに終了';
          const callStep = max === 2 && rule.kind === 'rez-call' ? {totalDamage:true,distinctGrade:true} : {};
          const x = await pick('ドロップからコール（最大' + max + '枚）', opts, true, finishLabel,
            {intent:'callCard',callStep,remainingCalls:max-n,totalGrade:total});
          if (!x) break;
          const slot = await pick('コールするサークル', rear.filter(s => !own.locked.has(s)).map(s => ({ slot: s, side, label: s })), false, undefined,
            {intent:'callDestination',callId:x.id,callSource:'drop'});
          if (!slot) return false;
          const originated=takeRideOrigin(own,'drop',x.index);own.drop.splice(x.index, 1);
          retire(own, [slot.slot],'drop',undefined,'rule');
          resetSlot(own, slot.slot);
          motions.push({ side, id: x.id, from: 'drop', to: slot.slot, summon: true });
          own.field[slot.slot] = x.id;
          putRideOrigin(own,'field',slot.slot,originated);
          entries.push({ side, slot: slot.slot, id: x.id });
          own.rested.delete(slot.slot);
          own.turnPower[slot.slot] = bonus;
          total += Number(card(x.id).grade);
          grades.add(Number(card(x.id).grade));
        }
        return true;
      }
      if (rule.kind === 'program') {
        function draftStat(read){const previous=state[side],previousEnemy=state[other(side)];state[side]=own;state[other(side)]=enemy;try{return read();}finally{state[side]=previous;state[other(side)]=previousEnemy;}}
        const result = await runtime.execute(rule, {
          own, enemy, side, state, cards, pick, option, retire, stand, entries, resetSlot, grade, names:(id,zone)=>names(id,zone,own), hasRace, motions, canRestOrder, protectedRear, canBind,rideOrigin,takeRideOrigin,putRideOrigin,appendToPile,playedOrderOrigin,isUnison,hasBoost,isParadise:who=>isParadise(who,side),abilityCriticalIncreased,standingSoulTargets,hasPrison,allowsOrderPlacement,reforgedBind,armsData,canEquip,pruneArms,
          power: slot => getPower?.(original, slot) ?? Number(card(original.field[slot]).power || 0),enemyPower:slot=>getPower?.(state[other(side)],slot)??Number(card(enemy.field[slot]).power||0),draftPower:slot=>draftStat(()=>getPower?.(own,slot)??Number(card(own.field[slot]).power||0)),draftCritical:slot=>draftStat(()=>critical(own,slot)),draftDrive:slot=>draftStat(()=>drive(own,slot,true)), calledByVanguard, rezVanguard, hasMoon, isSentinel,uniqueRow,canMoveBound,programs,suppressesCalledAuto,swapRear,critical,isUnitized,allowsRide,allowsCall
        });
        if (!result) return false;
        ({ pendingTurns, battleEndSteps, riddenSoulIndex, guardianBonus,pendingRide,orderActivations,guardianCalls,powerEvents,selectionEvents,damageEvents } = result);
      } else if (rule.kind === 'ras-attack') {
        const batch = {};
        retire(own, ['frontLeft', 'frontRight'], 'drop', batch);
        retire(enemy, ['frontLeft', 'frontRight'], 'drop', batch);
        own.turnPower[rule.slot] = (own.turnPower[rule.slot] || 0) + 10000;
        own.rasPending = true;
      }
      else if (rule.kind === 'ras-end' || rule.kind === 'ras-divine') {
        if (!await spend('cb', 1)) return false;
        if (rule.kind === 'ras-end') {
          retire(own, ['backLeft', 'backCenter', 'backRight']); retire(enemy, ['backLeft', 'backCenter', 'backRight']);
          own.rasPending = false;
          if(own.rested.has(rule.slot))own.rasStood=state.turnNumber;
        }
        stand(rule.slot); own.driveDelta = (own.driveDelta || 0) + (rule.kind === 'ras-end' ? -2 : 2);
      } else if (rule.kind === 'rez-call') {
        if (!await spend('cb', 1)) return false; const bonus = rule.vita && Number(card(enemy.field.vanguard).grade) >= 3 ? 5000 : 0;
        if (!await calls(2, (c, total, grades) => !grades.has(Number(c.grade)) && total + Number(c.grade) <= own.damage.length, bonus)) return false;
        if (rule.vita) { const x = await pick('追加コスト：手札のグレード3以上のレザエルをソウルへ（任意）', own.hand.map((id, index) => option(id, index, 'hand')).filter(o => name(o.id).includes('レザエル') && Number(card(o.id).grade) >= 3), true); if (x) { motions.push({ side, id: x.id, from: 'hand', index: x.index, to: 'soul' });transferRideOrigin(own,'hand',x.index,'soul');own.soul.push(...own.hand.splice(x.index, 1)); if (!await calls(1, c => Number(c.grade) <= 3, bonus)) return false; } }
      } else if (rule.kind === 'rez-divine') {
        if (!await spend('sb', 1)) return false;
        const returned=own.drop.flatMap((id,index)=>card(id).triggerType==='クリティカル'?[{id,index,originated:rideOrigin(own,'drop',index)}]:[]);
        for(const {index} of [...returned].reverse()){
          takeRideOrigin(own,'drop',index);own.drop.splice(index,1);
        }
        for(const {id,index,originated} of returned){
          const to=appendToPile(own,'deck',id,originated);
          motions.push({side,id,index,from:'drop',to,reveal:to==='rideDeck'});
        }
        motions.push({ side, shuffle: true }); for (let i = own.deck.length - 1; i > 0; i--) { const j = Math.floor((state.random ?? Math.random)() * (i + 1));[own.deck[i], own.deck[j]] = [own.deck[j], own.deck[i]]; }
        own.driveDelta = (own.driveDelta || 0) + 1; own.rezaRideOnly = true; own.rezaHeal = true;
      } else if (rule.kind === 'simple') {
        if (rule.cost && !await spend(rule.cost.op, rule.cost.count)) return false; const e = rule.effect;
        if (e.op === 'power') own.turnPower[rule.slot] = (own.turnPower[rule.slot] || 0) + e.count;
        if (e.op === 'draw' || e.op === 'sc') { if (own.deck.length < e.count) return false; own[e.op === 'draw' ? 'hand' : 'soul'].push(...own.deck.splice(0, e.count)); }
        if (e.op === 'cc') for (let i = 0; i < e.count; i++) { const x = await pick('表向きにするダメージ', own.damage.map((id, index) => option(id, index, 'damage')).filter(o => own.damageDown.has(o.index))); if (!x) return false; own.damageDown.delete(x.index); }
        if (['retire', 'bind', 'remove'].includes(e.op)) for (let i = 0; i < e.count; i++) { const choices = rear.filter(s => enemy.field[s] && !enemy.locked.has(s) && !protectedRear(enemy, s) && (e.op !== 'bind' || canBind(enemy.field[s]))).map(s => option(enemy.field[s], null, 'field', { side: other(side), slot: s })); if (!choices.length) break; const x = await pick('対象のリアガード', choices); if (!x) return false; retire(enemy, [x.slot], { retire: 'drop', bind: 'bind', remove: 'removed' }[e.op]); }
      } else return false;
      if (rule.divine){own.divineUsed = true;own.divineUsedTurn=state.turnNumber;own.divineUsedId=rule.id;own.divineUsedBattle=own.battleCount;}
      if(rule.program?.sharedOnce)(own.sharedSkillUsed??={})[rule.program.text]=state.turnNumber;
      if(rule.phantom)(own.phantomUses??=[]).push(rule.id);
      if(motions.some(m=>m.side===side&&m.to==='order'&&m.from!=='order'))own.orderPlacedTurn=state.turnNumber;
      if(motions.some(m=>m.side===side&&m.to==='order'&&m.from!=='order'&&isBase(m.id)))own.basePlacedTurn=state.turnNumber;
      for(const [fighter,current] of [[side,own],[other(side),enemy]])if(current.scout.length&&!hasBase(current)){
        while(current.scout.length){
          transferRideOrigin(current,'scout',0,'drop');
          const id=current.scout.shift();
          current.drop.push(id);motions.push({side:fighter,id,from:'scout',to:'drop',pileIndex:current.drop.length-1});
        }
        delete current.scoutReturn;
      }
      if(motions.some(m=>m.side===side&&m.to==='gauge'&&m.from!=='gauge'))own.gaugePlacedTurn=state.turnNumber;
      if (['normalOrder','blitz'].includes(rule.event)) {
        recordOrderPlay(own, rule.id);
        if(rule.program.regalis)own.regalisUsed=true;
        if (!rule.program.bindPlayed&&!rule.program.placePlayed) {
          const destination=appendToPile(own,rule.grantedFromDrop?'deck':'drop',rule.id,playedOrderOrigin);
          motions.unshift({ side, id: rule.id, from: rule.sourceZone, index: rule.normalIndex, to: destination,reveal:destination==='rideDeck' });
        }
        if(rule.grantedFromDrop)delete own.dropOrderGrants[rule.id];
      }
      if (pendingTurns.length) state.extraTurns = [...pendingTurns, ...(state.extraTurns || [])];
      if (battleEndSteps.length) rule.battleEndEffects.push({ side, id: rule.id, slot: rule.slot, text: rule.text, steps: battleEndSteps, event: rule.event === 'boost' ? 'boostEnd' : 'battleEnd' });
      if (rule.pendingEffect) rule.battleEndEffects.splice(rule.battleEndEffects.indexOf(rule.pendingEffect), 1);
      if (rule.rideDiscard) rule.rideDiscard.resolved = true;
      if (rule.guardianEntry) {
        rule.guardianEntry.shieldBonus = (rule.guardianEntry.shieldBonus || 0) + guardianBonus;
        if (state.guarding) state.guarding.handGains = (state.guarding.handGains || 0) + motions.filter(motion => motion.to === 'hand').length;
      }
      for (const entry of entries) {
        recordAbilityCall(own, entry.slot, entry.sourceId||rule.id, (entry.sourceSlot||rule.slot) === 'vanguard' && rule.event !== 'ridden',entry.enterFrom);
        if(state.phase==='battle'&&rear.includes(entry.sourceSlot||rule.slot))own.rearBattleCallTurn=state.turnNumber;
      }
      if(['normalOrder','blitz'].includes(rule.event)||(rule.event==='main'&&Number.isInteger(rule.orderIndex)))orderActivations.push({id:rule.id,event:rule.event,fused:!!rule.fused});
      state.skillOrderEvents=orderActivations;
      for(const motion of motions)if(motion.to==='deck'&&rear.includes(motion.from)&&name(motion.id).includes('幻真獣')){const who=motion.side===side?own:enemy;who.mythDeckBattle=who.battleCount;}
      state.skillPowerEvents=powerEvents;
      state.skillSelectedEvents=selectionEvents;
      state.skillDamageEvents=damageEvents;
      if(guardianCalls.length)(state.pendingAbilityGuardians??=[]).push(...guardianCalls);
      state.skillDiscards = motions.filter(m => ['hand','deck','order'].includes(m.from) && m.to === 'drop' && !m.guardian).map(m => ({ id: m.id,side:m.side,from:m.from,index: m.pileIndex ?? (m.side===side?own:enemy).drop.lastIndexOf(m.id),strideDiscard:m.strideDiscard }));
      state.skillTransitions=motions.filter(m=>m.stand||m.soulBlast||m.operate||m.stride||m.to==='arms'||m.dressMaterial&&Number.isInteger(m.dressIndex)&&!m.suppressAuto||m.reveal&&m.from==='deck'&&m.to==='hand'||['bind','gauge','soul'].includes(m.to)||m.to==='order'&&m.from!=='order'&&Number.isInteger(m.orderIndex)||(rear.includes(m.from)&&(['drop','hand'].includes(m.to)||m.rearLeavePower?.length))).map(m=>({...m,index:m.pileIndex,causeSide:side,causeSlot:rule.slot,causeId:rule.id,causeEvent:rule.event}));
      state.skillMotions = motions;
      state.skillEntries = [...new Map(entries.map(entry => [entry.side + '|' + entry.slot, entry])).values()];
      Object.assign(original, own);
      Object.assign(state[other(side)], enemy);
      if (ridden && state.ridden === ridden) ridden.soulIndex = riddenSoulIndex;
      if(pendingRide){state.ridden=pendingRide;state.skillRide=pendingRide;}else state.skillRide=null;
      state.log.push(card(rule.id).name + '：' + rule.title);
      if (!original.deck.length) state.result = side === 'player' ? '山札切れで敗北' : '相手の山札切れ';
      else checkDamageLimit();
      return true;
    }
    function modifiers(who, slot) { return enabled() ? (who.skillModifiers?.[slot] || []) : []; }
    const isHitPrevented = (who, slot) => modifiers(who, slot).some(modifier => modifier.preventHit);
    const hasPerfectGuard = (id, source) => enabled() && programs(card(id).effect).some(program => program.ok && program.event === 'guardianEnter' && !program.condition &&
      (!program.enterFrom || program.enterFrom === source) && program.steps.some(step => step.op === 'preventHit') &&
      !program.steps.some(step => ['cost', 'chooseCost'].includes(step.op)));
    const rearLeavePower=(who,slot)=>modifiers(who,slot).flatMap(m=>m.rearLeavePower?[m.rearLeavePower]:[]);
    function gospelGrade(who, slot) {
      if (slot!=='vanguard' || who.vanguardSilenced || !enabled() || !hasOp(who.field.vanguard,'zephiGospelGrowth')) return 0;
      const present = new Set([...who.soul,...who.drop]);
      return new Set((who.rideGospels || []).filter(id=>present.has(id)).map(name)).size;
    }
    function grade(who, slot) { return Math.max(0,Number(card(who.field[slot]).grade || 0) + gospelGrade(who,slot) + modifiers(who, slot).reduce((n, m) => n + (m.grade || 0), 0) -(troymentRear(who,slot)?2:0)); }
    function bonus(who, slot, stat) {
      let value = modifiers(who, slot).reduce((n, m) => n + (m[stat] || 0), 0);
      if(enabled()&&stat==='power'&&slot==='vanguard'&&state[state.turn]===who&&!who.vanguardSilenced&&who.damage.length>=4&&name(who.field.vanguard)==='強欲魔竜グリードン'){
        value+=5000*who.soul.filter(id=>hasOp(id,'boshockAura')).length;
      }
      if(stat==='power'&&rear.includes(slot)&&patriarchActive(who))value+=5000;
      if(stat==='power'&&slot==='vanguard')value+=10000*stravaFront(who);
      if(enabled()&&stat==='power'&&state[state.turn]===who){
        const count=(who.gFaceUp?.size||0)+Number(!!who.heart),front=slot==='vanguard'||slot.startsWith('front');
        if(front&&who.ahshaCrest&&ahshaVanguard(who)&&grade(who,'vanguard')>=3)value+=5000*(who.gFaceUp?.size||0);
        if(count>=2&&!who.vanguardSilenced){
          if(front&&hasOp(who.field.vanguard,'ahshaGFront')&&hasDuplicateRears(who))value+=5000;
          if(hasOp(who.field.vanguard,'ahshaDuplicate')&&Object.entries(who.field).some(([other,id])=>other!==slot&&!who.locked.has(other)&&name(id)===name(who.field[slot])))value+=5000;
        }
      }
      if(enabled()&&stat==='power'&&slot.startsWith('front')&&!who.vanguardSilenced&&
        hasOp(who.field.vanguard,'dianosAura')&&name(who.field[slot]).includes('英勇'))value+=5000;
      if(enabled()&&stat==='critical'&&slot==='vanguard'&&state[state.turn]===who&&!who.vanguardSilenced&&
        hasOp(who.field.vanguard,'polyphonicCritical')&&conditionApplies(who,slot,who.field.vanguard,{kind:'orderSubtypeCount',name:'楽装',min:2}))value+=1;
      if(enabled()&&state[state.turn]===who&&!who.vanguardSilenced&&!slot.startsWith('back')&&hasOp(who.field.vanguard,'purelightAura')){
        const count=who.prison?.length||0;
        if(stat==='power')value+=Math.floor(count/2)*5000;
        if(stat==='critical'&&count>=10)value+=1;
      }
      if(stat==='power'&&state[state.turn]===who)value+=modifiers(who,slot).reduce((sum,m)=>sum+(m.ownTurnPower||0),0);
      if(enabled()&&stat==='power'&&rear.includes(slot)&&hasOp(who.field[slot],'darkGamesPower')&&modifiers(who,slot).some(m=>m.darkGamesSelected))value+=5000;
      if (stat==='power') value+=gospelGrade(who,slot)*2000;
      if (slot==='vanguard' && !who.vanguardSilenced && enabled() && state[state.turn]===who && hasOp(who.field.vanguard,'griphoMarkerPower')) {
        const count = who.ryujuMarkers?.size || 0;
        if (stat==='power') value+=count*5000;
        if (stat==='critical' && count>=3) value+=1;
      }
      if(enabled()&&stat==='power'&&rear.includes(slot)&&hasOp(who.field[slot],'gaugeGiantPower')&&grade(who,'vanguard')>=3&&name(who.field.vanguard).includes('リィエル'))value+=5000;
      if(enabled()&&stat==='power'&&rear.includes(slot)&&hasOp(who.field[slot],'overchargePower')&&conditionApplies(who,slot,who.field[slot],{kind:'overchargeSelected'}))value+=10000;
      if(enabled()&&stat==='power'&&rear.includes(slot)&&hasOp(who.field[slot],'guraAura')&&conditionApplies(who,slot,who.field[slot],{kind:'calledByDivineVanguard'}))value+=5000;
      if(enabled()&&slot==='vanguard'&&!who.fighterSilenced&&who.rishiaDivineUsed&&name(who.field[slot]).includes('リシアフェール'))value+=stat==='power'?5000:stat==='critical'?1:0;
      if(enabled()&&stat==='power'&&hasOp(who.field[slot],'fusionTokenPower'))value+=grade(who,'vanguard')*5000;
      if (enabled() && stat === 'power' && state[state.turn] === who) {
        if(slot!=='vanguard'&&name(who.field[slot]).includes('幻真獣'))value+=modifiers(who,'vanguard').reduce((sum,m)=>sum+(m.mythAura||0)+(called(who,slot)?m.mythCalledAura||0:0),0);
        if(who.ryujuMarkers?.has(slot)&&/龍樹|マスクス/u.test(name(who.field.vanguard)))value+=5000;
        if(!who.vanguardSilenced&&['vanguard','frontLeft','frontRight'].includes(slot)&&hasOp(who.field.vanguard,'maskFusionAura')&&who.magicFusedTurn===state.turnNumber)value+=10000;
        if(slot!=='vanguard'&&called(who,slot)?.origin==='drop'&&modifiers(who,'vanguard').some(m=>m.voidAura))value+=5000;
        if(rear.includes(slot)&&hasOp(who.field[slot],'shalhoubAura')&&conditionApplies(who,slot,who.field[slot],{kind:'overchargeCount',min:3}))value+=5000;
        if(rear.includes(slot)&&onfallActive(who)&&hasOp(who.field[slot],'onfallAura'))value+=5000;
        if(slot==='vanguard'&&!who.vanguardSilenced&&hasOp(who.field[slot],'leviEmpyrean'))value+=who.soul.filter(id=>name(id)==='無限の宿命者レヴィドラス').length*5000;
        if(slot.startsWith('front')&&!who.fighterSilenced)value+=who.rearFrontAura||0;
        if(slot.startsWith('front')&&!who.vanguardSilenced&&hasOp(who.field.vanguard,'bragNexusAura')&&who.soul.some(id=>names(id).includes('零の運命者ブラグドマイヤー')))value+=5000;
        if(rear.includes(slot)&&hasOp(who.field[slot],'vedrockAura'))value+=Math.floor(who.bindDown.size/4)*10000;
        if(rear.includes(slot)&&hasOp(who.field[slot],'religialAura')&&grade(who,'vanguard')>=3&&name(who.field.vanguard).includes('リィエル'))value+=rear.some(slot=>!who.locked.has(slot)&&name(who.field[slot])==='聖竜ガブエリウス')||who.bind.some((id,index)=>!who.bindDown?.has(index)&&name(id)==='聖竜ガブエリウス')?10000:5000;
        if(['vanguard','frontLeft','frontRight'].includes(slot))value+=modifiers(who,'vanguard').reduce((sum,m)=>sum+(m.grantedFrontPower||0),0);
        if(rear.includes(slot)&&((who.gauge.length>=2&&hasOp(who.field[slot],'vinstarAura'))||(who.gauge.length>=4&&hasOp(who.field[slot],'araneaAura'))))value+=5000;
        if(['vanguard','frontLeft','frontRight'].includes(slot)&&modifiers(who,'vanguard').some(m=>m.gaugeFrontAura))value+=Math.floor(who.gauge.length/2)*5000;
        if(['vanguard','frontLeft','frontRight'].includes(slot))value+=who.frontPowerAura||0;
        if(slot==='vanguard')value+=(who.overVanguardAura||0)*10000;
        else value+=(who.overRearAura||0)*10000;
        if(who.phantomGabeAura&&['vanguard','frontLeft','frontRight'].includes(slot)){const count=who.bind.filter((id,index)=>!who.bindDown?.has(index)&&metadata.isKakugetsuOrder(card(id))).length;value+=count>=3?10000:count>=1?5000:0;}
        if(['vanguard','frontLeft','frontRight'].includes(slot)&&modifiers(who,'vanguard').some(m=>m.phantomBragAura)){const count=who.bind.length-(who.bindDown?.size||0);value+=5000+(count>=10?5000:0)+(count>=13?5000:0);}
        if(hasRace(who.field[slot],'幻影')&&modifiers(who,'vanguard').some(m=>m.gridAura))value+=who.bind.filter((id,index)=>!who.bindDown?.has(index)&&name(id)==='泡沫の極大魔法グリド・ラディアール').length>=3?10000:5000;
        if(slot==='vanguard'&&who.phantomGabeActive==='power'&&grade(who,slot)>=3&&name(who.field[slot]).includes('ガブエリウス'))value+=10000;
        if(slot.startsWith('front')&&hasOp(who.field[slot],'uniqueFrontProtection')&&uniqueRow(who,slot))value+=10000;
        if (!who.vanguardSilenced&&hasOp(who.field.vanguard, 'veritasAura')) value += 5000;
        if (slot !== 'vanguard' && called(who, slot) && name(who.field[slot]).includes('幻真獣') && orderEffects(who, 'moonAura').length) value += 5000;
      }
      if(enabled()&&stat==='power'&&rear.includes(slot)&&hasOp(who.field[slot],'dropDefense')&&(who===state.player?state.opponent:state.player).drop.length>=4)value+=2000;
      if (stat === 'power') value += markedRearEffects(who, slot).reduce((sum, step) => sum + step.power, 0);
      if (enabled() && stat === 'power' && slot.startsWith('front') && state[state.turn] === who) {
        for (const [source, id] of Object.entries(who.field)) {
          if (who.locked.has(source)) continue;
          for (const p of effectivePrograms(who,source,id)) if (p.ok && p.event === 'continuous' && compiler.matchesZone(p.zones, source)) for (const e of p.steps) if (e.op === 'gaugeAura') value += (who.gauge || []).filter(id => card(id).name === e.name).length * e.amount;
        }
      } return value;
    }
    function printedDrive(who,slot){
      if(slot==='vanguard'&&who.vanguardSilenced)return 1;
      const g=Number(card(who.field[slot]).grade);
      if(slot==='vanguard'&&(isParadise(who)||stravaFront(who))||g>=4)return 3;
      return g>=3?2:1;
    }
    const driveBase=(who,slot)=>modifiers(who,slot).findLast(m=>m.driveBase!=null)?.driveBase??printedDrive(who,slot);
    const abilityCriticalIncreased=(who,slot)=>modifiers(who,slot).some(m=>m.critical>0||m.criticalBase>1);
    function damageLimit(who){
      if(enabled()&&!who.vanguardSilenced&&(hasOp(who.field.vanguard,'greedonMaskDamage')||
        hasOp(who.field.vanguard,'greedonDamage')&&who.soul.some(id=>name(id)==='強欲魔竜グリードン')))return 7;
      return 6;
    }
    function checkDamageLimit(){
      if(state.result)return;
      const losers=['player','opponent'].filter(side=>state[side].damage.length>=damageLimit(state[side]));
      if(losers.length===2)state.result='引き分け';
      else if(losers[0])state.result=losers[0]==='player'?state.player.damage.length+'ダメージで敗北':'ミッションクリア！';
    }
    function drive(who, slot, raw=false) {
      const printed=printedDrive(who,slot);
      const all=modifiers(who,slot),protectedDrive=all.some(m=>m.protectSelfDrive),vinstar=enabled()&&rear.includes(slot)&&state[state.turn]===who&&who.gauge.length>=8&&hasOp(who.field[slot],'vinstarAura');
      const active=vinstar?all.filter(m=>!((m.drive||0)<0||m.driveBase!=null&&m.driveBase<printed)):protectedDrive?all.filter(m=>m.sourceId!==who.field[slot]||m.sourceSlot!==slot||!((m.drive||0)<0||m.driveBase!=null&&m.driveBase<printed)):all;
      const base=active.findLast(m=>m.driveBase!=null)?.driveBase??printed;
      const delta=slot==='vanguard'?(protectedDrive?Math.max(0,who.driveDelta||0):who.driveDelta||0)+(who.persona>0&&patriarch(who)?1:0):0;
      const value=base+active.reduce((n,m)=>n+(m.drive||0),0)+delta;
      return raw?value:Math.max(0,value);
    }
    function critical(who,slot){return Math.max(0,(modifiers(who,slot).findLast(m=>m.criticalBase!=null)?.criticalBase??1)+(who.critical[slot]||0)+bonus(who,slot,'critical')+(enabled()&&slot==='vanguard'&&state[state.turn]===who?(who.overVanguardAura||0)+(who.phantomGabeActive==='critical'&&grade(who,slot)>=3&&name(who.field[slot]).includes('ガブエリウス')?1:0):0));}
    function canAttackRear(who, slot) { return modifiers(who, slot).some(m => m.rearAttack)||(slot.startsWith('back')&&onfallActive(who)&&hasOp(who.field[slot],'onfallAura')&&rear.filter(s=>s.startsWith('back')&&s!==slot&&!who.locked.has(s)).every(s=>name(who.field[s])!==name(who.field[slot]))); }
    function endBattle() {
      for (const who of [state.player, state.opponent]) for (const slot of Object.keys(who.skillModifiers || {})) {
        who.skillModifiers[slot] = who.skillModifiers[slot].filter(modifier => modifier.duration !== 'battle');
      }
    }
    function endStride(side){
      const who=state[side];
      if(!who.heart)return null;
      const id=who.field.vanguard,heart=who.heart;
      who.gFaceUp.add(who.gDeck.length);who.gDeck.push(id);
      resetSlot(who,'vanguard');
      who.field.vanguard=heart.id;putRideOrigin(who,'field','vanguard',heart.originated);
      (who.skillModifiers??={}).vanguard=heart.modifiers;
      if(heart.turnPower==null)delete who.turnPower.vanguard;else who.turnPower.vanguard=heart.turnPower;
      if(heart.critical==null)delete who.critical.vanguard;else who.critical.vanguard=heart.critical;
      who.driveDelta=heart.driveDelta??0;
      delete who.heart;
      pruneArms(who);
      return {id,heartId:heart.id};
    }
    function powerBase(who,slot){
      const fixed=modifiers(who,slot).findLast(m=>m.powerBase!=null)?.powerBase;
      if(fixed!=null)return fixed;
      const id=who.field[slot],unit=card(id);
      const base=id=>who.ahshaCrest&&name(id).includes('アーシャ')&&Number(card(id).grade)===3?13000:Number(card(id).power)||0;
      if(slot==='vanguard'&&who.heart)return (parseInt(unit.power,10)||0)+base(who.heart.id);
      return who.ahshaCrest?base(id):undefined;
    }
    function blangdmireFieldSource() {
      const other = state.turn === 'player' ? 'opponent' : 'player';
      // ブラグドマイヤーのディヴァインスキルが付与するヴァンガードの能力無効。
      if (state[other].vanguardSilenced) return state.turn;
      return state[state.turn].vanguardSilenced ? other : null;
    }
    function endTurn(ended) {
      endBattle();
      delete state[ended].fighterSilenced;delete state[ended].vanguardSilenced;delete state[ended].rideLockPending;
      delete state[other(ended)].prisonSilence;
      for (const who of [state.player, state.opponent]) for (const slot of Object.keys(who.skillModifiers || {})) who.skillModifiers[slot] = who.skillModifiers[slot].filter(m => m.duration !== 'turn' && !(m.duration === 'enemyEnd' && m.owner !== ended));
      const next = (state.extraTurns || []).shift(); state.activeExtra = next || null;
      if (next && state[next.side].field[next.slot] === next.sourceId) { const who = state[next.side]; who.skillModifiers ??= {}; (who.skillModifiers[next.slot] ??= []).push({ drive: next.drive, duration: 'turn', owner: next.side }); }
      return next?.side || (ended === 'player' ? 'opponent' : 'player');
    }
    function diagnostics(id) { return programs(card(id).effect).filter(p => !p.ok).map(p => ({ text: p.text, reason: p.reason, rest: p.rest, message: compiler.failureMessage(p) })); }
    return {
      names, persona, onRide, granted, available, canPlayOrder, recordOrderPlay, normalOrderRule,blitzOrderRule, run, resetSlot,swapRear, grade, bonus, drive, canAttackRear, endBattle, endTurn, diagnostics, programs, suppressesCalledAuto, allowsRide,allowsCall, rideDiscardFree,gainsBoostIntercept, gainsBoost, gainsIntercept, canInterceptRear,conditionApplies,orderShield, protectedRear, canBind, isHitPrevented, hasPerfectGuard, isSentinel, recordAbilityCall,rearLeavePower,isFriend,isUnitized,unitizedIntercept:(who,slot)=>modifiers(who,slot).some(m=>m.intercept),unitizedShield:(who,slot)=>modifiers(who,slot).reduce((sum,m)=>sum+(m.unitized?m.shield||0:0),0),
      critical, blangdmireFieldSource,
      canDriveRear:(who,slot)=>modifiers(who,slot).some(m=>m.rearDrive),
      cannotIntercept:(who,slot)=>modifiers(who,slot).some(m=>m.cannotIntercept),
      powerBase,rearPersona,rideOrigin,takeRideOrigin,putRideOrigin,transferRideOrigin,endStride,hasBoost,
      isUnison,battleBoosters:(who,slot)=>modifiers(who,slot).findLast(m=>m.battleBoosters)?.battleBoosters,damageLimit,checkDamageLimit,allowsNormalCall,reforgedBind,
      pruneArms,
      cannotAttack: (who, slot) => modifiers(who, slot).some(m => m.cannotAttack), blocksSentinels: (who, slot) => modifiers(who, slot).some(m => m.blockSentinels),guardDistinctGrades:(who,slot)=>Math.max(0,...modifiers(who,slot).map(m=>m.guardDistinctGrades||0)),handGuardMinimum:(who,slot)=>Math.max(who.guardHandMinimumTurn===state.turnNumber||(who.prison?.length||0)>=2&&rear.includes(slot)&&hasOp(who.field[slot],'aquasGuard')?2:0,...modifiers(who,slot).map(m=>m.handGuardMinimum||0)),multiAttack:(who,slot)=>modifiers(who,slot).findLast(m=>m.multiAttack)?.multiAttack
    };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = MissionSkillEngine;
