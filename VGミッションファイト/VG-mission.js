(() => {
  const field = document.querySelector('#field'), hand = document.querySelector('#hand');
  const dialog = document.querySelector('#detail'), title = document.querySelector('#detail-title');
  const image = document.querySelector('#detail-image'), info = document.querySelector('#detail-text');
  const actions = document.createElement('div');
  dialog.append(actions);
  const board = field.closest('.arena');
  // セリフはフォーカス位置に関係なくEnterで次へ。選択肢やカード操作とは分離する。
  document.addEventListener('keydown', event => {
    if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
    const modal=document.querySelector('dialog:modal');
    const next=modal?.id==='learn-coach' ? modal.querySelector('button')
      : modal?.id==='story' ? modal.querySelector('.story-next') : null;
    if(!next||next.hidden||next.disabled)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat)next.click();
  },true);
  let customRules = [];
  let mission, practiceSource, cards, battle, training = false;
  let learnReturn = '../VG-rule.html#game-title';
  function button(label, fn) {
    const el = document.createElement('button');
    el.type = 'button'; el.textContent = label; el.onclick = fn;
    return el;
  }
  function show(heading, text, card, buttons = []) {
    title.textContent = heading; info.textContent = text;
    image.hidden = !card;
    if (card) {image.src = card.image; image.alt = card.name;}
    else image.removeAttribute('src');
    actions.replaceChildren(...buttons);
    if (!dialog.open) dialog.showModal();
  }
  function details(card, buttons = []) {
    const unsupported=battle?.skills?.diagnostics(card.cardId)||[];
    const extra=unsupported.length?[button('能力の解釈状況',()=>show('共通解釈の対象外',unsupported.map(x=>x.reason+'：'+x.rest).join('\n\n')+'\n\nこの部分は共通処理では実行しません。専用処理があるカードはそちらを使用します。'))]:[];
    show(card.name, card.effect || '', card, [...buttons,...extra]);
  }
  function trainingMission() {
    function prepare(deck, opponent) {
      const pool = (deck?.main || []).flatMap(e => Array(e.count).fill(e.cardId)).filter(id => cards.has(id));
      const take = predicate => {
        const i = pool.findIndex(id => predicate(cards.get(id)));
        return i >= 0 ? pool.splice(i,1)[0] : undefined;
      };
      const normal = c => c.cardType === 'ノーマルユニット';
      const ride = deck?.ride?.find(e => Number(cards.get(e.cardId)?.grade) === 3);
      const vanguard = ride?.cardId || take(c => normal(c) && Number(c.grade) === 3);
      if (!vanguard) throw Error('練習には両方のデッキにグレード3のユニットが必要です。');
      const state = {field:{vanguard},hand:[],damage:[]};
      if (opponent) {
        const guard = take(c => Number(c.shield) > 0);
        if (guard) state.hand.push({cardId:guard,count:1});
        state.damage = pool.splice(0,5).map(cardId => ({cardId,count:1}));
      } else {
        state.field.frontLeft = take(c => normal(c) && Number(c.grade) === 2);
        state.field.backLeft = take(c => normal(c) && Number(c.grade) === 1);
      }
      state.remainingMain = pool.map(cardId => ({cardId,count:1}));
      return state;
    }
    const source = mission || practiceSource;
    return {player:prepare(source?.player,false), opponent:prepare(source?.opponent,true),objective:source?.objective};
  }
  function ready() {
    return mission && ['player','opponent'].every(side => mission[side]?.field?.vanguard &&
      (mission[side].remainingMain || mission[side].remainingDeck || []).some(e => e.count > 0));
  }
  function playStory(story, lastLabel = 'ファイトスタート！', askChoice = false) {
    if (!story?.lines?.length) return Promise.resolve();
    const stage = document.querySelector('#story');
    const cast = stage.querySelector('.story-cast');
    const next = stage.querySelector('.story-next');
    const skip = stage.querySelector('.story-skip');
    const portraits = new Map();
    let index = 0;
    function drawLine() {
      const line = story.lines[index];
      const speaker = story.actors?.find(actor => actor.name === line.speaker);
      const actors = line.actors ?? (speaker ? [speaker] : []);
      const visible = actors.map(actor => {
        let img = portraits.get(actor.name);
        if (!img) { img = new Image(); portraits.set(actor.name,img); }
        img.src = actor.image;
        img.alt = actor.name;
        img.style.left = (actor.x ?? 50) + '%';
        img.style.top = (actor.y ?? 5) + '%';
        img.style.height = (actor.height ?? 110) + '%';
        img.classList.toggle('listening', Boolean(line.speaker) && actor.name !== line.speaker);
        return img;
      });
      cast.replaceChildren(...visible);
      stage.querySelector('.story-speaker').textContent = line.speaker || 'ナレーション';
      stage.querySelector('p').textContent = line.text;
      next.textContent = index === story.lines.length-1 ? lastLabel : '次へ ▸';
    }
    stage.style.backgroundImage = story.background ? 'url('+JSON.stringify(story.background)+')' : '';
    drawLine();
    stage.showModal();
    if (askChoice) {
      next.hidden = skip.hidden = true;
      const choice = document.querySelector('#ending-choice');
      return new Promise(resolve => {
        choice.oncancel = event => event.preventDefault();
        choice.addEventListener('close', () => {
          stage.close();
          next.hidden = skip.hidden = false;
          cast.replaceChildren();
          resolve(choice.returnValue);
        }, {once:true});
        choice.showModal();
      });
    }
    next.focus();
    return new Promise(resolve => {
      function finish() { stage.close(); cast.replaceChildren(); next.onclick=skip.onclick=stage.oncancel=null; resolve(); }
      next.onclick = () => ++index < story.lines.length ? drawLine() : finish();
      skip.onclick = finish;
      stage.oncancel = event => { event.preventDefault(); finish(); };
    });
  }
  async function begin(demo, showIntro = true) {
    try { customRules = mission?.abilities === false ? [] : await MissionAbilities.read(); battle = MissionBattle.start(demo ? trainingMission() : mission, cards, customRules); }
    catch (error) { show('盤面を開始できません',error.message,null); return; }
    training = demo;
    dialog.close();
    board.hidden = true;
    if (showIntro) await playStory(missionStories[(demo ? practiceSource : mission)?.id]);
    board.hidden = false;
    if (mission?.learn) {
      for(let i=0;i<5;i++) {
        render('waiting');
        const {player,opponent}=battle.state;
        await animateTurnDraw('player',player.deck[0],280);
        player.hand.push(player.deck.shift());
        opponent.hand.push(opponent.deck.shift());
      }
      render('waiting');
      const who=battle.state.player;
      const exchange=await selectHand(who.hand.map((_,i)=>i),indices=>'引き直す '+indices.length+'枚','手札を確定',true);
      // 元の手札位置を保持してから取り除く。移動中の複製と元カードを二重表示しない。
      const returned=exchange.sort((a,b)=>b-a).map(index=>({
        id:who.hand[index],sourcePoint:abilityPoint('player','hand',index),element:hand.children[index]
      }));
      for(const index of exchange)who.hand.splice(index,1);
      if (returned.length) {
        const wasInert=board.inert;board.inert=true;
        try {
          for(const item of returned)if(item.element)item.element.style.visibility='hidden';
          await animateSkillMotions(returned.map(({id,sourcePoint})=>({side:'player',id,sourcePoint,from:'hand',to:'deck'})));
          who.deck.push(...returned.map(item=>item.id));
          render('waiting');
          for(let i=who.deck.length-1;i>0;i--){
            const j=Math.floor(Math.random()*(i+1)); [who.deck[i],who.deck[j]]=[who.deck[j],who.deck[i]];
          }
          await animateSkillMotions([{side:'player',shuffle:true}]);
          for(let i=0;i<returned.length;i++){
            const id=who.deck[0];await animateTurnDraw('player',id,520);
            who.hand.push(who.deck.shift());render('waiting');
          }
        }finally{board.inert=wasInert;}
      }
      await standUpVanguards();
      mission.seen.clear();
      mission.firstTurn = true;
    }
    if(mission?.learn) await LearnFight.coach(mission,'先攻決定');
    void turnStart(mission?.learn ? 'opponent' : 'player');
  }
  async function standUpVanguards() {
    render('faceDown');
    board.inert=true;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const starters=['player','opponent'].map(side=>{
      const unit=field.querySelector('[data-unit-side="'+side+'"][data-unit-slot="vanguard"]');
      const card=cards.get(battle.state[side].field.vanguard);
      return {side,unit,img:unit.querySelector('.unit-face'),card};
    });
    try {
      await Promise.all(starters.map(async ({side,unit,img,card})=>{
        const face=new Image();
        face.src=card.image;
        const deck=field.querySelector('img[alt="'+(side==='player'?'自分の':'相手の')+'ライドデッキ"]');
        const start=deck?.getBoundingClientRect(), end=unit.getBoundingClientRect();
        const sign=side==='player'?1:-1;
        const placement=start && !reduced ? img.animate([
          {translate:sign*(start.left+start.width/2-end.left-end.width/2)+'px '+sign*(start.top+start.height/2-end.top-end.height/2)+'px'},
          {translate:'0px 0px'}
        ],{duration:420,easing:'ease-out'}).finished : Promise.resolve();
        await Promise.all([placement,face.decode().catch(()=>{})]);
      }));
      await announce('スタンドアップ');
      await Promise.all([announce('ヴァンガード'), ...starters.map(async ({img,card})=>{
        if(!reduced) await img.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(90deg)'}],{duration:170,easing:'ease-in'}).finished;
        img.src=card.image;
        img.alt=card.name;
        if(!reduced) await img.animate([{transform:'rotateY(-90deg)'},{transform:'rotateY(0deg)'}],{duration:200,easing:'ease-out'}).finished;
      })]);
    } finally {
      render();
      board.inert=false;
    }
  }
  const phaseNames={ride:'ライドフェイズ',main:'メインフェイズ',battle:'アタックフェイズ',end:'エンドフェイズ'};
  const advance=document.querySelector('#phase-next');
  const rideButton=document.querySelector('#ride-action');
  let callIndex=null;
  let handSelection = null;
  const handAction = button('', () => useSelectedHand());
  handAction.hidden = true;
  rideButton.after(handAction);

  async function useSelectedHand() {
    if (!handSelection || dialog.open || field.closest('.arena').inert) return;
    const {index, id} = handSelection;
    const state = battle.state;
    if (state.turn !== 'player' || state.result || state.player.hand[index] !== id) return;
    if (state.phase === 'ride' && battle.canRide(id, false)) {
      if (await placeUnit(index, 'vanguard')) void phase('main');
    } else if (battle.canSetOrder(index)) {
      if (battle.setOrder(index)) {
        await moveToZone(id, hand.children[index], 'player', 'order');
        render();

      }
    } else if (state.phase === 'main' && battle.canCall(index)) {
      field.querySelector('.call-slot')?.focus();
    }
  }

  document.addEventListener('keydown', event => {
    if (field.inert || !handSelection || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = battle.state.phase === 'ride' ? 'KeyR' : 'KeyC';
    if (event.code === key && !dialog.open && !field.closest('.arena').inert) {
      event.preventDefault();
      useSelectedHand();
    }
  });
  async function announce(text, outcome = '') {
    const banner=document.querySelector('#phase-banner'), arena=field.closest('.arena');
    banner.dataset.outcome=outcome;
    banner.querySelector('small').textContent=outcome ? 'MISSION RESULT' : battle.state.turn==='player'?'YOUR TURN':'OPPONENT TURN';
    banner.querySelector('strong').textContent=text;
    banner.hidden=false;arena.inert=true;
    try { await new Promise(done=>setTimeout(done,outcome ? 1800 : 780)); }
    finally {banner.hidden=true;arena.inert=false;}
  }
  const retry = document.querySelector('#mission-retry');
  retry.onclick = () => begin(training);
  function returnToMissionButton() {
    if (mission?.learn) { location.assign(learnReturn); return; }
    if (window.parent !== window) window.parent.postMessage({type:'close-vg-mission'},'*');
    else location.assign('../VG-rule.html#mission-'+encodeURIComponent((training ? practiceSource : mission)?.id ?? 'preview'));
  }
  async function finish() {
    render();
    const result = battle.state.result;
    if (result.startsWith('設定を確認')) {
      show('配置の確認',result,null);
    } else {
      const won = result === 'ミッションクリア！' || (mission?.learn ? result.startsWith('相手の山札切れ') : result === '相手の山札切れ');
      const completedFight=result==='ミッションクリア！' || result==='6ダメージで敗北' || result.includes('山札切れ');
      if(completedFight) await MissionLearning.complete(battle.state.learningId,battle.state.learningSteps,!won);
      const outcome = won ? 'win' : 'lose';
      await announce(won ? 'WIN' : 'LOSE', outcome);
      const story = missionStories[(training ? practiceSource : mission)?.id];
      const ending = story?.[outcome];
      const scene = {background:story?.background, actors:story?.actors, ...ending};
      if (won) {
        await playStory(scene, 'ルール紹介に戻る');
        returnToMissionButton();
        return;
      }
      await playStory(scene, '次へ ▸');
      const speaker = ending?.choiceSpeaker ?? ending?.lines?.at(-1)?.speaker ?? story?.actors?.[0]?.name;
      const lines = {question:'もう一度挑戦する？',retry:'そう来なくっちゃ！',leave:'また挑戦してね！',...missionChoiceLines[speaker]};
      const say = key => {
        const custom = mission?.choiceDialogue?.[key];
        return {...scene, lines:(custom?.length ? custom : [lines[key]]).map(text => ({speaker,text}))};
      };
      const question = say('question');
      if (question.lines.length > 1) {
        await playStory({...question, lines:question.lines.slice(0, -1)}, '次へ ▸');
      }
      const answer = await playStory({...question, lines:question.lines.slice(-1)},'',true);
      if (answer === 'retry') {
        await playStory(say('retry'),'ファイトスタート！');
        await begin(training,false);
      } else {
        await playStory(say('leave'),'ルール紹介に戻る');
        returnToMissionButton();
      }
      return;
    }
    retry.hidden = false;
  }
  async function turnStart(side) {
    retry.hidden=true;
    battle.state.turn=side;
    battle.state.turnNumber=(battle.state.turnNumber || 0)+1;
    battle.state.phase="start";
    render();
    if (mission?.learn && side==='player') await LearnFight.coach(mission,'start');
    await announce(side==='player'?'あなたのターン':'相手のターン');
    const who = battle.state[side];
    const restedSlots = new Set(who.rested);
    const restedOrders = who.order.map(order => order.rested);
    battle.standForTurn(side);
    battle.chargeTurnEnergy(side);
    battle.state.phase='stand';
    render();
    const motions = [];
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 520;
    function standImage(image, position = '') {
      motions.push(image.animate([
        {transform: position + ' rotate(90deg)'},
        {transform: position + ' rotate(0deg)'}
      ], {duration, easing: 'ease-out'}).finished);
    }
    for (const unit of field.querySelectorAll('[data-unit-side="' + side + '"]')) {
      const slot = unit.dataset.unitSlot;
      if (restedSlots.has(slot) && !who.rested.has(slot)) standImage(unit.querySelector('img'));
    }
    field.querySelectorAll('.order-pile[data-side="' + side + '"] img').forEach((image, i) => {
      if (restedOrders[i] && !who.order[i].rested) standImage(image, 'translate(-50%,-50%)');
    });
    const arena = field.closest('.arena');
    arena.inert = true;
    try { await Promise.all(motions); } finally { arena.inert = false; }
    battle.state.phase='draw';
    render();
    const topCard = battle.state[side].deck[0];
    if (topCard) await animateTurnDraw(side, topCard);
    battle.drawForTurn(side);
    if(battle.state.result) return finish();
    await phase(battle.state.activeExtra?.skip.includes('ride')?'battle':'ride');
  }
  async function animateTurnDraw(side, id, duration = 1150) {
    const own = side === 'player';
    const arena = field.closest('.arena');
    const flyer = document.createElement('div');
    flyer.className = 'check-flight';
    flyer.setAttribute('aria-hidden', 'true');
    const back = new Image(), face = new Image();
    back.src = backImage;
    face.src = (own && cards.get(id)?.image) || backImage;
    face.className = 'check-face';
    flyer.append(back, face);
    field.append(flyer);
    arena.inert = true;
    try {
      await Promise.allSettled([back.decode(), face.decode()]);
      flyer.style.visibility = 'visible';
      const pose = (left, top, flip, scale) => ({
        left, top, transform: 'translate(-50%,-50%) rotate(' + (own ? 0 : 180) +
          'deg) rotateY(' + flip + 'deg) scale(' + scale + ')'
      });
      const shown = pose(own ? '69%' : '31%', own ? '76%' : '24%', 180, 1.15);
      await flyer.animate([
        pose(own ? '80.9%' : '19.1%', own ? '69.1%' : '30.9%', 0, 1),
        {...shown, offset: .48}, {...shown, offset: .72},
        pose('50%', own ? '99%' : '1%', 180, .75)
      ], {duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : duration,
          easing: 'ease-in-out', fill: 'both'}).finished;
    } finally {
      flyer.remove();
      arena.inert = false;
    }
  }
  async function phase(next) {
    const state=battle.state, who=state[state.turn];
    if(state.result) return finish();
    if (mission?.learn && mission.firstTurn && next === 'battle') {
      await LearnFight.coach(mission,'first');
      return phase('end');
    }
    callIndex=null;state.phase=next;render();await announce(phaseNames[next]);
    if(mission?.learn && state.turn==='player') await LearnFight.coach(mission,next);
    if(next==='ride' && mission?.learnRules?.personaRide && state.turn==='player' && !who.rideDeck.some(id => !VGDeckRules.isOverTrigger(cards.get(id)))){
      const vg=cards.get(who.field.vanguard);
      if(vg && who.hand.some(id=>battle.canRide(id,false) && battle.skills.persona(who.field.vanguard,id)))
        await LearnFight.coach(mission,'ペルソナライド');
    }
    if(next==='ride' && !battle.hasRideOption()) return phase('main');
    if(next==='ride' && state.turn==='player' && who.rideDeck.some(id=>battle.canRide(id,true))) openRideChoices(true);
    if(next==='end') {
      if (mission?.learn) mission.firstTurn=false;
      await skillEvent('turnEnd',{side:state.turn});
      if(state.result)return finish();
      who.locked.clear();
      for(const side of [state.player,state.opponent]) {side.turnPower={};side.critical={};side.persona=0;side.driveDelta=0;side.rasPending=false;side.rasStood=null;}
      return turnStart(battle.skills.endTurn(state.turn));
    }
    if(next==='battle')await skillEvent('battleStart',{side:state.turn});
    if(state.result)return finish();
    if(state.turn==='opponent') {
      if(next==='ride') {
        const candidates=[];
        const sources = mission?.learnRules ? [mission.learnRules.useRideDeck] : [true, false];
        for(const fromDeck of sources) (fromDeck?who.rideDeck:who.hand).forEach((id,index)=>{
          if(!battle.canRide(id,fromDeck))return;
          const card=cards.get(id), vg=cards.get(who.field.vanguard);
          const upgrade=Number(card.grade)>Number(vg.grade);
          const persona=mission?.learnRules?.personaRide!==false && Number(card.grade)===3 && battle.skills.persona(who.field.vanguard,id);
          candidates.push({key:(fromDeck?'deck|':'hand|')+id,value:{index,fromDeck},
            prior:upgrade?1:persona?0.85:-0.5});
        });
        if(!mission?.learnRules?.useRideDeck || !candidates.length) candidates.push({key:'skip',value:null,prior:-0.3});
        const choice=MissionLearning.action(state,cards,'ride',candidates);
        if(choice){
          const discard=choice.fromDeck ? chooseNpcCost('rideCost',who.hand.map((id,index)=>({id,index}))) : undefined;
          await placeUnit(choice.index,'vanguard',choice.fromDeck,discard);
        }
        if(state.result) return finish();
        return phase('main');
      }
      if(next==='main') {
        await skillEvent('main',{side:'opponent'});
        const orders=who.hand.flatMap((id,index)=>battle.canSetOrder(index)?[{key:id,value:index,prior:0.3}]:[]);
        const orderIndex=MissionLearning.action(state,cards,'order',[...orders,{key:'skip',value:null,prior:0}]);
        if(orderIndex!==null){
          const orderId=who.hand[orderIndex];
          if(battle.setOrder(orderIndex)){
            await moveToZone(orderId,handCard('opponent',orderIndex),'opponent','order');
            render();
          }
        }
        for(const front of ['frontLeft','frontRight']){
          const back=front==='frontLeft'?'backLeft':'backRight';
          const candidates=[{key:'stay',value:false,prior:0.2}];
          const source=who.field[front]?front:back;
          if(battle.rearMoveTarget(source)){
            const f=cards.get(who.field[front]), b=cards.get(who.field[back]);
            const benefit=(Number(b?.power)||0)-(Number(f?.power)||0);
            candidates.push({key:'swap|'+(who.field[front]||'empty')+'|'+(who.field[back]||'empty'),value:source,prior:Math.max(-1,Math.min(1,benefit/20000))});
          }
          const move=MissionLearning.action(state,cards,'move',candidates);
          if(move){battle.moveRear(move);render();}
        }
        let remainingCalls=who.hand.length;
        while(remainingCalls-->0 && who.hand.length){
          const choices=[{key:'stop',value:null,prior:0}];
          for(const slot of ['frontLeft','frontRight','backCenter','backLeft','backRight']){
            if(who.locked.has(slot))continue;
            const back=slot.startsWith('back');
            who.hand.forEach((id,index)=>{
              const card=cards.get(id);
              if(!battle.canCall(index) || (back && Number(card.grade)>1))return;
              if(mission?.learn && !state.tutorialGuardDone && Number(card.shield)>0)return;
              const old=cards.get(who.field[slot]);
              const prior=Math.min(0.8,(Number(card.power)||0)/20000)-(old?0.7:0)
                -(card.cardType==='トリガーユニット'?0.6:0)-(who.hand.length<=2?0.7:0);
              choices.push({key:slot+'|'+id,value:{index,slot},prior});
            });
          }
          const choice=MissionLearning.action(state,cards,'call',choices);
          if(!choice)break;
          if(!await placeUnit(choice.index,choice.slot))break;
        }
        for (const rule of customRules) {
          await resolveRegistered(rule);
        }
        return phase('battle');
      }
      while(true){
        const choices=[{key:'end',value:null,prior:-0.2}];
        for(const slot of battle.attackers(who)){
          if(!who.field[slot] || who.rested.has(slot) || who.locked.has(slot))continue;
          for(const boost of battle.booster(slot,who)?[true,false]:[false]){
            const incoming=battle.incomingAttack(slot,boost);
            for(const target of ['vanguard','frontLeft','frontRight']){
              if(!state.player.field[target] || state.player.locked.has(target) || incoming.strength<battle.power(state.player,target))continue;
              choices.push({key:slot+'|'+target+'|'+boost,value:{slot,target,boost,incoming},
                prior:(target==='vanguard'?0.6:0.3)+(slot==='vanguard'?0.1:0)+(boost?0.05:0)});
            }
          }
        }
        const choice=MissionLearning.action(state,cards,'attack',choices);
        if(!choice)break;
        const {slot,target,boost,incoming}=choice;

        for(const resting of [slot,incoming.support].filter(Boolean))
          field.querySelector('[data-unit-side="opponent"][data-unit-slot="'+resting+'"]')?.classList.add('rested');
        drawAttackArrow('opponent',slot,target);
        const guards=[]; // 能力解決後のパワー・盤面でガードを選ぶ。
        const sequence=await resolveAttack(view=>battle.enemyAttack(slot,guards,target,chooseTrigger,view,boost));
        if(sequence){
          const options=battle.featherTargets(sequence.support).filter(key=>!who.rested.has(key) && !key.startsWith('back'))
            .map(key=>({key,value:key,prior:0.4}));
          const feather=MissionLearning.action(state,cards,'feather',[...options,{key:'skip',value:null,prior:0}]);
          if(feather)battle.resolveFeather(sequence.support,feather);
        }
        render();
        if(state.result)return finish();
      }
      return phase('end');
    }

    if(next==='battle' && !battle.attackers().length) return phase('end');
  }
  advance.onclick=()=>phase({ride:'main',main:'battle',battle:'end'}[battle.state.phase]);
  rideButton.onclick=()=>openRideChoices(false);
  function openRideChoices(deckOnly){
    const who=battle.state.player;
    function cardChoice(id,action){
      const card=cards.get(id), item=button(card.name,action), img=new Image();
      img.src=card.image;img.alt='';item.prepend(img);
      return item;
    }
    function gallery(title,items){
      show(title,'',null);
      const grid=document.createElement('div');grid.className='ride-gallery';
      grid.append(...items);actions.append(grid,button('閉じる',()=>dialog.close()));
    }
    const choices=[];
    for(const fromDeck of deckOnly?[true]:[true,false]){
      (fromDeck?who.rideDeck:who.hand).forEach((id,index)=>{
        if(!battle.canRide(id,fromDeck)) return;
        choices.push(cardChoice(id,()=>{
          if(!fromDeck){dialog.close();showPlacementTargets(index,true);return;}
          gallery('捨てる手札を1枚選んでライド',who.hand.map((cost,i)=>cardChoice(cost,async()=>{
            dialog.close();
            if(await placeUnit(index,'vanguard',true,i)){
              if(battle.state.result) await finish();else await phase('main');
            }
          })));
        }));
      });
    }
    gallery(deckOnly?'ライドデッキからライドするカードを選択':'ライドするカードを選択',choices);
  }
  async function placeUnit(index, slot, fromDeck = false, discard) {
    const side = battle.state.turn;
    const own = side === 'player';
    const ride = slot === 'vanguard';
    const source = fromDeck
      ? field.querySelector('img[alt="' + (own ? '自分の' : '相手の') + 'ライドデッキ"]')
      : handCard(side,index);
    const start = source?.getBoundingClientRect();
    const replaced = field.querySelector('[data-unit-side="'+side+'"][data-unit-slot="'+slot+'"] img');
    const ok = ride ? battle.ride(index, fromDeck, discard) : battle.call(index, slot);
    if (!ok) return false;
    async function finishPlacement() {
      if (ride && battle.state.lastPersona) {
        const top = battle.state[side].deck[0];
        if (top) await animateTurnDraw(side, top);
        battle.drawForPersona();
        render();
      }
      await entryAbilities(slot);
      await skillEvent('enter',{side,slot});
      return true;
    }
    if (fromDeck || (!ride && replaced)) {
      await moveToZone(battle.state[side].drop.at(-1), fromDeck
        ? handCard(side,discard) : replaced, side, 'drop');
    }
    render();
    const unit = field.querySelector('[data-unit-side="' + side + '"][data-unit-slot="' + slot + '"]');
    if (!start || !unit || matchMedia('(prefers-reduced-motion: reduce)').matches) return finishPlacement();

    const arena = field.closest('.arena');
    const destination = unit.querySelector('img').getBoundingClientRect();
    const dx = start.left + start.width / 2 - destination.left - destination.width / 2;
    const dy = start.top + start.height / 2 - destination.top - destination.height / 2;
    const flyer = unit.querySelector('img').cloneNode();
    flyer.alt = '';
    Object.assign(flyer.style, {position:'fixed', pointerEvents:'none', zIndex:12, objectFit:'contain',
      left:destination.left+'px', top:destination.top+'px', width:destination.width+'px', height:destination.height+'px'});
    arena.append(flyer);
    arena.inert = true;
    unit.style.visibility = 'hidden';
    const facing = own ? 0 : 180;
    const ring = document.createElement('span');
    ring.className = 'summon-ring' + (ride ? ' ride-ring' : '');

    try {
      await flyer.animate([
        {transform:'translate('+dx+'px,'+dy+'px) rotate('+facing+'deg) scale(.74)'},
        {transform:'translate('+dx*.35+'px,'+(dy*.35-destination.height*.28)+'px) rotate('+facing+'deg) scale(1.15)'},
        {transform:'rotate('+facing+'deg)'}
      ], {duration:580, easing:'ease-in-out'}).finished;
      flyer.remove();
      unit.style.visibility = '';
      const sparkCount = ride ? 12 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const spark = document.createElement('i');
        spark.className = 'summon-spark';
        spark.style.setProperty('--angle', (360 * i / sparkCount) + 'deg');
        ring.append(spark);
      }
      ring.setAttribute('aria-hidden', 'true');
      unit.append(ring);
      await ring.animate([
        {transform:'scale(.48) rotate(-35deg)', opacity:0},
        {transform:'scale(1.12) rotate(0deg)', opacity:1, offset:.32},
        {transform:'scale(1.48) rotate(45deg)', opacity:0}
      ], {duration:ride ? 620 : 440, easing:'ease-out'}).finished;
    } finally {
      flyer.remove();
      ring.remove();
      unit.style.visibility = '';
      arena.inert = false;
    }
    return finishPlacement();
  }
  function availableRules() {
    return customRules.filter(rule=>MissionAbilities.options(battle.state,cards,rule).length);
  }
  const abilityButton=document.querySelector('#custom-ability');
  const termButton=document.querySelector('#term-action');
  let termBusy=false;
  termButton.onclick=async()=>{
    if(termBusy||!battle||battle.state.result)return;
    termBusy=true;
    const select=(heading,items)=>pickAbilityOption(heading,'用語処理',items);
    try{
      const terms=await AbilityTerms.load(),who=battle.state.player;
      const candidates=Object.entries(who.field).filter(([slot,id])=>id&&!who.locked.has(slot)).flatMap(([slot,id])=>AbilityTerms.parse(cards.get(id)?.effect||'',terms).map(m=>({value:m,label:cards.get(id).name+'：'+m.term.name+' '+(m.error||m.amount+'枚')})));
      if(!candidates.length){show('用語の処理','盤面の能力文に登録済みの用語がありません。');return;}
      const selected=await select('能力文から検出した用語（発動条件は手動確認）',candidates);
      if(!selected)return;
      const yes=await select('発動条件と前後の効果を確認しましたか？ この操作は選んだ用語の処理だけを実行します。',[{label:'実行する',value:true},{label:'キャンセル',value:false}]);
      if(!yes)return;
      const done=await AbilityTerms.execute(who,selected,async(options,count)=>{
        const chosen=[];
        for(let n=0;n<count;n++){
          const index=await select((n+1)+' / '+count+'枚を選択',options.filter(o=>!chosen.includes(o.index)).map(o=>({value:o.index,label:cards.get(o.id)?.name||o.id})));
          if(index==null)return null;chosen.push(index);
        }return chosen;
      },motions=>animateSkillMotions(motions.map(m=>({...m,side:'player'}))));
      if(done)render();
    }catch(e){show('用語の処理',e.message);}finally{termBusy=false;}
  };

  function pickAbilityOption(title,text,items) {
    return new Promise(resolve=>{
      let selected=null;
      const buttons=items.map(item=>button(item.label,()=>{selected=item.value;dialog.close();}));
      buttons.push(button('キャンセル',()=>dialog.close()));
      show(title,text,null,buttons);
      dialog.addEventListener('close',()=>resolve(selected),{once:true});
    });
  }
  async function pickFieldUnit(prompt, side, candidates, skipLabel) {
    const previousFocus = document.activeElement;
    const picker = document.createElement('dialog');
    picker.className = 'ability-target-picker';
    picker.setAttribute('aria-label', prompt);
    const controls = document.createElement('div');
    const instruction = document.createElement('span');
    instruction.textContent = prompt;
    controls.append(instruction);
    picker.append(controls);
    board.append(picker);
    const targets = [];
    let selected;
    const damagePicker = candidates.some(candidate=>candidate.element);
    const preview = new Image();
    let confirmDamage;
    if (damagePicker) {
      preview.className='heal-preview';
      preview.hidden=true;
      picker.append(preview);
      confirmDamage=button('このカードを回復',()=>picker.close());
      confirmDamage.disabled=true;
      controls.append(confirmDamage);
    }
    function positionTargets() {
      for (const [unit, hit] of targets) {
        const rect = (unit.querySelector('.unit-face') || unit).getBoundingClientRect();
        Object.assign(hit.style, {left:rect.left+'px', top:rect.top+'px', width:rect.width+'px', height:rect.height+'px'});
      }
    }
    try {
      for (const candidate of candidates) {
        if (candidate.skip) continue;
        const unit = candidate.element || field.querySelector('[data-unit-side="'+side+'"][data-unit-slot="'+candidate.slot+'"]');
        if (!unit) continue;
        const card = cards.get(candidate.id);
        const inspect = () => {
          selected=candidate;
          preview.src=unit.currentSrc || unit.src;
          preview.alt=candidate.label;
          preview.hidden=false;
          instruction.textContent=candidate.label;
          confirmDamage.disabled=false;
        };
        const hit = button('', damagePicker ? inspect : () => {selected = candidate; picker.close();});
        if(damagePicker){hit.onpointerenter=inspect;hit.onfocus=inspect;}
        hit.className = 'ability-target-hit';
        hit.setAttribute('aria-label', candidate.label || MissionAbilities.slots[candidate.slot]+'：'+card.name);
        picker.append(hit);
        targets.push([unit, hit]);
      }
      const skip = candidates.find(candidate => candidate.skip);
      if (skip) controls.append(button(skipLabel, () => {selected = skip; picker.close();}));
      if(!damagePicker) controls.append(button('キャンセル', () => picker.close()));
      else picker.oncancel=event=>event.preventDefault();
      window.addEventListener('resize', positionTargets);
      while (true) {
        selected = null;
        picker.showModal();
        positionTargets();
        targets[0]?.[1].focus();
        await new Promise(resolve => picker.addEventListener('close',resolve,{once:true}));
        if (!selected || selected.skip || damagePicker) return selected;
        const card = cards.get(selected.id);
        let accepted = false;
        show(selected.element?'このダメージを回復しますか？':'このユニットでいいですか？',selected.label || card.name,selected.element ? null : card,[
          button('はい',()=>{accepted=true;dialog.close();}),button('選び直す',()=>dialog.close())
        ]);
        await new Promise(resolve => dialog.addEventListener('close',resolve,{once:true}));
        if (accepted) return selected;
      }
    } finally {
      window.removeEventListener('resize',positionTargets);
      picker.remove();
      previousFocus?.focus();
    }
  }
  function chooseNpcCost(kind,items){
    const who=battle.state.opponent, vg=cards.get(who.field.vanguard);
    if(mission?.learn && !battle.state.tutorialGuardDone && items.length){
      const minimum=Math.min(...items.map(({id})=>Number(cards.get(id)?.shield)||0));
      items=items.filter(({id})=>(Number(cards.get(id)?.shield)||0)===minimum);
    }
    return MissionLearning.action(battle.state,cards,kind,items.map(({id,index})=>{
      const card=cards.get(id), value=(Number(card?.shield)||0)/30000+(card?.name===vg?.name?0.5:0);
      return {key:id,value:index,prior:-Math.min(1,value)};
    }));
  }
  async function resolveRegistered(rule,entered,aiChain=[]) {
    const state=battle.state,own=state[state.turn],human=state.turn==='player';
    let choices=MissionAbilities.options(state,cards,rule,entered);
    if(!choices.length)return;
    const select=(title,items)=>pickAbilityOption(title,cards.get(rule.cardId).name+'：'+MissionAbilities.labels[rule.kind],items);
    const sources=[...new Set(choices.map(c=>c.source))];
    let npcChoice;
    if(!human){
      const options=choices.map(choice=>{
        const card=cards.get(choice.id);
        const empty=choice.slot && !own.field[choice.slot];
        const beneficial=['retire','bind','lock'].includes(rule.kind)?rule.target==='enemy':true;
        const prior=choice.skip?0:(beneficial?0.4:-0.4)+(empty?0.15:0)+(Number(card?.power)||0)/100000-(rule.cb?0.2:0);
        return {key:rule.id+'|'+(choice.skip?'skip':choice.source+'|'+choice.id+'|'+choice.slot),value:choice,prior};
      });
      if(rule.trigger!=='enter')options.push({key:rule.id+'|decline',value:null,prior:0});
      npcChoice=MissionLearning.action(state,cards,'ability',options);
      if(!npcChoice)return;
    }
    let source=human?sources[0]:npcChoice.source;
    if(human && sources.length>1){
      const unit=await pickFieldUnit('能力を使うユニットを選択','player',sources.map(slot=>({slot,id:own.field[slot]})));
      if(!unit)return;
      source=unit.slot;
    }
    choices=choices.filter(c=>c.source===source);
    if(!choices.length)return;
    const targets=[...new Map(choices.map(c=>[c.skip?'skip':c.index??c.slot,c])).values()];
    let choice;
    if(human && ['retire','bind','lock'].includes(rule.kind)){
      choice=await pickFieldUnit('能力の対象を選択',rule.target==='enemy'?'opponent':'player',targets,'0枚を選んで解決');
    } else choice=human?await select(entered?'登場時能力：対象を選択':'対象を選択',targets.map(c=>({value:c,label:c.skip?'0枚を選んで解決':cards.get(c.id).name+'（'+(c.index==null?MissionAbilities.slots[c.slot]:MissionAbilities.zones[rule.from]+' '+(c.index+1)+'枚目')+'）'}))):npcChoice;
    if(!choice)return;
    if(human && !choice.skip && rule.kind==='call'){
      choice=await pickCallCircle(choices.filter(c=>!c.skip&&c.index===choice.index).map(c=>({...c,side:state.turn})));
      if(!choice)return;
    }
    let cost;
    if(rule.cb && !choice.skip){
      const faceUp=own.damage.map((id,i)=>({label:(i+1)+'枚目 '+cards.get(id).name,value:i})).filter(v=>!own.damageDown.has(v.value));
      cost=human?await select('CB①：裏向きにするダメージを選択',faceUp):chooseNpcCost('abilityCost',faceUp.map(item=>({id:own.damage[item.value],index:item.value})));
      if(cost==null)return;
    }
    const motions=[];
    if(!choice.skip&&['ride','call','set'].includes(rule.kind)){
      const to=rule.kind==='set'?'order':choice.slot;
      if(own.field[to])motions.push({side:state.turn,id:own.field[to],from:to,to:rule.kind==='ride'?'soul':'drop'});
      motions.push({side:state.turn,id:choice.id,from:rule.from,index:choice.index,to,summon:rule.kind!=='set'});
      if(rule.from==='deck')motions.push({side:state.turn,shuffle:true});
    }
    if(!MissionAbilities.apply(state,cards,rule,choice,entered,cost))return;
    await animateSkillMotions(motions);render();
    if(!choice.skip && ['ride','call'].includes(rule.kind)) await entryAbilities(choice.slot,[...aiChain,rule.id]);
  }
  async function entryAbilities(slot,aiChain=[]) {
    const state=battle.state,id=state[state.turn].field[slot];
    for(const rule of customRules){
      if(rule.trigger!=='enter'||rule.cardId!==id||state[state.turn].field[slot]!==id)continue;
      if(state.turn==='opponent' && aiChain.includes(rule.id))continue;
      await resolveRegistered(rule,slot,aiChain);
    }
  }
  async function pickCallCircle(options) {
    const picker=document.createElement('dialog');picker.className='ability-target-picker';picker.setAttribute('aria-label','コール先のサークルを選択');
    const guide=document.createElement('div');guide.append(document.createTextNode('光っているサークルを選んでコール'));picker.append(guide);
    let selected=null;
    guide.append(button('キャンセル',()=>picker.close()));
    const targets=options.map(option=>{const target=button('',()=>{selected=option;picker.close();});target.className='call-slot ability-target-hit';target.style.borderRadius='50%';target.style.transform='translate(-50%,-50%)';target.setAttribute('aria-label',MissionAbilities.slots[option.slot]+'にコール');picker.append(target);return {option,target};});
    const layout=()=>{const rect=field.getBoundingClientRect();for(const {option,target} of targets){const [x,y]=positions[option.slot],d=option.side==='opponent'?-1:1;Object.assign(target.style,{left:rect.left+rect.width*(680+d*(x-480))/1360+'px',top:rect.top+rect.height*(481+d*(y-45))/962+'px',width:rect.width*.116+'px',height:rect.width*.116+'px'});}};
    board.append(picker);window.addEventListener('resize',layout);window.addEventListener('scroll',layout,true);
    try{picker.showModal();layout();targets[0]?.target.focus();await new Promise(resolve=>picker.addEventListener('close',resolve,{once:true}));return selected;}
    finally{picker.remove();window.removeEventListener('resize',layout);window.removeEventListener('scroll',layout,true);}
  }
  function abilityPoint(side,zone,index) {
    const rect=field.getBoundingClientRect(),d=side==='player'?1:-1;
    if(zone==='hand'){const card=handCard(side,index??0);if(card){const r=card.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};}return {x:rect.left+rect.width/2,y:rect.top+rect.height*(side==='player'?.99:.01)};}
    if(zone==='soul')zone='vanguard';
    if(positions[zone]){const [x,y]=positions[zone];return {x:rect.left+rect.width*(680+d*(x-480))/1360,y:rect.top+rect.height*(481+d*(y-45))/962};}
    const offsets={deck:[30.9,19.1],drop:[30.9,37.5],gauge:[20,37.5],bind:[40.85,37.5],removed:[50.8,19.1],order:[-35.85,8.8],damage:[-35.85,35.6]};
    const [x,y]=offsets[zone]||offsets.drop;return {x:rect.left+rect.width*(.5+d*x/100),y:rect.top+rect.height*(.5+d*y/100)};
  }
  async function animateSkillMotions(motions) {
    if(!motions?.length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const wasInert=board.inert;board.inert=true;
    try{for(const motion of motions){
      const {side,id,from,to,shuffle,summon}=motion,rect=field.getBoundingClientRect();
      const width=rect.width*.077,height=width*1.45;
      if(shuffle){
        const at=abilityPoint(side,'deck'),stack=[],facing=side==='player'?0:180;
        const baseTransform='translate(-50%,-50%) rotate('+facing+'deg)';
        try{for(let i=0;i<3;i++){const img=new Image();img.src=backImage;img.className='ability-shuffle-card';Object.assign(img.style,{transform:baseTransform,position:'fixed',left:at.x+'px',top:at.y+'px',width:width+'px',height:height+'px',objectFit:'contain',pointerEvents:'none',zIndex:20});board.append(img);stack.push(img);}
          await Promise.all(stack.map((img,i)=>img.animate([{transform:baseTransform},{transform:'translate(calc(-50% + '+(i-1)*width*.65+'px),-55%) rotate('+(facing+(i-1)*12)+'deg)'},{transform:baseTransform}],{duration:300,iterations:3,delay:i*35,easing:'ease-in-out',fill:'both'}).finished));
        }finally{stack.forEach(img=>img.remove());}continue;
      }
      const a=motion.sourcePoint||abilityPoint(side,from,motion.index),b=abilityPoint(side,to),img=new Image();img.src=cards.get(id)?.image||backImage;img.alt='';img.className='ability-card-flight';
      Object.assign(img.style,{position:'fixed',left:b.x+'px',top:b.y+'px',width:width+'px',height:height+'px',objectFit:'contain',pointerEvents:'none',zIndex:20});board.append(img);
      try{await img.animate([{transform:`translate(calc(-50% + ${a.x-b.x}px),calc(-50% + ${a.y-b.y}px)) rotate(${side==='player'?0:180}deg)`},{transform:`translate(-50%,-50%) rotate(${side==='player'?0:180}deg)`}],{duration:520,easing:'ease-in-out',fill:'forwards'}).finished;
        if(summon){const ring=document.createElement('span');ring.className='summon-ring';Object.assign(ring.style,{position:'fixed',left:b.x+'px',top:b.y+'px',width:width*1.4+'px',height:width*1.4+'px',zIndex:21,pointerEvents:'none'});board.append(ring);try{await ring.animate([{transform:'translate(-50%,-50%) scale(.4)',opacity:0},{transform:'translate(-50%,-50%) scale(1)',opacity:1},{transform:'translate(-50%,-50%) scale(1.5)',opacity:0}],{duration:440}).finished;}finally{ring.remove();}}
      }finally{img.remove();}
    }}finally{board.inert=wasInert;}
  }
  let skillBusy=false;
  async function skillChoice(title,options,optional){
    if(!options.length)return null;
    if(battle.state.turn==='opponent')return MissionLearning.action(battle.state,cards,'abilityCost',options.map((o,i)=>({key:(o.id||o.slot)+'|'+(o.zone||''),value:o,prior:.5-i*.001})));
    if(options.every(o=>o.zone==='field'))return pickFieldUnit(title,options[0].side,options);
    if(options.every(o=>o.slot&&!o.id))return pickCallCircle(options);
    return new Promise(resolve=>{
      let chosen=null;
      const buttons=options.map(o=>{const b=button(o.label||o.slot,()=>{chosen=o;dialog.close();});if(o.id&&cards.get(o.id)?.image){const img=new Image();img.src=cards.get(o.id).image;img.alt='';img.style.cssText='display:block;width:80px;height:110px;object-fit:contain';b.prepend(img);}return b;});
      buttons.push(button(optional?'使わない':'キャンセル',()=>dialog.close()));show(title,'',null,buttons);dialog.addEventListener('close',()=>resolve(chosen),{once:true});
    });
  }
  async function executeSkill(rule){
    if(skillBusy)return false;skillBusy=true;
    try{const changed=await battle.skills.run(rule,skillChoice);if(!changed)document.querySelector('#battleStatus').textContent='能力は解決しませんでした（キャンセル、またはコスト・対象が不足）。';if(changed)await animateSkillMotions(battle.state.skillMotions);battle.state.skillMotions=[];render();
      const entries=changed?(battle.state.skillEntries||[]):[];battle.state.skillEntries=[];skillBusy=false;
      for(const entry of entries){if(battle.state[entry.side].field[entry.slot]!==entry.id)continue;await entryAbilities(entry.slot);await skillEvent('enter',entry);}
      return changed;}
    finally{skillBusy=false;}
  }
  async function skillEvent(event,ctx){
    if(!battle.skills||battle.state.abilities===false)return;
    const seen=new Set();
    while(true){const rule=battle.skills.available(event,ctx).find(r=>!seen.has(r.slot+'|'+r.kind+'|'+r.text));if(!rule)break;seen.add(rule.slot+'|'+rule.kind+'|'+rule.text);
      let use=true;
      if(rule.side==='player')use=await pickAbilityOption(cards.get(rule.id).name,rule.title,[{label:'能力を使う',value:true},{label:'使わない',value:false}]);
      if(use)await executeSkill(rule);
    }
    if(event==='battleEnd')battle.state[ctx.side].rasPending=false;
  }
  abilityButton.onclick=async()=>{
    const rules=availableRules(),parsed=battle.skills?.available('main')||[];
    const choice=await pickAbilityOption('使用する能力','',[
      ...parsed.map(r=>({value:{parsed:r},label:cards.get(r.id).name+'：'+r.title})),
      ...rules.map(r=>({value:{legacy:r},label:cards.get(r.cardId).name+'：'+MissionAbilities.labels[r.kind]}))]);
    if(choice?.parsed)await executeSkill(choice.parsed);else if(choice?.legacy)await resolveRegistered(choice.legacy);
  };

  async function moveToZone(id, source, side, zone) {
    if (!source || !cards.has(id) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const arena = field.closest('.arena'), wasInert = arena.inert;
    const board = field.getBoundingClientRect(), from = source.getBoundingClientRect();
    const direction = side === 'player' ? 1 : -1;
    const x = board.left + board.width * (.5 + direction * (zone === 'drop' ? .309 : -.3585));
    const y = board.top + board.height * (.5 + direction * (zone === 'drop' ? .375 : .088));
    const flyer = new Image();
    flyer.src = cards.get(id).image;
    flyer.alt = '';
    Object.assign(flyer.style,{position:'fixed',left:x+'px',top:y+'px',width:board.width*.075+'px',
      height:board.height*.15+'px',objectFit:'contain',zIndex:12,pointerEvents:'none'});
    const hidden = source.style.visibility;
    if (!source.classList.contains('hud')) source.style.visibility='hidden';
    arena.inert=true;
    arena.append(flyer);
    try {
      const angle = side === 'player' ? 0 : 180;
      const startAngle = source.closest('.guardian-play') ? angle+90 : source.closest('.board-pile.damage') ? angle-90 : angle;
      await flyer.animate([
        {transform:'translate(-50%,-50%) translate('+(from.left+from.width/2-x)+'px,'+(from.top+from.height/2-y)+'px) rotate('+startAngle+'deg)'},
        {transform:'translate(-50%,-50%) rotate('+angle+'deg)'}
      ],{duration:420,easing:'ease-in-out',fill:'both'}).finished;
    } finally {
      flyer.remove(); source.style.visibility=hidden; arena.inert=wasInert;
    }
  }
  function showPlacementTargets(index, ride, fromDeck = false, discard) {
    const labels = {vanguard:'ヴァンガード',frontLeft:'左前列',frontRight:'右前列',backLeft:'左後列',backRight:'右後列',backCenter:'中央後列'};
    document.querySelector('#battleStatus').textContent = ride ? '光っているサークルを選んでライド' : '光っているサークルを選んでコール';
    for (const [slot,[x,y]] of Object.entries(positions)) {
      if ((slot === 'vanguard') !== ride || (!ride && battle.state.player.locked.has(slot))) continue;
      const target = button('', async () => {
        if (!await placeUnit(index,slot,fromDeck,discard)) return;
        if (ride) return phase('main');
        render();

      });
      target.className = ride ? 'call-slot ride-target' : 'call-slot';
      target.setAttribute('aria-label', labels[slot] + (ride ? 'にライド' : 'にコール'));
      target.style.left = (680+x-480)/1360*100+'%';
      target.style.top = (481+y-45)/962*100+'%';
      field.append(target);
    }
  }
  document.querySelector('#learning-data').onclick=()=>{
    function openStatus(extra=''){
      const stats=MissionLearning.stats();
      show('NPCの学習データ',
        '完了した対戦 '+stats.matches+'件／判断の記録 '+stats.decisions+'件／学習した状況 '+stats.situations+'種類\n'
        +'アタック・ガード・コール・ライド・コスト・対応済み能力などの選択を、対戦結果から更新します。\n'
        +'途中で終了した対戦は学習に含めません。\n'+(stats.storageError || 'ブラウザに自動保存します。')+'\n'+extra,null,[
        button('JSONを書き出す',()=>{
          const blob=new Blob([JSON.stringify(MissionLearning.exportData(),null,2)],{type:'application/json'});
          const url=URL.createObjectURL(blob), link=document.createElement('a');
          link.href=url;link.download='VG-fight-learning.json';link.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
        }),
        button('JSONを読み込む',()=>input.click())
      ]);
    }
    const input=document.createElement('input');
    input.type='file';input.accept='.json,application/json';
    input.onchange=async()=>{
      const file=input.files[0];if(!file) return;
      try{
        if(file.size>20*1024*1024) throw Error('20MB以内のJSONを選んでください。');
        const count=await MissionLearning.importData(JSON.parse(await file.text()));
        openStatus(count+'件を追加しました。同じ対戦の重複は除外しました。');
      }catch(error){openStatus('読み込めませんでした：'+error.message);}
    };
    openStatus();
  };
  function help() {
    const buttons = cards && (mission || practiceSource) ? [button('練習盤面で試す',()=>begin(true))] : [];
    if (ready()) buttons.unshift(button('設定した盤面で開始',()=>begin(false)));
    show(mission?.title || 'ミッションファイト',
      [mission?.objective, !ready() && '設定した盤面で遊ぶには、カード配置で両者のヴァンガードと山札を設定してください。',
       '自分の前列、相手の前列の順に選んで攻撃します。カードを選び、同じカードをもう一度クリックするか「能力を見る」（Eキー）で詳細を確認できます。相手は手札のシールドで防げる攻撃をガードします。ソエル・がるがおんの永続パワーと、がるがおん・アルパック・プロロビの永続シールドに対応しています。トリガーのパワーはヴァンガードに、フロントは前列全体に加算します。その他のトリガー効果・固有能力は準備中です。'].filter(Boolean).join('\n'),null,buttons);
  }
  const positions = {frontLeft:[290,220],vanguard:[480,220],frontRight:[670,220],backLeft:[290,420],backCenter:[480,420],backRight:[670,420]};
  const backImage = 'mission-card-back.webp';
  function hiddenPile(ids, direction, ride) {
    if (!ids.length) return;
    const pile = document.createElement('div');
    pile.className = 'board-pile hidden-pile';
    pile.style.left = (50 + direction * (ride ? 40.85 : 30.9)) + '%';
    pile.style.top = (50 + direction * 19.1) + '%';
    pile.style.setProperty('--facing',direction === 1 ? '0deg' : '180deg');
    const image = new Image();
    image.src = backImage;
    image.alt = (direction === 1 ? '自分の' : '相手の') + (ride ? 'ライドデッキ' : '山札');
    const count = document.createElement('span'); count.textContent = ids.length + '枚';
    pile.append(image,count); field.append(pile);
  }
  function renderPile(ids, zone, direction, down = new Set()) {
    if (!ids.length) return;
    const damage = zone === 'damage';
    const label = (direction === 1 ? '自分の' : '相手の') + ({damage:'ダメージゾーン',drop:'ドロップゾーン',bind:'バインド',removed:'除外',gauge:'時刻印ゲージ'}[zone]||zone);
    const pile = button('', () => {
      show(label + '（' + ids.length + '枚）','',null);
      const list = document.createElement('div');
      list.className = 'pile-list';
      for (const [index,id] of ids.entries()) {
        const card = cards.get(id);
        if (!card) continue;
        const img = new Image(); img.src = down.has(index) ? backImage : card.image; img.alt = down.has(index) ? '裏向きのダメージ' : card.name;
        const item = button('', () => details(card));
        item.append(img); list.append(item);
      }
      actions.append(list);
    });
    pile.setAttribute('aria-label',label + ' ' + ids.length + '枚');
    pile.className = 'board-pile ' + zone;
    pile.dataset.side=direction===1?'player':'opponent';
    pile.style.left = (50 + direction * (damage ? -35.85 : zone==='bind'?40.85:zone==='removed'?50.8:zone==='gauge'?20:30.9)) + '%';
    pile.style.top = (50 + direction * (damage ? 35.6 : zone==='removed'?19.1:37.5)) + '%';
    pile.style.setProperty('--facing',direction === 1 ? '0deg' : '180deg');
    const visible = damage ? ids : ids.slice(-1);
    visible.forEach((id,index) => {
      const card = cards.get(id);
      if (!card) return;
      const img = new Image(); img.src = down.has(index) ? backImage : card.image; img.alt = '';
      img.style.top = damage ? (20 + index * 11.5) + '%' : '50%';
      pile.append(img);
    });
    const count = document.createElement('span'); count.textContent = (zone==='removed'?'除外 ':zone==='bind'?'バインド ':'') + ids.length + '枚';
    pile.append(count); field.append(pile);
  }

  function showSoul(side) {
    const ids = battle.state[side].soul;
    const label = (side === 'player' ? '自分' : '相手') + 'のソウル';
    show(label + '（' + ids.length + '枚）', ids.length ? '' : 'ソウルはありません。', null);
    const list = document.createElement('div');
    list.className = 'pile-list';
    for (const id of ids.slice().reverse()) {
      const card = cards.get(id);
      if (!card) { list.append(document.createTextNode(id)); continue; }
      const item = button('', () => details(card,[button('ソウル一覧に戻る', () => showSoul(side))]));
      const thumb = new Image();
      thumb.src = card.image;
      thumb.alt = card.name;
      item.append(thumb);
      list.append(item);
    }
    actions.append(list);
  }

  function renderOrders(orders,direction) {
    if (!orders.length) return;
    const pile = button('', () => {
      show('オーダーゾーン','',null,orders.map(({cardId,rested}) => {
        const card = cards.get(cardId);
        return button(card.name + (rested ? '（レスト）' : '（スタンド）'),()=>details(card));
      }));
    });
    pile.className='board-pile order-pile';
    pile.dataset.side = direction === 1 ? 'player' : 'opponent';
    pile.setAttribute('aria-label','オーダーゾーン '+orders.length+'枚');
    pile.style.left=(50-direction*35.85)+'%';
    pile.style.top=(50+direction*8.8)+'%';
    pile.style.setProperty('--facing',direction===1?'0deg':'180deg');
    orders.forEach(({cardId,rested},index)=>{
      const image=new Image();
      image.src=cards.get(cardId).image;
      image.alt=rested?'レスト':'スタンド';
      image.style.left=(orders.length===1?50:30+40*index/(orders.length-1))+'%';
      image.style.transform='translate(-50%,-50%) rotate('+(rested?90:0)+'deg)';
      pile.append(image);
    });
    field.append(pile);
  }
  async function revealCheck({id,label,side},applyEffect) {
    const arena = field.closest('.arena');
    const status = document.querySelector('#battleStatus');
    const flyer = document.createElement('div');
    flyer.className = 'check-flight';
    flyer.setAttribute('aria-hidden','true');
    const back = new Image(), face = new Image();
    back.src = backImage;
    face.className = 'check-face';
    flyer.append(back, face);
    field.append(flyer);
    const wasInert = arena.inert;
    arena.inert = true;
    const directionToCheck=side==='player'?1:-1;
    board.classList.add("check-zoom");
    const baseTransform=getComputedStyle(field).transform;
    const origin=baseTransform==="none" ? "" : baseTransform;
    const camera=field.animate([
      {transform:baseTransform},
      {transform:origin+' scale(1.65) translate('+(-directionToCheck*30.9)+'%,'+(-directionToCheck*6)+'%)'}
    ],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?1:360,easing:'ease-in-out',fill:'both'});
    try {
      {
        const direction = side === 'player' ? 1 : -1;
        const facing = direction === 1 ? 0 : 180;
        const card = cards.get(id);
        flyer.style.visibility = 'hidden';
        face.src = card.image;
        await Promise.all([back.decode(), face.decode()]).catch(()=>{});
        status.textContent = label;
        const start = {
          left: (50 + direction * 30.9) + '%',
          top: (50 + direction * 19.1) + '%',
          transform: 'translate(-50%,-50%) rotate(' + facing + 'deg) rotateY(0deg)'
        };
        // 各プレイヤーの山札と同じ横位置。
        const end = {
          left: (50 + direction * 30.9) + '%',
          top: (50 + direction * (103-45)/962*100) + '%',
          transform: 'translate(-50%,-50%) rotate(' + (facing-90) + 'deg) rotateY(180deg)'
        };
        flyer.style.visibility = 'visible';
        const motion = flyer.animate([start,end], {
          duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 720,
          easing: 'ease-in-out', fill:'both'
        });
        await motion.finished;
        status.textContent = label + '　' + card.name;
        await new Promise(resolve => setTimeout(resolve, 850));
        if(mission?.learn && card.cardType==='トリガーユニット') await LearnFight.coach(mission,card.triggerType+'トリガー');
        camera.reverse();
        await camera.finished;
        camera.cancel();
        board.classList.remove("check-zoom");
        const {reading,damageIndex}=await applyEffect();
        displayPower(reading);
        if (damageIndex !== undefined) {
          const landing = {
            ...end,
            left: (50 - direction * 35.85) + '%',
            top: (50 + direction * (35.6 + .25 * (20 + damageIndex * 11.5 - 50))) + '%',
            width: '7.37%'
          };
          const slide = flyer.animate([end,landing], {
            duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 520,
            easing:'ease-out', fill:'both'
          });
          await slide.finished;
          slide.cancel();
        }
        motion.cancel();
      }
    } finally {
      camera.cancel();
      board.classList.remove("check-zoom");
      flyer.remove();
      arena.inert = wasInert;
    }
  }
  async function* guardAnimation({guardians, guardIndices, guardSources=[], defendingSide, declared, guarded}) {
    const arena = field.closest('.arena');
    arena.inert = true;
    const guard = document.createElement('div');
    displayPower(declared);
    guard.className = 'guardian-play';
    guard.style.setProperty('--facing', defendingSide === 'player' ? '0deg' : '180deg');
    const status = document.querySelector('#battleStatus');
    const pause = ms => new Promise(done => setTimeout(done, ms));
    try {
      if (guardians.length) {
        if(mission?.learn && defendingSide==='opponent') await LearnFight.coach(mission,'初ガード');
        await pause(300);
        field.querySelector('.attack-arrow')?.remove();
        field.append(guard);
        displayPower(guarded);
        for (const [i,id] of guardians.entries()) {
          const img = new Image();
          img.src = cards.get(id).image;
          img.alt = cards.get(id).name;
          const spacing=Math.min(field.clientHeight*.14, field.clientWidth*.85/guardians.length);
          img.style.height=spacing+'px';
          img.style.left='calc(50% + '+((i-(guardians.length-1)/2)*spacing)+'px)';
          guard.append(img);
          const origin=guardSources[i];
          const source = origin?.source==='field' ? field.querySelector('[data-unit-side="'+defendingSide+'"][data-unit-slot="'+origin.slot+'"]') : handCard(defendingSide,guardIndices[i]);
          if (source && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            img.style.animation = 'none';
            const from = source.getBoundingClientRect(), to = img.getBoundingClientRect();
            const dx = from.left + from.width/2 - to.left - to.width/2;
            const dy = from.top + from.height/2 - to.top - to.height/2;
            source.style.visibility = 'hidden';
            img.animate([{translate:dx+'px '+dy+'px'},{translate:'0px 0px'}],{duration:320,easing:'ease-out'});
          }
        }
        status.textContent = guardians.map(id => cards.get(id).name).join('・') + 'でガード';
        await pause(340);
        if(mission?.learn && defendingSide==='opponent') await LearnFight.coach(mission,'初ガード配置後');
        const shield = document.createElement('div');
        shield.className = 'guard-shield';
        shield.append(document.createElement('i'),document.createElement('i'));
        guard.append(shield);
        await pause(450);
      }
      const blocked = yield;
      if (guardians.length) {
        const result = blocked ? 'ガード成功' : 'ガード貫通';
        guard.dataset.result = blocked ? 'blocked' : 'pierced';
        const caption = document.createElement('strong');
        caption.textContent = status.textContent = result;
        guard.append(caption);
        await pause(900);
        for (const [i,img] of [...guard.querySelectorAll('img')].entries()) {
          await moveToZone(guardians[i],img,defendingSide,'drop');
          img.remove();
        }
        guard.remove();
      }
      yield;
      const target = defendingSide === 'opponent' ? declared.targetSlot : declared.slot;
      if (target !== 'vanguard' && !battle.state[defendingSide].field[target]) {
        const defeated = field.querySelector('[data-unit-side="'+defendingSide+'"][data-unit-slot="'+target+'"] img');
        await moveToZone(battle.state[defendingSide].drop.at(-1), defeated, defendingSide, 'drop');
      }

    } finally {
      guard.remove();
      arena.inert = false;
    }
  }
  let selected = null, inspected = null;
  let selectedBooster = null;
  const inspectButton = document.querySelector('#inspect-mode');
  function openSelectedDetails() {
    if (!inspected) return;
    const extras = [];
    const slot = inspected.element.dataset.slot;
    if (slot && (slot === selected || slot === selectedBooster)) {
      extras.push(button(slot === selected ? '攻撃の選択を解除' : 'ブーストを解除', () => {
        if (slot === selected) selected = null;
        selectedBooster = null;
        updateSelection();
        dialog.close();
      }));
    }
    details(inspected.card, extras);
  }
  function selectForDetails(element, card) {
    if (inspected?.element === element) { openSelectedDetails(); return true; }
    inspected?.element.classList.remove('inspect-selected');
    inspected = {element, card};
    element.classList.add('inspect-selected');
    inspectButton.disabled = false;
    return false;
  }
  inspectButton.onclick = openSelectedDetails;
  document.addEventListener('keydown', event => {
    if (field.inert || event.code !== 'KeyE' || event.repeat || dialog.open || field.closest('.arena').inert) return;
    if (inspected) { openSelectedDetails(); return; }
    const unit = field.querySelector('.unit:hover') || field.querySelector('.unit:focus');
    if (unit && !unit.disabled) details(cards.get(battle.state[unit.dataset.unitSide].field[unit.dataset.unitSlot]));
  });
  async function chooseTrigger(card,purpose,slots) {
    const options=slots.map(slot=>({slot,id:battle.state.player.field[slot]}));
    let choice;
    while (!choice) choice=await pickFieldUnit(card.name+'：'+purpose+'するユニットを選択','player',options);
    return choice.slot;
  }
  async function resolveAttack(action) {
    board.inert=true;
    let animation;
    try {
      const result=await action({
        chooseGuards:chooseGuard,
        async skill(event,ctx){if(event==='battleEnd'&&animation){await animation.next();animation=null;}await skillEvent(event,ctx);},
        async guard(data){animation=guardAnimation(data);await animation.next();},
        guardResult:blocked=>animation.next(blocked),
        async heal(side,index,id){
          const pile=field.querySelector('.board-pile.damage[data-side="'+side+'"]');
          return moveToZone(id,pile?.querySelectorAll('img')[index],side,'drop');
        },
        async damagePlaced(){if(mission?.learn)await LearnFight.coach(mission,'初ダメージ');},
        reveal:revealCheck, chooseHeal, refreshPiles
      });
      if(animation) await animation.next();
      return result;
    } finally {await animation?.return();field.querySelector('.attack-arrow')?.remove();board.inert=false;}
  }
  function refreshPiles(){
    field.querySelectorAll('.board-pile.damage,.board-pile.drop,.board-pile.removed,.board-pile.bind').forEach(pile=>pile.remove());
    for(const [side,direction] of [['player',1],['opponent',-1]]){
      const who=battle.state[side];
      renderPile(who.damage,'damage',direction,who.damageDown);
      renderPile(who.drop,'drop',direction);
      renderPile(who.removed||[],'removed',direction);
      renderPile(who.bind||[],'bind',direction);
    }
  }
  async function chooseHeal(who){
    const images=field.querySelectorAll('.board-pile.damage[data-side="player"] img');
    const candidates=who.damage.map((id,i)=>({id,index:i,element:images[i],
      label:(i+1)+'枚目・'+(who.damageDown.has(i)?'裏向き':'表向き')}));
    let choice;
    while(!choice) choice=await pickFieldUnit('回復するダメージを1枚選択','player',candidates);
    return choice.index;
  }
  function selectHand(indices,summary,caption,mulligan=false,fieldOptions=[]) {
    const chosen=new Set(), panel=document.createElement('div'), text=document.createElement('span');
    panel.className='hand-decision';
    const elements=Array.from(hand.children),keys=elements.map((_,i)=>i);
    const fieldButtons=[...field.querySelectorAll('button')],disabled=fieldButtons.map(b=>b.disabled);
    for(const o of fieldOptions){const el=field.querySelector('[data-unit-side="player"][data-unit-slot="'+o.slot+'"]');if(el){elements.push(el);keys.push(o.index);}}
    if(fieldOptions.length)fieldButtons.forEach(b=>b.disabled=!elements.includes(b));
    const previous=elements.map(el=>el.onclick);
    const controls=document.querySelector('.controls');
    // 攻撃演出中の盤面ロックを、手札・インターセプトの選択中だけ解除する。
    // それ以外の操作は無効化し、確定後は呼び出し元のロック状態を復元する。
    const wasBoardInert=board.inert;
    const previousInert=new Map([...board.children,controls,field,hand].map(el=>[el,el.inert]));
    for(const el of board.children)el.inert=el!==hand&&el!==field;
    controls.inert=true;hand.inert=false;
    field.inert=!fieldOptions.length;
    board.inert=false;
    function update(){text.textContent=summary([...chosen]);if(exchange) exchange.disabled=!chosen.size;}
    let confirm,exchange;
    return new Promise(resolve=>{
      elements.forEach((el,i)=>{
        el.disabled=!indices.includes(keys[i]);
        el.setAttribute('aria-pressed','false');
        el.onclick=()=>{
          if(chosen.has(keys[i]))chosen.delete(keys[i]);
          else {
            chosen.add(keys[i]);
          }
          el.setAttribute('aria-pressed',String(chosen.has(keys[i])));update();
        };
      });
      function finish(){
        elements.forEach((el,i)=>{el.disabled=false;el.removeAttribute('aria-pressed');el.onclick=previous[i];});
        fieldButtons.forEach((b,i)=>b.disabled=disabled[i]);
        panel.remove();for(const [el,inert] of previousInert)el.inert=inert;board.inert=wasBoardInert;resolve([...chosen]);
      }
      confirm=button(caption,()=>{if(mulligan) chosen.clear();finish();});
      panel.append(text,confirm);
      if(mulligan){exchange=button('選択したカードを交換',finish);panel.append(exchange);}
      board.append(panel);update();
    });
  }
  function drawAttackArrow(side,slot,target){
    field.querySelector('.attack-arrow')?.remove();
    const enemy=side==='player'?'opponent':'player';
    const unit=(who,key)=>field.querySelector('[data-unit-side="'+who+'"][data-unit-slot="'+key+'"]');
    const from=unit(side,slot), to=unit(enemy,target);
    if(!from || !to) return;
    const x=parseFloat(from.style.left)*13.6, y=parseFloat(from.style.top)*9.62;
    const dx=parseFloat(to.style.left)*13.6-x, dy=parseFloat(to.style.top)*9.62-y;
    const length=Math.hypot(dx,dy)-50;
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 1360 962');svg.setAttribute('aria-hidden','true');svg.classList.add('attack-arrow');
    path.setAttribute('transform','translate('+x+' '+y+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')');
    path.setAttribute('d','M45 -4 H'+(length-24)+' v-10 L'+length+' 0 l-24 14 v-10 H45 Z');
    svg.append(path);field.append(svg);
  }
  async function moveRearOnBoard(slot,target){
    if(!battle.moveRear(slot)) return;
    board.inert=true;
    try{
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const flights=[slot,target].map((key,i)=>{
          const face=field.querySelector('[data-slot="'+key+'"] .unit-face');
          if(!face) return;
          const dy=(positions[i?slot:target][1]-positions[key][1])*field.clientHeight/962;
          return face.animate([{translate:'0 0'},{translate:(i?-1:1)*field.clientWidth*.035+'px '+dy/2+'px'},{translate:'0 '+dy+'px'}],
            {duration:420,easing:'ease-in-out',fill:'forwards'}).finished;
        });
        await Promise.all(flights);
      }
    }finally{render();board.inert=false;}
  }
  function chooseGuard(slot,incoming,target) {
    if (!incoming.options.length) return [];
    const base=battle.power(battle.state.player,target);
    return selectHand(incoming.options.map(c=>c.index),indices=>{
      const defense=base+incoming.options.reduce((sum,c)=>sum+(indices.includes(c.index)?c.shield:0),0);
      displayPower({slot:target,targetSlot:slot,units:{player:{[target]:defense},opponent:{[slot]:incoming.strength}}});
      return '手札または前列のグレード2を選択：ガード '+indices.length+'枚　'+
        (indices.length ? (defense>incoming.strength?'（現時点で防げます）':'（現時点では届きません）') : '（ノーガード）');
    },'ガードを確定',false,incoming.options.filter(o=>o.source==='field'));
  }
  async function offerFeather(support) {
    const targets = battle.featherTargets(support);
    if (!targets.length) return;
    const candidates = targets.map(slot => ({slot,id:battle.state.player.field[slot]}));
    candidates.push({skip:true});
    const choice = await pickFieldUnit('ブレードフェザー・ドラゴン：パワー＋2000するユニットを選択','player',candidates,'使わない');
    if (choice && !choice.skip) battle.resolveFeather(support,choice.slot);
  }
  function chooseAttacker(slot) {
    selected = selected === slot ? null : slot;
    selectedBooster = null;
    updateSelection();
  }
  function updateSelection() {
    const available = selected && battle.booster(selected);
    for (const unit of field.querySelectorAll('.unit')) {
      const ownSlot = unit.dataset.slot;
      const chosen = !!ownSlot && (ownSlot === selected || ownSlot === selectedBooster);
      unit.classList.toggle('chosen', chosen);
      if (ownSlot) unit.setAttribute('aria-pressed', String(chosen));
      unit.classList.toggle('can-boost', !!available && ownSlot === available && !chosen);
      unit.classList.toggle('can-target', !!selected && unit.dataset.unitSide === 'opponent' && !unit.disabled && !unit.dataset.unitSlot.startsWith('back'));
    }
    document.querySelector('#battleStatus').textContent = available && !selectedBooster ? '真後ろを選んでブースト、または相手の前列を選んで攻撃' : selected ? '攻撃する相手の前列ユニットを選択' : '攻撃する自分の前列ユニットを選択';
    displayPower(null);
  }
  function displayPower(reading) {
    document.querySelector('.fight-power').hidden = !selected && !reading;
    for (const side of ['opponent','player']) {
      const slot = side === 'player' ? (reading?.slot || selected) : reading?.targetSlot;
      const data = battle.state[side];
      for (const element of field.querySelectorAll('[data-unit-side=' + side + ']')) {
        const key = element.dataset.unitSlot;
        const badge = element.querySelector('.power');
        badge.hidden = data.locked.has(key);
        const value = reading?.units[side][key] ?? battle.power(data,key);
        badge.textContent = value.toLocaleString();
      }
      document.querySelector('#power-' + side).hidden = !slot;
      if (!slot) continue;
      const state = battle.state[side];
      const unit = cards.get(state.field[slot]);
      const panel = document.querySelector('#power-' + side);
      panel.querySelector('small').textContent = unit?.name || '未配置';
      const value = reading ? reading.units[side][slot] : battle.power(state,slot) + (side === 'player' && selectedBooster ? battle.power(state,selectedBooster) : 0);
      panel.querySelector('b').textContent = unit ? value.toLocaleString() : '—';
      if (!reading) {
        const badge = field.querySelector('[data-slot=' + slot + '] .power');
        if (badge) badge.textContent = value.toLocaleString();
        continue;
      }

    }
  }
  let energyRenderBattle;
  function burstEnergy(node, side) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = node.getBoundingClientRect();
    for (let i = 0; i < 8; i++) {
      const spark = document.createElement('span');
      spark.className = 'energy-spark ' + side;
      spark.style.left = (rect.left + rect.width / 2) + 'px';
      spark.style.top = (rect.top + rect.height / 2) + 'px';
      document.body.append(spark);
      const angle = i * Math.PI / 4;
      const animation = spark.animate([
        {transform:'translate(-50%,-50%) scale(1.4)',opacity:1},
        {transform:`translate(calc(-50% + ${Math.cos(angle)*32}px),calc(-50% + ${Math.sin(angle)*32}px)) scale(0)`,opacity:0}
      ], {duration:480,easing:'ease-out',fill:'forwards'});
      animation.finished.catch(()=>{}).finally(()=>spark.remove());
    }
  }
  function renderGenerators() {
    const source = mission || practiceSource;
    const arena = field.closest('.arena');
    arena.querySelectorAll('.energy-generator').forEach(el => {
      const side = el.classList.contains('generator-player') ? 'player' : 'opponent';
      const next = battle?.state[side]?.energy || 0;
      if (energyRenderBattle === battle && next < Number(el.dataset.energy)) {
        [...el.querySelectorAll('.energy-orb')].slice(next).forEach(orb => burstEnergy(orb, side));
      }
      el.remove();
    });
    energyRenderBattle = battle;
    for (const side of ['player','opponent']) {
      const deck = source?.[side];
      const ids = [battle?.state[side]?.generator, deck?.editorDeck?.ride?.crest, ...(deck?.ride || []).map(e => e.cardId)];
      const generator = ids.map(id => cards.get(id)).find(card => card?.name === 'エネルギージェネレーター');
      if (!generator) continue;
      const el = button('', () => details(generator));
      el.className = 'energy-generator generator-' + side;
      const image = new Image();
      image.src = generator.image;
      image.alt = (side === 'player' ? '自分' : '相手') + 'のエネルギージェネレーター';
      el.append(image);
      const energy = battle?.state[side]?.energy || 0;
      el.dataset.energy = energy;
      const orbs = document.createElement('span');
      orbs.className = 'energy-orbs';
      orbs.setAttribute('aria-hidden', 'true');
      // 10個を2列で表示。効果で10を超えた場合は追加行＋数値で示す。
      for (let i = 0; i < Math.min(energy, 30); i++) {
        const orb = document.createElement('span');orb.className = 'energy-orb';orbs.append(orb);
      }
      const count = document.createElement('span');count.className = 'energy-count';count.textContent = 'エネルギー ' + energy;
      el.setAttribute('aria-label', image.alt + '：エネルギー' + energy);
      el.append(orbs, count);
      arena.append(el);
    }
  }
  function handCard(side,index) {
    return (side === 'player' ? hand : document.querySelector('#enemy-hand')).children[index];
  }
  function renderEnemyHand(count) {
    const row=document.querySelector('#enemy-hand');
    row.setAttribute('aria-label','相手の手札 '+count+'枚');
    row.style.setProperty('--count',Math.max(1,count));
    row.replaceChildren(...Array.from({length:count},()=>{
      const img=new Image();img.src=backImage;img.alt='';return img;
    }));
  }
  function render(openingStage) {
    handSelection = null;
    handAction.hidden = true;
    selected = null; selectedBooster = null; inspected = null; inspectButton.disabled = true;
    renderGenerators();
    field.querySelectorAll('.unit, .board-pile, .call-slot').forEach(el=>el.remove()); hand.replaceChildren();
    const state = battle.state;
    const phaseHeader=document.querySelector('.phase');
    phaseHeader.dataset.turn=state.turnNumber?state.turn:'setup';
    const turnNumber=state.turnNumber;
    const digits='零一二三四五六七八九';
    const turnLabel=turnNumber>0&&turnNumber<10000
      ? [[1000,'千'],[100,'百'],[10,'十'],[1,'']].map(([unit,label])=>{const n=Math.floor(turnNumber/unit)%10;return n?((n===1&&unit>1?'':digits[n])+label):'';}).join('')
      : String(turnNumber);
    phaseHeader.querySelector('small').textContent=turnNumber
      ? '第'+turnLabel+'ターン/'+(state.turn==='player'?'自分のターン':'相手のターン') : 'ファイト準備';
    document.querySelector('.phase h1').textContent=state.result?'結果':phaseNames[state.phase] || ({setup:'準備',start:'ターン開始',stand:'スタンド',draw:'ドロー'}[state.phase] || state.phase);
    document.querySelector('.phase span').textContent = mission.character ? mission.character+'とのファイト' : training ? '練習盤面' : mission.title;
    document.querySelector('#battleStatus').textContent = state.result || '前列のユニットを選んでアタック';
    const playable=(training || ready()) && !state.result && state.turn==='player';
    termButton.hidden=!playable || mission?.abilities===false || !['ride','main','battle'].includes(state.phase);
    abilityButton.hidden=!playable || state.phase!=='main' || (!availableRules().length && !battle.skills?.available('main').length);
    advance.hidden=!playable || !['ride','main','battle'].includes(state.phase);
    advance.textContent={ride:'ライドをスキップ',main:'メイン終了',battle:'アタック終了'}[state.phase] || '';
    rideButton.hidden=!playable || state.phase!=='ride' || !battle.hasRideOption();
    if(playable && state.phase==='main') document.querySelector('#battleStatus').textContent='手札を選んでコール／左右のリアガードを選んで前後に移動';
    if(playable && state.phase==='ride') document.querySelector('#battleStatus').textContent='ライドするかスキップしてください';
    for (const [side, direction] of [['player',1],['opponent',-1]]) {
      const data = state[side];
      const hud = document.querySelector('.' + side + '.hud');
      let soulButton = hud.querySelector('.soul-button');
      if (!soulButton) {
        soulButton = button('', () => showSoul(side));
        soulButton.className = 'soul-button';
        hud.append(soulButton);
      }
      soulButton.textContent = 'ソウル ' + data.soul.length + '枚';
      let giftButton = hud.querySelector('.gift-button');
      if (data.gifts.length && !giftButton) {
        giftButton = button('', () => {
          const gifts = battle.state[side].gifts;
          const markerButtons = gifts.filter(gift => gift.cardId).map(gift =>
            button(gift.type + 'の画像を見る', () => details(cards.get(gift.cardId))));
          show('イマジナリーギフト', gifts.map(gift => gift.type).join(' ／ '), null, markerButtons);
        });
        giftButton.className = 'gift-button';
        hud.append(giftButton);
      }
      if (giftButton) {
        giftButton.hidden = !data.gifts.length;
        giftButton.textContent = 'ギフト ' + data.gifts.length + '枚';
      }
      let bound=hud.querySelector('.bound-cards');
      if(!bound){bound=button('',()=>show('バインドゾーン','',null,battle.state[side].bind.map(id=>button(cards.get(id).name,()=>details(cards.get(id))))));bound.className='bound-cards';hud.append(bound);}
      bound.hidden=!data.bind.length;bound.textContent='バインド '+data.bind.length+'枚';
      renderOrders(data.order,direction);
      hiddenPile(data.deck,direction,false);
      if (mission?.learnRules?.useRideDeck !== false) hiddenPile(data.rideDeck,direction,true);
      renderPile(data.damage,'damage',direction,data.damageDown);
      renderPile(data.drop,'drop',direction);renderPile(data.bind||[],'bind',direction);renderPile(data.removed||[],'removed',direction);renderPile(data.gauge||[],'gauge',direction);
      for (const [slot,[x,y]] of Object.entries(positions)) {
        if (slot==='vanguard' && openingStage==='waiting') continue;
        const card = cards.get(data.field[slot]); if (!card) continue;
        const el = button('', async () => {
          if (selectForDetails(el,card)) return;
          if (handSelection) {
            handSelection = null; handAction.hidden = true;
            hand.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
            field.querySelectorAll('.call-slot').forEach(target=>target.remove());
          }
          field.querySelector('.rear-move-target')?.remove();
          if(playable && side==='player' && state.phase==='main'){
            const target=battle.rearMoveTarget(slot);
            if(target){
              const [tx,ty]=positions[target];
              const swap=!!data.field[target];
              const move=button('',()=>moveRearOnBoard(slot,target));
              move.className='call-slot rear-move-target';
              move.style.left=(680+tx-480)/1360*100+'%';
              move.style.top=(481+ty-45)/962*100+'%';
              move.setAttribute('aria-label',swap?'前後のリアガードを入れ替える':'リアガードを移動');
              field.append(move);
              document.querySelector('#battleStatus').textContent=swap?'光っているサークルを選んで前後を入れ替え':'光っているサークルを選んで移動';
            }
            return;
          }
          if (!playable || state.phase!=='battle') return;
          if (side === 'player') {
            if (selected && battle.booster(selected) === slot) {
              selectedBooster = selectedBooster === slot ? null : slot;
              updateSelection();
            } else if (battle.attackers().includes(slot)) chooseAttacker(slot);
            return;
          }
          if (!selected || slot.startsWith('back')) return;
          for(const key of [selected,selectedBooster].filter(Boolean)) field.querySelector('[data-slot="'+key+'"]')?.classList.add('rested');
          drawAttackArrow('player',selected,slot);
          const sequence = await resolveAttack(view=>battle.attack(selected,!!selectedBooster,slot,undefined,chooseTrigger,view));
          if (!sequence) return;
          field.querySelectorAll('.chosen,.can-target,.can-boost').forEach(unit=>unit.classList.remove('chosen','can-target','can-boost'));
          for (const unit of field.querySelectorAll('[data-slot]')) {
            unit.classList.toggle('rested', state.player.rested.has(unit.dataset.slot));
          }
          await offerFeather(sequence.support);
          render();
          if (!state.result) {if(!battle.attackers().length) await phase('end');return;}
          if (state.result === 'ミッションクリア！') {
            field.closest('.arena').inert = true;
            await new Promise(resolve => setTimeout(resolve, 300));
            field.closest('.arena').inert = false;
          }
          await finish();
        });
        el.disabled = data.locked.has(slot);
        el.className = 'unit' + (direction < 0 ? ' opponent-unit' : '');
        el.dataset.unitSide = side; el.dataset.unitSlot = slot;
        if (direction === 1) el.dataset.slot = slot;
        if (data.rested.has(slot)) el.classList.add('rested');
        el.style.left = (680+direction*(x-480))/1360*100+'%';
        el.style.top = (481+direction*(y-45))/962*100+'%';
        const img = new Image(); img.className = 'unit-face'; img.src = el.disabled ? backImage : card.image; img.alt = el.disabled ? '呪縛カード' : card.name;
        const power = document.createElement('span'); power.className='power'; power.textContent=battle.power(data,slot).toLocaleString()+(data.critical[slot]?' ★'+(1+data.critical[slot]):'');
        if (slot==='vanguard' && openingStage==='faceDown') {
          img.src=backImage;
          img.alt='裏向きのファーストヴァンガード';
          power.style.visibility='hidden';
        }
        el.append(img,power);
        const isVanguard = slot === 'vanguard';
        const beneath = cards.get(isVanguard ? data.soul.at(-1) : data.markers?.[slot]?.at(-1));
        if (beneath) {
          const under = new Image();
          under.className = isVanguard ? 'soul-under' : 'marker-under';
          under.src = beneath.image;
          under.alt = '';
          el.append(under);
        }
        field.append(el);
      }
      document.querySelector((direction>0?'.player':'.opponent')+'.hud span').textContent =
        'DAMAGE '+data.damage.length+' / 6　手札 '+data.hand.length;
    }
    displayPower(null);
    renderEnemyHand(state.opponent.hand.length);
    state.player.hand.forEach((id,index)=>{
      const card=cards.get(id), el=button('',()=>{const riding = state.phase === 'ride' && battle.canRide(id, false);
        if (selectForDetails(el,card)) return;
        if (!playable || !(riding || battle.canCall(index) || battle.canSetOrder(index))) {
          handSelection = null; handAction.hidden = true;
          hand.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
          field.querySelectorAll('.call-slot').forEach(target=>target.remove());
          return;
        }
        field.querySelectorAll('.call-slot').forEach(slot => slot.remove());
        hand.querySelectorAll('[aria-pressed="true"]').forEach(item => item.setAttribute('aria-pressed','false'));
        el.setAttribute('aria-pressed','true');
        handSelection = {index, id};
        handAction.textContent = riding ? '選択した手札でライド（R）' : battle.canSetOrder(index) ? 'オーダーを置く（C）' : 'コール先を選ぶ（C）';
        handAction.hidden = false;
        document.querySelector('#battleStatus').textContent = card.name + (riding ? '：Rキーでライド' : battle.canSetOrder(index) ? '：Cキーでオーダーを配置' : '：Cキーでコール先を選択');
        if (riding || battle.canCall(index)) showPlacementTargets(index,riding);
      }), img=new Image();
      img.src=card.image; img.alt=card.name; el.append(img); hand.append(el);
    });
  }
  const playmat = 'mission-playmat.svg';
  const background=new Image(); background.src=playmat; background.className='battle-background'; background.alt='対戦盤面'; field.append(background);
  async function hideRideDeckZone() {
    const response = await fetch(playmat);
    if (!response.ok) throw Error('対戦盤面を読み込めませんでした。');
    const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
    svg.querySelector('[data-zone="ride-deck"]')?.remove();
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
    try {
      background.src = url;
      await background.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  document.querySelector('#help').onclick=help;
  document.querySelector('#close').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};
  document.querySelector('#return').onclick=e=>{if(window.parent!==window){e.preventDefault();window.parent.postMessage({type:'close-vg-mission'},'*');}};
  const full=document.querySelector('#fullscreen');
  full.hidden=window.parent!==window||!document.documentElement.requestFullscreen;
  full.onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  document.addEventListener('fullscreenchange',()=>full.textContent=document.fullscreenElement?'全画面を解除':'全画面にする');
  (async()=>{
    const params = new URLSearchParams(location.search);
    const format = params.has('learn') ? LearnFormats.get(params.get('learn')) : null;
    if (format?.registeredDecks) {
      if (params.get('preview') !== '1') {
        location.replace(learnReturn);
        return;
      }
      learnReturn = '../登録・開発/index.html';
      for (const link of document.querySelectorAll('#return, #learn-return')) {
        link.href = learnReturn;
        link.textContent = '登録・開発トップに戻る';
      }
    }
    await FightLandscape.ready('vg', () => {
      if (format) location.assign(learnReturn);
      else document.querySelector('#return').click();
    });
    if (format) {
      document.title=`ゲームで覚える（${format.label}） | ヴァンガード`;
      const setup=document.querySelector('#learn-setup');
      setup.querySelector('h1').textContent=`ゲームで覚える（${format.label}）`;
      setup.oncancel=e=>{e.preventDefault();location.assign(learnReturn);};
      setup.showModal();
      const [catalog,decks]=await Promise.all([
        MissionData.cards(),
        format.registeredDecks ? LearnDeckStore.load() : VGRecipeStore.load(),
        format.useRideDeck ? null : hideRideDeckZone()
      ]);
      cards=new Map(catalog.map(card=>[card.cardId,card]));
      mission=await LearnFight.choose(decks,cards,format);
      missionStories[mission.id]=mission.story;
      const hud=document.querySelector('.opponent.hud');
      hud.classList.add('learn-hud');
      hud.querySelector('b').textContent=mission.character;
      if (mission.face) {
        const portrait=new Image();portrait.src=mission.face;portrait.alt=mission.character;hud.append(portrait);
      }
      document.querySelector('.phase small').textContent=format.label;
      document.querySelector('#help').textContent='遊び方';
      document.querySelector('#help').onclick=()=>show('遊び方','手札を選んでライドやコール。攻撃する時は自分の前列、相手の前列の順に選びます。',null);
      await begin(false);
      return;
    }
    const data=await MissionData.load();
    practiceSource=data.missions.find(m=>m.id==='01') || data.missions[0];
    mission=data.missions.find(m=>m.id===new URLSearchParams(location.search).get('mission'));
    cards=new Map((await MissionData.cards()).map(c=>[c.cardId,c]));
    if(ready()) begin(false);
    else {
      if(mission) {battle=MissionBattle.start(mission,cards); render(); document.querySelector('#battleStatus').textContent='配置設定中';}
      board.hidden = false;
      help();
    }
  })().catch(e=>{document.querySelector('#learn-setup')?.close();board.hidden=false;show('設定を読み込めません',e.message,null);});
})();
