/* カード名に依存しない能力文コンパイラー。
 * compileLine → timing / zones / condition / steps（共通命令）。
 * 文を先頭からすべて消費できた場合だけ実行可能。未知の残りは diagnostics に返す。
 * 新しい構文は statements に追加し、実行命令は mission-text-runtime.js に実装する。
 */
const MissionTextCompiler = (() => {
  const vocabulary = typeof AbilityVocabulary !== 'undefined' ? AbilityVocabulary : typeof require === 'function' ? require('./ability-vocabulary.js') : null;
  const blocks = typeof AbilityBlocks !== 'undefined' ? AbilityBlocks : require('./ability-blocks.js');
  const normalize = text => (vocabulary ? vocabulary.normalize(text) : String(text || '').normalize('NFKC')).replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
  const plain = text => String(text || '').normalize('NFKC').replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
  const rows = { 前列: 'front', 後列: 'back', 中央後列: 'backCenter' };
  const circleNames = { V: 'ヴァンガードサークル', R: 'リアガードサークル', G: 'ガーディアンサークル', order: 'オーダーゾーン', hand: '手札', drop: 'ドロップ', damage: 'ダメージゾーン' };
  const sourceNames = { 山札: 'deck', 手札: 'hand', ドロップ: 'drop', ソウル: 'soul' };
  const timings = [
    ['このユニットがヴァンガードにアタックした時、', 'attack', 'targetV'],
    ['このユニットがヴァンガードにアタックしたバトル終了時、', 'battleEnd', 'targetV'],
    ['このユニットがアタックしたバトル終了時、', 'battleEnd'],
    ['このユニットがブーストしたバトル終了時、', 'boostEnd'],
    ['このユニットがアタックした時、', 'attack'],
    ['あなたのバトルフェイズ開始時、', 'battleStart'],
    ['バトルフェイズ開始時、', 'battleStart'],
    ['このユニットが登場した時、', 'enter'],
    ['このユニットがライドされた時、', 'ridden'],
    ['あなたのターン終了時、', 'turnEnd']
  ];
  const timingChoices = [
    ['このユニットが登場した時', '登場した時（原文のサークル）'],
    ['このユニットが(V)に登場した時', 'ヴァンガードに登場した時'],
    ['このユニットが(R)に登場した時', 'リアガードに登場した時'],
    ['このユニットが手札から(R)に登場した時', '手札からリアガードに登場した時'],
    ['ライドデッキからライドする際にこのカードが手札から捨てられた時', 'ライドデッキからのライドで手札から捨てた時'],
    ['このユニットが手札から(G)に置かれた時', '手札からガーディアンに置かれた時'],
    ['このユニットが(G)に置かれた時', 'ガーディアンに置かれた時'],
    ['このユニットがライドされた時', 'このユニットがライドされた時'],
    ['あなたのバトルフェイズ開始時', '自分のバトルフェイズ開始時'],
    ['このユニットがアタックした時', 'アタックした時'],
    ['このユニットがヴァンガードにアタックした時', 'ヴァンガードにアタックした時'],
    ['このユニットがアタックしたバトル終了時', 'アタックしたバトル終了時'],
    ['このユニットがヴァンガードにアタックしたバトル終了時', 'ヴァンガードにアタックしたバトル終了時'],
    ['このユニットがブーストしたバトル終了時', 'ブーストしたバトル終了時'],
    ['あなたのターン終了時', '自分のターン終了時']
  ];
  const entryTiming = /^このユニットが((?:(?:中央後列|前列|後列)の)?\([VRG]\))に登場した時、/u;
  const handEntryTiming = /^このユニットが手札から((?:(?:中央後列|前列|後列)の)?\(R\))に登場した時、/u;
  const rideDiscardTiming = /^ライドデッキからライドする際にこのカードが手札から捨てられた時、/u;
  const guardEntryTiming = /^この(?:ユニット|カード)が(手札から)?\(G\)に置かれた時、/u;
  const qualifiedBoost = /^このユニットがグレード(\d+)以上の〈([^〉]+)〉をブーストした時、/u;
  const qualifiedUnitAttack = /^グレード(\d+)以上の〈([^〉]+)〉がアタックした時、/u;
  const rideTiming = /^このユニットが「([^」]+)」からライドして登場した時、/u;
  const riddenDraw = /^このユニットがライドされた時、あなたが後攻なら、?(\d+)枚引く。$/u;
  const qualifiedRidden = /^この(?:ユニット|カード)が、?(?:「([^」]+)」(を含む)?(?:の)?(?:グレード(\d+)(以上)?)?(?:の?(?:ユニット|カード))?|グレード(\d+)(以上)?(?:の?(?:ユニット|カード))?)にライドされた(?:時|とき)(?:、|$)/u;
  const gradedBattleEnd = /^このユニットがグレード(\d+)以上にアタックしたバトル終了時、相手のダメージゾーンが(\d+)枚以上で、このターンにこのユニットが(\d+)回以上アタックしているなら、/u;
  const divineReminder = /\(ディヴァインスキルはあなたの他のカードも含めてファイト中合計1回だけ使える\)$/u;
  const turnPrefix = /^(あなた|自分|相手)のターン中、/u;
  const ownVanguardGate = /^あなたのヴァンガードが「([^」]+)」を含む(?:グレード(\d+)以上)?なら、/u;
  const ownVanguardRaceGate = /^あなたのヴァンガードが〈([^〉]+)〉なら、/u;
  const enemyGradeGate = /^相手のヴァンガードがグレード(\d+)以上なら、/u;
  function readRideTarget(phrase) {
    const value = plain(phrase), m = qualifiedRidden.exec(value);
    if (!m || m[0] !== value) return null;
    const grade = m[3] ?? m[5];
    return { name: m[1] || '', nameMode: m[2] ? 'contains' : 'exact', grade: grade === undefined ? null : Number(grade), gradeMode: (m[4] || m[6]) ? 'atLeast' : 'exact' };
  }
  function formatRideTiming({ name = '', nameMode = 'contains', grade = null, gradeMode = 'exact' } = {}) {
    const cardName = String(name).trim().replace(/^「|」$/gu, '');
    const gradeText = grade === null || grade === '' ? '' : 'グレード' + grade + (gradeMode === 'atLeast' ? '以上' : '');
    if (!cardName && !gradeText) return 'このユニットがライドされた時';
    const nameText = cardName ? '「' + cardName + '」' + (nameMode === 'contains' ? 'を含む' : gradeText ? 'の' : '') : '';
    const unitText = cardName && nameMode === 'contains' && !gradeText ? 'ユニット' : '';
    return 'このユニットが' + nameText + gradeText + unitText + 'にライドされた時';
  }
  function matchesRideTarget(target, names, grade) {
    if (!target) return true;
    const norm = value => String(value || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
    const list = Array.isArray(names) ? names : [names];
    const nameMatches = !target.name || list.some(value => target.nameMode === 'contains' ? norm(value).includes(norm(target.name)) : norm(value) === norm(target.name));
    return nameMatches && (target.grade === null || (target.gradeMode === 'atLeast' ? Number(grade) >= target.grade : Number(grade) === target.grade));
  }
  function readCircle(text) {
    if (text.trim() === 'オーダーゾーン') return { circle: 'order' };
    if (text.trim() === 'ドロップ') return { circle: 'drop' };
    if (text.trim() === 'ダメージゾーン') return { circle: 'damage' };
    const match = /^(?:(中央後列|前列|後列)の[ \t]*)?(?:\(([VRG])\)|([VRG]))$/u.exec(text.trim());
    if (!match) return null;
    const [, label, parenthesized, bare] = match, circle = parenthesized || bare;
    if (label && circle !== 'R') return null;
    return { circle, row: rows[label], label };
  }
  function readHeader(line) {
    const match = /^(?:【(ディヴァインスキル|ファントムスキル)】-)?【(起|自|永)】([^:]*):(.*)$/u.exec(line);
    if (!match) return null;
    const [, skill, kind, header, body] = match;
    const tag = /(?:(中央後列|前列|後列)の[ \t]*)?【([^】]+)】/gu;
    if (header.replace(tag, '').trim()) return null;
    const tags = [...header.matchAll(tag)].map(([, row, text]) => (row ? row + 'の' : '') + text.trim());
    const once = tags.includes('ターン1回');
    const zones = tags.filter(text => text !== 'ターン1回').flatMap(text => text.split('/').map(readCircle));
    return { kind, body, divine: skill === 'ディヴァインスキル', phantom: skill === 'ファントムスキル', once, zones: zones.includes(null) ? null : zones };
  }
  function matchesRow(row, slot) {
    return !row || (row === 'backCenter' ? slot === row : slot.startsWith(row));
  }
  function matchesZone(zones, slot) {
    const boardCircles = { vanguard: 'V', guardian: 'G', order: 'order', hand: 'hand', drop: 'drop', damage: 'damage', soul: 'soul', crest: 'crest' };
    const circle = boardCircles[slot] || (/^(?:front|back)/u.test(slot) ? 'R' : null);
    return zones.some(zone => zone.circle === circle && matchesRow(zone.row, slot));
  }
  function effectiveSlots(rule) {
    return ['vanguard', 'frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight', 'guardian', 'order', 'hand', 'drop', 'damage']
      .filter(slot => matchesZone(rule.zones, slot) && (!rule.triggerZone || matchesZone([rule.triggerZone], slot)));
  }
  function sequence(source) {
    let rest = source; const steps = [];
    const take = (re, build) => { const m = re.exec(rest); if (!m) return false; steps.push(build(m)); rest = rest.slice(m[0].length); return true; };
    while (rest) {
      // 条件に続く文全体は同じ分岐。未対応の条件を読み飛ばさない。
      const condition = /^(相手のヴァンガードがグレード(\d+)以上|あなたの時刻印ゲージが(\d+)枚以上)なら、(?:さらに)?/.exec(rest);
      if (condition) { const nested = sequence(rest.slice(condition[0].length)); return { steps: [...steps, { op: 'if', condition: condition[2] ? { kind: 'enemyGrade', min: +condition[2] } : { kind: 'gauge', min: +condition[3] }, steps: nested.steps }], rest: nested.rest }; }
      if (take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト)】\((\d+)\)か【エネルギーブラスト】\((\d+)\)\](?:する)?ことで、/u, m => ({ op: 'chooseCost', options: [{ op: 'cost', zone: m[1] === 'ソウルブラスト' ? 'soul' : 'damage', count: +m[2] }, { op: 'cost', zone: 'energy', count: +m[3] }] }))) continue;
      if (take(/^【コスト】\[【エネルギーブラスト】\((\d+)\)[,、]バインドゾーンから赫月カードを1枚、赫月マーカーのない\(R\)に赫月マーカーとして表で置く\]ことで、/u, m => ({ op: 'cost', zone: 'energy', count: +m[1], placeKakugetsuMarker: true }))) continue;
      if (take(/^【コスト】\[「([^」]+)」を【ソウルブラスト】\((\d+)\)\](?:する)?ことで、/u, m => ({ op: 'cost', zone: 'soul', name: m[1], count: +m[2] }))) continue;
      if (take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\((\d+)\)([,、]このユニットを退却させる)?\](?:する)?ことで、/, m => ({ op: 'cost', zone: ({ 'カウンターブラスト': 'damage', 'ソウルブラスト': 'soul', 'エネルギーブラスト': 'energy' })[m[1]], count: +m[2], ...(m[3] ? { retireSelf: true } : {}) }))) continue;
      if (take(/^【コスト】\[手札から(\d+)枚捨てる\]ことで、/, m => ({ op: 'cost', zone: 'hand', count: +m[1] }))) continue;
      if (take(/^【コスト】\[このカードを【レスト】させる\]ことで、/, () => ({ op: 'restOrder' }))) continue;
      if (take(/^あなたの山札から、?(福音|赫月)カードを(\d+)枚(まで)?探し、公開して手札に加え、山札をシャッフルする。/u, m => ({ op: 'searchOrder', subtype: m[1], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの山札から、?(赫月カードか極大魔法カード|極大魔法カードか赫月カード)を(\d+)枚(まで)?探し、(?:捨て|ドロップに置き)、山札をシャッフルする。/u, m => ({ op: 'searchDeckOrderToDrop', subtypes: ['赫月', '極大魔法'], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの、?山札か表のダメージゾーンから、?極大魔法カードか赫月カードを1枚まで探し、ドロップに置き、山札から探したなら、山札をシャッフルする。ダメージゾーンから置いたなら、あなたの山札を上から1枚ダメージゾーンに置く。/u, () => ({ op: 'searchOrderToDrop', subtypes: ['極大魔法', '赫月'] }))) continue;
      if (take(/^そのターン中、あなたは『あなたは、オーダーを2回プレイでき、このターンにあなたがプレイしたオーダーと同名のオーダーはプレイできない。』を得る。/u, () => ({ op: 'orderPlayLimit', count: 2, distinctNames: true }))) continue;
      if (take(/^あなたの山札を上から(\d+)枚見て、(\d+)枚(まで)?選び、(?:捨て|ドロップに置き)、山札をシャッフルする。/u, m => ({ op: 'lookTopDiscard', look: +m[1], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの山札を上から、?あなたの〈([^〉]+)〉のユニットと同じ枚数見て、1枚選び、手札に加え、〈([^〉]+)〉かノーマルオーダーを1枚まで選び、ドロップに置き、山札をシャッフルする。/u, m => ({ op: 'lookRaceHandAndDrop', countRace: m[1], dropRace: m[2] }))) continue;
      if (take(/^あなたの、?((?:山札|手札|ドロップ|ソウル)(?:か(?:山札|手札|ドロップ|ソウル))*)から、?(それぞれ別名の)?(魔法カード|セットオーダー(?:カード)?)を(?:合計)?(\d+)枚(まで)?(?:選び|探し)、オーダーゾーンに置く。(?:山札から探したなら、山札をシャッフルする。)?(?:手札から(?:1枚以上)?置いたなら、(\d+)枚引く。)?/u, m => ({
        op: 'placeOrder', sources: m[1].split('か').map(source => sourceNames[source]), distinctNames: !!m[2],
        magicOnly: m[3] === '魔法カード', count: +m[4], optional: !!m[5], drawIfHand: Number(m[6] || 0)
      }))) continue;
      if (take(/^あなたのドロップから守護者を持たないノーマルユニットを(\d+)枚(まで)?選び、\(R\)にコールする。/u, m => ({ op: 'call', source: 'ドロップ', count: +m[1], optional: !!m[2], normalNonSentinel: true }))) continue;
      if (take(/^あなたのドロップから、?「([^」]+)」を含むそれぞれ別名のグレード(\d+)以上のユニットカードを(\d+)枚(まで)?選び、\(R\)にコールする。/u, m => ({ op: 'call', source: 'ドロップ', nameIncludes: m[1], minGrade: +m[2], count: +m[3], optional: !!m[4], distinctNames: true }))) continue;
      if (take(/^あなたのユニットを1枚選び、そのターン中、(?:そのユニットの)?パワー([+-]\d+)。/u, m => ({ op: 'unitPower', amount: +m[1] }))) continue;
      if (take(/^あなたのユニットを1枚選び、そのバトル中、ヒットされない。/u, () => ({ op: 'preventHit' }))) continue;
      if (take(/^あなたの手札が(\d+)枚以上なら、手札から(\d+)枚選び、捨てる。/u, m => ({ op: 'discardIfHand', min: +m[1], count: +m[2] }))) continue;
      if (take(/^そのターン中、あなたは自分のオーダーゾーンの魔法を「魔法師」を含むユニットの能力以外で【レスト】できない。/u, () => ({ op: 'restrictMagicRest' }))) continue;
      if (take(/^このファイト中、この能力を失う。/u, () => ({ op: 'loseOrderSkill' }))) continue;
      if (take(/^あなたの手札から(\d+)枚選び、捨てる。/u, m => ({ op: 'cost', zone: 'hand', count: +m[1] }))) continue;
      if (take(/^(?:あなたは)?「([^」]+)」を(\d+)枚(まで)?(?:選び、)?(?:(?:(中央後列|前列|後列)の)?\(R\)に)?コールする。/, m => ({ op: 'externalCall', name: m[1], count: +m[2], optional: !!m[3], row: rows[m[4]] }))) continue;
      if (take(/^(?:このカード|このユニット|自身)を(?:ソウルから)?(?:(中央後列|前列|後列)の)?(?:\(R\)|リアガードサークル)にコール(?:する。|し、)/u, m => ({ op: 'callRiddenSelf', row: rows[m[1]] }))) continue;
      if (take(/^あなたの(ドロップ|手札|山札)から、?グレードの合計があなたのダメージゾーンの枚数以下になるように、それぞれ異なるグレードを(\d+)枚まで選び、(?:(中央後列|前列|後列)の)?\(R\)にコールする。/, m => ({ op: 'call', source: m[1], count: +m[2], optional: true, distinctGrade: true, totalDamage: true, row: rows[m[3]] }))) continue;
      if (take(/^あなたの(ドロップ|手札|山札)から、?(?:グレード(\d+)以下の)?(?:ユニット|カード)を(\d+)枚(まで)?選び、(?:(?:(中央後列|前列|後列)の)?\(R\)に)?コールする。/, m => ({ op: 'call', source: m[1], maxGrade: m[2] === undefined ? null : +m[2], count: +m[3], optional: !!m[4], row: rows[m[5]] }))) continue;
      if (take(/^あなたの(ドロップ|手札|山札)から、?グレード(\d+)以下を(\d+)枚(まで)?選び、(?:(中央後列|前列|後列)の)?\(R\)にコールする。/u, m => ({ op: 'call', source: m[1], maxGrade: +m[2], count: +m[3], optional: !!m[4], row: rows[m[5]] }))) continue;
      if (take(/^あなたの(後列の)?リアガードを(\d+)枚(まで)?選び、そのターン中、そのユニットは後列からでもアタックできる。/, m => ({ op: 'rearAttack', backOnly: !!m[1], count: +m[2], optional: !!m[3], duration: 'turn' }))) continue;
      if (take(/^そのターン中、あなたの(後列|前列)のリアガードすべてのパワー([+-]\d+)(?:し、|。)/, m => ({ op: 'rowPower', row: m[1] === '後列' ? 'back' : 'front', amount: +m[2], duration: 'turn' }))) continue;
      if (take(/^(次の相手のターン終了時まで|そのターン中)、このユニットのグレード([+-]\d+)\/ドライブ([+-]\d+)。/, m => ({ op: 'stats', grade: +m[2], drive: +m[3], duration: m[1] === 'そのターン中' ? 'turn' : 'enemyEnd' }))) continue;
      const powerAndDrive = /^そのターン中、このユニットのパワー([+-]\d+)。相手のヴァンガードがグレード(\d+)以上なら、さらにドライブ([+-]\d+)。/u.exec(rest);
      if (powerAndDrive) {
        steps.push({ op: 'stats', power: +powerAndDrive[1], duration: 'turn' },
          { op: 'if', condition: { kind: 'enemyGrade', min: +powerAndDrive[2] }, steps: [{ op: 'stats', drive: +powerAndDrive[3], duration: 'turn' }] });
        rest = rest.slice(powerAndDrive[0].length); continue;
      }
      if (take(/^そのターン中、このユニットのパワー([+-]\d+)。/, m => ({ op: 'stats', power: +m[1], duration: 'turn' }))) continue;
      if (take(/^そのバトル中、このユニットのパワー([+-]\d+)(?:し、|。)/u, m => ({ op: 'stats', power: +m[1], duration: 'battle' }))) continue;
      if (take(/^あなたと相手の、?(前列|後列)のリアガードすべてを退却させ(?:、|る。)/u, m => ({ op: 'retireBothRows', row: rows[m[1]] }))) continue;
      if (take(/^そのバトル終了時、このユニットを【スタンド】させ、そのターン中、ドライブ([+-]\d+)。/u, m => ({
        op: 'atBattleEnd', steps: [{ op: 'standSelf' }, { op: 'stats', drive: +m[1], duration: 'turn' }]
      }))) continue;
      if (take(/^そのバトル終了時、このユニットを退却させ、(\d+)枚引く。/u, m => ({
        op: 'atBattleEnd', steps: [{ op: 'retireSelf' }, { op: 'draw', count: +m[1] }]
      }))) continue;
      if (take(/^そのバトル終了時、【コスト】\[このユニットを退却させる\]ことで、あなたのドロップから、?あなたのヴァンガードと別名の「([^」]+)」を含むグレード(\d+)を(\d+)枚選び、手札に加える。/u, m => ({
        op: 'atBattleEnd', steps: [{ op: 'retireSelfCost' }, { op: 'recoverDrop', nameIncludes: m[1], grade: +m[2], count: +m[3], differentVanguard: true }]
      }))) continue;
      if (take(/^このユニットを【スタンド】(?:させる。|させ、(?=.))/u, () => ({ op: 'standSelf' }))) continue;
      if (take(/^あなたの赫月マーカーのある\(R\)にいる「([^」]+)」を含むグレード(\d+)すべてを【スタンド】させる。/u, m => ({ op: 'standMarkedRear', nameIncludes: m[1], grade: +m[2] }))) continue;
      if (steps.at(-1)?.op === 'standSelf' && take(/^そのターン中、ドライブ([+-]\d+)。/u, m => ({ op: 'stats', drive: +m[1], duration: 'turn' }))) continue;
      if (take(/^あなたの、\(R\)か手札から(\d+)枚選び、時刻印ゲージとして表で置く。/, m => ({ op: 'gauge', count: +m[1] }))) continue;
      if (take(/^置いたなら、そのターン中、このユニットは『トリプルドライブ』を得る。/, () => ({ op: 'ifMoved', steps: [{ op: 'stats', driveBase: 3, duration: 'turn' }] }))) continue;
      if (take(/^あなたは追加(\d+)ターンを得る。/, m => ({ op: 'extraTurn', count: +m[1], skip: [], drive: 0 }))) continue;
      if (take(/^その追加ターン中、このユニットのドライブ([+-]\d+)し、その追加ターンではライドフェイズとメインフェイズを行わない。/, m => ({ op: 'extraOptions', drive: +m[1], skip: ['ride', 'main'] }))) continue;
      if (take(/^(?:あなたは)?(?:山札から)?(\d+)枚引(?:く。|き、(?=.))/, m => ({ op: 'draw', count: +m[1] }))) continue;
      if (take(/^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。/, m => ({ op: m[1] === 'ソウルチャージ' ? 'sc' : 'cc', count: +m[2] }))) continue;
      if (take(/^相手の(?:(中央後列|前列|後列)の)?(?:リアガード|\(R\)のユニット)を(\d+)枚(まで)?選び、(退却させる|バインドする|除外する)。/, m => ({ op: 'removeRear', count: +m[2], optional: !!m[3], row: rows[m[1]], to: { 退却させる: 'drop', バインドする: 'bind', 除外する: 'removed' }[m[4]] }))) continue;
      break;
    }
    return { steps, rest };
  }
  // 基本種別は登録不要。後続の文が未対応でも種別の説明とは区別する。
  function describeActivation(text) {
    const line = normalize(text), head = readHeader(line);
    const kind = head?.kind || /^\s*(?:【[^】]+】-)?【([起自永])】/u.exec(line)?.[1];
    if (!kind) return '';
    const body = head?.body || '';
    const period = turnPrefix.exec(body)?.[1];
    const timing = /^(.*?(?:した時|された時|開始時|終了時|置かれた時|捨てられた時))、/u.exec(body)?.[1];
    const descriptions = {
      起: '【起】自分のメインフェイズに任意で使えます。',
      自: '【自】' + (timing ? '「' + timing + '」' : 'テキストで指定されたタイミング') + 'に発動します。コストや選択がある場合は、使うか選べます。',
      永: '【永】' + (period === '相手' ? '相手のターン中' : period ? '自分のターン中' : '自分・相手のターン中') + '、条件を満たしている間に適用されます。'
    };
    const zones = head?.zones?.length ? head.zones : rideDiscardTiming.test(body) ? [{ circle: 'drop' }] : guardEntryTiming.test(body) ? [readCircle('G')] : rideTiming.test(body) || riddenDraw.test(body) || qualifiedRidden.test(body)
      ? [readCircle('V')] : [readCircle((handEntryTiming.exec(body) || entryTiming.exec(body))?.[1] || '')].filter(Boolean);
    const zoneText = zones.map(zone => (zone.label ? zone.label + 'の' : '') + circleNames[zone.circle]).join('、');
    return descriptions[kind] + (zoneText ? ' 有効な場所は' + zoneText + 'です。' : '') +
      (head?.once ? ' 【ターン1回】この能力を使えるのは同じターン中に1回です。' : '');
  }
  function compileLine(text) {
    const special = recipePrograms(text);
    if (special) return special[0];
    const line = normalize(text);
    const playable = compileDropPlayableOrder(line);
    if (playable) return { ok: true, text, event: 'normalOrder', zones: [{ circle: 'hand' }, { circle: 'drop' }], ...playable };
    if (/^\(これは.+・トークンを表すカードであり、デッキには入れられない\)$/u.test(line))
      return { ok: true, text, event: 'deckRule', zones: [], steps: [] };
    if (/^【永】:守護者(?:\(守護者を持つカードはデッキに合計4枚まで入れられる\))?$/u.test(line))
      return { ok: true, text, event: 'deckRule', zones: [], steps: [] };
    const head = readHeader(line);
    const fail = (reason, rest = line, stage) => ({ ok: false, text, reason, rest, ...(stage ? { stage } : {}) });
    if (!head?.zones) return fail('発動形式が未対応');
    if (head.kind !== '起' && head.zones.some(zone => ['drop', 'damage'].includes(zone.circle))) return fail('発動形式が未対応');
    let { body, zones } = head, event = head.kind === '起' ? 'main' : head.kind === '永' ? 'continuous' : null;
    if (head.divine) body = body.replace(divineReminder, '');
    const forced = head.kind === '自' && /\(この効果は強制\)$/u.test(body);
    if (forced) body = body.replace(/\(この効果は強制\)$/u, '').trim();
    let condition = null, triggerZone = null, targetV = false, rideFrom = null, rideTo = null, enterFrom = null, boostTarget = null, attackTarget = null;
    if (event === 'continuous') {
      if (!zones.length && body === 'このカードはこのカードの能力以外でバインドされない。')
        return { ok: true, text, event: 'restriction', zones, steps: [{ op: 'protectBind' }] };
      if (!zones.length || head.once || head.divine || head.phantom) return fail('発動形式が未対応');
      if (zones.some(zone => zone.circle === 'order') && body === 'このカードの能力でユニットをコールする際、そのコールではコールされたユニットの【自】能力は発動しない。') {
        return { ok: true, text, event, zones, steps: [{ op: 'suppressCalledAuto' }] };
      }
      if (zones.every(zone => zone.circle === 'order')) {
        let m;
        if ((m = /^あなたは「([^」]+)」以外のグレード(\d+)以上にライドできない。$/u.exec(body)))
          return { ok: true, text, event, zones, steps: [{ op: 'restrictRide', name: m[1], minGrade: +m[2] }] };
        if ((m = /^「([^」]+)」以外の、あなたの〈([^〉]+)〉のノーマルユニットすべては『インターセプト』と『ブースト』を得て、後列からでもインターセプトできる。$/u.exec(body)))
          return { ok: true, text, event, zones, steps: [{ op: 'grantBoostIntercept', exceptName: m[1], race: m[2] }] };
        if ((m = /^「([^」]+)」を含むグレード(\d+)以上のあなたの〈([^〉]+)〉すべてのシールド([+-]\d+)。$/u.exec(body)))
          return { ok: true, text, event, zones, steps: [{ op: 'raceShield', nameIncludes: m[1], minGrade: +m[2], race: m[3], amount: +m[4] }] };
        if ((m = /^あなたの赫月マーカーのある\(R\)にいる「([^」]+)」を含むグレード(\d+)すべては、相手のカードの影響を受けず、パワー([+-]\d+)。$/u.exec(body)))
          return { ok: true, text, event, zones, steps: [{ op: 'markedRearProtection', nameIncludes: m[1], grade: +m[2], power: +m[3] }] };
      }
      const period = turnPrefix.exec(body);
      let statsBody = period ? body.slice(period[0].length) : body;
      const gate = ownVanguardGate.exec(statsBody);
      const enemyGate = enemyGradeGate.exec(statsBody);
      if (gate) statsBody = statsBody.slice(gate[0].length);
      else if (enemyGate) statsBody = statsBody.slice(enemyGate[0].length);
      const stat = /^このユニットの(パワー|シールド)([+-]\d+)(?:\/シールド([+-]\d+))?。(?:\(相手ターンも有効\))?$/.exec(statsBody);
      if (stat) return {
        ok: true, text, event, zones,
        condition: gate ? { kind: 'ownVanguard', name: gate[1], min: Number(gate[2] || 0) } : enemyGate ? { kind: 'enemyGrade', min: +enemyGate[1] } : null,
        steps: [{ op: 'continuousStats', turn: period?.[1] || 'both', stat: stat[1], amount: +stat[2], shield: stat[3] === undefined ? null : +stat[3] }]
      };
      const m = /^あなたのターン中、あなたの時刻印ゲージの「([^」]+)」1枚につき、あなたの前列のリアガードすべてのパワー([+-]\d+)。$/.exec(body);
      if (!m) return fail('永続能力の条件・処理が未対応', statsBody, 'continuous');
      return { ok: true, text, event, zones, steps: [{ op: 'gaugeAura', name: m[1], amount: +m[2] }] };
    }
    if (head.kind === '自') {
      const starterDraw = riddenDraw.exec(body);
      if (starterDraw && zones.every(zone => zone.circle === 'V')) {
        return {
          ok: true, text, event: 'ridden', zones: [readCircle('V')], condition: { kind: 'wentSecond' },
          once: head.once, divine: head.divine, steps: [{ op: 'draw', count: Number(starterDraw[1]) }]
        };
      }
      const handEntry = handEntryTiming.exec(body);
      const entry = handEntry || entryTiming.exec(body);
      const ride = rideTiming.exec(body);
      const ridden = qualifiedRidden.exec(body);
      const gradedAttack = gradedBattleEnd.exec(body);
      const boost = qualifiedBoost.exec(body);
      const unitAttack = qualifiedUnitAttack.exec(body);
      const rideDiscard = rideDiscardTiming.exec(body);
      const guardEntry = guardEntryTiming.exec(body);
      if (rideDiscard) {
        event = 'rideDiscard'; zones = [{ circle: 'drop' }]; enterFrom = 'hand'; body = body.slice(rideDiscard[0].length);
      } else if (guardEntry) {
        event = 'guardianEnter'; zones = [readCircle('G')]; enterFrom = guardEntry[1] ? 'hand' : null; body = body.slice(guardEntry[0].length);
      } else if (ridden) {
        event = 'ridden'; rideTo = readRideTarget(ridden[0]); body = body.slice(ridden[0].length);
      } else if (entry || ride) {
        triggerZone = readCircle(entry ? entry[1] : 'V');
        if (!triggerZone || triggerZone.circle === 'G') return fail('発動タイミングが未対応', body);
        if (!zones.length) zones = [triggerZone];
        event = 'enter';
        body = body.slice((entry || ride)[0].length);
        rideFrom = ride?.[1] ?? null;
        if (handEntry) enterFrom = 'hand';
      } else if (boost) {
        event = 'boost'; boostTarget = { minGrade: +boost[1], race: boost[2] }; body = body.slice(boost[0].length);
      } else if (unitAttack) {
        event = 'unitAttack'; attackTarget = { minGrade: +unitAttack[1], race: unitAttack[2] }; body = body.slice(unitAttack[0].length);
      } else if (gradedAttack) {
        const [phrase, grade, damage, attacks] = gradedAttack;
        event = 'battleEnd';
        condition = { kind: 'gradedAttackEnd', grade: Number(grade), damage: Number(damage), attacks: Number(attacks) };
        body = body.slice(phrase.length);
      } else {
        const timing = timings.find(([phrase]) => body.startsWith(phrase));
        if (!timing) return fail('発動タイミングが未対応', body);
        body = body.slice(timing[0].length);
        event = timing[1];
        targetV = timing[2] === 'targetV';
      }
    }
    if (event === 'main' && zones.length === 1 && zones[0].circle === 'drop') {
      const token = /^あなたのオーダーゾーンに「([^」]+)」がないなら、【コスト】\[このカードをバインドする\]ことで、あなたのオーダーゾーンに([^。]+)・トークンを1枚置く。$/u.exec(body);
      if (token && token[1] === token[2]) return { ok: true, text, event, zones, condition: { kind: 'noOrder', name: token[1] }, steps: [{ op: 'bindSelf' }, { op: 'placeOrderToken', name: token[2] }], once: head.once, divine: head.divine };
      return fail('ドロップの起動能力が未対応', body);
    }
    if (event === 'main' && zones.length === 1 && zones[0].circle === 'damage') {
      if (body === '【コスト】[このカードをドロップに置く]ことで、あなたの山札を上から1枚ダメージゾーンに置く。')
        return { ok: true, text, event, zones, steps: [{ op: 'replaceSelfDamage' }], once: head.once, divine: head.divine };
      return fail('ダメージゾーンの起動能力が未対応', body);
    }
    if (event === 'ridden') {
      if (!zones.length) zones = [readCircle('V')];
      if (zones.some(zone => zone.circle !== 'V')) return fail('ライドされたユニットの有効範囲が未対応');
      const second = /^あなたが後攻なら、?/.exec(body);
      if (second) { condition = { kind: 'wentSecond' }; body = body.slice(second[0].length); }
    }
    if (!zones.length || (event !== 'guardianEnter' && zones.some(zone => zone.circle === 'G'))) return fail('発動形式が未対応');
    if (triggerZone && !['vanguard', 'frontLeft', 'backLeft', 'backCenter'].some(slot => matchesZone(zones, slot) && matchesZone([triggerZone], slot)))
      return fail('発動するサークルが原文の設定と一致しません');
    if (['boost', 'boostEnd'].includes(event) && zones.some(zone => zone.circle !== 'R')) return fail('ブーストするユニットの有効範囲が未対応');
    // 発動条件はコスト支払いより前に判定。
    const gate = /^(あなたの時刻印ゲージが(\d+)枚以上|相手のヴァンガードがグレード(\d+)以上)なら、/.exec(body);
    if (!condition && gate) { condition = gate[2] ? { kind: 'gauge', min: +gate[2] } : { kind: 'enemyGrade', min: +gate[3] }; body = body.slice(gate[0].length); }
    const vanguardGate = ownVanguardGate.exec(body);
    if (!condition && vanguardGate) {
      condition = { kind: 'ownVanguard', name: vanguardGate[1], min: Number(vanguardGate[2] || 0) };
      body = body.slice(vanguardGate[0].length);
    }
    const raceGate = ownVanguardRaceGate.exec(body);
    if (!condition && raceGate) { condition = { kind: 'ownVanguardRace', race: raceGate[1] }; body = body.slice(raceGate[0].length); }
    const parsed = sequence(body); if (parsed.rest || !parsed.steps.length) return fail('この部分の解釈が未対応', parsed.rest || body, 'effect');
    const hasStep = (steps, op) => steps.some(step => step.op === op || (step.steps && hasStep(step.steps, op)));
    const includesOrder = zones.some(zone => zone.circle === 'order');
    if (event !== 'ridden' && hasStep(parsed.steps, 'callRiddenSelf')) return fail('このカード自身をソウルからコールする発動場所・タイミングが未対応', body);
    if (event === 'ridden' && ['stats', 'standSelf'].some(op => hasStep(parsed.steps, op))) return fail('ライドされたカード自身への処理が未対応', body);
    if (parsed.steps.some(step => step.retireSelf) && zones.some(zone => zone.circle !== 'R')) return fail('退却するユニットの有効範囲が未対応', body);
    if (hasStep(parsed.steps, 'atBattleEnd') && (!['attack', 'boost'].includes(event) || includesOrder)) {
      return fail('バトル終了時の処理にはアタック時またはブースト時の能力が必要です', body);
    }
    if (parsed.steps.some(step => step.duration === 'battle') && !['attack', 'boost'].includes(event)) return fail('バトル中の効果を適用する発動タイミングが未対応', body);
    if ((hasStep(parsed.steps, 'retireSelf') || hasStep(parsed.steps, 'retireSelfCost')) && zones.some(zone => zone.circle !== 'R')) return fail('退却するユニットの有効範囲が未対応', body);
    if (includesOrder && hasStep(parsed.steps, 'standSelf')) return fail('スタンドするユニットの有効範囲が未対応', body);
    if (parsed.steps.some(step => ['restOrder', 'loseOrderSkill'].includes(step.op)) && zones.some(zone => zone.circle !== 'order')) return fail('発動形式が未対応');
    // 追加ターンの修飾を単独で実行しない。
    if (parsed.steps.some((s, i) => s.op === 'extraOptions' && parsed.steps[i - 1]?.op !== 'extraTurn')) return fail('追加ターンの参照先がありません', body);
    const mandatorySearch = parsed.steps[0]?.op === 'searchOrderToDrop' && parsed.steps[1]?.op === 'orderPlayLimit';
    return { ok: true, text, event, zones, triggerZone, targetV, rideFrom, ...(rideTo ? { rideTo } : {}), ...(enterFrom ? { enterFrom } : {}), ...(boostTarget ? { boostTarget } : {}), ...(attackTarget ? { attackTarget } : {}), condition, once: head.once, divine: head.divine, phantom: head.phantom, ...(forced || mandatorySearch ? { forced: true } : {}), steps: parsed.steps };
  }
  function timingPhrase(text) {
    const header = readHeader(plain(text));
    return header?.kind === '自' ? /^(.*?(?:時|とき))[,、]/u.exec(header.body)?.[1] || '' : '';
  }
  function preserveRideTarget(timing) {
    const target = timing?.canonical === 'このユニットがライドされた時' && readRideTarget(timing.phrase);
    return target ? { ...timing, canonical: formatRideTiming(target) } : timing;
  }
  function mappedTiming(text, timing) {
    timing = preserveRideTarget(timing);
    if (!timing || (!timingChoices.some(([phrase]) => phrase === timing.canonical) && !readRideTarget(timing.canonical))) return null;
    const original = plain(text), header = readHeader(original);
    const phrase = plain(timing.phrase).replace(/[,、]$/u, '');
    if (!phrase || header?.kind !== '自' || !/[,、]/u.test(header.body.charAt(phrase.length)) || !header.body.startsWith(phrase)) return null;
    if ((handEntryTiming.test(header.body) || rideDiscardTiming.test(header.body) || guardEntryTiming.test(header.body) || qualifiedBoost.test(header.body) || qualifiedUnitAttack.test(header.body)) && timing.canonical !== phrase) return null;
    const prefix = original.slice(0, original.length - header.body.length);
    return prefix + timing.canonical + '、' + header.body.slice(phrase.length + 1);
  }
  function timingRule(text, timing) {
    timing = preserveRideTarget(timing);
    const mapped = mappedTiming(text, timing);
    if (!mapped) return { ok: false, reason: '原文の発動部分と一致する文章を入力してください。' };
    const header = readHeader(mapped);
    return compileLine(mapped.slice(0, mapped.length - header.body.length) + timing.canonical + '、1枚引く。');
  }
  function configuredTiming(text, registrations) {
    const direct = registrations?.get(text)?.timing;
    if (direct) return preserveRideTarget(direct);
    if (compileLine(text).reason !== '発動タイミングが未対応') return null;
    const phrase = timingPhrase(text);
    if (!phrase) return null;
    const choices = new Map();
    for (const row of registrations?.values() || []) {
      const timing = preserveRideTarget(row.timing);
      if (timing?.phrase === phrase && timingRule(text, timing).ok) choices.set(timing.canonical, timing);
    }
    return choices.size === 1 ? choices.values().next().value : null;
  }
  function compileSource(text, timing) {
    if (!timing) return compileLine(text);
    const mapped = mappedTiming(text, timing);
    if (!mapped) return { ok: false, text, reason: '登録した発動部分が原文に一致しません。', rest: text };
    return { ...compileLine(mapped), text, timingMapped: true };
  }
  function compileReplacement(execution, source, timing) {
    if (!execution || blocks.split(execution).length !== 1) return null;
    const selfSummary = source && compareRiddenSelfSummary(execution, source);
    if (selfSummary === true) return compileSource(source, timing);
    const preserveKnownEffects = rule => {
      if (!rule?.ok || !source) return rule;
      const original = compileSource(source, timing);
      if (original.ok && (original.enterFrom || original.boostTarget || original.attackTarget || original.steps.some(step => step.op === 'preventHit')) &&
        (original.event !== rule.event || original.enterFrom !== rule.enterFrom || JSON.stringify(original.boostTarget) !== JSON.stringify(rule.boostTarget) ||
          JSON.stringify(original.attackTarget) !== JSON.stringify(rule.attackTarget) ||
          JSON.stringify(original.condition) !== JSON.stringify(rule.condition) || JSON.stringify(original.steps) !== JSON.stringify(rule.steps) ||
          JSON.stringify(effectiveSlots(original)) !== JSON.stringify(effectiveSlots(rule))))
        return { ok: false, text: execution, reason: '原文の発動条件・対象と効果を保持してください。', rest: execution };
      if (original.ok && original.phantom && (!rule.phantom || JSON.stringify(original.steps) !== JSON.stringify(rule.steps)))
        return { ok: false, text: execution, reason: '原文のファントムスキルとコスト・効果を保持してください。', rest: execution };
      if (original.ok && original.steps[0]?.op === 'callRiddenSelf' && JSON.stringify(original.steps) !== JSON.stringify(rule.steps))
        return { ok: false, text: execution, reason: '原文の自身のコールと追加効果を保持してください。', rest: execution };
      if (original.ok && original.steps.some(step => step.duration === 'battle') &&
        original.steps.some(step => step.op === 'atBattleEnd' && step.steps.some(effect => effect.op === 'retireSelf')) &&
        (JSON.stringify(original.steps) !== JSON.stringify(rule.steps) || original.event !== rule.event ||
          original.targetV !== rule.targetV || original.forced !== rule.forced || JSON.stringify(original.condition) !== JSON.stringify(rule.condition) ||
          JSON.stringify(effectiveSlots(original)) !== JSON.stringify(effectiveSlots(rule))))
        return { ok: false, text: execution, reason: '原文のバトル中の効果と強制のバトル終了時処理を保持してください。', rest: execution };
      return rule;
    };
    timing = preserveRideTarget(timing);
    if (timing) {
      const mapped = mappedTiming(source, timing);
      if (!mapped) return { ok: false, text: execution, reason: '登録した発動部分が原文に一致しません。' };
      const header = readHeader(mapped);
      const prefix = mapped.slice(0, mapped.length - header.body.length);
      const expected = timingRule(source, timing);
      if (!expected.ok) return expected;
      const full = mappedTiming(execution, timing) || (!readHeader(plain(execution)) && mappedTiming(prefix + plain(execution), timing));
      let rule = compileReplacement(full || execution, mapped);
      if (!full && !rule?.ok && !readHeader(plain(execution))) {
        // 発動タイミングを設定済みの場合、処理内容は動作・条件から書き始められる。
        rule = compileReplacement(timing.canonical + '、' + plain(execution), mapped);
      }
      if (!rule?.ok) return rule || { ok: false, text: execution, reason: '処理内容を解釈できません。', rest: execution };
      const sameTiming = ['event', 'rideFrom', 'rideTo', 'enterFrom', 'boostTarget', 'attackTarget', 'once', 'divine', 'phantom'].every(key =>
        JSON.stringify(rule[key] ?? null) === JSON.stringify(expected[key] ?? null)) && !!rule.targetV === !!expected.targetV &&
        JSON.stringify(effectiveSlots(rule)) === JSON.stringify(effectiveSlots(expected));
      return sameTiming ? preserveKnownEffects(rule) : { ok: false, text: execution, reason: '登録した発動タイミングと処理内容が一致しません。', rest: timingPhrase(rule.text) || execution, expectedTiming: timing.canonical };
    }
    const direct = compileLine(execution);
    const originalRide = source && qualifiedRidden.exec(readHeader(plain(source))?.body || '');
    if (direct.ok && originalRide && JSON.stringify(readRideTarget(originalRide[0])) !== JSON.stringify(direct.rideTo))
      return { ok: false, text: execution, reason: '原文のライド先条件を保持してください。' };
    if (direct.ok || !source || readHeader(normalize(execution))) return preserveKnownEffects(direct);
    // 処理内容の欄では、選択した原文の【自】【起】【永】・サークル・回数制限を引き継げる。
    const original = plain(source);
    const header = readHeader(original);
    if (!header?.zones) return direct;
    const prefix = original.slice(0, original.length - header.body.length);
    const body = String(execution).normalize('NFKC').trim();
    const inferred = compileLine(prefix + (body.endsWith('。') || body.endsWith(')') ? body : body + '。'));
    if (!inferred.ok) return inferred;
    // 原文で判定できる発動条件が短い入力で失われる場合は、原文の処理を優先する。
    const originalRule = compileLine(source);
    const activation = rule => [rule.event, effectiveSlots(rule), rule.targetV, rule.rideFrom, rule.rideTo, rule.enterFrom, rule.boostTarget, rule.attackTarget, rule.condition,
    rule.event === 'continuous' ? rule.steps[0]?.turn : null];
    if (originalRule.ok && JSON.stringify(activation(originalRule)) !== JSON.stringify(activation(inferred))) return direct;
    return preserveKnownEffects(inferred);
  }
  function compareSummary(input, source) {
    const text = normalize(input).replace(/\s/g, '').replace(/−/g, '-');
    const selfCall = compareRiddenSelfSummary(input, source);
    if (selfCall !== null) return selfCall;
    const boostDraw = /^このユニットがブーストしたバトル終了時、?(?:SB|ソウルブラスト)(?:\((\d+)\)|(\d+))する(?:ことと|と)、?(?:自身|このユニット)を退却させることで、?(?:山札の上から|山札から)?(\d+)枚引く[。.]?$/iu.exec(text);
    if (boostDraw) {
      const rule = compileLine(source);
      if (!rule.ok || rule.event !== 'boostEnd' || rule.steps.length !== 2) return false;
      const [cost, draw] = rule.steps;
      return cost.op === 'cost' && cost.zone === 'soul' && cost.retireSelf && cost.count === Number(boostDraw[1] ?? boostDraw[2]) &&
        draw.op === 'draw' && draw.count === Number(boostDraw[3]);
    }
    const continuousSummary = /^リアガードサークルかガーディアンサークルにこの(?:カード|ユニット)がある時、?(?:あなたの)?ヴァンガードが(?:「([^」]+)」|([^「」]+?))を含むグレード(\d+)以上なら、?このユニットのパワー([+-]\d+)\/シールド([+-]\d+)[。.]?\(?相手ターンも有効\)?[。.]?$/u.exec(text);
    if (continuousSummary) {
      const [, quotedName, name, grade, power, shield] = continuousSummary;
      const rule = compileLine(source);
      const step = rule.steps?.[0];
      return rule.ok && rule.event === 'continuous' && rule.zones.length === 2 &&
        ['R', 'G'].every(circle => rule.zones.some(zone => zone.circle === circle && !zone.row)) &&
        rule.condition?.kind === 'ownVanguard' && rule.condition.name === (quotedName || name) &&
        rule.condition.min === Number(grade) && step?.op === 'continuousStats' && step.turn === 'both' &&
        step.stat === 'パワー' && step.amount === Number(power) && step.shield === Number(shield);
    }
    const divineEnd = /^グレード(\d+)以上にアタックしたバトル終了時、相手(?:のダメージゾーンが|が)?(\d+)(?:ダメ(?:ージ)?|枚)以上で、?このターン(?:にこのユニットが)?(\d+)(?:回目以降|回以上アタックしている)なら、?(?:CB|カウンターブラスト)(?:\((\d+)\)|(\d+))でスタンドして、?そのターン中、?ドライブ([+-]\d+)(?:ね)?[。.]?$/iu.exec(text);
    if (divineEnd) {
      const [, grade, damage, attacks, cost, bareCost, drive] = divineEnd;
      const rule = compileLine(source);
      if (!rule.ok || !rule.divine || rule.event !== 'battleEnd' ||
        rule.condition?.kind !== 'gradedAttackEnd' || rule.steps.length !== 3) return false;
      const [payment, stand, gain] = rule.steps;
      return rule.condition.grade === Number(grade) && rule.condition.damage === Number(damage) &&
        rule.condition.attacks === Number(attacks) && payment.op === 'cost' &&
        payment.zone === 'damage' && payment.count === Number(cost ?? bareCost) &&
        stand.op === 'standSelf' && gain.op === 'stats' && gain.drive === Number(drive) && gain.duration === 'turn';
    }
    const match = /^(?:(ヴァンガード)に)?アタック(?:した)?時に(?:CB|カウンターブラスト)(?:\((\d+)\)|(\d+))でお互いの前列(?:の?リアガード)?を(?:全部|すべて)退却して、?パワー([+-]\d+)、そのバトル(?:の)?終了時にスタンドして、?ドライブ([+-]\d+)(?:ね)?[。.]?$/iu.exec(text);
    if (!match) return null;
    const [, target, cost, bareCost, power, drive] = match;
    const rule = compileLine(source);
    if (!rule.ok || rule.event !== 'attack' || (target && !rule.targetV) || rule.steps.length !== 4) return false;
    const [payment, retire, increase, delay] = rule.steps;
    return payment.op === 'cost' && payment.zone === 'damage' && payment.count === Number(cost ?? bareCost) &&
      retire.op === 'retireBothRows' && retire.row === 'front' &&
      increase.op === 'stats' && increase.power === Number(power) && increase.duration === 'turn' &&
      delay.op === 'atBattleEnd' && delay.steps[1].drive === Number(drive);
  }

  function compareRiddenSelfSummary(input, source) {
    const text = normalize(input).replace(/\s/g, '');
    const match = /^(?:【自】(?:【\(V\)】)?[:：])?この(?:カード|ユニット)が(?:「([^」]+)」|([^、。「」]+))にライドされた(?:時|とき)、(?:このカード|このユニット|自身)を(?:ソウルから)?(?:\(R\)|リアガードサークル)にコール(?:する[。.]?|し、(?:【ソウルチャージ】\((\d+)\)|ソウルチャージ(\d+))[。.]?)$/u.exec(text);
    if (!match) return null;
    const original = compileLine(source);
    if (!original.ok || original.event !== 'ridden' || original.rideTo?.nameMode !== 'exact' || original.rideTo.grade !== null ||
      !matchesRideTarget(original.rideTo, match[1] || match[2], null) || original.steps[0]?.op !== 'callRiddenSelf' || original.steps[0].row) return null;
    const sc = match[3] ?? match[4];
    if (sc !== undefined) return original.steps.length === 2 && original.steps[1].op === 'sc' && original.steps[1].count === Number(sc);
    return original.steps.length === 1 || (original.steps.length === 2 && original.steps[1].op === 'sc');
  }

  function compileClarifications(text, notes, timing, clarifications = []) {
    if (!clarifications.length) return null;
    let failure = null;
    for (const candidate of [text, notes].filter(Boolean)) {
      let execution = normalize(candidate), applied = true;
      for (const { fragment, explanation } of clarifications) {
        const target = normalize(fragment);
        const position = execution.indexOf(target);
        if (!target || position < 0 || position !== execution.lastIndexOf(target)) { applied = false; break; }
        let replacement = normalize(explanation);
        if (/[。、]$/u.test(target) && !/[。、]$/u.test(replacement)) replacement += target.at(-1);
        const following = execution.charAt(position + target.length);
        if (/[。、]/u.test(following) && !/[。、]$/u.test(target) && replacement.endsWith(following)) replacement = replacement.slice(0, -1);
        execution = execution.slice(0, position) + replacement + execution.slice(position + target.length);
      }
      if (!applied) continue;
      const rule = compileReplacement(execution, text, timing);
      if (rule?.ok) return rule;
      if (rule && !failure) failure = rule;
    }
    return failure;
  }
  function compileDropPlayableOrder(text) {
    const m = /^このカードはドロップからでもプレイでき、あなたのヴァンガードが「([^」]+)」なら、【コスト】\[【ソウルブラスト】\((\d+)\)\]することでプレイできる!このカードをバインドし、あなたの山札から「([^」]+)」を含むグレード(\d+)を(\d+)枚まで探し、\(R\)にコールし、山札をシャッフルする。$/u.exec(text);
    if (!m) return null;
    return {
      fromDrop: true, vanguardName: m[1], bindPlayed: true, steps: [{ op: 'cost', zone: 'soul', count: +m[2] }, { op: 'bindPlayedOrder' },
      { op: 'call', source: '山札', nameIncludes: m[3], minGrade: +m[4], maxGrade: +m[4], count: +m[5], optional: true }]
    };
  }
  function compileNormalOrder(effect) {
    const special = compileDropPlayableOrder(normalize(blocks.split(effect)[0]));
    if (special) return special;
    const text = normalize(effect).replace(/ことでプレイできる[!！]/g, 'ことで、');
    const parsed = sequence(text);
    if (parsed.rest || !parsed.steps.length) return null;
    // オーダー自身やバトル中のユニットを参照する処理は、対応するまで実行しない。
    const supported = new Set(['cost', 'draw', 'sc', 'cc', 'unitPower', 'call', 'removeRear', 'rowPower', 'placeOrder', 'searchOrder', 'retireBothRows']);
    if (!parsed.steps.every(step => supported.has(step.op))) return null;
    return { steps: parsed.steps };
  }
  // 複合処理は通常の命令と同じ発動・コスト・選択経路に渡す。
  function recipePrograms(text) {
    const body = normalize(text);
    const has = value => body.includes(value);
    const rule = (event, scope, action, options = {}) => ({
      ok: true, text, event,
      zones: scope.map(circle => ({ circle })), steps: [{ op: action }], ...options
    });
    const cost = (zone, count) => ({ op: 'cost', zone, count });
    const action = (event, scope, op, steps = [], options = {}) => rule(event, scope, op, { ...options, steps: [...steps, { op }] });
    if (has('あなたのドロップから【クリティカル】すべてを山札に戻してシャッフル') && has('「レザエル」を含まないユニットにライドできず'))
      return [rule('main', ['V'], 'rezDivine', { divine: true })];
    if (body === '【起】【ターン1回】:【コスト】[【エネルギーブラスト】(7)]することで、1枚引く。')
      return [{ ...rule('main', ['crest'], 'energyDraw', { once: true }), steps: [cost('energy', 7), { op: 'draw', count: 1 }] }];
    if (has('ライドデッキクレストはライドデッキに1枚だけ入れられる')) return [rule('deckRule', [], 'crestLimit')];
    if (has('このカードをクレストゾーンに置き') && has('【エネルギーチャージ】(3)')) return [rule('ridden', ['crest'], 'crestPlace')];
    if (has('あなたはエネルギーを10個まで持てる')) return [rule('continuous', ['crest'], 'energyLimit')];
    if (has('あなたのライドフェイズ開始時、【エネルギーチャージ】(3)')) return [rule('rideStart', ['crest'], 'energyCharge')];
    if (has('あなたの山札を上から1枚見て、(G)にコールするか、山札の上に置く') && has('【エネルギーブラスト】(2)')) return [rule('blitz', ['hand'], 'miracleGuard')];
    if (has('そのターン中、あなたはリアガードがアタックしたバトルでもドライブチェックを行う')) return [rule('trigger', [], 'rearDrive')];
    if (body.startsWith('(トリガーで出たら、') || body.startsWith('(【治】はデッキに合計4枚まで入れられる')) return [rule('trigger', [], 'standardTrigger')];
    if (has('そのユニットの元々のカード名が「奇跡の運命者 レザエル」なら') && has('月の門・トークン'))
      return [rule('ridden', ['V'], 'moonToken', { forced: true })];
    if (has('「真勇の騎士 アゼンシオル」にライドされた時') && has('「レザエル」か「幻真獣」'))
      return [rule('ridden', ['V'], 'ventesta', { forced: true })];
    if (has('このカードは「レザエル」を含むカードからのみライドできる')) return [rule('restriction', [], 'veritasRide')];
    if (has('あなたのユニットすべてのパワー+5000') && has('「奇跡の運命者 レザエル」があるなら'))
      return [rule('continuous', ['V'], 'veritasAura')];
    if (has('それぞれ別名のグレード2以上を2枚まで選び') && has('このユニットと同名か「幻真獣」'))
      return [action('attack', ['V'], 'veritasCall', [cost('damage', 1)], { once: true })];
    if (has('このユニットのシールド+10000し') && has('「月の門」があるなら'))
      return [rule('continuous', ['R', 'G'], 'flavShield')];
    if (has('このカードは以下すべてを得る') && has('「月の奇跡 レザエル・ヴェリタス」がアタック'))
      return [rule('attack', ['R'], 'flavAttack', { forced: true }), rule('vanguardBattleEnd', ['R'], 'flavStand', { once: true })];
    if (has('守護者を持たないノーマルユニットを1枚まで探し') && has('ライドデッキから「レザエル」'))
      return [rule('enter', ['R'], 'orcadesEnter', { enterFrom: 'hand', forced: true })];
    if (has('このユニットをソウルに置き、1枚引く') && has('このファイトであなたが【ディヴァインスキル】'))
      return [rule('attack', ['R'], 'orcadesAttack', { targetV: true, forced: true })];
    if (has('(R)に登場した時か(G)に置かれた時') && has('ライドデッキから「レザエル」'))
      return [rule('enter', ['R'], 'imperviousRear', { forced: true }), rule('guardianEnter', ['G'], 'imperviousGuard', { forced: true })];
    if (has('「レザエル」を含むグレード3以上を1枚まで選び') && has('公開しなかったなら、【カウンターチャージ】'))
      return [action('enter', ['R'], 'refistolSearch', [cost('damage', 1)])];
    if (has('このターン5回目のバトルなら') && has('守護者を(G)にコールできない'))
      return [rule('attack', ['R'], 'refistolAttack', { forced: true })];
    if (has('あなたのターンにこのカードが手札から捨てられた時') && has('このユニットはアタックできない'))
      return [action('handDiscard', ['drop'], 'exaltedCall', [cost('soul', 1)])];
    if (has('あなたの他のユニットがあなたのカードの能力で登場しているなら') && has('ブースト'))
      return [rule('continuous', ['R'], 'exaltedBoost')];
    if (has('グレード3以上のあなたのヴァンガードの能力で(R)に登場した時') && has('このユニットのパワー+10000'))
      return [rule('enter', ['R'], 'nilberisEnter', { forced: true })];
    if (has('このユニットをソウルに置く') && has('山札の上か下に置く'))
      return [action('battleEnd', ['R'], 'nilberisEnd', [cost('energy', 3)])];
    if (has('あなたのバトルフェイズなら、コールではなく公開して手札に加える'))
      return [action('enter', ['R'], 'noviaEnter', [cost('damage', 1)])];
    if (has('このユニットがグレード3以上にアタックした時') && has('あなたのヴァンガードが「レザエル」'))
      return [action('attack', ['R'], 'noviaAttack', [cost('soul', 1)])];
    if (has('「レザエル」を含むグレード3以上のヴァンガードをブーストした時') && has('そのターン終了時、このユニットをソウルに置く'))
      return [rule('boost', ['R'], 'soelBoost')];
    if (has('アタックされているユニットを1枚選び') && has('バインドゾーンにこのカードと同名の他のカード'))
      return [rule('attacked', ['R', 'soul'], 'soelProtect')];
    if (has('あなたのヴァンガードの能力で(R)に登場した時') && has('あなたの前列のユニットすべてのパワー+5000'))
      return [action('enter', ['R'], 'savelusEnter', [cost('soul', 1)])];
    if (has('このユニットがブーストしたバトル終了時') && has('あなたのヴァンガードの能力で(R)に登場しているなら') && has('このユニットをバインドする'))
      return [rule('boostEnd', ['R'], 'savelusEnd')];
    if (has('このユニットをソウルに置く') && has('あなたのユニットを1枚選び、そのターン中、パワー+2000'))
      return [rule('boostEnd', ['R'], 'featherBoost')];
    if (has('あなたは「月の奇跡 レザエル・ヴェリタス」にのみライドできる'))
      return [rule('continuous', ['order'], 'moonRide')];
    if (has('あなたの山札から「幻真獣」を含むカードを1枚まで探し') && has('【ソウルブラスト】(2)か【エネルギーブラスト】(3)'))
      return [{ ...rule('main', ['order'], 'moonCall', { once: true }), steps: [{ op: 'chooseCost', options: [cost('soul', 2), cost('energy', 3)] }, { op: 'moonCall' }] }];
    if (has('あなたのカードの能力で登場した「幻真獣」を含むリアガードすべてのパワー+5000'))
      return [rule('continuous', ['order'], 'moonAura')];
    return null;
  }
  function compile(effect, registrations) {
    return blocks.split(effect).flatMap(text => {
      const special = recipePrograms(text);
      if (special) return special;
      const entry = registrations?.get(text);
      const timing = configuredTiming(text, registrations);
      const rule = compileReplacement(entry?.execution, text, timing);
      if (rule?.ok) return { ...rule, text, registered: true, timingMapped: !!timing };
      const original = compileSource(text, timing);
      if (original.ok || !entry) return original;
      const clarified = compileClarifications(text, entry.notes, timing, entry.clarifications);
      if (clarified?.ok) return { ...clarified, text, registered: true, timingMapped: !!timing };
      // 旧形式で保存したメモも、現在のコンパイラーで解釈できる場合はそのまま反映する。
      const notes = entry.notes && entry.notes !== text ? compileReplacement(entry.notes, text, timing) : null;
      if (notes?.ok) return { ...notes, text, registered: true, timingMapped: !!timing };
      const attempts = [];
      if (rule && entry.execution !== text && entry.execution !== entry.notes) attempts.push({ label: '保存した実行文', result: rule });
      if (notes) attempts.push({ label: '保存した処理内容', result: notes });
      if (clarified) attempts.push({ label: '補足を反映した文章', result: clarified });
      return attempts.length ? { ...original, attempts } : original;
    });
  }

  function firstSentence(text) {
    const endings = { '【': '】', '[': ']', '(': ')', '「': '」', '『': '』', '《': '》' };
    const stack = [];
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (endings[char]) stack.push(endings[char]);
      else if (stack.at(-1) === char) stack.pop();
      else if (!stack.length && char === '。') return text.slice(0, i + 1);
    }
    return text;
  }
  function diagnose(result) {
    if (!result || result.ok) return null;
    const reason = result.reason || '能力文を解釈できません。';
    const rest = String(result.rest ?? result.text ?? '').trim();
    let fragment = firstSentence(rest), category = '処理内容', detail = 'この動作・対象・枚数の組み合わせを実行する処理が未対応です。';
    if (/発動形式|サークル|有効範囲|能力ブロック|ライドされたユニット/.test(reason) && !reason.includes('発動タイミング')) {
      category = '発動形式・サークル';
      const header = plain(result.text).match(/^(?:【[^】]+】\s*(?:-\s*)?)+\s*:?/u)?.[0];
      fragment = header || fragment;
      detail = 'この能力の見出し、発動場所、または回数制限を判定できません。';
    } else if (/発動タイミング|発動部分|ライド先/.test(reason)) {
      category = '発動タイミング';
      fragment = timingPhrase(result.text) || /^(.*?(?:時|とき))[,、]/u.exec(rest)?.[1] || fragment;
      detail = reason.includes('ライド先') ? 'ライド先のカード名・グレードの条件を原文に合わせてください。' :
        result.expectedTiming ? '登録した発動タイミング「' + result.expectedTiming + '」と一致する処理内容を入力してください。' :
          'この発動タイミングを判定できません。発動タイミングの登録で対応する項目を選んでください。';
    } else if (/コスト/.test(reason) || /^【コスト】/u.test(rest)) {
      category = 'コスト';
      const cost = /^【コスト】\[[\s\S]*?\](?:する)?ことで、?/u.exec(rest);
      fragment = cost?.[0] || fragment;
      detail = 'コストの内容・組み合わせ・支払い方を判定できません。';
    } else {
      const condition = /^(.*?(?:なら|の場合|限り)(?:ば)?)(?:、|(?=[^。]))/u.exec(fragment) || /^(.*?間)、/u.exec(fragment);
      if (condition && !/選び、|コールし、|退却させ、|引き、|捨て、/u.test(condition[1])) {
        category = '発動条件・適用条件'; fragment = condition[1];
        detail = 'この条件を判定する処理が未対応です。';
      } else if (result.stage === 'continuous') {
        category = '永続能力の処理'; detail = '指定された永続効果を計算・適用する処理が未対応です。';
      } else if (/(?:このカード|このユニット|自身)を[^。]*?コール/u.test(fragment)) {
        detail = '能力を持つカード自身の現在の場所とコール先を特定し、盤面に移動するゲーム側の処理が未対応です。';
      } else if (!rest) {
        detail = '発動後に実行する処理内容が見つかりません。';
      }
    }
    const terms = (vocabulary?.candidates(fragment) || []).map(entry => entry.term);
    return { category, fragment, detail, terms, reason };
  }
  function failureMessage(result) {
    const issue = diagnose(result);
    if (!issue) return '';
    return issue.reason.replace(/。$/u, '') + (issue.fragment ? '　該当箇所「' + issue.fragment + '」' : '') + '。' +
      (issue.terms.length ? ' 未登録の用語候補：' + issue.terms.join('、') + '。' : ' ' + issue.detail);
  }
  return { compileLine, compileReplacement, compileSource, timingPhrase, mappedTiming, timingRule, configuredTiming, timingChoices, readRideTarget, formatRideTiming, matchesRideTarget, compareSummary, describeActivation, compile, compileClarifications, compileNormalOrder, readHeader, matchesZone, matchesRow, diagnose, failureMessage };
})();
if (typeof module !== 'undefined') module.exports = MissionTextCompiler;
