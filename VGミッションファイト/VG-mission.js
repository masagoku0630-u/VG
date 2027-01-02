(() => {
  const params = new URLSearchParams(location.search);
  const insideFightViewport = window.frameElement?.parentElement?.classList.contains('fight-viewport');
  const embeddedAbilityPreview = params.get('ability-preview') === '1' && window.parent !== window;
  // 直接アクセス（「ゲームで覚える」を含む）も、スマホでは横長のビューポートに収める。
  if (!insideFightViewport && !embeddedAbilityPreview && FightLandscape.applies()) {
    const container = document.createElement('main');
    const frame = FightLandscape.mountFrame(container, location.href, document.title);
    document.body.replaceChildren(container);
    document.body.style.overflow = 'hidden';
    window.addEventListener('message', event => {
      if (event.source !== frame.contentWindow || event.origin !== location.origin || event.data?.type !== 'close-vg-mission') return;
      const destination = new URL(event.data.url || '../VG-rule.html', location.href);
      if (destination.origin === location.origin) location.assign(destination.href);
    });
    return;
  }
  const field = document.querySelector('#field'), hand = document.querySelector('#hand');
  const dialog = document.querySelector('#detail'), title = document.querySelector('#detail-title');
  const closeDetail = dialog.querySelector('#close');
  const image = document.querySelector('#detail-image'), info = document.querySelector('#detail-text');
  const cardAction = document.querySelector('#detail-card-action');
  const actions = document.createElement('div');
  const detailBoardToggle = boardPreviewToggle(dialog);
  dialog.insertBefore(detailBoardToggle,title);
  dialog.append(actions);
  const board = field.closest('.arena');
  const powerPanel = document.querySelector('.fight-power');
  const attackPowerWarning = document.querySelector('#attack-power-warning');
  const matWidth = 1360, matHeight = 962;
  const armLaneWidth = matWidth * .0768;
  let matLayout = {left:0,right:0,width:matWidth};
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
  let customRules = [], abilityBlocks = new Map();
  let mission, practiceSource, cards, battle, training = false;
  let onlineFight;
  let abilityDemo = null;
  let learnReturn = '../VG-rule.html#game-title';
  function leaveFight(url) {
    if (insideFightViewport) window.parent.postMessage({type:'close-vg-mission', url}, location.origin);
    else location.assign(url);
  }
  function button(label, fn) {
    const el = document.createElement('button');
    el.type = 'button'; el.textContent = label; el.onclick = fn;
    return el;
  }
  function boardPreviewToggle(modal, returnFocus) {
    const toggle = button('盤面を確認', () => {
      const peeking = modal.classList.toggle('viewing-board');
      toggle.textContent = peeking ? '能力に戻る' : '盤面を確認';
      if (!peeking) {
        (returnFocus || modal.querySelector('#detail-card-action:not([hidden]), .card-option:not(:disabled)'))?.focus();
      }
    });
    toggle.className = 'ability-board-toggle';
    modal.addEventListener('cancel', event => {
      if (!modal.classList.contains('viewing-board')) return;
      event.preventDefault();
      toggle.click();
    });
    return toggle;
  }
  function setCardImage(image, source) {
    FightCardArt.set(image, source || backImage);
  }
  function isExternalCard(id) {
    const card = cards.get(id);
    return !!card && VGCardMetadata.isAbilityExternalCard(card);
  }
  function portraitPileArt(card, faceDown = false) {
    const art = document.createElement('picture');
    art.className = 'portrait-pile-art';
    const image = new Image();
    image.alt = '';
    if (!faceDown && !card?.cardType?.includes('クレスト')) {
      image.addEventListener('load', () => {
        art.classList.toggle('sideways-art', image.naturalWidth > image.naturalHeight);
      });
    }
    setCardImage(image, faceDown ? backImage : card?.image);
    art.append(image);
    return art;
  }
  function abilityText(rule, card = cards?.get(rule.id)) {
    const isOrder = rule.event === 'normalOrder' || rule.event === 'blitz';
    return rule.effectText || rule.text || rule.program?.text || (isOrder ? card?.effect : '') || rule.title || '';
  }
  function abilitySource(source, {step, resolving = false} = {}) {
    const card = source && cards.get(source.id);
    if (!card) return null;
    const panel = document.createElement('section');
    panel.className = 'ability-source';
    const art = new Image();
    setCardImage(art, card.image);
    art.alt = '';
    const copy = document.createElement('div');
    const label = document.createElement('small');
    label.textContent = resolving ? '能力を処理中' : '発動元';
    const name = document.createElement('strong');
    name.textContent = card.name;
    copy.append(label, name);
    if (step) {
      const instruction = document.createElement('span');
      instruction.className = 'ability-source-step';
      instruction.textContent = step;
      copy.append(instruction);
    }
    const text = abilityText(source, card);
    if (text && text !== step) {
      const effect = document.createElement('p');
      effect.textContent = text;
      copy.append(effect);
    }
    panel.append(art, copy);
    return panel;
  }
  function show(heading, text, card, buttons = [], {activate, actionLabel, showText = false, explicitChoice = false,
    source, boardPreview = Boolean(source)} = {}) {
    closeDetail.hidden = explicitChoice;
    dialog.classList.remove('viewing-board');
    dialog.classList.toggle('can-preview-board',boardPreview);
    detailBoardToggle.hidden = !boardPreview;
    detailBoardToggle.textContent = '盤面を確認';
    dialog.classList.toggle('card-dialog', Boolean(card));
    dialog.classList.remove('card-gallery-dialog');
    title.textContent = heading; info.textContent = text;
    info.hidden = !text || Boolean(card && !activate && !showText);
    cardAction.hidden = !activate;
    cardAction.onclick = activate || null;
    if (activate) cardAction.setAttribute('aria-label',actionLabel);
    if (activate) cardAction.append(image);
    else dialog.insertBefore(image,info);
    image.hidden = !card;
    if (card) {setCardImage(image, card.image); image.alt = activate ? '' : card.name;}
    else image.removeAttribute('src');
    const textToggle = card && text && !activate ? [button(info.hidden ? '能力文を表示' : '能力文を閉じる', event => {
      info.hidden = !info.hidden;
      event.currentTarget.textContent = info.hidden ? '能力文を表示' : '能力文を閉じる';
    })] : [];
    const origin = abilitySource(source);
    actions.replaceChildren(...(origin ? [origin] : []), ...textToggle, ...buttons);
    if (card && !activate) actions.append(button('閉じる', () => dialog.close()));
    if (!dialog.open) dialog.showModal();
    if (activate) cardAction.focus();
  }
  function cardChoice(card, label, action, context = '') {
    const choice = button('', action), art = new Image();
    choice.className = 'card-option';
    choice.setAttribute('aria-label', context && context !== label ? label + '、' + context : label);
    choice.title = label;
    setCardImage(art, card?.image);
    art.alt = '';
    choice.append(art);
    if (context) {
      const caption = document.createElement('span');
      caption.className = 'card-option-context';
      caption.textContent = context;
      choice.append(caption);
    }
    return choice;
  }
  function showCardChoices(heading, choices, otherButtons = [], options) {
    show(heading,'',null,[],options);
    dialog.classList.add('card-gallery-dialog');
    const list = document.createElement('div');
    list.className = 'card-options';
    list.append(...choices);
    actions.append(list, ...otherButtons);
    (choices.find(choice=>!choice.disabled) || otherButtons[0])?.focus();
  }
  function waitForDetailClose(signal) {
    return new Promise(resolve => {
      const abort = () => dialog.close();
      function onClose() {
        // 直前の選択を閉じたイベントが、新しい表示を開いた後に届くことがある。
        if (dialog.open) return;
        dialog.removeEventListener('close',onClose);
        signal?.removeEventListener('abort',abort);
        resolve();
      }
      dialog.addEventListener('close',onClose);
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort',abort,{once:true});
    });
  }
  async function showDeckPlacement({side, deckPosition}) {
    if (side !== 'opponent') return;
    const position = deckPosition === 'top' ? '上' : '下';
    show('相手がカードを山札の' + position + 'に置きました', '×でファイトを続けます。', null);
    dialog.querySelector('#close').focus();
    await waitForDetailClose();
  }
  async function confirmCardAction(card, label, decline = '使わない', text = '', boardPreview = false) {
    let accepted = false;
    show(card.name,text,card,[button(decline, () => dialog.close())],{
      activate:() => {
        accepted = true;
        dialog.close();
      },
      actionLabel:label,
      boardPreview,
      explicitChoice:true
    });
    await waitForDetailClose();
    return accepted;
  }
  function details(card, buttons = [], {showText = false} = {}) {
    const unsupported=battle?.skills?.diagnostics?.(card.cardId)||[];
    const extra=unsupported.length?[button('能力の解釈状況',()=>show('共通解釈の対象外',unsupported.map(x=>x.message || x.reason+'：'+x.rest).join('\n\n')+'\n\nこの部分は共通処理では実行しません。専用処理があるカードはそちらを使用します。'))]:[];
    if (battle?.state.abilities) {
      const notes = AbilityBlocks.split(card.effect).flatMap(text => {
        const registration = abilityBlocks.get(text);
        return registration ? [[text,registration.notes,...(registration.clarifications||[]).map(item=>item.fragment+' → '+item.explanation)].filter(Boolean).join('\n')] : [];
      });
      if (notes.length) extra.unshift(button('登録した能力処理', () => show('登録した能力処理',notes.join('\n\n'),null)));
    }
    show(card.name, card.effect || '', card, [...buttons,...extra], {showText});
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
    void MissionLearning.refresh();
    void FreeFightConnection.request('learning', {signal:AbortSignal.timeout(3000)})
      .then(MissionLearning.useShared).catch(() => {});
    try {
      customRules = mission?.abilities === false ? [] : await MissionAbilities.read();
      await AbilityBlocks.refreshLocal().catch(error => console.warn(error.message));
      abilityBlocks = AbilityBlocks.snapshot();
      battle = MissionBattle.start(demo ? trainingMission() : mission, cards, customRules, abilityBlocks);
    }
    catch (error) { show('盤面を開始できません',error.message,null); return; }
    training = demo;
    dialog.close();
    board.classList.remove('star-vader-field');
    setBlangdmireField(null);
    board.hidden = true;
    if (showIntro) await playStory(missionStories[(demo ? practiceSource : mission)?.id]);
    board.hidden = false;
    if (mission?.freeFight) {
      render('faceDown');
      const first = await npcJanken();
      battle.state.firstPlayer = first === 0 ? 'player' : 'opponent';
    }
    if (mission?.learn || mission?.freeFight) {
      for(let i=0;i<5;i++) {
        render('waiting');
        const {player,opponent}=battle.state;
        await animateTurnDraw('player',player.deck[0],280);
        player.hand.push(player.deck.shift());
        opponent.hand.push(opponent.deck.shift());
      }
      render('waiting');
      const who=battle.state.player;
      const exchange=await selectHand(who.hand.map((_,i)=>i),indices=>({label:'引き直す '+indices.length+'枚'}),'手札を確定',{mulligan:true});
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
      mission.seen?.clear();
      mission.firstTurn = true;
    } else if (openingVanguards().some(({card})=>isStarVaderStarter(card))) {
      await standUpVanguards();
    }
    if(mission?.learn) await LearnFight.coach(mission,'先攻決定');
    void turnStart(battle.state.firstPlayer);
  }
  function isStarVaderStarter(card) {
    return card?.clan === 'リンクジョーカー' && String(card.grade) === '0' &&
      card.cardType?.includes('ユニット') && card.name?.includes('星輝兵');
  }
  function openingVanguards() {
    const {players,you} = onlineFight?.state || {};
    return ['player','opponent'].map(side => {
      const seat = side === 'player' ? you : 1 - you;
      const id = players?.[seat]?.starterId ?? battle.state[side].field.vanguard;
      return {side, card:cards.get(id)};
    });
  }
  async function presentStarVaderField(sources, reduced) {
    if (reduced) {
      board.classList.add('star-vader-field');
      return;
    }
    const arena = board.getBoundingClientRect();
    const waves = sources.map(({unit,img}) => {
      const rect = unit.getBoundingClientRect();
      const wave = document.createElement('span');
      wave.className = 'star-vader-wave';
      wave.setAttribute('aria-hidden','true');
      wave.style.left = (rect.left + rect.width/2 - arena.left) / arena.width * 100 + '%';
      wave.style.top = (rect.top + rect.height/2 - arena.top) / arena.height * 100 + '%';
      board.append(wave);
      img.animate([
        {filter:'drop-shadow(0 0 0 #c4002b)'},
        {filter:'drop-shadow(0 0 15px #fa1640)', offset:.28},
        {filter:'drop-shadow(0 0 0 #c4002b)'}
      ], {duration:760});
      return wave;
    });
    const crest = {transform:'rotate(34deg) scale(1.36)', opacity:.88};
    try {
      await Promise.all(waves.map(wave => wave.animate([
        {transform:'rotate(-24deg) scale(.07)', opacity:0},
        {transform:'rotate(-9deg) scale(.31)', opacity:1, offset:.24},
        crest
      ], {duration:710, easing:'ease-in', fill:'forwards'}).finished));
      board.classList.add('star-vader-field');
      await Promise.all(waves.map(wave => wave.animate([
        crest,
        {transform:'rotate(57deg) scale(2.45)', opacity:0}
      ], {duration:740, easing:'ease-out', fill:'forwards'}).finished));
    } finally {
      waves.forEach(wave => wave.remove());
    }
  }
  function setBlangdmireField(source) {
    if (source) board.dataset.blangdmireSource = source;
    else delete board.dataset.blangdmireSource;
  }
  function isBlangdmireField() {
    return board.hasAttribute('data-blangdmire-source');
  }
  async function animateBlangdmireField(source, {expired = false} = {}) {
    const previous = board.dataset.blangdmireSource ?? null;
    if (previous === source) return;
    if ((previous && source) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setBlangdmireField(source);
      return;
    }
    const recoveredSide = previous === 'player' ? 'opponent' : 'player';
    const shrinking = !source && expired;
    const center = circleCenter(source ?? (shrinking ? previous : recoveredSide),'vanguard');
    const mat = field.getBoundingClientRect(), arena = board.getBoundingClientRect();
    const x = mat.left + mat.width*parseFloat(center.left)/100;
    const y = mat.top + mat.height*parseFloat(center.top)/100;
    const radius = Math.ceil(Math.hypot(Math.max(x-arena.left,arena.right-x),Math.max(y-arena.top,arena.bottom-y))) + 2;
    const wasInert = board.inert;
    const animations = [];
    board.inert = true;
    board.dataset.blangdmireTransition = source ? 'whiten' : shrinking ? 'expire' : 'restore';
    if (source) setBlangdmireField(source);
    try {
      const layers = source || shrinking ? [blangdmireSky,blangdmireMat] : [battleSky,battleMat];
      const radii = shrinking ? [radius,0] : [0,radius];
      for (const layer of layers) {
        const bounds = layer.getBoundingClientRect();
        const origin = (x-bounds.left)+'px '+(y-bounds.top)+'px';
        animations.push(layer.animate(radii.map(value=>({clipPath:'circle('+value+'px at '+origin+')'})),
          {duration:source ? 720 : 640, easing:source ? 'ease-out' : 'ease-in-out', fill:'both'}));
      }
      await Promise.allSettled(animations.map(animation=>animation.finished));
    } finally {
      setBlangdmireField(source);
      delete board.dataset.blangdmireTransition;
      animations.forEach(animation=>animation.cancel());
      board.inert = wasInert;
    }
  }
  async function standUpVanguards(previewHands) {
    render('faceDown', previewHands);
    const wasInert=board.inert;
    board.inert=true;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const starters=openingVanguards().flatMap(({side,card})=>{
      const unit=fieldUnit(side,'vanguard');
      if (!unit || !card) return [];
      return [{side,unit,img:unit.querySelector('.unit-face'),card}];
    });
    try {
      await Promise.all(starters.map(async ({side,unit,img,card})=>{
        const face=new Image();
        setCardImage(face, card.image);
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
      const reveal=Promise.all(starters.map(async ({img,card})=>{
        if(!reduced) await img.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(90deg)'}],{duration:170,easing:'ease-in'}).finished;
        setCardImage(img, card.image);
        img.alt=card.name;
        if(!reduced) await img.animate([{transform:'rotateY(-90deg)'},{transform:'rotateY(0deg)'}],{duration:200,easing:'ease-out'}).finished;
      }));
      const sources=starters.filter(({card})=>isStarVaderStarter(card));
      await Promise.all([announce('ヴァンガード'),reveal.then(()=>{
        if (sources.length) return presentStarVaderField(sources,reduced);
      })]);
    } finally {
      render(undefined, previewHands);
      board.inert=wasInert;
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
    if (onlineFight) {
      if (state.phase === 'ride') return onlineFight.send({type:'ride', zone:'hand', index});
      if (battle.canSetOrder(index) || battle.skills.normalOrderRule(index)) return onlineFight.send({type:'order', index});
      if (battle.canCall(index)) field.querySelector('.call-slot')?.focus();
      return;
    }
    if (state.phase === 'ride' && battle.canRide(id, false)) {
      if (await placeUnit(index, 'vanguard')) void phase('main');
    } else if (battle.canSetOrder(index)) {
      if (battle.setOrder(index)) {
        await moveToZone(id, hand.children[index], 'player', 'order');
        render();
        await skillEvent('orderPlaced',{side:'player',slot:'order:'+(state.player.order.length-1)});
        await skillEvent('orderUsed',{side:'player',orderUse:{id,event:'setOrder'}});
        if (state.result) await finish();
      }
    } else if (battle.skills.normalOrderRule(index)) {
      await executeSkill(battle.skills.normalOrderRule(index));
      if (state.result) await finish();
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
  async function announce(text, outcome = '', duration = outcome ? 1800 : 780, side = battle.state.turn) {
    if (isBlangdmireField()) return;
    const banner=document.querySelector('#phase-banner'), arena=field.closest('.arena');
    const wasInert = arena.inert;
    banner.dataset.outcome=outcome;
    banner.querySelector('small').textContent=outcome ? 'MISSION RESULT' : side==='player'?'YOUR TURN':'OPPONENT TURN';
    banner.querySelector('strong').textContent=text;
    banner.hidden=false;arena.inert=true;
    try { await new Promise(done=>setTimeout(done,duration)); }
    finally {banner.hidden=true;arena.inert=wasInert;}
  }
  const retry = document.querySelector('#mission-retry');
  retry.onclick = () => begin(training);
  function returnToMissionButton() {
    if (mission?.learn || mission?.freeFight) { leaveFight(learnReturn); return; }
    leaveFight('../VG-rule.html#mission-'+encodeURIComponent((training ? practiceSource : mission)?.id ?? 'preview'));
  }
  const finishedFights = new WeakSet();
  const visibleFightResults = new WeakSet();
  const activeStatGains = new WeakMap();

  async function presentFightResult(won, message = battle.state.result) {
    const wasInert = board.inert;
    board.inert = true;
    try {
      const pending = activeStatGains.get(battle);
      while (pending?.size) await Promise.allSettled(pending);
      visibleFightResults.add(battle);
      const {turn, turnNumber, phase, result} = battle.state;
      renderTurnHeader(turn, turnNumber, phase, result);
      document.querySelector('#battleStatus').textContent = message;
      if (won !== null) await announce(won ? 'WIN' : 'LOSE', won ? 'win' : 'lose');
    } finally {
      board.inert = wasInert;
    }
  }

  async function finish() {
    const state = battle.state;
    if (finishedFights.has(state)) return;
    finishedFights.add(state);
    const opponentWon = MissionLearning.opponentWon(state.result);
    if (opponentWon !== null) {
      const mode = training ? 'practice' : mission?.freeFight ? 'npc' : mission?.learn ? 'learn' : 'mission';
      const match = mode === 'npc' ? {
        finishedAt:Date.now(),
        player:{deckName:mission.learningDecks?.player},
        opponent:{name:mission.character, deckName:mission.learningDecks?.opponent}
      } : undefined;
      void MissionLearning.complete(state.learningId, state.learningSteps, opponentWon, mode, match)
        .then(() => mode === 'npc' && FreeFightConnection.syncNpcLearning())
        .catch(error => console.warn('NPCの学習データを記録できませんでした。', error));
    }
    render();
    if (mission?.freeFight) {
      const won = opponentWon === false;
      await presentFightResult(won);
      show(won ? '勝利' : '敗北', state.result === 'ミッションクリア！' ? '相手に' + state.opponent.damage.length + 'ダメージを与えました。' : state.result,
        null, [button('もう一度ファイト', () => begin(false, false)),
          button('フリーファイトに戻る', returnToMissionButton)]);
      return;
    }
    const result = state.result === '相手の山札切れ' ? '相手の山札切れ（6ダメージの目標は未達成）' : state.result;
    if (result.startsWith('設定を確認')) {
      await presentFightResult(null);
      show('配置の確認',result,null);
    } else {
      const won = result === 'ミッションクリア！' && state.opponent.damage.length >= 6;
      const outcome = won ? 'win' : 'lose';
      await presentFightResult(won);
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
    battle.state.phase='stand';
    render();
    await animateTurnStand(side, [...restedSlots].filter(slot => !who.rested.has(slot)),
      restedOrders.flatMap((rested, index) => rested && !who.order[index].rested ? [index] : []));
    battle.state.phase='draw';
    render();
    const topCard = battle.state[side].deck[0];
    if (topCard) await animateTurnDraw(side, topCard);
    battle.drawForTurn(side);
    if(battle.state.result) return finish();
    await phase(battle.state.activeExtra?.skip.includes('ride')?'battle':'ride');
  }
  async function animateTurnStand(side, slots, orders = []) {
    const motions = [];
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 520;
    function standImage(image, position = '') {
      motions.push(image.animate([
        {transform: position + ' rotate(90deg)'},
        {transform: position + ' rotate(0deg)'}
      ], {duration, easing: 'ease-out'}).finished);
    }
    for (const slot of slots) {
      const unit = fieldUnit(side, slot);
      if (!unit) continue;
      unit.classList.remove('rested');
      for (const image of unit.querySelectorAll('.unit-face,.unit-under')) standImage(image);
    }
    for (const index of orders) {
      const card = orderImage(side, index)?.closest('.order-card');
      if (!card || card.closest('.magic-barrier-pile')) continue;
      card.classList.remove('rested');
      standImage(card, 'translate(-50%,-50%)');
    }
    const wasInert = board.inert;
    board.inert = true;
    try { await Promise.all(motions); } finally { board.inert = wasInert; }
  }
  async function animateTurnDraw(side, id, duration = 1150) {
    const own = side === 'player';
    const arena = field.closest('.arena');
    const flyer = document.createElement('div');
    flyer.className = 'check-flight';
    flyer.setAttribute('aria-hidden', 'true');
    const back = new Image(), face = new Image();
    setCardImage(back, backImage);
    setCardImage(face, (own && cards.get(id)?.image) || backImage);
    face.className = 'check-face';
    flyer.append(back, face);
    field.append(flyer);
    const wasInert = arena.inert;
    arena.inert = true;
    try {
      await Promise.allSettled([back.decode(), face.decode()]);
      flyer.style.visibility = 'visible';
      const pose = (left, top, flip, scale) => ({
        left:matLeft(left)+'%', top, transform: 'translate(-50%,-50%) rotate(' + (own ? 0 : 180) +
          'deg) rotateY(' + flip + 'deg) scale(' + scale + ')'
      });
      const shown = pose(own ? 69 : 31, own ? '76%' : '24%', 180, 1.15);
      await flyer.animate([
        pose(own ? 80.9 : 19.1, own ? '69.1%' : '30.9%', 0, 1),
        {...shown, offset: .48}, {...shown, offset: .72},
        pose(50, own ? '99%' : '1%', 180, .75)
      ], {duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : duration,
          easing: 'ease-in-out', fill: 'both'}).finished;
    } finally {
      flyer.remove();
      arena.inert = wasInert;
    }
  }
  async function phase(next) {
    const state=battle.state, who=state[state.turn];
    if(state.result) return finish();
    if(next==='end'&&who.extraBattlePhases>0){who.extraBattlePhases--;return phase('battle');}
    if ((mission?.learn || mission?.freeFight) && mission.firstTurn && next === 'battle') {
      if (mission.learn) await LearnFight.coach(mission,'first');
      return phase('end');
    }
    if(next==='main'&&state.phase==='ride'){
      await skillEvent('strideStep',{side:state.turn});
      if(state.result)return finish();
    }
    if(next==='end')battle.skills?.endStride(state.turn);
    callIndex=null;state.phase=next;if(next==='ride')battle.chargeTurnEnergy(state.turn);render();await announce(phaseNames[next]);
    if(next==='ride')await skillEvent('rideStart',{side:state.turn});
    if(next==='main')await skillEvent('mainStart',{side:state.turn});
    if(mission?.learn && state.turn==='player') await LearnFight.coach(mission,next);
    if(next==='ride' && mission?.learnRules?.personaRide && state.turn==='player' && !who.rideDeck.some(id => !VGDeckRules.isOverTrigger(cards.get(id)))){
      const vg=cards.get(who.field.vanguard);
      if(vg && who.hand.some(id=>battle.canRide(id,false) && battle.skills.persona(who.field.vanguard,id)))
        await LearnFight.coach(mission,'ペルソナライド');
    }
    if(next==='ride' && !battle.hasRideOption()) return phase('main');
    if(next==='ride' && state.turn==='player' && who.rideDeck.some(id=>battle.canRide(id,true))) openRideChoices(true);
    if(next==='end') {
      if (mission?.learn || mission?.freeFight) mission.firstTurn=false;
      await skillEvent('turnEnd',{side:state.turn});
      await skillEvent('turnEndOther',{side:state.turn==='player'?'opponent':'player'});
      if(state.result)return finish();
      await animateUnlock(state.turn,who.locked);
      who.locked.clear();
      for(const side of [state.player,state.opponent]) {side.turnPower={};side.critical={};side.persona=0;side.driveDelta=0;side.rasPending=false;side.rasStood=null;}
      const nextTurn = battle.skills.endTurn(state.turn);
      await animateBlangdmireField(battle.skills.blangdmireFieldSource(), {expired:true});
      return turnStart(nextTurn);
    }
    if(next==='battle')await skillEvent('battleStart',{side:state.turn});
    if(state.result)return finish();
    if(state.turn==='opponent') {
      if(next==='ride') {
        const candidates=[];
        const sources = mission?.learnRules ? [mission.learnRules.useRideDeck] : [true, false];
        for(const fromDeck of sources) (fromDeck?who.rideDeck:who.hand).forEach((id,index)=>{
        if(!battle.canRide(id,fromDeck,index))return;
          const card=cards.get(id), vg=cards.get(who.field.vanguard);
          const upgrade=Number(card.grade)>Number(vg.grade);
          const persona=mission?.learnRules?.personaRide!==false && Number(card.grade)===3 && battle.skills.persona(who.field.vanguard,id,who);
          candidates.push({key:(fromDeck?'deck|':'hand|')+id,value:{index,fromDeck},
            prior:upgrade?1:persona?0.85:-0.5});
        });
        if(!mission?.learnRules?.useRideDeck || !candidates.length) candidates.push({key:'skip',value:null,prior:-0.3});
        const choice=MissionLearning.action(state,cards,'ride',candidates);
        if(choice){
          const discard=choice.fromDeck&&!battle.skills.rideDiscardFree(who,who.rideDeck[choice.index]) ? chooseNpcCost('rideCost',who.hand.map((id,index)=>({id,index}))) : undefined;
          await placeUnit(choice.index,'vanguard',choice.fromDeck,discard);
        }
        if(state.result) return finish();
        return phase('main');
      }
      if(next==='main') {
        const resolved=new Set();
        // 先に発動する利点がある場合は使い、ドロップを増やせそうならメイン後半で再評価する。
        await skillEvent('main',{side:'opponent'},rule=>!MissionAI.deferDivine(battle,cards,rule),resolved);
        do {
          const orders=who.hand.flatMap((id,index)=>battle.canSetOrder(index)||battle.skills.normalOrderRule(index)?[{key:id,value:index,prior:0.3}]:[]);
          const orderIndex=MissionLearning.action(state,cards,'order',[...orders,{key:'skip',value:null,prior:0}]);
          if(orderIndex===null) break;
          const normalOrder = battle.skills.normalOrderRule(orderIndex);
          if (normalOrder) {
            if (!await executeSkill(normalOrder)) break;
            continue;
          }
          const orderId=who.hand[orderIndex];
          if(!battle.setOrder(orderIndex)) break;
          await moveToZone(orderId,handCard('opponent',orderIndex),'opponent','order');
          render();
          await skillEvent('orderPlaced',{side:'opponent',slot:'order:'+(who.order.length-1)});
          await skillEvent('orderUsed',{side:'opponent',orderUse:{id:orderId,event:'setOrder'}});
          await skillEvent('main',{side:'opponent',slot:'order:'+(who.order.length-1)},undefined,resolved);
        } while (who.hand.some((_,index)=>battle.canSetOrder(index)||battle.skills.normalOrderRule(index)));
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
              if(!battle.canCall(index) || (back && Number(card.grade)>1 && !battle.skills.gainsBoostIntercept(who,id)))return;
              if(mission?.learn && !state.tutorialGuardDone && Number(card.shield)>0)return;
              const old=cards.get(who.field[slot]);
              const prior=Math.min(0.8,(Number(card.power)||0)/20000)-(old?0.7:0)
                -(card.cardType==='トリガーユニット'?0.6:0)-(who.hand.length<=2?0.7:0);
              choices.push({key:slot+'|'+id,value:{index,slot},prior,strategy:MissionAI.mainCallScore(battle,cards,id,slot)});
              for (const dress of battle.dressOptions(index,slot)) {
                const usesDestination = dress.sources.includes(slot);
                choices.push({key:dress.type+'|'+slot+'|'+id+'|'+dress.sources.join(','), value:{index,slot,dress},
                  prior:prior+(usesDestination ? .8 : .25)-.12*(dress.sources.length-1), strategy:MissionAI.mainCallScore(battle,cards,id,slot)});
              }
            });
          }
          const choice=MissionLearning.action(state,cards,'call',choices);
          if(!choice)break;
          if(!await placeUnit(choice.index,choice.slot,false,undefined,undefined,choice.dress))break;
        }
        for (const rule of customRules) {
          await resolveRegistered(rule);
        }
        await skillEvent('main',{side:'opponent'},undefined,resolved);
        return phase('battle');
      }
      while(true){
        const choices=MissionAI.attackChoices(battle,cards);
        const choice=MissionLearning.action(state,cards,'attack',choices);
        if(!choice)break;
        const {slot,target,boost}=choice;
        const guards=[]; // 能力解決後のパワー・盤面でガードを選ぶ。
        await resolveAttack(view=>battle.enemyAttack(slot,guards,target,chooseTrigger,view,boost));
        if(state.result)return finish();
        render();
      }
      return phase('end');
    }

    if(next==='battle' && !battle.attackers().length) return phase('end');
  }
  advance.onclick=()=>{
    if (onlineFight) return onlineFight.send({type:'advance'});
    const state = battle.state;
    if (state.phase === 'ride' && battle.hasRideOption()) MissionLearning.observe(state,cards,'ride','skip');
    if (state.phase === 'battle' && battle.attackers().length) MissionLearning.observe(state,cards,'attack','end');
    return phase({ride:'main',main:'battle',battle:'end'}[state.phase]);
  };
  rideButton.onclick=()=>openRideChoices(false);
  function openRideChoices(deckOnly){
    if (onlineFight) {
      const usable = onlineFight.rides().filter(entry => !deckOnly || entry.zone === 'ride');
      showCardChoices('ライドするカードを選択', usable.map(({zone, index}) => {
        const fromDeck = zone === 'ride';
        const id = (fromDeck ? battle.state.player.rideDeck : battle.state.player.hand)[index];
        const card = cards.get(id);
        return cardChoice(card, card?.name || 'ライド', () => {
          dialog.close();
          void onlineFight.send({type:'ride', zone, index});
        }, fromDeck ? 'ライドデッキ' : '手札');
      }));
      return;
    }
    const who=battle.state.player;
    function chooseCard(id, action, context){
      const card=cards.get(id);
      return cardChoice(card,card.name,action,context);
    }
    function gallery(title,items){
      showCardChoices(title,items,[button('閉じる',()=>dialog.close())]);
    }
    const choices=[];
    for(const fromDeck of deckOnly?[true]:[true,false]){
      (fromDeck?who.rideDeck:who.hand).forEach((id,index)=>{
        if(!battle.canRide(id,fromDeck,index)) return;
        choices.push(chooseCard(id,()=>{
          if(!fromDeck){dialog.close();showPlacementTargets(index,true);return;}
          const free=battle.skills.rideDiscardFree(who,id);
          const costs=who.hand.map((cost,i)=>chooseCard(cost,async()=>{
            dialog.close();
            if(await placeUnit(index,'vanguard',true,i)){
              if(battle.state.result) await finish();else await phase('main');
            }
          },'手札'));
          const finishRide=async()=>{dialog.close();if(await placeUnit(index,'vanguard',true)){if(battle.state.result)await finish();else await phase('main');}};
          if(free)showCardChoices('ライドコストを選択',costs,[button('手札を捨てずにライド',finishRide),button('閉じる',()=>dialog.close())]);
          else gallery('捨てる手札を1枚選んでライド',costs);
        },fromDeck?'ライドデッキ':'手札'));
      });
    }
    gallery(deckOnly?'ライドデッキからライドするカードを選択':'ライドするカードを選択',choices);
  }
  async function placeUnit(index, slot, fromDeck = false, discard, onPlaced, dress) {
    const side = battle.state.turn;
    const ride = slot === 'vanguard';
    const rideFrom = ride ? battle.state[side].field.vanguard : undefined;
    const overwritten=!ride && !dress?.sources.includes(slot) ? battle.state[side].field[slot] : null;
    const overwrittenIndex=battle.state[side].drop.length;
    const rearLeavePower=overwritten?battle.skills?.rearLeavePower(battle.state[side],slot):null;
    const enterFrom = dress?.type || (fromDeck ? 'rideDeck' : 'hand');
    const source = fromDeck
      ? field.querySelector('.hidden-pile[data-side="'+side+'"][data-zone="rideDeck"] img')
      : handCard(side,index);
    const start = source?.getBoundingClientRect();
    const previous = fieldUnit(side,slot);
    const ok = ride ? battle.ride(index, fromDeck, discard) : battle.call(index, slot, dress?.sources);
    if (!ok) return false;
    async function finishPlacement() {
      if (onPlaced) {
        onPlaced({side, slot, rideFrom,enterFrom});
        return true;
      }
      if (ride && battle.state.lastPersona) {
        const top = battle.state[side].deck[0];
        if (top) await animateTurnDraw(side, top);
        battle.drawForPersona();
        render();
      }
      if(ride && battle.state.rideDiscard?.side===side){
        const discardEvent=battle.state.rideDiscard;
        try{await skillEvent('rideDiscard',{side,slot:'rideDiscard',enterFrom:'hand'});const drop=battle.state[side].drop;const index=drop[discardEvent.index]===discardEvent.id?discardEvent.index:drop.lastIndexOf(discardEvent.id);if(index>=0)await skillEvent('otherDiscard',{side,discard:{id:discardEvent.id,index}});}
        finally{if(battle.state.rideDiscard===discardEvent)battle.state.rideDiscard=null;}
      }
      if (ride) await riddenAbilities(side);
      if (overwritten) {
        const wentToDrop = !isExternalCard(overwritten);
        const transition = {side,id:overwritten,index:wentToDrop ? overwrittenIndex : -1,from:slot,to:'drop',reason:'rule',rearLeavePower};
        if (rearLeavePower?.length) await skillEvent('rearLeft',{side,transition});
        if (wentToDrop) await skillEvent('retired',{side,transition});
        for (const owner of ['player','opponent']) await skillEvent('rearRetired',{side:owner,transition});
      }
      await entryAbilities(slot);
      await skillEvent('enter',{side,slot,rideFrom,enterFrom});
      await MissionSkillEvents.unitEntered(battle,{side,slot,id:battle.state[side].field[slot],rideFrom,enterFrom},skillEvent);
      return true;
    }
    if (fromDeck && battle.state.rideDiscard) {
      await moveToZone(battle.state.rideDiscard.id,handCard(side,discard),side,'drop');
    }
    render(undefined,undefined,overwritten ? {side,count:overwrittenIndex} : undefined);
    try {
      await animatePlacement(side,slot,start,fieldUnit(side,slot),previous,overwritten);
      if (ride) await animateBlangdmireField(battle.skills.blangdmireFieldSource());
    } finally {
      if (overwritten) refreshDropPile(side,battle.state[side].drop);
    }
    return finishPlacement();
  }

  async function moveCoveredRearToDrop(side, id, face, {inverted = false, rested = false} = {}) {
    if (!face) return;
    if (isExternalCard(id)) {
      await face.animate([{opacity:1},{opacity:0}],{duration:150,delay:105,fill:'forwards'}).finished;
      return;
    }
    const from = face.getBoundingClientRect();
    const drop = abilityPoint(side,'drop',undefined,id);
    const direction = inverted ? -1 : 1;
    const dx = (drop.x - from.left - from.width/2) * direction;
    const dy = (drop.y - from.top - from.height/2) * direction;
    const sideways = face.naturalWidth > face.naturalHeight;
    const turn = (rested ? -90 : 0) + (sideways ? 90 : 0);
    const scale = sideways ? Math.max(from.width,from.height) / Math.min(from.width,from.height) : 1;
    await face.animate([
      {translate:'0px 0px', rotate:'0deg', scale:1},
      {translate:dx+'px '+dy+'px', rotate:turn+'deg', scale}
    ], {duration:460, delay:105, easing:'ease-in-out', fill:'forwards'}).finished;
  }

  async function animatePlacement(side, slot, start, unit, previous, retired) {
    if (!unit || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ride = slot === 'vanguard';
    const arena = field.closest('.arena');
    const wasInert = arena.inert;
    if (arena.classList.contains('star-vader-field')) {
      field.querySelectorAll('.call-slot').forEach(target=>target.remove());
    }
    const face = unit.querySelector('.unit-face');
    const previousFace = previous?.querySelector('.unit-face');
    const rested = previous?.classList.contains('rested') ?? false;
    const under = ride && !start ? null : previousFace?.cloneNode() ?? (retired ? new Image() : null);
    if (under) {
      if (!previousFace) setCardImage(under,cards.get(retired)?.image);
      under.className = 'placement-under';
      under.classList.toggle('placement-rested',rested);
      under.alt = '';
      unit.append(under);
    }
    if (!start) {
      arena.inert = true;
      try {
        await Promise.all([playStarVaderPlacementLines(460), retired && moveCoveredRearToDrop(side,retired,under,{inverted:side==='opponent',rested})]);
      } finally {
        under?.remove();
        arena.inert = wasInert;
      }
      return;
    }
    const destination = face.getBoundingClientRect();
    const dx = start.left + start.width / 2 - destination.left - destination.width / 2;
    const dy = start.top + start.height / 2 - destination.top - destination.height / 2;
    const flyer = face.cloneNode();
    flyer.alt = '';
    Object.assign(flyer.style, {position:'fixed', pointerEvents:'none', zIndex:12, objectFit:'contain',
      left:destination.left+'px', top:destination.top+'px', width:destination.width+'px', height:destination.height+'px'});
    arena.append(flyer);
    arena.inert = true;
    unit.classList.add('placement-incoming');
    face.style.visibility = 'hidden';
    const facing = side === 'player' ? 0 : 180;
    const plain = isBlangdmireField();
    const ring = plain ? null : document.createElement('span');
    const impactDuration = ride ? 620 : 440;

    try {
      await flyer.animate([
        {transform:'translate('+dx+'px,'+dy+'px) rotate('+facing+'deg)'+(plain ? '' : ' scale(.74)')},
        ...(!plain ? [{transform:'translate('+dx*.35+'px,'+(dy*.35-destination.height*.28)+'px) rotate('+facing+'deg) scale(1.15)'}] : []),
        {transform:'rotate('+facing+'deg)'}
      ], {duration:580, easing:'ease-in-out'}).finished;
      flyer.remove();
      unit.classList.remove('placement-incoming');
      face.style.visibility = '';
      if (!retired) under?.remove();
      const lines = playStarVaderPlacementLines(impactDuration);
      if (ring) {
        ring.className = 'summon-ring' + (ride ? ' ride-ring' : '');
        const sparkCount = ride ? 12 : 8;
        for (let i = 0; i < sparkCount; i++) {
          const spark = document.createElement('i');
          spark.className = 'summon-spark';
          spark.style.setProperty('--angle', (360 * i / sparkCount) + 'deg');
          ring.append(spark);
        }
        ring.setAttribute('aria-hidden', 'true');
        unit.append(ring);
      }
      const impact = ring?.animate([
        {transform:'scale(.48) rotate(-35deg)', opacity:0},
        {transform:'scale(1.12) rotate(0deg)', opacity:1, offset:.32},
        {transform:'scale(1.48) rotate(45deg)', opacity:0}
      ], {duration:impactDuration, easing:'ease-out'}).finished;
      await Promise.all([impact,lines,retired && moveCoveredRearToDrop(side,retired,under,{inverted:side==='opponent',rested})]);
    } finally {
      flyer.remove();
      ring?.remove();
      under?.remove();
      unit.classList.remove('placement-incoming');
      face.style.visibility = '';
      arena.inert = wasInert;
    }
  }
  function mainCardAbilities(slot) {
    if (!battle || battle.state.result || battle.state.turn !== 'player' || battle.state.phase !== 'main') return [];
    if (onlineFight) return onlineFight.canAct ? onlineFight.abilities(slot) : [];
    if (abilityDemo || !(training || ready()) || skillBusy) return [];
    const parsed = battle.skills?.available('main',{side:'player',slot}) || [];
    const registered = customRules.flatMap(rule => {
      const sources = new Set(MissionAbilities.options(battle.state,cards,rule,undefined,battle.skills).map(choice=>choice.source));
      if (slot !== undefined) return sources.has(slot) ? [rule] : [];
      return [...sources].map(source=>({...rule,slot:source}));
    });
    return [...parsed,...registered];
  }
  function isActivatedAbility(rule) {
    return !rule.event || rule.event === 'main';
  }
  function markMainAbility(element, available) {
    element.classList.toggle('main-ability-ready',available);
    if (available) element.setAttribute('aria-description','起動能力を使えます');
    else element.removeAttribute('aria-description');
  }
  function refreshMainAbilityHighlights() {
    const slots = new Set(mainCardAbilities().filter(isActivatedAbility).map(rule=>rule.slot).filter(Boolean));
    for (const element of board.querySelectorAll('[data-ability-slot], [data-ability-zone]')) {
      const {abilitySlot, abilityZone} = element.dataset;
      const available = abilityZone ? [...slots].some(slot=>slot.startsWith(abilityZone+':')) : slots.has(abilitySlot);
      markMainAbility(element,available);
    }
  }
  function fieldOwnerLabel(side) {
    if (side === 'player') return '自分の盤面';
    if (side === 'opponent') return '相手の盤面';
    return '盤面';
  }

  function isFaceDownDamage(option) {
    return option.zone === 'damage' && battle.state[option.side || 'player'].damageDown.has(option.index);
  }

  function faceDownCaption(card) {
    return '裏向き・' + card.name;
  }

  function abilityChoiceItem(option, value) {
    const publicFaceDown = isFaceDownDamage(option) || (option.faceDown && (option.zone === 'order' || option.zone === 'damage'));
    const hidden = option.faceDown && !publicFaceDown && !option.inspectFaceDown;
    const card = hidden ? {image:backImage, name:'裏向きのカード'} : cards.get(option.id);
    const slotLabel = MissionAbilities.slots[option.slot];
    const position = option.zone === 'damage' && Number.isInteger(option.index) ? (option.index + 1) + '枚目' : '';
    const caption = publicFaceDown && card ? faceDownCaption(card) : '';
    const context = [option.context || position, caption].filter(Boolean).join('・');
    const label = caption ? context : option.label && option.label !== option.slot ? option.label : slotLabel || option.label;
    return {...option, value, card, label, context};
  }

  async function pickAbilityOption(title, text, items, cancelLabel = 'キャンセル',
    {groupByZone, signal, source, boardPreview = Boolean(source)} = {}) {
    if (signal?.aborted) return null;
    let selected = null;
    const display = {explicitChoice:true, source, boardPreview};
    const zoneNames = {...MissionAbilities.zones, soul:'ソウル', damage:'ダメージ'};
    const multipleSources = new Set(items.filter(item=>item.card && item.zone).map(item=>item.zone)).size > 1;
    const cancel = () => cancelLabel === null ? [] : [button(cancelLabel,()=>dialog.close())];
    function showItems(heading, visible, back) {
      const options = [], controls = [];
      for (const item of visible) {
        const select = () => {selected = item.value;dialog.close();};
        if (item.card) {
          const location = item.zone === 'field' ? [fieldOwnerLabel(item.side), MissionAbilities.slots[item.slot]].filter(Boolean).join('・') :
            item.zone === 'hand' || multipleSources ? zoneNames[item.zone] : '';
          const context = [item.context || location, item.disabled && '選択不可'].filter(Boolean).join('・');
          const choice=cardChoice(item.card,item.label,select,context);choice.disabled=!!item.disabled;options.push(choice);
        } else {
          const control=button(item.label,select);control.disabled=!!item.disabled;controls.push(control);
        }
      }
      if (back) controls.push(button('バインド元を選び直す',back));
      controls.push(...cancel());
      if (options.length) showCardChoices(heading,options,controls,display);
      else show(heading,text,null,controls,display);
      if (!options.length) controls.find(control=>!control.disabled)?.focus();
    }
    const sources = groupByZone ? ['hand','drop','soul'].flatMap(zone => {
      const available = items.filter(item => item.zone === zone && !item.disabled);
      return available.length ? [{zone,available}] : [];
    }) : [];
    function chooseSource() {
      const controls = sources.map(({zone,available}) => button(zoneNames[zone]+'から',
        () => showItems(title+'（'+zoneNames[zone]+'）',available,chooseSource)));
      show(title,'バインドするカードの場所を選んでください。',null,[...controls,...cancel()],display);
      controls[0]?.focus();
    }
    if (sources.length > 1) chooseSource();
    else showItems(title,items);
    await waitForDetailClose(signal);
    return signal?.aborted ? null : selected;
  }

  async function pickStrideCost(title, options, {minimum,maxCards}, source, signal) {
    if (signal?.aborted) return [];
    const selected = new Set();
    const meter = document.createElement('section');
    meter.className = 'stride-cost-meter';
    meter.setAttribute('role','status');
    const total = document.createElement('strong');
    const warning = document.createElement('p');
    meter.append(total,warning);
    const confirm = button('コストを確定',()=>dialog.close());
    const cancel = button('超越しない',()=>{selected.clear();dialog.close();});
    function updateTotal() {
      const grade = [...selected].reduce((sum,option)=>sum+option.strideGrade,0);
      total.textContent = 'グレード合計 ' + grade + '/' + minimum;
      warning.hidden = grade <= minimum;
      warning.textContent = 'グレード合計が' + minimum + 'を超えています。選んだカードをすべて捨てます。';
      confirm.disabled = grade < minimum;
    }
    const choices = options.map(option=>{
      const card = cards.get(option.id);
      const caption = (Number(card?.grade) === option.strideGrade ? 'グレード' : '超越コストでグレード') + option.strideGrade;
      const choice = cardChoice(card,card?.name || option.label,()=>{
        if (selected.has(option)) selected.delete(option);
        else {
          if (maxCards === 1) {
            selected.clear();
            for (const previous of choices) previous.setAttribute('aria-pressed','false');
          }
          selected.add(option);
        }
        choice.setAttribute('aria-pressed',String(selected.has(option)));
        updateTotal();
      },caption);
      choice.setAttribute('aria-pressed','false');
      return choice;
    });
    showCardChoices(title,choices,[confirm,cancel],{explicitChoice:true,source,boardPreview:true});
    actions.insertBefore(meter,actions.querySelector('.card-options'));
    updateTotal();
    await waitForDetailClose(signal);
    return signal?.aborted ? [] : [...selected];
  }

  function renderJankenHands(result, you) {
    const comparison = document.createElement('div');
    comparison.className = 'janken-comparison';
    for (const seat of [you, 1 - you]) {
      const chosen = FreeFightJanken.hands.find(hand => hand.value === result.hands[seat]);
      const panel = document.createElement('div');
      panel.className = 'janken-panel';
      panel.classList.toggle('janken-winner', result.winner === seat);
      const name = document.createElement('strong');
      name.textContent = seat === you ? 'あなた' : '相手';
      const icon = document.createElement('span');
      icon.className = 'janken-hand';
      icon.setAttribute('role', 'img');
      icon.setAttribute('aria-label', chosen.label);
      icon.textContent = chosen.icon;
      panel.append(name, icon);
      comparison.append(panel);
    }
    return comparison;
  }

  async function pickJankenChoice(heading, text, choices, {result, you = 0, signal, onLeave} = {}) {
    if (signal?.aborted) return null;
    const picker = document.createElement('dialog');
    picker.className = 'janken-dialog';
    picker.setAttribute('aria-label', heading);
    const title = document.createElement('h2'), explanation = document.createElement('p');
    title.textContent = heading;
    explanation.textContent = text;
    picker.append(title, explanation);
    if (result) picker.append(renderJankenHands(result, you));
    let selected = null;
    const options = document.createElement('div');
    options.className = 'janken-options';
    for (const {label, value, icon} of choices) {
      const option = button(icon || label, () => { selected = value; picker.close(); });
      if (icon) {
        option.className = 'janken-hand';
        option.setAttribute('aria-label', label);
      }
      options.append(option);
    }
    if (onLeave) options.append(button('ルームから退出', onLeave));
    if (options.childElementCount) picker.append(options);
    picker.addEventListener('cancel', event => event.preventDefault());
    const close = () => picker.close();
    signal?.addEventListener('abort', close, {once:true});
    document.body.append(picker);
    try {
      picker.showModal();
      await new Promise(resolve => picker.addEventListener('close', resolve, {once:true}));
      return signal?.aborted ? null : selected;
    } finally {
      signal?.removeEventListener('abort', close);
      picker.remove();
    }
  }

  const jankenMessage = result => result ? 'あいこです。もう一度手を選んでください。' :
    '出す手を選んでください。勝った側が先攻・後攻を選べます。';
  const jankenWinMessage = (winner, you) => winner === you ? 'あなたの勝ちです。先攻・後攻を選んでください。' :
    '相手の勝ちです。先攻・後攻の選択を待っています。';
  const jankenOrderMessage = (first, you) => first === you ? 'あなたが先攻、相手が後攻です。' : '相手が先攻、あなたが後攻です。';

  async function npcJanken() {
    const {hands, orders, firstSeat} = FreeFightJanken;
    let result;
    while (true) {
      const hand = await pickJankenChoice('じゃんけん', jankenMessage(result), hands, {result});
      const enemy = hands[Math.floor(Math.random() * hands.length)].value;
      result = {hands:[hand, enemy], winner:FreeFightJanken.winner(hand, enemy)};
      if (result.winner === null) continue;
      const order = result.winner === 0
        ? await pickJankenChoice('じゃんけんの結果', jankenWinMessage(0, 0), orders, {result})
        : orders[Math.floor(Math.random() * orders.length)].value;
      const first = firstSeat(result.winner, order);
      await pickJankenChoice('先攻・後攻が決まりました', jankenOrderMessage(first, 0), [{label:'手札を引く', value:true}], {result});
      return first;
    }
  }
  async function pickFieldUnit(prompt, side, candidates, {skipLabel, required = false, signal, source} = {}) {
    const previousFocus = document.activeElement;
    const picker = document.createElement('dialog');
    picker.className = 'ability-target-picker card-target-picker';
    picker.setAttribute('aria-label', prompt);
    const controls = document.createElement('div');
    const origin = abilitySource(source, {step:prompt});
    const instruction = origin || document.createTextNode(prompt);
    controls.classList.toggle('ability-guide', Boolean(origin));
    controls.append(instruction);
    picker.append(controls);
    board.append(picker);
    const targets = [];
    let selected;
    const abort=()=>picker.close();
    function positionTargets() {
      for (const [face, hit] of targets) {
        const rect = face.getBoundingClientRect();
        Object.assign(hit.style, {left:rect.left+'px', top:rect.top+'px', width:rect.width+'px', height:rect.height+'px'});
      }
    }
    try {
      for (const candidate of candidates) {
        if (candidate.skip) continue;
        const targetSide = candidate.side || side;
        const unit = candidate.element || fieldUnit(targetSide, candidate.slot);
        if (!unit) continue;
        const card = cards.get(candidate.id);
        const slotLabel = MissionAbilities.slots[candidate.slot];
        const owner = slotLabel && fieldOwnerLabel(targetSide);
        const label = candidate.label && candidate.label !== slotLabel ? candidate.label : card?.name;
        const hit = button('', () => {selected = candidate; picker.close();});
        hit.className = 'ability-target-hit';
        hit.setAttribute('aria-label', [owner, slotLabel, label].filter(Boolean).join('、'));
        if (owner) {
          const caption = document.createElement('span');
          caption.className = 'field-target-owner';
          caption.textContent = owner;
          hit.append(caption);
        }
        const face = unit.querySelector('.unit-face') || unit;
        picker.append(hit);
        targets.push([face, hit]);
      }
      const skip = candidates.find(candidate => candidate.skip);
      if (skip) controls.append(button(skipLabel || '使わない', () => {selected = skip; picker.close();}));
      else if (!required) controls.append(button(skipLabel || 'キャンセル', () => picker.close()));
      picker.addEventListener('cancel',event=>event.preventDefault());
      window.addEventListener('resize', positionTargets);
      window.addEventListener('scroll', positionTargets, true);
      if (signal?.aborted) return;
      picker.showModal();
      signal?.addEventListener('abort',abort,{once:true});
      positionTargets();
      targets[0]?.[1].focus();
      await new Promise(resolve => picker.addEventListener('close',resolve,{once:true}));
      return selected;
    } finally {
      window.removeEventListener('resize',positionTargets);
      window.removeEventListener('scroll',positionTargets,true);
      signal?.removeEventListener('abort',abort);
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
      return {key:id,value:index,prior:-Math.min(1,value),...(kind==='rideCost'?{strategy:MissionAI.discardScore(who,cards,id,battle.state.abilities!==false)}:{})};
    }));
  }
  async function resolveRegistered(rule,entered,aiChain=[],sourceSlot) {
    const state=battle.state,own=state[state.turn],human=state.turn==='player';
    let choices=MissionAbilities.options(state,cards,rule,entered,battle.skills);
    if(sourceSlot)choices=choices.filter(choice=>choice.source===sourceSlot);
    if(!choices.length)return;
    const origin = {id:rule.cardId, text:MissionAbilities.labels[rule.kind]};
    if(human && entered && (!choices.some(choice=>!choice.skip) ||
      !await confirmCardAction(cards.get(rule.cardId),'能力を使う','使わない',origin.text,true)))return;
    const select=(title,items)=>pickAbilityOption(title,'',items,'キャンセル',{source:origin});
    const sources=[...new Set(choices.map(c=>c.source))];
    let npcChoice;
    if(!human){
      const options=choices.map(choice=>{
        const card=cards.get(choice.id);
        const empty=choice.slot && !own.field[choice.slot];
        const beneficial=['retire','bind','lock'].includes(rule.kind)?rule.target==='enemy':true;
        const prior=choice.skip?0:(beneficial?0.4:-0.4)+(empty?0.15:0)+(Number(card?.power)||0)/100000-(rule.cb?0.2:0);
        if (rule.kind==='call') return {key:rule.id+'|'+(choice.skip?'skip':choice.source+'|'+choice.id+'|'+choice.slot),value:choice,prior:0,
          strategy:choice.skip ? .25 : MissionAI.effectCallScore(battle,cards,choice.id,choice.slot,rule.from)};
        return {key:rule.id+'|'+(choice.skip?'skip':choice.source+'|'+choice.id+'|'+choice.slot),value:choice,prior};
      });
      if(rule.trigger!=='enter')options.push({key:rule.id+'|decline',value:null,prior:0});
      npcChoice=MissionLearning.action(state,cards,'ability',options);
      if(!npcChoice)return;
    }
    let source=human?sources[0]:npcChoice.source;
    if(human && sources.length>1){
      const unit=await pickFieldUnit('能力を使うユニットを選択','player',sources.map(slot=>({slot,id:own.field[slot]})),
        {source:origin});
      if(!unit)return;
      source=unit.slot;
    }
    choices=choices.filter(c=>c.source===source);
    if(!choices.length)return;
    const targets=[...new Map(choices.map(c=>[c.skip?'skip':c.index??c.slot,c])).values()];
    let choice;
    if(human && ['retire','bind','lock'].includes(rule.kind)){
      const skipLabel=targets.some(target=>target.skip)?'0枚を選んで解決':undefined;
      choice=await pickFieldUnit('能力の対象を選択',rule.target==='enemy'?'opponent':'player',targets,{skipLabel,source:origin});
    } else choice=human?await select(entered?'登場時能力：対象を選択':'対象を選択',targets.map(c=>({value:c,card:cards.get(c.id),label:c.skip?'0枚を選んで解決':cards.get(c.id).name+'（'+(c.index==null?MissionAbilities.slots[c.slot]:MissionAbilities.zones[rule.from]+' '+(c.index+1)+'枚目')+'）'}))):npcChoice;
    if(!choice)return;
    if(human && !choice.skip && rule.kind==='call'){
      const destinations=choices.filter(c=>!c.skip&&c.index===choice.index).map(c=>({...c,side:state.turn}));
      choice=await pickCallCircle(destinations,{callId:rule.from === 'hand' ? undefined : choice.id,source:origin});
      if(!choice)return;
    }
    let cost;
    if(rule.cb && !choice.skip){
      const faceUp=own.damage.map((id,i)=>({label:(i+1)+'枚目 '+cards.get(id).name,value:i})).filter(v=>!own.damageDown.has(v.value));
      cost=human?await select('CB①：裏向きにするダメージを選択',faceUp):chooseNpcCost('abilityCost',faceUp.map(item=>({id:own.damage[item.value],index:item.value})));
      if(cost==null)return;
    }
    const rideFrom=rule.kind==='ride'?own.field.vanguard:undefined;
    const motions=[];
    if(!choice.skip&&['ride','call','set'].includes(rule.kind)){
      const to=rule.kind==='set'?'order':choice.slot;
      if(own.field[to])motions.push({side:state.turn,id:own.field[to],from:to,to:rule.kind==='ride'?'soul':'drop',
        pileIndex:rule.kind==='call'?own.drop.length:undefined,reason:'rule'});
      motions.push({side:state.turn,id:choice.id,from:rule.from,index:choice.index,to,summon:rule.kind!=='set',
        orderIndex:to==='order'?own.order.length:undefined});
      if(rule.from==='deck')motions.push({side:state.turn,shuffle:true});
    }
    if(!MissionAbilities.apply(state,cards,rule,choice,entered,cost,battle.skills,motions))return;
    if(!choice.skip&&rule.kind==='call')battle.skills?.recordAbilityCall(own,choice.slot,rule.cardId,choice.source==='vanguard');
    try {
      if (!choice.skip) {
        const selectedCard=cards.get(choice.id)?.name;
        const costText=rule.cb?'【コスト】[【カウンターブラスト】(1)]することで、':'';
        const origin=MissionAbilities.movement(rule.kind)?'あなたの'+MissionAbilities.zones[rule.from]+'から':(rule.target==='enemy'?'相手の':'あなたの')+'リアガードから';
        const action={call:'(R)にコールする',ride:'(V)にライドする',set:'オーダーゾーンに置く',retire:'退却させる',bind:'バインドする',lock:'呪縛する'}[rule.kind];
        const effectText=action?costText+origin+'「'+selectedCard+'」を1枚選び、'+action+'。':MissionAbilities.labels[rule.kind];
        await withSkillPresentation({side:state.turn,id:rule.cardId,slot:source,event:rule.trigger==='enter'?'enter':'main',effectText},
          () => animateSkillMotions(motions));
      } else await animateSkillMotions(motions);
    }
    finally { await renderSkillResult(); }
    if(!choice.skip && rule.kind==='ride') await riddenAbilities(state.turn);
    if(!choice.skip && ['ride','call'].includes(rule.kind)) {
      await entryAbilities(choice.slot,[...aiChain,rule.id]);
      if(own.field[choice.slot]===choice.id){
        const context={side:state.turn,slot:choice.slot,rideFrom,enterFrom:rule.from};
        await skillEvent('enter',context);
        await MissionSkillEvents.unitEntered(battle,{...context,id:choice.id},skillEvent);
      }
    }
  }
  async function riddenAbilities(side) {
    const {state} = battle;
    const ridden = state.ridden;
    if (ridden?.side !== side) return;
    try {
      await skillEvent('ridden', {side, slot: 'vanguard'});
    } finally {
      if (state.ridden === ridden) state.ridden = null;
    }
  }
  async function entryAbilities(slot,aiChain=[]) {
    const state=battle.state,id=state[state.turn].field[slot];
    for(const rule of customRules){
      if(rule.trigger!=='enter'||rule.cardId!==id||state[state.turn].field[slot]!==id)continue;
      if(state.turn==='opponent' && aiChain.includes(rule.id))continue;
      await resolveRegistered(rule,slot,aiChain);
    }
  }
  async function pickCallCircle(options, {title = 'コール先のサークルを選択', signal, cancelLabel = 'キャンセル', callId, source} = {}) {
    const picker=document.createElement('dialog');picker.className='ability-target-picker';picker.setAttribute('aria-label',title);
    const guide=document.createElement('div');
    const instructions=document.createElement('section');
    instructions.className='call-card-preview';
    const step = title + '（光っているサークル）';
    const origin = abilitySource(source, {step});
    const card=cards.get(callId);
    if (card) {
      guide.classList.add('call-preview');
      const image=new Image();
      setCardImage(image,card.image);
      image.alt='';
      const name=document.createElement('strong');
      name.textContent=(origin ? 'コールするカード　' : '') + card.name;
      instructions.append(image,name);
    }
    if (origin) {
      guide.classList.add('ability-guide');
      guide.append(origin);
    } else instructions.append(document.createTextNode(step));
    if (card || !origin) guide.append(instructions);
    picker.append(guide);
    let selected=null;
    if (cancelLabel) guide.append(button(cancelLabel,()=>picker.close()));
    picker.addEventListener('cancel', event => event.preventDefault());
    const targets=options.map(option=>{const target=button('',()=>{selected=option;picker.close();});target.className='call-slot ability-target-hit';target.style.borderRadius='50%';target.style.transform='translate(-50%,-50%)';target.setAttribute('aria-label',MissionAbilities.slots[option.slot]+'を選択');picker.append(target);return {option,target};});
    const layout=()=>{
      const rect=field.getBoundingClientRect(), size=rect.width*matWidth/matLayout.width*.116;
      for(const {option,target} of targets){
        const point=abilityPoint(option.side||'player',option.slot);
        Object.assign(target.style,{left:point.x+'px',top:point.y+'px',width:size+'px',height:size+'px'});
      }
    };
    board.append(picker);window.addEventListener('resize',layout);window.addEventListener('scroll',layout,true);
    const abort=()=>picker.close();
    try{if(signal?.aborted)return null;picker.showModal();signal?.addEventListener('abort',abort,{once:true});layout();targets[0]?.target.focus();await new Promise(resolve=>picker.addEventListener('close',resolve,{once:true}));return selected;}
    finally{signal?.removeEventListener('abort',abort);picker.remove();window.removeEventListener('resize',layout);window.removeEventListener('scroll',layout,true);}
  }
  const orderPositions = {
    center:[14.15,58.8], moonStack:[4.65,58.8], gaugeOrder:[16.87,58.8],
    gaugeStack:[9.18,58.8], additional:[24.2,58.8], besideGZone:[-1.2,58.8], gaugeBesideGZone:[2.4,42.5],
    gFaceUp:[8.8,58.8], gFaceDown:[17.1,58.8]
  };
  const hasGZone = who => Boolean(who.gDeck?.length || who.heart);
  const gaugeStackPosition = who => hasGZone(who) ? orderPositions.gaugeBesideGZone : orderPositions.gaugeStack;
  const gaugeOrderNames = new Map([
    ['時辰儀・宿命之翼','時刻印ゲージ'], ['SYSTEM CODEX-ceed','自己改修ゲージ']
  ]);
  const magicLaneOrderNames = new Set(['回復魔法 エクスルーナス','促進魔法 ヴォクストール','強化魔法 スタルキング']);
  // すでに配置を決めているカードと同名の再録は、新しい振り分けの対象にしない。
  const existingOrderPositions = new Set([
    '月の門', ...gaugeOrderNames.keys(), ...magicLaneOrderNames,
    'リグレイン生命創成研究所', '清逸なる高貴の庭園', '銀河永久監獄 ギャラクトラズ',
    '超銀河基地"A.E.G.I.S."', '超銀河基地"A.I.A.S."'
  ]);
  const isMagicLaneOrder = card => magicLaneOrderNames.has(card?.name) && VGCardMetadata.isMagicOrder(card);
  const orderName = entry => entry.faceDown ? '' : cards.get(entry.cardId)?.name;
  function newSetOrderPosition(card) {
    if (!card || existingOrderPositions.has(card.name) || isMagicBarrier(card)) return null;
    const {cardType} = VGCardMetadata.normalizeOrderSubtype(card);
    if (cardType !== 'セットオーダー' && cardType !== 'トークンセットオーダー') return null;
    const effect = (card.effect || '').normalize('NFKC').replace(/\s+/gu,'');
    if (/ゲージを持てる|(?:基地にスカウト|監獄に収容|庭園にエンゲージ)(?:する|し)/u.test(effect) ||
        /(?:ゲージ(?:に|として)|この(?:カード|セットオーダー)の[上下]に|この(?:カード|セットオーダー)に重ねて|オーダーゾーンに[^、。]{1,24}として)[^、。]{0,16}置[くき]/u.test(effect) ||
        /(?:から[^。]{0,35}(?:枚|カード)[^。]{0,35}(?:選び|選んで)|選んだ(?:カード|残り))[^。]{0,32}オーダーゾーンに[^、。]{0,16}置[くき]/u.test(effect)) return 'gaugeOrder';
    if (/この(?:カード|セットオーダー)を(?:【レスト】|レスト)(?:させ|し|する)/u.test(effect)) return 'center';
    return null;
  }
  function gaugeOrderName(orders) {
    const known = orders.map(orderName).find(name => gaugeOrderNames.has(name));
    if (known) return known;
    const matching = orders.find(order => !order.faceDown && newSetOrderPosition(cards.get(order.cardId)) === 'gaugeOrder');
    return matching && orderName(matching);
  }
  const isMoonUnit = card => card?.name?.includes('幻真獣') && /ユニット/.test(card.cardType);
  function orderPosition(side, [left, top]) {
    return side === 'player' ? [left, top] : [100 - left, 100 - top];
  }
  function matLeft(percent) {
    if (matLayout.width === matWidth) return percent;
    const x = percent * matWidth / 100;
    // 装備列は中央のサークルと左右のリアガード列の間に挿入する。
    const offset = x < matWidth * .42 ? 0 : x > matWidth * .58 ? matLayout.left + matLayout.right : matLayout.left;
    return (x + offset) / matLayout.width * 100;
  }
  function placeOnMat(element, [left, top]) {
    element.dataset.matLeft = left;
    element.style.left = matLeft(left) + '%';
    element.style.top = top + '%';
  }
  function placeOrderPile(pile, position) {
    placeOnMat(pile,orderPosition(pile.dataset.side,position));
  }
  function damageCardOffset(index) {
    return 20 + index * 10.9;
  }
  function damagePosition(direction, index) {
    const offset = index === undefined ? 0 : .25 * (damageCardOffset(index) - 50);
    return {left:50 - direction * 35.85, top:50 + direction * (35.6 + offset)};
  }
  function fieldCardSize(rect) {
    const style = getComputedStyle(field);
    return {
      width:rect.width * parseFloat(style.getPropertyValue('--field-card-width')) / 100,
      height:rect.height * parseFloat(style.getPropertyValue('--field-card-height')) / 100
    };
  }
  function abilityPoint(side,zone,index,id) {
    const rect=field.getBoundingClientRect(),d=side==='player'?1:-1;
    if (zone === 'external') {
      const bounds = board.getBoundingClientRect();
      const edge = d === 1 ? Math.min(bounds.bottom,innerHeight) : Math.max(bounds.top,0);
      return {x:rect.left+rect.width/2, y:edge+d*rect.height*.1};
    }
    if (zone === 'crest') {
      const energy = cards.get(id)?.name === 'エネルギージェネレーター';
      const lane = board.querySelector('.crest-lane[data-side="'+side+'"]');
      const bounds = lane?.querySelector(energy ? '.energy-generator' : '.fighter-crest')?.getBoundingClientRect();
      if (bounds) return {x:bounds.left+bounds.width/2, y:bounds.top+bounds.height/2};
      const frame = (lane || board).getBoundingClientRect();
      return {x:frame.left+frame.width*(energy ? .73 : .22),y:frame.top+frame.height/2};
    }
    if(zone==='arms'){
      const {left,top}=armPosition(side,index);
      return {x:rect.left+rect.width*left/100,y:rect.top+rect.height*top/100};
    }
    if(zone==='hand'){const card=handCard(side,index??0);if(card){const r=card.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};}return {x:rect.left+rect.width/2,y:rect.top+rect.height*(side==='player'?.99:.01)};}
    const who = battle.state[side], orders = who.order;
    let position;
    if (zone === 'order') {
      const img = Number.isInteger(index) ? orderImage(side,index) : null;
      if (img && (!id || img.dataset.cardId === id)) {
        const r = img.getBoundingClientRect();
        return {x:r.left+r.width/2,y:r.top+r.height/2};
      }
      const relocated = field.querySelector('.g-zone-orders[data-side="'+side+'"]');
      const orderIndex = index ?? orders.findLastIndex(order => order.cardId === id);
      const card = cards.get(id);
      if (relocated?.dataset.orderIndices?.split(',').includes(String(orderIndex))) position = orderPositions.besideGZone;
      else if (gaugeOrderNames.has(card?.name)) position = orderPositions.gaugeOrder;
      else if (isMoonUnit(card) && orders.some(order => orderName(order) === '月の門')) position = orderPositions.moonStack;
      else position = orderPositions[newSetOrderPosition(card) || 'center'];
    }
    if (zone === 'damage') {
      const {left, top} = damagePosition(d,index);
      return {x:rect.left+rect.width*matLeft(left)/100,y:rect.top+rect.height*top/100};
    }
    if (zone === 'gDeck') position = orderPositions.gFaceDown;
    if (zone === 'gDeckFaceUp') position = orderPositions.gFaceUp;
    if (zone === 'gauge' && gaugeOrderName(orders)) position = gaugeStackPosition(who);
    if(zone==='prison')return abilityPoint(side,'order',orders.findIndex(order=>orderName(order)==='銀河永久監獄 ギャラクトラズ'));
    if(zone==='scout')return abilityPoint(side,'order',orders.findIndex(order=>{
      const card=cards.get(order.cardId);
      return card&&VGCardMetadata.normalizeOrderSubtype(card).orderSubtype?.split('/').includes('基地');
    }));
    if (position) {
      const [left, top] = orderPosition(side, position);
      return {x:rect.left+rect.width*matLeft(left)/100,y:rect.top+rect.height*top/100};
    }
    if(zone==='soul')zone='vanguard';
    if(positions[zone]){
      const [left,top]=circlePosition(side,zone);
      return {x:rect.left+rect.width*matLeft(left)/100,y:rect.top+rect.height*top/100};
    }
    const offsets={deck:[30.9,19.1],rideDeck:[40.85,19.1],drop:[30.9,37.5],gauge:[20,37.5],bind:[40.85,37.5],removed:[50.8,19.1],guardian:[0,-4]};
    const [x,y]=offsets[zone]||offsets.drop;return {x:rect.left+rect.width*matLeft(50+d*x)/100,y:rect.top+rect.height*(.5+d*y/100)};
  }
  function armDirection(side,armSide) {
    return (side==='player'?1:-1) * (armSide==='left'?1:-1);
  }
  function updateArmLayout(equipment) {
    const directions = equipment.map(({side,armSide})=>armDirection(side,armSide));
    const left=directions.includes(-1)?armLaneWidth:0, right=directions.includes(1)?armLaneWidth:0;
    if (left===matLayout.left && right===matLayout.right) return;
    const width = matWidth + left + right;
    matLayout = {left,right,width};
    const scale = matWidth / width;
    field.toggleAttribute('data-arm-layout',left+right>0);
    field.style.setProperty('--mat-width',width);
    field.style.setProperty('--mat-width-scale',scale);
    field.style.setProperty('--mat-left-lane',left/width*100+'%');
    field.style.setProperty('--mat-arm-lanes',(left+right)/width*100+'%');
    field.style.setProperty('--mat-center',matLeft(50)+'%');
    field.style.setProperty('--mat-order-left',matLeft(14.15)+'%');
    field.style.setProperty('--mat-order-right',matLeft(85.85)+'%');
    field.style.setProperty('--field-card-width',7.68*scale+'%');
    for (const element of field.querySelectorAll('[data-mat-left]')) element.style.left=matLeft(Number(element.dataset.matLeft))+'%';
    for (const card of field.querySelectorAll('.arm-card')) positionArm(card);
    const arrow = field.querySelector('.attack-arrow');
    if (arrow) drawAttackArrow(arrow.dataset.side,arrow.dataset.from,arrow.dataset.targets.split(','));
  }
  function armPosition(side,armSide){
    return {left:matLeft(50)+armDirection(side,armSide)*armLaneWidth/matLayout.width*100,
      top:circlePosition(side,'vanguard')[1]};
  }
  function positionArm(card) {
    const {left,top}=armPosition(card.dataset.side,card.dataset.armSide);
    card.style.left=left+'%';card.style.top=top+'%';
  }
  function armCard(side,armSide) {
    return field.querySelector('.arm-card[data-side="'+side+'"][data-arm-side="'+armSide+'"]');
  }
  function renderArm(side,armSide,id) {
    const card=cards.get(id);
    if (!card) return;
    armCard(side,armSide)?.remove();
    const slot = 'arms:'+armSide;
    const pile=button('',()=>{
      const rules = side === 'player' ? mainCardAbilities(slot) : [];
      return rules.length ? activateMainCard(card,slot,rules) : details(card);
    });
    pile.className='board-pile arm-card';
    Object.assign(pile.dataset,{side,armSide,cardId:id});
    if (side === 'player') pile.dataset.abilitySlot = slot;
    pile.setAttribute('aria-label',card.name+'（'+(armSide==='left'?'左神装備':'右神装備')+'）');
    pile.style.setProperty('--facing',side==='player'?'0deg':'180deg');
    positionArm(pile);
    const image=new Image();setCardImage(image,card.image);image.alt='';
    pile.append(image);field.append(pile);
  }
  function fieldUnit(side, slot) {
    return field.querySelector('[data-unit-side="'+side+'"][data-unit-slot="'+slot+'"]');
  }
  function circlePosition(side,slot) {
    const [x,y] = positions[slot];
    const direction = side === 'player' ? 1 : -1;
    return [50+direction*(x-480)/matWidth*100,50+direction*(y-45)/matHeight*100];
  }
  function circleCenter(side, slot) {
    const [left,top]=circlePosition(side,slot);
    return {left:matLeft(left)+'%',top:top+'%'};
  }
  function playStarVaderPlacementLines(duration) {
    if (isBlangdmireField() || !board.classList.contains('star-vader-field')) return;
    const lines = document.createElement('span');
    lines.className = 'star-vader-placement-lines';
    lines.setAttribute('aria-hidden','true');
    field.querySelector('.star-vader-placement-lines')?.remove();
    blangdmireMat.after(lines);
    return lines.animate([
      {opacity:.9}, {opacity:.9, offset:.35}, {opacity:0}
    ], {duration, fill:'both'}).finished.catch(()=>{}).finally(()=>lines.remove());
  }
  function placePresentationUnit(side, slot, id, dressCards = []) {
    const card = cards.get(id);
    const unit = document.createElement('div');
    unit.className = side === 'player' ? 'unit' : 'unit opponent-unit';
    unit.dataset.unitSide = side;
    unit.dataset.unitSlot = slot;
    unit.dataset.cardId = id;
    placeOnMat(unit,circlePosition(side,slot));
    const image = new Image();
    image.className = 'unit-face';
    setCardImage(image, card.image);
    image.alt = card.name;
    const power = document.createElement('span'), critical = document.createElement('span');
    power.className = 'power';
    critical.className = 'critical-badge';
    power.hidden = critical.hidden = true;
    unit.append(image, power, critical);
    appendUnderCards(unit, dressCards.map(id => cards.get(id)));
    fieldUnit(side,slot)?.remove();
    field.append(unit);
    return unit;
  }
  function skillSourceImage(rule) {
    const {side,slot,id,sourceZone,sourceIndex,normalIndex,orderIndex}=rule;
    if (slot === 'crest' || slot === 'ahshaCrest') {
      const lane = board.querySelector('.crest-lane[data-side="'+side+'"]');
      return [...(lane?.querySelectorAll('button') || [])].find(element=>element.dataset.cardId===id)?.querySelector('img');
    }
    if(slot==='heart')return fieldUnit(side,'vanguard')?.querySelector('.unit-face');
    if (orderIndex!=null) return orderImage(side,orderIndex);
    if (sourceZone==='hand') {
      const handSource=handCard(side,normalIndex??sourceIndex);
      return handSource?.querySelector('img') || handSource;
    }
    if (sourceZone==='drop'||sourceZone==='damage') {
      return field.querySelector('.board-pile.'+sourceZone+'[data-side="'+side+'"] img[data-pile-index="'+(sourceIndex??normalIndex)+'"]');
    }
    if (sourceZone==='guardian') {
      return field.querySelector('.guardian-play[data-side="'+side+'"] img[data-guardian-index="'+sourceIndex+'"]');
    }
    if (sourceZone==='arms') return armCard(side,slot.split(':')[1])?.querySelector('img');
    if (positions[slot]) {
      const unit=fieldUnit(side,slot);
      if (unit?.dataset.cardId===id) return unit.querySelector('.unit-face');
    }
    return null;
  }
  async function presentSkillActivation(rule) {
    if (rule.side !== 'opponent') return;
    const card=cards.get(rule.id);
    if (!card) return;
    if (isBlangdmireField()) {
      document.querySelector('#battleStatus').textContent = card.name + 'の能力が発動';
      return;
    }
    const special=rule.divine||rule.program?.divine?'ディヴァインスキル':rule.phantom||rule.program?.phantom||rule.text?.startsWith('【ファントムスキル】')?'ファントムスキル':'';
    const phantom=special==='ファントムスキル';
    const timing={main:'メインフェイズ',attack:'アタック時',unitAttack:'ユニットのアタック時',attacked:'アタックされた時',boost:'ブースト時',enter:'登場時',ridden:'ライドされた時',rideDiscard:'ライドコスト',handDiscard:'手札から捨てられた時',guardianEnter:'ガーディアン登場時',battleStart:'バトルフェイズ開始時',battleEnd:'バトル終了時',vanguardBattleEnd:'ヴァンガードのバトル終了時',boostEnd:'ブーストしたバトル終了時',turnEnd:'ターン終了時'}[rule.event];
    const kind=special || (rule.event==='normalOrder'||rule.event==='blitz'?'オーダー':rule.event==='main'?'起動能力':'自動能力');
    const banner=document.createElement('dialog');
    banner.className='skill-activation';banner.dataset.side=rule.side;
    if (phantom) banner.classList.add('phantom-skill');
    else if (special) banner.classList.add('special-skill');
    banner.setAttribute('aria-labelledby','skill-activation-name');
    const close=button('×',()=>banner.close());close.className='skill-close';close.setAttribute('aria-label','閉じてファイトを続ける');
    const art=new Image();setCardImage(art, card.image);art.alt=card.name;
    const text=document.createElement('div');text.className='skill-activation-content';
    const heading=document.createElement('small');heading.textContent='相手の'+kind+' 発動';
    const name=document.createElement('h2');name.id='skill-activation-name';name.textContent=card.name;
    text.append(heading,name);
    if (timing) {const detail=document.createElement('span');detail.className='skill-timing';detail.textContent=timing;text.append(detail);}
    const effect=document.createElement('p');effect.className='skill-effect';effect.tabIndex=0;
    effect.textContent=abilityText(rule,card)||'能力を発動する。';
    text.append(effect);
    banner.classList.add('can-preview-board');
    banner.append(close,art,text,boardPreviewToggle(banner,close));document.body.append(banner);
    const source=skillSourceImage(rule),wasInert=board.inert;
    source?.classList.add('skill-source-active');
    if (phantom) source?.classList.add('phantom-source-active');
    board.inert=true;
    banner.addEventListener('cancel',event=>event.preventDefault());
    try {
      await new Promise(resolve=>{
        banner.addEventListener('close',resolve,{once:true});
        banner.showModal();
        close.focus();
      });
    } finally {
      source?.classList.remove('skill-source-active','phantom-source-active');banner.remove();board.inert=wasInert;
    }
  }
  async function withSkillPresentation(rule, resolve) {
    if (rule.side !== 'player') {
      await presentSkillActivation(rule);
      return resolve();
    }
    const panel = abilitySource(rule, {resolving:true});
    if (!panel) return resolve();
    panel.classList.add('ability-resolution');
    panel.setAttribute('role','status');
    const wasInert = board.inert;
    board.inert = true;
    document.body.append(panel);
    try {
      await Promise.all([resolve(), new Promise(done => setTimeout(done, 1500))]);
    } finally {
      panel.remove();
      board.inert = wasInert;
    }
  }
  async function animateUnitOrientation(side, slot, rested) {
    const unit = fieldUnit(side,slot);
    if (!unit || unit.classList.contains('rested') === rested) return;
    unit.classList.toggle('rested',rested);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = rested ? 0 : 90, to = rested ? 90 : 0;
    await Promise.allSettled([...unit.querySelectorAll('.unit-face,.unit-under')].map(face=>
      face.animate([{transform:'rotate('+from+'deg)'},{transform:'rotate('+to+'deg)'}],
        {duration:rested?280:380,easing:'ease-out'}).finished));
  }
  async function presentAttack({side, slot, targetSlot,otherTargets=[],attackerId}) {
    const attacker = cards.get(attackerId || battle.state[side].field[slot]);
    if (attacker) document.querySelector('#battleStatus').textContent = attacker.name + 'がアタック';
    drawAttackArrow(side,slot,[targetSlot,...otherTargets]);
    await animateUnitOrientation(side,slot,true);
  }
  function clearAttackArrow() {
    field.querySelector('.attack-arrow')?.remove();
    attackPowerWarning.hidden = true;
  }
  function setPresentedLock(unit, locked) {
    const card = cards.get(unit.dataset.cardId);
    const image = unit.querySelector('.unit-face');
    unit.classList.toggle('is-locked', locked);
    if (locked) unit.classList.remove('rested');
    setCardImage(image, locked ? backImage : card.image);
    image.alt = locked ? card.name + '（呪縛）' : card.name;
    unit.title = locked ? image.alt : '';
  }
  async function playUnlockBurst(unit) {
    if (isBlangdmireField()) return;
    const burst = document.createElement('span');
    burst.className = 'unlock-burst';
    burst.setAttribute('aria-hidden','true');
    for (let i = 0; i < 4; i++) burst.append(document.createElement('span'));
    unit.append(burst);
    try {
      await Promise.allSettled(burst.getAnimations({subtree:true}).map(animation => animation.finished));
    } finally {
      burst.remove();
    }
  }
  async function flipLockCard(unit, locked, reduced) {
    if (reduced) {
      setPresentedLock(unit,locked);
      return;
    }
    const face = unit.querySelector('.unit-face');
    const facing = unit.classList.contains('rested') ? 90 : 0;
    const edge = locked ? 90 : -90;
    const turnAway = face.animate([
      {transform:`rotate(${facing}deg) perspective(500px) rotateY(0deg)`},
      {transform:`rotate(${facing / 2}deg) perspective(500px) rotateY(${edge}deg)`}
    ], {duration:locked ? 110 : 165, easing:'ease-in', fill:'forwards'});
    try {
      await turnAway.finished;
      setPresentedLock(unit,locked);
    } finally {
      turnAway.cancel();
    }
    const turnBack = face.animate([
      {transform:`rotate(${facing / 2}deg) perspective(500px) rotateY(${-edge}deg)`},
      {transform:'perspective(500px) rotateY(0deg)'}
    ], {duration:locked ? 170 : 220, easing:'ease-out'});
    await Promise.all([turnBack.finished, locked ? undefined : playUnlockBurst(unit)]);
  }
  async function animateUnlock(side, slots) {
    const units = Array.from(slots,slot => fieldUnit(side,slot))
      .filter(unit => unit?.classList.contains('is-locked'));
    if (!units.length) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wasInert = board.inert;
    board.inert = true;
    try {
      await Promise.allSettled(units.map(unit => flipLockCard(unit,false,reduced)));
    } finally {
      board.inert = wasInert;
    }
  }
  async function animateLock({side, slot, id, sourceSide, sourceSlot, sourceId}, reduced) {
    let target = fieldUnit(side,slot);
    if (target?.dataset.cardId !== id && onlineFight && cards.has(id)) {
      target = placePresentationUnit(side,slot,id);
    }
    if (target?.dataset.cardId !== id || target.classList.contains('is-locked')) return;
    if (reduced || isBlangdmireField()) {
      return flipLockCard(target,true,reduced);
    }
    if (onlineFight && positions[sourceSlot] && fieldUnit(sourceSide,sourceSlot)?.dataset.cardId !== sourceId && cards.has(sourceId)) {
      placePresentationUnit(sourceSide,sourceSlot,sourceId);
    }
    const orderSource = /^order:(\d+)$/.exec(sourceSlot);
    let origin;
    if (orderSource) {
      const point = abilityPoint(sourceSide,'order',Number(orderSource[1]),sourceId);
      const rect = field.getBoundingClientRect();
      origin = {left:(point.x-rect.left)/rect.width*100+'%', top:(point.y-rect.top)/rect.height*100+'%'};
    } else {
      origin = circleCenter(sourceSide,positions[sourceSlot] ? sourceSlot : 'vanguard');
    }
    const destination = circleCenter(side,slot);
    const ring = document.createElement('span');
    ring.className = 'lock-ring';
    ring.setAttribute('aria-hidden','true');
    Object.assign(ring.style,destination);
    field.append(ring);
    try {
      await ring.animate([
        {...origin, transform:'rotate(-32deg) scale(.28,.48)', opacity:.45},
        {...origin, transform:'rotate(-22deg) scale(.62,.81)', opacity:1, offset:.18},
        {...destination, transform:'rotate(28deg) scale(1.12,.8)', opacity:1}
      ], {duration:510, easing:'ease-in-out', fill:'forwards'}).finished;
      const impact = ring.animate([
        {transform:'rotate(28deg) scale(1.12,.8)', opacity:1},
        {transform:'rotate(28deg) scale(.82,.82)', opacity:.9, offset:.35},
        {transform:'rotate(28deg) scale(1.4,1.23)', opacity:0}
      ], {duration:300, easing:'ease-out', fill:'forwards'});
      await Promise.all([impact.finished,flipLockCard(target,true,false)]);
    } finally {
      ring.remove();
    }
  }
  function isPublicHandReveal(motion) {
    return motion.to === 'hand' && motion.from !== 'hand' && motion.reveal && !motion.faceDown && cards.has(motion.id);
  }
  async function showPublicHandCard(flyer, card, destination, start, landing, size, reduced) {
    const status = document.querySelector('#battleStatus');
    const previous = status.textContent;
    const caption = '公開して手札に加える　' + card.name;
    const scale = Math.min(360/size.height, innerHeight*.48/size.height, innerWidth*.55/size.width);
    const reveal = {transform:`translate(calc(-50% + ${innerWidth/2-destination.x}px),calc(-50% + ${innerHeight/2-destination.y}px)) rotate(0deg) scale(${scale})`};
    status.textContent = caption;
    try {
      const frames = reduced ? [reveal,reveal] : [start,{...reveal,offset:.21},{...reveal,offset:.80},landing];
      await flyer.animate(frames,{duration:reduced ? 1000 : 1650, easing:'ease-in-out', fill:'forwards'}).finished;
    } finally {
      if (status.textContent === caption) status.textContent = previous;
    }
  }
  async function animateSkillMotions(motions) {
    if (!motions?.length) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) motions = motions.filter(motion => motion.deckPosition || motion.lock || isPublicHandReveal(motion));
    if (!motions.length) return;
    const wasInert=board.inert;board.inert=true;
    const placements = motions.filter(motion => motion.to === 'order');
    const orderOrigins = new Map(motions.filter(motion => motion.from === 'order')
      .map(motion => [motion, abilityPoint(motion.side,'order',motion.index,motion.id)]));
    const targets = new Map();
    const landed = new Map();
    let damagePresentation;
    try {
      for (const side of new Set(placements.map(motion => motion.side))) refreshOrderPiles(side);
      for (const motion of placements) {
        const target = orderImage(motion.side,motion.orderIndex);
        if (!target) continue;
        target.style.visibility = 'hidden';
        targets.set(motion,target);
      }
      async function playMotion(motion, replacement) {
        if (motion.lock) {
          await animateLock(motion,reduced);
          return;
        }
        const {side,id,from,to,shuffle,summon,pileIndex} = motion, rect = field.getBoundingClientRect();
        if (motion.stand) {
          await animateUnitOrientation(side,motion.slot,false);
          return;
        }
        if (from === 'deck' && to === 'damage') {
          damagePresentation ??= createCheckPresentation();
          await damagePresentation.placeDamage(motion);
          return;
        }
        const target = targets.get(motion), destination = target?.getBoundingClientRect();
        const pileMotion = to === 'drop' || to === 'damage';
        const pileSize = pileMotion || to === 'gauge' || to === 'arms' ? fieldCardSize(rect) : null;
        const width = destination?.width ?? pileSize?.width ?? rect.width*(matWidth/matLayout.width)*.077;
        const height = destination?.height ?? pileSize?.height ?? width*1.45;
        if (shuffle) {
          if (isBlangdmireField()) return;
          const at=abilityPoint(side,'deck'),stack=[],facing=side==='player'?0:180;
          const baseTransform='translate(-50%,-50%) rotate('+facing+'deg)';
          try{for(let i=0;i<3;i++){const img=new Image();setCardImage(img, backImage);img.className='ability-shuffle-card';Object.assign(img.style,{transform:baseTransform,position:'fixed',left:at.x+'px',top:at.y+'px',width:width+'px',height:height+'px',objectFit:'contain',pointerEvents:'none',zIndex:20});board.append(img);stack.push(img);}
            await Promise.all(stack.map((img,i)=>img.animate([{transform:baseTransform},{transform:'translate(calc(-50% + '+(i-1)*width*.65+'px),-55%) rotate('+(facing+(i-1)*12)+'deg)'},{transform:baseTransform}],{duration:300,iterations:3,delay:i*35,easing:'ease-in-out',fill:'both'}).finished));
          }finally{stack.forEach(img=>img.remove());}return;
        }
        const sourceKey = side+'|'+from;
        const destinationKey = side+'|'+to;
        const coveredFlight = replacement && landed.get(destinationKey)?.img;
        const coveredUnit = replacement && !coveredFlight ? fieldUnit(side,to) : null;
        const coveredFace = coveredFlight || coveredUnit?.querySelector('.unit-face');
        const parked = landed.get(sourceKey);
        const landedSource = parked && parked.id === id ? parked.img : null;
        const unit = !landedSource && positions[from] ? fieldUnit(side,from) : null;
        const source = unit && (unit.dataset.cardId === id || !id && motion.faceDown) ? unit : null;
        const sourceRect = landedSource?.getBoundingClientRect() || source?.querySelector('.unit-face')?.getBoundingClientRect() ||
          (from === 'arms' ? armCard(side,motion.armSide)?.getBoundingClientRect() : null);
        const a = motion.sourcePoint || (sourceRect
          ? {x:sourceRect.left+sourceRect.width/2, y:sourceRect.top+sourceRect.height/2}
          : orderOrigins.get(motion) || abilityPoint(from==='prison'?(motion.prisonSide||side):side,from,from==='arms'?motion.armSide:motion.index,id));
        const b = destination ? {x:destination.left+width/2,y:destination.top+height/2} :
          abilityPoint(to==='prison'?(motion.prisonSide||side):side,to==='gDeck'?'gDeckFaceUp':to,to==='damage'?pileIndex:to==='arms'?motion.armSide:undefined,id);
        const facing = side==='player'?0:180;
        const originAngle = facing + (from === 'damage' ? -90 : source?.classList.contains('rested') ? 90 : 0);
        const landingAngle = to === 'damage' ? facing - 90 : facing;
        // 山札のカードをその場で公開する演出は、山札に戻す移動と区別する。
        const returningToDeck = to === 'deck' && !(from === 'deck' && motion.reveal);
        const publicReveal = isPublicHandReveal(motion);
        const faceDown = returningToDeck || motion.faceDown ||
          (side === 'opponent' && to === 'hand' && !publicReveal && !(onlineFight && motion.reveal));
        const card = cards.get(id);
        const img = pileMotion ? portraitPileArt(card, faceDown) : new Image();
        const face = pileMotion ? img.firstElementChild : img;
        if (!pileMotion) setCardImage(face, faceDown ? backImage : card?.image);
        face.alt = '';
        img.classList.add('ability-card-flight');
        if (publicReveal) img.classList.add('public-hand-reveal');
        await face.decode().catch(()=>{});
        Object.assign(img.style,{position:'fixed',left:b.x+'px',top:b.y+'px',width:width+'px',height:height+'px',objectFit:'contain',pointerEvents:'none',zIndex:20});board.append(img);
        if (landedSource) {landedSource.remove();landed.delete(sourceKey);}
        source?.remove();
        let keep = false;
        const start = {transform:`translate(calc(-50% + ${a.x-b.x}px),calc(-50% + ${a.y-b.y}px)) rotate(${originAngle}deg)`};
        const landing = {transform:`translate(-50%,-50%) rotate(${landingAngle}deg)`};
        try {
          if (publicReveal) await showPublicHandCard(img,card,b,start,landing,{width,height},reduced);
          else await img.animate([start,landing],{duration:520,easing:'ease-in-out',fill:'forwards'}).finished;
          const lines = summon && positions[to] && playStarVaderPlacementLines(440);
          if (summon && positions[to]) {
            if (!replacement) landed.get(destinationKey)?.img.remove();
            landed.set(destinationKey,{id,img});
            keep = true;
          }
          let retireCovered;
          if (coveredFace && replacement.to === 'soul') {
            (coveredFlight || coveredUnit).remove();
          } else if (coveredFace) {
            const rested = coveredUnit?.classList.contains('rested') ?? false;
            retireCovered = moveCoveredRearToDrop(side,replacement.id,coveredFace,{inverted:!!coveredUnit && side==='opponent',rested})
              .finally(()=>(coveredFlight || coveredUnit).remove());
          }
          const ring = summon && !isBlangdmireField() ? document.createElement('span') : null;
          if (ring) {
            ring.className = 'summon-ring';
            Object.assign(ring.style,{position:'fixed',left:b.x+'px',top:b.y+'px',width:width*1.4+'px',height:width*1.4+'px',zIndex:21,pointerEvents:'none'});
            board.append(ring);
          }
          try {
            const impact = ring?.animate([
              {transform:'translate(-50%,-50%) scale(.4)',opacity:0},
              {transform:'translate(-50%,-50%) scale(1)',opacity:1},
              {transform:'translate(-50%,-50%) scale(1.5)',opacity:0}
            ], {duration:440}).finished;
            await Promise.all([impact,lines,retireCovered]);
          } finally {
            ring?.remove();
          }
        } finally {
          if (!keep) img.remove();
          if (target) target.style.visibility = '';
        }
      }
      for (let index=0;index<motions.length;) {
        const motion = motions[index++];
        if (motion.deckPosition) {
          await showDeckPlacement(motion);
          continue;
        }
        const next = motions[index];
        const coveredLeaves = ['drop','soul'].includes(motion.to) || motion.to === 'hand' && isExternalCard(motion.id);
        const replacement = motion.reason === 'rule' && coveredLeaves &&
          next?.summon && next.side === motion.side && next.to === motion.from ? motion : null;
        const first = replacement ? motions[index++] : motion;
        const group = [first];
        while (first.batch && motions[index]?.batch === first.batch) group.push(motions[index++]);
        const newArms = group.filter(move=>move.to==='arms');
        if (newArms.length) {
          const equipped = [...field.querySelectorAll('.arm-card')].map(card=>card.dataset);
          updateArmLayout([...equipped,...newArms]);
        }
        const results = await Promise.allSettled(group.map(move=>playMotion(move,replacement)));
        const failure = results.find(result=>result.status==='rejected');
        if (failure) throw failure.reason;
        const arrivals = new Map();
        for (const move of replacement ? [replacement,...group] : group) {
          if (move.from === 'arms') armCard(move.side,move.armSide)?.remove();
          if (move.to === 'arms') renderArm(move.side,move.armSide,move.id);
          if (move.pileIndex !== undefined && ['damage','drop','removed','bind','gauge'].includes(move.to)) {
            arrivals.set(move.side+'|'+move.to,move);
          }
        }
        for (const {side,to,id,pileIndex} of arrivals.values()) {
          const pile = battle.state[side][to];
          if (pile?.[pileIndex] !== id) continue;
          field.querySelector('.board-pile.'+to+'[data-side="'+side+'"]')?.remove();
          const down = battle.state[side][to+'Down'];
          renderPile(pile.slice(0,pileIndex+1),to,side==='player'?1:-1,down);
        }
      }
    } finally {
      damagePresentation?.cancel();
      for (const {img} of landed.values()) img.remove();
      for (const target of targets.values()) target.style.visibility = '';
      board.inert = wasInert;
    }
  }
  async function renderSkillResult() {
    const wasInert = board.inert;
    board.inert = true;
    try { await render(); }
    finally { board.inert = wasInert; }
  }
  let skillBusy=false;
  async function skillChoice(side,title,options,optional,finishLabel,context){
    if(!options.length)return null;
    if(side==='opponent'&&optional&&title.startsWith('超越のコストで捨てる手札'))return null;
    if(side==='opponent')options=options.filter(o=>!o.disabled);
    if(!options.length)return null;
    if(side==='opponent'&&options.some(o=>o.preferred))return options.find(o=>o.preferred);
    if(side==='opponent')return MissionLearning.action(battle.state,cards,'abilityCost',MissionAI.skillOptions(battle,cards,context?.rule||{},title,options,optional,context));
    if (context?.strideCost) {
      const selected = await pickStrideCost(title,options,context.strideCost,context.rule);
      for (const choice of selected.length ? selected : [null]) {
        MissionLearning.observe(battle.state,cards,'abilityCost',MissionLearning.skillChoiceKey(context.rule,title,choice),side);
      }
      return selected;
    }
    const required=options.every(o=>o.required);
    const decline=finishLabel ?? (optional?'使わない':'キャンセル');
    const source = context?.rule?.side === side ? context.rule : undefined;
    let choice;
    if(options.every(o=>o.zone==='field')&&(!required||options.every(o=>fieldUnit(o.side,o.slot)))) {
      choice = await pickFieldUnit(title,options[0].side,options,{skipLabel:decline,required,source});
    } else if(options.every(o=>o.slot&&!o.id)) {
      const callId = context?.callSource && context.callSource !== 'hand' ? context.callId : undefined;
      choice = await pickCallCircle(options,{title,callId,cancelLabel:required?null:decline,source});
    } else {
      choice = await pickAbilityOption(title,'',options.map(option=>abilityChoiceItem(option,option)),
        required?null:decline,{groupByZone:context?.groupByZone,source,boardPreview:true});
    }
    if (options.some(option => !option.disabled)) {
      MissionLearning.observe(battle.state,cards,'abilityCost',MissionLearning.skillChoiceKey(context?.rule || {},title,choice),side);
    }
    return choice;
  }
  async function executeSkill(rule, onMotions){
    if (onlineFight) return onlineFight.send({type:'ability', index:rule.onlineIndex});
    if(skillBusy)return false;skillBusy=true;
    try{
      if (rule.side === 'player' && rule.event === 'normalOrder') MissionLearning.observe(battle.state,cards,'order',rule.id);
      const changed=await battle.skills.run(rule,(...args)=>skillChoice(args[4]?.chooserSide||rule.side,...args));
      try {
        if(changed) {
          onMotions?.(battle.state.skillMotions);
          await withSkillPresentation(rule,async () => {
            await animateSkillMotions(battle.state.skillMotions);
            await animateBlangdmireField(battle.skills.blangdmireFieldSource());
          });
        }
      } finally {
        battle.state.skillMotions=[];await renderSkillResult();
      }
      if(!changed)document.querySelector('#battleStatus').textContent='能力は解決しませんでした（キャンセル、またはコスト・対象が不足）。';
      const events=MissionSkillEvents.consume(battle.state,changed&&!abilityDemo);skillBusy=false;
      refreshMainAbilityHighlights();
      await MissionSkillEvents.dispatch(battle,rule,events,{
        skillEvent,entryAbilities,riddenAbilities,
        async effectDamage(damage){await resolveAttack(view=>battle.effectDamage(damage,chooseTrigger,view));render();}
      });
      return changed;}
    finally{skillBusy=false;}
  }
  async function useTriggeredAbility(rule) {
    if (!rule.optional && rule.event !== 'main') return true;
    if (rule.side === 'player') {
      const used = await confirmCardAction(cards.get(rule.id),'能力を使う','使わない',abilityText(rule),true);
      MissionLearning.observe(battle.state,cards,'ability',MissionLearning.abilityKey(rule,used));
      return used;
    }
    return MissionLearning.action(battle.state,cards,'ability',[
      {key:MissionLearning.abilityKey(rule,true),value:true,prior:0.7,strategy:MissionAI.abilityStrategy(battle,cards,rule)},
      {key:MissionLearning.abilityKey(rule,false),value:false,prior:0,strategy:0}
    ]);
  }
  async function skillEvent(event,ctx,include=()=>true,resolved){
    if(event==='strideStep'&&ctx.side==='player'){
      return MissionSkillEvents.resolve(battle,event,ctx,candidates=>pickAbilityOption('超越するGユニットを選択','',candidates.map(value=>{
        const card=cards.get(value.id);
        return {card,label:card.name,value};
      }),'超越しない'),rule=>executeSkill(rule),include);
    }
    return MissionSkillEvents.resolve(battle,event,ctx,async candidates=>{
      let rule=candidates[0];
      if((event==='guardianEnter'||event==='attack'&&candidates.some(candidate=>candidate.program?.steps.at(-1)?.op==='angboldUnlock'))&&candidates.length>1){
        if(ctx.side==='player')rule=await pickAbilityOption('解決する能力を選択','',candidates.map(value=>({card:cards.get(value.id),label:value.title,context:cards.get(value.id).name,value})),null,{boardPreview:true});
        else rule=candidates.find(candidate=>candidate.program?.steps.at(-1)?.op==='angboldUnlock')||candidates.find(candidate=>!candidate.optional)||rule;
      }
      return rule;
    },async rule=>await useTriggeredAbility(rule)&&await executeSkill(rule),include,resolved);
  }
  async function activateMainCard(card,slot,rules,move,moveLabel='リアガードを移動・入れ替え') {
    if (!rules.length) return;
    let choice;
    if (rules.length === 1 && !move) {
      if (!await confirmCardAction(card,'能力を使う','使わない',abilityText(rules[0],card),true)) return;
      choice = rules[0];
    } else {
      const items = rules.map(rule => ({label:rule.title || MissionAbilities.labels[rule.kind],value:rule}));
      if (move) items.push({label:moveLabel,value:move});
      choice = await pickAbilityOption(card.name,'操作を選択',items,'使わない',{source:{id:card.cardId}});
      if (choice === move && move) {move();return;}
    }
    if (choice?.event) {
      if (!onlineFight) MissionLearning.observe(battle.state,cards,'ability',MissionLearning.abilityKey(choice,true));
      await executeSkill(choice);
    }
    else if (choice) await resolveRegistered(choice,undefined,[],slot);
    if (!onlineFight && battle.state.result) await finish();
  }

  async function moveToZone(id, source, side, zone, orderIndex) {
    if (!source || !cards.has(id) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const arena = field.closest('.arena'), wasInert = arena.inert;
    const board = field.getBoundingClientRect(), from = source.getBoundingClientRect();
    if(zone==='order')refreshOrderPiles(side);
    const target = zone==='order' ? orderImage(side,orderIndex ?? battle.state[side].order.length-1) : null;
    const destination = target?.getBoundingClientRect();
    const {x,y} = destination ? {x:destination.left+destination.width/2,y:destination.top+destination.height/2} :
      abilityPoint(side,zone,undefined,id);
    const pileMotion = zone === 'drop' || zone === 'damage';
    const size = destination || (pileMotion ? fieldCardSize(board) : {width:board.width*.075,height:board.height*.15});
    const flyer = pileMotion ? portraitPileArt(cards.get(id)) : new Image();
    if (!pileMotion) {
      setCardImage(flyer, cards.get(id).image);
      flyer.alt = '';
    }
    Object.assign(flyer.style,{position:'fixed',left:x+'px',top:y+'px',width:size.width+'px',
      height:size.height+'px',objectFit:'contain',zIndex:12,pointerEvents:'none'});
    const hidden = source.style.visibility;
    if (!source.classList.contains('hud')) source.style.visibility='hidden';
    if(target)target.style.visibility='hidden';
    arena.inert=true;
    arena.append(flyer);
    try {
      const angle = side === 'player' ? 0 : 180;
      const startAngle = source.closest('.guardian-play') ? angle+90 : source.closest('.board-pile.damage') ? angle-90 : angle;
      const endAngle = zone === 'damage' ? angle-90 : angle;
      await flyer.animate([
        {transform:'translate(-50%,-50%) translate('+(from.left+from.width/2-x)+'px,'+(from.top+from.height/2-y)+'px) rotate('+startAngle+'deg)'},
        {transform:'translate(-50%,-50%) rotate('+endAngle+'deg)'}
      ],{duration:420,easing:'ease-in-out',fill:'both'}).finished;
    } finally {
      if(target)target.style.visibility='';
      flyer.remove(); source.style.visibility=hidden; arena.inert=wasInert;
    }
  }
  function showPlacementTargets(index, ride, fromDeck = false, discard) {
    const labels = {vanguard:'ヴァンガード',frontLeft:'左前列',frontRight:'右前列',backLeft:'左後列',backRight:'右後列',backCenter:'中央後列'};
    document.querySelector('#battleStatus').textContent = ride ? '光っているサークルを選んでライド' : '光っているサークルを選んでコール';
    for (const slot of Object.keys(positions)) {
      if ((slot === 'vanguard') !== ride || (!ride && battle.state.player.locked.has(slot))) continue;
      const target = button('', async () => {
        const options = ride ? [] : battle.dressOptions(index, slot);
        const choice = options.length ? await pickAbilityOption(labels[slot] + 'への配置', '配置方法を選んでください。', [
          {label:'ノーマルコール', value:{}},
          ...options.map(option => {
            const name = option.type === 'overDress' ? 'オーバードレス' : 'クロスオーバードレス';
            const bases = option.sources.map(source => labels[source] + 'の' + cards.get(battle.state.player.field[source])?.name);
            return {label:name + '（' + bases.join('、') + '）', value:option};
          })
        ]) : {};
        if (!choice) return;
        const dress = choice.sources ? choice : undefined;
        if (onlineFight) return onlineFight.send({type:ride ? 'ride' : 'call', zone:fromDeck ? 'ride' : 'hand', index, slot, dress:dress?.sources});
        if (!await placeUnit(index,slot,fromDeck,discard,undefined,dress)) return;
        if (ride) return phase('main');
        render();

      });
      target.className = ride ? 'call-slot ride-target' : 'call-slot';
      target.setAttribute('aria-label', labels[slot] + (ride ? 'にライド' : 'にコール'));
      placeOnMat(target,circlePosition('player',slot));
      field.append(target);
    }
  }
  function help() {
    const buttons = cards && (mission || practiceSource) ? [button('練習盤面で試す',()=>begin(true))] : [];
    if (ready()) buttons.unshift(button('設定した盤面で開始',()=>begin(false)));
    show(mission?.title || 'ミッションファイト',
      [mission?.objective, !ready() && '設定した盤面で遊ぶには、カード配置で両者のヴァンガードと山札を設定してください。',
       'メインフェイズでは能力を使用できるカードをクリックして発動できます。自分の前列、相手の前列の順に選んで攻撃します。カードを選び、「能力を見る」（Eキー）で詳細を確認できます。相手は手札のシールドで防げる攻撃をガードします。ソエル・がるがおんの永続パワーと、がるがおん・アルパック・プロロビの永続シールドに対応しています。トリガーのパワーはヴァンガードに、フロントは前列全体に加算します。その他のトリガー効果・固有能力は準備中です。'].filter(Boolean).join('\n'),null,buttons);
  }
  const positions = {frontLeft:[290,220],vanguard:[480,220],frontRight:[670,220],backLeft:[290,420],backCenter:[480,420],backRight:[670,420]};
  const backImage = 'mission-card-back.webp';
  const gZoneBackImage = '../ヴァンガード(Gユニット).webp';
  function showRideDeck(side='player') {
    const owner=battle.state[side];
    const ids = owner.rideDeck;
    const heading = (side==='player'?'自分のライドデッキ':'相手のライドデッキの表向きのカード')+'（'+(side==='player'?ids.length:owner.rideDeckFaceUp?.size||0)+'枚）';
    const choices = ids.flatMap((id,index) => {
      const faceUp=owner.rideDeckFaceUp?.has(index);
      if(side==='opponent'&&!faceUp)return [];
      const card = cards.get(id);
      if (!card) return [];
      return [cardChoice(card, card.name, () => details(card, [button('ライドデッキ一覧に戻る', () => showRideDeck(side))]), faceUp?'表向き':card.name)];
    });
    if (choices.length) showCardChoices(heading, choices);
    else show(heading, ids.length ? 'カード情報を読み込めません。' : '残っているカードはありません。', null);
  }
  function hiddenPile(ids, direction, ride, faceUp) {
    if (!ids.length) return;
    const side=direction===1?'player':'opponent';
    const inspectable = ride && (direction === 1 || faceUp?.size);
    const pile = inspectable ? button('', () => showRideDeck(side)) : document.createElement('div');
    pile.className = 'board-pile hidden-pile';
    pile.dataset.side=direction===1?'player':'opponent';pile.dataset.zone=ride?'rideDeck':'deck';
    if (inspectable) {
      pile.title = 'ライドデッキを見る';
      pile.setAttribute('aria-label', direction === 1 ? '自分のライドデッキを見る（' + ids.length + '枚）' : '相手のライドデッキの表向きのカードを見る');
      pile.setAttribute('aria-haspopup', 'dialog');
    }
    placeOnMat(pile,[50+direction*(ride?40.85:30.9),50+direction*19.1]);
    pile.style.setProperty('--facing',direction === 1 ? '0deg' : '180deg');
    const image = new Image();
    const publicTop=ride&&faceUp?.size?cards.get(ids[[...faceUp].at(-1)]):null;
    setCardImage(image, publicTop?.image||backImage);
    image.alt = (direction === 1 ? '自分の' : '相手の') + (ride ? 'ライドデッキ' : '山札');
    const count = document.createElement('span'); count.textContent = ids.length + '枚';
    pile.append(image,count); field.append(pile);
  }
  function showGZone(side, faceUp) {
    const {gDeck = [], gFaceUp} = battle.state[side];
    const facing = faceUp ? '表向き' : '裏向き';
    const title = (side === 'player' ? '自分の' : '相手の') + 'Gゾーン（' + facing + '）';
    let count = 0;
    const choices = gDeck.flatMap((id,index) => {
      if (Boolean(gFaceUp?.has(index)) !== faceUp) return [];
      count++;
      const card = cards.get(id);
      if (!card || (side === 'opponent' && !faceUp)) return [];
      return [cardChoice(card,card.name,()=>details(card,[button('Gゾーンに戻る',()=>showGZone(side,faceUp))]),facing)];
    });
    if (choices.length) showCardChoices(title + ' ' + count + '枚',choices);
    else show(title,count ? count + '枚' : 'カードはありません。',null);
  }
  function renderGZone(side, who) {
    if (!hasGZone(who)) return;
    for (const faceUp of [true,false]) {
      const entries = (who.gDeck || []).filter((id,index)=>Boolean(who.gFaceUp?.has(index)) === faceUp);
      const facing = faceUp ? '表向き' : '裏向き';
      const pile = button('',()=>showGZone(side,faceUp));
      pile.className = 'board-pile g-zone';
      Object.assign(pile.dataset,{side,zone:'gDeck',face:faceUp ? 'up' : 'down'});
      pile.style.setProperty('--facing',side === 'player' ? '0deg' : '180deg');
      pile.setAttribute('aria-label',(side === 'player' ? '自分の' : '相手の') + 'Gゾーン ' + facing + ' ' + entries.length + '枚');
      pile.setAttribute('aria-haspopup','dialog');
      placeOrderPile(pile,faceUp ? orderPositions.gFaceUp : orderPositions.gFaceDown);
      if (entries.length) {
        const image = new Image();
        if (!faceUp) image.addEventListener('error',()=>setCardImage(image,backImage),{once:true});
        setCardImage(image,faceUp ? cards.get(entries.at(-1))?.image : gZoneBackImage);
        image.alt = '';
        pile.append(image);
      }
      const label = document.createElement('span');
      label.textContent = facing + ' ' + entries.length + '枚';
      pile.append(label);
      field.append(pile);
    }
  }
  function renderPile(ids, zone, direction, down = new Set()) {
    if (!ids.length) return;
    const damage = zone === 'damage';
    const side = direction === 1 ? 'player' : 'opponent';
    const who = battle.state[side], gaugeOrder = zone === 'gauge' && gaugeOrderName(who.order);
    const systemGauge = zone === 'gauge' && (who.order.some(o=>cards.get(o.cardId)?.name?.includes('SYSTEM CODE')) ||
      cards.get(who.field.vanguard)?.name?.includes('インバルディオ'));
    const gaugeLabel = gaugeOrderNames.get(gaugeOrder) || (systemGauge ? '自己改修ゲージ' : gaugeOrder ? 'ゲージ' : '時刻印ゲージ');
    const label = (direction === 1 ? '自分の' : '相手の') + ({damage:'ダメージゾーン',drop:'ドロップゾーン',bind:'バインド',removed:'除外',gauge:gaugeLabel}[zone]||zone);
    const abilitiesAt = index => direction === 1 && !down.has(index) && ['drop','damage'].includes(zone)
      ? mainCardAbilities(zone+':'+index) : [];
    const pile = button('', event => {
      const index = Number(event.target.dataset.pileIndex);
      if (Number.isInteger(index)) {
        const rules = abilitiesAt(index);
        if (rules.length) return activateMainCard(cards.get(ids[index]),zone+':'+index,rules);
      }
      const choices = [];
      for (const [index,id] of ids.entries()) {
        const card = cards.get(id);
        if (!card) continue;
        const faceDown = down.has(index);
        const rules = abilitiesAt(index);
        if (zone === 'bind') {
          choices.push(cardChoice(card, card.name, () => details(card), faceDown ? '裏向きのバインド' : ''));
          continue;
        }
        if (faceDown && (!damage || id === onlineFight?.hidden)) {
          choices.push(cardChoice(null, '裏向きのカード', () => side === 'player' ? details(card) : show('裏向きのカード', '裏向きで置かれています。')));
          continue;
        }
        const caption = faceDown ? faceDownCaption(card) : '';
        const choice = cardChoice(card, caption || card.name,
          () => rules.length ? activateMainCard(card,zone+':'+index,rules) : details(card), caption || (rules.length ? '能力を使用可能' : ''));
        markMainAbility(choice,rules.some(isActivatedAbility));
        choices.push(choice);
      }
      showCardChoices(label + '（' + ids.length + '枚）',choices);
    });
    pile.setAttribute('aria-label',label + ' ' + ids.length + '枚');
    pile.className = 'board-pile ' + zone;
    pile.dataset.side=side;
    if (gaugeOrder) {
      placeOrderPile(pile, gaugeStackPosition(who));
    } else if (damage) {
      const {left, top} = damagePosition(direction);
      placeOnMat(pile,[left,top]);
    } else {
      placeOnMat(pile,[50+direction*(zone==='bind'?40.85:zone==='removed'?50.8:zone==='gauge'?20:30.9),
        50+direction*(zone==='removed'?19.1:37.5)]);
    }
    pile.style.setProperty('--facing',direction === 1 ? '0deg' : '180deg');
    const visible = damage ? ids : ids.slice(-1);
    visible.forEach((id,visibleIndex) => {
      const index = damage ? visibleIndex : ids.length-1;
      const card = cards.get(id);
      if (!card) return;
      const faceDown = down.has(index);
      const upright = damage || zone === 'drop';
      const art = upright ? portraitPileArt(card, faceDown) : new Image();
      const img = upright ? art.firstElementChild : art;
      if (!upright) {
        setCardImage(img, faceDown ? backImage : card.image);
        img.alt = '';
      }
      img.dataset.pileIndex = art.dataset.pileIndex = index;
      if (side === 'player' && !faceDown && ['drop','damage'].includes(zone)) art.dataset.abilitySlot = zone+':'+index;
      art.style.top = damage ? damageCardOffset(index) + '%' : '50%';
      pile.append(art);
    });
    if (zone !== 'bind' && zone !== 'removed') {
      const count = document.createElement('span');
      count.textContent = ids.length + '枚';
      pile.append(count);
    }
    field.append(pile);
  }

  function showSoul(side) {
    const ids = battle.state[side].soul;
    const label = (side === 'player' ? '自分' : '相手') + 'のソウル';
    if (!ids.length) {
      show(label + '（0枚）','ソウルはありません。',null);
      return;
    }
    const choices = ids.map((id,index)=>({id,index})).reverse().filter(({id})=>cards.has(id)).map(({id,index})=>{
      const card = cards.get(id);
      const rules=side==='player'?mainCardAbilities('soul:'+index):[];
      const choice = cardChoice(card,card.name,()=>rules.length?activateMainCard(card,'soul:'+index,rules):details(card,[button('ソウル一覧に戻る',()=>showSoul(side))]),rules.length?'能力を使用可能':'');
      markMainAbility(choice,rules.some(isActivatedAbility));
      return choice;
    });
    showCardChoices(label + '（' + ids.length + '枚）',choices);
  }

  function orderImage(side,index) {
    return field.querySelector('.order-pile[data-side="'+side+'"] img[data-order-index="'+index+'"]');
  }

  function refreshOrderPiles(side) {
    field.querySelectorAll('.order-pile[data-side="'+side+'"]').forEach(pile=>pile.remove());
    renderOrders(battle.state[side].order,side==='player'?1:-1);
  }

  function isMagicBarrier(card) {
    return card && VGCardMetadata.number(card) === 'DZ-BT17/T02';
  }

  function renderOrders(orders,direction) {
    const side = direction === 1 ? 'player' : 'opponent';
    const abilitySlot=index=>(side==='player'?'order:':'enemyOrder:')+index;
    const abilitiesAt = index => orders[index].faceDown?[]:mainCardAbilities(abilitySlot(index));
    const orderCard = id => id !== onlineFight?.hidden ? cards.get(id) : undefined;
    function showPrison(){
      const contents=battle.state[side].prison||[];
      showCardChoices('監獄に収容されたカード（'+contents.length+'枚）',contents.map(({id})=>{
        const card=cards.get(id);
        return cardChoice(card,card.name,()=>details(card,[button('監獄へ戻る',showPrison)]));
      }));
    }
    function showScouts(){
      const contents=battle.state[side].scout||[];
      showCardChoices('スカウトされたカード（'+contents.length+'枚）',contents.map(id=>{
        const card=cards.get(id);
        return cardChoice(card,card.name,()=>details(card,[button('スカウト一覧へ戻る',showScouts)]));
      }));
    }
    const showHidden = () => show('裏向きのカード','裏向きで置かれています。',null,[button('閉じる',()=>dialog.close())]);
    function showOrders(entries, title) {
      showCardChoices(title,entries.map(({order:{cardId,rested,faceDown}, index}) => {
        const card = orderCard(cardId);
        if (!card) return cardChoice(null,'裏向きのカード',showHidden);
        if (faceDown) {
          const caption = faceDownCaption(card);
          return cardChoice(card,caption,()=>details(card),caption);
        }
        const rules = abilitiesAt(index);
        const item = cardChoice(card,card.name + (rested ? '（レスト）' : '（スタンド）'),
          () => rules.length ? activateMainCard(card,abilitySlot(index),rules) : details(card),
          rules.length ? '能力を使用可能' : '');
        item.classList.toggle('rested-card-option',rested);
        markMainAbility(item,rules.some(isActivatedAbility));
        return item;
      }));
    }
    const entries = orders.map((order,index) => ({order,index}));
    const pileEntries = new Map();
    function basePile() {
      const pile = document.createElement('div');
      pile.className = 'board-pile order-pile';
      pile.dataset.side = side;
      pile.style.setProperty('--facing', direction === 1 ? '0deg' : '180deg');
      pileEntries.set(pile,new Set());
      return pile;
    }
    function appendOrder(pile, {order, index}, left, group, upright = false) {
      const {cardId,rested,faceDown} = order;
      const card = orderCard(cardId);
      const openGroup = group?.length > 1 ? () => showOrders(group, 'オーダーゾーン') : undefined;
      const prison=card?.name==='銀河永久監獄 ギャラクトラズ'&&battle.state[side].prison?.length;
      const scouts=card&&VGCardMetadata.normalizeOrderSubtype(card).orderSubtype?.split('/').includes('基地')&&battle.state[side].scout?.length;
      const target = button('', () => {
        if (faceDown) {
          if (openGroup) return openGroup();
          return card ? details(card) : showHidden();
        }
        const rules = abilitiesAt(index);
        if(rules.length)return activateMainCard(card,abilitySlot(index),rules,prison?showPrison:scouts?showScouts:openGroup,
          prison?'収容されたカードを確認':scouts?'スカウトされたカードを確認':'重ねたカードを確認');
        details(card,[...(openGroup?[button('重ねたカードを確認',openGroup)]:[]),
          ...(prison?[button('収容されたカードを確認（'+prison+'枚）',showPrison)]:[]),
          ...(scouts?[button('スカウトされたカードを確認（'+scouts+'枚）',showScouts)]:[])]);
      });
      target.className = 'order-card';
      if (!faceDown) target.dataset.abilitySlot = abilitySlot(index);
      target.classList.toggle('rested',rested && !upright);
      target.setAttribute('aria-label',faceDown ? (card ? faceDownCaption(card) : '裏向きのカード') : card.name + (rested ? '（レスト）' : ''));
      target.style.left = left + '%';
      const image = new Image();
      setCardImage(image, faceDown ? backImage : card.image);
      image.alt = '';
      image.dataset.orderIndex = index;
      image.dataset.cardId = cardId;
      target.append(image);
      pile.append(target);
      const indices = pileEntries.get(pile);
      if (group) for (const entry of group) indices.add(entry.index);
      else indices.add(index);
    }

    function appendStack(position, visible, group, title, className) {
      const pile = basePile();
      if (className) pile.classList.add(className);
      pile.setAttribute('aria-label',title);
      placeOrderPile(pile,position);
      appendOrder(pile,visible,50,group);
      field.append(pile);
      return pile;
    }

    const magic = [], other = [], barriers = [], moon = [], moonUnits = [], gaugeOrders = [];
    const restingOrders = [], receivingOrders = [];
    const hasMoon = orders.some(order => orderName(order) === '月の門');
    for (const entry of entries) {
      const {order} = entry;
      const card = !order.faceDown && cards.get(order.cardId);
      const name = card?.name;
      if (name === '月の門') moon.push(entry);
      else if (gaugeOrderNames.has(name)) gaugeOrders.push(entry);
      else if (hasMoon && isMoonUnit(card)) moonUnits.push(entry);
      else if (isMagicLaneOrder(card)) {
        const grade = Number(card.grade);
        const lane = [1,2,3].includes(grade) ? 3-grade : 3;
        magic.push({...entry,lane});
      } else if (isMagicBarrier(card)) {
        barriers.push(entry);
      } else {
        const position = newSetOrderPosition(card);
        if (position === 'center') restingOrders.push(entry);
        else if (position === 'gaugeOrder') receivingOrders.push(entry);
        else other.push(entry);
      }
    }
    magic.sort((a,b)=>a.lane-b.lane);
    let nextLane = 0;
    for (const entry of magic) {
      entry.lane = Math.max(entry.lane,nextLane);
      nextLane = entry.lane+1;
    }
    const laneCount = Math.max(3,nextLane);
    const centerMagic = !hasMoon && magic.find(entry => entry.lane === 0);
    function createLanePile(lane, lanes = laneCount) {
      const pile = basePile();
      pile.classList.add('magic-order-pile');
      pile.style.setProperty('--magic-order-lane',lane);
      pile.style.setProperty('--magic-order-lanes',lanes);
      return pile;
    }
    for (const entry of magic) {
      const pile = createLanePile(entry.lane);
      pile.setAttribute('aria-label','オーダーゾーン '+cards.get(entry.order.cardId).name);
      appendOrder(pile,entry,50,entry === centerMagic ? [entry,...restingOrders] : undefined);
      field.append(pile);
    }
    if (barriers.length) {
      const pile = createLanePile(2,3);
      pile.classList.add('magic-barrier-pile');
      pile.setAttribute('aria-label','オーダーゾーン '+cards.get(barriers[0].order.cardId).name);
      for (const entry of barriers) appendOrder(pile,entry,50,barriers,true);
      field.append(pile);
    }
    if (moon.length) {
      appendStack(orderPositions.center,moon.at(-1),[...moon,...restingOrders],
        '月の門' + (moon.length > 1 ? ' ' + moon.length + '枚' : ''));
    }
    if (moonUnits.length) {
      const title = '月の門の幻真獣';
      const pile = basePile();
      pile.classList.add('moon-order-stack');
      pile.setAttribute('aria-label',title + ' ' + moonUnits.length + '枚');
      placeOrderPile(pile, orderPositions.moonStack);
      appendOrder(pile,moonUnits.at(-1),50,moonUnits);
      const count = document.createElement('span');
      count.textContent = moonUnits.length + '枚';
      pile.append(count);
      field.append(pile);
    }
    if (gaugeOrders.length || receivingOrders.length) {
      const group = [...gaugeOrders,...receivingOrders];
      const title = group.map(entry => orderName(entry.order)).join('・');
      appendStack(orderPositions.gaugeOrder,gaugeOrders.at(-1) || receivingOrders.at(-1),group,title,'gauge-order-card');
    }
    if (other.length) {
      const pile = basePile();
      pile.setAttribute('aria-label','オーダーゾーン '+other.length+'枚');
      placeOrderPile(pile, magic.length ? [26.15,54.8] :
        (moon.length || gaugeOrders.length) ? orderPositions.additional : orderPositions.center);
      other.forEach((entry,i)=>appendOrder(pile,entry,other.length===1?50:30+40*i/(other.length-1)));
      field.append(pile);
    }
    if (!hasMoon && !centerMagic && restingOrders.length) {
      const visible = restingOrders.at(-1);
      const group = magic.length || gaugeOrders.length ? restingOrders : [...other,...restingOrders];
      appendStack(orderPositions.center,visible,group,orderName(visible.order),'resting-order-card');
    }
    if (!hasGZone(battle.state[side]) || !pileEntries.size) return;
    const bounds = field.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    function slotBounds(position,width,height) {
      const [left,top] = orderPosition(side,position);
      const scaledWidth = width * matWidth / matLayout.width;
      return new DOMRect(bounds.left+bounds.width*(matLeft(left)-scaledWidth/2)/100,bounds.top+bounds.height*(top-height/2)/100,
        bounds.width*scaledWidth/100,bounds.height*height/100);
    }
    const gSlots = [orderPositions.gFaceUp,orderPositions.gFaceDown].map(position=>slotBounds(position,7.68,15.85));
    const outsideSlot = slotBounds(orderPositions.besideGZone,11.3,15.85);
    const cardBounds = new Map([...pileEntries.keys()].map(pile=>[pile,[...pile.querySelectorAll('.order-card')].map(card=>card.getBoundingClientRect())]));
    const overlaps = (pile,slot) => cardBounds.get(pile).some(card=>
      card.left < slot.right && card.right > slot.left && card.top < slot.bottom && card.bottom > slot.top);
    const conflicts = [...pileEntries.keys()].filter(pile=>gSlots.some(slot=>overlaps(pile,slot)));
    if (!conflicts.length) return;
    const conflictIndices = new Set(conflicts.flatMap(pile=>[...pileEntries.get(pile)]));
    const collected = new Set();
    for (const [pile,indices] of pileEntries) {
      if (!conflicts.includes(pile) && !overlaps(pile,outsideSlot)) continue;
      for (const index of indices) collected.add(index);
      pile.remove();
    }
    const group = entries.filter(entry=>collected.has(entry.index));
    const visible = group.findLast(entry=>conflictIndices.has(entry.index) && !isMoonUnit(cards.get(entry.order.cardId))) || group.at(-1);
    const moved = appendStack(orderPositions.besideGZone,visible,group,'オーダーゾーン '+group.length+'枚','g-zone-orders');
    moved.dataset.orderIndices = group.map(entry=>entry.index).join(',');
    if (group.length > 1) {
      const count = button(group.length+'枚',()=>showOrders(group,'オーダーゾーン'));
      count.className = 'order-stack-count';
      count.setAttribute('aria-label','重ねたセットオーダーを確認（'+group.length+'枚）');
      moved.append(count);
    }
  }
  function createCheckPresentation() {
    const arena = field.closest('.arena');
    let camera=null,zoomSide=null;
    function cancelZoom() {
      if (!camera) return;
      camera.cancel();camera=null;zoomSide=null;
      board.classList.remove('check-zoom');
    }
    async function finishZoom() {
      if (!camera) return;
      try {camera.reverse();await camera.finished;}
      finally {cancelZoom();}
    }
    async function startZoom(side) {
      if (isBlangdmireField()) {
        cancelZoom();
        return;
      }
      if (camera && zoomSide===side) return;
      if (camera) await finishZoom();
      if (board.classList.contains('check-zoom')) return;
      const direction=side==='player'?1:-1;
      board.classList.add('check-zoom');
      const baseTransform=getComputedStyle(field).transform;
      const origin=baseTransform==='none'?'':baseTransform;
      camera=field.animate([
        {transform:baseTransform},
        {transform:origin+' scale(1.65) translate('+(-direction*30.9)+'%,'+(-direction*6)+'%)'}
      ],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?1:360,easing:'ease-in-out',fill:'both'});
      zoomSide=side;
    }
    async function showCard({side, card, caption, horizontal, faceDown = false}, afterShow) {
      const status = document.querySelector('#battleStatus');
      const flyer = document.createElement('div');
      flyer.className = 'check-flight';
      flyer.setAttribute('aria-hidden','true');
      const back = new Image();
      setCardImage(back, backImage);
      flyer.append(back);
      if (!faceDown) {
        const face = horizontal ? portraitPileArt(card) : new Image();
        face.classList.add('check-face');
        if (!horizontal) setCardImage(face, card.image);
        flyer.append(face);
      }
      field.append(flyer);
      const wasInert = arena.inert;
      arena.inert = true;
      try {
        await startZoom(side);
        const direction = side === 'player' ? 1 : -1;
        const facing = (direction === 1 ? 0 : 180) - (horizontal ? 90 : 0);
        await Promise.allSettled([...flyer.querySelectorAll('img')].map(image => image.decode()));
        status.textContent = caption;
        const start = {
          left: matLeft(50 + direction * 30.9) + '%',
          top: (50 + direction * 19.1) + '%',
          transform: 'translate(-50%,-50%) rotate(' + facing + 'deg) rotateY(0deg)'
        };
        // 各プレイヤーの山札と同じ横位置。
        const end = checkRevealPosition(direction, faceDown);
        flyer.style.visibility = 'visible';
        const motion = flyer.animate([start,end], {
          duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 720,
          easing: 'ease-in-out', fill:'both'
        });
        await motion.finished;
        if (!faceDown) status.textContent = caption + '　' + card.name;
        await new Promise(resolve => setTimeout(resolve, 850));
        await afterShow(flyer, direction);
        motion.cancel();
      } finally {
        flyer.remove();
        arena.inert = wasInert;
      }
    }
    async function reveal({id,label,side,number,total,hasMore,skipTrigger},applyEffect) {
      const card = cards.get(id);
      const isTrigger = card.cardType === 'トリガーユニット';
      const caption = total > 1 ? label + ' ' + number + '/' + total : label;
      await showCard({side, card, caption, horizontal:label === 'ダメージチェック'}, async (flyer, direction) => {
        if(mission?.learn && isTrigger && !skipTrigger) await LearnFight.coach(mission,card.triggerType+'トリガー');
        // 通常カードが連続する間は同じ画角を使い、トリガーの効果選択前に盤面全体へ戻す。
        if(isTrigger || !hasMore) await finishZoom();
        const result = await applyEffect();
        if (!result) return;
        const {reading,damageIndex,unitStats}=result;
        if (!skipTrigger) await displayPower(reading, undefined, unitStats);
        if (damageIndex !== undefined) await landCheck(flyer, direction, damageIndex);
      });
    }
    async function placeDamage({id, side, pileIndex, faceDown}) {
      const card = cards.get(id);
      const showBack = faceDown || !card;
      await showCard({side, card, caption:'ダメージゾーンに置く', horizontal:true, faceDown:showBack}, async (flyer, direction) => {
        await finishZoom();
        await landCheck(flyer, direction, pileIndex, showBack);
      });
    }
    return {reveal, placeDamage, finish:finishZoom, cancel:cancelZoom};
  }
  function checkPosition(direction) {
    return {
      left:matLeft(50 + direction * 30.9) + '%',
      top:(50 + direction * (103 - 45) / 962 * 100) + '%'
    };
  }
  function checkRevealPosition(direction, faceDown = false) {
    return {
      ...checkPosition(direction),
      transform:'translate(-50%,-50%) rotate(' + (direction === 1 ? -90 : 90) + 'deg) rotateY(' + (faceDown ? 0 : 180) + 'deg)'
    };
  }
  async function landCheck(flyer, direction, index, faceDown) {
    const start = checkRevealPosition(direction, faceDown);
    const {left, top} = damagePosition(direction,index);
    const landing = {...start, left:matLeft(left) + '%', top:top + '%', width:'var(--field-card-width)', height:'var(--field-card-height)'};
    const slide = flyer.animate([start, landing], {
      duration:matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 520,
      easing:'ease-out', fill:'both'
    });
    try { await slide.finished; }
    finally { slide.cancel(); }
  }
  function guardianPresentation(side) {
    const guard = document.createElement('div');
    guard.className = 'guardian-play';
    guard.dataset.side = side;
    guard.style.setProperty('--facing', side === 'player' ? '0deg' : '180deg');
    return guard;
  }
  function guardianCard(id, index, count) {
    const img = new Image();
    img.dataset.guardianIndex = index;
    const card = cards.get(id);
    setCardImage(img, card?.image);
    img.alt = card?.name || 'ガーディアン';
    const spacing = Math.min(field.clientHeight * .14, field.clientWidth * .85 / count);
    img.style.height = spacing + 'px';
    img.style.left = 'calc(50% + ' + ((index - (count - 1) / 2) * spacing) + 'px)';
    return img;
  }
  function renderGuardianStack(ids, side, className) {
    field.querySelector('.' + className)?.remove();
    if (!ids.length) return null;
    const guard = guardianPresentation(side);
    guard.classList.add(className);
    guard.append(...ids.map((id,index) => guardianCard(id,index,ids.length)));
    field.append(guard);
    return guard;
  }
  async function* guardAnimation({guardians, guardIndices, guardSources=[], defendingSide, declared, guarded, animateDefeated=true}) {
    const arena = field.closest('.arena');
    const wasInert = arena.inert;
    arena.inert = true;
    const guard = guardianPresentation(defendingSide);
    const placed = field.querySelector('.guard-stage, .online-combat-card.guardian-play');
    placed?.remove();
    displayPower(placed ? guarded : declared);
    const status = document.querySelector('#battleStatus');
    const pause = ms => new Promise(done => setTimeout(done, ms));
    const hiddenSources = new Map();
    try {
      if (guardians.length) {
        if(mission?.learn && defendingSide==='opponent') await LearnFight.coach(mission,'初ガード');
        if (!placed) await pause(300);
        field.querySelector('.attack-arrow')?.remove();
        field.append(guard);
        displayPower(guarded);
        for (const [i,id] of guardians.entries()) {
          const img = guardianCard(id, i, guardians.length);
          guard.append(img);
          if (placed) { img.style.animation = 'none'; continue; }
          const origin=guardSources[i];
          const source = origin?.sourceElement || (origin?.source==='field' ? field.querySelector('[data-unit-side="'+defendingSide+'"][data-unit-slot="'+origin.slot+'"]') : handCard(defendingSide,guardIndices[i]));
          const from=origin?.sourceRect||source?.getBoundingClientRect();
          if (from && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            img.style.animation = 'none';
            const to = img.getBoundingClientRect();
            const dx = from.left + from.width/2 - to.left - to.width/2;
            const dy = from.top + from.height/2 - to.top - to.height/2;
            if (source?.isConnected && !hiddenSources.has(source)) {
              hiddenSources.set(source, source.style.visibility);
              source.style.visibility = 'hidden';
            }
            img.animate([{translate:dx+'px '+dy+'px'},{translate:'0px 0px'}],{duration:320,easing:'ease-out'});
          }
        }
        status.textContent = guardians.map(id => cards.get(id).name).join('・') + 'でガード'+(guarded.hitPrevented?'（完全ガード）':'');
        if (!placed) await pause(340);
        if(mission?.learn && defendingSide==='opponent') await LearnFight.coach(mission,'初ガード配置後');
        if (!isBlangdmireField()) {
          const shield = document.createElement('div');
          shield.className = 'guard-shield';
          shield.append(document.createElement('i'),document.createElement('i'));
          guard.append(shield);
          await pause(450);
        }
      }
      const blocked = yield;
      attackPowerWarning.hidden = true;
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
      if (animateDefeated && target !== 'vanguard' && !battle.state[defendingSide].field[target]) {
        const defeated = field.querySelector('[data-unit-side="'+defendingSide+'"][data-unit-slot="'+target+'"] img');
        await moveToZone(battle.state[defendingSide].drop.at(-1), defeated, defendingSide, 'drop');
      }

    } finally {
      for (const [source, visibility] of hiddenSources) source.style.visibility = visibility;
      guard.remove();
      arena.inert = wasInert;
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
    if (inspected.openStack) extras.push(button('下のカードとマーカーを見る', inspected.openStack));
    details(inspected.card, extras);
  }
  function selectForDetails(element, card, openStack) {
    if (inspected?.element === element) { openSelectedDetails(); return true; }
    inspected?.element.classList.remove('inspect-selected');
    inspected = {element, card, openStack};
    element.classList.add('inspect-selected');
    inspectButton.disabled = false;
    return false;
  }
  inspectButton.onclick = openSelectedDetails;
  function isInspectKey(event) {
    return event.code === 'KeyE' && !event.repeat && !event.isComposing && !dialog.open &&
      !event.target?.closest?.('input, textarea, [contenteditable]');
  }
  document.addEventListener('keydown', event => {
    if (field.inert || !isInspectKey(event) || field.closest('.arena').inert) return;
    if (inspected) { openSelectedDetails(); return; }
    const unit = field.querySelector('.unit:hover') || field.querySelector('.unit:focus');
    if (unit && !unit.disabled) details(cards.get(battle.state[unit.dataset.unitSide].field[unit.dataset.unitSlot]));
  });
  async function chooseTrigger(card,purpose,slots) {
    const options=slots.map(slot=>({slot,id:battle.state.player.field[slot]}));
    let choice;
    const step = purpose + 'を適用するユニットを選択';
    while (!choice) choice=await pickFieldUnit(step,'player',options,{required:true,source:{id:card.cardId}});
    return choice.slot;
  }
  async function resolveAttack(action) {
    const wasInert = board.inert;
    board.inert=true;
    const checkPresentation=createCheckPresentation();
    let animation;
    try {
      const result=await action({
        // バトルエンジンからは第4引数に防御側が渡るため、選択画面には最初の3引数を渡す。
        chooseGuards:(slot,incoming,target)=>chooseGuard(slot,incoming,target),
        async chooseMultiTarget(side,slots){
          if(side==='player')return slots.find(s=>battle.state.player.field[s])||slots[0];
          const choices=slots.map(slot=>({slot,side}));
          let choice;
          while(!choice)choice=await pickCallCircle(choices,{title:'同時にアタックする相手の前列サークル'});
          return choice.slot;
        },
        skillActivation:presentSkillActivation,
        guardiansPlaced({side,guardians}) { renderGuardianStack(guardians,side,'guard-stage'); },
        guardianAbilities:ctx=>skillEvent('guardianEnter',ctx),
        guardSource(side,choice){
          const sourceElement=choice.source==='field'?fieldUnit(side,choice.slot):choice.source==='deck'?field.querySelector('.hidden-pile[data-side="'+side+'"][data-zone="deck"]'):handCard(side,choice.index);
          return sourceElement?{sourceElement,sourceRect:sourceElement.getBoundingClientRect()}:{};
        },
        async chooseBlitz(id,eligible){
          const card=cards.get(id);
          if(eligible)return confirmCardAction(card,'ガーディアンにコール','山札の上に置く');
          details(card);await waitForDetailClose();return false;
        },
        deckPlacement:showDeckPlacement,
        playBlitz:rule=>executeSkill(rule),
        chooseSuppressedTrigger:()=>pickAbilityOption('無効にするクリティカルトリガー効果','',[{label:'パワー＋10000',value:'power'},{label:'クリティカル＋1',value:'critical'}],null),
        async skill(event,ctx){
          if (event === 'attack') await presentAttack(ctx);
          if (event === 'battleEnd') {
            if (animation) { await animation.next(); animation=null; }
            clearAttackArrow();
          }
          await skillEvent(event,ctx);
        },
        boost:(side,slot)=>animateUnitOrientation(side,slot,true),
        async retire(motion) {
          await animateSkillMotions([motion]);
          render();
        },
        async guard(data){animation=guardAnimation(data);await animation.next();},
        guardResult:blocked=>animation.next(blocked),
        async heal(side,index,id){
          const pile=field.querySelector('.board-pile.damage[data-side="'+side+'"]');
          return moveToZone(id,pile?.querySelectorAll('img')[index],side,'drop');
        },
        async damagePlaced(){if(mission?.learn)await LearnFight.coach(mission,'初ダメージ');},
        reveal:checkPresentation.reveal, checksFinished:checkPresentation.finish, chooseHeal, refreshPiles
      });
      if(animation) await animation.next();
      return result;
    } finally {
      try { await animation?.return(); }
      finally { checkPresentation.cancel();field.querySelector('.attack-arrow')?.remove();field.querySelector('.guard-stage')?.remove();board.inert=wasInert; }
    }
  }
  function refreshPiles(){
    field.querySelectorAll('.board-pile.damage,.board-pile.drop,.board-pile.removed,.board-pile.bind').forEach(pile=>pile.remove());
    for(const [side,direction] of [['player',1],['opponent',-1]]){
      const who=battle.state[side];
      renderPile(who.damage,'damage',direction,who.damageDown);
      renderPile(who.drop,'drop',direction);
      renderPile(who.removed||[],'removed',direction);
      renderPile(who.bind||[],'bind',direction,who.bindDown);
    }
  }
  async function chooseHeal(who, trigger){
    const heading = (trigger?.additional ? '追加効果：' : '') + '回復するダメージを1枚選択';
    const source = trigger && {id:trigger.id};
    const images=field.querySelectorAll('.board-pile.damage[data-side="player"] img');
    const candidates=who.damage.map((id,i)=>({id,zone:'damage',index:i,element:images[i],
      label:(i+1)+'枚目・'+(who.damageDown.has(i)?'裏向き':'表向き')}));
    if (who.damageDown.size) {
      const options = candidates.map(option=>abilityChoiceItem(option,option.index));
      let index;
      while (index == null) index = await pickAbilityOption(heading,'',options,null,{source});
      return index;
    }
    let choice;
    while(!choice) choice=await pickFieldUnit(heading,'player',candidates,{required:true,source});
    return choice.index;
  }
  function selectHand(indices, describe, caption, {mulligan = false, fieldOptions = [], signal, inspectCards} = {}) {
    const chosen=new Set(), panel=document.createElement('div'), text=document.createElement('span');
    panel.className=mulligan?'hand-decision':'guard-decision';
    const message=document.createElement('small');
    message.className='guard-decision-note';message.hidden=true;
    const elements=Array.from(hand.children),keys=elements.map((_,i)=>i);
    const fieldButtons=[...field.querySelectorAll('button')],disabled=fieldButtons.map(b=>b.disabled);
    for(const o of fieldOptions){const el=field.querySelector('[data-unit-side="player"][data-unit-slot="'+o.slot+'"]');if(el){elements.push(el);keys.push(o.index);}}
    if(fieldOptions.length)fieldButtons.forEach(b=>b.disabled=!elements.includes(b));
    const previous=elements.map(el=>el.onclick);
    const controls=document.querySelector('.controls');
    const chat=controls.querySelector('.fight-chat-toggle');
    const allowedControls=[chat,inspectCards && inspectButton].filter(Boolean);
    const host=mulligan?board:powerPanel;
    // 攻撃演出中の盤面ロックを、手札・インターセプトの選択中だけ解除する。
    // それ以外の操作は無効化し、確定後は呼び出し元のロック状態を復元する。
    const wasBoardInert=board.inert;
    const previousInert=new Map([...board.children,controls,field,hand,...controls.children].map(el=>[el,el.inert]));
    for(const el of board.children)el.inert=el!==hand&&el!==field&&!el.contains(host)&&!allowedControls.some(control=>el.contains(control));
    controls.inert=!allowedControls.length;hand.inert=false;
    for(const control of controls.children)control.inert=!allowedControls.includes(control);
    field.inert=!fieldOptions.length;
    board.inert=false;
    let inspecting = false;
    const previousInspect = {onclick:inspectButton.onclick,disabled:inspectButton.disabled};
    async function inspect() {
      if (dialog.open) return;
      inspecting = true;
      try {
        inspectCards();
        await waitForDetailClose();
      } finally { inspecting = false; }
    }
    let confirm,exchange,confirmInsufficient=false,warningConfirmed=false;
    const confirmCaption=mulligan?caption:caption+'（Enter）';
    function guardKeys(event) {
      if (document.querySelector('dialog[open]')) return;
      if (inspectCards && isInspectKey(event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        inspectButton.click();
        return;
      }
      if (event.key!=='Enter'||event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
          event.target?.closest?.('input, textarea, select, a, [contenteditable]')) return;
      const focusedButton=event.target?.closest?.('button');
      if (focusedButton && focusedButton!==confirm && !elements.includes(focusedButton)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && !confirm.disabled) confirm.click();
    }
    function update(){
      const description=describe([...chosen]);
      text.textContent=description.label;
      message.textContent=description.message||'';message.hidden=!description.message;
      if (!mulligan) panel.dataset.outcome=description.outcome;
      confirmInsufficient=!!description.confirmInsufficient;
      warningConfirmed=false;confirm.textContent=confirmCaption;
      confirm.disabled=description.valid===false;
      if(exchange) exchange.disabled=!chosen.size;
    }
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
      const abort=()=>finish(true);
      function finish(cancelled=false){
        signal?.removeEventListener('abort',abort);
        if (!mulligan) document.removeEventListener('keydown',guardKeys,true);
        if (inspecting && dialog.open) dialog.close();
        if (inspectCards) Object.assign(inspectButton,previousInspect);
        elements.forEach((el,i)=>{el.disabled=false;el.removeAttribute('aria-pressed');el.onclick=previous[i];});
        fieldButtons.forEach((b,i)=>b.disabled=disabled[i]);
        panel.remove();for(const [el,inert] of previousInert)el.inert=inert;board.inert=wasBoardInert;resolve(cancelled?null:[...chosen]);
      }
      confirm=button(confirmCaption,()=>{
        if (confirmInsufficient && !warningConfirmed) {
          warningConfirmed=true;
          confirm.textContent='不足したまま確定（Enter）';
          return;
        }
        if(mulligan) chosen.clear();finish();
      });
      panel.append(text,message);
      if (inspectCards) {
        inspectButton.onclick=inspect;
        inspectButton.disabled=false;
      }
      if (!mulligan) {
        confirm.setAttribute('aria-keyshortcuts','Enter');
        document.addEventListener('keydown',guardKeys,true);
      }
      panel.append(confirm);
      if(mulligan){exchange=button('選択したカードを交換',()=>finish());panel.append(exchange);}
      host.append(panel);update();
      if(signal?.aborted)abort();
      else signal?.addEventListener('abort',abort,{once:true});
    });
  }
  function drawAttackArrow(side,slot,targets){
    field.querySelector('.attack-arrow')?.remove();
    if (isBlangdmireField()) return;
    const enemy=side==='player'?'opponent':'player';
    const unit=(who,key)=>field.querySelector('[data-unit-side="'+who+'"][data-unit-slot="'+key+'"]');
    const from=unit(side,slot);
    if(!from) return;
    const x=parseFloat(from.style.left)*matLayout.width/100, y=parseFloat(from.style.top)*matHeight/100;
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 '+matLayout.width+' '+matHeight);svg.setAttribute('aria-hidden','true');svg.classList.add('attack-arrow');
    Object.assign(svg.dataset,{side,from:slot,targets:targets.join(',')});
    for(const target of targets){
      const to=unit(enemy,target);if(!to)continue;
      const dx=parseFloat(to.style.left)*matLayout.width/100-x, dy=parseFloat(to.style.top)*matHeight/100-y;
      const length=Math.hypot(dx,dy)-50,path=document.createElementNS(ns,'path');
      path.setAttribute('transform','translate('+x+' '+y+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')');
      path.setAttribute('d','M45 -4 H'+(length-24)+' v-10 L'+length+' 0 l-24 14 v-10 H45 Z');
      svg.append(path);
    }
    field.append(svg);
  }
  async function moveRearOnBoard(slot,target){
    if(onlineFight)return onlineFight.send({type:'swap',slot});
    if(!battle.moveRear(slot)) return;
    board.inert=true;
    try{await animateRearMove('player',slot,target);}
    finally{render();board.inert=false;}
  }
  async function animateRearMove(side, slot, target) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const direction=side==='player'?1:-1;
    await Promise.all([slot,target].map((key,i)=>{
      const face=fieldUnit(side,key)?.querySelector('.unit-face');
      if(!face)return;
      const dy=direction*(positions[i?slot:target][1]-positions[key][1])*field.clientHeight/962;
      return face.animate([{translate:'0 0'},{translate:direction*(i?-1:1)*field.clientWidth*.035+'px '+dy/2+'px'},{translate:'0 '+dy+'px'}],
        {duration:420,easing:'ease-in-out',fill:'forwards'}).finished;
    }));
  }
  function showGuardCards(attacker, target) {
    const state = battle.state;
    const choices = [];
    const back = () => showGuardCards(attacker, target);
    function addCard(id, location) {
      const card = cards.get(id);
      if (!card || id === onlineFight?.hidden) return;
      choices.push(cardChoice(card, card.name, () => {
        details(card, [button('カード一覧に戻る', back)], {showText:true});
      }, location));
    }
    for (const [side, first] of [['opponent', attacker], ['player', target]]) {
      const units = state[side].field;
      for (const slot of new Set([first, ...Object.keys(units)])) {
        addCard(units[slot], fieldOwnerLabel(side) + '・' + MissionAbilities.slots[slot]);
      }
    }
    const guardians = state.player.guardian ?? state.guarding?.cards.map(card => card.id) ?? [];
    guardians.forEach(id => addCard(id, 'ガーディアン'));
    state.player.hand.forEach(id => addCard(id, '手札'));
    showCardChoices('能力を見る', choices);
  }
  async function chooseGuard(slot,incoming,target,signal) {
    if (!incoming.options.length) return [];
    const base=incoming.defense??battle.power(battle.state.player,target);
    const placed = field.querySelector('.guard-stage, .online-combat-card.guardian-play');
    const existing = battle.state.player.guardian ?? battle.state.guarding?.cards.map(entry=>entry.id) ?? [];
    if (placed) placed.hidden = true;
    try {
      return await selectHand(incoming.options.map(c=>c.index),indices=>{
        const selected = indices.map(index=>incoming.options.find(option=>option.index===index));
        const defense = base + selected.reduce((sum,option)=>sum+option.shield,0);
        const valid = battle.validGuardSelection(incoming.options,indices);
        const possible = defense > incoming.strength || incoming.hitPrevented;
        const perfect = selected.some(option=>option.perfectGuard);
        renderGuardianStack([...existing,...selected.filter(option=>option.source!=='blitz').map(option=>option.id)],'player','guard-selection');
        displayPower({slot:target,targetSlot:slot,units:{player:{[target]:defense},opponent:{[slot]:incoming.strength}}});
        const status = !valid ? 'ガード条件未達' : possible ? 'ガード可能' : 'ガード不足';
        const count = incoming.additional ? '追加 ' + indices.length + '枚' : indices.length + '枚選択';
        let message = perfect && !incoming.hitPrevented ? '完全ガード能力あり' : '';
        if (!valid) {
          const handGuards=selected.filter(option=>option.source==='hand');
          const requiredGrades=Math.max(0,...handGuards.map(option=>option.gradeGroup||0));
          const requiredCards=Math.max(0,...handGuards.map(option=>option.handGroup||0));
          message=new Set(handGuards.map(option=>option.grade)).size<requiredGrades
            ? '異なるグレードの手札を'+requiredGrades+'種類以上選択'
            : '手札を'+requiredCards+'枚以上選択';
        }
        return {label:status+'・'+count, message, valid, outcome:valid&&possible?'possible':'short',
          confirmInsufficient:valid&&!possible&&!perfect&&(indices.length>0||incoming.additional)};
      },incoming.additional?'追加ガードを確定':'ガードを確定', {
        fieldOptions:incoming.options.filter(o=>o.source==='field'), signal,
        inspectCards:() => showGuardCards(slot, target)
      });
    } finally {
      field.querySelector('.guard-selection')?.remove();
      if (placed) placed.hidden = false;
    }
  }
  function chooseAttacker(slot) {
    selected = selected === slot ? null : slot;
    selectedBooster = null;
    updateSelection();
  }
  function previewAttack(targetSlot) {
    if (!selected) {displayPower(null);return;}
    const target = targetSlot && fieldUnit('opponent',targetSlot);
    const available = target?.classList.contains('can-target') ? target :
      field.querySelector('.can-target[data-unit-slot="vanguard"]') || field.querySelector('.can-target');
    const to = available?.dataset.unitSlot;
    if (!to) {displayPower(null);return;}
    const {player,opponent} = battle.state;
    const boost = selectedBooster ? battle.power(player,selectedBooster) : 0;
    displayPower({slot:selected,targetSlot:to,attackSide:'player',
      units:{player:{[selected]:battle.power(player,selected)+boost},opponent:{[to]:battle.power(opponent,to)}}});
  }
  function updateSelection() {
    const available = selected && battle.booster(selected);
    for (const unit of field.querySelectorAll('.unit')) {
      const ownSlot = unit.dataset.slot;
      const chosen = !!ownSlot && (ownSlot === selected || ownSlot === selectedBooster);
      unit.classList.toggle('chosen', chosen);
      if (ownSlot) unit.setAttribute('aria-pressed', String(chosen));
      unit.classList.toggle('can-boost', !!available && ownSlot === available && !chosen);
      const targetSlot = unit.dataset.unitSlot;
      unit.classList.toggle('can-target', !!selected && unit.dataset.unitSide === 'opponent' && !unit.disabled &&
        !battle.state.opponent.locked.has(targetSlot) && !targetSlot.startsWith('back'));
    }
    document.querySelector('#battleStatus').textContent = available && !selectedBooster ? '真後ろを選んでブースト、または相手の前列を選んで攻撃' : selected ? '攻撃する相手の前列ユニットを選択' : '攻撃する自分の前列ユニットを選択';
    previewAttack();
  }
  let statsRenderBattle;
  function unitStatKey(element) {
    const {unitSide,unitSlot,cardId}=element.dataset;
    return unitSide+'|'+unitSlot+'|'+cardId;
  }
  function animateStatGains(unit,gains) {
    const gain=document.createElement('div');
    gain.className='stat-gain';
    gain.setAttribute('aria-hidden','true');
    gain.style.left=unit.style.left;gain.style.top=unit.style.top;
    for (const {kind,text} of gains) {
      const label=document.createElement('span');label.className=kind+'-gain';label.textContent=text;gain.append(label);
    }
    field.append(gain);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return new Promise(resolve=>setTimeout(()=>{gain.remove();resolve();},700));
    }
    for (const {badge} of gains) {
      badge.animate([{scale:'1',filter:'brightness(1)'},{scale:'1.2',filter:'brightness(1.7)'},{scale:'1',filter:'brightness(1)'}],
        {duration:600,easing:'ease-out'});
    }
    return gain.animate([
      {transform:'translate(-50%,-40%) scale(.75)',opacity:0},
      {transform:'translate(-50%,-95%) scale(1.12)',opacity:1,offset:.2},
      {transform:'translate(-50%,-110%) scale(1)',opacity:1,offset:.72},
      {transform:'translate(-50%,-145%) scale(1)',opacity:0}
    ],{duration:950,easing:'ease-out',fill:'both'}).finished.catch(()=>{}).finally(()=>gain.remove());
  }
  function displayPower(reading,previousStats,unitStats = reading?.unitStats) {
    powerPanel.hidden = !selected && !reading;
    attackPowerWarning.hidden = reading?.attackSide !== 'player' ||
      !(reading.units.player[reading.slot] < reading.units.opponent[reading.targetSlot]);
    const animations=[];
    for (const side of ['opponent','player']) {
      const slot = side === 'player' ? (reading?.slot || selected) : reading?.targetSlot;
      const data = battle.state[side];
      for (const element of field.querySelectorAll('[data-unit-side=' + side + ']')) {
        const key = element.dataset.unitSlot;
        const badge = element.querySelector('.power');
        const criticalBadge=element.querySelector('.critical-badge');
        badge.hidden = data.locked.has(key);
        const stats = unitStats?.[side]?.[key];
        const printedPower = Number(cards.get(element.dataset.cardId)?.power) || 0;
        const shownPower = Number(element.dataset.actualPower ?? printedPower);
        const shownCritical = Number(element.dataset.actualCritical ?? 1);
        const actualPower = unitStats ? stats?.power ?? shownPower : battle.power(data,key);
        const critical = unitStats ? stats?.critical ?? shownCritical : battle.skills?.critical(data,key) ?? 1+(data.critical[key]||0);
        const previous = previousStats?.get(unitStatKey(element));
        const previousPower=previous?.power ?? (previousStats
          ? printedPower
          : Number(element.dataset.actualPower));
        const previousCritical=previous?.critical ?? (previousStats ? 1 : Number(element.dataset.actualCritical));
        element.dataset.actualPower=actualPower;
        element.dataset.actualCritical=critical;
        const value = reading?.units[side][key] ?? actualPower;
        badge.textContent = value.toLocaleString();
        criticalBadge.textContent='★ '+critical;
        criticalBadge.setAttribute('aria-label','クリティカル '+critical);
        criticalBadge.hidden=critical<=1||badge.hidden||badge.style.visibility==='hidden';
        const gains=[];
        if (Number.isFinite(previousPower) && actualPower>previousPower && !badge.hidden && badge.style.visibility!=='hidden') {
          gains.push({kind:'power',badge,text:'+'+(actualPower-previousPower).toLocaleString()});
        }
        if (Number.isFinite(previousCritical) && critical>previousCritical && !criticalBadge.hidden) {
          gains.push({kind:'critical',badge:criticalBadge,text:'★ クリティカル +'+(critical-previousCritical)});
        }
        if (gains.length && !isBlangdmireField()) animations.push(animateStatGains(element,gains));
      }
      document.querySelector('#power-' + side).hidden = !slot;
      if (!slot) continue;
      const element = fieldUnit(side,slot);
      const unit = cards.get(element?.dataset.cardId ?? data.field[slot]);
      const panel = document.querySelector('#power-' + side);
      panel.querySelector('small').textContent = unit?.name || '未配置';
      const power = Number(element?.dataset.actualPower ?? unit?.power ?? 0);
      const boost = side === 'player' && selectedBooster ? battle.power(data,selectedBooster) : 0;
      const value = reading?.units[side][slot] ?? power + boost;
      panel.querySelector('b').textContent = unit ? value.toLocaleString() : '—';
      const criticalReading=panel.querySelector('.critical-reading');
      criticalReading.hidden=!unit;
      criticalReading.textContent=unit?'クリティカル '+(element?.dataset.actualCritical ?? 1):'';
      if (!reading) {
        const badge = field.querySelector('[data-slot=' + slot + '] .power');
        if (badge) badge.textContent = value.toLocaleString();
        continue;
      }

    }
    const finished = Promise.all(animations);
    if (animations.length) {
      let pending = activeStatGains.get(battle);
      if (!pending) activeStatGains.set(battle, pending = new Set());
      pending.add(finished);
      const settle = () => pending.delete(finished);
      void finished.then(settle, settle);
    }
    return finished;
  }
  let energyRenderBattle;
  function burstEnergy(node, side) {
    if (isBlangdmireField() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
  function renderCrestLanes() {
    const source = mission || practiceSource;
    const arena = field.closest('.arena');
    arena.querySelectorAll('.crest-lane').forEach(lane => {
      const side = lane.dataset.side, el = lane.querySelector('.energy-generator');
      const next = battle?.state[side]?.energy || 0;
      if (el && energyRenderBattle === battle && next < Number(el.dataset.energy)) {
        [...el.querySelectorAll('.energy-orb')].slice(next).forEach(orb => burstEnergy(orb, side));
      }
      lane.remove();
    });
    energyRenderBattle = battle;
    for (const side of ['player','opponent']) {
      const who = battle?.state[side];
      const lane = document.createElement('div');
      lane.className = 'crest-lane';
      lane.dataset.side = side;
      board.append(lane);
      const crest = cards.get(who.ahshaCrest || who.crest);
      if (crest && crest.name !== 'エネルギージェネレーター') {
        const slot = who.ahshaCrest ? 'ahshaCrest' : 'crest';
        const crestButton = button('',()=>{
          const rules = side==='player' ? mainCardAbilities(slot) : [];
          return rules.length ? activateMainCard(crest,slot,rules) : details(crest);
        });
        crestButton.className = 'fighter-crest';
        crestButton.dataset.cardId = crest.cardId;
        if (side === 'player') crestButton.dataset.abilitySlot = slot;
        const art = new Image();
        setCardImage(art,crest.image);
        art.alt = crest.name;
        crestButton.append(art);
        lane.append(crestButton);
      }
      if (who.gospelRideStarter && !who.generatorActive) continue;
      const deck = source?.[side];
      const ids = [battle?.state[side]?.generator, deck?.editorDeck?.ride?.crest, ...(deck?.ride || []).map(e => e.cardId)];
      const generator = ids.map(id => cards.get(id)).find(card => card?.name === 'エネルギージェネレーター');
      if (!generator) continue;
      const el = button('', () => {
        const rules=side==='player'?mainCardAbilities('crest'):[];
        return rules.length?activateMainCard(generator,'crest',rules):details(generator);
      });
      el.className = 'energy-generator generator-' + side;
      el.dataset.cardId = generator.cardId;
      if (side === 'player') el.dataset.abilitySlot = 'crest';
      const image = new Image();
      setCardImage(image, generator.image);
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
      lane.append(el);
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
      const img=new Image();setCardImage(img, backImage);img.alt='';return img;
    }));
  }
  function renderTurnHeader(turn, turnNumber, phase, result) {
    const header = document.querySelector('.phase');
    header.dataset.turn = turnNumber ? turn : 'setup';
    const digits = '零一二三四五六七八九';
    const turnLabel = turnNumber > 0 && turnNumber < 10000
      ? [[1000,'千'],[100,'百'],[10,'十'],[1,'']].map(([unit,label]) => {
        const digit = Math.floor(turnNumber / unit) % 10;
        return digit ? (digit === 1 && unit > 1 ? '' : digits[digit]) + label : '';
      }).join('')
      : String(turnNumber);
    header.querySelector('small').textContent = turnNumber
      ? '第' + turnLabel + 'ターン/' + (turn === 'player' ? '自分のターン' : '相手のターン') : 'ファイト準備';
    header.querySelector('h1').textContent = result ? '結果' : phaseNames[phase] ||
      ({setup:'準備',start:'ターン開始',stand:'スタンド',draw:'ドロー'}[phase] || phase);
  }
  function renderCircleStack(side, slot, attached, occupied) {
    const who = battle.state[side], enemy = battle.state[side === 'player' ? 'opponent' : 'player'];
    const markers = (who.markers?.[slot] || []).flatMap(id => {
      const card = cards.get(id);
      return card ? [{card, label:VGCardMetadata.isKakugetsuOrder(card) ? '赫月マーカー' : card.name}] : [];
    });
    if (who.ryujuMarkers?.has(slot)) {
      markers.push({card:cards.get(who.ryujuMarkerArt?.[slot]),label:'龍樹マーカー'});
    }
    const ownCount = who.infiniteMarkers?.own?.[slot] || 0, enemyCount = enemy.infiniteMarkers?.enemy?.[slot] || 0;
    if (ownCount) markers.push({label:'無限鱗粉マーカー', context:(side === 'player' ? '自分' : '相手') + 'が配置 ×' + ownCount});
    if (enemyCount) markers.push({label:'無限鱗粉マーカー', context:(side === 'player' ? '相手' : '自分') + 'が配置 ×' + enemyCount});
    if (!markers.length && !attached.length) return;

    const title = (side === 'player' ? '自分の' : '相手の') + MissionAbilities.slots[slot] + 'のカードとマーカー';
    const inspect = () => {
      const choices = [...attached, ...markers].map(({card,label,context}) => {
        if (card) return cardChoice(card, card.name, () => details(card), context || (label !== card.name ? label : ''));
        const detail = document.createElement('span');
        detail.className = 'circle-marker-detail';
        detail.textContent = label + (context ? '（' + context + '）' : '');
        return detail;
      });
      const close = button('閉じる', () => dialog.close());
      showCardChoices(title, choices, [close]);
      if (!choices.some(choice => choice.tagName === 'BUTTON')) close.focus();
    };
    if (markers.length) {
      const layers = occupied ? document.createElement('div') : button('', inspect);
      layers.className = 'circle-stack circle-markers' + (side === 'opponent' ? ' opponent-markers' : '');
      if (occupied) layers.setAttribute('aria-hidden', 'true');
      else layers.setAttribute('aria-label', title);
      placeOnMat(layers,circlePosition(side,slot));
      for (const {card, context} of markers) {
        const layer = card ? new Image() : document.createElement('span');
        if (card) { setCardImage(layer, card.image); layer.alt = ''; }
        else if (context) layer.className = 'scale-marker';
        layers.append(layer);
      }
      field.append(layers);
    }
    return inspect;
  }
  function appendUnderCards(unit, materials) {
    for (const card of materials) {
      if (!card) continue;
      const under = new Image();
      under.className = 'unit-under';
      setCardImage(under, card.image);
      under.alt = '';
      unit.append(under);
    }
  }
  function refreshDropPile(side, ids) {
    field.querySelector('.board-pile.drop[data-side="'+side+'"]')?.remove();
    renderPile(ids,'drop',side === 'player' ? 1 : -1);
  }
  function render(openingStage, previewHands, dropPreview) {
    const previousStats=statsRenderBattle===battle
      ? new Map([...field.querySelectorAll('[data-unit-side][data-unit-slot]')].map(unit=>[unitStatKey(unit),{power:Number(unit.dataset.actualPower),critical:Number(unit.dataset.actualCritical)}]))
      : undefined;
    if (statsRenderBattle!==battle) field.querySelectorAll('.stat-gain').forEach(el=>el.remove());
    statsRenderBattle=battle;
    handSelection = null;
    handAction.hidden = true;
    selected = null; selectedBooster = null; inspected = null; inspectButton.disabled = true;
    renderCrestLanes();
    field.querySelectorAll('.unit, .board-pile, .call-slot, .circle-stack').forEach(el=>el.remove()); hand.replaceChildren();
    const state = battle.state;
    const sides = [['player',1],['opponent',-1]];
    updateArmLayout(sides.flatMap(([side])=>Object.keys(state[side].arms || {}).map(armSide=>({side,armSide}))));
    const hands = previewHands || {player:state.player.hand, opponent:state.opponent.hand};
    const visibleResult = !previewHands && visibleFightResults.has(battle) ? state.result : '';
    renderTurnHeader(state.turn, previewHands ? 0 : state.turnNumber, previewHands ? 'setup' : state.phase,
      visibleResult);
    document.querySelector('.phase span').textContent = onlineFight ? mission.title : mission.character ? mission.character+'とのファイト' : training ? '練習盤面' : mission.title;
    if (!state.result || visibleResult) {
      document.querySelector('#battleStatus').textContent = visibleResult || '前列のユニットを選んでアタック';
    }
    const playable=onlineFight ? !previewHands && onlineFight.canAct : !abilityDemo && (training || ready()) && !state.result && state.turn==='player';
    advance.hidden=!playable || !['ride','main','battle',...(onlineFight?['end']:[])].includes(state.phase);
    const canStride = playable && state.phase==='ride' && battle.hasStrideOption();
    advance.textContent={ride:canStride?'超越ステップへ':'ライドをスキップ',main:'メイン終了',battle:'バトルフェイズを終了',end:'ターン終了'}[state.phase] || '';
    rideButton.hidden=!playable || state.phase!=='ride' || !battle.hasRideOption();
    if(playable && state.phase==='main') document.querySelector('#battleStatus').textContent='カードを選んで能力を使用／手札からコール／リアガードを前後に移動';
    if(playable && state.phase==='ride') document.querySelector('#battleStatus').textContent='ライドするかスキップしてください';
    for (const [side, direction] of sides) {
      const data = state[side];
      const hud = document.querySelector('.' + side + '.hud');
      let soulButton = hud.querySelector('.soul-button');
      if (!soulButton) {
        soulButton = button('', () => showSoul(side));
        soulButton.className = 'soul-button';
        if (side === 'player') soulButton.dataset.abilityZone = 'soul';
        hud.append(soulButton);
      }
      soulButton.textContent = 'ソウル ' + data.soul.length + '枚';
      let giftButton = hud.querySelector('.gift-button');
      if (data.gifts.length && !giftButton) {
        giftButton = button('', () => {
          const gifts = battle.state[side].gifts;
          const markers = gifts.filter(gift => cards.has(gift.cardId)).map(gift =>
            cardChoice(cards.get(gift.cardId),gift.type,()=>details(cards.get(gift.cardId))));
          if (markers.length) showCardChoices('イマジナリーギフト',markers);
          else show('イマジナリーギフト',gifts.map(gift=>gift.type).join(' ／ '),null);
        });
        giftButton.className = 'gift-button';
        hud.append(giftButton);
      }
      if (giftButton) {
        giftButton.hidden = !data.gifts.length;
        giftButton.textContent = 'ギフト ' + data.gifts.length + '枚';
      }
      renderGZone(side,data);
      renderOrders(data.order,direction);
      for (const [armSide,{id}] of Object.entries(data.arms || {})) renderArm(side,armSide,id);
      hiddenPile(data.deck,direction,false);
      if (mission?.learnRules?.useRideDeck !== false) hiddenPile(data.rideDeck,direction,true,data.rideDeckFaceUp);
      renderPile(data.damage,'damage',direction,data.damageDown);
      renderPile(dropPreview?.side === side ? data.drop.slice(0,dropPreview.count) : data.drop,'drop',direction);
      renderPile(data.bind||[],'bind',direction,data.bindDown);renderPile(data.removed||[],'removed',direction);
      renderPile(data.gauge||[],'gauge',direction,data.gaugeDown);
      for (const slot of Object.keys(positions)) {
        if (slot==='vanguard' && openingStage==='waiting') continue;
        const card = cards.get(data.field[slot]);
        const attachmentGroups = [
          [data.fusedUnits?.[slot], '魔獣合成'],
          [data.dressUnits?.[slot]?.cards, 'ドレス元'],
          [slot==='vanguard'&&data.heart?[data.heart.id]:[], 'ハーツ']
        ];
        const attached = data.locked.has(slot) ? [] : attachmentGroups.flatMap(([ids,context]) => (ids || []).flatMap(id => {
          const material = cards.get(id);
          return material ? [{card:material, label:material.name, context}] : [];
        }));
        const openStack = slot==='vanguard'&&!data.heart?undefined:renderCircleStack(side, slot, attached, !!card && !data.locked.has(slot));
        if (!card) continue;
        const locked = data.locked.has(slot);
        const faceDownStarter = slot === 'vanguard' && openingStage === 'faceDown';
        const el = button('', async () => {
          if (locked) return details(card);
          const main = playable && side==='player' && state.phase==='main';
          const rules = main ? mainCardAbilities(slot) : [];
          if (!rules.length && selectForDetails(el,card,openStack)) return;
          if (rules.length && inspected?.element !== el) selectForDetails(el,card,openStack);
          if (handSelection) {
            handSelection = null; handAction.hidden = true;
            hand.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
            field.querySelectorAll('.call-slot').forEach(target=>target.remove());
          }
          field.querySelector('.rear-move-target')?.remove();
          if(main){
            const target=battle.rearMoveTarget(slot);
            const move=target ? () => {
              const swap=!!data.field[target];
              const move=button('',()=>moveRearOnBoard(slot,target));
              move.className='call-slot rear-move-target';
              placeOnMat(move,circlePosition(side,target));
              move.setAttribute('aria-label',swap?'前後のリアガードを入れ替える':'リアガードを移動');
              field.append(move);
              document.querySelector('#battleStatus').textContent=swap?'光っているサークルを選んで前後を入れ替え':'光っているサークルを選んで移動';
            } : null;
            if(rules.length) await activateMainCard(card,slot,rules,move);
            else if(move) move();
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
          previewAttack(slot);
          if (onlineFight) return onlineFight.send({type:'attack', from:selected, to:slot, boost:!!selectedBooster});
          const sequence = await resolveAttack(view=>battle.attack(selected,!!selectedBooster,slot,undefined,chooseTrigger,view));
          if (state.result) return finish();
          if (!sequence) return;
          field.querySelectorAll('.chosen,.can-target,.can-boost').forEach(unit=>unit.classList.remove('chosen','can-target','can-boost'));
          for (const unit of field.querySelectorAll('[data-slot]')) {
            unit.classList.toggle('rested', state.player.rested.has(unit.dataset.slot));
          }
          render();
          if (!battle.attackers().length) await phase('end');
        });
        el.disabled = faceDownStarter || Boolean(onlineFight && card.cardId === onlineFight.hidden);
        el.className = 'unit' + (direction < 0 ? ' opponent-unit' : '');
        el.classList.toggle('is-locked', locked);
        el.dataset.unitSide = side; el.dataset.unitSlot = slot; el.dataset.cardId = card.cardId;
        if (side === 'player' && !locked && !faceDownStarter) el.dataset.abilitySlot = slot;
        if (playable && state.phase === 'battle' && side === 'opponent' && !locked && !slot.startsWith('back')) {
          const compareTarget = () => { if (!board.inert && selected) previewAttack(slot); };
          const compareDefault = () => { if (!board.inert && selected) previewAttack(); };
          el.addEventListener('pointerenter',compareTarget);
          el.addEventListener('focus',compareTarget);
          el.addEventListener('pointerleave',compareDefault);
          el.addEventListener('blur',compareDefault);
        }
        if (locked && !el.disabled) el.title = card.name + '（呪縛）';
        else if(battle.skills?.isFriend(data,slot))el.title=card.name+'（友達）';
        if (direction === 1) el.dataset.slot = slot;
        if (data.rested.has(slot)) el.classList.add('rested');
        placeOnMat(el,circlePosition(side,slot));
        const img = new Image(); img.className = 'unit-face'; setCardImage(img, locked ? backImage : card.image);
        img.alt = locked ? (el.disabled ? '呪縛カード' : card.name + '（呪縛）') : card.name;
        const power = document.createElement('span'); power.className='power'; power.textContent=battle.power(data,slot).toLocaleString();
        const criticalBadge=document.createElement('span');criticalBadge.className='critical-badge';criticalBadge.hidden=true;
        if (faceDownStarter) {
          setCardImage(img, backImage);
          img.alt='裏向きのファーストヴァンガード';
          power.style.visibility='hidden';
        }
        el.append(img,power,criticalBadge);
        appendUnderCards(el, attached.map(entry => entry.card));
        field.append(el);
      }
      document.querySelector((direction>0?'.player':'.opponent')+'.hud span').textContent =
        'DAMAGE '+data.damage.length+' / 6　手札 '+hands[side].length;
    }
    const statAnimations=displayPower(null,previousStats);
    renderEnemyHand(hands.opponent.length);
    hands.player.forEach((id,index)=>{
      const card=cards.get(id), el=button('',()=>{const riding = state.phase === 'ride' && battle.canRide(id, false);
        const normalOrder = battle.skills.normalOrderRule(index);
        const rules=mainCardAbilities('hand:'+index);
        if(!rules.length&&selectForDetails(el,card))return;
        const selectHand=()=>{
        if (!playable || !(riding || battle.canCall(index) || battle.canSetOrder(index) || normalOrder)) {
          handSelection = null; handAction.hidden = true;
          hand.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
          field.querySelectorAll('.call-slot').forEach(target=>target.remove());
          return;
        }
        field.querySelectorAll('.call-slot').forEach(slot => slot.remove());
        hand.querySelectorAll('[aria-pressed="true"]').forEach(item => item.setAttribute('aria-pressed','false'));
        el.setAttribute('aria-pressed','true');
        handSelection = {index, id};
        handAction.textContent = riding ? '選択した手札でライド（R）' : normalOrder ? 'オーダーをプレイ（C）' : battle.canSetOrder(index) ? 'オーダーを置く（C）' : 'コール先を選ぶ（C）';
        handAction.hidden = false;
        document.querySelector('#battleStatus').textContent = card.name + (riding ? '：Rキーでライド' : normalOrder ? '：Cキーでオーダーをプレイ' : battle.canSetOrder(index) ? '：Cキーでオーダーを配置' : '：Cキーでコール先を選択');
        if (riding || battle.canCall(index)) showPlacementTargets(index,riding);
        };
        if(rules.length){const label=normalOrder?'オーダーをプレイ':battle.canSetOrder(index)?'オーダーを置く':'コールする';return activateMainCard(card,'hand:'+index,rules,(battle.canCall(index)||battle.canSetOrder(index)||normalOrder)?selectHand:null,label);}
        selectHand();
      }), img=new Image();
      el.dataset.abilitySlot = 'hand:'+index;
      setCardImage(img, card.image); img.alt=card.name; el.append(img); hand.append(el);
    });
    if (!previewHands) refreshMainAbilityHighlights();
    return statAnimations;
  }
  const playmat = 'mission-playmat.svg';
  const battleSky = board.querySelector('.battle-sky');
  const battleMat = document.createElement('div');
  battleMat.className = 'battle-mat';
  const matPieces = ['left','center','right'].map(piece=>{
    const image=new Image();image.src=playmat;image.className='battle-background';image.dataset.matPiece=piece;
    image.alt=piece==='center'?'対戦盤面':'';
    battleMat.append(image);
    return image;
  });
  const blangdmireSky = board.querySelector('.blangdmire-sky');
  const blangdmireMat = document.createElement('span');
  blangdmireMat.className = 'blangdmire-white blangdmire-mat';
  blangdmireMat.setAttribute('aria-hidden','true');
  field.append(battleMat,blangdmireMat);
  new ResizeObserver(() => {
    if (!battle || board.hidden) return;
    for (const side of ['player','opponent']) {
      if (hasGZone(battle.state[side]) && battle.state[side].order.length) refreshOrderPiles(side);
    }
  }).observe(field);
  async function hideRideDeckZone() {
    const response = await fetch(playmat);
    if (!response.ok) throw Error('対戦盤面を読み込めませんでした。');
    const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
    svg.querySelector('[data-zone="ride-deck"]')?.remove();
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
    try {
      for (const image of matPieces) image.src=url;
      await Promise.all(matPieces.map(image=>image.decode()));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const helpButton = document.querySelector('#help');
  helpButton.hidden = ['online', 'npc'].includes(params.get('free')) || params.has('learn');
  helpButton.onclick = help;
  closeDetail.onclick = () => { if (!closeDetail.hidden) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (closeDetail.hidden) event.preventDefault(); });
  dialog.onclick = event => {
    if (closeDetail.hidden || event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
  for (const link of document.querySelectorAll('#return, #learn-return')) {
    link.onclick = event => {
      if (!insideFightViewport) return;
      event.preventDefault();
      leaveFight(link.href);
    };
  }
  const full=document.querySelector('#fullscreen');
  full.hidden=window.parent!==window||!document.documentElement.requestFullscreen;
  full.onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  document.addEventListener('fullscreenchange',()=>full.textContent=document.fullscreenElement?'全画面を解除':'全画面にする');

  function setOpponentHud(name, face) {
    const hud = document.querySelector('.opponent.hud');
    hud.classList.add('learn-hud');
    hud.querySelector('b').textContent = name;
    if (face) {
      const portrait = new Image();
      portrait.src = face;
      portrait.alt = name;
      hud.append(portrait);
    }
  }

  async function startOnlineFight() {
    const lobby = 'free-fight.html?mode=online';
    const controls = document.querySelector('.controls');
    const status = text => { document.querySelector('#battleStatus').textContent = text; };
    const opponentName = document.querySelector('.opponent.hud b');
    const invite = document.querySelector('#online-room-invite');
    const passcode = document.querySelector('#online-room-code');
    const checks = createCheckPresentation();
    let decision, shown, guard, lastCue = 0;
    let presenting = false, stoodUp = false, jankenAcknowledged = false, dealt = false;
    const code = params.get('room') || '';

    function handsAt(snapshot) {
      const ours = snapshot.players[snapshot.you].piles.hand;
      const theirs = snapshot.players[1 - snapshot.you]?.piles.hand || 0;
      return {player:ours.map(card => card.id), opponent:Array(theirs).fill(onlineFight.hidden)};
    }

    async function dealOpening(next, signal) {
      const initial = handsAt(next);
      const preview = {player:[], opponent:[]};
      const wasInert = board.inert;
      board.inert = true;
      try {
        for (const [index, id] of initial.player.entries()) {
          if (signal.aborted) return;
          render('waiting', preview);
          await animateTurnDraw('player', id, 280);
          preview.player.push(id);
          if (index < initial.opponent.length) preview.opponent.push(onlineFight.hidden);
        }
        if (!signal.aborted) {
          render('waiting', initial);
          dealt = true;
        }
      } finally { board.inert = wasInert; }
    }

    async function chooseOnline(next, signal) {
      if (next.stage === 'opening') {
        const game = next.janken;
        if (game) {
          const {result} = game, you = next.you;
          const first = game.first === undefined ? result?.winner ?? null : game.first;
          const context = {result, you, signal};
          if (result?.winner == null) {
            const hand = await pickJankenChoice('じゃんけん', jankenMessage(result), FreeFightJanken.hands, context);
            return hand && {type:'janken', round:game.round, hand};
          }
          if (first === null) {
            const choices = result.winner === you ? FreeFightJanken.orders : [];
            const order = await pickJankenChoice('じゃんけんの結果', jankenWinMessage(result.winner, you), choices,
              {...context, onLeave:choices.length ? undefined : exit});
            return order && {type:'jankenOrder', round:game.round, order};
          }
          if (!jankenAcknowledged) {
            await pickJankenChoice('先攻・後攻が決まりました', jankenOrderMessage(first, you),
              [{label:'手札の引き直しへ', value:true}], context);
            if (signal.aborted) return null;
            jankenAcknowledged = true;
          }
        }
        if (!dealt) await dealOpening(next, signal);
        if (signal.aborted) return null;
        const keys = next.players[next.you].piles.hand.map(card => card.key);
        const selected = await selectHand(keys.map((_, index) => index), indices => ({label:'引き直す ' + indices.length + '枚'}),
          '手札を確定', {mulligan:true, signal});
        return selected && {type:'mulligan', keys:selected.map(index => keys[index])};
      }
      const prompt = next.prompt;
      if (prompt.strideCost) {
        const options = prompt.options.map((option,index)=>({...option,value:index}));
        const selected = await pickStrideCost(prompt.title,options,prompt.strideCost,prompt.source,signal);
        return signal.aborted ? null : {type:'choose',values:selected.map(option=>option.value)};
      }
      if (prompt.guard) {
        const {slot, target, ...guard} = prompt.guard;
        const selected = await chooseGuard(slot, {...guard, options:prompt.options}, target, signal);
        return selected && {type:'choose', values:prompt.options.flatMap((option, index) => selected.includes(option.index) ? [index] : [])};
      }
      if (prompt.multiple) {
        const rows = prompt.options.map((option, index) => {
          const label = document.createElement('label'), check = document.createElement('input');
          label.className = 'online-guard-option';
          check.type = 'checkbox';
          label.append(check, option.label);
          return {label, check, index};
        });
        let values = [];
        show(prompt.title, '', null, [...rows.map(row => row.label), button('ガードを確定', () => {
          values = rows.flatMap(row => row.check.checked ? [row.index] : []);
          dialog.close();
        })], {explicitChoice:true});
        await waitForDetailClose(signal);
        return signal.aborted ? null : {type:'choose', values};
      }
      const candidates = prompt.options.map((option, index) => ({
        ...option, value:index, side:option.side ? onlineSide(option.side) : 'player',
        element:option.zone === 'damage' ? cueSource(onlineSide(option.side), 'damage', option.index) : undefined
      }));
      const fieldTargets = candidates.every(option => option.zone === 'field' &&
        fieldUnit(option.side, option.slot) && option.id);
      const damageTargets = candidates.every(option => option.zone === 'damage' && option.element && !isFaceDownDamage(option));
      const circles = prompt.circles || candidates.every(option => positions[option.slot] && !option.id && option.zone !== 'damage');
      if (fieldTargets || damageTargets || circles) {
        let selected;
        if (circles) {
          selected = await pickCallCircle(candidates, {title:prompt.title, signal, callId:prompt.callId, source:prompt.source,
            cancelLabel:prompt.optional ? prompt.skipLabel || '選ばずに進む' : null});
        } else {
          const items = prompt.optional ? [...candidates, {skip:true}] : candidates;
          selected = await pickFieldUnit(prompt.title, candidates[0].side, items,
            {skipLabel:prompt.skipLabel || '使わない',required:!prompt.optional,signal,source:prompt.source});
        }
        return signal.aborted ? null : {type:'choose', values:selected?.value === undefined ? [] : [selected.value]};
      }
      const options = candidates.map(option => abilityChoiceItem(option, option.value));
      const value = await pickAbilityOption(prompt.title, '', options, prompt.optional ? prompt.skipLabel || '使わない' : null,
        {groupByZone:prompt.groupByZone, signal, source:prompt.source});
      return signal.aborted ? null : {type:'choose', values:value === undefined || value === null ? [] : [value]};
    }

    function startDecision(next) {
      if (decision || !(next.prompt || next.stage === 'opening' && !next.players[next.you].ready)) return;
      if (next.janken?.submitted && next.janken.result?.winner == null) return;
      const controller = new AbortController();
      decision = controller;
      const run = async () => {
        try {
          const action = await chooseOnline(next, controller.signal);
          if (controller.signal.aborted) return;
          decision = null;
          if (action && !await onlineFight.send(action) && !onlineFight.disconnected && onlineFight.state.version === next.version) {
            startDecision(next);
          }
        } catch (error) {
          status(error.message);
        } finally {
          if (decision === controller) decision = null;
        }
      };
      void run();
    }

    function onlineSide(side) {
      return onlineFight.side(side === 'player' ? 0 : 1);
    }

    function onlineReading(reading) {
      if (!reading) return reading;
      const unitStats = onlineUnitStats(reading.unitStats);
      if (onlineFight.state.you === 0) return {...reading,unitStats};
      return {...reading, slot:reading.targetSlot, targetSlot:reading.slot, unitStats,
        attackSide:reading.attackSide && onlineSide(reading.attackSide),
        units:{player:reading.units.opponent, opponent:reading.units.player}};
    }

    function onlineUnitStats(unitStats) {
      if (!unitStats) return {};
      return onlineFight.state.you === 0 ? unitStats : {player:unitStats.opponent, opponent:unitStats.player};
    }

    function onlineCheckResult(cue) {
      const reading = onlineReading(cue.reading);
      return {reading, damageIndex:cue.damageIndex, unitStats:reading?.unitStats ?? onlineUnitStats(cue.unitStats)};
    }

    function cueSource(side, zone, index, slot) {
      if (zone === 'field') return fieldUnit(side, slot)?.querySelector('.unit-face');
      if (zone === 'deck' || zone === 'ride') {
        const pile = zone === 'ride' ? 'rideDeck' : zone;
        return field.querySelector('.hidden-pile[data-side="'+side+'"][data-zone="'+pile+'"] img');
      }
      if (zone === 'damage') return field.querySelector('.board-pile.damage[data-side="'+side+'"] img[data-pile-index="'+index+'"]');
      return handCard(side, index);
    }

    async function playPlacement(cue, side) {
      if (!cards.has(cue.id)) return;
      const start = cueSource(side, cue.zone, cue.index)?.getBoundingClientRect();
      const previous = fieldUnit(side,cue.slot);
      for (const source of cue.materials || []) fieldUnit(side, source)?.remove();
      const unit = placePresentationUnit(side,cue.slot,cue.id,cue.dressCards);
      await animatePlacement(side,cue.slot,start,unit,previous,cue.retired);
    }

    async function playCheckResult(cue, side) {
      const {reading, damageIndex, unitStats} = onlineCheckResult(cue);
      if (!cue.skipTrigger) await displayPower(reading, undefined, unitStats);
      if (damageIndex === undefined) return;
      const direction = side === 'player' ? 1 : -1;
      const flyer = document.createElement('div');
      flyer.className = 'check-flight';
      flyer.style.visibility = 'visible';
      Object.assign(flyer.style, checkRevealPosition(direction));
      const face = portraitPileArt(cards.get(cue.id));
      face.classList.add('check-face');
      flyer.append(face);
      field.append(flyer);
      try {
        await face.firstElementChild.decode().catch(()=>{});
        await landCheck(flyer, direction, damageIndex);
      }
      finally { flyer.remove(); }
    }

    async function playCues(cues, opening) {
      const wasInert = board.inert;
      const hands = handsAt(shown);
      const damage = Object.fromEntries(['player', 'opponent'].map(side => {
        const seat = side === 'player' ? shown.you : 1 - shown.you;
        return [side, [...(shown.players[seat]?.piles.damage || [])]];
      }));
      const drops = Object.fromEntries(['player', 'opponent'].map(side => {
        const seat = side === 'player' ? shown.you : 1 - shown.you;
        return [side, (shown.players[seat]?.piles.drop || []).map(card=>card.id)];
      }));
      function placeDrop(side,id) {
        if (!id || isExternalCard(id)) return;
        drops[side].push(id);
        refreshDropPile(side,drops[side]);
      }
      function refreshDamage(side) {
        field.querySelector('.board-pile.damage[data-side="'+side+'"]')?.remove();
        const pile = damage[side];
        const down = new Set(pile.flatMap((card, index) => card.down ? [index] : []));
        renderPile(pile.map(card => card.id || onlineFight.hidden), 'damage', side === 'player' ? 1 : -1, down);
      }
      function placeDamage(result, side) {
        if (result?.damageIndex === undefined) return;
        if (result.damageIndex > damage[side].length) return;
        damage[side][result.damageIndex] = {id:result.id};
        refreshDamage(side);
      }
      board.inert = true;
      try {
        let standUp = opening;
        field.querySelectorAll('.online-combat-card').forEach(node => node.remove());
        for (let i = 0; ; i++) {
          if (i === cues.length) {
            const queued = (onlineFight.state.presentation || []).filter(cue => cue.seq > lastCue);
            if (!queued.length) break;
            lastCue = queued.at(-1).seq;
            cues.push(...queued);
          }
          const cue = cues[i], side = cue.side && onlineSide(cue.side);
          if (standUp && cue.type !== 'mulligan') {
            await standUpVanguards(hands);
            board.inert = true;
            standUp = false;
          }
          switch (cue.type) {
            case 'mulligan': {
              const returned = cue.returned || hands[side].slice(-cue.count).map((id, index) => ({
                id, index:hands[side].length - cue.count + index
              }));
              const drawn = cue.drawn || Array(cue.count).fill(onlineFight.hidden);
              const indices = new Set(returned.map(card => card.index));
              const motions = returned.map(({id, index}) => {
                const sourcePoint = abilityPoint(side, 'hand', index);
                const item = handCard(side, index);
                if (item) item.style.visibility = 'hidden';
                return {side, id, sourcePoint, from:'hand', to:'deck'};
              });
              await animateSkillMotions(motions);
              hands[side] = hands[side].filter((_, index) => !indices.has(index));
              render('waiting', hands);
              await animateSkillMotions([{side, shuffle:true}]);
              for (const id of drawn) {
                await animateTurnDraw(side, id, 520);
                hands[side].push(id);
                render('waiting', hands);
              }
              break;
            }
            case 'turn':
              renderTurnHeader(side, cue.turnNumber ?? battle.state.turnNumber, 'start');
              await announce(side === 'player' ? 'あなたのターン' : '相手のターン', '', 780, side);
              renderTurnHeader(side, cue.turnNumber ?? battle.state.turnNumber, 'stand');
              await animateTurnStand(side, cue.stood, cue.stoodOrders);
              break;
            case 'unlock':
              await animateUnlock(side,cue.slots);
              break;
            case 'blangdmireField':
              await animateBlangdmireField(side, {expired:cue.expired});
              break;
            case 'draw':
              if (cue.turnNumber) renderTurnHeader(side, cue.turnNumber, 'draw');
              await animateTurnDraw(side, cue.id);
              break;
            case 'phase':
              renderTurnHeader(side, cue.turnNumber ?? battle.state.turnNumber, cue.phase);
              await announce(phaseNames[cue.phase], '', 780, side);
              break;
            case 'place':
              await playPlacement(cue, side);
              if (cue.retired) placeDrop(side,cue.retired);
              break;
            case 'setOrder':
              await moveToZone(cue.id, cueSource(side, 'hand', cue.index), side, 'order', cue.orderIndex);
              break;
            case 'swap':
              await animateRearMove(side, cue.slot, cue.target);
              break;
            case 'skill':
              await withSkillPresentation({...cue, side}, async () => {
                if (cue.motions?.length) {
                  await animateSkillMotions(cue.motions.map(motion => ({...motion, side:onlineSide(motion.side), prisonSide:motion.prisonSide?onlineSide(motion.prisonSide):undefined,
                    ...(motion.lock && {sourceSide:onlineSide(motion.sourceSide ?? cue.side),
                      sourceSlot:motion.sourceSlot ?? cue.slot, sourceId:motion.sourceId ?? cue.id})})));
                }
              });
              break;
            case 'deckPlacement':
              await showDeckPlacement({...cue, side});
              break;
            case 'attack':
              await presentAttack({...cue, side});
              break;
            case 'attackEnd':
              clearAttackArrow();
              break;
            case 'boost':
              await animateUnitOrientation(side, cue.slot, true);
              break;
            case 'guardiansPlaced':
              field.querySelector('.online-combat-card.guardian-play')?.remove();
              renderGuardianStack(cue.guardians,side,'guard-stage');
              break;
            case 'guard': {
              await guard?.return();
              const placed = shown.players[side === 'player' ? shown.you : 1 - shown.you]?.piles.guardian?.length;
              const guardSources = placed ? [] : cue.sources.map((source, index) => ({
                sourceElement:cueSource(side, source.source, source.index ?? cue.guardIndices[index], source.slot)
              }));
              guard = guardAnimation({...cue, guardSources, guardIndices:placed ? [] : cue.guardIndices,
                defendingSide:side, animateDefeated:false,
                declared:onlineReading(cue.declared), guarded:onlineReading(cue.guarded)});
              await guard.next();
              break;
            }
            case 'guardResult':
              await guard?.next(cue.blocked);
              await guard?.return();
              guard = null;
              break;
            case 'check': {
              const candidate = cues[i + 1];
              const resolved = candidate?.type === 'checkResult' && candidate.check === cue.seq ? candidate : null;
              await checks.reveal({...cue, side, hasMore:!!resolved && cue.hasMore},
                () => resolved ? onlineCheckResult(resolved) : null);
              if (resolved) {
                placeDamage(resolved, side);
                i++;
              }
              break;
            }
            case 'checkResult':
              await playCheckResult(cue, side);
              placeDamage(cue, side);
              break;
            case 'toDrop': {
              const source = cueSource(side, cue.zone, cue.index, cue.slot);
              await moveToZone(cue.id, source, side, 'drop');
              if (cue.zone === 'field') fieldUnit(side, cue.slot)?.remove();
              if (cue.zone === 'damage') {
                damage[side].splice(cue.index, 1);
                refreshDamage(side);
              }
              placeDrop(side,cue.id);
              break;
            }
          }
          if (cues[i + 1]?.type !== 'check') await checks.finish();
        }
        if (standUp) await standUpVanguards(hands);
      } finally {
        checks.cancel();
        board.inert = wasInert;
      }
    }

    function onlineUpdate(next) {
      if (next.stage === 'ended' && next.learning?.mode === 'online') {
        const {id, steps, won, mode, match} = next.learning;
        void MissionLearning.complete(id,steps,won,mode,match)
          .catch(error => console.warn('オンライン対戦の学習データを記録できませんでした。', error));
      }
      if (presenting) return;
      const previous = shown;
      const sameJanken = previous?.janken?.round === next.janken?.round &&
        previous?.janken?.result?.winner === next.janken?.result?.winner &&
        previous?.janken?.first === next.janken?.first &&
        previous?.janken?.submitted === next.janken?.submitted;
      if (previous?.stage === 'opening' && next.stage === 'opening' && decision && sameJanken && !next.players[next.you].ready) {
        status(next.note);
        return;
      }
      decision?.abort();
      decision = null;
      const journal = next.presentation || [];
      if (!previous) lastCue = journal.at(-1)?.seq || 0;
      const cues = journal.filter(cue => cue.seq > lastCue);
      const opening = !stoodUp && previous?.stage === 'opening' && next.stage === 'playing';
      if (opening || cues.length) {
        stoodUp ||= opening;
        lastCue = cues.at(-1)?.seq ?? lastCue;
        presenting = true;
        void playCues(cues, opening).catch(async error => {
          console.warn('オンライン対戦の演出を再生できませんでした。', error);
          const wasInert = board.inert;
          try { await guard?.return(); }
          finally { guard = null; board.inert = wasInert; }
        }).finally(() => {
          presenting = false;
          onlineUpdate(onlineFight.state);
        });
        return;
      }
      shown = next;
      opponentName.textContent = next.players[1 - next.you]?.name || '対戦相手を待っています';
      invite.hidden = next.stage !== 'waiting';
      if (next.players.some(player=>player.starterId)) {
        board.classList.toggle('star-vader-field',next.players.some(player=>isStarVaderStarter(cards.get(player.starterId))));
      }
      if (next.blangdmireSource !== undefined) {
        setBlangdmireField(next.blangdmireSource && onlineSide(next.blangdmireSource));
      }
      render(['waiting', 'opening'].includes(next.stage) ? 'faceDown' : undefined);
      if (next.stage !== 'ended' || previous?.stage === 'ended') status(next.note);
      field.querySelector('.attack-arrow')?.remove();
      if (next.attack) {
        const {index, from, to, targets, strength, defense} = next.attack;
        const side = onlineFight.side(index);
        drawAttackArrow(side, from, targets || [to]);
        if (Number.isFinite(strength) && Number.isFinite(defense)) {
          displayPower(side === 'player' ? {
            slot:from, targetSlot:to, attackSide:side, units:{player:{[from]:strength}, opponent:{[to]:defense}}
          } : {slot:to, targetSlot:from, units:{player:{[to]:defense}, opponent:{[from]:strength}}});
        }
      }
      renderOnlineChecks(!!guard, next.waitingFor != null || !journal.length);
      if (next.stage === 'ended') {
        if (guard) {
          const wasInert = board.inert;
          void guard.return().finally(() => { board.inert = wasInert; });
          guard = null;
        }
        if (previous?.stage !== 'ended') {
          const resultActions = [button('フリーファイトに戻る', exit)];
          const won = next.winner == null ? null : next.winner === next.you;
          presenting = true;
          void presentFightResult(won, next.note)
            .then(() => show(won === null ? 'ルーム終了' : won ? '勝利' : '敗北', next.note, null, resultActions))
            .finally(() => { presenting = false; });
        }
      } else {
        startDecision(next);
        onlinePhaseControls(next, previous);
      }
    }

    function onlinePhaseControls(next, previous) {
      if (!next.menu) return;
      const {phase, menu, version} = next;
      const rides = menu.cards.filter(option => option.type === 'ride');
      if (phase === 'end' || phase === 'battle' && !menu.attackers.length || phase === 'ride' && !rides.length) {
        setTimeout(() => {
          if (onlineFight.state.version === version && onlineFight.canAct) void onlineFight.send({type:'advance'});
        }, phase === 'end' ? 700 : 0);
      } else if (phase === 'ride' && (previous?.phase !== 'ride' || !previous.menu) && rides.some(option => option.zone === 'ride')) {
        openRideChoices(true);
      }
    }

    async function exit() {
      if (['opening', 'playing'].includes(onlineFight.state.stage) && !confirm('対戦ルームから退出しますか？')) return;
      if (await onlineFight.leave()) leaveFight(lobby);
    }

    const connection = FreeFightArena.connect(code, {controls, update:onlineUpdate, status:text => { if (!presenting) status(text); }});
    const [initial, catalog] = await Promise.all([connection.load(), MissionData.cards()]);
    await FightLandscape.ready('vg', () => leaveFight(lobby));
    cards = new Map(catalog.map(card => [card.cardId, card.image ? card : {...card, image:backImage, onlineNoArtwork:true}]));
    cards.set(connection.hidden, {cardId:connection.hidden, name:'裏向きのカード', image:backImage});
    const format = LearnFormats.get(initial.format);
    if (!format.useRideDeck) await hideRideDeckZone();
    mission = {title:'フリーファイト（能力あり）', freeFight:true, learnRules:format};
    battle = connection.board;
    onlineFight = connection;
    document.title = 'オンラインフリーファイト | ヴァンガード';
    board.setAttribute('aria-label', 'オンラインフリーファイトの盤面');
    board.hidden = false;
    opponentName.closest('.hud').classList.add('learn-hud');
    document.querySelector('.player.hud b').textContent = initial.players[initial.you].name;
    passcode.value = code;
    document.querySelector('#online-room-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(passcode.value);
        status('パスコードをコピーしました。');
      } catch {
        passcode.select();
        status('選択したパスコードをコピーして相手に伝えてください。');
      }
    };
    const back = document.querySelector('#return');
    back.href = lobby;
    back.textContent = 'ルームから退出';
    back.onclick = event => { event.preventDefault(); void exit(); };
    connection.start(initial);
  }

  function renderOnlineChecks(animatedGuard, previewChecks) {
    field.querySelector('.guard-stage')?.remove();
    field.querySelectorAll('.online-combat-card').forEach(node => node.remove());
    for (const [side, direction] of [['player', 1], ['opponent', -1]]) {
      const {guardian, reveal} = battle.state[side];
      if (guardian.length) {
        field.querySelector('.attack-arrow')?.remove();
        if (!animatedGuard) {
          const guard = guardianPresentation(side);
          guard.classList.add('online-combat-card');
          guard.append(...guardian.map((id, index) => guardianCard(id, index, guardian.length)));
          field.append(guard);
        }
      }
      if (!previewChecks || !reveal.length) continue;
      const preview = button('', () => showCardChoices('チェック',
        reveal.flatMap(id => {
          const card = cards.get(id);
          return card ? [cardChoice(card, card.name, () => details(card))] : [];
        })));
      preview.className = 'online-combat-card online-check-card check-flight';
      Object.assign(preview.style, checkPosition(direction));
      preview.style.transform = 'translate(-50%,-50%) rotate(' + (direction === 1 ? -90 : 90) + 'deg)';
      const image = new Image();
      setCardImage(image, cards.get(reveal.at(-1))?.image);
      image.alt = 'チェック ' + reveal.length + '枚';
      preview.append(image);
      field.append(preview);
    }
  }

  function startAbilityDemo() {
    const zone = document.querySelector('#ability-demo-zone');
    const turn = document.querySelector('#ability-demo-turn');
    const run = document.querySelector('#ability-demo-run');
    const reset = document.querySelector('#ability-demo-reset');
    const labels = MissionAbilityPreview.labels;
    const targetOrigin = location.origin;
    function report(message, changes = []) {
      document.querySelector('#battleStatus').textContent = message;
      window.parent.postMessage({type: 'vg-ability-preview-result', message, changes}, targetOrigin);
    }
    function resetDemo(request) {
      const setup = MissionAbilityPreview.create(request, zone.value, turn.value);
      const {program, mission: configuration} = setup;
      abilityDemo = {request, setup};
      mission = configuration;
      cards = setup.cards;
      const tested = cards.get(request.card.cardId);
      if (program.event === 'continuous') tested.effect = '';
      abilityBlocks = setup.registrations;
      battle = MissionBattle.start(mission, cards, [], abilityBlocks);
      setBlangdmireField(null);
      const {state} = battle;
      if(configuration.player.infiniteMarkers)state.player.infiniteMarkers=structuredClone(configuration.player.infiniteMarkers);
      state.turn = program.event === 'continuous' ? setup.turn : ['guardianEnter','attacked','blitz'].includes(program.event)?'opponent':'player';
      if (program.event === 'ridden') state.firstPlayer = setup.turn === 'player' ? 'opponent' : 'player';
      state.turnNumber = state.turn === state.firstPlayer ? 1 : 2;
      if(setup.special==='energyCharge')state.turnNumber=2;
      state.phase = setup.phase;
      if (program.condition?.kind === 'gradedAttackEnd') {
        state.player.attackCounts[setup.slot] = program.condition.attacks;
      }
      if (['attack','battleEnd'].includes(program.event) && setup.slot.startsWith('back')) {
        state.player.skillModifiers = {[setup.slot]: [{rearAttack: true, owner: 'player'}]};
      }
      if(['exaltedBoost','moonAura'].includes(setup.special)){
        const otherSlot=setup.slot==='frontRight'?'frontLeft':'frontRight';
        state.player.abilityCalled={[otherSlot]:{turn:state.turnNumber,sourceId:state.player.field.vanguard,vanguard:true,grade:3}};
        state.player.abilityCallCount=1;
      }
      zone.replaceChildren(...setup.choices.map(slot => new Option(labels[slot], slot)));
      zone.value = setup.slot;
      document.querySelector('#ability-demo-zone-label').hidden = setup.choices.length < 2;
      const turnLabel = document.querySelector('#ability-demo-turn-label');
      turnLabel.hidden = program.event !== 'ridden' && program.event !== 'continuous';
      turnLabel.querySelector('span').textContent = program.event === 'ridden' ? '先攻・後攻' : '適用するターン';
      const turnOptions = program.event === 'ridden' ? ['後攻', '先攻'] : ['自分のターン', '相手のターン'];
      turn.replaceChildren(...turnOptions.map((name, index) => new Option(name, index ? 'opponent' : 'player')));
      turn.value = setup.turn;
      zone.disabled = turn.disabled = run.disabled = false;
      run.hidden = false;
      run.textContent = setup.action;
      reset.hidden = true;
      field.querySelectorAll('.demo-guardian, .attack-arrow').forEach(item => item.remove());
      board.hidden = false;
      render();
      if (setup.slot === 'guardian'&&program.event==='continuous') {
        const image = new Image();
        image.className = 'demo-guardian';
        setCardImage(image, tested.image);
        image.alt = tested.name;
        field.append(image);
      }
      if (program.condition?.kind === 'gradedAttackEnd') {
        const count = state.player.attackCounts[setup.slot];
        report('相手のダメージ' + state.opponent.damage.length + '枚で、このユニットの' + count + '回目のバトル終了時を再現します。');
      } else report('再現前の盤面です。右のボタンから能力の処理を試せます。');
    }
    async function runDemo() {
      const {request, setup} = abilityDemo;
      const {program, slot, special} = setup;
      const {state, skills} = battle;
      const id = request.card.cardId;
      const wasInert = board.inert;
      run.disabled = zone.disabled = turn.disabled = true;
      board.inert = true;
      report('処理を再現しています。対象を選ぶ画面が出たら盤面で選んでください。');
      let before = MissionAbilityPreview.snapshot(battle);
      const movements = [];
      let message = '能力を処理しました。';
      try {
        if(program.event==='trigger'){
          await resolveAttack(view=>battle.attack('vanguard',false,'vanguard',[],chooseTrigger,view));
        }else if(program.event==='blitz'){
          await resolveAttack(view=>battle.enemyAttack('vanguard',[], 'vanguard',chooseTrigger,view,false));
        }else if(special==='energyCharge'){
          battle.chargeTurnEnergy('player');render();
        }else if(special==='crestPlace'){
          if(!await placeUnit(0,'vanguard',false,undefined,()=>{}))throw Error('確認用カードにライドできませんでした。');
        }else if (program.event === 'continuous') {
          const shieldBefore = slot === 'guardian' ? battle.shield(id,state.player) : null;
          cards.get(id).effect = program.text;
          render();
          if (shieldBefore !== null) movements.push('シールド ' + shieldBefore + ' → ' + battle.shield(id,state.player));
          if (slot === 'order' && skills.suppressesCalledAuto(id)) movements.push('このカードの能力でコールしたユニットの【自】能力は発動しません。');
        } else {
          let ctx = {side: 'player', slot: ['order','drop','damage','soul','hand'].includes(slot) ? slot+':0' : slot, targetSlot: 'vanguard', battleEndEffects: [],
            attackerId:state.player.field[slot],targetGrade:skills.grade(state.opponent,'vanguard')};
          if(program.event==='handDiscard'){
            state.player.drop.push(state.player.hand.shift());
            const index=state.player.drop.length-1;
            ctx={side:'player',slot:'drop:'+index,discard:{id,index}};render();
          }else if(program.event==='rideDiscard'){
            const discarded=state.player.hand[0];
            if(!await placeUnit(0,'vanguard',true,0,()=>{}))throw Error('ライドデッキからライドできませんでした。');
            ctx={side:'player',slot:'rideDiscard',enterFrom:'hand'};
            movements.push(cards.get(discarded).name+'　手札 → ドロップ');
          }else if(program.event==='guardianEnter'){
            const guardianId=state.player.hand.shift();
            state.guarding={side:'player',cards:[{id:guardianId,source:'hand',resolved:false}]};
            ctx={side:'player',slot:'guardian:0',enterFrom:'hand',targetSlot:'vanguard'};
            render();
            const image=new Image();image.className='demo-guardian';setCardImage(image, cards.get(guardianId).image);image.alt=cards.get(guardianId).name;field.append(image);
            movements.push(cards.get(guardianId).name+'　手札 → ガーディアン');
          }
          if (program.event === 'enter' || program.event === 'ridden') {
            const entering = state.player.hand[0];
            const priorVanguard = state.player.field.vanguard;
            const placed = await placeUnit(0, slot, false, undefined, next => { ctx = next; });
            if (!placed) throw Error('確認用のカードを配置できませんでした。');
            if (slot === 'vanguard') movements.push(cards.get(priorVanguard).name + '　ヴァンガード → ソウル');
            movements.push(cards.get(entering).name + '　手札 → ' + labels[slot]);
          }
          if(['nilberisEnter','savelusEnter','savelusEnd','refistolAttack'].includes(special)){
            state.player.abilityCalled??={};
            state.player.abilityCalled[slot]={turn:state.turnNumber,sourceId:state.player.field.vanguard,vanguard:true,grade:3};
            if(special==='refistolAttack')state.player.battleCount=5;
          }
          if(special==='flavStand'){
            state.player.abilityCalled={[slot]:{turn:state.turnNumber,sourceId:state.player.field.vanguard,vanguard:true,grade:4}};
            ctx={...ctx,attackerSlot:'vanguard',attackerId:state.player.field.vanguard};
            clearAttackArrow();
          }
          if (program.event === 'attack' || program.event === 'battleEnd') {
            state.player.rested.add(slot);
            await presentAttack(ctx);
            if (program.event === 'battleEnd') clearAttackArrow();
          }
          if(program.event==='unitAttack'){
            const attackerSlot='vanguard';
            const attackerId=state.player.field[attackerSlot];
            state.player.rested.add(attackerSlot);
            await presentAttack({...ctx,slot:attackerSlot,attackerId});
            ctx={...ctx,attackerSlot,attackerId,attackerSide:'player',attackerGrade:skills.grade(state.player,attackerSlot)};
          }
          if (['boost','boostEnd'].includes(program.event)) {
            const attackerSlot = setup.boostedAttacker;
            state.player.rested.add(attackerSlot);
            state.player.rested.add(slot);
            await presentAttack({...ctx,slot:attackerSlot,attackerId:state.player.field[attackerSlot]});
            await animateUnitOrientation('player',slot,true);
            if(program.event==='boostEnd')clearAttackArrow();
            ctx = {...ctx,boostId:id,attackerSlot,attackerId:state.player.field[attackerSlot]};
          }
          before = MissionAbilityPreview.snapshot(battle);
          const rule = program.event==='normalOrder'?skills.normalOrderRule(0,slot):skills.available(program.event, ctx).find(candidate =>
            candidate.id === id && (special==='rezDivine'?candidate.kind==='rez-divine':candidate.kind === 'program' && candidate.text === program.text));
          if (!rule) message = 'この盤面では能力が発動しませんでした。';
          else {
            const use = program.event === 'main' || await useTriggeredAbility(rule);
            if (!use) message = '能力を使わずに進めました。';
            else if (!await executeSkill(rule, motions => {
              for (const motion of motions) {
                if (motion.stand) continue;
                if (motion.shuffle) movements.push('山札をシャッフル');
                else movements.push(cards.get(motion.id).name + '　' + labels[motion.from] + ' → ' + (motion.marker?'赫月マーカー（'+labels[motion.to]+'）':labels[motion.to]));
              }
            })) message = '能力の処理が中断されました。対象とコストを確認できます。';
            if(state.guarding?.cards[0]?.shieldBonus)movements.push('ガーディアンのシールド+'+state.guarding.cards[0].shieldBonus);
          }
          if (['attack','boost'].includes(program.event)) {
            if(program.steps.some(step=>step.duration==='battle') && state.player.field[slot]===id) {
              const previous=before.sides[0].stats[slot]?.power;
              const current=battle.power(state.player,slot);
              if(previous!==undefined && previous!==current)movements.push('そのバトル中の'+cards.get(id).name+'のパワー '+previous+' → '+current);
            }
            clearAttackArrow();
            const endEvent=program.event==='boost'?'boostEnd':'battleEnd';
            for (const pending of skills.available(endEvent,ctx).filter(candidate=>candidate.pendingEffect)) {
              if(!await useTriggeredAbility(pending)){movements.push('バトル終了時の追加コストを支払わずに終了しました。');continue;}
              if (await executeSkill(pending,motions=>{
                for (const motion of motions) {
                  if(motion.stand)continue;
                  if(motion.shuffle)movements.push('山札をシャッフル');
                  else movements.push(cards.get(motion.id).name+'　'+labels[motion.from]+' → '+labels[motion.to]);
                }
              })) movements.push('バトル終了時の処理を解決しました。');
            }
            skills.endBattle();render();
          }
        }
        const changes = MissionAbilityPreview.changes(before, MissionAbilityPreview.snapshot(battle));
        if (program.event === 'continuous' && !movements.length && !changes.length) message = 'この盤面では永続能力による変化がありませんでした。';
        report(message, [...movements, ...changes]);
      } catch (error) {
        report(error.message);
      } finally {
        skills.endBattle();
        state.ridden = null;
        state.rideDiscard=null;
        if(state.guarding){
          state.player.drop.push(...state.guarding.cards.map(entry=>entry.id));state.guarding=null;
          field.querySelectorAll('.demo-guardian').forEach(item=>item.remove());render();
        }
        field.querySelector('.attack-arrow')?.remove();
        board.inert = wasInert;
        run.hidden = true;
        reset.hidden = zone.disabled = turn.disabled = false;
      }
    }
    function resetFromControls() {
      try { resetDemo(abilityDemo.request); }
      catch (error) { report(error.message); }
    }
    for (const item of document.querySelectorAll('#help, #return, #fullscreen, .notice > span')) item.hidden = true;
    document.querySelector('#ability-demo-controls').hidden = false;
    run.onclick = runDemo;
    reset.onclick = zone.onchange = turn.onchange = resetFromControls;
    window.addEventListener('message', async function receive(event) {
      if (event.source !== window.parent || event.origin !== targetOrigin || event.data?.type !== 'vg-ability-preview-start') return;
      window.removeEventListener('message', receive);
      try {
        await AbilityTerms.load().then(AbilityVocabulary.setKnownTerms).catch(error => console.warn(error.message));
        resetDemo(event.data);
      } catch (error) {
        report(error.message);
      }
    });
    window.parent.postMessage({type: 'vg-ability-preview-ready'}, targetOrigin);
  }

  (async()=>{
    if (embeddedAbilityPreview) {
      startAbilityDemo();
      return;
    }
    if (params.get('free') === 'online') {
      try { await startOnlineFight(); }
      catch (error) {
        show('対戦ルームを開けません', error.message, null,
          [button('フリーファイトに戻る', () => leaveFight('free-fight.html?mode=online'))]);
      }
      return;
    }
    if (params.get('free') === 'npc') {
      learnReturn = 'free-fight.html?mode=npc';
      document.title = 'フリーファイト | NPC対戦';
      const selection = JSON.parse(sessionStorage.getItem(FreeFightDecks.sessionKey) || 'null');
      if (!selection) { leaveFight(learnReturn); return; }
      await FightLandscape.ready('vg', () => leaveFight(learnReturn));
      const rules = LearnFormats.get(selection.format);
      const [catalog] = await Promise.all([
        MissionData.cards(),
        AbilityBlocks.load().catch(error => console.warn(error.message)),
        rules.useRideDeck ? null : hideRideDeckZone()
      ]);
      cards = new Map(catalog.map(card => [card.cardId, card]));
      mission = {id:'free-npc', freeFight:true, learnRules:rules, ...selection};
      board.setAttribute('aria-label', 'フリーファイトの盤面');
      setOpponentHud(mission.character, LearnFight.portrait(mission.character));
      document.querySelector('.phase small').textContent = rules.label;
      const back = document.querySelector('#return');
      back.href = learnReturn;
      back.textContent = 'フリーファイトに戻る';
      FreeFightChat.npc(mission.character, document.querySelector('.controls'));
      await begin(false, false);
      return;
    }
    const format = params.has('learn') ? LearnFormats.get(params.get('learn')) : null;
    if (format?.registeredDecks) {
      if (params.get('preview') !== '1') {
        if (insideFightViewport) leaveFight(learnReturn);
        else location.replace(learnReturn);
        return;
      }
      learnReturn = '../登録・開発/index.html';
      for (const link of document.querySelectorAll('#return, #learn-return')) {
        link.href = learnReturn;
        link.textContent = '登録・開発トップに戻る';
      }
    }
    await FightLandscape.ready('vg', () => {
      if (format) leaveFight(learnReturn);
      else document.querySelector('#return').click();
    });
    await AbilityBlocks.load().catch(error => console.warn(error.message));
    abilityBlocks = AbilityBlocks.snapshot();
    if (format) {
      document.title=`ゲームで覚える（${format.label}） | ヴァンガード`;
      const setup=document.querySelector('#learn-setup');
      setup.querySelector('h1').textContent=`ゲームで覚える（${format.label}）`;
      setup.oncancel=e=>{
        e.preventDefault();
        const back = setup.querySelector('#learn-back');
        if (back.hidden) leaveFight(learnReturn);
        else back.click();
      };
      board.hidden = true;
      await playStory(LearnFight.intro(), '自分のデッキを選ぶ');
      setup.showModal();
      const [catalog,decks]=await Promise.all([
        MissionData.cards(),
        format.registeredDecks ? LearnDeckStore.load() : VGRecipeStore.load(),
        format.useRideDeck ? null : hideRideDeckZone()
      ]);
      cards=new Map(catalog.map(card=>[card.cardId,card]));
      const trials=await FreeFightDecks.loadTrials(cards).catch(error=>{console.warn(error.message);return [];});
      mission=await LearnFight.choose(decks,cards,format,trials);
      missionStories[mission.id]=mission.story;
      setOpponentHud(mission.character, mission.face);
      document.querySelector('.phase small').textContent=format.label;
      await begin(false);
      return;
    }
    const data=await MissionData.load();
    practiceSource=data.missions.find(m=>m.id==='01') || data.missions[0];
    mission=data.missions.find(m=>m.id===new URLSearchParams(location.search).get('mission'));
    cards=new Map((await MissionData.cards()).map(c=>[c.cardId,c]));
    if(ready()) begin(false);
    else {
      if(mission) {battle=MissionBattle.start(mission,cards,[],abilityBlocks); render(); document.querySelector('#battleStatus').textContent='配置設定中';}
      board.hidden = false;
      help();
    }
  })().catch(e=>{document.querySelector('#learn-setup')?.close();board.hidden=false;show('設定を読み込めません',e.message,null);});
})();
