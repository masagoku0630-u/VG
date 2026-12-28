const MissionLearningJudgments = (() => {
  const kinds = {guard:'ガード', attack:'アタック', call:'コール', ride:'ライド', rideCost:'ライドコスト',
    order:'オーダー', move:'リアガードの移動', ability:'能力の使用', abilityCost:'能力のコスト・対象',
    trigger:'トリガーの割り振り', heal:'ヒール', feather:'ブレードフェザー・ドラゴンの対象'};
  const positions = {vanguard:'ヴァンガード', frontLeft:'左前列', frontRight:'右前列',
    backLeft:'左後列', backCenter:'中央後列', backRight:'右後列'};
  const phases = {setup:'対戦準備', ride:'ライドフェイズ', main:'メインフェイズ', battle:'バトルフェイズ', end:'エンドフェイズ'};
  const zones = {hand:'手札', deck:'山札', rideDeck:'ライドデッキ', damage:'ダメージゾーン', soul:'ソウル',
    drop:'ドロップ', bind:'バインドゾーン', field:'フィールド', order:'オーダーゾーン', guardian:'ガーディアンサークル'};
  const number = new Intl.NumberFormat('ja-JP');
  const signed = new Intl.NumberFormat('ja-JP', {signDisplay:'exceptZero', maximumFractionDigits:2});
  const score = value => signed.format(value) + '点';
  const position = key => Object.hasOwn(positions, key) ? positions[key] : key;
  const zone = key => Object.hasOwn(zones, key) ? zones[key] : key;
  const cap = (value, limit) => value + (Number(value) === limit ? '以上' : '');
  const range = (low, high, unbounded) => unbounded ? `${number.format(low)}以上` : `${number.format(low)}〜${number.format(high)}`;

  function actionText(kind, key, cards) {
    const [a, b, c, d] = key.split('|');
    const card = id => {
      if (id === 'empty') return '空きサークル';
      const name = cards?.get(id)?.name;
      return name ? `${name}［${id}］` : position(id);
    };
    switch (kind) {
      case 'guard': return {take:'ノーガード', minimum:'ガード', reserve:'ドライブに備えて余裕を持ってガード'}[key];
      case 'attack':
        if (key === 'end') return 'バトルフェイズを終了';
        if (b) return `${position(a)}から相手の${position(b)}へ（ブースト${c === 'true' ? 'あり' : 'なし'}）`;
        break;
      case 'call':
        if (key === 'stop') return 'コールを終了';
        if (a === 'overDress' || a === 'crossOverDress') {
          if (c && d) return `${card(c)}を${position(b)}に${a === 'overDress' ? 'オーバードレス' : 'クロスオーバードレス'}（素材 ${d.split(',').map(position).join('・')}）`;
        } else if (b) return `${card(b)}を${position(a)}にコール`;
        break;
      case 'ride':
        if (key === 'skip') return 'ライドをスキップ';
        if (b) return `${a === 'deck' ? 'ライドデッキ' : zone(a)}から${card(b)}にライド`;
        break;
      case 'rideCost': return `${card(key)}を捨てる`;
      case 'order': return key === 'skip' ? 'オーダーを使わない' : `${card(key)}を使う`;
      case 'move':
        if (key === 'stay') return '配置を維持';
        if (b && c) return `前列の${card(b)}と後列の${card(c)}を入れ替え`;
        break;
      case 'trigger': if (b) return `${a}を${position(b)}に割り振る`; break;
      case 'heal': if (b) return `${card(b)}（${a === 'down' ? '裏向き' : '表向き'}）を回復`; break;
      case 'feather': return `${position(a)}にパワーを付与`;
      case 'ability': {
        const fields = key.split('|'), last = fields.at(-1);
        if (fields.length >= 4 && ['use', 'skip'].includes(last)) {
          return `${fields.slice(2, -1).join('|') || card(b)}を${last === 'use' ? '使う' : '見送る'}`;
        }
        if (b === 'skip' || b === 'decline') return `能力を見送る［${a}］`;
        if (c && d) return `${position(b)}の能力で${card(c)}を選ぶ（${position(d)}）［${a}］`;
        break;
      }
      case 'abilityCost': {
        if (!b) return `${card(key)}を選ぶ`;
        if (c === 'skip') return `${b}を見送る`;
        if (c) return `${b}で${c === 'faceDown' ? '裏向きのカード' : card(c)}を選ぶ${d ? `（${zone(d)}）` : ''}`;
        break;
      }
    }
    return key;
  }

  function situationText({kind, situation}) {
    const fields = situation.split('|');
    if (kind === 'guard') {
      const [target, damage, critical, drives, gap, hand, remaining, abilities] = fields;
      const difference = Number(gap);
      const power = difference ? range((difference - 1) * 10000 + 1, difference * 10000, difference === 4) : '0（攻撃側の超過なし）';
      return `${target === 'vanguard' ? 'ヴァンガード' : 'リアガード'}への攻撃・ダメージ${cap(damage, 5)}枚・クリティカル${cap(critical, 3)}・ドライブ${drives}回。` +
        `攻撃側のパワー差 ${power}、手札${range(hand * 3, hand * 3 + 2, Number(hand) === 3)}枚、攻撃可能${cap(remaining, 3)}体、能力${abilities === 'true' ? 'あり' : 'なし'}。`;
    }
    if (fields.length !== 10) return situation || '状況の記録なし';
    const [phase, grade, ownDamage, enemyDamage, hand, ownUnits, enemyUnits, faceUp, rested, abilities] = fields;
    const phaseName = Object.hasOwn(phases, phase) ? phases[phase] : phase;
    return `${phaseName}・VGグレード${grade}・手札${range(hand * 2, hand * 2 + 1, Number(hand) === 5)}枚。` +
      `ダメージ${ownDamage}対${enemyDamage}、ユニット${ownUnits}対${enemyUnits}、表向きのダメージ${faceUp}枚、レスト${rested}体、能力${abilities === 'true' ? 'あり' : 'なし'}。`;
  }

  function render(judgment, {mode, bothSeats, cards, sharedStatus, published}) {
    const {kind, option, samples, points, count, total, without, sharedCount} = judgment;
    const item = document.createElement('li');
    const heading = document.createElement('h4');
    heading.textContent = kinds[kind];
    const action = document.createElement('p');
    action.className = 'learning-judgment-action';
    action.textContent = actionText(kind, option, cards);
    const situation = document.createElement('p');
    situation.className = 'learning-judgment-situation';
    situation.textContent = situationText(judgment);
    const actors = new Map();
    const labels = bothSeats ? ['プレイヤー1', 'プレイヤー2'] : [published ? 'プレイヤー' : '自分', mode === 'npc' ? 'NPC' : '相手'];
    for (const {side, won} of samples) {
      const label = side ? `${labels[side === 'player' ? 0 : 1]}（${won ? '勝利' : '敗北'}）` : '判断者の記録なし';
      actors.set(label, (actors.get(label) || 0) + 1);
    }
    const fields = new Map([
      ['判断した側', [...actors].map(([label, n]) => `${label} ${n}件`).join('／')],
      ['この履歴の評価点', `${samples.length}件・合計 ${score(points)}`]
    ]);
    if (kind === 'guard') {
      const guarded = samples.filter(sample => sample.blocked).length;
      const used = samples.map(sample => sample.spent);
      const min = Math.min(...used), max = Math.max(...used);
      fields.set('ガード結果', `防いだ ${guarded}件／ヒット ${samples.length - guarded}件／ガーディアン ${min === max ? min : `${min}〜${max}`}枚`);
    }
    const influence = `同じ条件でこの行動が候補になると、評価をこの対戦の平均 ${score(points / samples.length)} に近づけます。`;
    fields.set('NPCへの反映', kind === 'feather' ? '現在のNPCはこの判断を候補として評価していません。' : published ? influence :
      `この履歴分を含めると、同じ候補の学習記録は ${without.count}件（合計 ${score(without.total)}） → ${count}件（合計 ${score(total)}）。${influence}`);
    if (mode === 'online' && sharedStatus === 'loaded') fields.set('現在のオンライン共有', `${sharedCount}件`);
    const info = document.createElement('dl');
    for (const [label, value] of fields) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      info.append(term, description);
    }
    item.append(heading, action, situation, info);
    return item;
  }

  return {render};
})();
