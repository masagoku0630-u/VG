/* 登録した能力を試すため、必要なカードだけを持つファイト盤面を組み立てる。 */
const MissionAbilityPreview = (() => {
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const slots = ['vanguard', ...rear, 'guardian', 'order'];
  const labels = {
    vanguard: 'ヴァンガード', frontLeft: '左前列', frontRight: '右前列',
    backLeft: '左後列', backCenter: '中央後列', backRight: '右後列', guardian: 'ガーディアン',
    deck: '山札', hand: '手札', drop: 'ドロップ', soul: 'ソウル', damage: 'ダメージ',
    order: 'オーダーゾーン', bind: 'バインド', removed: '除外', gauge: '時刻印ゲージ', external: '外部カード'
  };
  const actions = {
    main: 'メインフェイズで能力を使う', enter: 'ユニットを登場させる',
    attack: 'アタックする', battleStart: 'アタックフェイズを始める', battleEnd: 'バトルを終了する',
    boostEnd: 'ブーストしたバトルを終了する',
    turnEnd: 'ターンを終了する', continuous: '永続能力を適用する'
  };
  const back = 'mission-card-back.webp';
  const gradeOf = card => Number(card?.grade) || 0;
  const phaseFor = {ridden: 'ride', attack: 'battle', battleStart: 'battle', battleEnd: 'battle', boostEnd:'battle', turnEnd: 'end'};
  const entry = (cardId, count = 1) => ({cardId, count});
  const actingSlots = program => slots.filter(slot => MissionTextCompiler.matchesZone(program.zones, slot) &&
    (!program.triggerZone || MissionTextCompiler.matchesZone([program.triggerZone], slot)) &&
    (program.event !== 'boostEnd' || slot.startsWith('back')) &&
    (program.event !== 'enter' || slot !== 'order'));

  function create({card, registration, examples}, slot, turn) {
    const {text} = registration;
    const registrations = new Map([[text, registration]]);
    const tested = {...card, effect: text, image: card.image || back, cardType: card.cardType || 'ノーマルユニット'};
    const [program] = MissionTextCompiler.compile(text, registrations);
    if (!program?.ok) throw Error(MissionTextCompiler.failureMessage(program) || 'この能力を解釈できません。');
    const choices = actingSlots(program);
    if (!choices.length) throw Error('この発動場所の盤面を用意できません。');
    slot = choices.includes(slot) ? slot : choices[0];
    turn = turn === 'opponent' ? 'opponent' : 'player';
    const cards = new Map(examples.map(sample => [sample.cardId, {...sample, effect: '', image: sample.image || back}]));
    cards.set(tested.cardId, tested);
    const units = new Map();
    function unit(grade, name) {
      if (!name && units.has(grade)) return units.get(grade);
      const reference = !name && examples.find(sample => sample.cardType === 'ノーマルユニット' && gradeOf(sample) === grade &&
        sample.cardId !== tested.cardId);
      const id = reference ? reference.cardId : 'preview-unit-' + cards.size;
      if (!reference) cards.set(id, {cardId: id, name: name || '確認用ユニット G' + grade,
        grade, cardType: 'ノーマルユニット', image: back, effect: '', power: grade >= 3 ? 13000 : 6000 + grade * 2000, shield: 5000});
      if (!name) units.set(grade, id);
      return id;
    }
    function order(magic, number) {
      const matches = examples.filter(sample => sample.cardId !== tested.cardId &&
        (magic ? VGCardMetadata.isMagicOrder(sample) : sample.cardType === 'セットオーダー'));
      const reference = matches[number];
      if (reference) return reference.cardId;
      const id = 'preview-order-' + cards.size;
      cards.set(id, {cardId: id, name: (magic ? '確認用の魔法 ' : '確認用セットオーダー ') + (number + 1),
        grade: Math.min(number + 1, 3), cardType: 'セットオーダー', orderSubtype: magic ? '魔法' : '', image: back, effect: ''});
      return id;
    }

    const grade = gradeOf(tested);
    const player = {field: {vanguard: unit(Math.max(3, grade))}, hand: [entry(unit(1), 2)],
      drop: [], soul: [], gauge: [], damage: [], order: [], energy: 0, remainingMain: []};
    const opponent = {field: {vanguard: unit(3)}, remainingMain: [entry(unit(1), 12)]};
    let drawCount = 0, lookCount=0, openDamage = 0, downDamage = 0, damageToSelectByGrade = false;
    function meetCondition(condition) {
      if (condition?.kind === 'ownVanguard') {
        const reference = examples.find(sample => sample.cardType === 'ノーマルユニット' && gradeOf(sample) >= condition.min &&
          sample.name.normalize('NFKC').includes(condition.name));
        player.field.vanguard = reference?.cardId || unit(Math.max(grade, condition.min), condition.name);
      }
      if (condition?.kind === 'enemyGrade') opponent.field.vanguard = unit(Math.max(3, condition.min));
      if (condition?.kind === 'gradedAttackEnd') {
        opponent.field.vanguard = unit(Math.max(3,condition.grade));
        opponent.damage = [entry(unit(1),Math.min(condition.damage,5))];
      }
      if (condition?.kind === 'gauge') {
        const missing = condition.min - player.gauge.reduce((sum, row) => sum + row.count, 0);
        if (missing > 0) player.gauge.push(entry(unit(0), missing));
      }
    }
    const sources = {手札: 'hand', ドロップ: 'drop', 山札: 'remainingMain'};
    function seed(steps) {
      for (const step of steps) {
        const {op, count = 0} = step;
        if (!Number.isSafeInteger(count) || count < 0 || count > 50 ||
          (step.condition?.min ?? 0) > 50) throw Error('確認用の盤面に置ける枚数を超えています。');
        if (step.steps) {
          meetCondition(step.condition);
          seed(step.steps);
        }
        if (op === 'cost') {
          if (step.zone === 'damage') openDamage += count;
          else if (step.zone === 'energy') player.energy += count;
          else player[step.zone].unshift(entry(unit(1), count));
        }
        if (op === 'cc') downDamage += count;
        if (op === 'draw' || op === 'sc') drawCount += count;
        if (op === 'lookTopDiscard') lookCount=Math.max(lookCount,step.look);
        if (op === 'placeOrder') {
          drawCount += step.drawIfHand || 0;
          for (const zone of step.sources) {
            const pool = player[zone === 'deck' ? 'remainingMain' : zone];
            for (let index = 0; index < count; index++) pool.push(entry(order(step.magicOnly, index)));
          }
        }
        if (op === 'call') {
          const pool = player[sources[step.source]];
          if (step.distinctGrade) {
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
    if (drawCount > 100 || lookCount>50) {
      throw Error('確認用の盤面に置ける枚数を超えています。');
    }
    downDamage = Math.min(downDamage, 5);
    openDamage = Math.min(damageToSelectByGrade ? 5 : openDamage, 5 - downDamage);
    player.energy = Math.min(player.energy, 10);
    const generator = examples.find(sample => sample.name === 'エネルギージェネレーター');
    if (player.energy && generator) player.generator = [entry(generator.cardId)];
    player.damage.push(entry(unit(1), openDamage), {...entry(unit(1), downDamage), faceDown: true});
    if (lookCount) {
      const examplesForDeck=examples.filter(sample=>/ユニット/.test(sample.cardType||'') && sample.cardId!==tested.cardId);
      for(let index=0;index<lookCount;index++) {
        const id=examplesForDeck.length?examplesForDeck[index%examplesForDeck.length].cardId:unit(index%4);
        player.remainingMain.unshift({...entry(id),positions:[index+1]});
      }
      player.remainingMain.push(entry(unit(1),Math.max(12,drawCount+2)));
    } else player.remainingMain.unshift({...entry(unit(1), Math.max(12, drawCount + 2)), positions: [1, 2, 3, 4]});

    const phase = program.event === 'enter' && slot === 'vanguard' ? 'ride' : phaseFor[program.event] || 'main';
    if (program.event === 'enter') {
      player.hand.unshift(entry(tested.cardId));
      if (slot === 'vanguard') player.field.vanguard = unit(Math.max(0, grade - 1), program.rideFrom);
      else delete player.field[slot];
    } else if (slot === 'order') player.order.push(entry(tested.cardId));
    else player.field[slot] = tested.cardId;
    const boostedAttacker = program.event==='boostEnd' ? {backLeft:'frontLeft',backCenter:'vanguard',backRight:'frontRight'}[slot] : null;
    if (boostedAttacker && !player.field[boostedAttacker]) player.field[boostedAttacker]=unit(2);
    let rideTarget;
    if (program.event === 'ridden') {
      const target=program.rideTo;
      const reference=target && examples.find(sample=>sample.cardType==='ノーマルユニット' && gradeOf(sample)>=grade && gradeOf(sample)<=grade+1 &&
        MissionTextCompiler.matchesRideTarget(target,sample.name,sample.grade));
      const targetGrade=target?.grade===null || target?.grade===undefined ? grade+1 : target.gradeMode==='atLeast' ? Math.max(grade+1,target.grade) : target.grade;
      if(!reference && (targetGrade<grade || targetGrade>grade+1)) throw Error('指定されたライド先を通常のライドで再現できません。');
      rideTarget=reference?.cardId || unit(targetGrade,target?.name||undefined);
      player.hand.unshift(entry(rideTarget));
    }

    return {cards, registrations, program, choices, slot, phase, turn, boostedAttacker,
      action: program.event === 'ridden' ? cards.get(rideTarget).name + 'にライドする' : actions[program.event],
      mission: {title: '能力の処理を確認', abilities: true, player, opponent}};
  }

  function snapshot(battle) {
    const {state, skills} = battle;
    const sides = ['player', 'opponent'].map(side => {
      const who = state[side];
      return {
        zones: Object.fromEntries(Object.keys(labels).filter(zone => Array.isArray(who[zone])).map(zone => [zone, who[zone].length])),
        stats: Object.fromEntries(Object.entries(who.field).map(([slot, id]) => [slot, {
          id, power: battle.power(who, slot), grade: skills.grade(who, slot),
          drive: skills.drive(who, slot), rested: who.rested.has(slot), rearAttack: skills.canAttackRear(who, slot)
        }])),
        energy: who.energy, damageDown: who.damageDown.size, orderRested: who.order.filter(card => card.rested).length,
        lostSkills: who.order.reduce((count, card) => count + (card.lostSkills?.size || 0), 0),
        magicRestRestricted: who.magicRestRestricted
      };
    });
    return {sides, extraTurns: state.extraTurns?.length || 0};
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
      if (last.magicRestRestricted && !first.magicRestRestricted) result.push('魔法カードをレストできる能力が制限されました。');
      for (const [slot, previous] of Object.entries(first.stats)) {
        const current = last.stats[slot];
        if (previous.id !== current?.id) continue;
        const site = owner + labels[slot];
        compare(site + 'のパワー', previous.power, current.power);
        compare(site + 'のグレード', previous.grade, current.grade);
        compare(site + 'のドライブ', previous.drive, current.drive);
        if (previous.rested && !current.rested) result.push(site + 'がスタンドしました。');
        if (current.rearAttack && !previous.rearAttack) result.push(site + 'が後列からアタックできるようになりました。');
      }
    }
    compare('追加ターン', before.extraTurns, after.extraTurns, '回');
    return result;
  }
  return {create, snapshot, changes, labels};
})();
