const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const missionFolder = path.join(root, 'VGミッションファイト');
const Battle = require(path.join(missionFolder, 'mission-battle.js'));
const Compiler = require(path.join(missionFolder, 'mission-text-compiler.js'));
const Events = require(path.join(missionFolder, 'mission-events.js'));
const AI = require(path.join(missionFolder, 'mission-ai.js'));
const Metadata = require(path.join(root, 'VGカードリスト', 'card-metadata.js'));
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'));
const cards = new Map(read('VGカードリスト', 'cards_data.json').map(({image,...card}) => [card.cardId,card]));
const registrations = new Map(read('VGミッションファイト','ability-blocks.json').map(row=>[row.text,row]));
const recipes = read('VGデッキ作成','VG-registered-recipes.json').recipes;
const playable = recipes.filter(recipe=>recipe.mainDeck.length&&recipe.rideDeck.length);
const trials = read('VGデッキ作成','VG-trial-decks.json').decks.filter(deck=>Object.keys(deck.main||{}).length&&deck.ride?.[0]);
const targetIds = new Set(recipes.flatMap(recipe=>[...recipe.rideDeck,...recipe.mainDeck,...recipe.gDeck].map(row=>row.cardNumber)));
const rear = ['frontLeft','frontRight','backLeft','backRight','backCenter'];
const other = side => side === 'player' ? 'opponent' : 'player';
const entry = (cardId,count=1) => ({cardId,count});
const card = id => cards.get(id);
const isToken = id => String(card(id)?.cardType).startsWith('トークン');
const compiledById=new Map();
function programsFor(id){
  if(!compiledById.has(id))compiledById.set(id,Compiler.compile(card(id)?.effect,registrations));
  return compiledById.get(id);
}
function keyFor(rule){
  const event=rule.program?.event||rule.event;
  let text=rule.text||rule.program?.text||rule.effectText;
  if(!text){
    const candidates=programsFor(rule.id).filter(program=>program.event===event);
    if(candidates.length===1)text=candidates[0].text;
  }
  return [rule.id,event,text||rule.kind].join('|');
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function recipeField(recipe){
  const {ride,main,g}=recipe.editorDeck;
  return {
    field:{vanguard:ride[0]},
    remainingRide:Object.entries(ride).filter(([slot,id])=>slot!=='0'&&id&&card(id)?.name!=='エネルギージェネレーター').map(([,id])=>entry(id)),
    generator:Object.values(ride).filter(id=>card(id)?.name==='エネルギージェネレーター').map(id=>entry(id)),
    gDeck:Object.entries(g||{}).map(([id,count])=>entry(id,count)),
    remainingMain:Object.entries(main).map(([id,count])=>entry(id,count))
  };
}

function inventory(battle,side){
  const {state}=battle,who=state[side];
  const all=[
    ...Object.values(who.field),...who.hand,...who.deck,...who.rideDeck,...who.drop,
    ...who.soul,...who.damage,...who.bind,...who.gauge,...who.removed,
    ...who.order.map(row=>row.cardId),...Object.values(who.markers||{}).flat(),
    ...Object.values(who.fusedUnits||{}).flat(),...who.gDeck,
    ...Object.values(who.dressUnits||{}).flatMap(dress=>dress.cards)
  ];
  all.push(...(state[other(side)].prison||[]).map(entry=>entry.id));
  all.push(...Object.values(who.arms||{}).map(entry=>entry.id));
  all.push(...who.scout);
  if(who.heart)all.push(who.heart.id);
  if(who.ahshaCrest)all.push(who.ahshaCrest);
  if(state.guarding?.side===side)all.push(...state.guarding.cards.flatMap(row=>[row.id,...(row.dress?.cards||[])]));
  all.push(...(state.pendingAbilityGuardians||[]).filter(row=>row.side===side).map(row=>row.id));
  const counts={};
  for(const id of all){
    assert.ok(card(id), 'カードが存在しない: '+id);
    if(!isToken(id))counts[id]=(counts[id]||0)+1;
  }
  return counts;
}

function verifyState(battle,initial,external){
  const {state,skills}=battle;
  for(const side of ['player','opponent']){
    const who=state[side];
    assert.ok(Number.isInteger(who.energy)&&who.energy>=0,'エネルギーが不正');
    for(const [set,list] of [[who.damageDown,who.damage],[who.bindDown,who.bind],[who.gFaceUp,who.gDeck]])
      for(const index of set)assert.ok(Number.isInteger(index)&&index>=0&&index<list.length,'カードの向きを示す位置が不正');
    for(const slot of Object.keys(who.field)){
      assert.ok(card(who.field[slot]));
      assert.ok(Number.isFinite(battle.power(who,slot)),slot+'のパワーが不正');
      assert.ok(Number.isFinite(skills.drive(who,slot)),slot+'のドライブが不正');
      assert.ok(Number.isFinite(skills.critical(who,slot)),slot+'のクリティカルが不正');
    }
    const expected={...initial[side]};
    for(const [id,count] of Object.entries(external[side]))expected[id]=(expected[id]||0)+count;
    assert.deepEqual(inventory(battle,side),expected,side+'のカード枚数が変化');
  }
}

function controller(battle,random,coverage,external,pick){
  const {state,skills}=battle;
  let count=0;
  function choose(title,options,optional,finishLabel,decision){
    const enabled=options.filter(option=>!option.disabled);
    if(!enabled.length)return null;
    if(decision?.intent==='callDestination'){
      const vacant=enabled.filter(option=>!decision.own.field[option.slot]);
      if(vacant.length)return vacant[0];
    }
    if(optional&&title.startsWith('超越のコストで捨てる手札'))return null;
    if(title.includes('望む枚数')&&optional&&random()<0.35)return null;
    if(optional&&random()<0.08)return null;
    if(enabled.some(option=>option.preferred))return enabled.find(option=>option.preferred);
    const slots=enabled.filter(option=>option.slot&&!option.id);
    if(slots.length===enabled.length&&decision?.own){
      const vacant=slots.find(option=>!decision.own.field[option.slot]);
      if(vacant)return vacant;
    }
    return enabled[Math.floor(random()*enabled.length)];
  }
  async function execute(rule){
    assert.ok(++count<2500,'能力処理が繰り返されている: '+rule.title);
    const k=keyFor(rule);
    coverage.offered.add(k);
    let changed;
    try{changed=await skills.run(rule,pick||choose);}
    catch(error){throw new Error(card(rule.id)?.name+' ['+rule.event+'] '+rule.title,{cause:error});}
    if(changed){
      coverage.resolved.add(k);
      coverage.cards.add(rule.id);
      for(const motion of state.skillMotions||[]){
        if(motion.from==='external'&&!isToken(motion.id))external[motion.side][motion.id]=(external[motion.side][motion.id]||0)+1;
      }
    }else if(!rule.optional)coverage.failed.add(k);
    const events=Events.consume(state,changed);
    if(changed)await Events.dispatch(battle,rule,events,{skillEvent,entryAbilities:async()=>{},riddenAbilities,effectDamage});
    return changed;
  }
  async function skillEvent(event,ctx,include){
    return Events.resolve(battle,event,ctx,async candidates=>{
      for(const rule of candidates)coverage.offered.add(keyFor(rule));
      return candidates.find(rule=>rule.program?.steps.at(-1)?.op==='angboldUnlock')||candidates.find(rule=>!rule.optional)||candidates[0];
    },execute,include);
  }
  async function riddenAbilities(side){
    await skillEvent('ridden',{side,slot:'vanguard'});
    state.ridden=null;
  }
  const view={
    skill:skillEvent,
    guardianAbilities:ctx=>skillEvent('guardianEnter',ctx),
    chooseBlitz:async()=>true,
    playBlitz:execute,
    async reveal({id,label},apply){
      await apply();
      if(card(id)?.cardType==='トリガーユニット'){
        for(const program of skills.programs(card(id).effect).filter(program=>program.event==='trigger')){
          if(label==='ドライブチェック'||program.steps.every(step=>step.op==='standardTrigger')){
            coverage.resolved.add([id,program.event,program.text].join('|'));coverage.cards.add(id);
          }
        }
      }
    },
    chooseGuards:async(slot,incoming,target)=>{
      const options=incoming.options.filter(option=>option.shield>0||option.perfectGuard).sort((a,b)=>b.shield-a.shield);
      if(incoming.hitPrevented||incoming.defense>incoming.strength)return [];
      const who=state.player;
      if(target!=='vanguard'&&random()<0.5||who.damage.length<2&&random()<0.7)return [];
      const blitz=incoming.options.find(option=>option.source==='blitz');
      if(blitz&&random()<0.5)return [blitz.index];
      const chosen=[];
      let defense=incoming.defense;
      for(const option of options){
        if(option.perfectGuard&&who.damage.length>=4){chosen.push(option.index);break;}
        chosen.push(option.index);defense+=option.shield;
        if(defense>incoming.strength&&battle.validGuardSelection(incoming.options,chosen))return chosen;
      }
      return battle.validGuardSelection(incoming.options,chosen)&&who.damage.length>=4?chosen:[];
    }
  };
  const chooseTrigger=async(card,purpose,slots)=>slots.includes('vanguard')?'vanguard':slots[0];
  async function effectDamage(damage){await battle.effectDamage(damage,chooseTrigger,view);}
  return {execute,skillEvent,riddenAbilities,view,chooseTrigger};
}

function newCoverage(){return {offered:new Set(),resolved:new Set(),cards:new Set(),failed:new Set()};}

function writeCoverage(file,coverage){
  if(file)fs.writeFileSync(file,JSON.stringify({offered:[...coverage.offered],resolved:[...coverage.resolved],failed:[...coverage.failed]},null,2));
}

test('六王院スズネの構築済みデッキはライドラインで楽装を探し、手札とドロップから置いて攻められる',async()=>{
  const deck=trials.find(trial=>trial.id==='DZ-SS22:六王院スズネ');
  const alt='DZ-SS22/356', irise='DZ-SS22/366', navity='DZ-SS22/370', reverb='DZ-SS22/377';
  const shout='DZ-SS22/411', mania='DZ-SS22/412', token='DZ-SS22/T02';
  const player=recipeField({editorDeck:deck});
  const all=player.remainingMain;
  const fixed={ [irise]:[1], [navity]:[2], [reverb]:[3], 'DZ-SS22/375':[4], 'DZ-SS22/361':[5] };
  player.remainingMain=all.map(row=>({...row,positions:fixed[row.cardId]}));
  const enemy='DZ-BT01/010', filler='DZ-BT14/014';
  const opponent={field:{vanguard:enemy,frontRight:filler},remainingMain:[entry(filler,24)]};
  const battle=Battle.start({player,opponent},cards,[],registrations);
  const {state,skills}=battle,who=state.player;
  const external={player:{},opponent:{}};
  const initial={player:inventory(battle,'player'),opponent:inventory(battle,'opponent')};
  const {skillEvent,riddenAbilities,view}=controller(battle,seededRandom(9),newCoverage(),external,(title,options,optional,finish,decision)=>{
    if(decision?.callId===token){
      const slots=decision.rule.id===shout?['backRight']:decision.rule.id===irise?['backLeft']:['frontLeft','frontRight'];
      return slots.map(slot=>options.find(option=>option.slot===slot)).find(Boolean);
    }
    if(decision?.rule?.event==='enter'&&title.startsWith('カードを選ぶ')){
      if(decision.rule.id===irise)return options.find(option=>option.id===shout&&!option.disabled);
      const searched=decision.rule.id===deck.ride[1]?shout:mania;
      return options.find(option=>option.id===searched&&!option.disabled);
    }
    if(title.startsWith('オーダーゾーンに置くカード')){
      const [id,zone]=who.order.length?[mania,'drop']:[shout,'hand'];
      return options.find(option=>option.id===id&&option.zone===zone);
    }
    return options.find(option=>!option.disabled);
  });
  state.firstPlayer='opponent';
  who.hand.push(...who.deck.splice(0,5));
  for(const [grade,discard] of [[1,navity],[2,reverb],[3,mania]]){
    state.turnNumber=grade*2;
    state.phase='ride';
    battle.standForTurn('player');
    battle.drawForTurn('player');
    battle.chargeTurnEnergy('player');
    const previous=who.field.vanguard;
    const handIndex=who.hand.indexOf(discard);
    assert.ok(handIndex>=0);
    assert.ok(battle.ride(0,true,handIndex));
    await skillEvent('rideDiscard',{side:'player',slot:'rideDiscard',enterFrom:'hand'});
    state.rideDiscard=null;
    await riddenAbilities('player');
    const beforeSearch=who.hand.length;
    await skillEvent('enter',{side:'player',slot:'vanguard',enterFrom:'rideDeck',rideFrom:previous});
    assert.equal(who.field.vanguard,deck.ride[grade]);
    if(grade<3){
      assert.equal(who.hand.length,beforeSearch+1);
      assert.ok(who.hand.includes(grade===1?shout:mania));
    }
  }
  assert.ok(who.soul.includes(navity));
  assert.ok(who.drop.includes(mania));
  state.phase='main';
  assert.ok(!battle.canSetOrder(who.hand.indexOf(shout)));
  const expectedHand=[...who.hand];
  expectedHand.splice(expectedHand.indexOf(shout),1);
  expectedHand.push(...who.deck.slice(0,2));
  const energy=who.energy;
  await skillEvent('main',{side:'player',slot:'vanguard'});
  assert.deepEqual(who.hand,expectedHand);
  assert.equal(who.energy,energy-2);
  assert.deepEqual(who.order.map(order=>order.cardId),[shout]);
  assert.equal(who.field.backRight,token);
  assert.equal(skills.critical(who,'vanguard'),1);
  assert.equal(skills.available('main',{side:'player',slot:'vanguard'}).length,0);

  skills.endTurn('player');
  state.turnNumber+=2;
  battle.standForTurn('player');
  battle.chargeTurnEnergy('player');
  const handSize=who.hand.length;
  await skillEvent('main',{side:'player',slot:'vanguard'});
  assert.equal(who.hand.length,handSize);
  assert.deepEqual(who.order.map(order=>order.cardId),[shout,mania]);
  assert.ok(state.opponent.locked.has('frontRight'));
  assert.equal(skills.critical(who,'vanguard'),2);

  assert.ok(battle.call(who.hand.indexOf(irise),'frontLeft'));
  await skillEvent('enter',{side:'player',slot:'frontLeft',enterFrom:'hand'});
  // ダメージチェックとツインドライブの検証をトリガーの効果から独立させる。
  const checkCards=[];
  for(let index=0;index<3;index++){
    const normal=who.deck.findIndex(id=>card(id).cardType==='ノーマルユニット');
    assert.ok(normal>=0);
    checkCards.push(...who.deck.splice(normal,1));
  }
  who.deck.unshift(...checkCards);
  await battle.effectDamage({side:'player',count:1},(_,__,slots)=>slots.includes('backRight')?'backRight':slots[0],view);
  assert.deepEqual(who.damage,[checkCards[0]]);
  state.phase='battle';
  const sequence=await battle.attack('vanguard',false,'vanguard',[],()=> 'backRight',view);
  assert.equal(sequence.checks.filter(check=>check.label==='ドライブチェック').length,2);
  assert.equal(sequence.declared.units.player.vanguard,18000);
  assert.equal(who.damageDown.size,1);
  assert.equal(who.field.frontLeft,token);
  assert.equal(who.field.frontRight,token);
  assert.equal(who.field.backLeft,token);
  assert.equal(battle.power(who,'frontLeft'),20000);
  assert.ok(who.drop.includes(irise));
  verifyState(battle,initial,external);
});

test('クルミの再現デッキでゼーリストークンをコールし、後列からドライブチェックして相手ターン終了時に退却する',async t=>{
  const phantom='DZ-BT14/016',token='D-PR/1673',fontaine='DZ-BT14/018',critical='D-BT01/114';
  const original=playable.find(recipe=>recipe.recipeId==='kurumi-001');
  function prepare(recipe,fixed){
    const field=recipeField(recipe);
    return {...field,remainingMain:field.remainingMain.map(row=>({...row,positions:fixed[row.cardId]}))};
  }
  for(const [id,chapter] of [['kurumi-001','幻真星戦編'],['kurumi-003','運命星戦編']])await t.test(chapter,async()=>{
    const recipe=playable.find(recipe=>recipe.recipeId===id);
    const player=prepare(original,{[fontaine]:[8],[critical]:[10]});
    const opponent=prepare(recipe,{[phantom]:[1],[fontaine]:[8,11,12],[critical]:[13]});
    const random=seededRandom(27),savedRandom=Math.random;
    Math.random=random;
    try{
      const battle=Battle.start({player,opponent},cards,[],registrations,{random});
      const {state,skills}=battle,external={player:{},opponent:{}};
      const initial={player:inventory(battle,'player'),opponent:inventory(battle,'opponent')};
      const {execute,skillEvent,riddenAbilities,view}=controller(battle,random,newCoverage(),external,
        (_title,options,optional)=>optional?null:options.find(option=>!option.disabled));
      const chooseTrigger=(_card,_purpose,_slots,side)=>side==='opponent'&&state.activeAttacker?.slot==='backCenter'?'backCenter':'vanguard';
      const combat={...view,twoPlayers:true,chooseGuards:()=>[],skill:(event,context)=>skillEvent(event,context,rule=>!rule.optional)};
      const finishTurn=async side=>{
        state.phase='end';
        await skillEvent('turnEnd',{side},rule=>!rule.optional);
        await skillEvent('turnEndOther',{side:other(side)},rule=>!rule.optional);
        for(const owner of ['player','opponent']){
          Object.assign(state[owner],{turnPower:{},critical:{},persona:0,driveDelta:0});
        }
        verifyState(battle,initial,external);
        return skills.endTurn(side);
      };
      for(const side of ['player','opponent'])state[side].hand.push(...state[side].deck.splice(0,5));
      let side='player';
      for(let turn=1;turn<=7;turn++){
        state.turnNumber=turn;
        battle.standForTurn(side);
        battle.drawForTurn(side);
        battle.chargeTurnEnergy(side);
        const who=state[side];
        await skillEvent('rideStart',{side},rule=>!rule.optional);
        if(turn<=6){
          const previous=who.field.vanguard,fromDeck=turn!==6||id!=='kurumi-003';
          assert.ok(battle.ride(fromDeck?0:who.hand.indexOf(phantom),fromDeck,who.hand.findIndex(cardId=>cardId!==phantom)));
          await skillEvent('rideDiscard',{side},rule=>!rule.optional);
          await riddenAbilities(side);
          const enterFrom=fromDeck?'rideDeck':'hand';
          await skillEvent('enter',{side,slot:'vanguard',rideFrom:previous,enterFrom},rule=>!rule.optional);
          await Events.unitEntered(battle,{side,slot:'vanguard',id:who.field.vanguard,rideFrom:previous,enterFrom},
            (event,ctx)=>skillEvent(event,ctx,rule=>!rule.optional));
        }
        state.phase='main';
        await skillEvent('mainStart',{side},rule=>!rule.optional);
        if(turn===6){
          const summon=skills.available('main',{side,slot:'vanguard'}).find(rule=>rule.program?.steps.at(-1)?.op==='phantomZerisToken');
          assert.ok(summon,'泡沫の大魔法師 ゼーリス “幻影” の起動能力を使用できる');
          assert.ok(await execute(summon));
          assert.equal(who.field.backCenter,token);
          assert.equal(battle.power(who,'backCenter'),13000);
          assert.equal(skills.drive(who,'backCenter'),1);
          assert.equal(who.damageDown.size,1);
        }
        if([3,6,7].includes(turn)){
          state.phase='battle';
          await skillEvent('battleStart',{side},rule=>!rule.optional);
          const sequence=side==='player'?await battle.attack('vanguard',false,'vanguard',[],chooseTrigger,combat):
            await battle.enemyAttack('vanguard',[],'vanguard',chooseTrigger,combat,false);
          assert.ok(sequence);
        }
        if(turn===6){
          assert.equal(battle.power(state.player,'vanguard'),23000,'ダメージトリガーで相手のパワーが上がった');
          const rearAttack=AI.attackChoices(battle,cards).find(choice=>choice.value?.slot==='backCenter'&&choice.value.target==='vanguard')?.value;
          assert.ok(rearAttack,'相手よりパワーが低くても、ドライブチェックがある後列アタックはNPCの候補に入る');
          const handBefore=[...who.hand];
          const attack=await battle.enemyAttack(rearAttack.slot,[],rearAttack.target,chooseTrigger,combat,rearAttack.boost);
          assert.ok(attack);
          assert.deepEqual(attack.checks.filter(check=>check.label==='ドライブチェック').map(check=>check.id),[critical]);
          assert.deepEqual(who.hand,[...handBefore,critical]);
          assert.equal(battle.power(who,'backCenter'),23000);
          assert.ok(who.rested.has('backCenter'));
          assert.equal(who.rearDriveCheckedTurn,turn);
        }
        side=await finishTurn(side);
        if(turn===6){
          assert.equal(who.field.backCenter,token);
          assert.equal(skills.canAttackRear(who,'backCenter'),false);
          assert.equal(battle.driveChecks(who,'backCenter'),0);
        }
        if(turn===7){
          assert.equal(state.opponent.field.backCenter,undefined);
          assert.ok(!state.opponent.drop.includes(token));
        }
      }
    }finally{Math.random=savedRandom;}
  });
});

async function playRecipe(recipe,seed,coverage){
  const random=seededRandom(seed);
  const savedRandom=Math.random;
  Math.random=random;
  try{
    const battle=Battle.start({player:recipeField(recipe),opponent:recipeField(recipe)},cards,[],registrations);
    const {state,skills}=battle,external={player:{},opponent:{}};
    const controllerWithCoverage=controller(battle,random,coverage,external);
    const {skillEvent,execute,riddenAbilities,view,chooseTrigger}=controllerWithCoverage;
    const initial={player:inventory(battle,'player'),opponent:inventory(battle,'opponent')};
    for(const side of ['player','opponent'])state[side].hand.push(...state[side].deck.splice(0,5));
    let side='player';
    for(let turn=1;turn<=18&&!state.result;turn++){
      state.turnNumber=turn;
      battle.standForTurn(side);
      battle.drawForTurn(side);
      battle.chargeTurnEnergy(side);
      const who=state[side];
      await skillEvent('rideStart',{side});
      const rideIndex=who.rideDeck.findIndex(id=>battle.canRide(id,true));
      const personaIndex=who.hand.findIndex(id=>battle.canRide(id,false)&&skills.persona(who.field.vanguard,id));
      const alternateIndex=who.hand.findIndex(id=>battle.canRide(id,false)&&id!==who.field.vanguard&&Number(card(id).grade)>=3);
      const handRide=personaIndex>=0?personaIndex:random()<0.5?alternateIndex:-1;
      if(!state.result&&(rideIndex>=0||handRide>=0)){
        const fromDeck=rideIndex>=0,previous=who.field.vanguard;
        const discard=fromDeck?who.hand.findIndex(id=>card(id)?.effect?.includes('ライドデッキからライド')||card(id)?.effect?.includes('ライドフェイズに')):-1;
        const cost=fromDeck&&skills.rideDiscardFree(who,who.rideDeck[rideIndex])?undefined:Math.max(0,discard);
        assert.ok(battle.ride(fromDeck?rideIndex:handRide,fromDeck,cost));
        if(state.rideDiscard){
          const discard={...state.rideDiscard};
          await skillEvent('rideDiscard',{side,slot:'rideDiscard',enterFrom:'hand'});
          const index=who.drop.lastIndexOf(discard.id);
          if(index>=0)await skillEvent('otherDiscard',{side,discard:{id:discard.id,index}});
          state.rideDiscard=null;
        }
        await riddenAbilities(side);
        await skillEvent('enter',{side,slot:'vanguard',rideFrom:previous,enterFrom:fromDeck?'rideDeck':'hand'});
        await Events.unitEntered(battle,{side,slot:'vanguard',id:who.field.vanguard,rideFrom:previous,enterFrom:fromDeck?'rideDeck':'hand'},skillEvent);
        battle.drawForPersona();
      }
      if(state.result)break;
      await skillEvent('strideStep',{side});
      if(state.result)break;
      state.phase='main';
      await skillEvent('mainStart',{side});
      // セットオーダー・ノーマルオーダーを通常プレイし、リアガードをコールする。
      for(let pass=0;pass<3;pass++){
        for(let index=0;index<who.hand.length;index++){
          if(battle.canSetOrder(index)){
            const id=who.hand[index];
            assert.ok(battle.setOrder(index));
            await skillEvent('orderPlaced',{side,slot:'order:'+(who.order.length-1)});
            await skillEvent('orderUsed',{side,orderUse:{id,event:'setOrder'}});
            break;
          }
          const order=skills.normalOrderRule(index);
          if(order&&await execute(order))break;
        }
        for(const slot of rear.filter(slot=>!who.field[slot])){
          const available=who.hand.map((id,index)=>({id,index})).filter(row=>battle.canCall(row.index)&&card(row.id).cardType==='ノーマルユニット');
          if(!available.length)continue;
          const worn=available.map(row=>({...row,dress:battle.dressOptions(row.index,slot)[0]})).find(row=>row.dress);
          const wanted=worn||available.find(row=>slot.startsWith('front')?Number(card(row.id).grade)>=2:Number(card(row.id).grade)<=1)||available[0];
          assert.ok(battle.call(wanted.index,slot,wanted.dress?.sources));
          await skillEvent('enter',{side,slot,enterFrom:wanted.dress?.type||'hand'});
          await Events.unitEntered(battle,{side,slot,id:wanted.id,enterFrom:wanted.dress?.type||'hand'},skillEvent);
        }
        await skillEvent('main',{side});
        if(state.result)break;
      }
      verifyState(battle,initial,external);
      if(turn>1&&!state.result){
        state.phase='battle';
        await skillEvent('battleStart',{side});
        for(let n=0;n<15&&!state.result;n++){
          const attackers=battle.attackers(who);
          if(!attackers.length)break;
          const slot=attackers.includes('vanguard')&&random()<0.45?'vanguard':attackers[0];
          const enemy=state[other(side)];
          const target=random()<0.2?['frontLeft','frontRight'].find(slot=>enemy.field[slot]&&!enemy.locked.has(slot))||'vanguard':'vanguard';
          const boost=!!battle.booster(slot,who)&&random()<0.75;
          const result=side==='player'?await battle.attack(slot,boost,target,undefined,chooseTrigger,view):await battle.enemyAttack(slot,undefined,target,chooseTrigger,view,boost);
          if(!result)break;
          verifyState(battle,initial,external);
        }
      }
      if(state.result)break;
      skills.endStride(side);
      state.phase='end';
      await skillEvent('turnEnd',{side});
      await skillEvent('turnEndOther',{side:other(side)});
      for(const current of [state.player,state.opponent]){
        current.turnPower={};current.critical={};current.persona=0;current.driveDelta=0;current.rasPending=false;current.rasStood=null;
      }
      who.locked.clear();
      side=skills.endTurn(side);
    }
    verifyState(battle,initial,external);
  }finally{Math.random=savedRandom;}
}

test('再現デッキの収録カードと能力登録を照合する',t=>{
  assert.ok(playable.length&&targetIds.size);
  for(const id of targetIds){
    assert.ok(card(id),id);
    for(const program of programsFor(id)){
      assert.ok(program.ok,id+' '+program.text);
      assert.ok(registrations.has(program.text),id+' '+program.text);
    }
  }
  t.diagnostic(playable.length+'収録済みデッキ、'+targetIds.size+'種類');
});

function continuousCondition(battle,condition,id,slot){
  if(!condition)return;
  const {state}=battle,own=state.player,enemy=state.opponent;
  const find=(predicate)=>[...cards.values()].find(candidate=>candidate.cardType==='ノーマルユニット'&&predicate(candidate))?.cardId;
  switch(condition.kind){
    case 'all':condition.conditions.forEach(child=>continuousCondition(battle,child,id,slot));break;
    case 'ownVanguard':own.field.vanguard=find(c=>c.name.includes(condition.name)&&Number(c.grade)>=condition.min);break;
    case 'ownNamedDivine':own.field.vanguard=find(c=>c.name.includes(condition.name)&&c.effect.includes('ディヴァインスキル'));break;
    case 'ownGrade':own.field.vanguard=find(c=>Number(c.grade)>=condition.amount);break;
    case 'enemyGrade':enemy.field.vanguard=find(c=>Number(c.grade)>=condition.min);break;
    case 'anyCalledByVanguard':own.abilityCallSources=[{turn:state.turnNumber,vanguard:true,sourceId:find(c=>c.name.includes(condition.name)&&Number(c.grade)>=3)}];break;
    case 'boosting':state.activeAttacker={side:'player',boostSlot:slot,slot:'frontLeft'};break;
    case 'release':own.release={vanguard:true};break;
    case 'orderPlayed':own.normalOrderPlayed=true;break;
    case 'enemyTrigger':enemy.triggerCheckedTurn=state.turnNumber;break;
    case 'sameNameZone':own[condition.zone].push(id);break;
    case 'zoneCount':(condition.side==='enemy'?enemy:own)[condition.zone].push(...Array(condition.amount).fill('DZ-BT01/117'));break;
    case 'unitCount':for(const site of rear)if(!own.field[site])own.field[site]='DZ-BT01/117';break;
    default:throw new Error('未設定の永続条件: '+condition.kind);
  }
}

test('各カードの永続パワー・シールド増加とキーワードを独立して検証する',()=>{
  let count=0;
  for(const id of targetIds)for(const program of programsFor(id)){
    if(program.event!=='continuous')continue;
    for(const step of program.steps.filter(step=>['continuousStats','grantKeyword'].includes(step.op))){
      const testCards=new Map(cards);
      const source={...card(id),effect:program.text};
      testCards.set(id,source);
      const slot=['frontLeft','backLeft','vanguard','guardian'].find(slot=>Compiler.matchesZone(program.zones,slot));
      assert.ok(slot,id+' '+program.text);
      const base={field:{vanguard:'DZ-BT01/010'},remainingMain:[entry('DZ-BT01/117',20)]};
      const battle=Battle.start({player:base,opponent:base},testCards,[],registrations);
      const {state,skills}=battle,own=state.player;
      state.turnNumber=3;state.turn=step.turn==='相手'?'opponent':'player';
      if(slot!=='guardian')own.field[slot]=id;
      else own.hand.push(id);
      const scope=slot==='guardian'?'guardian':slot;
      continuousCondition(battle,program.condition,id,scope);
      assert.ok(skills.conditionApplies(own,scope,id,program.condition),id+' 永続条件: '+program.text);
      if(step.adjustment){
        const adjustment=step.adjustment.condition;
        if(adjustment.kind==='ownGrade'&&program.condition?.kind==='ownVanguard'){
          const matching=[...cards.values()].find(candidate=>candidate.name.includes(program.condition.name)&&Number(candidate.grade)>=adjustment.amount);
          if(matching)own.field.vanguard=matching.cardId;
          else own.skillModifiers={vanguard:[{grade:adjustment.amount-skills.grade(own,'vanguard')}]};
        }else continuousCondition(battle,adjustment,id,scope);
        assert.ok(skills.conditionApplies(own,scope,id,program.condition),id+' 基本条件');
        assert.ok(skills.conditionApplies(own,scope,id,adjustment),id+' 追加条件');
      }
      const getPower=()=>battle.power(own,slot);
      const getShield=()=>battle.shield(id,own);
      if(step.op==='grantKeyword'){
        const actual=step.keyword==='ブースト'?skills.gainsBoost(own,slot):skills.canInterceptRear(own,slot);
        assert.ok(actual,id+' '+program.text);
      }else{
        const adjustment=step.adjustment&&skills.conditionApplies(own,scope,id,step.adjustment.condition)?step.adjustment.amount:0;
        const power=slot==='guardian'?null:getPower(),shield=getShield();
        source.effect='';
        if(slot!=='guardian'&&step.stat==='パワー')assert.equal(power-getPower(),step.amount+adjustment,id+' '+program.text);
        if(Compiler.matchesZone(program.zones,'guardian')&&(step.stat==='シールド'||step.shield!=null)){
          assert.equal(shield-getShield(),step.stat==='シールド'?step.amount+adjustment:step.shield,id+' '+program.text);
        }
      }
      count++;
    }
  }
  assert.ok(count>0);
});

test('登録済みの全再現デッキでライド・コール・能力・アタックを進める',async t=>{
  const coverage=newCoverage(),errors=[];
  const repetitions=Number(process.env.RECIPE_TEST_SEEDS||3);
  for(let iteration=0;iteration<repetitions;iteration++){
    for(const [index,recipe] of playable.entries()){
      const seed=iteration*1009+index+100;
      try{await playRecipe(recipe,seed,coverage);}
      catch(error){errors.push(recipe.recipeId+' '+recipe.character+' seed='+seed+' '+error.stack+(error.cause?'\n原因: '+error.cause.stack:''));}
    }
  }
  t.diagnostic(playable.length*repetitions+'対戦、能力候補 '+coverage.offered.size+'件、解決 '+coverage.resolved.size+'件、解決済みカード '+coverage.cards.size+'種類');
  writeCoverage(process.env.RECIPE_TEST_COVERAGE,coverage);
  assert.deepEqual(errors,[]);
});

test('構築済みデッキの全収録カードに能力処理が登録されている',()=>{
  const deckIds=trials.flatMap(deck=>[...Object.values(deck.ride),...Object.keys(deck.main),...Object.keys(deck.g||{})]);
  const externalIds=['DZ-SS21/T01','DZ-SS22/T02','DZ-SS22/T03','DZ-SS22/T04','DZ-SS22/T05','DZ-SS12/T01'];
  for(const id of new Set([...deckIds,...externalIds].filter(Boolean))){
    assert.ok(card(id),id+' がカードリストに存在しない');
    for(const program of programsFor(id)){
      assert.ok(program.ok,id+' '+program.text+' の処理が未実装');
      assert.ok(registrations.has(program.text),id+' '+program.text+' が未登録');
    }
  }
});

test('登録済みの構築済みデッキでライド・コール・能力・アタックを進める',async t=>{
  const coverage=newCoverage();
  const repetitions=Number(process.env.TRIAL_TEST_SEEDS||3);
  for(let iteration=0;iteration<repetitions;iteration++){
    for(const [index,deck] of trials.entries()){
      const seed=iteration*1009+index+100;
      try{await playRecipe({editorDeck:deck},seed,coverage);}
      catch(error){throw new Error(deck.id+' seed='+seed,{cause:error});}
    }
  }
  t.diagnostic(trials.length*repetitions+'対戦、能力解決 '+coverage.resolved.size+'件');
  writeCoverage(process.env.TRIAL_TEST_COVERAGE,coverage);
});
