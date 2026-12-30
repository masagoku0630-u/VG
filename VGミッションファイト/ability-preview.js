/* 登録した能力を試すため、必要なカードだけを持つファイト盤面を組み立てる。 */
const MissionAbilityPreview = (() => {
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const slots = ['vanguard', ...rear, 'guardian', 'order', 'hand', 'drop', 'damage', 'soul', 'bind', 'gauge', 'crest'];
  const labels = {
    vanguard: 'ヴァンガード', frontLeft: '左前列', frontRight: '右前列',
    backLeft: '左後列', backCenter: '中央後列', backRight: '右後列', guardian: 'ガーディアン',
    deck: '山札', hand: '手札', drop: 'ドロップ', soul: 'ソウル', damage: 'ダメージ',
    order: 'オーダーゾーン', bind: 'バインド', removed: '除外', gauge: '時刻印ゲージ', external: '外部カード', crest: 'クレストゾーン', rideDeck: 'ライドデッキ', prison:'監獄', arms:'装備', scout:'スカウト'
  };
  const actions = {
    main: 'メインフェイズで能力を使う', enter: 'ユニットを登場させる',
    attack: 'アタックする', unitAttack: 'ユニットでアタックする', battleStart: 'バトルフェイズを始める', battleEnd: 'バトルを終了する',
    boost: 'ブーストする', boostEnd: 'ブーストしたバトルを終了する',
    turnEnd: 'ターンを終了する', continuous: '永続能力を適用する', normalOrder: 'オーダーをプレイする',
    rideDiscard: 'ライドデッキからライドする', guardianEnter: '手札からガーディアンにコールする',
    handDiscard: '手札から捨てる', attacked: '相手からアタックされる', rideStart: 'ライドフェイズを開始する', blitz: '相手のアタックをガードする', trigger: 'ドライブチェックする', vanguardBattleEnd: 'ヴァンガードのバトルを終了する',
    attackHit: 'アタックをヒットさせる', boostHit: 'ブーストしたアタックをヒットさせる', guardStart: 'ガードステップを開始する', guardianPlaced: 'ガーディアンを配置する',
    mainStart: 'メインフェイズを開始する', turnEndOther: '相手のターンを終了する', unitBoost: 'ユニットでブーストする', unitEntered: 'ユニットを登場させる', vanguardEntered: 'ヴァンガードを登場させる',
    deckDiscard: '山札からドロップに置く', otherDiscard: 'カードを捨てる', bound: 'バインドする', gaugePlaced: '時刻印ゲージに置く', soulPlaced: 'ソウルに置く', soulCharged: 'ソウルチャージする',
    rearBound: 'リアガードをバインドする', rearRetired: 'リアガードを退却させる', replaced: 'リアガードを置き換える', retired: '退却させる', unitStood: 'ユニットをスタンドする', powerRaised: 'パワーを増やす',
    rearLeft:'リアガードがサークルを離れる',rearReturned:'リアガードが手札に戻る',returnedToHand:'手札に戻る',revealedToHand:'山札から公開され手札に加わる',
    soulBlasted:'ソウルブラストのコストを支払う',soulBlastedCard:'ソウルブラストされる',enemyUnitEntered:'相手のリアガードが登場する',prisonReleased:'監獄からユニットをコールする',
    orderPlaced:'オーダーゾーンにカードを置く',orderDiscard:'オーダーゾーンからドロップに置く',equipped:'ヴァンガードに装備する',dressSource:'ドレス元になる',
    orderUsed: 'オーダーの能力を使う', fused: '魔合成する', anchor: '抜錨させる', operate: 'プロダクトを稼働させる', algrSelected: 'アルグリーヴラの能力で選ぶ', deckRule: 'デッキ構築条件を確認する', restriction: 'カードの制限を確認する'
  };
  const back = 'mission-card-back.webp';
  const gradeOf = card => Number(card?.grade) || 0;
  const phaseFor = { ridden: 'ride', rideDiscard: 'ride', guardianEnter: 'battle', attack: 'battle', unitAttack: 'battle', battleStart: 'battle', battleEnd: 'battle', boost: 'battle', boostEnd: 'battle', turnEnd: 'end', attacked: 'battle', rideStart: 'ride', blitz: 'battle', trigger: 'battle', vanguardBattleEnd: 'battle',
    attackHit:'battle',boostHit:'battle',guardStart:'battle',guardianPlaced:'battle',unitBoost:'battle',anchor:'battle',turnEndOther:'end' };
  const entry = (cardId, count = 1) => ({ cardId, count });
  const actingSlots = program => program.event === 'trigger' ? ['deck'] : slots.filter(slot => MissionTextCompiler.matchesZone(program.zones, slot) &&
    (!program.triggerZone || MissionTextCompiler.matchesZone([program.triggerZone], slot)) &&
    (!['boost', 'boostEnd','boostHit'].includes(program.event) || slot.startsWith('back')) &&
    (program.event !== 'enter' || slot !== 'order') && (program.steps.at(-1)?.op !== 'soelBoost' || slot === 'backCenter') && (program.event !== 'vanguardBattleEnd' || slot.startsWith('front')));

  function create({ card, registration, examples, variantIndex = 0 }, slot, turn) {
    const { text } = registration;
    const registrations = new Map([[text, registration]]);
    const tested = { ...card, effect: text, image: card.image || back, cardType: card.cardType || 'ノーマルユニット' };
    const program = MissionTextCompiler.compile(text, registrations)[variantIndex];
    const special = program?.steps.at(-1)?.op;
    if (!program?.ok) throw Error(MissionTextCompiler.failureMessage(program) || 'この能力を解釈できません。');
    const choices = actingSlots(program);
    if (!choices.length) throw Error('この発動場所の盤面を用意できません。');
    slot = choices.includes(slot) ? slot : choices[0];
    turn = turn === 'opponent' ? 'opponent' : 'player';
    const cards = new Map(examples.map(sample => [sample.cardId, { ...sample, effect: '', image: sample.image || back }]));
    cards.set(tested.cardId, tested);
    const units = new Map();
    function unit(grade, name) {
      if (!name && units.has(grade)) return units.get(grade);
      const reference = !name && examples.find(sample => sample.cardType === 'ノーマルユニット' && gradeOf(sample) === grade &&
        sample.cardId !== tested.cardId);
      const id = reference ? reference.cardId : 'preview-unit-' + cards.size;
      if (!reference) cards.set(id, {
        cardId: id, name: name || '確認用ユニット G' + grade,
        grade, cardType: 'ノーマルユニット', image: back, effect: '', power: grade >= 3 ? 13000 : 6000 + grade * 2000, shield: 5000
      });
      if (!name) units.set(grade, id);
      return id;
    }
    function order(magic, number) {
      const matches = examples.filter(sample => sample.cardId !== tested.cardId &&
        (magic ? VGCardMetadata.isMagicOrder(sample) : sample.cardType === 'セットオーダー'));
      const reference = matches[number];
      if (reference) return reference.cardId;
      const id = 'preview-order-' + cards.size;
      cards.set(id, {
        cardId: id, name: (magic ? '確認用の魔法 ' : '確認用セットオーダー ') + (number + 1),
        grade: Math.min(number + 1, 3), cardType: 'セットオーダー', orderSubtype: magic ? '魔法' : '', image: back, effect: ''
      });
      return id;
    }
    function kakugetsuOrder() {
      const reference = examples.find(sample => VGCardMetadata.isKakugetsuOrder(sample));
      if (reference) return reference.cardId;
      const id = 'preview-kakugetsu-order';
      if (!cards.has(id)) cards.set(id, { cardId: id, name: '確認用の赫月カード', grade: 3, cardType: 'ノーマルオーダー', orderSubtype: '赫月', image: back, effect: '' });
      return id;
    }

    const grade = gradeOf(tested);
    const player = {
      field: { vanguard: unit(Math.max(3, grade)) }, hand: [entry(unit(1), 2)],
      drop: [], soul: [], bind: [], markers: {}, fieldConditions: {}, gauge: [], damage: [], order: [], energy: 0, remainingMain: []
    };
    const opponent = { field: { vanguard: unit(3) }, remainingMain: [entry(unit(1), 12)] };
    let drawCount = 0, lookCount = 0, lookExamples = [], openDamage = 0, downDamage = 0, damageToSelectByGrade = false;
    function meetCondition(condition) {
      if(condition?.kind==='all'){condition.conditions.forEach(meetCondition);return;}
      if(condition?.kind==='infiniteColumn'||condition?.kind==='infiniteCount'){
        const markers=(player.infiniteMarkers??={own:{},enemy:{}}).own;
        const circle=rear.includes(slot)?slot:'frontLeft';
        markers[circle]=Math.max(markers[circle]||0,condition.min??1);
      }
      if (condition?.kind === 'ownVanguard') {
        const minimumGrade = program.event === 'enter' && slot !== 'vanguard' ? Math.max(grade, condition.min) : condition.min;
        const reference = examples.find(sample => sample.cardType === 'ノーマルユニット' && gradeOf(sample) >= minimumGrade &&
          sample.name.normalize('NFKC').includes(condition.name));
        player.field.vanguard = reference?.cardId || unit(Math.max(grade, minimumGrade), condition.name);
      }
      if (condition?.kind === 'ownVanguardRace') {
        const id = unit(Math.max(3, grade), '確認用の' + condition.race + ' ヴァンガード');
        cards.get(id).race = condition.race; player.field.vanguard = id;
      }
      if (condition?.kind === 'enemyGrade') opponent.field.vanguard = unit(Math.max(3, condition.min));
      if (condition?.kind === 'gradedAttackEnd') {
        opponent.field.vanguard = unit(Math.max(3, condition.grade));
        opponent.damage = [entry(unit(1), Math.min(condition.damage, 5))];
      }
      if (condition?.kind === 'gauge') {
        const missing = condition.min - player.gauge.reduce((sum, row) => sum + row.count, 0);
        if (missing > 0) player.gauge.push(entry(unit(0), missing));
      }
      if(condition?.kind==='ownExact')player.field.vanguard=unit(3,condition.name);
      if(condition?.kind==='zoneCount'&&condition.compare!=='以下'&&condition.zone!=='damage'){
        const who=condition.side==='enemy'?opponent:player;
        (who[condition.zone]??=[]).push(entry(unit(1),condition.amount));
      }
      if(condition?.kind==='hasOrder'){
        const reference=examples.find(sample=>sample.name===condition.name);
        const id=reference?.cardId||'preview-order-'+cards.size;
        if(!reference)cards.set(id,{cardId:id,name:condition.name,cardType:'セットオーダー',grade:1,image:back,effect:''});
        player.order.push(entry(id));
      }
      if(condition?.kind==='subtypeCount'&&condition.subtype==='赫月')player[condition.zone].push(entry(kakugetsuOrder(),condition.min));
    }
    const sources = { 手札: 'hand', ドロップ: 'drop', 山札: 'remainingMain' };
    function seed(steps) {
      for (const step of steps) {
        const { op, count = 0 } = step;
        if (!Number.isSafeInteger(count) || count < 0 || count > 50 ||
          (step.condition?.min ?? 0) > 50) throw Error('確認用の盤面に置ける枚数を超えています。');
        if (step.steps) {
          meetCondition(step.condition);
          seed(step.steps);
        }
        if (step.options) seed(step.options);
        if (op === 'cost') {
          if (step.zone === 'damage') openDamage += count;
          else if (step.zone === 'energy') {
            player.energy += count;
            if (step.placeKakugetsuMarker) player.bind.push(entry(kakugetsuOrder()));
          } else {
            const named = step.name && [...cards.values()].find(sample => sample.name.normalize('NFKC').replace(/[\s“”"「」]/g, '') === step.name.normalize('NFKC').replace(/[\s“”"「」]/g, ''));
            player[step.zone].unshift(entry(named?.cardId || unit(step.name ? grade : 1, step.name), count));
          }
        }
        if (op === 'cc') downDamage += count;
        if(op==='bindCost'&&step.subtype==='赫月')player[step.sources[0]].push(entry(kakugetsuOrder(),Math.max(1,step.min)));
        if(op==='selectCards'){
          const filter=step.filter||{};
          const matches=(sample,f)=>f.any?f.any.some(n=>matches(sample,n)):
            (!f.name||sample.name===f.name)&&(!f.nameIncludes||sample.name.includes(f.nameIncludes))&&
            (f.grade==null||gradeOf(sample)===f.grade)&&(f.minGrade==null||gradeOf(sample)>=f.minGrade)&&(f.maxGrade==null||gradeOf(sample)<=f.maxGrade)&&
            (!f.race||String(sample.race||'').includes(f.race))&&(!f.subtype||VGCardMetadata.normalizeOrderSubtype(sample).orderSubtype?.split('/').includes(f.subtype))&&
            (!f.type||f.type==='any'||f.type==='unit'&&/ユニット/.test(sample.cardType)||f.type==='normal'&&sample.cardType==='ノーマルユニット'||f.type==='order'&&VGCardMetadata.isOrderCardType(sample.cardType)||({normalOrder:'ノーマルオーダー',setOrder:'セットオーダー',blitz:'ブリッツオーダー'})[f.type]===sample.cardType)&&
            (!f.noSentinel||!String(sample.effect).includes('守護者'));
          const reference=examples.find(sample=>sample.cardId!==tested.cardId&&matches(sample,filter));
          if(reference){const source=step.sources[0];if(source==='deck'&&step.look){lookCount=Math.max(lookCount,step.look);lookExamples.push(...Array(Math.max(1,count)).fill(reference.cardId));}else player[source==='deck'?'remainingMain':source].push(entry(reference.cardId,Math.max(1,count)));}
        }
        if (op === 'draw' || op === 'sc') drawCount += count;
        if (op === 'lookTopDiscard') lookCount = Math.max(lookCount, step.look);
        if (op === 'lookRaceHandAndDrop') {
          const targets = rear.filter(target => target !== slot).slice(0, 2);
          for (const [index, target] of targets.entries()) {
            const id = unit(1, '確認用の' + step.countRace + ' ' + (index + 1));
            cards.get(id).race = step.countRace; player.field[target] = id;
          }
          const vanguard = cards.get(player.field.vanguard);
          if (!vanguard.race?.split('/').includes(step.countRace)) vanguard.race = [vanguard.race, step.countRace].filter(Boolean).join('/');
          const raceCard = unit(3, '確認用の' + step.dropRace + ' カード'); cards.get(raceCard).race = step.dropRace;
          const normalOrder = kakugetsuOrder();
          lookExamples = [unit(1), raceCard, normalOrder, unit(2)];
          lookCount = Math.max(lookCount, targets.length + 2);
        }
        if (op === 'placeOrder') {
          drawCount += step.drawIfHand || 0;
          for (const zone of step.sources) {
            const pool = player[zone === 'deck' ? 'remainingMain' : zone];
            for (let index = 0; index < count; index++) pool.push(entry(order(step.magicOnly, index)));
          }
        }
        if (op === 'searchOrderToDrop') {
          const reference = examples.find(sample => {
            const subtype = VGCardMetadata.normalizeOrderSubtype(sample).orderSubtype;
            return subtype?.split('/').some(value => step.subtypes.includes(value));
          });
          const id = reference?.cardId || 'preview-search-order-' + cards.size;
          if (!reference) cards.set(id, { cardId: id, name: '確認用の赫月カード', grade: 3, cardType: 'ノーマルオーダー', orderSubtype: '赫月', image: back, effect: '' });
          player.remainingMain.push(entry(id));
          player.damage.push(entry(id));
        }
        if (op === 'searchDeckOrderToDrop') {
          const reference = examples.find(sample => {
            const order = VGCardMetadata.normalizeOrderSubtype(sample);
            return VGCardMetadata.isOrderCardType(order.cardType) && order.orderSubtype?.split('/').some(type => step.subtypes.includes(type));
          });
          player.remainingMain.push(entry(reference?.cardId || kakugetsuOrder(), count));
        }
        if (op === 'searchOrder' && step.subtype === '赫月') player.remainingMain.push(entry(kakugetsuOrder(), count));
        if (op === 'recoverDrop') player.drop.push(entry(unit(step.grade, '確認用の' + step.nameIncludes + ' ユニット'), count));
        if (op === 'call') {
          const pool = player[sources[step.source]];
          if (step.nameIncludes) {
            const candidates = examples.filter(sample => /ユニット/.test(sample.cardType || '') && gradeOf(sample) >= (step.minGrade || 0) &&
              (step.maxGrade == null || gradeOf(sample) <= step.maxGrade) && sample.name.includes(step.nameIncludes));
            const usedNames = new Set();
            for (let index = 0; index < count; index++) {
              const reference = candidates.find(sample => !usedNames.has(sample.name));
              if (reference) usedNames.add(reference.name);
              pool.push(entry(reference?.cardId || unit(step.minGrade || step.maxGrade || 3, '確認用の' + step.nameIncludes + ' ' + (index + 1))));
            }
          } else if (step.distinctGrade) {
            for (let index = 0; index < Math.min(4, count); index++) pool.push(entry(unit(index)));
          } else pool.push(entry(unit(Math.min(2, step.maxGrade ?? 2)), count));
          if (step.totalDamage) damageToSelectByGrade = true;
        }
        if (op === 'removeRear') {
          for (const target of rear.filter(site => MissionTextCompiler.matchesRow(step.row, site))) opponent.field[target] = unit(2);
        }
        if (op === 'retireBothRows') {
          for (const target of rear.filter(site => MissionTextCompiler.matchesRow(step.row, site))) {
            player.field[target] = unit(1);
            opponent.field[target] = unit(2);
          }
        }
        if (op === 'standMarkedRear') {
          for (const [index, target] of ['frontLeft', 'frontRight', 'backLeft'].entries()) {
            player.field[target] = unit(step.grade, '確認用の' + step.nameIncludes + ' ' + (index + 1));
            player.fieldConditions[target] = 'rest';
            if (index < 2) player.markers[target] = [kakugetsuOrder()];
          }
        }
        if (op === 'placeOrderToken') {
          if (![...cards.values()].some(c => c.cardType === 'トークンセットオーダー' && c.name === step.name)) {
            const id = 'preview-order-token'; cards.set(id, { cardId: id, name: step.name, cardType: 'トークンセットオーダー', grade: 3, effect: '', image: back });
          }
        }
        if (op === 'grantBoostIntercept' || op === 'raceShield') {
          const id = unit(step.minGrade || 3, '確認用 ' + (step.nameIncludes || step.race) + ' ユニット');
          cards.get(id).race = step.race;
          player.field.backCenter = id;
          player.field.frontLeft = id;
          player.hand.push(entry(id));
        }
        if (op === 'markedRearProtection') {
          player.field.frontLeft = unit(step.grade, '確認用 ' + step.nameIncludes + ' ユニット');
          player.markers.frontLeft = [kakugetsuOrder()];
        }
        if (op === 'restrictRide') {
          player.field.vanguard = unit(Math.max(0, step.minGrade - 1));
          player.hand.push(entry(unit(step.minGrade, step.name)), entry(unit(step.minGrade, '確認用の別名ユニット')));
        }
        if (op === 'rowPower' || op === 'rearAttack' || op === 'gauge' || op === 'gaugeAura') {
          const row = step.row || (step.backOnly ? 'back' : op === 'gaugeAura' ? 'front' : null);
          for (const target of rear.filter(site => MissionTextCompiler.matchesRow(row, site))) player.field[target] = unit(1);
        }
        if (op === 'gaugeAura') player.gauge.push(entry(unit(0, step.name)));
      }
    }
    if ((program.condition?.min ?? 0) > 50) throw Error('確認用の盤面に置ける枚数を超えています。');
    meetCondition(program.condition);
    seed(program.steps);
    const reza = () => unit(3, '奇跡の運命者 レザエル');
    const myth = () => unit(2, '確認用の幻真獣');
    const moon = () => {
      const id = 'preview-moon-token'; cards.set(id, { cardId: id, name: '月の門', cardType: 'トークンセットオーダー', grade: 3, effect: '', image: back }); return id;
    };
    if (['orcadesEnter', 'orcadesAttack', 'imperviousRear', 'imperviousGuard', 'refistolAttack', 'nilberisEnd', 'noviaEnter', 'noviaAttack', 'soelBoost', 'soelProtect', 'nilberisEnter', 'savelusEnter', 'savelusEnd'].includes(special)) player.field.vanguard = reza();
    if (['moonToken', 'flavAttack', 'flavShield', 'flavStand'].includes(special)) { const id = moon(); if (special !== 'moonToken') player.order.push(entry(id)); }
    if (special === 'flavStand') { player.field.vanguard = unit(4, '月の奇跡 レザエル・ヴェリタス'); player.fieldConditions.vanguard = 'rest'; player.drop.push(entry(myth(), 2)); }
    if (special === 'veritasCall') { player.drop.push(entry(unit(2)), entry(unit(3)), entry(myth())); player.hand.push(entry(myth())); }
    if (special === 'veritasAura') player.field.frontLeft = unit(2);
    if (special === 'exaltedBoost' || special === 'moonAura') player.field[slot === 'frontRight' ? 'frontLeft' : 'frontRight'] = myth();
    if (special === 'moonCall') player.remainingMain.push(entry(myth()));
    if (special === 'moonRide') player.hand.push(entry(unit(4, '月の奇跡 レザエル・ヴェリタス')), entry(unit(3)));
    if (['refistolSearch', 'ventesta', 'noviaEnter'].includes(special)) { lookCount = special === 'noviaEnter' ? 3 : 7; lookExamples = [reza(), myth(), unit(1)]; }
    if (special === 'soelBoost') downDamage = Math.max(1, downDamage);
    if (special === 'refistolAttack') openDamage = Math.max(4, openDamage);
    if (special === 'soelProtect') player.bind.push(entry(tested.cardId, 2));
    if (special === 'rezDivine') player.soul.push(entry(unit(1)));
    if (special === 'blitz' || special === 'miracleGuard') player.energy = 2;
    if (special === 'energyCharge') player.energy = 3;
    if (slot === 'crest') player.generator = [entry(tested.cardId)];
    if (program.vanguardName) player.field.vanguard = unit(3, program.vanguardName);
    if (drawCount > 100 || lookCount > 50) {
      throw Error('確認用の盤面に置ける枚数を超えています。');
    }
    downDamage = Math.min(downDamage, 5);
    openDamage = Math.min(damageToSelectByGrade ? 5 : openDamage, 5 - downDamage);
    player.energy = Math.min(player.energy, 10);
    const generator = examples.find(sample => sample.name === 'エネルギージェネレーター');
    if (player.energy && generator && !player.generator) player.generator = [entry(generator.cardId)];
    player.damage.push(entry(unit(1), openDamage), { ...entry(unit(1), downDamage), faceDown: true });
    if (lookCount) {
      const examplesForDeck = examples.filter(sample => /ユニット/.test(sample.cardType || '') && sample.cardId !== tested.cardId);
      for (let index = 0; index < lookCount; index++) {
        const id = lookExamples[index] || (examplesForDeck.length ? examplesForDeck[index % examplesForDeck.length].cardId : unit(index % 4));
        player.remainingMain.unshift({ ...entry(id), positions: [index + 1] });
      }
      player.remainingMain.push(entry(unit(1), Math.max(12, drawCount + 2)));
    } else player.remainingMain.unshift({ ...entry(unit(1), Math.max(12, drawCount + 2)), positions: [1, 2, 3, 4] });

    const phase = program.event === 'enter' && slot === 'vanguard' ? 'ride' : phaseFor[program.event] || 'main';
    if (program.event === 'rideDiscard') {
      const race=program.condition?.race||'';
      const previous = unit(1, '確認用の' + race + ' グレード1');
      const next = unit(2, '確認用の' + race + ' グレード2');
      cards.get(previous).race = cards.get(next).race = race;
      player.field.vanguard = previous; player.remainingRide = [entry(next)]; player.hand.unshift(entry(tested.cardId));
    } else if (program.event === 'guardianEnter') player.hand.unshift(entry(tested.cardId));
    else if (program.event === 'enter') {
      player.hand.unshift(entry(tested.cardId));
      if (slot === 'vanguard') player.field.vanguard = unit(Math.max(0, grade - 1), program.rideFrom);
      else delete player.field[slot];
    } else if (slot === 'order') player.order.push(entry(tested.cardId));
    else if (program.event === 'handDiscard') player.hand.unshift(entry(tested.cardId));
    else if (['hand', 'drop', 'damage', 'soul','bind','gauge'].includes(slot)) (player[slot]??=[]).unshift(entry(tested.cardId));
    else if (slot === 'deck') {
      for (const row of player.remainingMain) if (row.positions) row.positions = row.positions.filter(position => position !== 1);
      player.remainingMain.unshift({ ...entry(tested.cardId), positions: [1] });
    } else if (slot === 'crest') {
      if (special === 'crestPlace') player.field.vanguard = unit(0);
    }
    else player.field[slot] = tested.cardId;
    const boostedAttacker = ['boost', 'boostEnd','boostHit'].includes(program.event) ? { backLeft: 'frontLeft', backCenter: 'vanguard', backRight: 'frontRight' }[slot] : null;
    if(boostedAttacker&&program.boostRestricted?.vanguard){player.field[boostedAttacker]=unit(Math.max(3,program.boostRestricted.min||0),program.boostRestricted.name);}
    else if (boostedAttacker && program.boostTarget) {
      const targetName = boostedAttacker === 'vanguard' && program.condition?.kind === 'ownVanguard' ? program.condition.name + ' 確認用ユニット' : '確認用のブースト対象';
      const id = unit(program.boostTarget.minGrade, targetName);
      cards.get(id).race = program.boostTarget.race;
      player.field[boostedAttacker] = id;
    } else if (boostedAttacker && !player.field[boostedAttacker]) player.field[boostedAttacker] = unit(2);
    if (program.attackTarget) {
      const vg = cards.get(player.field.vanguard);
      if (gradeOf(vg) < program.attackTarget.minGrade || program.attackTarget.race&&!vg.race?.split('/').includes(program.attackTarget.race)||program.attackTarget.name&&!vg.name.includes(program.attackTarget.name)) {
        const id = unit(Math.max(3,program.attackTarget.minGrade, program.condition?.min || 0), (program.attackTarget.name||program.condition?.name || program.attackTarget.race||'') + ' 確認用ヴァンガード');
        cards.get(id).race = program.attackTarget.race; player.field.vanguard = id;
      }
    }
    let rideTarget;
    if (program.event === 'ridden') {
      if (special === 'moonToken') rideTarget = reza();
      else if (special === 'ventesta') rideTarget = unit(2, '真勇の騎士 アゼンシオル');
      else if (special === 'crestPlace') rideTarget = unit(1);
      if (rideTarget) player.hand.unshift(entry(rideTarget));
      else {
        const target = program.rideTo;
        const reference = target && examples.find(sample => sample.cardType === 'ノーマルユニット' && gradeOf(sample) >= grade && gradeOf(sample) <= grade + 1 &&
          MissionTextCompiler.matchesRideTarget(target, sample.name, sample.grade));
        const targetGrade = target?.grade === null || target?.grade === undefined ? grade + 1 : target.gradeMode === 'atLeast' ? Math.max(grade + 1, target.grade) : target.grade;
        if (!reference && (targetGrade < grade || targetGrade > grade + 1)) throw Error('指定されたライド先を通常のライドで再現できません。');
        rideTarget = reference?.cardId || unit(targetGrade, target?.name || undefined);
        player.hand.unshift(entry(rideTarget));
      }
    }

    return {
      cards, registrations, program, choices, slot, phase, turn, boostedAttacker, special,
      action: program.event === 'ridden' ? cards.get(rideTarget).name + 'にライドする' : actions[program.event],
      mission: { title: '能力の処理を確認', abilities: true, player, opponent }
    };
  }

  function snapshot(battle) {
    const { state, skills } = battle;
    const sides = ['player', 'opponent'].map(side => {
      const who = state[side];
      return {
        zones: Object.fromEntries(Object.keys(labels).filter(zone => Array.isArray(who[zone])).map(zone => [zone, who[zone].length])),
        stats: Object.fromEntries(Object.entries(who.field).map(([slot, id]) => [slot, {
          id, power: battle.power(who, slot), grade: skills.grade(who, slot),
          drive: skills.drive(who, slot), rested: who.rested.has(slot), rearAttack: skills.canAttackRear(who, slot),
          shield: battle.shield(id, who), boostIntercept: skills.gainsBoostIntercept(who, id), boost: skills.gainsBoost(who, slot), intercept: skills.gainsIntercept(who, id), protection: skills.protectedRear(who, slot), hitPrevented: skills.isHitPrevented(who, slot)
        }])),
        energy: who.energy, damageDown: who.damageDown.size, orderRested: who.order.filter(card => card.rested).length,
        lostSkills: who.order.reduce((count, card) => count + (card.lostSkills?.size || 0), 0),
        magicRestRestricted: who.magicRestRestricted, orderPlayLimit: who.orderPlayLimit?.count,
        markerCount: Object.values(who.markers || {}).flat().length,
        rideAllowed: who.hand.filter(id => skills.allowsRide(who, id)).length
      };
    });
    return { sides, extraTurns: state.extraTurns?.length || 0 };
  }

  function changes(before, after) {
    const result = [];
    const compare = (label, one, two, suffix = '') => {
      if (one !== two) result.push(label + ' ' + one + suffix + ' → ' + two + suffix);
    };
    for (const [index, first] of before.sides.entries()) {
      const last = after.sides[index];
      const owner = index ? '相手の' : '自分の';
      for (const zone of Object.keys(first.zones)) compare(owner + labels[zone], first.zones[zone], last.zones[zone], '枚');
      compare(owner + 'エネルギー', first.energy, last.energy);
      compare(owner + '裏向きのダメージ', first.damageDown, last.damageDown, '枚');
      compare(owner + 'レストしたオーダー', first.orderRested, last.orderRested, '枚');
      compare(owner + 'オーダーから失われた能力', first.lostSkills, last.lostSkills, '件');
      compare(owner + 'サークルのマーカー', first.markerCount, last.markerCount, '枚');
      if (first.rideAllowed !== last.rideAllowed && first.zones.hand === last.zones.hand) compare(owner + '手札のライド許可対象', first.rideAllowed, last.rideAllowed, '枚');
      if (last.magicRestRestricted && !first.magicRestRestricted) result.push('魔法カードをレストできる能力が制限されました。');
      if (last.orderPlayLimit && last.orderPlayLimit !== first.orderPlayLimit) result.push('このターン中、別名のオーダーを合計' + last.orderPlayLimit + '回までプレイできます。');
      for (const [slot, previous] of Object.entries(first.stats)) {
        const current = last.stats[slot];
        if (previous.id !== current?.id) continue;
        const site = owner + labels[slot];
        compare(site + 'のパワー', previous.power, current.power);
        compare(site + 'のグレード', previous.grade, current.grade);
        compare(site + 'のドライブ', previous.drive, current.drive);
        compare(site + 'のシールド', previous.shield, current.shield);
        if (current.boostIntercept && !previous.boostIntercept) result.push(site + 'がブースト・後列からのインターセプトを得ました。');
        if (current.boost && !previous.boost) result.push(site + 'がブーストを得ました。');
        if (current.intercept && !previous.intercept) result.push(site + 'がインターセプトを得ました。');
        if (current.protection && !previous.protection) result.push(site + 'が相手のカードの影響を受けなくなりました。');
        if (current.hitPrevented && !previous.hitPrevented) result.push(site + 'はそのバトル中ヒットされなくなりました。');
        if (previous.rested && !current.rested) result.push(site + 'がスタンドしました。');
        if (current.rearAttack && !previous.rearAttack) result.push(site + 'が後列からアタックできるようになりました。');
      }
    }
    compare('追加ターン', before.extraTurns, after.extraTurns, '回');
    return result;
  }
  return { create, snapshot, changes, labels };
})();
