/* カード名に依存しない能力文コンパイラー。
 * compileLine → timing / zones / condition / steps（共通命令）。
 * 文を先頭からすべて消費できた場合だけ実行可能。未知の残りは diagnostics に返す。
 * 新しい構文は statements に追加し、実行命令は mission-text-runtime.js に実装する。
 */
const MissionTextCompiler = (() => {
  const vocabulary = typeof AbilityVocabulary !== 'undefined' ? AbilityVocabulary : typeof require === 'function' ? require('./ability-vocabulary.js') : null;
  const blocks = typeof AbilityBlocks !== 'undefined' ? AbilityBlocks : require('./ability-blocks.js');
  const normalize = text => (vocabulary ? vocabulary.normalize(text) : String(text || '').normalize('NFKC')).replace(/[ \t]*\r?\n[ \t]*/g, '').trim().replace(/^(ディヴァインスキル|ファントムスキル)[-‐‑–—―－]/u,'【$1】-');
  const plain = text => String(text || '').normalize('NFKC').replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
  const rows = { 前列: 'front', 後列: 'back', 中央後列: 'backCenter' };
  const circleNames = { V: 'ヴァンガードサークル', R: 'リアガードサークル', G: 'ガーディアンサークル', order: 'オーダーゾーン', hand: '手札', drop: 'ドロップ', damage: 'ダメージゾーン' };
  const sourceNames = { 山札: 'deck', 手札: 'hand', ドロップ: 'drop', ソウル: 'soul' };
  const timings = [
    ['このユニットが抜錨した時、','anchor'],
    ['このカードが抜錨した時、','anchor'],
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
    if (text.trim() === 'ソウル') return { circle: 'soul' };
    if (text.trim() === '手札') return { circle: 'hand' };
    if (text.trim() === 'バインドゾーン') return { circle: 'bind' };
    if (text.trim() === 'ゲージゾーン') return { circle: 'gauge' };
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
    const boardCircles = { vanguard: 'V', guardian: 'G', order: 'order', hand: 'hand', drop: 'drop', damage: 'damage', soul: 'soul',bind:'bind',gauge:'gauge', crest: 'crest', dress:'dress', gDeck:'gDeck' };
    const circle = boardCircles[slot] || (/^(?:front|back)/u.test(slot) ? 'R' : null);
    return zones.some(zone => zone.circle === circle && matchesRow(zone.row, slot));
  }
  function effectiveSlots(rule) {
    return ['vanguard', 'frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight', 'guardian', 'order', 'hand', 'drop', 'damage']
      .filter(slot => matchesZone(rule.zones, slot) && (!rule.triggerZone || matchesZone([rule.triggerZone], slot)));
  }
  // 条件文を共通の判定に変換する。文全体を解釈できた場合にだけ能力を有効にする。
  function conditionPrefix(source) {
    const patterns = [
      [/^あなたのヴァンガードが「([^」]+)」を含む(?:グレード(\d+)以上)?なら、/u,m=>({kind:'ownVanguard',name:m[1],min:Number(m[2]||0)})],
      [/^あなたの、「([^」]+)」か「([^」]+)」を含むヴァンガードがいるなら、/u,m=>({kind:'any',conditions:m.slice(1).map(name=>({kind:'ownVanguard',name,min:0}))})],
      [/^このユニットが【(オーバードレス|クロスオーバードレス)】状態なら、/u,m=>({kind:'dress',type:m[1]==='オーバードレス'?'overDress':'crossOverDress'})],
      [/^このターンに相手のリアガードが退却しているなら、/u,()=>({kind:'enemyRearRetired'})],
      [/^このバトルフェイズにあなたのリアガードが【スタンド】していないなら、/u,()=>({kind:'noRearStand'})],
      [/^あなたのヴァンガードが「([^」]+)」なら、/u,m=>({kind:'ownExact',name:m[1]})],
      [/^あなたのヴァンガードが〈([^〉]+)〉なら、/u,m=>({kind:'ownVanguardRace',race:m[1]})],
      [/^「([^」]+)」を含むグレード(\d+)以上のあなたのヴァンガードがいるなら、/u,m=>({kind:'ownVanguard',name:m[1],min:+m[2]})],
      [/^あなたのヴァンガードがグレード(\d+)(以上|以下)?なら、/u,m=>({kind:'ownGrade',amount:+m[1],compare:m[2]||'exact'})],
      [/^相手のヴァンガードがグレード(\d+)以上なら、/u,m=>({kind:'enemyGrade',min:+m[1]})],
      [/^あなたのヴァンガードのグレードが、?相手のヴァンガードのグレード以下なら、/u,()=>({kind:'gradeComparison'})],
      [/^(あなた|相手)の(他の)?(ユニット|リアガード)が(\d+)枚(以上|以下)なら、/u,m=>({kind:'unitCount',side:m[1]==='相手'?'enemy':'own',other:!!m[2],rear:m[3]==='リアガード',amount:+m[4],compare:m[5]})],
      [/^(あなた|相手)の(ダメージゾーン|ドロップ|ソウル|バインドゾーン|時刻印ゲージ|自己改修ゲージ)が(\d+)枚(以上|以下)なら、/u,m=>({kind:'zoneCount',side:m[1]==='相手'?'enemy':'own',zone:({'ダメージゾーン':'damage','ドロップ':'drop','ソウル':'soul','バインドゾーン':'bind','時刻印ゲージ':'gauge','自己改修ゲージ':'gauge'})[m[2]],amount:+m[3],compare:m[4]})],
      [/^あなたのオーダーゾーンに「([^」]+)」があるなら、/u,m=>({kind:'hasOrder',name:m[1]})],
      [/^あなたのオーダーゾーンにセットオーダーがあるなら、/u,()=>({kind:'hasSetOrder'})],
      [/^あなたのバインドゾーンにオーダーカードがあるなら、/u,()=>({kind:'hasBoundOrder'})],
      [/^あなたの(裏|表)のバインドゾーンが(\d+)枚以上なら、/u,m=>({kind:'bindCount',down:m[1]==='裏',amount:+m[2],compare:'以上'})],
      [/^あなたのドロップにブリッツオーダーがあるなら、/u,()=>({kind:'hasZoneType',zone:'drop',type:'ブリッツオーダー'})],
      [/^あなたのバインドゾーンに(赫月|福音|極大魔法)カードが(\d+)枚以上なら、/u,m=>({kind:'subtypeCount',zone:'bind',subtype:m[1],min:+m[2]})],
      [/^あなたの(ソウル|バインドゾーン)に「([^」]+)」があるなら、/u,m=>({kind:'zoneName',zone:m[1]==='ソウル'?'soul':'bind',name:m[2]})],
      [/^あなたの(ソウル|バインドゾーン)に、?このユニットと同名のカードがあるなら、/u,m=>({kind:'sameNameZone',zone:m[1]==='ソウル'?'soul':'bind',source:'self'})],
      [/^あなたのソウルに、?あなたのヴァンガードと同名のカードがあるなら、/u,()=>({kind:'sameNameZone',zone:'soul',source:'vanguard'})],
      [/^あなたのバインドゾーンに、?あなたのユニットいずれかと同名のカードがあるなら、/u,()=>({kind:'sameNameZone',zone:'bind',source:'anyUnit'})],
      [/^あなたのリアガードすべてがこのカードと別名なら、/u,()=>({kind:'noSameRear'})],
      [/^このカードと同名のあなたのリアガードがいないなら、/u,()=>({kind:'noSameRear'})],
      [/^このターンにあなたが(ノーマル)?オーダーをプレイして(いる|いない)なら、/u,m=>({kind:'orderPlayed',normal:!!m[1],negate:m[2]==='いない'})],
      [/^このターンにあなたがペルソナライドしているなら、/u,()=>({kind:'persona'})],
      [/^このファイトであなたが【ディヴァインスキル】を使っているなら、/u,()=>({kind:'divineUsed'})],
      [/^このターンにこのユニットが登場しているなら、/u,()=>({kind:'enteredThisTurn'})],
      [/^このターンに、?このユニットが「([^」]+)」を含むグレード(\d+)以上のあなたのヴァンガードの能力で\(R\)に登場しているなら、/u,m=>({kind:'calledByVanguard',name:m[1],min:+m[2]})],
      [/^このターンにあなたのユニットが「([^」]+)」を含むあなたのヴァンガードの能力で\(R\)に登場しているなら、/u,m=>({kind:'anyCalledByVanguard',name:m[1]})],
      [/^このターンに相手の、?ドライブチェックかダメージチェックでトリガーユニットが出ているなら、/u,()=>({kind:'enemyTrigger'})],
      [/^あなたのヴァンガードが【邪竜解放】状態なら、/u,()=>({kind:'release'})],
      [/^このターン合計(\d+)回以上アタックしているなら、/u,m=>({kind:'battleCount',amount:+m[1],compare:'以上'})],
      [/^このターンにあなたのカードの能力のコストで同時に【エネルギーブラスト】\((\d+)\)以上しているなら、/u,m=>({kind:'energySpent',min:+m[1]})]
    ];
    for(const [pattern,build] of patterns){const m=pattern.exec(source);if(m)return {condition:build(m),length:m[0].length};}
    // 「～で、～なら」の二条件を個別に評価する。
    const split=source.indexOf('で、');
    if(split>=0){
      const left=source.slice(0,split)+'なら、',right=source.slice(split+2);
      const a=conditionPrefix(left),b=conditionPrefix(right);
      if(a?.length===left.length&&b)return {condition:{kind:'all',conditions:[a.condition,b.condition]},length:split+2+b.length};
    }
    return null;
  }
  function cardFilter(source) {
    let text=source.trim().replace(/^、/u,'');
    const filter={};let m;
    if(!text)return filter;
    if((m=/^【レガリスピース】を持たない/u.exec(text))){filter.noRegalis=true;text=text.slice(m[0].length);}
    if((m=/^守護者を持たない/u.exec(text))){filter.noSentinel=true;text=text.slice(m[0].length);}
    if((m=/^「([^」]+)」を含む、?/u.exec(text))){filter.nameIncludes=m[1];text=text.slice(m[0].length);}
    else if((m=/^「([^」]+)」$/u.exec(text)))return {...filter,name:m[1]};
    if(text.startsWith('あなたのヴァンガードのグレード以下の')){filter.ownGrade=true;text=text.slice('あなたのヴァンガードのグレード以下の'.length);}
    if((m=/^グレード(\d+)(以上|以下)?(?:の)?/u.exec(text))){filter[m[2]==='以上'?'minGrade':m[2]==='以下'?'maxGrade':'grade']=+m[1];text=text.slice(m[0].length);}
    const types={'ノーマルユニット':'normal','ユニットカード':'unit','ユニット':'unit','ノーマルオーダー':'normalOrder','ブリッツオーダー':'blitz','セットオーダー':'setOrder','オーダーカード':'order','カード':'any','':'any'};
    if(Object.hasOwn(types,text))return {...filter,type:types[text]};
    if(/^(福音|赫月|極大魔法|魔法|楽装|プロダクト)カード$/u.test(text))return {...filter,subtype:text.slice(0,-3)};
    if((m=/^〈([^〉]+)〉$/u.exec(text)))return {...filter,race:m[1]};
    // 複数の候補条件はそれぞれ独立したフィルターにする。
    const split=source.indexOf('か');
    if(split>0){const a=cardFilter(source.slice(0,split)),b=cardFilter(source.slice(split+1));if(a&&b)return {any:[a,b]};}
    return null;
  }
  function sequence(source) {
    let rest = source; const steps = [];
    const take = (re, build) => { const m = re.exec(rest); if (!m) return false; steps.push(build(m)); rest = rest.slice(m[0].length); return true; };
    while (rest) {
      // 条件に続く文全体は同じ分岐。未対応の条件を読み飛ばさない。
      const condition = conditionPrefix(rest);
      const replacement=condition&&/^([+-]\d+)ではなく([+-]\d+)。/u.exec(rest.slice(condition.length));
      if(replacement&&steps.at(-1)?.op==='stats'&&steps.at(-1).power===+replacement[1]){
        steps.push({op:'if',condition:condition.condition,steps:[{op:'stats',power:+replacement[2]-Number(replacement[1]),duration:steps.at(-1).duration}]});rest=rest.slice(condition.length+replacement[0].length);continue;
      }
      if(replacement&&steps.at(-1)?.op==='unitPower'&&steps.at(-1).amount===+replacement[1]){
        steps.at(-1).adjustment={condition:condition.condition,amount:+replacement[2]-Number(replacement[1])};rest=rest.slice(condition.length+replacement[0].length);continue;
      }
      if (condition) { const nested = sequence(rest.slice(condition.length).replace(/^さらに/u,'')); return { steps: [...steps, { op: 'if', condition: condition.condition, steps: nested.steps }], rest: nested.rest }; }
      if(rest.startsWith('さらに【コスト】')){
        const nested=sequence(rest.slice('さらに'.length));return {steps:[...steps,{op:'optionalSteps',steps:nested.steps}],rest:nested.rest};
      }
      if(rest.startsWith('【コスト】')&&steps.some(step=>!['cost','chooseCost','selfCost','restOrder','sourceCost'].includes(step.op))){
        const nested=sequence(rest);return {steps:[...steps,{op:'optionalSteps',steps:nested.steps}],rest:nested.rest};
      }
      const revealGate=/^あなたのライドデッキから「([^」]+)」を含むグレード(\d+)を1枚選び、公開してよい。公開したか、あなたのヴァンガードが「([^」]+)」を含むグレード(\d+)以上なら、/u.exec(rest);
      if(revealGate&&revealGate[1]===revealGate[3]){const nested=sequence(rest.slice(revealGate[0].length));return {steps:[...steps,{op:'revealRideGate',name:revealGate[1],grade:+revealGate[2],min:+revealGate[4],steps:nested.steps}],rest:nested.rest};}
      const combined=/^【コスト】\[([^\]]+)\](?:する)?ことで、/u.exec(rest);
      if(combined){
        const costs=combined[1].split(/[,、]/u).map(part=>{
          let m;if((m=/^【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\((\d+)\)$/u.exec(part)))return {op:'cost',zone:({'カウンターブラスト':'damage','ソウルブラスト':'soul','エネルギーブラスト':'energy'})[m[1]],count:+m[2]};
          if((m=/^手札から(\d+)枚捨てる$/u.exec(part)))return {op:'cost',zone:'hand',count:+m[1]};
          if((m=/^このユニットを(退却させる|ソウルに置く|バインドする)$/u.exec(part)))return {op:'selfCost',to:({'退却させる':'drop','ソウルに置く':'soul','バインドする':'bind'})[m[1]]};
          if(part==='このカードを山札の下に置く')return {op:'sourceCost',to:'bottom'};
          if(part==='このカードを【レスト】させる')return {op:'restOrder'};
          if((m=/^手札かソウルかドロップから、?赫月カードを(\d+)枚バインドする$/u.exec(part)))return {op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:+m[1],max:+m[1]};
          return null;
        });
        if(costs.every(Boolean)&&costs.length>1){steps.push(...costs);rest=rest.slice(combined[0].length);continue;}
      }
      if(take(/^【コスト】\[手札かソウルかドロップから、?赫月カードを(?:合計)?(\d+)枚(?:以上、(\d+)枚まで)?バインドする\]ことで、/u,m=>({op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:+m[1],max:Number(m[2]||m[1])})))continue;
      if(take(/^【コスト】\[(ソウル|ドロップ)から(\d+)枚(?:以上、(\d+)枚まで)?(裏で)?バインドする\]ことで、/u,m=>({op:'bindCost',sources:[sourceNames[m[1]]],min:+m[2],max:Number(m[3]||m[2]),faceDown:!!m[4]})))continue;
      if (take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト)】\((\d+)\)か【エネルギーブラスト】\((\d+)\)\](?:する)?ことで、/u, m => ({ op: 'chooseCost', options: [{ op: 'cost', zone: m[1] === 'ソウルブラスト' ? 'soul' : 'damage', count: +m[2] }, { op: 'cost', zone: 'energy', count: +m[3] }] }))) continue;
      if (take(/^【コスト】\[【エネルギーブラスト】\((\d+)\)[,、]バインドゾーンから赫月カードを1枚、赫月マーカーのない\(R\)に赫月マーカーとして表で置く\]ことで、/u, m => ({ op: 'cost', zone: 'energy', count: +m[1], placeKakugetsuMarker: true }))) continue;
      if (take(/^【コスト】\[「([^」]+)」を【ソウルブラスト】\((\d+)\)\](?:する)?ことで、/u, m => ({ op: 'cost', zone: 'soul', name: m[1], count: +m[2] }))) continue;
      if (take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\((\d+)\)([,、]このユニットを退却させる)?\](?:する)?ことで、/, m => ({ op: 'cost', zone: ({ 'カウンターブラスト': 'damage', 'ソウルブラスト': 'soul', 'エネルギーブラスト': 'energy' })[m[1]], count: +m[2], ...(m[3] ? { retireSelf: true } : {}) }))) continue;
      if (take(/^【コスト】\[手札から(\d+)枚捨てる\]ことで、/, m => ({ op: 'cost', zone: 'hand', count: +m[1] }))) continue;
      if(take(/^【コスト】\[このユニットを(退却させる|ソウルに置く|バインドする)\]ことで、/u,m=>({op:'selfCost',to:({'退却させる':'drop','ソウルに置く':'soul','バインドする':'bind'})[m[1]]})))continue;
      if(take(/^【コスト】\[「([^」]+)」を含むカードを【ソウルブラスト】\((\d+)\)\]することで、/u,m=>({op:'cost',zone:'soul',nameIncludes:m[1],count:+m[2]})))continue;
      if (take(/^【コスト】\[このカードを【レスト】させる\]ことで、/, () => ({ op: 'restOrder' }))) continue;
      if (take(/^あなたの山札から、?(福音|赫月)カードを(\d+)枚(まで)?探し、公開して手札に加え、山札をシャッフルする。/u, m => ({ op: 'searchOrder', subtype: m[1], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの山札から、?(赫月カードか極大魔法カード|極大魔法カードか赫月カード)を(\d+)枚(まで)?探し、(?:捨て|ドロップに置き)、山札をシャッフルする。/u, m => ({ op: 'searchDeckOrderToDrop', subtypes: ['赫月', '極大魔法'], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの、?山札か表のダメージゾーンから、?極大魔法カードか赫月カードを1枚まで探し、ドロップに置き、山札から探したなら、山札をシャッフルする。ダメージゾーンから置いたなら、あなたの山札を上から1枚ダメージゾーンに置く。/u, () => ({ op: 'searchOrderToDrop', subtypes: ['極大魔法', '赫月'] }))) continue;
      if (take(/^そのターン中、あなたは『あなたは、オーダーを2回プレイでき、このターンにあなたがプレイしたオーダーと同名のオーダーはプレイできない。』を得る。/u, () => ({ op: 'orderPlayLimit', count: 2, distinctNames: true }))) continue;
      if (take(/^あなたの山札を上から(\d+)枚見て、(\d+)枚(まで)?選び、(?:捨て|ドロップに置き)、山札をシャッフルする。/u, m => ({ op: 'lookTopDiscard', look: +m[1], count: +m[2], optional: !!m[3] }))) continue;
      if (take(/^あなたの山札を上から、?あなたの〈([^〉]+)〉のユニットと同じ枚数見て、1枚選び、手札に加え、〈([^〉]+)〉かノーマルオーダーを1枚まで選び、ドロップに置き、山札をシャッフルする。/u, m => ({ op: 'lookRaceHandAndDrop', countRace: m[1], dropRace: m[2] }))) continue;
      if (take(/^(龍樹マーカーのない)?あなたの\(R\)を1つ選び、龍樹マーカーを1つ置(?:く。|き、)/u,
        m => ({op:'placeRyujuMarker', unmarked:!!m[1]}))) continue;
      const top=/^あなたの山札を上から(\d+)枚見て、(?:(.*?)を)?(\d+)枚(まで)?選び、(公開して手札に加え|\(R\)にコールし|捨て|ドロップに置き)、?山札をシャッフルする。/u.exec(rest);
      if(top){const filter=cardFilter(top[2]||'');if(filter){
        const step={op:'selectCards',sources:['deck'],look:+top[1],filter,count:+top[3],optional:!!top[4],to:({'公開して手札に加え':'hand','(R)にコールし':'call','捨て':'drop','ドロップに置き':'drop'})[top[5]],shuffle:true,reveal:top[5]==='公開して手札に加え'};
        rest=rest.slice(top[0].length);
        const fallback=/^(?:公開しなかったなら|公開しなかったら)、(?:【(カウンターチャージ|ソウルチャージ)】\((\d+)\)|(\d+)枚引く)。/u.exec(rest);
        if(fallback){step.ifNone=[fallback[3]?{op:'draw',count:+fallback[3]}:{op:fallback[1]==='カウンターチャージ'?'cc':'sc',count:+fallback[2]}];rest=rest.slice(fallback[0].length);}
        steps.push(step);continue;
      }}
      const search=/^あなたの、?((?:山札|ドロップ|手札|ソウル)(?:か(?:山札|ドロップ|手札|ソウル))*)から、?(.*?)を(\d+)枚(まで)?(?:探し|選び)、(公開して手札に加え|手札に加え|捨て|ドロップに置き|ソウルに置き|\(R\)にコールし)、?山札(?:から探したなら、山札)?をシャッフルする。/u.exec(rest);
      if(search){const filter=cardFilter(search[2]);if(filter){steps.push({op:'selectCards',sources:search[1].split('か').map(s=>sourceNames[s]),filter,count:+search[3],optional:!!search[4],to:search[5].includes('手札')?'hand':search[5]==='ソウルに置き'?'soul':search[5].includes('コール')?'call':'drop',shuffle:true,reveal:search[5].startsWith('公開')});rest=rest.slice(search[0].length);continue;}}
      const move=/^あなたの(ドロップ|ソウル|手札)から、?(?:(.*?)を)?(\d+)枚(まで)?選び、(手札に加える|ソウルに置く|捨てる|\(R\)にコールする)。/u.exec(rest);
      if(move){const filter=cardFilter(move[2]||'');if(filter){steps.push({op:'selectCards',sources:[sourceNames[move[1]]],filter,count:+move[3],optional:!!move[4],to:({'手札に加える':'hand','ソウルに置く':'soul','捨てる':'drop','(R)にコールする':'call'})[move[5]]});rest=rest.slice(move[0].length);continue;}}
      if(take(/^あなたの山札を上から(\d+)枚見て、山札の上に望む順で置く。/u,m=>({op:'reorderTop',count:+m[1]})))continue;
      const peek=/^あなたの山札を上から1枚見て、山札の上か(下|ソウル)に置(?:く。|き、)/u.exec(rest);
      if(peek){const step={op:'peekTop',to:peek[1]==='下'?'bottom':'soul'};rest=rest.slice(peek[0].length);const reward=/^下に置いた(?:なら|ら)、そのターン中、このユニットのパワー([+-]\d+)。/u.exec(rest);if(reward){step.bottomPower=+reward[1];rest=rest.slice(reward[0].length);}steps.push(step);continue;}
      if(take(/^あなたの山札を上から(\d+)枚公開し、それがグレード(\d+)以下のノーマルユニットなら、\(R\)にコールし、違うなら、?手札に加える。/u,m=>({op:'revealTopCallOrHand',count:+m[1],maxGrade:+m[2]})))continue;
      if(take(/^あなたの山札を上から1枚見て、山札の上に置くか、捨てる。/u,()=>({op:'peekTop',to:'drop'})))continue;
      if(take(/^あなたのドロップから、?あなたのヴァンガードのグレード以下を1枚選び、\(R\)にコールし、そのターン中、パワー([+-]\d+)。/u,m=>({op:'selectCards',sources:['drop'],filter:{ownGrade:true,type:'unit'},count:1,to:'call',bonusCalled:+m[1]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚見て、1枚選び、公開し、それがグレード(\d+)以下のユニットカードなら\(R\)にコールし、違うなら手札に加える。山札をシャッフルする。/u,m=>({op:'lookCallOrHand',look:+m[1],maxGrade:+m[2]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚見て、1枚選び、手札に加え、1枚まで選び、捨て、残りを山札の下に望む順で置く。/u,m=>({op:'topHandDiscardBottom',look:+m[1]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚公開し、その公開された中から1枚選び、手札に加える。公開された残りすべてを捨ててよい。捨てなかったなら、山札をシャッフルする。/u,m=>({op:'topRevealHand',look:+m[1]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚見て、1枚選び、手札に加え、残りを山札の下かソウルに置く。/u,m=>({op:'topHandRemainder',look:+m[1]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚見て、あなたのヴァンガードのグレード以下を1枚まで選んで公開し、それがユニットカードなら\(R\)にコールし、ノーマルオーダーなら手札に加える。山札をシャッフルする。/u,m=>({op:'lookUnitOrder',look:+m[1]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚(まで)?捨て(?:る。|、)/u,m=>({op:'mill',count:+m[1],optional:!!m[2]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚(まで)?(?:見て、)?(?:グレード(\d+)以下を)?1枚まで選び、捨て、山札をシャッフルし、そのターン中、このユニットのパワー([+-]\d+)。/u,m=>({op:'selectCards',sources:['deck'],look:+m[1],filter:{maxGrade:m[3]?+m[3]:undefined},count:1,optional:true,to:'drop',shuffle:true,bonus:+m[4]})))continue;
      if(take(/^あなたの山札を上から(\d+)枚捨ててよい。/u,m=>({op:'optionalSteps',steps:[{op:'mill',count:+m[1]}]})))continue;
      if (take(/^あなたの、?((?:山札|手札|ドロップ|ソウル)(?:か(?:山札|手札|ドロップ|ソウル))*)から、?(それぞれ別名の)?(魔法カード|セットオーダー(?:カード)?)を(?:合計)?(\d+)枚(まで)?(?:選び|探し)、オーダーゾーンに置く。(?:山札から探したなら、山札をシャッフルする。)?(?:手札から(?:1枚以上)?置いたなら、(\d+)枚引く。)?/u, m => ({
        op: 'placeOrder', sources: m[1].split('か').map(source => sourceNames[source]), distinctNames: !!m[2],
        magicOnly: m[3] === '魔法カード', count: +m[4], optional: !!m[5], drawIfHand: Number(m[6] || 0)
      }))) continue;
      if (take(/^あなたのドロップから守護者を持たないノーマルユニットを(\d+)枚(まで)?選び、\(R\)にコールする。/u, m => ({ op: 'call', source: 'ドロップ', count: +m[1], optional: !!m[2], normalNonSentinel: true }))) continue;
      if (take(/^あなたのドロップから、?「([^」]+)」を含むそれぞれ別名のグレード(\d+)以上のユニットカードを(\d+)枚(まで)?選び、\(R\)にコールする。/u, m => ({ op: 'call', source: 'ドロップ', nameIncludes: m[1], minGrade: +m[2], count: +m[3], optional: !!m[4], distinctNames: true }))) continue;
      if (take(/^あなたの(他の)?(ユニット|リアガード|ヴァンガード)を(\d+)枚選び、(そのターン中|そのバトル中)、(?:そのユニットの)?パワー([+-]\d+)。/u, m => ({ op: 'unitPower', amount: +m[5],count:+m[3],duration:m[4]==='そのターン中'?'turn':'battle',other:!!m[1],target:m[2]==='リアガード'?'rear':m[2]==='ヴァンガード'?'vanguard':'any' }))) continue;
      if(take(/^相手のヴァンガードを1枚選び、そのバトル中、そのユニットのクリティカル([+-]\d+)。/u,m=>({op:'enemyVanguardCritical',amount:+m[1]})))continue;
      if(take(/^アタックされていないあなたのリアガードを1枚選び、手札に戻す。/u,()=>({op:'returnRear',excludeTarget:true})))continue;
      if (take(/^あなたのユニットを1枚選び、そのバトル中、ヒットされない。/u, () => ({ op: 'preventHit' }))) continue;
      if (take(/^あなたの手札が(\d+)枚以上なら、手札から(\d+)枚選び、捨てる。/u, m => ({ op: 'discardIfHand', min: +m[1], count: +m[2] }))) continue;
      if (take(/^そのターン中、あなたは自分のオーダーゾーンの魔法を「魔法師」を含むユニットの能力以外で【レスト】できない。/u, () => ({ op: 'restrictMagicRest' }))) continue;
      if (take(/^このファイト中、この能力を失う。/u, () => ({ op: 'loseOrderSkill' }))) continue;
      if (take(/^あなたの手札から(\d+)枚選び、捨てる。/u, m => ({ op: 'cost', zone: 'hand', count: +m[1] }))) continue;
      if (take(/^(?:あなたは)?「([^」]+)」を(\d+)枚(まで)?(?:選び、)?(?:(?:(中央後列|前列|後列)の)?\(R\)に)?コールする。/, m => ({ op: 'externalCall', name: m[1], count: +m[2], optional: !!m[3], row: rows[m[4]] }))) continue;
      if (take(/^(?:このカード|このユニット|自身)を(?:ソウルから)?(?:(中央後列|前列|後列)の)?(?:\(R\)|リアガードサークル)にコール(する。|し、|してよい。)/u, m => ({ op: 'callRiddenSelf', row: rows[m[1]],optional:m[2]==='してよい。' }))) continue;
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
      if(take(/^(そのターン中|そのバトル中)、(?:このユニットの)?(パワー|ドライブ|クリティカル)([+-]\d+)(?:\/(ドライブ|クリティカル)([+-]\d+))?(?:し、|。)/u,m=>({op:'stats',duration:m[1]==='そのターン中'?'turn':'battle',[({'パワー':'power','ドライブ':'drive','クリティカル':'critical'})[m[2]]]:+m[3],...(m[4]?{[m[4]==='ドライブ'?'drive':'critical']:+m[5]}:{})})))continue;
      if(take(/^そのターン中、あなたのドライブチェックで出るトリガー効果のパワー増加を([+-]\d+)する。/u,m=>({op:'triggerPower',amount:+m[1]})))continue;
      if(take(/^そのターン中、相手はインターセプトできない。/u,()=>({op:'restrictIntercept'})))continue;
      if(take(/^そのターン中、あなたの前列のユニットすべてのパワー([+-]\d+)(?:し、|。)/u,m=>({op:'allUnitPower',row:'front',amount:+m[1]})))continue;
      if(take(/^あなたの他のユニット1枚につき、そのバトル中、このユニットのパワー([+-]\d+)。/u,m=>({op:'powerPerUnit',amount:+m[1],other:true,duration:'battle'})))continue;
      if(take(/^そのターン中、ドライブを(\d+)にする。/u,m=>({op:'stats',driveBase:+m[1],duration:'turn'})))continue;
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
      if(take(/^【(ソウルチャージ|カウンターチャージ|エネルギーチャージ)】\((\d+)\)してよい。/u,m=>({op:'optionalSteps',steps:[{op:({'ソウルチャージ':'sc','カウンターチャージ':'cc','エネルギーチャージ':'ec'})[m[1]],count:+m[2]}]})))continue;
      if (take(/^【(ソウルチャージ|カウンターチャージ|エネルギーチャージ)】\((\d+)\)(?:。|し、|\/)/u, m => ({ op: ({'ソウルチャージ':'sc','カウンターチャージ':'cc','エネルギーチャージ':'ec'})[m[1]], count: +m[2] }))) continue;
      if(take(/^このカードを(手札に加える|ソウルに置く|ソウルに置いてよい)。/u,m=>({op:'moveSource',to:m[1]==='手札に加える'?'hand':'soul',optional:m[1].endsWith('よい')})))continue;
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
    const line = normalize(text).replace(/^抜錨[-‐‑–—―－]/u,'');
    const playable = compileDropPlayableOrder(line);
    if (playable) return { ok: true, text, event: 'normalOrder', zones: [{ circle: 'hand' }, { circle: 'drop' }], ...playable };
    if(!readHeader(line)){
      const order=compileNormalOrder(line);
      if(order)return {ok:true,text,event:order.blitz?'blitz':'normalOrder',zones:[{circle:'hand'},...(order.fromDrop?[{circle:'drop'}]:[])],...order};
    }
    if (/^\(これは.+・トークンを表すカードであり、デッキには入れられない\)$/u.test(line))
      return { ok: true, text, event: 'deckRule', zones: [], steps: [] };
    if (/^【永】:守護者(?:\(守護者を持つカードはデッキに合計4枚まで入れられる\))?$/u.test(line))
      return { ok: true, text, event: 'deckRule', zones: [], steps: [] };
    const head = readHeader(line);
    const fail = (reason, rest = line, stage) => ({ ok: false, text, reason, rest, ...(stage ? { stage } : {}) });
    if (line==='-')return {ok:true,text,event:'deckRule',zones:[],steps:[]};
    if (!head?.zones) return fail('発動形式が未対応');
    if (head.kind === '永' && head.zones.some(zone => ['drop', 'damage'].includes(zone.circle))) return fail('発動形式が未対応');
    let { body, zones } = head, event = head.kind === '起' ? 'main' : head.kind === '永' ? 'continuous' : null;
    if (head.divine) body = body.replace(divineReminder, '');
    const forced = head.kind === '自' && /\(この効果は強制\)$/u.test(body);
    if (forced) body = body.replace(/\(この効果は強制\)$/u, '').trim();
    let condition = null, triggerZone = null, targetV = false, rideFrom = null, rideTo = null, enterFrom = null, boostTarget = null, attackTarget = null;
    let phaseOnly=null,enterBy=null,targetMinGrade=null,boostRestricted=null,rideFromGrade=null,ownTurn=false;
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
      const boosting=statsBody.startsWith('このユニットがブーストしたバトル中、');
      if(boosting)statsBody=statsBody.slice('このユニットがブーストしたバトル中、'.length);
      const gate = conditionPrefix(statsBody);
      if(gate)statsBody=statsBody.slice(gate.length);
      const conditions=[...(boosting?[{kind:'boosting'}]:[]),...(gate?[gate.condition]:[])];
      const continuousCondition=conditions.length>1?{kind:'all',conditions}:conditions[0]||null;
      const stat = /^このユニットの(パワー|シールド)([+-]\d+)(?:\/シールド([+-]\d+))?。(?:\(相手ターンも有効\))?$/.exec(statsBody);
      if (stat) return {
        ok: true, text, event, zones,
        condition: continuousCondition,
        steps: [{ op: 'continuousStats', turn: period?.[1] || 'both', stat: stat[1], amount: +stat[2], shield: stat[3] === undefined ? null : +stat[3] }]
      };
      if (zones.some(zone=>zone.circle==='G')) {
        const turn = period?.[1] || 'both';
        const keywordStats = /^このユニットは『(インターセプト)』を得て、(?:(パワー)([+-]\d+)\/)?シールド([+-]\d+)。(?:\(相手ターンも有効\))?$/u.exec(statsBody);
        const statsKeyword = /^このユニットのシールド([+-]\d+)し、『(インターセプト)』を得る。$/u.exec(statsBody);
        if (keywordStats || statsKeyword) {
          const keyword = keywordStats?.[1] ?? statsKeyword[2];
          const power = Number(keywordStats?.[3] ?? 0);
          const shield = Number(keywordStats?.[4] ?? statsKeyword[1]);
          return {ok:true,text,event,zones,condition:continuousCondition,steps:[
            {op:'grantKeyword',keyword,turn}, {op:'continuousStats',turn,stat:'パワー',amount:power,shield}
          ]};
        }
        const additional = /^このユニットのシールド([+-]\d+)。さらに(.*?なら、)このユニットのパワー([+-]\d+)\/シールド([+-]\d+)。(?:\(相手ターンも有効\))?$/u.exec(statsBody);
        const extra = additional && conditionPrefix(additional[2]);
        if (extra && extra.length === additional[2].length) return {ok:true,text,event,zones,condition:continuousCondition,steps:[
          {op:'continuousStats',turn,stat:'シールド',amount:+additional[1]},
          {op:'continuousStats',turn,stat:'パワー',amount:+additional[3],shield:+additional[4],condition:extra.condition}
        ]};
      }
      const granted=/^このユニットは『(ブースト|インターセプト)』を得(?:る|て、後列からでもインターセプトできる)。$/u.exec(statsBody);
      if(granted)return {ok:true,text,event,zones,condition:continuousCondition,steps:[{op:'grantKeyword',keyword:granted[1],rearIntercept:statsBody.includes('後列からでも'),turn:period?.[1]||'both'}]};
      const upgrade=/^このユニットの(パワー|シールド)([+-]\d+)。(.*?なら、)([+-]\d+)ではなく([+-]\d+)。$/u.exec(statsBody);
      if(upgrade){const extra=conditionPrefix(upgrade[3]);if(extra?.length===upgrade[3].length&&+upgrade[2]===+upgrade[4])return {
        ok:true,text,event,zones,condition:continuousCondition,steps:[{op:'continuousStats',turn:period?.[1]||'both',stat:upgrade[1],amount:+upgrade[2],adjustment:{condition:extra.condition,amount:+upgrade[5]-Number(upgrade[2])}}]
      };}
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
      const phaseEntry=/^(あなたのメインフェイズに|あなたのバトルフェイズに|バトルフェイズ以外に)このユニットが(手札から)?\(R\)に登場した時、/u.exec(body);
      const abilityEntry=/^このユニットが(?:(?:「([^」]+)」を含む)?グレード(\d+)以上のあなたのヴァンガード|あなたのヴァンガード|(?:あなたの)?カード)の能力で\(R\)に登場した時、/u.exec(body);
      const nonUnitEntry=/^このユニットがユニットカードの能力以外で\(R\)に登場した時、/u.exec(body);
      const gradedTarget=/^このユニットがグレード(\d+)以上(?:のヴァンガード)?にアタックした(時|バトル終了時)、/u.exec(body);
      const namedBoost=/^このユニットが「([^」]+)」を含むグレード(\d+)以上のヴァンガードをブーストした時、/u.exec(body);
      const simpleBoost=/^このユニットが(?:(リアガード|グレード(\d+)以上)を)?ブーストした(時|バトル終了時)、/u.exec(body);
      const hit=/^このユニットのアタックが(ヴァンガードに)?ヒットした時、/u.exec(body);
      const discard=/^あなたの(ターン|ライドフェイズ)にこのカードが手札から捨てられた時、/u.exec(body);
      const vanguardRide=/^あなたのヴァンガードがグレード(\d+)からライドして登場した時、/u.exec(body);
      const handEntry = handEntryTiming.exec(body);
      const entry = handEntry || entryTiming.exec(body);
      const ride = rideTiming.exec(body);
      const ridden = qualifiedRidden.exec(body);
      const gradedAttack = gradedBattleEnd.exec(body);
      const boost = qualifiedBoost.exec(body);
      const unitAttack = qualifiedUnitAttack.exec(body);
      const ownVanguardAttack=/^(?:「([^」]+)」を含む)?(?:グレード(\d+)以上の)?あなたのヴァンガードがアタックした時、/u.exec(body);
      const rideDiscard = rideDiscardTiming.exec(body);
      const guardEntry = guardEntryTiming.exec(body);
      if(ownVanguardAttack){event='unitAttack';attackTarget={ownVanguard:true,name:ownVanguardAttack[1]||'',minGrade:Number(ownVanguardAttack[2]||0)};body=body.slice(ownVanguardAttack[0].length);}
      else if(vanguardRide){event='vanguardEntered';rideFromGrade=+vanguardRide[1];body=body.slice(vanguardRide[0].length);}
      else if(nonUnitEntry){event='enter';zones=zones.length?zones:[readCircle('R')];triggerZone=readCircle('R');enterBy={notUnit:true};body=body.slice(nonUnitEntry[0].length);}
      else if(phaseEntry){
        event='enter';zones=zones.length?zones:[readCircle('R')];triggerZone=readCircle('R');enterFrom=phaseEntry[2]?'hand':null;
        phaseOnly=phaseEntry[1].includes('以外')?'notBattle':phaseEntry[1].includes('メイン')?'main':'battle';body=body.slice(phaseEntry[0].length);
      }else if(abilityEntry){
        event='enter';zones=zones.length?zones:[readCircle('R')];triggerZone=readCircle('R');
        enterBy={vanguard:abilityEntry[0].includes('ヴァンガード'),name:abilityEntry[1]||'',min:Number(abilityEntry[2]||0)};body=body.slice(abilityEntry[0].length);
      }else if(gradedTarget&&!gradedAttack){
        event=gradedTarget[2]==='時'?'attack':'battleEnd';targetMinGrade=+gradedTarget[1];targetV=gradedTarget[0].includes('のヴァンガード');body=body.slice(gradedTarget[0].length);
      }else if(namedBoost){
        event='boost';boostRestricted={vanguard:true,name:namedBoost[1],min:+namedBoost[2]};body=body.slice(namedBoost[0].length);
      }else if(simpleBoost){
        event=simpleBoost[3]==='時'?'boost':'boostEnd';boostRestricted={rear:simpleBoost[1]==='リアガード',min:Number(simpleBoost[2]||0)};body=body.slice(simpleBoost[0].length);
      }else if(hit){event='attackHit';targetV=!!hit[1];body=body.slice(hit[0].length);}
      else if(discard){event=discard[1]==='ライドフェイズ'?'rideDiscard':'handDiscard';zones=[{circle:'drop'}];ownTurn=true;body=body.slice(discard[0].length);}
      else if (rideDiscard) {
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
      // 自身をコールするドロップの起動能力も条件・コスト解析へ渡す。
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
    const generalGate=conditionPrefix(body);
    if(!condition&&generalGate){condition=generalGate.condition;body=body.slice(generalGate.length);}
    const parsed = sequence(body); if (parsed.rest || !parsed.steps.length) return fail('この部分の解釈が未対応', parsed.rest || body, 'effect');
    const hasStep = (steps, op) => steps.some(step => step.op === op || (step.steps && hasStep(step.steps, op)));
    const includesOrder = zones.some(zone => zone.circle === 'order');
    if (event !== 'ridden' && hasStep(parsed.steps, 'callRiddenSelf') && !zones.some(zone=>['drop','soul','hand'].includes(zone.circle))) return fail('このカード自身をソウルからコールする発動場所・タイミングが未対応', body);
    if (event === 'ridden' && ['stats', 'standSelf'].some(op => hasStep(parsed.steps, op))) return fail('ライドされたカード自身への処理が未対応', body);
    if (parsed.steps.some(step => step.retireSelf) && zones.some(zone => zone.circle !== 'R')) return fail('退却するユニットの有効範囲が未対応', body);
    if (hasStep(parsed.steps, 'atBattleEnd') && (!['attack', 'boost'].includes(event) || includesOrder)) {
      return fail('バトル終了時の処理にはアタック時またはブースト時の能力が必要です', body);
    }
    if (parsed.steps.some(step => step.duration === 'battle') && !['attack', 'boost','guardianEnter','attacked'].includes(event)) return fail('バトル中の効果を適用する発動タイミングが未対応', body);
    if ((hasStep(parsed.steps, 'retireSelf') || hasStep(parsed.steps, 'retireSelfCost')) && zones.some(zone => zone.circle !== 'R')) return fail('退却するユニットの有効範囲が未対応', body);
    if (includesOrder && hasStep(parsed.steps, 'standSelf')) return fail('スタンドするユニットの有効範囲が未対応', body);
    if (parsed.steps.some(step => ['restOrder', 'loseOrderSkill'].includes(step.op)) && zones.some(zone => zone.circle !== 'order')) return fail('発動形式が未対応');
    // 追加ターンの修飾を単独で実行しない。
    if (parsed.steps.some((s, i) => s.op === 'extraOptions' && parsed.steps[i - 1]?.op !== 'extraTurn')) return fail('追加ターンの参照先がありません', body);
    const mandatorySearch = parsed.steps[0]?.op === 'searchOrderToDrop' && parsed.steps[1]?.op === 'orderPlayLimit';
    return { ok: true, text, event, zones, triggerZone, targetV, rideFrom, ...(rideTo ? { rideTo } : {}), ...(enterFrom ? { enterFrom } : {}), ...(boostTarget ? { boostTarget } : {}), ...(attackTarget ? { attackTarget } : {}), ...(phaseOnly?{phaseOnly}:{}),...(enterBy?{enterBy}:{}),...(targetMinGrade?{targetMinGrade}:{}),...(boostRestricted?{boostRestricted}:{}),...(rideFromGrade!=null?{rideFromGrade}:{}),...(ownTurn?{ownTurn}:{}), condition, once: head.once, divine: head.divine, phantom: head.phantom, ...(forced || mandatorySearch ? { forced: true } : {}), steps: parsed.steps };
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
    const normalized=normalize(effect);
    const arms=/^([左右])神装備[-–—―]「([^」]+)」/u.exec(normalized);
    if(arms){
      const payment=/【コスト】\[【カウンターブラスト】\((\d+)\)\]することでプレイできる/u.exec(normalize(blocks.split(effect)[0]));
      return {arms:true,placePlayed:true,condition:{kind:'ownExact',name:arms[2]},steps:[
        ...(payment?[{op:'cost',zone:'damage',count:+payment[1]}]:[]),{op:'equipPlayed'}
      ]};
    }
    const regalis=/^【レガリスピース】\([^)]*\)/u.exec(normalized);
    if(regalis){
      const order=String(effect).replace(/^\s*【レガリスピース】[（(][^）)]*[）)]\s*/u,'');
      if(order===effect)return null;
      const program=compileNormalOrder(order);
      return program&&{...program,regalis:true};
    }
    // 守護者やデッキの枚数制限が先頭に書かれたオーダーも、プレイする効果文を判定する。
    const orderText=blocks.split(effect).map(normalize).find(text=>!/^【[自起永]】/u.test(text))||'';
    if(orderText.startsWith('グレード3でペルソナライドを持つあなたのヴァンガードがいて')&&orderText.includes('ペルソナライドを発動させる'))return {
      condition:{kind:'personaWithoutRide'},steps:[{op:'personaOrder'}]
    };
    if(orderText==='アタックされているあなたのユニットを1枚選び、そのバトル中、パワー+10000。')return {blitz:true,steps:[{op:'guardTargetPower',amount:10000}]};
    if(orderText.startsWith('相手のヴァンガードが『トリプルドライブ』を持つなら')&&orderText.includes('ヒットされない。このカードを除外する'))return {
      blitz:true,placePlayed:true,waiveHandCostOnTripleDrive:true,condition:{kind:'ownGrade',amount:3,compare:'以下'},
      steps:[{op:'cost',zone:'hand',count:1},{op:'preventHit'},{op:'playedOrderTo',zone:'removed'}]
    };
    if(orderText.includes('このカードをバインドし、あなたのドロップからオーダーカードを2枚まで選び、手札に加える'))return {
      bindPlayed:true,steps:[{op:'cost',zone:'damage',count:1},{op:'bindPlayedOrder'},{op:'selectCards',sources:['drop'],filter:{type:'order'},count:2,optional:true,to:'hand'}]
    };
    if(orderText.includes('ドロップとバインドゾーンのオーダーカード合計1種類につき、そのバトル中、パワー+5000'))return {
      blitz:true,steps:[{op:'cost',zone:'soul',count:1},{op:'draw',count:1},{op:'orderVarietyGuard'}]
    };
    if(orderText.includes('パワー+20000。あなたはこのターンにブリッツオーダーを追加で1回プレイできる'))return {
      blitz:true,steps:[{op:'cost',zone:'energy',count:2},{op:'guardTargetPower',amount:20000},{op:'extraBlitz'}]
    };
    if(orderText.startsWith('このカードはドロップからでもプレイでき')&&orderText.includes('公開したカードがあなたのヴァンガードのグレード以下のユニットカードなら')&&orderText.includes('このユニットが(R)から離れた時'))return {
      fromDrop:true,bindPlayed:true,divineCbWaiver:true,steps:[{op:'cost',zone:'damage',count:1},{op:'bindPlayedOrder'},{op:'draw',count:1},{op:'highFiveCall'}]
    };
    if(orderText.startsWith('あなたのヴァンガードが「ナナクリル」を含むならプレイできる')&&orderText.includes('あなたの世界が真宵楽園なら、そのターン中、このユニットのクリティカル+1'))return {
      condition:{kind:'ownVanguard',name:'ナナクリル',min:0},steps:[{op:'paradiseOrder'}]
    };
    if(orderText.includes('グレード1以下のあなたのリアガード1枚につき、そのターン中、パワー+5000'))return {
      steps:[{op:'smallRearOrder'}]
    };
    if(orderText.startsWith('このカードをソウルに置き、1枚引き、あなたの手札から1枚選び')&&orderText.includes('そのコールされたユニットに'))return {
      placePlayed:true,steps:[{op:'playedOrderTo',zone:'soul'},{op:'draw',count:1},{op:'knightOrderCall'}]
    };
    if(normalize(effect).includes('あなたのヴァンガードを1枚選び、そのターン中')&&normalize(effect).includes('「幻真獣」を含むあなたのリアガードすべてのパワー+5000し、このターンにあなたのカードの能力で登場した'))return {steps:[{op:'cost',zone:'damage',count:1},{op:'vaizGoldAura'}]};
    if(normalize(effect).includes('相手のリアガードを1枚選び、退却させ')&&normalize(effect).includes('そのユニットが元々持つ【自】能力のコストは【カウンターブラスト】(1)減る'))return {condition:{kind:'ownVanguard',name:'ヴェイズルーグ',min:3},steps:[{op:'removeRear',count:1,to:'drop'},{op:'vaizCostGrant'}]};
    if(normalize(effect).includes('このカードはドロップからでもプレイでき、あなたのヴァンガードが「ヴェイズルーグ」を含み')&&normalize(effect).includes('「幻真獣」を含むあなたのリアガードすべてのパワー+5000'))return {fromDrop:true,bindPlayed:true,condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'ヴェイズルーグ',min:0},{kind:'enemyGrade',min:3}]},steps:[{op:'bindPlayedOrder'},{op:'vaizWingAura'}]};
    if(normalize(effect).startsWith('あなたの山札を上から5枚見て、「龍樹」か「マスクス」を含むユニットカード'))return {steps:[{op:'selectCards',sources:['deck'],look:5,filter:{any:[{nameIncludes:'龍樹',type:'unit'},{nameIncludes:'マスクス',type:'unit'}]},count:1,optional:true,to:'hand',shuffle:true,reveal:true}]};
    if(normalize(effect).includes('魔合成中なら、1枚ではなく2枚まで(R)にコールし'))return {steps:[{op:'cost',zone:'soul',count:2},{op:'cursedSouls'}]};
    if(normalize(effect).includes('手札からオーダーカードを1枚捨てる')&&normalize(effect).includes('ライドデッキから「ゾルガ」を含むグレード3を1枚選び、公開してよい'))return {steps:[{op:'cost',zone:'hand',count:1,type:'order'},{op:'wanderingSouls'}]};
    if(normalize(effect).includes('魔合成中なら、あなたのヴァンガードを1枚選び、そのターン中')&&normalize(effect).includes('あなたの前列のユニットすべてのパワー+5000'))return {steps:[{op:'cost',zone:'damage',count:1},{op:'selectCards',sources:['drop'],filter:{type:'unit',maxGrade:3},count:1,to:'call'},{op:'fusionMiasma'}]};
    if(normalize(effect).includes('「死縛の冥令」以外のノーマルオーダーなら手札に加える'))return {steps:[{op:'deathOrder'}]};
    if(normalize(effect).includes('「ゾルガ」を含み【ディヴァインスキル】を持つならプレイできる!')&&normalize(effect).includes('相手のリアガードを1枚選び、退却させ、そのバトル中、このユニットのパワー+10000'))return {condition:{kind:'ownNamedDivine',name:'ゾルガ'},steps:[{op:'venomGrant'}]};
    if(normalize(effect).includes('「ゾルガ」を含み【ディヴァインスキル】を持つならプレイできる!')&&normalize(effect).includes('このターンにドロップから登場したあなたのリアガードすべてのパワー+5000'))return {condition:{kind:'ownNamedDivine',name:'ゾルガ'},steps:[{op:'voidGrant'}]};
    if(normalize(effect).includes('あなたのバインドゾーン1枚につき、【カウンターブラスト】(1)減る')&&normalize(effect).includes('魔合成した場合はコスト合計から減る'))return {bindDiscount:1,steps:[{op:'cost',zone:'damage',count:4},{op:'draw',count:2}]};
    if(normalize(effect).includes('あなたのヴァンガードが「アルグリーヴラ」を含むなら')&&normalize(effect).includes('それぞれ別名の過充填能力を持つグレード3以下を2枚まで選び'))return {condition:{kind:'ownVanguard',name:'アルグリーヴラ',min:0},steps:[{op:'cost',zone:'damage',count:1},{op:'selectCards',sources:['drop'],filter:{overcharge:true,type:'unit',maxGrade:3},distinctName:true,count:2,optional:true,to:'call'}]};
    if(normalize(effect).includes('あなたのヴァンガードが「レヴィドラス」を含むなら')&&normalize(effect).includes('そのコールしたユニットと同じ縦列のあなたの無限鱗粉マーカー1つにつき'))return {condition:{kind:'ownVanguard',name:'レヴィドラス',min:0},steps:[{op:'cost',zone:'energy',count:2},{op:'leviKnowledge'}]};
    if(normalize(effect).includes('このカードをあなたの時刻印ゲージとして表で置く')&&normalize(effect).includes('あなたのヴァンガードが「リィエル」を含むならプレイできる!'))return {condition:{kind:'ownVanguard',name:'リィエル',min:0},placePlayed:true,steps:[{op:'optionalSteps',steps:[{op:'sc',count:1}]},{op:'gaugePlayedOrder'}]};
    if(normalize(effect).includes('そのターン終了時、【コスト】[手札から1枚捨てる]ことで、あなたのドロップから「麗魔館の饗応」を1枚選び、手札に加える'))return {steps:[{op:'optionalSteps',steps:[{op:'sc',count:1}]},{op:'unitPower',amount:5000},{op:'delightSchedule'}]};
    if(normalize(effect).includes('あなたのヴァンガードが「リシアフェール」を含むなら')&&normalize(effect).includes('【エネルギーチャージ】(2)し、あなたのヴァンガードを1枚選び、そのターン中、『【永】【(V)】:あなたの前列のユニットすべてのパワー+5000。』を与える'))return {condition:{kind:'ownVanguard',name:'リシアフェール',min:0},steps:[{op:'cost',zone:'damage',count:1},{op:'ec',count:2},{op:'grantedFrontPower'}]};
    if(normalize(effect).includes('あなたのヴァンガードが「オールデン」を含み【ディヴァインスキル】を持つならプレイできる!')&&normalize(effect).includes('あなたの手札から1枚まで選び、(R)にコールする。』を与える'))return {condition:{kind:'ownNamedDivine',name:'オールデン'},steps:[{op:'aldenGrant'}]};
    if(normalize(effect).includes('あなたのドロップからそれぞれ別名のグレード2以上のユニットカードを2枚まで選び、(G)にコールし、あなたのユニットを1枚選び、そのバトル中、パワー+10000。'))return {blitz:true,steps:[{op:'meteorGuard'},{op:'unitPower',amount:10000,duration:'battle'}]};
    if (normalize(effect).startsWith('あなたのヴァンガードが〈ヒュドラグルム〉ならプレイできる!')
      && normalize(effect).includes('龍樹マーカーのないあなたの(R)を1つ選び、龍樹マーカーを1つ置き、アタックされているあなたのユニットを1枚選び')) {
      return {blitz:true,condition:{kind:'ownVanguardRace',race:'ヒュドラグルム'},
        steps:[{op:'placeRyujuMarker',unmarked:true},{op:'ryujuBlitzPower'}]};
    }
    const first=orderText;
    if(first.includes('あなたのヴァンガードが〈幻影〉ならプレイできる!')&&first.includes('公開したカードが赫月カードなら、手札に加える'))return {condition:{kind:'ownVanguardRace',race:'幻影'},steps:[{op:'hekkoOrder'}]};
    if(first.includes('「LettiaMateS」を含むなら')&&first.includes('赫月オーダー以外のオーダーをプレイできない'))return {fromDrop:true,fromDropCondition:{kind:'ownVanguard',name:'マグノリア',min:3},condition:{kind:'ownVanguard',name:'LettiaMateS',min:0},bindPlayed:true,steps:[{op:'cost',zone:'soul',count:1},{op:'matesOrder'}]};
    if(first.includes('あなたのヴァンガードが「ベルクレア」を含み')&&first.includes('あなたのヴァンガードのドライブはそのユニットの効果で減らない'))return {fromDrop:true,bindPlayed:true,condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'ベルクレア',min:0},{kind:'enemyGrade',min:3},{kind:'magicCount',min:3}]},steps:[{op:'bindPlayedOrder'},{op:'protectVanguardDrive'}]};
    if(first.includes('あなたのヴァンガードが「泡沫の大魔法師 ゼーリス')&&first.includes('泡沫の極大魔法 グリド・ラディアール」が3枚以上'))return {fromDrop:true,bindPlayed:true,condition:{kind:'ownExact',name:'泡沫の大魔法師 ゼーリス “幻影”'},steps:[{op:'cost',zone:'soul',count:1},{op:'bindPlayedOrder'},{op:'gridAura'}]};
    const special = compileDropPlayableOrder(first);
    if (special) return special;
    let text=first,condition=null;
    const fromDrop=text.startsWith('このカードはドロップからでもプレイでき、');
    if(fromDrop)text=text.slice('このカードはドロップからでもプレイでき、'.length);
    const restriction=/^(.*?なら)(?:プレイできる!|、(?=【コスト】[^\]]+\]することでプレイできる!))/u.exec(text);
    if(restriction){const gate=conditionPrefix(restriction[1]+'、');if(!gate||gate.length!==restriction[1].length+1)return null;condition=gate.condition;text=text.slice(restriction[0].length);}
    text=text.replace(/ことでプレイできる[!！]/g,'ことで、');
    const parsed = sequence(text);
    if (parsed.rest || !parsed.steps.length) return null;
    // オーダー自身やバトル中のユニットを参照する処理は、対応するまで実行しない。
    const supported = new Set(['cost','draw','sc','cc','ec','unitPower','call','removeRear','rowPower','allUnitPower','placeOrder','searchOrder','retireBothRows','selectCards','peekTop','mill','if','optionalSteps','enemyVanguardCritical','returnRear']);
    const valid=steps=>steps.every(step=>supported.has(step.op)&&(!step.steps||valid(step.steps)));
    if(!valid(parsed.steps))return null;
    const blitz=parsed.steps.some(step=>step.duration==='battle'||['enemyVanguardCritical','returnRear'].includes(step.op));
    return { steps: parsed.steps,condition,fromDrop,blitz };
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
    const vg=(name,min=3)=>({kind:'ownVanguard',name,min});
    const buff=(power,duration='turn')=>({op:'stats',power,duration});
    const magnoliaOrLianorn={kind:'any',conditions:[vg('マグノリア'),vg('リアノーン')]};
    const plant=(count=1,optional=false)=>({op:'externalCall',name:'プラント',count,optional});
    const paradise={kind:'paradise'};
    const desire={kind:'zoneNameCount',zone:'soul',name:'デザイアデビル',min:3};
    const prison=min=>({kind:'prisonCount',min});
    const imprison={op:'imprison',zone:'drop',count:1};
    const music=min=>({kind:'orderSubtypeCount',name:'楽装',min});
    const shadow=(count=1,optional=false,row=null)=>({op:'externalCall',name:'夜影兵',count,optional,row});
    const youth=vg('ユースベルク');
    const cross={kind:'dress',type:'crossOverDress'};
    const equip=min=>({kind:'armsCount',min});
    const bav=vg('バヴサーガラ');
    const product={kind:'orderSubtypeCount',name:'プロダクト',min:1};
    const divineVel={kind:'ownNamedDivine',name:'ヴェルストラ'};
    const base=min=>({kind:'orderSubtypeCount',name:'基地',min});
    const hero=vg('英勇',0);
    const unplacedBase={kind:'noBasePlaced'};
    const ahsha=vg('アーシャ');
    const ahshaCrest={kind:'ahshaCrest'};
    const cloneBattle={kind:'all',conditions:[ahsha,{kind:'cloneBattleAllowed'}]};
    if(has('「春待ちの乙女 オズ」からライドして登場した時')&&has('「ラナンキュラスの花乙女 アーシャ」のクレストを得る'))return [
      action('enter',['V'],'ahshaCrest',[{op:'draw',count:1}],{rideFrom:'春待ちの乙女 オズ',forced:true})
    ];
    if(has('「アーシャ」を含むグレード3にライドされた時、このカードを(R)にコールしてよい')&&has('ソウルチャージ'))return [
      rule('ridden',['V'],'keraCall',{rideTo:{name:'アーシャ',nameMode:'contains',grade:3,gradeMode:'exact'},steps:[
        {op:'callRiddenSelf'},{op:'ifMoved',steps:[{op:'sc',count:1}]}
      ]})
    ];
    if(has('次にそのユニットの能力のコストで払う【カウンターブラスト】は(1)減る')&&has('この能力は同名カードを含めて各ターン1回まで'))return [
      rule('enter',['R'],'keraDiscount',{condition:vg('アーシャ',0),sharedOnce:true,forced:true})
    ];
    if(has('このユニットは相手のカードの効果で選べない。さらにあなたの同名のリアガードが2枚以上いるなら、このユニットは『ブースト』を得る'))return [
      rule('continuous',['R'],'keraProtect')
    ];
    if(has('【Gブレイク】(3)')&&has('このユニットがアタックした時、そのバトル中、このユニットのパワー+10000'))return [
      rule('attack',['R'],'keraGb',{forced:true,condition:{kind:'generationBreak',min:3},steps:[buff(10000,'battle')]})
    ];
    if(has('あなたのユニットすべてに')&&has('他のこのユニットと同名のユニットがいるなら、このユニットのパワー+5000'))return [
      rule('continuous',['V'],'ahshaDuplicate')
    ];
    if(has('あなたのGユニットが【超越】した時')&&has('その山札をシャッフルし、そのターン中、この効果でコールされたユニットのパワー+2000'))return [
      rule('strided',['V'],'ahshaOnStride',{heartSource:true,steps:[cost('damage',1),{op:'cloneFromDeck',count:1,bonus:2000}]})
    ];
    if(has('あなたの表のGゾーンが2枚以上で、このバトルフェイズにあなたのリアガードの能力でユニットをコールしていないなら')&&has('このユニットと別名のあなたのリアガードを1枚選び'))return [
      ...(has('そのバトル中、このユニットのパワー+5000。さらに')?[rule('attack',['R'],'frilledPower',{condition:ahsha,forced:true,steps:[buff(5000,'battle')]})]:[]),
      rule('battleEnd',['R'],'ahshaRearClone',{condition:cloneBattle,steps:[cost('damage',1),{op:'cloneFromDeck',count:1,otherName:true}]})
    ];
    if(body==='【自】:このカードが【超越】のコストを払う際に手札から捨てられた時、1枚引く。')return [
      rule('strideDiscard',['drop'],'frilledDraw',{forced:true,steps:[{op:'draw',count:1}]})
    ];
    if(has('バトルフェイズ以外にこのユニットが(R)に登場した時')&&has('あなたのドロップから〈バイオロイド〉を1枚選び')&&has('【エネルギーブラスト】(3)』でも払える'))return [
      rule('enter',['R'],'reisaCall',{phaseOnly:'notBattle',condition:ahshaCrest})
    ];
    if(has('このターンにこのユニットが山札から登場しているなら、+5000ではなく+10000'))return [
      rule('attack',['R'],'reisaPower',{condition:ahsha,forced:true})
    ];
    if(has('「ラナンキュラスの花乙女 アーシャ」のクレストを持つなら')&&has('【カウンターブラスト】(1)か【ソウルブラスト】(2)'))return [
      rule('enter',['R'],'gladiolusDraw',{condition:ahshaCrest,steps:[{op:'chooseCost',options:[cost('damage',1),cost('soul',2)]},{op:'draw',count:1}]})
    ];
    if(has('このユニットのシールド+5000。さらにあなたの表のGゾーンが2枚以上なら、パワー+5000'))return [
      rule('continuous',['G'],'gladiolusShield',{condition:ahshaCrest,steps:[{op:'continuousStats',turn:'both',stat:'シールド',amount:5000}]}),
      rule('continuous',['R'],'gladiolusPower',{condition:{kind:'all',conditions:[ahshaCrest,{kind:'gFaceUp',min:2}]},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000}]})
    ];
    if(has('あなたが【超越】のコストを払う際、このカードをグレード3として捨ててよい'))return [
      rule('restriction',[],'strideGrade3')
    ];
    if(has('あなたが「ラナンキュラスの花乙女 アーシャ」のクレストを持つなら')&&has('あなたの、山札かドロップから「アーシャ」を含むグレード3を1枚まで探し'))return [
      rule('main',['hand'],'padminiSearch',{condition:ahshaCrest,steps:[{op:'sourceCost',to:'drop'},{op:'selectCards',sources:['deck','drop'],filter:{nameIncludes:'アーシャ',grade:3},count:1,optional:true,to:'hand',reveal:true,shuffle:true}]})
    ];
    if(has('あなたが「ラナンキュラスの花乙女 アーシャ」のクレストを持ち、このカードと同名のあなたのリアガードがいないなら'))return [
      rule('vanguardEntered',['drop'],'pleasantCall',{phaseOnly:'ride',ownTurn:true,condition:{kind:'all',conditions:[{kind:'ownGrade',amount:3,compare:'以上'},ahshaCrest,{kind:'noSameRear'}]},
        steps:[cost('energy',3),{op:'callRiddenSelf'},buff(2000)]})
    ];
    if(has('「ラナンキュラスの花乙女 アーシャ」のクレストを持つなら、このユニットは『インターセプト』を得て、後列からでもインターセプトできる'))return [
      rule('continuous',['R'],'pleasantIntercept',{condition:ahshaCrest,steps:[{op:'grantKeyword',keyword:'インターセプト',rearIntercept:true,turn:'both'}]}),
      rule('continuous',['G'],'pleasantShield',{condition:{kind:'all',conditions:[ahshaCrest,{kind:'ownGrade',amount:3,compare:'以上'}]},steps:[{op:'continuousStats',turn:'both',stat:'シールド',amount:5000}]})
    ];
    if(has('守護者を持たないノーマルユニットをブーストした時')&&has('ブーストされているユニットと同名を1枚ドロップから山札の下に置く'))return [
      rule('boost',['R'],'piaBoost',{condition:{kind:'all',conditions:[ahshaCrest,{kind:'normalBoostTarget'}]},steps:[
        {op:'piaBottom'},buff(5000,'battle'),{op:'atBattleEnd',steps:[{op:'selfCost',to:'soul'},{op:'draw',count:1}]}
      ]})
    ];
    if(body.startsWith('【超越】-ストライドステップ-')&&has('裏のこのカードを(V)に【超越】する'))return [
      rule('strideStep',['gDeck'],'stride',{steps:[{op:'stride',named:has('「アーシャ」を含むグレード3')?'アーシャ':null}]})
    ];
    if(has('【Gブレイク】(2):あなたの同名のリアガードが2枚以上いるなら、あなたの前列のユニットすべてのパワー+5000'))return [
      rule('continuous',['V'],'ahshaGFront')
    ];
    if(has('【Gブレイク】(2):このユニットがアタックした時')&&has('それらと同名をそれぞれ1枚まで探し'))return [
      rule('attack',['V'],'ahshaGClone',{condition:{kind:'generationBreak',min:2},steps:[cost('damage',1),{op:'cloneFromDeck',count:2}]})
    ];
    if(has('Gゾーンから1枚表にする')&&has('それと同名を1枚まで探し、(R)にコールし、そのターン中、パワー+5000'))return [
      rule('attack',['V'],'arboreaClone',{steps:[cost('damage',1),{op:'flipGCost'},{op:'cloneFromDeck',count:1,bonus:5000}]})
    ];
    if(body==='【永】:あなたは【超越】でき、「アーシャ」を含まないグレード3以上にライドできない。')return [
      rule('restriction',[],'ahshaCrestRide')
    ];
    if(body==='【永】:「アーシャ」を含むあなたのグレード3の元々のパワーは13000になる。')return [
      rule('continuous',['crest'],'ahshaCrestBase')
    ];
    if(has('あなたの表のGゾーン1枚につき、あなたの前列のユニットすべてのパワー+5000'))return [
      rule('continuous',['crest'],'ahshaCrestFront')
    ];
    if(has('守護者を持たないノーマルユニットを2枚以上、3枚まで、望む枚数山札の下に望む順で置く')&&has('1枚引く'))return [
      rule('main',['crest'],'ahshaCrestDraw',{once:true,condition:{kind:'ownGrade',amount:3,compare:'以上'},steps:[{op:'crestBottomCost'},{op:'draw',count:1}]})
    ];
    if(body==='【自】:このユニットが(V)に登場した時、あなたの山札から基地カードを1枚まで探し、公開して手札に加え、山札をシャッフルする。')return [
      rule('enter',['V'],'percySearch',{forced:true,steps:[{op:'selectCards',sources:['deck'],filter:{subtype:'基地'},count:1,optional:true,to:'hand',reveal:true,shuffle:true}]})
    ];
    if(has('このユニットが「英勇」を含むユニットをブーストしたバトル中、このユニットのパワー+5000'))return [
      rule('continuous',['R'],'percyBoost',{condition:{kind:'boostingHero'},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000}]})
    ];
    if(has('ライドデッキから「英勇」を含むグレード3を1枚公開する')&&has('基地カードと「英勇」を含むカードをそれぞれ1枚まで探し'))return [
      action('main',['V'],'elkisScout',[cost('hand',1),{op:'revealRideCost',nameIncludes:'英勇',grade:3}],{once:true})
    ];
    if(has('あなたのソウルにこのユニットと別名の「英勇」を含むグレード3があるなら、このユニットのパワー+5000'))return [
      rule('continuous',['V'],'clotzPower',{condition:{kind:'heroSoul'},steps:[{op:'continuousStats',turn:'あなた',stat:'パワー',amount:5000}]})
    ];
    if(has('「英勇」を含むリアガードを2枚ソウルに置く')&&has('この効果でスカウトされたカードを1枚選び、【レスト】でライドする'))return [
      action('battleEnd',['V'],'clotzRide',[cost('damage',1),{op:'heroRearSoul'}])
    ];
    if(has('あなたの前列の「英勇」を含むリアガードすべてのパワー+5000'))return [
      rule('continuous',['V'],'dianosAura')
    ];
    if(has('あなたのオーダーゾーンに基地があるなら')&&has('このユニットのパワー+15000し、あなたのオーダーゾーンに基地が3枚以上なら'))return [
      rule('attack',['V'],'dianosAttack',{condition:base(1),steps:[
        cost('damage',1),buff(15000,'battle'),{op:'if',condition:base(3),steps:[{op:'stats',critical:1,duration:'battle'}]}
      ]})
    ];
    if(body==='【自】:このユニットがオーダーゾーンから、(R)か(G)に登場した時、【コスト】[【ソウルブラスト】(2)]することで、1枚引く。')return [
      ...[['enter','R'],['guardianEnter','G']].map(([event,circle])=>rule(event,[circle],'niihiaDraw',{enterFrom:'order',steps:[cost('soul',2),{op:'draw',count:1}]}))
    ];
    if(has('あなたのオーダーゾーンに基地が2枚以上なら、このユニットのパワー+5000'))return [
      rule('continuous',['R'],'basePower',{condition:base(2),steps:[{op:'continuousStats',turn:has('あなたのターン中')?'あなた':'both',stat:'パワー',amount:5000,...(has('3枚以上なら、さらに')?{adjustment:{condition:base(3),amount:5000}}:{})}]})
    ];
    if(body==='【永】【(G)】:あなたのオーダーゾーンに基地があるなら、このユニットのシールド+5000。')return [
      rule('continuous',['G'],'niihiaShield',{condition:base(1),steps:[{op:'continuousStats',turn:'both',stat:'シールド',amount:5000}]})
    ];
    if(has('手札から「英勇」を含むカードを1枚、あなたの基地にスカウトする')&&has('山札かドロップから基地カードを1枚まで探し'))return [
      rule('enter',['R'],'levinBase',{condition:{kind:'all',conditions:[hero,base(1),unplacedBase]},steps:[
        {op:'scoutHandCost'},{op:'placeOrder',sources:['deck','drop'],subtype:'基地',count:1,optional:true}
      ]})
    ];
    if(has('このユニットがグレード3以上にアタックした時、あなたのオーダーゾーンの基地1種類につき'))return [
      rule('attack',['R'],'levinPower',{forced:true,targetMinGrade:3})
    ];
    if(has('「英勇」を含むあなたのヴァンガードがいて、このターンにあなたのオーダーゾーンに基地が置かれていないなら')&&has('山札から基地カードを1枚まで探し'))return [
      rule('enter',['R'],'amasBase',{condition:{kind:'all',conditions:[hero,unplacedBase]},steps:[
        cost('soul',1),cost('hand',1),{op:'placeOrder',sources:['deck'],subtype:'基地',count:1,optional:true}
      ]})
    ];
    if(has('オーダーゾーンに基地が3枚以上なら')&&has('このユニットを退却させる]ことで、スカウトされているあなたのカードを1枚選び'))return [
      rule('battleEnd',['R'],'amasCall',{condition:{kind:'all',conditions:[hero,base(3)]},steps:[cost('damage',1),{op:'selfCost',to:'drop'},{op:'callScout'}]})
    ];
    if(has('このユニットがブーストした時、あなたのオーダーゾーンに基地があるなら、そのバトル中、このユニットのパワー+2000'))return [
      rule('boost',['R'],'bidachBoost',{condition:base(1),forced:true,steps:[buff(2000,'battle'),
        {op:'atBattleEnd',steps:[{op:'selfCost',to:'soul'},{op:'cc',count:1}]}
      ]})
    ];
    if(has('オーダーゾーンの基地を1枚【レスト】させる')&&has('ヴァンガードのグレード以下の、スカウトされているあなたのカード'))return [
      rule('main',['R'],'senderCall',{once:true,condition:hero,steps:[cost('energy',3),{op:'restBaseCost'},{op:'callScout',ownGrade:true}]})
    ];
    if(has('「英勇」を含むグレード3のあなたのヴァンガードがアタックしたバトル終了時')&&has('それらの位置を入れ替える'))return [
      action('vanguardBattleEnd',['R'],'forierSwap',[cost('soul',1)],{condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'英勇',min:3},{kind:'ownGrade',amount:3,compare:'exact'},{kind:'centerBack'}]}})
    ];
    if(has('山札を上から7枚見て、「英勇」を含むカードを3枚まで選び')&&has('2枚まであなたの基地にスカウトし'))return [
      rule('orderPlaced',['order'],'aegisScout',{forced:true})
    ];
    if(has('このカードを【レスト】させ、手札から1枚捨てる')&&has('ヴァンガードのグレード以下の、スカウトされているあなたのカード'))return [
      rule('main',['order'],'aegisCall',{steps:[{op:'restOrder'},cost('hand',1),{op:'callScout',ownGrade:true}]})
    ];
    if(has('あなたのユニットがアタックされた時')&&has('スカウトされているあなたのカードを1枚選び、(G)にコールする'))return [
      rule('attacked',['order'],'aegisGuard',{steps:[cost('soul',1),{op:'restOrder'},{op:'callScout',guardian:true}]})
    ];
    if(has('このカードを【レスト】させ')&&has('あなたのオーダーゾーンに同名のカードがない「英勇」を含むカードを1枚選び、あなたの基地にスカウト'))return [
      action('main',['order'],'aiasScout',[{op:'restOrder'}],{once:true})
    ];
    if(has('あなたのオーダーゾーンに基地が4枚以上なら')&&has('次にそのユニットの能力のコストで払う【カウンターブラスト】は(1)減る'))return [
      rule('main',['order'],'aiasRecover',{condition:base(4),steps:[
        {op:'readyOrderSoulCost'},{op:'selectCards',sources:['drop'],filter:{nameIncludes:'英勇',type:'normal',maxGrade:2},count:1,to:'hand'},
        {op:'aiasDiscount'}
      ]})
    ];
    if(has('「ブリッツ主任研究員 ユーバ」にライドされた時')&&has('相手のヴァンガードのグレード以下のプロダクトカード'))return [
      action('ridden',['V'],'strazaSearch',[cost('soul',1)],{rideTo:{name:'ブリッツ主任研究員 ユーバ',nameMode:'exact',grade:null}})
    ];
    if(has('あなたのオーダーゾーンからプロダクトを1枚選び、稼働させる')&&has('このユニットがヴァンガードにアタックした時、【コスト】[【エネルギーブラスト】(3)'))return [
      action('attack',['V'],'operateOne',[cost('energy',3)],{targetV:true,condition:product})
    ];
    if(has('「ヴェルストラ」を含み【ディヴァインスキル】を持つユニットにライドされた時')&&has('あなたのオーダーゾーンに同名がない、それぞれ別名のプロダクトカード'))return [
      rule('ridden',['V'],'yubaSearch',{condition:{kind:'all',conditions:[product,divineVel]},steps:[
        cost('soul',1),cost('hand',1),{op:'selectCards',sources:['deck'],filter:{subtype:'プロダクト',notInOrder:true},count:2,distinctName:true,optional:true,to:'hand',reveal:true,shuffle:true}
      ]})
    ];
    if(has('【エネルギーブラスト】(2)]することで、あなたのオーダーゾーンからプロダクトを1枚選び、稼働させ、そのバトル中、このユニットのパワー+10000'))return [
      rule('attack',['V'],'velstraArms',{targetV:true,condition:product,steps:[cost('energy',2),{op:'operateOne'},buff(10000,'battle')]})
    ];
    if(body.startsWith('【ディヴァインスキル】-')&&has('それぞれ別名のプロダクトカードを2枚まで選び、オーダーゾーンに置く'))return [
      rule('main',['V'],'velstraDivine',{divine:true,steps:[
        cost('damage',1),{op:'placeOrder',sources:['hand'],subtype:'プロダクト',count:2,distinctNames:true,optional:true},{op:'operateIfTwo'}
      ]})
    ];
    if(has('あなたの山札から、あなたのヴァンガードと同名か、プロダクトカードを1枚まで探し')&&has('あなたの手札からプロダクトカードを1枚まで選び、オーダーゾーンに置く'))return [
      action('enter',['R'],'freiheitFind',[cost('damage',1),cost('hand',1)],{condition:{kind:'hasSetOrder'}})
    ];
    if(has('「ヴェルストラ」を含むあなたのヴァンガードがいるなら、【コスト】[【ソウルブラスト】(2)]')&&has('オーダーゾーンからプロダクトを1枚選び、稼働させる'))return [
      action('attack',['R'],'operateOne',[cost('soul',2)],{targetV:true,condition:{kind:'all',conditions:[vg('ヴェルストラ',0),product]}})
    ];
    if(has('プロダクトカードと、このユニットと別名の「ブリッツ」を含むユニットカードをそれぞれ1枚まで選び'))return [
      action('enter',['R'],'heldenSearch',[cost('damage',1)])
    ];
    if(has('あなたのドロップからプロダクトカードを1枚選び、オーダーゾーンに置く')&&has('そのターン中、あなたはオーダーをプレイできない'))return [
      rule('main',['R'],'heldenPlace',{once:true,condition:{kind:'all',conditions:[divineVel,{kind:'orderPlayed',negate:true}]},steps:[
        cost('hand',1),{op:'placeOrder',sources:['drop'],subtype:'プロダクト',count:1},{op:'denyOrderTurn'}
      ]})
    ];
    if(has('あなたのヴァンガードが「ブリッツ」を含むなら、あなたのドロップからセットオーダーを1枚まで選び、山札の下かソウルに置く'))return [
      rule('enter',['R'],'valnestRecycle',{condition:vg('ブリッツ',0),forced:true})
    ];
    if(has('「ヴェルストラ」を含み【ディヴァインスキル】を持つあなたのヴァンガードがアタックした時')&&has('このユニットを退却させる]ことで、あなたのオーダーゾーンからプロダクトを1枚選び、稼働させる'))return [
      action('unitAttack',['R'],'operateOne',[cost('soul',1),{op:'selfCost',to:'drop'}],{attackTarget:{ownVanguard:true,name:'ヴェルストラ',minGrade:0},condition:{kind:'all',conditions:[divineVel,product]}})
    ];
    if(has('あなたのヴァンガードが「ブリッツ」を含むなら、このカードをソウルに置いてよい')&&has('【カウンターチャージ】(1)か【エネルギーチャージ】(2)'))return [
      rule('handDiscard',['drop'],'astilCharge',{ownTurn:true,condition:vg('ブリッツ',0)})
    ];
    if(has('あなたの、ライドフェイズかメインフェイズにこのカードが手札から捨てられた時')&&has('「ヴェルストラ」を含むグレード3以上なら、このカードを(R)にコールしてよい'))return [
      rule('handDiscard',['drop'],'fenrittaCall',{ownTurn:true,condition:{kind:'all',conditions:[vg('ヴェルストラ'),{kind:'rideOrMain'}]},steps:[{op:'callRiddenSelf'}]})
    ];
    if(has('相手のヴァンガードのグレード以下のプロダクトを1枚選び、稼働させ')&&has('元々持つ稼働能力のコストは【カウンターブラスト】(1)減る'))return [
      rule('main',['R'],'fenrittaOperate',{condition:{kind:'all',conditions:[vg('ヴェルストラ'),product]},once:true,steps:[cost('energy',4),{op:'operateOne',enemyGrade:true,discount:true}]})
    ];
    if(body==='【永】:このカードはプレイできない。')return [
      rule('restriction',[],'orderNoPlay')
    ];
    if(body.startsWith('稼働')&&has('パワー23000/クリティカル1のノーマルユニットとして'))return [
      rule('operate',['order'],'maximOperate',{forced:true})
    ];
    if(has('このカードがあなたのオーダーゾーンに置かれた時、あなたのヴァンガードが「ヴェルストラ」を含むグレード3以上なら、1枚引き、【エネルギーチャージ】(3)'))return [
      rule('orderPlaced',['order'],'euryantheCharge',{forced:true,condition:vg('ヴェルストラ'),steps:[{op:'draw',count:1},{op:'ec',count:3}]})
    ];
    if(body.startsWith('稼働')&&has('このターンにこのカードがあなたのオーダーゾーンに置かれていないなら')&&has('相手のダメージゾーンが4枚以下なら、1ダメージ'))return [
      rule('operate',['order'],'euryantheOperate',{phaseOnly:'battle',forced:true})
    ];
    if(has('このカードがオーダーゾーンに置かれた時、「ブリッツ」を含むあなたのヴァンガードがいるなら、1枚引き、【ソウルチャージ】(1)'))return [
      rule('orderPlaced',['order'],'rubezahlDraw',{forced:true,condition:vg('ブリッツ',0),steps:[{op:'draw',count:1},{op:'sc',count:1}]})
    ];
    if(body.startsWith('稼働')&&has('あなたのメインフェイズなら、あなたの山札を上から5枚見て')&&has('あなたのバトルフェイズなら、1枚引く'))return [
      rule('operate',['order'],'rubezahlOperate',{forced:true})
    ];
    if(has('このカードが、手札かオーダーゾーンからドロップに置かれた時、このカードをオーダーゾーンかソウルに置く'))return [
      ...['handDiscard','orderDiscard'].map(event=>rule(event,['drop'],'eingartenRecover',{ownTurn:true,forced:true}))
    ];
    if(body.startsWith('稼働')&&has('パワー10000/クリティカル1で『ブースト』を持つノーマルユニットとして'))return [
      rule('operate',['order'],'eingartenCall',{forced:true})
    ];
    if(body==='【永】【(V)】:このユニットは「封焔の巫女 バヴサーガラ」としても扱う。')return [
      rule('restriction',[],'bavsargraAlias')
    ];
    if(has('「封焔竜 アーヒンサ・スウル」からライドして登場した時')&&has('封焔の盾 ボウダナート')&&has('あなたが後攻なら、1つではなくすべてを行う'))return [
      action('enter',['V'],'namokarSearch',[cost('soul',1),{op:'revealRideCost',name:'調停の封焔 バヴサーガラ・アークシャイア'}],{rideFrom:'封焔竜 アーヒンサ・スウル'})
    ];
    if(/あなたの\(V\)に装備が2枚以上なら、このユニットのパワー\+(2000|5000)/u.test(body))return [
      rule('continuous',['R'],'equipPower',{condition:equip(2),steps:[{op:'continuousStats',stat:'パワー',amount:has('パワー+2000')?2000:5000,turn:has('あなたのターン中')?'あなた':'both'}]})
    ];
    if(has('「調停の封焔 バヴサーガラ・アークシャイア」にライドされた時')&&has('それぞれ別名の装備カードを2枚まで探し'))return [
      action('ridden',['V'],'equipFromDrop',[cost('damage',1),{op:'selectCards',sources:['deck'],filter:{arms:true},count:2,distinctName:true,optional:true,to:'drop',shuffle:true}],
        {rideTo:{name:'調停の封焔 バヴサーガラ・アークシャイア',nameMode:'exact',grade:null}})
    ];
    if(has('このユニットがアタックした時、あなたのヴァンガードが装備しているなら、そのバトル中、このユニットのパワー+5000'))return [
      rule('attack',['R'],'haribhardaPower',{condition:equip(1),forced:true,steps:[buff(5000,'battle')]})
    ];
    if(has('手札から1枚ソウルに置く]ことで、あなたのドロップから装備カードを1枚選び、このユニットに装備する'))return [
      action('main',['V'],'equipFromDrop',[{...cost('hand',1),to:'soul'}],{once:true})
    ];
    if(has('このユニットが2枚以上装備しているなら')&&has('相手の前列のリアガードすべてを退却させ')&&has('1枚も退却させなかったなら、1枚引く'))return [
      action('main',['V'],'bavClear',[cost('soul',2)],{once:true,condition:equip(2)})
    ];
    if(has('このユニットが装備した時、【エネルギーチャージ】(1)')&&has('「トリクムーン」に【オーバードレス】させてよい'))return [
      action('equipped',['V'],'bavCall',[{op:'ec',count:1}],{once:true,forced:true})
    ];
    if(body==='【自】【(V)】:このカードが装備された時、1枚引く。')return [
      rule('equipped',['V'],'armsDraw',{armsSource:true,forced:true,steps:[{op:'draw',count:1}]})
    ];
    if(has('このカードを装備しているユニットがアタックされた時')&&has('+10000ではなく+20000'))return [
      rule('attacked',['V'],'bowdhanath',{armsSource:true,once:true,targetV:true,steps:[{op:'guardTargetPower',amount:10000},
        {op:'optionalSteps',steps:[cost('soul',1),{op:'guardTargetPower',amount:10000}]}
      ]})
    ];
    if(has('このカードが装備された時、あなたのヴァンガードを1枚選び')&&has('あなたの前列のユニットすべてのパワー+5000'))return [
      rule('equipped',['V'],'diyavaPower',{armsSource:true,forced:true,steps:[{op:'stats',effectiveVanguard:true,grantedFrontPower:5000,duration:'turn'}]})
    ];
    if(has('このカードを装備しているユニットがグレード3以上にアタックした時')&&has('ドライブ+1してよい'))return [
      rule('attack',['V'],'diyavaDrive',{armsSource:true,targetMinGrade:3})
    ];
    if(has('このカードが装備された時、相手の後列のリアガードを1枚選び、退却させ'))return [
      rule('equipped',['V'],'suryaPower',{armsSource:true,forced:true,steps:[
        {op:'removeRear',to:'drop',row:'back',count:1},{op:'stats',effectiveVanguard:true,power:10000,duration:'turn'}
      ]})
    ];
    if(has('あなたのターン終了時、【コスト】[このカードをドロップに置く]')&&has('右神装備能力を持つカードを1枚選び、手札に加える'))return [
      rule('turnEnd',['V'],'suryaRecover',{armsSource:true,steps:[
        {op:'unequipSelf'},{op:'selectCards',sources:['drop'],filter:{arms:true,armsSide:'right',otherName:true},count:1,to:'hand'}
      ]})
    ];
    if(/^【オーバードレス】[-–—―]「トリクムーン」/u.test(body))return [
      rule('restriction',[],'overDressTrickmoon')
    ];
    if(body==='【永】【(R)】:このユニットは相手のカードの効果で選べない。')return [
      rule('continuous',['R'],'unselectableRear')
    ];
    if(has('手札かドロップから装備カードを合計2枚まで選び')&&has('装備させ、残りをソウルに置く'))return [
      action('enter',['R'],'velordEquip',[cost('damage',1)],{enterFrom:'overDress'})
    ];
    if(body.startsWith('【ドレスブースト】-')&&has('前列のユニットすべてのパワー+5000'))return [
      rule('boost',['R'],'velordBoost',{forced:true,condition:{kind:'dress',type:'overDress'}})
    ];
    if(has('あなたの(V)に装備があるなら')&&has('装備したら、そのターン中、あなたはヴァンガードに装備できない'))return [
      action('main',['R'],'samadhiEquip',[{op:'selfCost',to:'drop'}],{condition:equip(1)})
    ];
    if(has('このユニットと同じ縦列のあなたの他のリアガードがカードの効果で【スタンド】した時')&&has('「バヴサーガラ」を含むグレード3以上なら'))return [
      rule('unitStood',['R'],'zamuStand',{forced:true,once:true})
    ];
    if(has('このユニットがブーストしたバトル終了時、あなたのヴァンガードが2枚以上装備しているなら'))return [
      rule('boostEnd',['R'],'zamuDraw',{condition:equip(2),steps:[{op:'selfCost',to:'soul'},{op:'draw',count:1}]})
    ];
    if(body==='【自】:このユニットがドロップから中央後列の(R)に登場した時、【カウンターチャージ】(1)。')return [
      rule('enter',['R'],'trickmoonCharge',{enterFrom:'drop',condition:{kind:'centerBack'},forced:true,steps:[{op:'cc',count:1}]})
    ];
    if(body.startsWith('【ドレスブースト】-')&&has('「封焔の巫女 バヴサーガラ」が装備しているカード1枚につき'))return [
      rule('boost',['R'],'trickmoonBoost',{condition:{kind:'ownExact',name:'封焔の巫女 バヴサーガラ'},forced:true})
    ];
    if(has('このユニットが手札から(R)に登場した時、あなたのヴァンガードが「封焔」を含むなら')&&has('手札から装備カードを1枚捨てる'))return [
      rule('enter',['R'],'yugmaDraw',{enterFrom:'hand',condition:vg('封焔',0),steps:[cost('energy',3),{...cost('hand',1),type:'arms'},{op:'draw',count:2},
        {op:'if',condition:{kind:'enemyGrade',min:3},steps:[buff(5000)]}
      ]})
    ];
    if(has('「バヴサーガラ」を含むあなたのヴァンガードがアタックしたバトル終了時')&&has('このユニットを【スタンド】させる'))return [
      rule('vanguardBattleEnd',['R'],'yugmaStand',{once:true,condition:{kind:'all',conditions:[vg('バヴサーガラ',0),{kind:'enemyGrade',min:3}]},steps:[cost('damage',1),{op:'standSelf'}]})
    ];
    if(has('【オーバードレス】能力か【ドレスブースト】能力を持つカードか、装備カードを1枚まで選び、捨て'))return [
      rule('enter',['R'],'aparuraSearch',{enterFrom:'hand',condition:vg('封焔',0),forced:true,steps:[
        {op:'selectCards',sources:['deck'],look:5,filter:{any:[{overDress:true},{dressBoost:true},{arms:true}]},count:1,optional:true,to:'drop',shuffle:true}
      ]})
    ];
    if(has('あなたのヴァンガードが装備した時、【コスト】[【エネルギーブラスト】(3)]')&&has('このカードを(R)にコールし、そのターン中、パワー+5000'))return [
      rule('equipped',['drop'],'aparuraCall',{steps:[cost('energy',3),{op:'callRiddenSelf'},buff(5000)]})
    ];
    if(has('「バヴサーガラ」を含むあなたのヴァンガードがいるなら')&&has('あなたの、山札かドロップから装備カードを1枚まで探し'))return [
      rule('enter',['R'],'kanksatiSearch',{condition:vg('バヴサーガラ',0),enterFrom:'hand',steps:[
        cost('soul',1),cost('hand',1),{op:'selectCards',sources:['deck','drop'],filter:{arms:true},count:1,optional:true,to:'hand',reveal:true,shuffle:true}
      ]})
    ];
    if(has('(V)から装備を1枚ソウルに置く')&&has('1枚引き、そのターン中、このユニットのパワー+5000'))return [
      rule('main',['R'],'kanksatiDraw',{once:true,condition:equip(1),steps:[cost('damage',1),{op:'armsToSoul'},{op:'draw',count:1},buff(5000)]})
    ];
    if(/^【クロスオーバードレス】[-–—―]「トリクスタ」を?[^]*〈プレアドラゴン〉/u.test(body))return [
      rule('restriction',[],'crossDressRule')
    ];
    if(has('あなたのターン中、このユニットと同じ縦列に〈プレアドラゴン〉のあなたのユニットがいるなら'))return [
      rule('continuous',['R'],'prayerColumn',{condition:{kind:'sameColumnRace',race:'プレアドラゴン'},steps:[{op:'continuousStats',turn:'あなた',stat:'パワー',amount:5000}]})
    ];
    if(has('あなたのドロップから、「トリクスタ」と〈プレアドラゴン〉をそれぞれ1枚まで選び、(R)にコールする'))return [
      action('main',['V'],'jhevaCall',[cost('hand',1)],{once:true})
    ];
    if(has('【クロスオーバードレス】状態のあなたのリアガードを1枚選び、【スタンド】させる'))return [
      action('attack',['V'],'jhevaStand',[cost('damage',1)])
    ];
    if(has('「ニルヴァーナ」を含むあなたのヴァンガードすべてに『トリプルドライブ』を与え、パワー+10000')&&has('【前列の(R)】'))return [
      rule('continuous',['R'],'stravaAura',{condition:{kind:'all',conditions:[cross,{kind:'rearRow',row:'front'}]},steps:[{op:'continuousStats',turn:'あなた',stat:'パワー',amount:10000}]})
    ];
    if(has('このユニットがあなたのヴァンガードの能力で【スタンド】した時')&&has('このユニットのドレス元が5枚以上なら'))return [
      action('unitStood',['R'],'stravaStand',[cost('damage',1)],{condition:{kind:'all',conditions:[cross,{kind:'enemyGrade',min:3},{kind:'stoodByVanguard'}]}})
    ];
    if(has('このカードをソウルに置き、あなたの山札から〈タリスマン〉を1枚まで探し、捨て'))return [
      rule('handDiscard',['drop'],'arsDiscard',{ownTurn:true,forced:true,steps:[
        {op:'moveSource',to:'soul'},{op:'selectCards',sources:['deck'],filter:{race:'タリスマン'},count:1,optional:true,to:'drop',shuffle:true}
      ]})
    ];
    if(has('この効果でドレス元として置かれたカードの【自】能力は発動しない')&&has('ドロップのカードすべてをこのユニットのドレス元として置く'))return [
      rule('enter',['R'],'arsCollect',{enterFrom:'crossOverDress',forced:true})
    ];
    if(has('ドロップ以外に置かれるなら、このユニットのドレス元すべてをドロップに置く'))return [
      rule('restriction',[],'allDressToDrop')
    ];
    if(has('このユニットのドレス元1枚につき、そのバトル中、このユニットのパワー+1000')&&has('さらにクリティカル+1してよい'))return [
      rule('attack',['R'],'arsAttack',{condition:cross,forced:true})
    ];
    if(has('このユニットが【クロスオーバードレス】状態なら、このユニットのパワー+10000し、相手のヴァンガードがグレード3以上なら'))return [
      rule('continuous',['R'],'bramAura',{condition:cross,steps:[{op:'continuousStats',turn:'あなた',stat:'パワー',amount:10000,adjustment:{condition:{kind:'enemyGrade',min:3},amount:10000}}]})
    ];
    if(has('このユニットのアタックがヴァンガードにヒットした時')&&has('あなたは縦列を1つ選び、その縦列の相手のリアガードすべてを退却させる'))return [
      action('attackHit',['R'],'bramRetire',[cost('soul',1)],{once:true,targetV:true,condition:cross})
    ];
    if(has('このユニットが【クロスオーバードレス】状態なら、【コスト】[【ソウルブラスト】(2)]することで、相手のリアガードを1枚選び、退却させる'))return [
      rule('main',['R'],'bowalRetire',{condition:cross,steps:[cost('soul',2),{op:'removeRear',count:1,to:'drop'}]})
    ];
    if(has('ユニットのいない相手の(R)1つにつき、そのバトル中、このユニットのパワー+2000')&&has('このユニットはドライブチェックを行う'))return [
      rule('attack',['R'],'bowalAttack',{forced:true,targetV:true,condition:cross,steps:[
        {op:'bowalPower'},{op:'if',condition:{kind:'unitCount',side:'enemy',rear:true,amount:1,compare:'以下'},steps:[cost('damage',1),{op:'stats',drive:-1,rearDrive:true,duration:'battle'}]}
      ]})
    ];
    if(has('「ヴェルリーナ」を含むカードを2枚まで選び、このユニットのドレス元として置く'))return [
      rule('enter',['R'],'mirazCollect',{enterFrom:'crossOverDress',forced:true})
    ];
    if(has('このユニットの「ヴェルリーナ」を含むドレス元を1枚ドロップに置く')&&has('『1枚引く』か『【カウンターチャージ】(1)』'))return [
      action('attack',['R'],'mirazChoose',[buff(10000,'battle')],{condition:cross,forced:true})
    ];
    if(has('このユニットが山札以外から(R)に登場した時')&&has('あなたの山札から〈プレアドラゴン〉を1枚まで探し'))return [
      rule('enter',['R'],'aparlajiaCall',{condition:{kind:'fromOtherThanDeck'},steps:[cost('soul',1),cost('hand',1),{op:'selectCards',sources:['deck'],filter:{race:'プレアドラゴン',type:'unit'},count:1,optional:true,to:'call',shuffle:true}]})
    ];
    if(has('このカードがドレス元になった時、1枚引き')&&has('相手のカードの効果で選べない'))return [
      action('dressSource',['dress'],'aparlajiaProtect',[{op:'draw',count:1}],{forced:true})
    ];
    if(has('「武装剛壁 ビルズヴェルリーナ」以外の【クロスオーバードレス】能力を持つカードを1枚選び'))return [
      rule('enter',['R'],'bilsRecover',{enterFrom:'crossOverDress',forced:true,steps:[{op:'selectCards',sources:['drop'],filter:{crossDress:true,otherName:true},count:1,to:'hand'}]})
    ];
    if(has('このユニットが【クロスオーバードレス】状態なら、このユニットは相手のカードの効果で選べず、パワー+5000/シールド+10000'))return [
      rule('continuous',['R','G'],'bilsProtection',{condition:cross,steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:10000},{op:'crossDressProtection'}]})
    ];
    if(has('あなたのターンにこのカードが、(R)に登場した時か手札から捨てられた時')&&has('あなたのドロップから【クロスオーバードレス】能力を持つカードを1枚選び'))return [
      ...['enter','handDiscard'].map(event=>rule(event,[event==='enter'?'R':'drop'],'algunasRecover',{ownTurn:true,condition:vg('ニルヴァーナ'),steps:[
        cost('energy',3),{op:'selectCards',sources:['drop'],filter:{crossDress:true},count:1,to:'hand'}
      ]}))
    ];
    if(body==='【自】:このカードがドレス元になった時、【コスト】[【ソウルブラスト】(1)]することで、【カウンターチャージ】(1)。')return [
      rule('dressSource',['dress'],'algunasCharge',{steps:[cost('soul',1),{op:'cc',count:1}]})
    ];
    if(has('「ニルヴァーナ」か「バヴサーガラ」を含む、グレード3以上なら')&&has('【オーバードレス】能力か【クロスオーバードレス】能力を持つカードか、装備カードを1枚選び'))return [
      rule('main',['R'],'cindyRecover',{condition:{kind:'any',conditions:[vg('ニルヴァーナ'),vg('バヴサーガラ')]},steps:[
        {op:'selfCost',to:'soul'},{op:'selectCards',sources:['drop'],filter:{any:[{overDress:true},{crossDress:true},{arms:true}]},count:1,to:'hand'}
      ]})
    ];
    if(has('「トリクスタ」か「トリクムーン」を含むユニットがグレード3以上のあなたのヴァンガードの能力で(R)に登場した時')&&has('このカードを(R)にコールしてよい'))return [
      rule('unitEntered',['drop'],'cindyCall',{phaseOnly:'notBattle',condition:{kind:'all',conditions:[{kind:'noSameRear'},{kind:'cindyEntry'}]},steps:[{op:'callRiddenSelf'}]})
    ];
    if(body==='【永】【(R)/山札/ドロップ】:このカードは「トリクスタ」としても扱う。')return [
      rule('restriction',[],'trickstarAlias')
    ];
    if(has('このユニットを「トリクスタ」1枚と〈プレアドラゴン〉1枚の合計2枚分として選んでよい'))return [
      rule('restriction',[],'suendiDouble')
    ];
    if(has('あなたのユニットがアタックされた時、ドレス元のこのカードを(G)に移動させてよい'))return [
      rule('attacked',['dress'],'suendiGuard')
    ];
    if(has('このカードのドレス先が、山札かバインドゾーンに置かれる際、そのユニットのドレス元すべてをドロップに置く'))return [
      rule('restriction',[],'suendiRelease')
    ];
    if(has('「憂いの烈光 ユース」にライドされた時')&&has('「ユースベルク」を含むなら、手札に加え、グレード2以下のユニットカードなら'))return [
      action('ridden',['V'],'youthEarlySearch',[cost('soul',1)],{rideTo:{name:'憂いの烈光 ユース',nameMode:'exact',grade:null}})
    ];
    if(has('【レヴォルドレス】能力を持つユニットにライドされた時')&&has('ドロップからグレード2以上のユニットカード'))return [
      rule('ridden',['V'],'youthRevolRecover',{steps:[cost('energy',3),{op:'revolRideGate'},
        {op:'selectCards',sources:['drop'],filter:{minGrade:2,type:'unit'},count:1,to:'hand'}
      ]})
    ];
    if(body.startsWith('【レヴォルドレス】-')&&has('あなたのドロップから「反抗黎騎」を含むカードを1枚選び'))return [
      rule('battleEnd',['V'],'revolDress',{forced:true})
    ];
    if(has('あなたのバトルフェイズにこのユニットがライドされた時')&&has('ドライブを1になるまで増減させる'))return [
      action('ridden',['V'],'revolDrive',[cost('hand',1)],{phaseOnly:'battle'})
    ];
    if(has('「反抗黎騎」を含むグレード3にライドする際、ライドされたユニットはソウルに置かれるかわりにバインドされる'))return [
      rule('restriction',[],'reforgedBind')
    ];
    if(has('【レヴォルドレス】能力で(V)に登場した時')&&has('あなたのバインドゾーンに「反抗黎騎」を含むカードがあるなら、+10000ではなく+20000'))return [
      rule('enter',['V'],'revolRadiant',{enterFrom:'revolDress',forced:true})
    ];
    if(has('あなたのソウルから【レヴォルドレス】能力を持つカードを1枚選び、【レスト】でライドする'))return [
      rule('turnEnd',['V'],'revolReturn',{forced:true})
    ];
    if(has('【レヴォルドレス】能力で(V)に登場した時')&&has('このユニットのパワー+10000/ドライブ+1'))return [
      rule('enter',['V'],'revolGust',{enterFrom:'revolDress',condition:{kind:'enemyGrade',min:3},steps:[
        cost('hand',1),{op:'stats',power:10000,drive:1,duration:'turn'}
      ]})
    ];
    if(has('【レヴォルドレス】能力で(V)に登場した時')&&has('山札を上から2枚公開し、その中のいずれかと同じグレードの相手のリアガード'))return [
      rule('enter',['V'],'revolTempest',{enterFrom:'revolDress',forced:true,steps:[
        {op:'allUnitPower',amount:5000},{op:'optionalSteps',steps:[cost('damage',1),{op:'revolTempest'}]}
      ]})
    ];
    if(has('あなたのヴァンガードが「ユース」を含むなら')&&has('公開されたカードがこのユニットと別名の、あなたのヴァンガードのグレード以下のユニットカードなら、ユニットのいない'))return [
      action('enter',['R'],'edinSearch',[cost('damage',1)],{condition:vg('ユース',0)})
    ];
    if(has('あなたの、(V)とバインドゾーンの「ユースベルク」を含むカード1枚につき、そのターン中、このユニットのパワー+5000'))return [
      action('attack',['R'],'edinPower',[cost('soul',1)],{once:true})
    ];
    if(body==='【永】:このカードはライドできず、手札から(R)にノーマルコールできない。')return [
      rule('restriction',[],'waywardRestriction')
    ];
    if(has('山札から(R)に登場した時か手札から捨てられた時')&&has('「反抗黎騎」を含むカードを1枚まで探し')&&has('あなたの手札から1枚選び、ソウルに置く'))return [
      ...['enter','handDiscard'].map(event=>rule(event,[event==='enter'?'R':'drop'],'corlinoSearch',{ownTurn:true,condition:vg('ユース',0),forced:true,
        ...(event==='enter'?{enterFrom:'deck'}:{}),steps:[{op:'selectCards',sources:['deck','drop'],filter:{nameIncludes:'反抗黎騎'},count:1,optional:true,to:'hand',reveal:true,shuffle:true},{op:'ifMoved',steps:[{op:'selectCards',sources:['hand'],filter:{},count:1,to:'soul'}]}]
      }))
    ];
    if(has('あなたのヴァンガードが【レヴォルドレス】能力で(V)に登場した時、このユニットを【スタンド】させ、そのターン中、このユニットのパワー+10000'))return [
      rule('vanguardEntered',['R'],'sphiltStand',{enterFrom:'revolDress',condition:{kind:'centerBack'},forced:true,steps:[{op:'standSelf'},buff(10000)]})
    ];
    if(has('あなたのライドフェイズに「ユースベルク」を含むグレード3以上のあなたのヴァンガードが登場した時')&&has('リアガードがいないなら、【コスト】[【ソウルブラスト】(1)]'))return [
      rule('vanguardEntered',['drop'],'besluteinCall',{phaseOnly:'ride',ownTurn:true,condition:{kind:'all',conditions:[youth,{kind:'noSameRear'}]},steps:[cost('soul',1),{op:'callRiddenSelf'}]})
    ];
    if(has('グレード3以上なら、このユニットのパワー+5000/シールド+5000')&&has('あなたのバインドゾーンに「ユースベルク」を含むカードがあるなら、さらにパワー+5000'))return [
      rule('continuous',['R','G'],'besluteinAura',{condition:youth,steps:[
        {op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:5000,adjustment:{condition:{kind:'zoneNameCount',zone:'bind',name:'ユースベルク',min:1},amount:5000}}
      ]})
    ];
    if(has('ライドデッキから「アルティサリア」を含むグレード3を1枚公開する')&&has('山札から楽装カードを1枚まで探し')){
      const from=/このユニットが「([^」]+)」からライド/u.exec(body)?.[1];
      if(from)return [rule('enter',['V'],'altisariaSearch',{rideFrom:from,steps:[
        {op:'revealRideCost',nameIncludes:'アルティサリア',grade:3},
        {op:'selectCards',sources:['deck'],filter:{subtype:'楽装'},count:1,optional:true,to:'hand',reveal:true,shuffle:true}
      ]})];
    }
    if(body==='【永】【(V)】:あなたのターン中、あなたのオーダーゾーンに楽装が2枚以上なら、このユニットのクリティカル+1。')return [
      rule('continuous',['V'],'polyphonicCritical',{condition:music(2)})
    ];
    if(has('【エネルギーブラスト】(2)]することで、あなたの、手札かドロップから楽装カードを1枚選び、オーダーゾーンに置く'))return [
      rule('main',['V'],'polyphonicOrder',{once:true,steps:[cost('energy',2),{op:'placeOrder',sources:['hand','drop'],subtype:'楽装',count:1,drawIfHand:1}]})
    ];
    if(has('オーダーゾーンの楽装1枚につき、夜影兵・トークンを1枚まで(R)にコールする')&&has('楽装2枚につき'))return [
      action('attack',['V'],'polyphonicShadow',[cost('damage',1)],{once:true})
    ];
    if(has('手札から「アルティサリア」を含むグレード3以上を1枚まで選び、公開する')&&has('そのユニットはアタックできない'))return [
      rule('enter',['R'],'luminoelCall',{forced:true})
    ];
    if(has('夜影兵・トークンを1枚以上、2枚まで退却させる')&&has('このユニットのシールド+10000'))return [
      rule('guardianEnter',['G'],'luminoelShield',{condition:vg('アルティサリア')})
    ];
    if(has('このユニットが(R)から退却した時')&&has('「アルティサリア」を含むグレード3以上なら、夜影兵・トークンを1枚まで後列'))return [
      rule('retired',['drop'],'ilreeceCall',{condition:vg('アルティサリア'),forced:true,steps:[shadow(1,true,'back')]})
    ];
    if(has('このユニットが、(R)に登場した時か(G)に置かれた時、あなたのオーダーゾーンに楽装があるなら')&&has('パワー+5000/シールド+5000'))return [
      rule('enter',['R'],'ruflePower',{condition:music(1),forced:true,steps:[buff(5000)]}),
      rule('guardianEnter',['G'],'rufleShield',{condition:music(1),forced:true,steps:[{op:'stats',shield:5000,duration:'battle'}]})
    ];
    if(has('このユニットが(R)から、手札に戻された時か退却した時')&&has('ヴァンガードが「アルティサリア」を含むグレード3以上なら'))return [
      ...['returnedToHand','retired'].map(event=>rule(event,[event==='retired'?'drop':'hand'],'rufleDraw',{ownTurn:true,condition:vg('アルティサリア'),steps:[cost('damage',1),{op:'draw',count:1}]}))
    ];
    if(body==='【自】【(R)】:このユニットがトークンユニットをブーストしたバトル終了時、【コスト】[このユニットをソウルに置く]ことで、【カウンターチャージ】(1)。')return [
      rule('boostEnd',['R'],'navityCharge',{condition:{kind:'boostedToken'},steps:[{op:'selfCost',to:'soul'},{op:'cc',count:1}]})
    ];
    if(has('このユニットがブーストした時、あなたのオーダーゾーンに楽装があるなら')&&has('このユニットが(R)から退却した時、このカードを手札に加える'))return [
      action('boost',['R'],'creschelRecover',[buff(5000,'battle')],{condition:music(1),forced:true})
    ];
    if(body==='【永】【(R)】:あなたのターン中、あなたのオーダーゾーンに楽装があるなら、このユニットのパワー+5000。')return [
      rule('continuous',['R'],'reverbPower',{condition:music(1),steps:[{op:'continuousStats',stat:'パワー',amount:5000,turn:'あなた'}]})
    ];
    if(has('ブーストしたバトル終了時、あなたのオーダーゾーンに楽装があるなら')&&has('あなたのリアガードを1枚選び、手札に戻す'))return [
      rule('boostEnd',['R'],'reverbReturn',{condition:music(1),steps:[{op:'selfCost',to:'soul'},{op:'returnRear'}]})
    ];
    if(body==='【永】:このカードは、プレイできず、「アルティサリア」を含むユニットの能力以外であなたのオーダーゾーンに置けない。')return [
      rule('restriction',[],'altisariaOnlyOrder')
    ];
    if(has('このカードがあなたのオーダーゾーンに置かれた時、相手のヴァンガードがグレード3以上なら、相手のリアガードを1枚まで選び、呪縛する'))return [
      rule('orderPlaced',['order'],'maniaLock',{condition:{kind:'enemyGrade',min:3},forced:true})
    ];
    if(has('このカードがあなたのオーダーゾーンに置かれた時、1枚引き、夜影兵・トークンを1枚まで(R)にコールする'))return [
      rule('orderPlaced',['order'],'shoutDraw',{forced:true,steps:[{op:'draw',count:1},shadow(1,true)]})
    ];
    if(has('ライドデッキから「セラス」を含むグレード3を1枚公開する')&&has('山札か手札から「銀河永久監獄 ギャラクトラズ」'))return [
      rule('enter',['V'],'cobaltOrder',{steps:[{op:'revealRideCost',nameIncludes:'セラス',grade:3},
        {op:'placeOrder',sources:['deck','hand'],name:'銀河永久監獄 ギャラクトラズ',count:1,optional:true,drawIfHand:1}
      ]})
    ];
    if(has('相手のリアガードを1枚選び、あなたの監獄に収容し、そのターン中、このユニットのパワー+2000'))return [
      rule('main',['R'],'cobaltCapture',{once:true,steps:[cost('damage',1),{op:'imprison',zone:'rear',count:1},buff(2000)]})
    ];
    if(has('あなたのオーダーゾーンに監獄があるなら')&&has('ライドデッキから「セラス」を含むグレード3を1枚公開する')&&has('相手は自分の手札から1枚選び'))return [
      rule('enter',['V'],'peachCapture',{condition:{kind:'hasPrison'},steps:[cost('soul',1),{op:'revealRideCost',nameIncludes:'セラス',grade:3},{op:'draw',count:1},{op:'imprison',zone:'hand',count:1}]})
    ];
    if(has('相手のリアガードを1枚選び、あなたの監獄に収容する。収容しなかったなら、相手は自分のドロップから1枚選び'))return [
      action('main',['V','R'],'clearlightCapture',[cost('soul',1)],{once:true})
    ];
    if(has('あなたの監獄に収容されている相手のカードが3枚以上なら、そのバトル中、このユニットのパワー+10000/ドライブ+1'))return [
      rule('attack',['V','R'],'clearlightAttack',{condition:prison(3),forced:true,steps:[{op:'stats',power:10000,drive:1,duration:'battle'},{op:'clearlightFinish'}]})
    ];
    if(has('このカードがあなたのヴァンガードの能力のコストで【ソウルブラスト】された時')&&has('そのコールではそのユニットの【自】能力は発動しない'))return [
      rule('soulBlastedCard',['drop'],'clearlightSilence',{condition:{kind:'vanguardSoulSource',fromSoul:true},forced:true})
    ];
    if(has('「セラス」を含むグレード3以上のあなたのヴァンガードがいて、このターンにあなたがライドしていないなら')&&has('「セラス」を含むグレード4のユニットカードを1枚まで探し'))return [
      action('main',['R'],'securityRide',[{op:'selfCost',to:'drop'}],{condition:{kind:'all',conditions:[vg('セラス'),{kind:'noRideThisTurn'}]}})
    ];
    if(has('相手はリアガードをノーマルコールできる時に、以下を行える')&&has('収容されている自分のカードを2枚選び、(R)にコールする'))return [
      rule('continuous',['order'],'prisonRelease')
    ];
    if(has('あなたの監獄に収容されている相手のカードが(R)に登場した時、このターンにあなたが【ソウルチャージ】していないなら'))return [
      rule('prisonReleased',['order'],'galactrazCharge',{condition:{kind:'noSoulCharge'},forced:true,steps:[{op:'optionalSteps',steps:[{op:'sc',count:1}]}]})
    ];
    if(body==='【自】【前列の(R)】【ターン1回】:相手のリアガードが手札以外から登場した時、そのユニットを【レスト】させる。')return [
      rule('enemyUnitEntered',['R'],'taserRest',{condition:{kind:'rearRow',row:'front'},forced:true,once:true})
    ];
    if(body==='【自】:このユニットが(R)に登場した時、相手は自分のドロップから1枚選び、あなたの監獄に収容する。')return [
      rule('enter',['R'],'aquasCapture',{forced:true,steps:[imprison]})
    ];
    if(has('あなたの監獄に収容されている相手のカードが2枚以上なら、このユニットのパワー+5000/シールド+10000'))return [
      rule('continuous',['R','G'],'aquasAura',{condition:prison(2),steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:10000}]}),
      rule('continuous',['R'],'aquasGuard')
    ];
    if(has('相手は自分の手札から1枚選び、あなたの監獄に収容してよい')&&has('相手は自分のドロップからユニットカードを2枚選び'))return [
      rule('enter',['R'],'kippurCapture',{steps:[cost('energy',3),{op:'imprison',zone:'hand',count:1,optional:true,ifNone:[{op:'imprison',zone:'drop',count:2,type:'unit'}]}]})
    ];
    if(has('あなたの監獄に収容されている相手のカードが2枚以上なら、このユニットのパワー+5000。'))return [
      rule('continuous',['R'],'prisonAura',{condition:prison(2),steps:[{op:'continuousStats',turn:has('あなたのターン中、')?'あなた':'both',stat:'パワー',amount:5000}]})
    ];
    if(has('相手は自分のドロップから1枚選び、あなたの監獄に収容する。収容したなら、【コスト】[【エネルギーブラスト】(3)]'))return [
      rule('enter',['R'],'citrusCapture',{forced:true,steps:[imprison,{op:'ifMoved',steps:[{op:'optionalSteps',steps:[cost('energy',3),{op:'draw',count:1}]}]}]})
    ];
    if(has('「セラス」を含むグレード3以上のあなたのヴァンガードがアタックした時')&&has('5枚以上なら、【コスト】[【カウンターブラスト】(1)]することで、このユニットを【スタンド】'))return [
      rule('unitAttack',['R'],'citrusStand',{forced:true,attackTarget:{ownVanguard:true,name:'セラス',minGrade:3},condition:prison(3),
        steps:[buff(10000),{op:'if',condition:prison(5),steps:[cost('damage',1),{op:'standSelf'}]}]})
    ];
    if(has('相手は自分のドロップから1枚選び、あなたの監獄に収容する。その後、あなたの監獄に収容されている相手のカードが2枚以上なら'))return [
      rule('enter',['R'],'lilaCapture',{forced:true,steps:[imprison,{op:'if',condition:prison(2),steps:[cost('damage',1),{op:'draw',count:1}]}]})
    ];
    if(has('あなたの監獄に収容されている相手のカードが1枚以上なら、このユニットのシールド+5000')&&has('3枚以上なら、さらにパワー+5000/シールド+5000'))return [
      rule('continuous',['G'],'lilaShield',{condition:{kind:'all',conditions:[{kind:'ownGrade',amount:3,compare:'以上'},prison(1)]},steps:[
        {op:'continuousStats',turn:'both',stat:'シールド',amount:5000,adjustment:{condition:prison(3),amount:5000}}
      ]}),
      rule('continuous',['R'],'lilaPower',{condition:{kind:'all',conditions:[{kind:'ownGrade',amount:3,compare:'以上'},prison(3)]},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000}]})
    ];
    if(has('このターンに相手のカードがあなたの監獄に収容されているなら')&&has('あなたの山札を上から5枚見て、あなたのヴァンガードのグレード以下のユニットカード'))return [
      rule('main',['R'],'lawyerCall',{once:true,condition:{kind:'capturedThisTurn'},steps:[cost('damage',1),{op:'imprison',zone:'rear',count:1},{op:'selectCards',sources:['deck'],look:5,filter:{type:'unit',ownGrade:true},count:1,optional:true,to:'call',shuffle:true}]})
    ];
    if(has('「セラス」を含むカードを【ソウルブラスト】(1)')&&has('手札とリアガードとソウルからそれぞれ2枚ずつ選び、あなたの監獄に収容'))return [
      rule('enter',['V'],'purelightCapture',{steps:[cost('damage',1),{...cost('soul',1),nameIncludes:'セラス'},
        ...['hand','rear','soul'].map(zone=>({op:'imprison',zone,count:2,enemyChooses:true}))
      ]})
    ];
    if(has('あなたの監獄に収容されている相手のカード2枚につき、あなたの前列のユニットすべてのパワー+5000'))return [
      rule('continuous',['V'],'purelightAura')
    ];
    if(has('「デザイアデビル ボーショック」にライドされた時')&&has('ライドデッキから「強欲魔竜 グリードン」を1枚公開する'))return [
      rule('ridden',['V'],'gomanDraw',{rideTo:{name:'デザイアデビル ボーショック',nameMode:'exact',grade:null},steps:[
        {op:'revealRideCost',name:'強欲魔竜 グリードン'},{op:'draw',count:1}
      ]})
    ];
    if(has('このユニットがあなたのヴァンガードの能力で(R)からソウルに置かれた時、相手のヴァンガードがグレード3以上なら')&&has('そのターン中、相手は手札から(G)にコールする際、2枚以上同時にコールしない限り'))return [
      action('soulPlaced',['soul'],'gomanLimit',[cost('damage',1)],{condition:{kind:'all',conditions:[{kind:'vanguardSoulSource'},{kind:'enemyGrade',min:3}]}})
    ];
    if(has('「強欲魔竜 グリードン」にライドされた時')&&has('手札から1枚ソウルに置く')&&has('山札からこのカードと同名のカード'))return [
      rule('ridden',['V'],'boshockSearch',{rideTo:{name:'強欲魔竜 グリードン',nameMode:'exact',grade:null},steps:[
        {...cost('hand',1),to:'soul'},{op:'boshockSearch'}
      ]})
    ];
    if(has('あなたのダメージゾーンが4枚以上なら、あなたの(V)の「強欲魔竜 グリードン」のパワー+5000'))return [
      rule('continuous',['soul'],'boshockAura')
    ];
    if(body==='【永】【(V)】:あなたのソウルに「強欲魔竜 グリードン」があるなら、あなたのダメージゾーンでの敗北は7枚になる。'||body==='【永】【(V)】:あなたのダメージゾーンでの敗北は7枚になる。')return [
      rule('continuous',['V'],has('ソウルに')?'greedonDamage':'greedonMaskDamage')
    ];
    if(has('【スタンド】しているリアガードを4枚ソウルに置く')&&has('あなたのソウルが10枚以上なら、そのターン中、このユニットのパワー+15000'))return [
      action('battleEnd',['V'],'greedonStand',[cost('soul',2),{op:'standRearSoulCost',count:4}])
    ];
    if(body==='【永】:このカードは「グリードン」を含むグレード3からのみライドできる。')return [
      rule('restriction',[],'greedonMaskRide')
    ];
    if(has('このユニットと別名の「グリードン」を含むカードを1枚除外する')&&has('山札を上から7枚見て、「デザイアデビル」を含むカードを1枚まで選び'))return [
      rule('main',['V'],'maskExclude',{once:true,steps:[
        {op:'maskExclude',name:'グリードン'},{op:'selectCards',sources:['deck'],look:7,filter:{nameIncludes:'デザイアデビル'},count:1,optional:true,to:'hand',reveal:true,shuffle:true}
      ]})
    ];
    if(has('あなたのソウルの「デザイアデビル」を含むカードが3枚以上なら')&&has('【スタンド】しているリアガードを3枚ソウルに置く'))return [
      rule('battleEnd',['V'],'greedonMaskStand',{once:true,condition:desire,steps:[{op:'standRearSoulCost',count:3},{op:'standSelf'},buff(5000)]})
    ];
    if(has('このターン2回目のバトルで、このカードと同名のあなたのリアガードがいないなら')&&has('このユニットはあなたのヴァンガードの能力でソウルに置けず'))return [
      rule('unitAttack',['soul'],'moushineCall',{attackTarget:{ownVanguard:true,name:'グリードン',minGrade:0},condition:{kind:'all',conditions:[{kind:'battleCount',amount:2,compare:'exact'},{kind:'noSameRear'}]}})
    ];
    if(has('あなたのメインフェイズにこのユニットが(R)に登場した時')&&has('このユニットと別名の「デザイアデビル」を含むユニットカードを1枚選び'))return [
      rule('enter',['R'],'araclayCall',{phaseOnly:'main',ownTurn:true,steps:[cost('energy',3),{op:'selectCards',sources:['soul'],filter:{type:'unit',otherName:true,nameIncludes:'デザイアデビル'},count:1,to:'call'}]})
    ];
    if(has('「グリードン」を含むグレード3以上のあなたのヴァンガードがアタックした時、そのターン中、そのユニットのパワー+5000'))return [
      rule('unitAttack',['R'],'araclayPower',{once:true,forced:true,attackTarget:{ownVanguard:true,name:'グリードン',minGrade:3},condition:{kind:'rearRow',row:'front'}})
    ];
    if(has('このユニットが「グリードン」を含むあなたのヴァンガードの能力で(R)からソウルに置かれた時'))return [
      rule('soulPlaced',['soul'],'fujoRetire',{forced:true,condition:{kind:'vanguardSoulSource',name:'グリードン'},steps:[{op:'removeRear',count:1,to:'drop',optional:true}]})
    ];
    if(has('「グリードン」を含むあなたのヴァンガードがアタックした時、【コスト】[このカードをバインドする]ことで、そのバトル中、相手は手札から(G)にコールする際、2枚以上'))return [
      action('unitAttack',['soul'],'fujoLimit',[{op:'sourceCost',to:'bind'}],{attackTarget:{ownVanguard:true,name:'グリードン',minGrade:0}})
    ];
    if(has('このカードはあなたのソウルの「デザイアデビル」を含むカードすべてと同名としても扱う'))return [
      rule('continuous',['deck'],'sarshalNames')
    ];
    if(has('あなたのソウルの「デザイアデビル」を含むカードが3枚以上なら、このユニットのパワー+5000/シールド+5000'))return [
      rule('continuous',['R','G'],'sarshalAura',{condition:desire,steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:5000}]})
    ];
    if(has('あなたのヴァンガードが「グリードン」か「デザイアデビル」を含むなら')&&has('「デザイアデビル」を含むユニットカードを1枚まで選び、公開して手札に加え'))return [
      rule('enter',['R'],'aqueenSearch',{condition:{kind:'any',conditions:[vg('グリードン',0),vg('デザイアデビル',0)]},steps:[
        cost('damage',1),{op:'selectCards',sources:['deck'],look:5,filter:{type:'unit',nameIncludes:'デザイアデビル'},count:1,to:'hand',reveal:true,optional:true,shuffle:true}
      ]})
    ];
    if(has('【ソウルブラスト】(1),このカードをバインドする')&&has('相手のリアガードを1枚選び、ソウルに置く')&&has('「グリードン」を含むグレード3以上なら'))return [
      action('main',['soul'],'aqueenSoul',[{op:'sourceCost',to:'bind'},cost('soul',1)],{condition:{kind:'all',conditions:[vg('グリードン'),{kind:'zoneCount',zone:'soul',amount:2,compare:'以上'}]}})
    ];
    if(has('龍樹マーカーのある(R)に登場した時か、ライドデッキからライドする際に捨てられた時')&&has('「マスク・オブ・ヒュドラグルム」を1枚まで選び'))return [
      ...['enter','rideDiscard'].map(event=>rule(event,[event==='enter'?'R':'drop'],'elemeSearch',{ownTurn:true,forced:true,
        ...(event==='enter'?{enterFrom:'hand',condition:{kind:'ownRyujuCircle'}}:{}),steps:[{op:'selectCards',sources:['deck'],look:7,filter:{otherName:true,any:[
          {type:'unit',nameIncludes:'龍樹'},{type:'unit',nameIncludes:'マスクス'},{name:'マスク・オブ・ヒュドラグルム'}
        ]},count:1,optional:true,to:'hand',reveal:true,shuffle:true}]
      }))
    ];
    if(has('「マスクス」を含むあなたのヴァンガードを1枚選び')&&has('次にそのユニットの能力のコストで除外するカードは1枚減る'))return [
      action('main',['drop'],'elemeDiscount',[{op:'sourceCost',to:'removed'}],{condition:vg('マスクス',0)})
    ];
    if(body==='【永】【(R)】:あなたの世界が真宵楽園なら、このユニットのパワー+5000。'||body==='【永】【(R)】:あなたの世界が真宵楽園なら、このユニットは『ブースト』を得て、パワー+5000。')return [
      rule('continuous',['R'],'paradisePower',{condition:paradise,steps:[
        {op:'continuousStats',turn:'both',stat:'パワー',amount:5000},
        ...(has('『ブースト』')?[{op:'grantKeyword',keyword:'ブースト',turn:'both'}]:[])
      ]})
    ];
    if(has('「ナナクリル」を含むグレード3にライドされた時')&&has('コールしなかったなら、1枚引く'))return [
      rule('ridden',['V'],'noctranCall',{forced:true,rideTo:{name:'ナナクリル',nameMode:'contains',grade:3,gradeMode:'exact'}})
    ];
    if(has('「楽園を訪れし者」を含むあなたのリアガードが3枚以上なら、あなたの世界は真宵楽園になり'))return [
      rule('continuous',['V'],'nanacrilWorld')
    ];
    if(has('山札を上から5枚見て、1枚まで選び、公開し、それがユニットカードなら')&&has('「楽園を訪れし者」を含むユニットをコールしたなら'))return [
      action('main',['V'],'nanacrilSearch',[cost('energy',3)],{once:true})
    ];
    if(body==='【自】【(V)】:このユニットがアタックした時、【コスト】[【カウンターブラスト】(1)]することで、あなたのリアガードを1枚選び、【スタンド】させる。')return [
      action('attack',['V'],'paradiseStand',[cost('damage',1)])
    ];
    if(has('「ナナクリル」を含むグレード3以上のあなたのヴァンガードの能力で【スタンド】していて')&&has('このユニットのクリティカルがトリガー効果以外の能力で増加していないなら'))return [
      rule('attack',['R'],'bernoaAttack',{forced:true})
    ];
    if(has('このカードが「楽園」を含むあなたのカードの能力で山札から公開されて手札に加えられた時'))return [
      action('revealedToHand',['hand'],'paradiseRevealDraw',[],{condition:{kind:'paradiseRevealSource'}})
    ];
    if(has('「花開け、此処は真なる宵の楽園」なら手札に加える')&&has('3枚ではなく7枚見る'))return [
      action('enter',['R'],'leavesSearch',[cost('damage',1)],{phaseOnly:'notBattle'})
    ];
    if(body==='【自】【(R)】:このユニットがアタックした時、あなたの世界が真宵楽園なら、【コスト】[【ソウルブラスト】(1)]することで、そのバトル中、このユニットのパワー+10000。')return [
      rule('attack',['R'],'leavesAttack',{condition:paradise,steps:[cost('soul',1),buff(10000,'battle')]})
    ];
    if(has('あなたのヴァンガードが「ナナクリル」を含むグレード3以上で、あなたの世界が真宵楽園なら')&&has('あなたの世界が真宵楽園でないなら、このユニットのシールド+5000'))return [
      rule('continuous',['R'],'wilsrenPower',{condition:{kind:'all',conditions:[vg('ナナクリル'),paradise]},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000}]}),
      rule('continuous',['G'],'wilsrenShield',{condition:{kind:'all',conditions:[vg('ナナクリル'),{kind:'notParadise'}]},steps:[{op:'continuousStats',turn:'both',stat:'シールド',amount:5000}]})
    ];
    if(body==='【自】【(R)】:あなたのターン終了時、あなたの世界が真宵楽園なら、【コスト】[このユニットをソウルに置く]ことで、1枚引く。')return [
      rule('turnEnd',['R'],'wilsrenDraw',{condition:paradise,steps:[{op:'selfCost',to:'soul'},{op:'draw',count:1}]})
    ];
    if(has('このカードと同名のあなたのリアガードがいないなら、このコストは【ソウルブラスト】(1)減る')&&has('「ナナクリル」を含むグレード3以上のあなたのヴァンガードが登場した時'))return [
      rule('vanguardEntered',['drop'],'fularsCall',{phaseOnly:'ride',ownTurn:true,condition:vg('ナナクリル')})
    ];
    if(has('このユニットがブーストした時、あなたの世界が真宵楽園なら')&&has('+5000したなら、そのターン終了時、このユニットを退却させる'))return [
      rule('boost',['R'],'fularsPower',{condition:paradise,forced:true})
    ];
    if(has('あなたのドロップから「花開け、此処は真なる宵の楽園」を1枚選び')&&has('プレイされてドロップに置く際、かわりに山札の下に置く'))return [
      action('main',['R'],'lettusOrder',[{op:'selfCost',to:'drop'}])
    ];
    if(has('このユニットと同じ縦列のあなたのユニットがカードの能力で【スタンド】した時')&&has('あなたの世界が真宵楽園なら、このユニットを【スタンド】させる'))return [
      rule('unitStood',['R'],'lettusStand',{condition:paradise,once:true,forced:true})
    ];
    if(body==='【永】【(R)】:あなたのターン中、あなたの後列にグレード1以下のリアガードが2枚以上なら、このユニットのパワー+5000。')return [
      rule('continuous',['R'],'diansaPower',{condition:{kind:'lowBackRow',min:2,maxGrade:1},steps:[{op:'continuousStats',turn:'あなた',stat:'パワー',amount:5000}]})
    ];
    if(has('「吹き抜ける風 コルフィ」からライドして登場した時')&&has('「夢咲き誇る楽団長 リアノーン・トロイメント」を1枚公開する'))return [
      rule('enter',['V'],'graciaToken',{rideFrom:'吹き抜ける風 コルフィ',steps:[{op:'revealRideCost',name:'夢咲き誇る楽団長 リアノーン・トロイメント'},plant()]})
    ];
    if(has('このユニットがブーストしたバトル中、あなたのヴァンガードが【ユニゾンドレス】状態なら、このユニットのパワー+5000'))return [
      rule('continuous',['R'],'graciaBoost',{condition:{kind:'all',conditions:[{kind:'unison'},{kind:'boosting'}]},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000}]})
    ];
    if(has('「リアノーン」を含むグレード3にライドされた時')&&has('そのユニットが元々持つ【自】能力のコストは【カウンターブラスト】(1)減る'))return [
      rule('ridden',['V'],'rectinaDiscount',{forced:true,rideTo:{name:'リアノーン',nameMode:'contains',grade:3,gradeMode:'exact'},steps:[{op:'stats',autoCbDiscount:1,duration:'turn'}]})
    ];
    if(body==='【永】【(R)】:あなたのヴァンガードが【ユニゾンドレス】状態なら、このユニットは『ブースト』を得て、後列からでもインターセプトできる。')return [
      rule('continuous',['R'],'rectinaAura',{condition:{kind:'unison'},steps:[{op:'grantKeyword',keyword:'ブースト',turn:'both'},{op:'rearInterceptPermission'}]})
    ];
    if(body==='【ユニゾンドレス】-【永】【(V)】:このユニットは【ユニゾンドレス】状態になる。')return [
      rule('continuous',['V'],'unisonState')
    ];
    if(has('「リアノーン」を含むあなたのリアガードすべてに『ブースト』を与え、グレード-2'))return [
      rule('continuous',['V'],'troymentRear')
    ];
    if(has('あなたの後列の、『ブースト』を持つユニットすべてを【スタンド】させ、このユニットをブーストする')&&has('相手のヴァンガードがグレード3以上なら'))return [
      rule('attack',['V'],'troymentBoost',{once:true,forced:true,condition:{kind:'unboosted'},steps:[
        {op:'troymentBoost'},{op:'if',condition:{kind:'multiBoostCount',min:3},steps:[cost('damage',1),cost('energy',2),
          {op:'stats',drive:1,duration:'turn'},{op:'atBattleEnd',steps:[{op:'troymentReprise'}]}
        ]}
      ]})
    ];
    if(body.startsWith('【ユニゾンドレス】-')&&has('このユニットと別名の「リアノーン」を含むユニットか【ユニゾンドレス】状態のユニットからライドして登場した時'))return [
      rule('enter',['V'],'vivaceUnison',{forced:true,condition:{kind:'unisonRide'},steps:[{op:'draw',count:1},{op:'stats',unison:true,duration:'fight'}]})
    ];
    if(has('【ユニゾンドレス】状態のこのユニットがブーストされないでアタックした時')&&has('このユニットをブーストする')&&has('あなたのユニットを3枚選び'))return [
      rule('attack',['V'],'vivaceBoost',{once:true,forced:true,condition:{kind:'all',conditions:[{kind:'unison'},{kind:'unboosted'}]},steps:[
        {op:'vivaceBoost'},{op:'if',condition:{kind:'multiBoostCount',min:3},steps:[{op:'atBattleEnd',steps:[cost('damage',1),{op:'vivaceReprise'}]}]}
      ]})
    ];
    if(has('あなたの手札から【ユニゾンドレス】能力を持つカードを1枚まで選び、公開する')&&has('プラント・トークンを1枚(R)にコール'))return [
      rule('enter',['R'],'morwaleReveal',{forced:true,steps:[{op:'unisonRevealGate',steps:[cost('damage',1),{op:'draw',count:1},{op:'optionalSteps',steps:[cost('soul',1),plant()]}]}]})
    ];
    if(has('あなたのヴァンガードが【ユニゾンドレス】状態で、相手のヴァンガードがグレード3以上なら')&&has('そのユニットのパワー分、増やす'))return [
      rule('attack',['R'],'morwalePower',{forced:true,condition:{kind:'all',conditions:[{kind:'unison'},{kind:'enemyGrade',min:3}]},steps:[{op:'borrowBackPower'}]})
    ];
    if(has('ライドデッキから「リアノーン」を含むグレード3を1枚選び')&&has('加えなかったなら、1枚引く'))return [
      rule('enter',['R'],'lagrasSearch',{forced:true,steps:[{op:'revealRideGate',name:'リアノーン',grade:3,min:3,steps:[
        cost('damage',1),{op:'selectCards',sources:['deck'],look:7,filter:{nameIncludes:'リアノーン'},count:1,optional:true,to:'hand',reveal:true,shuffle:true,ifNone:[{op:'draw',count:1}]}
      ]}]})
    ];
    if(has('あなたの後列にグレード1以下のリアガードが2枚以上なら')&&has('このユニットは『ブースト』を得て、パワー+5000/シールド+5000'))return [
      rule('continuous',['R','G'],'lagrasAura',{condition:{kind:'lowBackRow',min:2,maxGrade:1},steps:[
        {op:'grantKeyword',keyword:'ブースト',turn:'both'},{op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:5000}
      ]})
    ];
    if(has('他のリアガードを1枚退却させる]ことで、プラント・トークンを2枚まで(R)にコール'))return [
      action('enter',['R'],'rosariumToken',[{op:'retireOtherCost'}])
    ];
    if(has('「グランフィア」か「リアノーン」を含むあなたのヴァンガードがいて、相手のヴァンガードがグレード3以上なら')&&has('後列の他のリアガードを1枚選び'))return [
      rule('attack',['R'],'rosariumPower',{forced:true,condition:{kind:'all',conditions:[
        {kind:'any',conditions:[vg('グランフィア',0),vg('リアノーン',0)]},{kind:'enemyGrade',min:3}
      ]},steps:[{op:'borrowBackPower',other:true}]})
    ];
    if(has('「夢咲き誇る楽団長 リアノーン・トロイメント」なら')&&has('このカードをバインドする')&&has('【レガリスピース】を持たないノーマルオーダーを1枚選び'))return [
      action('main',['drop'],'mersticaChoice',[{op:'sourceCost',to:'bind'}],{condition:{kind:'ownExact',name:'夢咲き誇る楽団長 リアノーン・トロイメント'}})
    ];
    if(has('ソウルかドロップから、ライドデッキにしたカードを合計2枚ライドデッキに表で置く')&&has('(G)-そのバトル中、このユニットのシールド+15000')){
      const payment={op:'restoreRideCost',count:2};
      const effects=[
        ['(R)-【カウンターチャージ】',[{op:'cc',count:1}]],
        ['(R)-あなたの山札を上から5枚見て',[{op:'tolpazCall'}]],
        ['(R)-【ソウルチャージ】(2)',[{op:'sc',count:2},{op:'unitPower',amount:5000}]],
        ['(R)-あなたの、ソウルかドロップから、あなたのヴァンガードと同名',[{op:'olpirisRecover'}]]
      ].find(([marker])=>has(marker))?.[1];
      if(effects)return [
        rule('enter',['R'],'rideDeckCost',{steps:[payment,...effects]}),
        rule('guardianEnter',['G'],'rideDeckCost',{steps:[payment,{op:'stats',shield:15000,duration:'battle'}]})
      ];
    }
    if(has('「魔石竜 ジュエルニール “ラスター”」にライドされた時')&&has('それぞれ異なるグレードを2枚まで選び、ソウルに置き'))return [
      rule('ridden',['V'],'glintSoul',{forced:true,rideTo:{name:'魔石竜 ジュエルニール “ラスター”',nameMode:'exact',grade:null},steps:[
        {op:'selectCards',sources:['deck'],look:5,filter:{},to:'soul',count:2,distinctGrade:true,optional:true,shuffle:true}
      ]})
    ];
    if(body==='【自】【(V)】:あなたのライドフェイズ開始時、あなたのドロップから2枚選び、ソウルに置く。')return [
      rule('rideStart',['V'],'magnusSoul',{forced:true,steps:[{op:'selectCards',sources:['drop'],filter:{},to:'soul',count:2}]})
    ];
    if(has('あなたのバトルフェイズ開始時、あなたのソウルに「ドラジュエルド」を含むカードがあるなら')&&has('あなたの前列のユニットすべてのパワー+5000'))return [
      rule('battleStart',['V'],'magnusFront',{forced:true,condition:{kind:'zoneNameIncludes',zone:'soul',name:'ドラジュエルド'},steps:[{op:'allUnitPower',row:'front',amount:5000,duration:'turn'}]})
    ];
    if(has('それぞれ異なるグレードを【ソウルブラスト】(4)')&&has('パワーを0にし')&&has('「魔宝竜」を含むあなたのリアガード'))return [
      action('attack',['V'],'magnusZero',[{...cost('soul',4),distinctGrade:true}],{targetV:true})
    ];
    if((has('ライドデッキから「ドラジュエルド」を含むグレード3を1枚選び')||has('ライドデッキから「リアノーン」を含むグレード3を1枚選び'))&&has('このユニットのシールド+5000'))return [
      rule('guardianEnter',['G'],'revealGuard',{forced:true,steps:[{op:'revealRideGate',name:has('「ドラジュエルド」')?'ドラジュエルド':'リアノーン',grade:3,min:3,steps:[{op:'stats',shield:5000,duration:'battle'}]}]})
    ];
    if(has('あなたのヴァンガードが「ドラジュエルド」を含むグレード3以上なら、このカードは以下すべてを得る')&&has('このユニットのドライブを2にする'))return [
      rule('enter',['R'],'giordrarlCall',{forced:true,phaseOnly:'main',ownTurn:true,condition:vg('ドラジュエルド'),steps:[
        {op:'optionalSteps',steps:[{op:'sc',count:1}]},{op:'optionalSteps',steps:[cost('energy',3),{op:'selectCards',sources:['soul'],filter:{type:'unit',maxGrade:3,otherName:true},to:'call',count:1}]}
      ]}),
      rule('attack',['R'],'giordrarlDrive',{forced:true,once:true,targetMinGrade:3,condition:{kind:'all',conditions:[vg('ドラジュエルド'),{kind:'zoneCount',zone:'damage',amount:4,compare:'以上'}]},steps:[{op:'stats',driveBase:2,duration:'battle'}]})
    ];
    if(body==='【自】:あなたのターンにこのカードが手札から捨てられた時、あなたのドロップから1枚選び、ソウルに置いてよい。')return [
      rule('handDiscard',['drop'],'ravenaSoul',{ownTurn:true,forced:true,steps:[{op:'selectCards',sources:['drop'],filter:{},to:'soul',count:1,optional:true}]})
    ];
    if(has('グレード3以上にアタックした時、あなたのソウルにそれぞれ異なるグレードが4枚以上なら、そのターン中、このユニットのパワー+10000'))return [
      rule('attack',['R'],'jewelAttack',{once:true,forced:true,targetMinGrade:3,condition:{kind:'distinctSoulGrades',min:4},steps:[buff(10000)]})
    ];
    if(has('ヴァンガードの能力のコストで同時に【ソウルブラスト】(4)以上した時')&&has('【カウンターブラスト】(1)]することで、このユニットを【スタンド】させる'))return [
      rule('soulBlasted',['R'],'jewelStand',{condition:{kind:'vanguardSoulBlast',min:4,name:has('「ドラジュエルド」を含む')?'ドラジュエルド':null,enemyGrade:has('相手のヴァンガードがグレード3以上なら')?3:0},steps:[cost('damage',1),{op:'standSelf'}]})
    ];
    if(has('ヴァンガードの能力のコストで同時に【ソウルブラスト】(4)以上した時')&&has('このカードの効果で【スタンド】させた場合だけ使える'))return [
      rule('soulBlasted',['R'],'empusaStand',{condition:{kind:'all',conditions:[{kind:'vanguardSoulBlast',min:4},{kind:'rearRow',row:'front'},{kind:'noAbilityStand'}]}})
    ];
    if(has('あなたのメインフェイズにこのユニットが(R)に登場した時')&&has('「魔宝竜皇 ドラジュエルド・マグナス」なら')&&has('そのターン終了時、そのコールされたユニットをソウルに置く'))return [
      rule('enter',['R'],'corinnaCall',{phaseOnly:'main',ownTurn:true,forced:true,condition:{kind:'ownExact',name:'魔宝竜皇 ドラジュエルド・マグナス'}})
    ];
    if(has('あなたのヴァンガードが「魔宝竜皇 ドラジュエルド・マグナス」なら')&&has('あなたのソウルにそれと同じグレードがないなら、ソウルに置く'))return [
      rule('boost',['R'],'corinnaSoul',{forced:true,condition:{kind:'ownExact',name:'魔宝竜皇 ドラジュエルド・マグナス'}})
    ];
    if(has('「魔石竜」か「魔宝竜」を含む、あなたのヴァンガードが登場した時')&&has('「魔宝竜皇 ドラジュエルド・マグナス」を1枚公開する'))return [
      rule('vanguardEntered',['drop'],'preziaCall',{condition:{kind:'all',conditions:[{kind:'any',conditions:[vg('魔石竜',0),vg('魔宝竜',0)]},{kind:'noSameRear'}]}})
    ];
    if(has('「魔石竜」か「魔宝竜」を含む、リアガードを1枚と、このユニットをソウルに置く')&&has('ことで、1枚引く'))return [
      rule('boostEnd',['R'],'preziaDraw')
    ];
    if(has('「樹角獣」を含むグレード2にライドされた時')&&has('グレード2以下のノーマルユニットを1枚まで選び')&&has('残りを山札の下に望む順で置く'))return [
      rule('ridden',['V'],'magnoliaCalis',{forced:true,rideTo:{name:'樹角獣',nameMode:'contains',grade:2,gradeMode:'exact'}})
    ];
    if(has('あなたのリアガードすべては後列からでもインターセプトでき、パワー+5000')&&has('このユニットのドライブ+1'))return [
      rule('continuous',['V'],'patriarchAura')
    ];
    if(has('あなたのリアガードを相手のヴァンガードのグレードと同じ枚数まで選び')&&has('このユニットは後列からでもアタックできる'))return [
      action('main',['V'],'patriarchRear',[cost('damage',1)],{once:true})
    ];
    if(has('あなたのヴァンガードが「樹角獣」を含むなら')&&has('「厄災の樹角獣王 マグノリア・マスクス」なら')&&has('「龍樹」を含む、グレード3以下を1枚選び'))return [
      action('enter',['R'],'lillicoiCall',[cost('energy',3)],{phaseOnly:'notBattle',condition:vg('樹角獣',0)})
    ];
    if(has('「樹角獣」を含むあなたのユニットがアタックされた時')&&has('アタックされているユニットを1枚選び、そのバトル中、パワー+10000'))return [
      rule('attacked',['R'],'lillicoiGuard',{condition:{kind:'attackedAllyName',name:'樹角獣'},steps:[{op:'selfCost',to:'drop'},{op:'guardTargetPower',amount:10000}]})
    ];
    if(has('あなたのライドフェイズにこのカードが手札から捨てられた時')&&has('「リアノーン」か「マグノリア」を含むグレード3')&&has('【ソウルブラスト】(1)か【エネルギーブラスト】(3)'))return [
      rule('handDiscard',['drop'],'sanceriteDraw',{phaseOnly:'ride',ownTurn:true,forced:true,steps:[
        {op:'revealRideGate',names:['リアノーン','マグノリア'],grade:3,min:3,steps:[{op:'chooseCost',options:[cost('soul',1),cost('energy',3)]},{op:'draw',count:1}]}
      ]})
    ];
    if(has('このカードを山札の下に置く]ことで、あなたのリアガードを1枚選び')&&has('元々のパワーは15000になる')&&has('15000ではなく20000'))return [
      action('main',['drop'],'sanceriteBase',[{op:'sourceCost',to:'bottom'}],{condition:{kind:'all',conditions:[magnoliaOrLianorn,{kind:'enemyGrade',min:3}]}})
    ];
    if(has('グレード2以上のあなたのユニット2枚につき、そのバトル中、このユニットのパワー+5000')&&has('このユニットをバインドする'))return [
      rule('attack',['R'],'alpinPower',{targetV:true,condition:vg('マグノリア',0),forced:true})
    ];
    if(has('あなたの他のリアガードを1枚選び、そのターン中、このユニットのパワーを与える')&&has('【後列の(R)】'))return [
      action('attack',['R'],'gynoslaPower',[cost('damage',1)],{condition:{kind:'rearRow',row:'back'}})
    ];
    if(has('「マグノリア」を含むグレード3以上のあなたのヴァンガードが登場した時')&&has('そのユニットが元々持つ【起】能力のコストは【カウンターブラスト】(1)減る'))return [
      rule('vanguardEntered',['drop'],'komadretChoice',{forced:true,condition:vg('マグノリア')})
    ];
    if(has('「樹角獣」を含むあなたのユニットと同じ枚数見て')&&has('その捨てられたカードを手札に加える'))return [
      rule('enter',['R'],'malgorSearch',{condition:vg('樹角獣',0),forced:true}),
      action('attack',['R'],'malgorPower',[cost('soul',1),buff(5000)],{condition:vg('マグノリア')})
    ];
    if(has('山札か手札から(R)に登場した時')&&has('「樹角獣」を含むあなたのヴァンガード')&&has('「マグノリア」を含むカードを1枚まで選び'))return [
      ...['hand','deck'].map(enterFrom=>rule('enter',['R'],'serolSearch',{enterFrom,condition:vg('樹角獣',0),steps:[
        cost('soul',1),{op:'selectCards',sources:['deck'],look:5,filter:{nameIncludes:'マグノリア'},count:1,optional:true,to:'hand',shuffle:true,reveal:true}
      ]}))
    ];
    if(has('「マグノリア」を含むグレード3のあなたのヴァンガードがいるなら、あなたのペルソナライドはあなたの後列のユニットのパワーも増加させる'))return [
      rule('continuous',['R'],'serolPersona')
    ];
    if(has('あなたのヴァンガードが「マグノリア」を含むグレード3以上なら')&&has('【エネルギーブラスト】(3)')&&has('このユニットを【スタンド】させ、そのターン中、このユニットはアタックできない'))return [
      action('battleEnd',['R'],'mayarassyStand',[cost('energy',3)],{condition:vg('マグノリア')})
    ];
    if(/^【オーバードレス】[-–—―]「トリクスタ」(?:\(|$)/u.test(body))return [
      rule('restriction',[],'overDressTrickstar')
    ];
    if(has('【オーバードレス】したなら、あなたのドロップから')&&has('【オーバードレス】能力を持つカードすべてをこのユニットのドレス元として置く'))return [
      rule('enter',['R'],'espeCollect',{enterFrom:'overDress',forced:true})
    ];
    if(has('あなたのヴァンガードがアタックした時')&&has('このユニットのドレス元1枚につき、そのターン中、このユニットのパワー+5000'))return [
      action('unitAttack',['R'],'espeStand',[cost('soul',1)],{once:true,attackTarget:{ownVanguard:true,minGrade:0}})
    ];
    if(has('あなたのドロップから【オーバードレス】能力を持つカードを1枚まで選び、手札に加える')&&has('あなたのヴァンガードがグレード4なら、さらに【カウンターチャージ】'))return [
      rule('enter',['R'],'retsujiRecover',{steps:[cost('damage',1),
        {op:'selectCards',sources:['drop'],filter:{overDress:true},count:1,optional:true,to:'hand'},
        {op:'if',condition:{kind:'ownGrade',amount:4,compare:'exact'},steps:[{op:'cc',count:1}]}
      ]})
    ];
    if(has('【オーバードレス】状態か【クロスオーバードレス】状態のあなたのユニットを1枚選び、そのターン中、パワー+5000'))return [
      rule('boost',['R'],'alprulBoost',{once:true,forced:true})
    ];
    if(has('あなたのメインフェイズに相手のリアガードが退却した時')&&has('グレード1以下のユニットカードを1枚まで選び'))return [
      action('rearRetired',['R'],'baticalCall',[cost('soul',1)],{phaseOnly:'main',ownTurn:true,once:true})
    ];
    if(body==='【永】【山札】:あなたが山札からユニットカードを探すか選ぶ際、このカードを探すか選んでよい。')return [
      rule('continuous',['deck'],'deckUnitCandidate')
    ];
    if(body==='【永】:このカードが山札から(R)にコールされる際、ドロップに置くかわりに手札に加える。')return [
      rule('restriction',[],'deckCallToHand')
    ];
    if(has('あなたのバインドゾーンのノーマルオーダー1種類につき、そのターン中、パワー+5000')&&has('「ゾルガ」を含み【ディヴァインスキル】を持つあなたのヴァンガードがアタックした時'))return [
      action('unitAttack',['hand','drop'],'zolgaScavenger',[cost('damage',1)],{
        attackTarget:{ownVanguard:true,name:'ゾルガ',minGrade:0},condition:{kind:'all',conditions:[{kind:'ownNamedDivine',name:'ゾルガ'},{kind:'noSameRear'}]}
      })
    ];
    if(has('このユニットをバインドする]ことで、あなたのバインドゾーンから【レガリスピース】を持たないノーマルオーダーを1枚選び'))return [
      action('battleEnd',['R'],'zolgaScavengerOrder',[cost('damage',1),{op:'selfCost',to:'bind'}],{targetV:true})
    ];
    if(has('「リシアフェール」を含むグレード3以上のあなたのヴァンガードの能力で(R)からソウルに置かれた時')&&has('2枚以上同時にコールしない限りコールできない'))return [
      action('soulPlaced',['soul'],'larchikaGuard',[cost('damage',1),{op:'draw',count:1}],{condition:{kind:'vanguardSoulSource',name:'リシアフェール',min:3}})
    ];
    if(has('あなたのヴァンガードが「リシアフェール」を含むグレード3以上なら、このカードは以下すべてを得る')&&has('守護者を持たないあなたのリアガードを1枚まで選び'))return [
      rule('main',['R'],'sviaRest',{condition:vg('リシアフェール')}),
      rule('soulPlaced',['soul'],'sviaReturn',{forced:true,condition:{kind:'all',conditions:[vg('リシアフェール'),{kind:'vanguardSoulSource'}]}})
    ];
    if(has('あなたの他のリアガードが手札に戻された時')&&has('グレード3以上の〈マーメイド〉なら'))return [
      rule('rearReturned',['R'],'elphemereBuff',{ownTurn:true,once:true,forced:true,condition:{kind:'all',conditions:[{kind:'ownGrade',amount:3,compare:'以上'},{kind:'ownVanguardRace',race:'マーメイド'}]},steps:[{op:'unitPower',amount:5000}]})
    ];
    if(has('このユニットが(R)から手札に戻された時')&&has('手札からこのカードと別名のカードを1枚ソウルに置く'))return [
      rule('returnedToHand',['hand'],'elphemereDraw',{condition:vg('クリスレイン'),steps:[{op:'cost',zone:'hand',count:1,to:'soul',otherName:true},{op:'draw',count:1}]})
    ];
    if(has('アタックかブーストした時、相手のヴァンガードがグレード3以上で')&&has('このターンにあなたのユニットが4枚以上登場しているなら'))return [
      ...['attack','boost'].map(event=>rule(event,['R'],'beltinePower',{forced:true,condition:{kind:'all',conditions:[{kind:'enemyGrade',min:3},{kind:'turnEntries',min:4}]},steps:[buff(10000,'battle')]}))
    ];
    if(has('ライドデッキから「リィエル」を含むグレード3を1枚選び')&&has('表のダメージゾーンから「因果歪曲・断罪」'))return [
      rule('enter',['R'],'tickDown',{enterFrom:'hand',forced:true,steps:[{op:'revealRideGate',name:'リィエル',grade:3,min:3,steps:[cost('energy',3),{op:'tickDown'}]}]})
    ];
    if(has('「リィエル」を含むグレード3以上のヴァンガードをブーストしたバトル終了時')&&has('時刻印ゲージが4枚以上なら'))return [
      rule('boostEnd',['R'],'tickDownCharge',{boostRestricted:{vanguard:true,name:'リィエル',min:3},condition:{kind:'gauge',min:4},steps:[{op:'selfCost',to:'soul'},{op:'cc',count:1}]})
    ];
    if(has('あなたの、ドロップか表のダメージゾーンから、【レガリスピース】を持たないグレード3のノーマルオーダーを1枚まで選び')&&has('ダメージゾーンから加えたなら'))return [
      action('enter',['R'],'patienceOrder',[cost('energy',2)],{condition:vg('リィエル')})
    ];
    if(body==='【永】【山札】:このカードのグレード+1。')return [
      rule('continuous',['deck'],'deckGrade',{steps:[{op:'deckGrade',amount:1}]})
    ];
    if(body==='【永】【(G)】:あなたの時刻印ゲージがあるなら、このユニットのシールド+5000。')return [
      rule('continuous',['G'],'gaugeShield',{condition:{kind:'gauge',min:1},steps:[{op:'continuousStats',stat:'シールド',amount:5000,turn:'both'}]})
    ];
    if(body==='【自】:このユニットが(R)に登場した時、あなたの時刻印ゲージがあるなら、【コスト】[【カウンターブラスト】(1)]することで、1枚引き、【ソウルチャージ】(1)。')return [
      rule('enter',['R'],'gaugeDraw',{condition:{kind:'gauge',min:1},steps:[cost('damage',1),{op:'draw',count:1},{op:'sc',count:1}]})
    ];
    if(has('あなたのドロップから1枚まで選び、ソウルに置き、相手のヴァンガードがグレード3以上なら、そのターン中、このユニットのパワー+5000'))return [
      rule('attack',['R'],'gaugeSoul',{once:true,targetV:true,forced:true,steps:[
        {op:'selectCards',sources:['drop'],filter:{},to:'soul',count:1,optional:true},
        {op:'if',condition:{kind:'enemyGrade',min:3},steps:[buff(5000)]}
      ]})
    ];
    if(has('ライドフェイズにグレード3以上のあなたのヴァンガードが登場した時')&&has('あなたの(R)に「ピンクモスガール メープル」がいないなら'))return [
      rule('vanguardEntered',['drop'],'mapleCall',{phaseOnly:'ride',condition:{kind:'all',conditions:[{kind:'ownGrade',amount:3,compare:'以上'},{kind:'persona'},{kind:'noSameRear'}]},steps:[
        {op:'callRiddenSelf'},{op:'stats',power:5000,duration:'turn'}
      ]})
    ];
    if(body==='【煌求者】-テグリア(あなたのヴァンガードが「テグリア」を含む【煌求者】なら有効)')return [
      rule('restriction',[],'mapleGlitter')
    ];
    if(body==='【自】【後列の(R)】:このユニットと同じ縦列のあなたのユニットが【スタンド】した時、このユニットを【スタンド】してよい。そうしたら、そのターン終了時、このユニットを退却させる。')return [
      rule('unitStood',['R'],'mapleStand',{condition:{kind:'namedVanguardKeyword',name:'テグリア',keyword:'煌求者'}})
    ];
    if(has('あなたのヴァンガードが「クリスレイン」を含むグレード3以上なら、そのターン中、このユニットのパワー+5000')&&has('山札を上から1枚見て、(R)にコールするか、捨てる'))return [
      rule('enter',['R'],'prannelCall',{condition:vg('クリスレイン'),forced:true,steps:[buff(5000),{op:'optionalSteps',steps:[cost('soul',1),{op:'prannelCall'}]}]})
    ];
    if(/^【レガリスピース】\([^)]*\)$/u.test(body))return [rule('deckRule',[],'regalisLimit')];
    if(body==='【永】:このカードの【自】能力は、このファイト中にあなたが【レガリスピース】能力を解決していても解決できる。')return [rule('restriction',[],'regalisAutoExempt')];
    if(has('あなたのユニットがアタックされた時')&&has('ドロップからこのカードを除外する')&&has('そのユニットのグレード1につき、そのバトル中、パワー+5000'))return [
      action('attacked',['drop'],'twincastGuard',[{op:'sourceCost',to:'removed'}])
    ];
    if(has('山札から「暗黒街の遊技」を1枚まで探し、オーダーゾーンに置き'))return [rule('enter',['R'],'placeOrder',{steps:[cost('soul',1),{op:'placeOrder',sources:['deck'],name:'暗黒街の遊技',count:1,optional:true}]})];
    if(body==='【永】【(R)】:このターンにこのユニットがあなたのオーダーゾーンの「暗黒街の遊技」の能力で選ばれているなら、このユニットのパワー+5000。')return [rule('continuous',['R'],'darkGamesPower')];
    if(body==='【自】【オーダーゾーン】:あなたのバトルフェイズ開始時、あなたの後列のリアガードを1枚選び、そのターン中、『ブースト』を与える。')return [rule('battleStart',['order'],'darkGamesBoost',{forced:true})];
    if(has('このユニットがブーストした時、あなたのヴァンガードが「ブラグドマイヤー」')&&has('あなたのドロップから1枚選び、ソウルに置いてよい'))return [
      rule('boost',['R'],'selectCards',{condition:vg('ブラグドマイヤー'),steps:[{op:'selectCards',sources:['drop'],filter:{},to:'soul',count:1,optional:true}]})
    ];
    if(has('このコストは『【エネルギーブラスト】(3)』でも払える')&&has('ライドデッキから「ヴァルガ」を含むグレード3を1枚選び')&&has('山札を上から5枚見て'))return [
      rule('enter',['R'],'yamiHyouri',{phaseOnly:'notBattle',forced:true})
    ];
    if(body==='【自】【(R)】:このユニットがアタックした時、あなたのヴァンガードが「ヴァルガ」を含むグレード3以上なら、そのバトル中、パワー+5000。さらに【ソウルチャージ】(1)してよい。')return [
      rule('attack',['R'],'rockEdge',{condition:vg('ヴァルガ'),forced:true,steps:[buff(5000,'battle'),{op:'optionalSteps',steps:[{op:'sc',count:1}]}]})
    ];
    if(body==='【永】【(R)】:あなたのターン中、あなたのヴァンガードが「オールデン」を含むグレード3以上なら、このユニットは『ブースト』を得て、パワー+5000。')return [
      rule('continuous',['R'],'avalAura',{condition:vg('オールデン'),steps:[{op:'grantKeyword',keyword:'ブースト',turn:'あなた'},{op:'continuousStats',stat:'パワー',amount:5000,turn:'あなた'}]})
    ];
    if(has('アタックかブーストしたバトル終了時、あなたのライドデッキから「オールデン」')&&has('【レガリスピース】を持たないグレード3を1枚まで選び'))return [
      ...['battleEnd','boostEnd'].map(event=>rule(event,['R'],'avalSearch',{forced:true,steps:[{op:'revealRideGate',name:'オールデン',grade:3,min:3,steps:[
        {op:'selfCost',to:'soul'},{op:'selectCards',sources:['deck'],look:5,filter:{grade:3,noRegalis:true},count:1,optional:true,to:'hand',reveal:true,shuffle:true}
      ]}]}))
    ];
    if(has('あなたのヴァンガードが、「バスティオン」か「オールデン」を含む、グレード3以上なら、このユニットは『ブースト』を得る'))return [
      rule('continuous',['R'],'iltideBoost',{condition:{kind:'any',conditions:[vg('バスティオン'),vg('オールデン')]},steps:[{op:'grantKeyword',keyword:'ブースト',turn:'both'}]})
    ];
    if(has('あなたの他のユニットが(R)に登場した時かこのユニットと同じ縦列のあなたのユニットが【スタンド】した時')&&has('そのターン終了時、このユニットをソウルに置く'))return [
      ...['unitEntered','unitStood'].map(event=>rule(event,['R'],'iltideStand',{once:true,phaseOnly:'battle',ownTurn:true,condition:{kind:'any',conditions:[vg('バスティオン'),vg('オールデン')]}}))
    ];
    if(has('あなたのライドデッキから、「バスティオン」か「オールデン」を含む、グレード3を1枚選び、公開してよい')&&has('シールド+5000'))return [
      rule('guardianEnter',['G'],'iltideGuard',{forced:true,steps:[{op:'revealRideGate',names:['バスティオン','オールデン'],grade:3,min:3,steps:[{op:'stats',shield:5000,duration:'battle'}]}]})
    ];
    if(has('このユニットが、(R)に登場した時か(G)に置かれた時、あなたのヴァンガードが「アルグリーヴラ」')&&has('パワー+5000/シールド+5000'))return [
      rule('enter',['R'],'stats',{condition:vg('アルグリーヴラ'),forced:true,steps:[buff(5000)]}),
      rule('guardianEnter',['G'],'stats',{condition:vg('アルグリーヴラ'),forced:true,steps:[{op:'stats',shield:5000,duration:'battle'}]})
    ];
    if(has('アルグリーヴラ」を含むグレード3以上のあなたのヴァンガードの能力で選ばれた時')&&has('そのユニットはインターセプトできず、このユニットのパワー+5000'))return [
      rule('algrSelected',['R'],'vasgoIntercept',{condition:{kind:'overchargeSelected'},forced:true})
    ];
    if(body.startsWith('過充填')&&has('あなたの前列の過充填能力を持つリアガードを1枚選び')&&has('あなたのリアガードがカードの能力で【スタンド】していないなら'))return [
      action('unitAttack',['R'],'foierStand',[{op:'selfCost',to:'soul'}],{
        attackTarget:{ownVanguard:true,minGrade:0},targetMinGrade:3,condition:{kind:'all',conditions:[{kind:'overchargeSelected'},{kind:'noRearAbilityStand'}]}
      })
    ];
    if(has('あなたのオーダーゾーンに「SYSTEM CODE:X-ceed」があるなら、このカードは以下すべてを得る'))return [
      rule('enter',['R'],'villardDraw',{condition:{kind:'all',conditions:[{kind:'hasOrder',name:'SYSTEM CODE:X-ceed'},{kind:'gauge',min:2}]},steps:[cost('soul',2),{op:'draw',count:1}]}),
      rule('battleEnd',['R'],'villardStand',{targetMinGrade:3,condition:{kind:'all',conditions:[{kind:'hasOrder',name:'SYSTEM CODE:X-ceed'},{kind:'firstUnboostedBattle'}]},steps:[cost('damage',1),{op:'standSelf'}]})
    ];
    if(has('あなたの自己改修ゲージが4枚以上なら、このコストは【エネルギーブラスト】(2)減る')&&has('このユニットを退却させる]ことで、1枚引く'))return [
      action('boostEnd',['R'],'wolffrontDraw',[],{condition:{kind:'hasOrder',name:'SYSTEM CODE:X-ceed'}})
    ];
    if(has('あなたのヴァンガードが元々持つ【起】能力で自己改修ゲージとして置かれた時')&&has('同名のあなたの他の自己改修ゲージが2枚以上なら'))return [
      rule('gaugePlaced',['gauge'],'wolffrontPower',{forced:true})
    ];
    if(has('あなたの自己改修ゲージがあるなら')&&has('このユニットと別名の、あなたのヴァンガードのグレード以下を1枚まで選び'))return [
      rule('enter',['R'],'headwayCall',{condition:{kind:'gauge',min:1},steps:[
        cost('energy',3),{op:'selectCards',sources:['deck'],look:5,filter:{type:'unit',ownGrade:true,otherName:true},count:1,optional:true,to:'call',shuffle:true}
      ]})
    ];
    if(has('このコストは『「無限の宿命者 レヴィドラス」を【ソウルブラスト】(1)』でも払える')&&has('このユニットと別名の、あなたのヴァンガードのグレード以下を1枚選び'))return [
      rule('enter',['R'],'malramCall',{phaseOnly:'notBattle',forced:true})
    ];
    if(has('このユニットは後列からでもインターセプトでき')&&has('このユニットと同じ縦列にあなたの無限鱗粉マーカーがあるなら、さらにパワー+5000'))return [
      rule('continuous',['R'],'malramIntercept',{steps:[{op:'grantKeyword',keyword:'インターセプト',rearIntercept:true,turn:'both'}]}),
      rule('continuous',['R'],'malramPower',{condition:{kind:'infiniteColumn'},steps:[{op:'continuousStats',stat:'パワー',amount:5000,turn:'both'}]})
    ];
    if(has('このユニットをユニットのいない後列の(R)に移動させる')&&has('あなたの無限鱗粉マーカーがある(R)に移動させたなら'))return [
      action('boostEnd',['R'],'squirrelMove',[cost('soul',1)],{once:true})
    ];
    if(body==='【永】【(R)】:あなたのターン中、このユニットと同名のあなたのバインドゾーンがあるなら、このユニットのパワー+10000。')return [
      rule('continuous',['R'],'kikiruPower',{condition:{kind:'sameNameZone',zone:'bind',source:'self'},steps:[{op:'continuousStats',stat:'パワー',amount:10000,turn:'あなた'}]})
    ];
    if(has('ライドデッキから「ドラコニス」を含むグレード3を1枚公開する')&&has('このユニットを退却させるかソウルに置く'))return [
      rule('battleEnd',['R'],'kikiruEnd',{forced:true,targetV:true,condition:{kind:'noOtherSameRear'}})
    ];
    if(has('このユニットが「リィエル」を含むグレード3以上のヴァンガードをブーストした時')&&has('あなたのユニットいずれかと同名のカードを1枚まで選び、山札の下に置き'))return [
      rule('boost',['R'],'yuyuriaBoost',{forced:true,boostRestricted:{vanguard:true,name:'リィエル',min:3},steps:[buff(2000,'battle'),{op:'optionalSteps',steps:[cost('soul',1),{op:'yuyuriaRecycle'},{op:'unitPower',amount:5000}]}]})
    ];
    if(has('抜錨能力を持つあなたのリアガードを、このコストで【ソウルブラスト】されたカードと同じ枚数選び、抜錨させる'))return [rule('battleStart',['V'],'verstraAnchor')];
    if(body.startsWith('抜錨')&&has('このユニットと同じ縦列のあなたのユニットすべてのパワー+5000'))return [rule('anchor',['R'],'anchorColumn',{forced:true})];
    if(body.startsWith('抜錨')&&has('相手のヴァンガードを1枚選び、そのターン中、パワー-5000'))return [rule('anchor',['R'],'anchorEnemyPower',{forced:true})];
    if(body.startsWith('抜錨')&&has('手札から(G)にコールする際、2枚以上同時にコールしない限りコールできない'))return [rule('anchor',['R'],'anchorGuard',{forced:true})];
    if(body.startsWith('抜錨')&&has('このユニットがアタックする際、相手の前列のユニットすべてとバトルする'))return [action('anchor',['R'],'anchorMulti',[cost('damage',1)])];
    if(body.startsWith('抜錨')&&has('トリプルドライブ』を与え、このユニットのパワー+5000'))return [rule('anchor',['R'],'anchorTriple',{forced:true})];
    if(has('あなたのオーダーゾーンから「月の門」を1枚選び')&&has('それが元々持つ【起】能力を1つ選び、コストを払わずに発動させる'))return [action('main',['V'],'vaizGate',[cost('soul',2)],{once:true})];
    if(has('あなたのオーダーゾーンから「幻真獣」を含むユニットカードを2枚まで選び')&&has('それぞれ同じ縦列の(R)にコール'))return [action('attack',['V'],'vaizCall',[cost('damage',1)])];
    if(has('「幻真獣」を含むあなたのユニットが(G)に置かれた時')&&has('ドロップから「幻真獣」を含むカードを1枚山札の下に置く'))return [rule('guardianPlaced',['V'],'vaizGuardian')];
    if(has('「月の従者 フレネル」からライドして登場した時')&&has('その公開された中から1枚まで選び、手札に加え、公開された残りをオーダーゾーンに置き'))return [rule('enter',['V'],'lamsdenSearch',{rideFrom:'月の従者 フレネル',forced:true})];
    if(has('「月の使者 レプソルト」からライドして登場した時')&&has('ライドデッキから「ヴェイズルーグ」を含むグレード3を1枚公開する'))return [rule('enter',['V'],'frenelGate',{rideFrom:'月の使者 レプソルト'})];
    if(has('あなたのヴァンガードが「ヴェイズルーグ」を含むグレード3以上なら')&&has('相手のヴァンガードと、選んだ(R)のユニットすべてとバトルする'))return [rule('enter',['R'],'roztonirMulti',{condition:{kind:'ownVanguard',name:'ヴェイズルーグ',min:3},forced:true})];
    if(body==='【永】:「烏輪の幻真獣 レヴノローグ」はデッキに16枚まで入れられる。')return [rule('deckRule',[],'copyLimit16')];
    if(has('あなたの山札を上から7枚見て、「幻真獣」を含む、あなたのヴァンガードのグレード以下のユニットカードを1枚まで選び')&&has('選んだ残りをオーダーゾーンに置き'))return [rule('main',['order'],'moonGate',{steps:[cost('energy',3),{op:'restOrder'},{op:'moonGate'}]})];
    if(has('あなたのバトルフェイズにこのユニットが(R)に登場した時')&&has('相手のカードの効果で選べず、後列からでもアタックできる'))return [action('enter',['R'],'garsProtection',[cost('damage',1)],{phaseOnly:'battle',condition:{kind:'ownVanguard',name:'ヴェイズルーグ',min:3}})];
    if(has('ライドデッキから「ヴェイズルーグ」を含むグレード3を1枚選び、公開してよい')&&has('月天儀カードを1枚まで選び')&&has('ペルソナライドしているなら'))return [rule('enter',['R'],'helgSearch',{phaseOnly:'notBattle'})];
    if(body==='【永】:このカードは、ライドできず、(R)にコールできない。')return [rule('restriction',[],'angboldRestriction')];
    if(has('あなたのオーダーゾーンに「月の門」があるなら')&&has('このカードと別名の「幻真獣」を含むカードを1枚選び、手札に加える'))return [action('main',['hand'],'angboldExchange',[cost('soul',1)],{condition:{kind:'hasOrder',name:'月の門'}})];
    if(has('このバトルで「幻真獣」を含むあなたのユニットが山札に置かれていないなら')&&has('このカードの【永】能力を無効にする'))return [rule('attack',['order'],'angboldUnlock')];
    if(body==='【自】【(R)】:あなたの他のユニットがアタックされた時、【コスト】[このユニットを退却させる]ことで、そのバトル中、そのユニットのパワー+10000。')return [
      rule('attacked',['R'],'protectOtherAttackedUnit',{condition:{kind:'otherAttackedUnit'},steps:[{op:'retireSelfCost'},{op:'guardTargetPower',amount:10000}]})
    ];
    const retireOnEnd=/^【自】【\(R\)】:(各|相手の)ターン終了時、このユニットを退却させる。\(この効果は強制\)$/u.exec(body);
    if(retireOnEnd)return (retireOnEnd[1]==='各'?['turnEnd','turnEndOther']:['turnEndOther']).map(event=>rule(event,['R'],'retireSelf',{forced:true}));
    if(has('ノーマルオーダーをプレイする際')&&has('ドロップから別名のノーマルオーダーを1枚バインドし、魔合成できる'))return [rule('continuous',['V'],'fusionDropDistinct')];
    if(has('ノーマルオーダーをプレイする際')&&has('ドロップからノーマルオーダーを1枚バインドし、魔合成できる'))return [rule('continuous',['V'],'fusionDropAny')];
    if(has('ノーマルオーダーをプレイする際')&&has('バインドゾーンから別名のノーマルオーダーを1枚選び、魔合成できる'))return [rule('continuous',['V'],'fusionBind')];
    if(has('2枚引き、あなたの手札からオーダーカードを1枚まで選び、捨て、捨てないなら'))return [rule('main',['V'],'grudgeDraw',{once:true,steps:[cost('soul',1),{op:'draw',count:2},{op:'grudgeDiscard'}]})];
    if(has('次にオーダーを魔合成してプレイする際、そのコストの【ソウルブラスト】すべてを払わなくてよい'))return [action('main',['R'],'fusionWaiveSoul',[{op:'selfCost',to:'drop'}])];
    if(has('このユニットがブーストしたアタックがヴァンガードにヒットした時')&&has('ドロップからオーダーカードを1枚バインドする'))return [action('boostHit',['R'],'seabreezeRecover',[],{targetV:true})];
    if(has('あなたがノーマルオーダーをプレイした時、このカードを(R)にコールしてよい')&&has('魔合成したなら、1つではなくすべて行う'))return [rule('orderUsed',['drop'],'wanderingDragon')];
    if(body==='【永】:このカードは「ゾルガ」を含むグレード3からのみライドできる。')return [rule('restriction',[],'maskRideRestrict')];
    if(has('このターンにあなたが魔合成しているなら、あなたの前列のユニットすべてのパワー+10000'))return [rule('continuous',['V'],'maskFusionAura')];
    if(has('このユニットと別名の「ゾルガ」を含むカードを1枚除外する')&&has('ユニットカードなら(R)にコールし、ノーマルオーダーなら手札に加える'))return [rule('main',['V'],'maskRecover',{once:true})];
    if(has('龍樹マーカーのないあなたの(R)を1つ選び、龍樹マーカーを1つ置く')&&has('「マスク・オブ・ヒュドラグルム」を1枚まで探し'))return [action('enter',['R'],'depthMarker',[cost('damage',1),cost('soul',1)])];
    if (has('ライドデッキにした福音カードの合計1種類につき、このユニットのグレード+1/パワー+2000')) {
      return [rule('continuous',['V'],'zephiGospelGrowth')];
    }
    if (has('あなたのメインフェイズ開始時') && has('あなたのライドデッキから福音カードを1枚まで選び、ソウルに置く')
      && has('「降誕の龍樹 ゼフィロギィラ」を1枚まで探し')) {
      return [rule('mainStart',['V'],'zephiGospelRide',{forced:true})];
    }
    if (has('「グリフォギィラ」としても扱い') && has('「ゼフィロギィラ」を含まないカードにライドできない')) {
      return [rule('restriction',['V'],'zephiRideRestriction')];
    }
    if (has('あなたの龍樹マーカーのある(R)1つにつき、【エネルギーチャージ】(1)') && has('5つ以上なら、そのターン中、このユニットのドライブ+1')) {
      const filter={any:[{nameIncludes:'龍樹'},{name:'マスク・オブ・ヒュドラグルム'}]};
      return [action('main',['V'],'zephiMarkerCharge',[{op:'bindCost',sources:['hand','drop'],filter,min:1,max:1}],{once:true})];
    }
    if (has('あなたの(R)の龍樹マーカー1つにつき、このユニットのパワー+5000') && has('3つ以上なら、このユニットのクリティカル+1')) {
      return [rule('continuous',['V'],'griphoMarkerPower')];
    }
    if (body.startsWith('【起】【(R)】:【コスト】[【カウンターブラスト】(1),このユニットをバインドする]')
      && has('龍樹マーカーを1つ置く。あなたの山札を上から7枚見て、「マスクス」か「グリフォギィラ」を含む')
      && has('あなたのバインドゾーンにこのカードと同名のカードが1枚以下なら、7枚ではなくすべて見る')) {
      return [action('main',['R'],'trikeSearch',[cost('damage',1),{op:'selfCost',to:'bind'},{op:'placeRyujuMarker',unmarked:true}])];
    }
    if(has('それと同名のカードがあなたのドロップにないなら、公開されたカードを捨てる'))return [rule('enter',['R'],'shadowSearch',{enterFrom:'hand',forced:true})];
    if(has('あなたがオーダーをプレイした時')&&has('魔合成したなら、あなたの他のリアガードを1枚選び、手札に戻してよい'))return [action('orderUsed',['R'],'shadowPower',[cost('soul',1)])];
    if(has('あなたの(V)の「戯弄の降霊術師 ゾルガ・マスクス」がアタックした時')&&has('このカードを龍樹マーカーのある(R)にコールする'))return [action('unitAttack',['drop'],'dragonBoneCall',[cost('damage',1)],{condition:{kind:'noSameRear'},attackTarget:{ownVanguard:true,name:'ゾルガ・マスクス',minGrade:3}})];
    if(has('次にオーダーを魔合成してプレイする際、そのコストが【カウンターブラスト】(1)減る'))return [rule('enter',['R'],'fusionReduceCb',{forced:true})];
    if(has('「マスクス」を含まないグレード3のあなたのヴァンガードがいるなら')&&has('ライドしたら、このカードをソウルに置き'))return [rule('main',['drop'],'maskSkillRide')];
    if(has('ドロップからノーマルオーダーを1枚バインドする')&&has('あなたのドロップから2枚まで選び、(R)にコールし')&&has('ノーマルオーダー1種類につき'))return [action('main',['V'],'neidairCall',[cost('energy',2),{op:'bindCost',sources:['drop'],filter:{type:'normalOrder'},min:1,max:1}],{once:true})];
    if(has('縦列を1つ選び、その縦列のあなたのリアガードすべてを【スタンド】させる')&&has('そのターン終了時、それらを退却させる'))return [action('attack',['V'],'neidairStand',[cost('soul',1)],{divine:true,targetMinGrade:3})];
    if(has('「ゾルガ」を含み【ディヴァインスキル】を持つユニットにライドされた時')&&has('ノーマルオーダーを1枚まで選び、手札に加える'))return [rule('ridden',['V'],'shukuenRecover',{forced:true})];
    if(has('「宿縁裂き」にライドされた時')&&has('ユニットカードとノーマルオーダーをそれぞれ1枚まで選び'))return [action('ridden',['V'],'shindanSearch',[cost('soul',1)],{rideTo:{name:'宿縁裂き',nameMode:'exact',grade:null}})];
    if(has('山札を上から2枚捨てる')&&has('このコストで捨てられたカードすべてがノーマルユニット以外なら'))return [rule('attack',['R'],'florenceAttack',{once:true})];
    if(has('ドロップからノーマルオーダーを1枚バインドする')&&has('あなたのバインドゾーンのノーマルオーダー1種類につき'))return [action('enter',['R'],'gyourinPower',[cost('energy',4),{op:'bindCost',sources:['drop'],filter:{type:'normalOrder'},min:1,max:1}])];
    if(has('あなたのバトルフェイズ開始時')&&has('「ゾルガ」を含み【ディヴァインスキル】を持ち、このターンにあなたが魔合成しているなら'))return [rule('battleStart',['drop'],'gyourinCall',{condition:{kind:'all',conditions:[{kind:'ownNamedDivine',name:'ゾルガ'},{kind:'magicFused'}]}})];
    if(has('他のリアガードを2枚退却させる')&&has('あなたのドロップからノーマルオーダーを1枚選び、手札に加える'))return [rule('main',['R'],'deepSeaRecover',{once:true,condition:{kind:'ownVanguard',name:'ゾルガ',min:3}})];
    if(has('ソウルから2枚以上、4枚まで裏でバインドする')&&has('相手は自分のリアガードを2枚選び、裏でバインドし'))return [action('attack',['V'],'bragAttack',[{op:'bindCost',sources:['soul'],min:2,max:4,faceDown:true}],{targetV:true})];
    if(has('このユニットがアタックしたバトルのガードステップ開始時')&&has('相手とそのユニットの、能力すべてを無効にする'))return [rule('guardStart',['V'],'bragDivine',{divine:true,condition:{kind:'bindCount',down:true,amount:8,compare:'以上'}})];
    if(has('山札を上から3枚公開し、その中からグレード1以上すべてをソウルに置き')&&has('2枚以上ソウルに置いたなら、1枚引く'))return [rule('ridden',['V'],'bragRideSoul',{forced:true,rideTo:has('ブラグドマイヤー」を含むグレード3')?{name:'ブラグドマイヤー',nameMode:'contains',grade:3,gradeMode:'exact'}:{name:'ヴェイカント・ファング',nameMode:'exact',grade:null}})];
    if(has('ヴァンガードと同名を選んだら手札に加え、違うなら(R)にコールする'))return [action('enter',['R'],'miloslavaSoul',[cost('damage',1)],{phaseOnly:'main',enterFrom:'hand'})];
    if(has('山札を上から3枚公開し、その中から望む枚数ソウルに置き')&&has('1枚以上置いたなら、1枚引いてよい'))return [rule('enter',['R'],'zamugSoul',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3},steps:[cost('damage',1),{op:'selectCards',sources:['deck'],look:3,filter:{},count:3,optional:true,to:'soul',shuffle:true,reveal:true},{op:'ifMoved',steps:[{op:'optionalSteps',steps:[{op:'draw',count:1}]}]}]})];
    if(has('このユニットがクリティカル1以下なら')&&has('このユニットのパワー+5000/クリティカル+1'))return [rule('attack',['R'],'zamugAttack',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3},steps:[cost('energy',3),{op:'zamugCritical'}]})];
    if(has('【カウンターブラスト】(1),このカードをドロップに置く')&&has('【ソウルチャージ】(1)し、あなたのヴァンガードを1枚選び、そのターン中、パワー+10000'))return [rule('main',['soul'],'crimsonSoul',{steps:[cost('damage',1),{op:'sourceCost',to:'drop'},{op:'sc',count:1},{op:'unitPower',target:'vanguard',amount:10000}]})];
    if(has('あなたと相手のリアガードを合計3枚まで選び')&&has('それらを自分のソウルに置く'))return [action('main',['R'],'cleansweep',[cost('damage',1)],{once:true,condition:{kind:'persona'}})];
    if(has('このターンにあなたがペルソナライドしているなら')&&has('あなたのソウルから1枚選び、(R)にコールする。コールしたら、【ソウルチャージ】(1)してよい'))return [rule('enter',['R'],'rayminaSoul',{enterFrom:'hand',condition:{kind:'persona'},steps:[cost('damage',1),{op:'selectCards',sources:['soul'],filter:{type:'unit'},count:1,to:'call'},{op:'ifMoved',steps:[{op:'optionalSteps',steps:[{op:'sc',count:1}]}]}]})];
    if(has('「ブラグドマイヤー」を含むグレード3以上のヴァンガードをブーストした時')&&has('あなたの裏のバインドゾーンが4枚以上なら'))return [rule('boost',['R'],'evokeBoost',{forced:true,boostRestricted:{vanguard:true,name:'ブラグドマイヤー',min:3}})];
    if(has('バトルフェイズ以外にこのユニットが(R)に登場した時')&&has('あなたのソウルからこのユニットと別名のグレード2以下を1枚選び'))return [rule('enter',['R'],'vedrockCall',{phaseOnly:'notBattle',forced:true})];
    if(has('あなたの裏のバインドゾーン4枚につき、このユニットのパワー+10000'))return [rule('continuous',['R'],'vedrockAura')];
    if(has('このユニットは「零の運命者 ブラグドマイヤー」としても扱う')&&has('それらが持つ【ディヴァインスキル】すべてを得て'))return [rule('continuous',['V'],'bragNexusAura')];
    if(has('このコストは『ソウルから「ブラグドマイヤー」を含むグレード3以上を1枚裏でバインドする』でも払える'))return [rule('main',['V'],'bragNexusMain',{once:true})];
    if(has('あなたの裏のバインドゾーンが4枚以上なら、そのバトル中、このユニットのパワー+10000してよい')&&has('そのバトル終了時、このユニットをソウルに置く'))return [rule('attack',['R'],'oneHitSoul',{targetV:true,condition:{kind:'bindCount',down:true,amount:4,compare:'以上'}})];
    if(has('このカードがあなたのカードの能力でソウルに置かれた時')&&has('このカードを裏でバインドする')&&has('ことで、1枚引く'))return [rule('soulPlaced',['soul'],'oneHitBind',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3}})];
    if(has('あなたの山札を上から2枚見て、1枚選び、ソウルに置き、残りを山札の下に置く'))return [rule('enter',['R'],'elaborateTop',{enterFrom:'hand',forced:true})];
    if(has('あなたのソウルからノーマルユニットを1枚選び、手札に加え、このユニットを裏でバインドする'))return [action('boostEnd',['R'],'elaborateBind',[cost('damage',1)],{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3}})];
    if(has('【ソウルチャージ】(1)するかわりにあなたの山札を上から2枚見て、2枚まで選び、ソウルに置き'))return [rule('enter',['R'],'alwimSoul',{forced:true})];
    if(has('「ブラグドマイヤー」を含むあなたのヴァンガードのクリティカルが【ディヴァインスキル】の能力で増加しているなら'))return [rule('turnEnd',['R'],'alwimEnd')];
    if(has('このコストは【エネルギーブラスト】(2)減る')&&has('このユニットをソウルに置いてよい'))return [rule('attack',['R'],'bombAttack',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3}})];
    if(has('このカードがあなたのカードの能力でソウルに置かれた時')&&has('このカードを裏でバインドする')&&has('あなたのリアガードを1枚選び'))return [rule('soulPlaced',['soul'],'bombBind',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3}})];
    if(body==='【永】:このカードは《ケテルサンクチュアリ》にも属する。')return [rule('deckRule',[],'dualNation')];
    if(has('あなたのヴァンガードが「ブラグドマイヤー」を含むグレード3以上なら、このカードは以下すべてを得る')){
      const condition={kind:'ownVanguard',name:'ブラグドマイヤー',min:3};
      return [rule('mainStart',['soul','drop'],'griCall',{condition:{kind:'all',conditions:[condition,{kind:'noSameRear'}]}}),rule('battleStart',['R'],'griBoost',{condition,forced:true}),action('vanguardBattleEnd',['R'],'griStand',[cost('energy',3)],{condition})];
    }
    if(has('あなたのリアガードを3枚選び')&&has('過充填能力を持つリアガードを2枚以上選んだなら'))return [action('main',['V'],'algrMain',[cost('soul',2)],{once:true})];
    if(has('あなたのリアガードを2枚選び')&&has('この効果によるダメージチェックでは、トリガー効果のパワー増加を-10000する'))return [action('main',['V'],'algrDivine',[cost('damage',1)],{divine:true,condition:{kind:'enemyGrade',min:3}})];
    if(has('「アルグリーヴラ」を含むグレード3にライドされた時')&&has('過充填能力を持つカードを公開したなら'))return [rule('ridden',['V'],'gatlingSearch',{rideTo:{name:'アルグリーヴラ',nameMode:'contains',grade:3,gradeMode:'exact'},forced:true})];
    if(has('「ガトリングカノーネ・ドラゴン」にライドされた時')&&has('コールしたなら、【ソウルチャージ】(1)'))return [rule('ridden',['V'],'racheteCall',{rideTo:{name:'ガトリングカノーネ・ドラゴン',nameMode:'exact',grade:null}})];
    if(body.startsWith('過充填')&&has('「アルグリーヴラ」を含むグレード3以上のあなたのヴァンガードの能力で選ばれているなら、このユニットのパワー+10000'))return [rule('continuous',['R'],'overchargePower')];
    if(body.startsWith('過充填')&&has('このユニットのパワー+15000。そのバトル終了時、1枚引き、このユニットを退却させる'))return [action('attack',['R'],'panzerSchlag',[cost('energy',3)],{condition:{kind:'overchargeSelected'}})];
    if(has('退却させなかったら、1枚引く')&&has('ドロップから【超】トリガーを1枚除外する')&&has('そのバトル中、このユニットのパワー+15000'))return [action('attack',['R'],'redExalt',[cost('damage',1)],{targetV:true})];
    if(has('過充填能力を持つあなたのユニットが3枚以上なら、このユニットのパワー+5000'))return [rule('continuous',['R'],'shalhoubAura')];
    if(body.startsWith('過充填')&&has('あなたのヴァンガードがグレード3以上にアタックした時')&&has('このユニットを【スタンド】させ、そのターン中、パワー+10000'))return [rule('unitAttack',['R'],'shalhoubStand',{once:true,attackTarget:{ownVanguard:true,minGrade:0},targetMinGrade:3,condition:{kind:'overchargeSelected'},steps:[cost('energy',3),{op:'standSelf'},{op:'stats',power:10000,duration:'turn'}]})];
    if(body.startsWith('過充填')&&has('このユニットがブーストした時')&&has('そのバトル終了時、このターンにあなたが【カウンターチャージ】していないなら'))return [rule('boost',['R'],'farizaBoost',{condition:{kind:'overchargeSelected'},forced:true})];
    if(has('過充填能力を持つあなたのユニットが2枚以上なら')&&has('1枚引き、【ソウルチャージ】(1)'))return [rule('enter',['R'],'aardilEnter',{condition:{kind:'overchargeCount',min:2},steps:[cost('damage',1),{op:'draw',count:1},{op:'sc',count:1}]})];
    if(has('このターンにあなたがペルソナライドしているなら')&&has('このユニットと同じ縦列の相手のリアガードすべてを退却させる'))return [action('enter',['R'],'calgafranRetire',[cost('damage',1)],{condition:{kind:'persona'}})];
    if(has('このユニットと別名の過充填能力を持つカードか、「世界に秤の均衡を」を1枚まで選び'))return [rule('enter',['R'],'badiaSearch',{enterFrom:'hand'})];
    if(has('過充填能力を持つあなたのリアガードを1枚まで選び、そのターン中、パワー+5000。』を与える'))return [action('battleEnd',['R'],'raidenGrant',[{op:'selfCost',to:'drop'}])];
    if(has('過充填能力を持つそれぞれ別名のあなたのリアガードを、相手のヴァンガードのグレードと同じ枚数まで選び'))return [action('main',['V'],'algrPhantom',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{phantom:true,once:true})];
    if(has('あなたのオーダーゾーンから、「裁秤」を含むそれぞれ別名のプロダクトを')&&has('稼働させる'))return [action('main',['V'],'algrOperate',[cost('damage',1),cost('soul',1)],{once:true})];
    if(has('このカードは〈幻影〉の能力以外で稼働できず')&&has('このカードが赫月カードの能力で山札から公開されている間'))return [rule('restriction',[],'phantomProduct')];
    if(body.startsWith('稼働')&&has('このカードをパワー10000/シールド10000/クリティカル1で'))return [rule('operate',['order'],'operateWaveris')];
    if(body.startsWith('稼働')&&has('このカードをパワー13000/シールド5000/クリティカル1'))return [rule('operate',['order'],'operateTrisdia')];
    if(body.startsWith('稼働')&&has('このカードをパワー8000/シールド5000/クリティカル1'))return [rule('operate',['order'],'operateRovl')];
    if(body.startsWith('過充填')&&has('あなたのヴァンガードがアタックした時')&&has('』を得て、パワー+5000'))return [rule('attack',['R'],'waverisGrant',{once:true,condition:{kind:'overchargeSelected'},forced:true})];
    if(body.startsWith('過充填')&&has('アルグリーヴラ」を含むグレード3以上のあなたのヴァンガードの能力で選ばれた時')&&has('そのターン中、このユニットのクリティカル+1'))return [rule('algrSelected',['R'],'stats',{once:true,forced:true,steps:[{op:'stats',critical:1,duration:'turn'}]})];
    if(body.startsWith('過充填')&&has('このファイト中、あなたはこのユニットと同名のカードの過充填能力を発動できない'))return [rule('algrSelected',['R'],'rovlDamage',{forced:true})];
    if(has('あなたと相手の、(R)を1つずつ選び、無限鱗粉マーカーを1つずつ置'))return [body.startsWith('【ディヴァインスキル】')?rule('main',['V'],'leviDivine',{divine:true,condition:{kind:'enemyGrade',min:3},steps:[cost('soul',1),{op:'leviMarkers'},{op:'stats',power:10000,critical:1,duration:'turn'}]}):action('main',['V'],'leviMarkers',[cost('damage',1)],{once:true})];
    if(has('無限鱗粉マーカーのある(R)の、いずれかのユニットが、アタックかブーストした時'))return ['unitAttack','unitBoost'].map(event=>rule(event,['V'],'leviMarkerPower'));
    if(has('あなたのソウルに「スタグニッパー・ドラゴン」があるなら')&&has('「マンティサイス・ドラゴン」にライドする際'))return [rule('continuous',['V'],'scorpiaFreeRide')];
    if(has('このユニットと同じ縦列にあなたの無限鱗粉マーカーがあるなら')&&has('山札を上から2枚見て、1枚選び、手札に加え、残りを山札の上か下に置'))return [rule('enter',['R'],'onfallPeek',{condition:{kind:'infiniteColumn'},steps:[cost('energy',3),{op:'spiralPeek'},{op:'stats',power:5000,duration:'turn'}]})];
    if(has('あなたの無限鱗粉マーカーが3つ以上なら、このユニットのパワー+5000し')&&has('後列からでもアタックできる'))return [rule('continuous',['R'],'onfallAura')];
    if(has('このユニットと同じ縦列にあなたの無限鱗粉マーカーがあるなら')&&has('あなたのドロップからグレード3以下を1枚まで選び'))return [rule('enter',['R'],'houriCall',{condition:{kind:'infiniteColumn'},steps:[cost('damage',1),{op:'selectCards',sources:['drop'],filter:{type:'unit',maxGrade:3},count:1,optional:true,to:'call'},{op:'if',condition:{kind:'infiniteCount',min:3},steps:[{op:'stats',power:10000,duration:'turn',sourceMustRemain:true}]}]})];
    if(has('グレード2以上のブリッツオーダーを1枚まで探し')&&has('ブリッツオーダーではなくノーマルオーダーを探してよい'))return [action('battleEnd',['R'],'morphoSearch',[cost('damage',1),{op:'selfCost',to:'bind'}],{targetV:true})];
    if(has('アタックかブーストしたバトル終了時')&&has('同じ縦列にあなたの無限鱗粉マーカーがあり')&&has('カウンターチャージ】していないなら'))return ['battleEnd','boostEnd'].map(event=>rule(event,['R'],'clarenceCharge',{condition:{kind:'all',conditions:[{kind:'infiniteColumn'},{kind:'noCounterCharge'}]},steps:[{op:'selfCost',to:'soul'},{op:'cc',count:1}]}));
    if(has('「レヴィドラス」を含むグレード3以上のヴァンガードをブーストした時')&&has('相手の(R)にあなたの無限鱗粉マーカーがあるなら'))return [rule('boost',['R'],'foxilBoost',{condition:{kind:'infiniteEnemy'},boostRestricted:{vanguard:true,name:'レヴィドラス',min:3},forced:true})];
    if(has('このユニットは「無限の宿命者 レヴィドラス」としても扱う')&&has('【ディヴァインスキル】すべてを得る'))return [rule('continuous',['V'],'leviEmpyrean')];
    if(has('いずれかの(R)を2つ選び、無限鱗粉マーカーを1つずつ置く')&&has('2つではなく3つ選ぶ'))return [rule('main',['V'],'empyreanMarkers',{once:true})];
    if(has('【カウンターブラスト】(1)か無限鱗粉マーカーを1つ除外する'))return [rule('battleEnd',['R'],'markyDraw',{once:true,condition:{kind:'ownVanguard',name:'レヴィドラス',min:3}})];
    if(has('あなたの無限鱗粉マーカーが3つ以上で、このカードと同名のあなたのリアガードがいないなら'))return [rule('main',['drop'],'shannetteCall',{condition:{kind:'all',conditions:[{kind:'infiniteCount',min:3},{kind:'noSameRear'}]},steps:[cost('soul',1),{op:'callRiddenSelf'}]})];
    if(has('このユニットと同じ縦列にあなたの無限鱗粉マーカーがあるなら')&&has('他のリアガードを1枚退却させる')&&has('このユニットを退却させる'))return [rule('attack',['R'],'shannetteAttack',{condition:{kind:'infiniteColumn'}})];
    if(has('このユニットがあなたの無限鱗粉マーカーのある(R)に登場した時'))return [rule('enter',['R'],'panzerMarkers',{condition:{kind:'infiniteSlot'},forced:true})];
    if(has('あなたのユニットを望む枚数選び、以下を1つ行う')&&has('1枚引き、【エネルギーチャージ】(3)')&&has('パワー+15000'))return [action('main',['V'],'krysrainMain',[cost('damage',1)],{once:true})];
    if(has('リアガードすべてを手札に戻す')&&has('そのユニットのパワーとクリティカルを、このユニットと同じになるまで増減させる'))return [rule('battleEnd',['V'],'krysrainDivine',{divine:true,targetMinGrade:3})];
    if(has('リアガードを望む枚数選び、手札に戻し')&&has('そのユニットのパワーとクリティカルを、このユニットと同じになるまで増減させる'))return [action('battleEnd',['V'],'krysrainDivine',[cost('soul',1)],{divine:true,targetMinGrade:3})];
    if(has('あなたの、(V)と(R)に同名がない、ユニットカードを1枚まで選び'))return [action('enter',['R'],'agnesCall',[cost('damage',1),cost('energy',3)],{condition:{kind:'ownVanguard',name:'クリスレイン',min:3}})];
    if(has('あなたのユニットを4枚選ぶ')&&has('そのバトル中、このユニットのパワー+10000'))return [rule('attack',['R'],'agnesPower',{targetMinGrade:3,condition:{kind:'distinctUnits',min:4},steps:[{op:'stats',power:10000,duration:'battle'}],forced:true})];
    if(has('このユニットと同じ縦列にあなたの他のユニットが登場した時')&&has('このユニットのパワー+5000'))return [rule('unitEntered',['R'],'yuikaPower',{once:true,forced:true,condition:{kind:'enemyGrade',min:3}})];
    if(has('このユニットがリアガードをブーストしたバトル終了時')&&has('そのブーストされたリアガードを1枚選び、手札に戻す'))return [action('boostEnd',['R'],'yuikaReturn',[cost('soul',1)],{boostRestricted:{rear:true,min:0}})];
    if(has('「クリスレイン」を含むグレード3以上のヴァンガードをブーストした時')&&has('それぞれ異なるグレードを3枚以上同時にコールしない限り'))return [action('boost',['R'],'raumGuard',[cost('energy',3)],{boostRestricted:{vanguard:true,name:'クリスレイン',min:3},condition:{kind:'distinctUnits',min:4}})];
    if(has('山札を上から1枚見て、ユニットのいない(R)にコールするか、手札に加える'))return [action('enter',['R'],'shiyaTop',[cost('soul',1)])];
    if(has('このターンにあなたのリアガードがカードの能力で【スタンド】していないなら')&&has('「クリスレイン」を含むグレード3以上のあなたのヴァンガードの能力で選ばれているリアガード'))return [action('unitAttack',['R'],'rochelleStand',[cost('energy',3),{op:'selfCost',to:'soul'},{op:'draw',count:1}],{attackTarget:{ownVanguard:true,name:'クリスレイン',minGrade:3}})];
    if(has('あなたのドロップから、守護者を持たないグレード1を1枚選び、そのカードと同名のあなたのリアガードがいないなら')&&has('クリスレイン'))return [action('main',['R'],'armelCall',[cost('energy',3)],{once:true,condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'クリスレイン',min:3},{kind:'orderPlayed'}]}})];
    if(has('「クリスレイン」を含むグレード3以上のあなたのヴァンガードの【起】能力でこのユニットのパワーが増加した時'))return [rule('powerRaised',['R'],'fransettePower',{forced:true})];
    if(has('3枚以上選んでいて、選ばれたユニットすべてがそれぞれ別名なら')&&has('そのバトル終了時、あなたの他のリアガードを1枚まで選び、手札に戻す'))return [rule('attack',['R'],'fransetteAttack',{forced:true})];
    if(has('それぞれ別名のカードを【ソウルブラスト】(2)')&&has('守護者を持たないグレード1を1枚まで探し')&&has('そのカードと同名のあなたのリアガードがいないなら'))return [rule('enter',['R'],'tormanaCall',{condition:{kind:'ownVanguard',name:'クリスレイン',min:3}})];
    if(has('このファイトであなたが「クリスレイン」を含むグレード3以上のあなたのヴァンガードの【ディヴァインスキル】を使っているなら'))return [rule('boost',['R'],'avellajennaPower',{forced:true})];
    if(has('「クリスレイン」を含むグレード3以上のあなたのヴァンガードがアタックしたバトル終了時')&&has('このバトルであなたが【ディヴァインスキル】を使っているなら'))return [action('vanguardBattleEnd',['drop'],'ultiniasCall',[cost('damage',1)])];
    if(has('「スチームメイデン ティグラット」からライドして登場した時')&&has('手札から1枚時刻印ゲージとして表で置く'))return [rule('enter',['V'],'odiuRideGauge',{rideFrom:'スチームメイデン ティグラット',steps:[{op:'handGaugeCost'},{op:'draw',count:2}]})];
    if(has('グレード0からライドして登場した時')&&has('時辰儀・宿命之翼・トークンを1枚置く'))return [rule('enter',['V'],'tigratToken',{rideFromGrade:0})];
    if(has('あなたは「リィエル」を含まないグレード3以上にライドできず、あなたは時刻印ゲージを持てる'))return [rule('continuous',['order'],'odiuRideRestrict')];
    if(has('このカードがあなたの時刻印ゲージとして置かれた時、1枚引き')&&has('あなたのヴァンガードを1枚選び、そのターン中、パワー+10000'))return [rule('gaugePlaced',['gauge'],'causalGauge',{forced:true,steps:[{op:'draw',count:1},{op:'unitPower',target:'vanguard',amount:10000}]})];
    if(has('山札かドロップから「麗魔館の饗応」を1枚まで探し'))return [rule('enter',['R'],'batimSearch',{steps:[cost('damage',1),{op:'selectCards',sources:['deck','drop'],filter:{name:'麗魔館の饗応'},count:1,optional:true,to:'hand',reveal:true,shuffle:true}]})];
    if(has('あなたのカードが【ソウルチャージ】でソウルに置かれた時')&&has('このユニットのパワー+5000'))return [rule('soulCharged',['R'],'brainwashPower',{forced:true,condition:{kind:'ownGrade',amount:3,compare:'以上'},steps:[{op:'stats',power:5000,duration:'turn'}]})];
    if(has('あなたのターンにこのカードが、(R)に登場した時かあなたの時刻印ゲージとして置かれた時'))return [rule('enter',['R'],'anmiPower',{ownTurn:true,forced:true,steps:[{op:'unitPower',amount:5000}]}),rule('gaugePlaced',['gauge'],'anmiPower',{ownTurn:true,forced:true,steps:[{op:'unitPower',amount:5000}]})];
    if(has('あなたのバトルフェイズ開始時、このカードが時刻印ゲージなら')&&has('置いたなら、このカードを(R)にコールする'))return [action('battleStart',['gauge'],'gaugeUnitCall',[cost('damage',1)])];
    if(has('あなたのヴァンガードが「リィエル」を含むグレード3以上なら、このユニットは『【自】【(R)】:このユニットがアタックした時')&&has('ソウルブラスト】(2)')&&has('パワー+5000'))return [rule('continuous',['R'],'gaugeGiantPower'),rule('attack',['R'],'gaugeGiantDraw',{condition:{kind:'ownVanguard',name:'リィエル',min:3},steps:[cost('soul',2),{op:'draw',count:1}]})];
    if(has('「リィエル」を含むグレード3以上のヴァンガードをブーストした時')&&has('このユニットのパワー+2000し')&&has('カウンターチャージ】(1)か【エネルギーチャージ】(3)'))return [rule('boost',['R'],'jimryBoost',{boostRestricted:{vanguard:true,name:'リィエル',min:3},forced:true})];
    if(has('このターンにあなたがオーダーをプレイしていないなら')&&has('このカードはドロップからでもプレイでき、プレイされてドロップに置く際、かわりに山札の下に置く'))return [action('enter',['R'],'lesterSearch',[cost('hand',1)],{enterFrom:'hand',condition:{kind:'orderPlayed',negate:true}})];
    if(has('「オディウム」か「アモルタ」を含む、グレード3からのみライドでき'))return [rule('restriction',[],'animusRide')];
    if(has('ソウルかドロップから、「オディウム」か「アモルタ」を含む、グレード3を1枚選び')&&has('選ばれたカードのカード名と能力すべてを得る'))return [rule('enter',['V'],'animusCopy',{forced:true})];
    if(has('このファイトであなたが【ディヴァインスキル】を使っているなら')&&has('このユニットがアタックしたバトル終了時、あなたのリアガードを1枚選び、【スタンド】させる。』を得る'))return [action('main',['V'],'animusGrant',[cost('energy',3)],{condition:{kind:'divineUsed'},once:true})];
    if(has('「リィエル」を含むグレード3以上のあなたのヴァンガードの能力で、バインドゾーンかゲージゾーンに置かれた時')&&has('このカードと同名のカードの能力で山札を見ていないなら'))return ['bound','gaugePlaced'].map(event=>rule(event,[event==='bound'?'bind':'gauge'],'ultSearch',{forced:true}));
    if(has('あなたのヴァンガードが「リィエル」を含むグレード3以上なら')&&has('この効果で+10000したなら、あなたのドロップから守護者を持たないノーマルユニットを1枚まで選び'))return [rule('attack',['R'],'ultAttack',{once:true,forced:true,condition:{kind:'ownVanguard',name:'リィエル',min:3}})];
    if(has('このユニットがあなたのヴァンガードの能力で選ばれているか、このユニットがこのユニットと同名のカードの効果で(R)に登場しているなら'))return [rule('attack',['R'],'ultiniasAttack',{forced:true})];
    if(has('「リィエル」を含むグレード3にライドされた時')&&has('あなたのドロップからノーマルユニットを望む枚数選び、山札の下に望む順で置き'))return [rule('ridden',['V'],'elgeniaRecycle',{rideTo:{name:'リィエル',nameMode:'contains',grade:3,gradeMode:'exact'}})];
    if(has('「麗弦の奏者 エルジェニア」にライドされた時')&&has('あなたの手札からノーマルユニットを1枚まで選び、捨て、捨てないなら'))return [rule('ridden',['V'],'adolphasDiscard',{rideTo:{name:'麗弦の奏者 エルジェニア',nameMode:'exact',grade:null},steps:[cost('soul',1),{op:'draw',count:2},{op:'adolphasDiscard'}]})];
    if(has('パワー14000以上の相手のヴァンガード')&&has('ドロップから【超】トリガーを1枚除外する'))return [rule('attack',['R'],'surgesAttack',{once:true,forced:true})];
    if(has('このターンにあなたがペルソナライドしているなら')&&has('山札を上から2枚見て、1枚選び、手札に加え、残りを山札の上か下に置く'))return [action('enter',['R'],'spiralPeek',[cost('damage',1)],{condition:{kind:'persona'}})];
    if(has('あなたのターンにこのユニットが(R)からバインドされた時')&&has('「リィエル」を含むグレード3以上なら'))return [rule('bound',['bind'],'aidirasBound',{condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'リィエル',min:3},{kind:'boundOwnRear'}]},steps:[cost('soul',1),{op:'draw',count:1},{op:'unitPower',target:'vanguard',amount:5000}]})];
    if(has('あなたの他のユニットがあなたのヴァンガードの能力でバインドされた時'))return [rule('rearBound',['R'],'sequenceBound',{condition:{kind:'vanguardBound'},forced:true,steps:[{op:'stats',power:5000,duration:'turn'},{op:'optionalSteps',steps:[{op:'sc',count:1}]}]})];
    if(has('このユニットと同じ縦列のあなたのリアガードが')&&has('あなたのヴァンガードの能力でバインドされた時、このユニットを【スタンド】させる'))return [rule('rearBound',['R'],'istiaBound',{condition:{kind:'vanguardBound',sameColumn:true,name:'リィエル',min:3},steps:[{op:'standSelf'}],forced:true})];
    if(has('あなたの、(R)かバインドゾーンに「聖竜 ガブエリウス」があるなら'))return [rule('continuous',['R'],'religialAura')];
    if(has('このターンにあなたのユニットが、【ディヴァインスキル】を持つあなたのヴァンガードの能力で登場しているなら'))return [rule('continuous',['R'],'guraAura'),rule('boostEnd',['R'],'guraCharge',{condition:{kind:'calledByDivineVanguard'},steps:[{op:'selfCost',to:'drop'},{op:'cc',count:1}]})];
    if(has('(R)かドロップからノーマルユニットを1枚バインドする')&&has('このユニットのドライブ+1'))return [action('main',['V'],'draconisBind',[cost('energy',4)],{once:true})];
    if(has('あなたのリアガードを1枚選び、バインドし')&&has('あなたのバインドゾーンいずれかと同名のカードを1枚まで探し'))return [action('attack',['V'],'draconisCall',[cost('damage',1)])];
    if(has('ソウルかドロップから、「リィエル」を含むグレード3以上を1枚選び、【スタンド】でライドしてよい')&&has('そのユニットのドライブを1にする'))return [rule('battleEnd',['V'],'draconisRide',{divine:true,condition:{kind:'enemyGrade',min:3}})];
    if(has('「リィエル」を含むグレード3以上で、相手のヴァンガードがグレード3以上なら')&&has('あなたの前列のリアガードすべてのパワー+5000。』を得る'))return [action('boostEnd',['R'],'almouveAura',[{op:'selfCost',to:'soul'}],{condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'リィエル',min:3},{kind:'enemyGrade',min:3}]}})];
    if(has('あなたのターンにこのカードが「リィエル」を含むあなたのヴァンガードの能力でバインドされた時')&&has('このカードを後列の(R)にコールし'))return [action('bound',['bind'],'servantReturn',[cost('soul',1)])];
    if(has('「リィエル」を含むグレード3以上のあなたのヴァンガードが登場した時')&&has('【エネルギーブラスト】(3),このユニットをバインドする'))return [rule('vanguardEntered',['R'],'parnaDraw',{condition:{kind:'ownVanguard',name:'リィエル',min:3},steps:[cost('energy',3),{op:'selfCost',to:'bind'},{op:'draw',count:1}]})];
    if(has('このユニットがブーストされないでアタックした時')&&has('リアガードを2枚以上、望む枚数ソウルに置く'))return [action('attack',['V'],'rishiaSoul',[cost('energy',3)],{once:true})];
    if(has('このファイト中、あなたは『「リシアフェール」を含むあなたのヴァンガードすべてのパワー+5000/クリティカル+1'))return [action('battleEnd',['V'],'rishiaDivine',[cost('damage',1)],{divine:true,targetMinGrade:3,condition:{kind:'zoneCount',zone:'soul',amount:6,compare:'以上'}})];
    if(has('「マチュアルアーズ ルティカ」にライドされた時')&&has('あなたの、(R)か手札から1枚選び、ソウルに置き'))return [rule('ridden',['V'],'vireaSoul',{rideTo:{name:'マチュアルアーズ ルティカ',nameMode:'exact',grade:null},forced:true})];
    if(has('「リシアフェール」を含むグレード3以上のあなたのヴァンガードの能力で(R)からソウルに置かれた時')&&has('あなたのヴァンガードを1枚選び、そのターン中、パワー+5000'))return [rule('soulPlaced',['soul'],'rishiaSoulPower',{forced:true})];
    if(has('あなたの前列に他のリアガードがいないなら')&&has('「リシアフェール」を含むグレード3以上のあなたのヴァンガードがアタックした時'))return [action('unitAttack',['R'],'elverinaStand',[cost('damage',1)],{attackTarget:{ownVanguard:true,name:'リシアフェール',minGrade:3},once:true})];
    if(body.startsWith('フレンド-【永】')&&has('このユニットと同じ縦列にあなたの他のユニットがいるなら')&&has('“友達”になる'))return [rule('continuous',['R'],'friend')];
    if(has('あなたのメインフェイズにこのユニットが(R)に登場した時')&&has('あなたの手札から、あなたのヴァンガードのグレード以下を1枚まで選び、(R)にコールする。コールしたら、1枚引く'))return [rule('enter',['R'],'meltyCall',{phaseOnly:'main',steps:[cost('damage',1),{op:'selectCards',sources:['hand'],filter:{type:'unit',ownGrade:true},count:1,optional:true,to:'call'},{op:'ifMoved',steps:[{op:'draw',count:1}]}]})];
    if(has('このターンにあなたがペルソナライドしているなら')&&has('あなたの前列のユニットすべてのパワー+5000。』を与える'))return [action('enter',['R'],'grantedFrontPower',[cost('damage',1)],{condition:{kind:'persona'}})];
    if(has('「リシアフェール」を含むあなたのヴァンガードの能力で(R)からソウルに置かれた時')&&has('このターンにあなたが【カウンターチャージ】していないなら'))return [rule('soulPlaced',['soul'],'baratialCharge',{forced:true})];
    if(has('あなたのヴァンガードが「リシアフェール」を含むグレード3以上なら')&&has('あなたのドロップから1枚まで選び、ソウルに置き、そのターン中、このユニットのパワー+5000'))return [rule('enter',['R'],'almeriaSoul',{condition:{kind:'ownVanguard',name:'リシアフェール',min:3},forced:true,steps:[{op:'selectCards',sources:['drop'],filter:{},count:1,optional:true,to:'soul'},{op:'stats',power:5000,duration:'turn'}]})];
    if(has('「リシアフェール」を含むグレード3以上のあなたのヴァンガードの能力で(R)からソウルに置かれた時')&&has('あなたの後列のリアガードを1枚選び、【スタンド】させる'))return [rule('soulPlaced',['soul'],'almeriaStand',{forced:true})];
    if(has('このユニットと別名の守護者を持たないグレード2以下のノーマルユニットを1枚選び')&&has('「リシアフェール」を含むグレード3以上なら'))return [action('enter',['R'],'nerineaSearch',[cost('damage',1)],{condition:{kind:'ownVanguard',name:'リシアフェール',min:3}})];
    if(has('このユニットの能力でユニットのいる(R)にコールした際')&&has('ドロップに置くかわりに手札に戻す'))return [rule('continuous',['V'],'aldenReturn')];
    if(has('1枚引き、あなたの手札から1枚まで選び、(R)にコールし')&&has('次の相手のターン終了時まで、相手のカードの効果で退却せず、パワー+10000'))return [rule('attack',['V'],'aldenCall',{steps:[cost('damage',1),{op:'draw',count:1},{op:'aldenCall'}]})];
    if(has('あなたの山札を上から7枚見て、2枚まで選び、(R)にコールし')&&has('次の相手のターン終了時まで、相手のカードの効果で退却しない'))return [action('main',['V'],'aldenDivine',[cost('soul',1)],{divine:true})];
    if(has('「天久の騎士 サーディオス」にライドされた時')&&has('グレード2以上を1枚まで選び')&&has('公開しなかったなら、【エネルギーチャージ】(2)'))return [rule('ridden',['V'],'trankiriaSearch',{forced:true,rideTo:{name:'天久の騎士 サーディオス',nameMode:'exact',grade:null},steps:[{op:'selectCards',sources:['deck'],look:5,filter:{minGrade:2},count:1,optional:true,to:'hand',shuffle:true,reveal:true,ifNone:[{op:'ec',count:2}]}]})];
    if(has('「オールデン」を含むグレード3以上のあなたのヴァンガードの能力でこのユニットのいる(R)に登場した時'))return [rule('replaced',['R'],'racioneReplace',{forced:true})];
    if(has('「オールデン」を含むあなたのユニットがいるなら、このユニットは『ブースト』を得る'))return [rule('continuous',['R'],'lightBoost')];
    if(has('アタックかブーストしたバトル終了時')&&has('このユニットと同じ縦列の他のリアガードを1枚ソウルに置く')&&has('「オールデン」を含むあなたのユニット'))return ['battleEnd','boostEnd'].map(event=>rule(event,['R'],'lightPower'));
    if(has('このユニットがインターセプトした時')&&has('「オールデン」を含むグレード3以上なら')&&has('このユニットのシールド+20000'))return [rule('guardianEnter',['G'],'stats',{enterFrom:'field',condition:{kind:'ownVanguard',name:'オールデン',min:3},steps:[{op:'stats',shield:20000,duration:'battle'}],forced:true})];
    if(has('「オールデン」を含むあなたのユニットがいるなら')&&has('あなたのカードの能力で登場したなら、+5000ではなく+15000'))return [rule('enter',['R'],'elmacPower',{forced:true})];
    if(has('あなたのヴァンガードが「オールデン」を含み【ディヴァインスキル】を持つなら、このユニットのパワー+5000/シールド+5000'))return [rule('continuous',['R','G'],'aldenOwl',{condition:{kind:'ownNamedDivine',name:'オールデン'},steps:[{op:'continuousStats',turn:'both',stat:'パワー',amount:5000,shield:5000}]})];
    if(has('あなたの自己改修ゲージ2枚につき、あなたの前列のユニットすべてのパワー+5000'))return [action('main',['V'],'inbaldioMain',[cost('damage',1)],{once:true})];
    if(has('「インバルディオ」を含むグレード3にライドされた時')&&has('その後、あなたの自己改修ゲージから1枚選び、手札に加えてよい'))return [rule('ridden',['V'],'evoliaGauge',{forced:true,rideTo:{name:'インバルディオ',nameMode:'contains',grade:3,gradeMode:'exact'}})];
    if(has('グレード0からライドして登場した時')&&has('SYSTEM CODE:X-ceed・トークンを1枚置く'))return [rule('enter',['V'],'systemCode',{rideFromGrade:0})];
    if(has('あなたは「インバルディオ」を含まないグレード3以上にライドできず、あなたは自己改修ゲージを持てる'))return [rule('continuous',['order'],'systemRide')];
    if(has('相手のターンにあなたのダメージゾーンにカードが置かれた時')&&has('あなたの自己改修ゲージとして表で置く'))return [rule('damagePlaced',['order'],'systemDamage',{forced:true})];
    if(has('あなたの自己改修ゲージが2枚以上なら、このユニットのパワー+5000し、8枚以上なら'))return [rule('continuous',['R'],'vinstarAura')];
    if(has('自己改修ゲージが4枚以上で、このターンにあなたのリアガードがアタックしたバトルでドライブチェックしていないなら')&&has('そのバトル終了時、このユニットをバインドする'))return [action('attack',['R'],'vinstarDrive',[cost('damage',1)],{condition:{kind:'gauge',min:4}})];
    if(has('グレード2以上のブリッツオーダーを1枚まで探し')&&has('ブリッツオーダーではなくセットオーダーを探してよい'))return [action('battleEnd',['R'],'ladySearch',[cost('damage',1),{op:'selfCost',to:'bind'}],{targetV:true})];
    if(has('自己改修ゲージが2枚以上なら')&&has('このユニットをソウルに置く')&&has('グレード1以下の相手のリアガードを1枚選び、退却させる'))return [action('boostEnd',['R'],'spacewalkRetire',[{op:'selfCost',to:'soul'}],{condition:{kind:'gauge',min:2}})];
    if(has('あなたの自己改修ゲージが4枚以上なら、このユニットは『ブースト』を得て、パワー+5000'))return [rule('continuous',['R'],'araneaAura')];
    if(has('アタックかブーストしたバトル終了時')&&has('このターンにあなたのカードが自己改修ゲージとして置かれているなら'))return ['battleEnd','boostEnd'].map(event=>rule(event,['R'],'araneaRetire',{condition:{kind:'gaugePlaced'},steps:[{op:'selfCost',to:'drop'},{op:'removeRear',count:1,to:'drop'}]}));
    if(has('手札からプロダクトカードを1枚以上、3枚まで公開する')&&has('このコストで公開されたカードすべてをオーダーゾーンに置き'))return [rule('main',['V'],'algrProducts',{once:true})];
    if(has('それぞれ別名のあなたの〈ゲノムゲル〉のリアガードを望む枚数選ぶ')&&has('すべてを魔獣合成する'))return [action('attack',['V'],'zolgaFusion',[cost('damage',1)])];
    if(has('あなたのドロップから〈ゲノムゲル〉を、あなたのバインドゾーンの赫月カードと同じ枚数まで選び'))return [action('main',['V'],'zolgaFusionCall',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{phantom:true,once:true})];
    if(has('守護者を持たないカードを2枚まで選び')&&has('公開された残りを捨て、捨てなかったなら'))return [action('ridden',['V'],'blackTears',[cost('energy',3)],{rideTo:{name:'ゾルガ',nameMode:'contains',grade:3,gradeMode:'exact'}})];
    if(has('グレード0からライドして登場した時')&&has('リグレイン生命創成研究所・トークンを1枚置く'))return [rule('enter',['V'],'researchLab',{rideFromGrade:0})];
    if(has('「ゾルガ」を含まないグレード3以上にライドできない'))return [rule('continuous',['order'],'researchRide')];
    if(has('魔獣合成体 ユーバーメンシュ・トークンを1枚(R)にコールする'))return [rule('main',['order'],'fusedTokenCall',{steps:[{op:'restOrder'},{op:'externalCall',name:'魔獣合成体 ユーバーメンシュ',count:1}]})];
    if(has('あなたのヴァンガードのグレード1につき、このユニットのパワー+5000'))return [rule('continuous',['R'],'fusionTokenPower')];
    if(has('このユニットが魔獣合成した時')&&has('このユニットを【スタンド】させる'))return [rule('fusion',['R'],'fusionTokenStand',{once:true})];
    if(has('あなたのターン終了時、このユニットを退却させる。(この効果は強制)'))return [rule('turnEnd',['R'],'retireSelf',{forced:true})];
    if(has('魔獣合成体 ユーバーメンシュ・トークンが(R)に登場した時')&&has('このカードと同名のあなたのリアガードがいないなら'))return [rule('unitEntered',['drop'],'skullCall')];
    if(has('このカードが魔獣合成された時')&&has('そのターン中、クリティカル+1。'))return [rule('fused',[],'fusionCritical')];
    if(has('このカードが魔獣合成された時')&&has('そのターン中、パワー+10000。'))return [rule('fused',[],'fusionPower')];
    if(has('このカードが魔獣合成された時')&&has('1枚引き、【コスト】[【カウンターブラスト】(1)]することで、1枚引く'))return [rule('fused',[],'fusionDraw')];
    if(has('魔獣合成体 ユーバーメンシュ・トークンがいて')&&has('このカードを(R)にコールし、そのターン中、パワー+5000'))return [rule('main',['drop'],'biteCall',{steps:[cost('energy',3),{op:'callRiddenSelf'},{op:'stats',power:5000,duration:'turn'}],condition:{kind:'all',conditions:[{kind:'noSameRear'},{kind:'hasFusionToken'}]}})];
    if(has('このターンにあなたのオーダーゾーンにカードが置かれていないなら')&&has('リグレイン生命創成研究所')&&has('このカードをオーダーゾーンに置く'))return [rule('main',['hand'],'researchHendrina')];
    if(has('「ゾルガ」を含むグレード3以上のヴァンガードをブーストした時')&&has('山札を上から3枚見て、1枚選び、捨て、山札をシャッフルし、さらにパワー+2000'))return [rule('boost',['R'],'researchMill',{boostRestricted:{vanguard:true,name:'ゾルガ',min:3},steps:[{op:'stats',power:5000,duration:'battle'},{op:'optionalSteps',steps:[cost('soul',1),{op:'selectCards',sources:['deck'],look:3,count:1,filter:{},to:'drop',shuffle:true},{op:'stats',power:2000,duration:'battle'}]}],forced:true})];
    if(has('あなたのバインドゾーンに赫月カードが2枚以上なら')&&has('あなたのヴァンガードは『トリプルドライブ』を得る'))return [rule('main',['order'],'researchDrive',{once:true,condition:{kind:'all',conditions:[{kind:'ownVanguard',name:'ゾルガ',min:3},{kind:'subtypeCount',zone:'bind',subtype:'赫月',min:2}]},steps:[cost('hand',1),{op:'vanguardDrive3'}]})];
    if(has('「アルファルド」を含むグレード3にライドされた時')&&has('ダメージゾーンに裏で置く')&&has('そのターン終了時、あなたのダメージゾーンから1枚選び'))return [rule('ridden',['V'],'brajedDamage',{rideTo:{name:'アルファルド',nameMode:'contains',grade:3,gradeMode:'exact'},condition:{kind:'zoneCount',zone:'damage',amount:4,compare:'以下'},forced:true})];
    if(has('このユニットと同じ縦列のユニットのいない相手の(R)1つにつき'))return [rule('attack',['R'],'latifaPower',{targetMinGrade:3,forced:true})];
    if(has('アタックかブーストした時')&&has('相手のヴァンガードがグレード3以上で、相手のリアガードが1枚以下なら')&&has('このユニットのパワー+10000')){
      const steps=[{op:'stats',power:10000,duration:'battle'}],condition={kind:'all',conditions:[{kind:'enemyGrade',min:3},{kind:'unitCount',side:'enemy',rear:true,amount:1,compare:'以下'}]};
      return ['attack','boost'].map(event=>rule(event,['R'],'stats',{steps,condition,forced:true}));
    }
    if(has('ライドデッキから「アルファルド」を含むグレード3を1枚選び、公開してよい')&&has('山札を上から7枚見て')&&has('赫月カード'))return [rule('enter',['R'],'outburstSearch')];
    if(has('このターンにあなたが「アルファルド」を含むグレード3以上の【ファントムスキル】能力を使っているなら'))return [rule('boost',['R'],'outburstPower',{forced:true})];
    if(has('このユニットは「奇跡の運命者 レザエル」としても扱う')&&has('1枚につき、このユニットのパワー+5000'))return [rule('continuous',['V'],'vitaAura')];
    if(has('それぞれ異なるグレードを2枚まで選び')&&has('手札から「レザエル」を含むグレード3以上を1枚ソウルに置く'))return [action('attack',['V'],'vitaCall',[cost('damage',1)],{targetV:true})];
    if(has('あなたのリアガードを1枚選び、バインドし')&&has('山札から、それと同名のカードを1枚まで探し'))return [action('attack',['V'],'amortaCall',[cost('damage',1)])];
    if(has('手札から1枚捨て、バインドゾーンから2枚山札の下に望む順で置く')&&has('「運命者」を含むあなたのユニット'))return [action('guardianEnter',['G'],'amortaGuard',[cost('hand',1)])];
    if(has('あなたのドロップから、このユニットと同名のカードを1枚選び、【スタンド】でライドしてよい')&&has('そのユニットのドライブ-1'))return [rule('battleEnd',['V'],'amortaRide',{divine:true,condition:{kind:'enemyGrade',min:3}})];
    if(has('あなたのユニットを1枚選び、そのターン中、パワー+5000。あなたのヴァンガードの能力で登場したなら、+5000ではなく+10000'))return [rule('enter',['R'],'catelsPower',{condition:{kind:'ownVanguard',name:'レザエル',min:3},forced:true})];
    if(has('あなたのリアガードがアタックしたバトルでドライブチェックしていないなら')&&has('「運命者」を含むあなたのヴァンガードの能力で(R)に登場'))return [rule('attack',['R'],'gabeDrive',{condition:{kind:'zoneCount',side:'own',zone:'damage',amount:4,compare:'以上'},forced:true})];
    if(has('あなたの他のカードが手札から捨てられた時')&&has('このカードを除外する')&&has('その捨てられたカードを1枚選び、手札に加える'))return [action('otherDiscard',['R','drop'],'recoverDiscard',[cost('energy',3)])];
    if(has('このユニットが、このユニットと別名の「ヴァルガ」を含むユニットか、【邪竜解放】状態のユニットからライド'))return [rule('enter',['V'],'rasRelease')];
    if(has('【邪竜解放】状態のこのユニットがヴァンガードにアタックした時')&&has('前列のリアガードすべてを退却'))return [rule('attack',['V'],'rasAttack',{once:true,targetV:true})];
    if(has('このユニットが元々持つ【自】能力で【スタンド】しているなら')&&has('そのターン中、ドライブ+2'))return [rule('battleEnd',['V'],'rasDivine',{divine:true})];
    if(has('追加効果-あなたのヴァンガードを1枚選び、【スタンド】させる!'))return [rule('trigger',[],'overStandVanguard')];
    if(has('追加効果-あなたのユニットを1枚選び、そのターン中、パワー+1億!'))return [rule('trigger',[],'overExtraPower')];
    if(has('追加効果-このファイト中、あなたは『あなたのターン中、あなたのヴァンガードすべてのパワー+10000/クリティカル+1'))return [rule('trigger',[],'overVanguardAura')];
    if(has('追加効果-このファイト中、あなたは『あなたのターン中、あなたのリアガードすべてのパワー+10000'))return [rule('trigger',[],'overRearAura')];
    if(has('追加効果-1枚引く!あなたのユニットを1枚選び')&&has('前列のユニットすべてのパワー+10000')&&has('回復する!'))return [rule('trigger',[],'overAllTriggers')];
    if(has('追加効果-そのターン中、あなたの前列のユニットすべてのパワーとクリティカルを2倍にする!'))return [rule('trigger',[],'overDoubleFront')];
    if(body==='(セットオーダーはプレイ後、オーダーゾーンに置く)')return [rule('deckRule',[],'setOrderReminder')];
    if(/^【永】:「[^」]+」はデッキに1枚だけ入れられる。$/u.test(body))return [rule('deckRule',[],'oneCopy')];
    if(has('あなたの前列にこのユニットと同名の他のリアガードがいないなら')&&has('このユニットはカードの効果で退却せず、パワー+10000'))return [rule('continuous',['R'],'uniqueFrontProtection')];
    if(has('相手のドロップが4枚以上なら、このユニットのパワー+2000/シールド+5000。8枚以上なら、さらにシールド+5000'))return [rule('continuous',['R','G'],'dropDefense')];
    if(has('このユニットと別名のあなたのリアガードを1枚まで選び')&&has('このユニットが(R)から退却した時、このカードを手札に加える'))return [action('attack',['R'],'shuuraGrant',[cost('energy',2)])];
    if(has('このユニットが「ヴァルガ」を含むグレード3以上のあなたのヴァンガードの能力で(R)から退却した時')){
      if(has('このカードを(R)にコールし、そのターン中、パワー+10000'))return [action('retired',['drop'],'shuuraRecall',[cost('damage',1)],{condition:{kind:'enemyGrade',min:3}})];
      if(has('あなたのヴァンガードを1枚選び、そのターン中、パワー+5000'))return [rule('retired',['drop'],'vargaVanguardPower',{condition:{kind:'enemyGrade',min:3},forced:true})];
      if(has('【ソウルブラスト】(1)')&&has('このカードを手札に加える'))return [action('retired',['drop'],'vargaRecover',[cost('soul',1)])];
      if(has('後列の(R)に【レスト】でコールしてよい'))return [rule('retired',['drop'],'stormRecall')];
    }
    if(has('あなたのユニットがあなたのカードの能力で【スタンド】した時')&&has('このユニットを退却させる')&&has('1枚引く'))return [rule('unitStood',['R'],'midhatDraw')];
    if(has('このユニットと同じ縦列の前列の(R)から退却した時')&&has('このユニットを退却させる')&&has('1枚引く'))return [rule('rearRetired',['R'],'rokuseiDraw',{condition:{kind:'ownVanguard',name:'ヴァルガ',min:3}})];
    if(has('このユニットにブーストされているユニットを1枚選び')&&has('アタックがヴァンガードにヒットした時、相手のリアガードを1枚選び、退却させる'))return [action('boost',['R'],'passGrant',[cost('soul',1)])];
    if(has('このカードは以下すべてを得る')&&has('あなたのヴァンガードが「ヴァルガ」を含むグレード3以上なら')&&has('バトルフェイズにあなたのヴァンガードが【スタンド】した時'))return [rule('continuous',['R'],'zalvaAura'),rule('unitStood',['R'],'zalvaStood',{once:true,forced:true})];
    if(has('リアガードを2枚ソウルに置く')&&has('それぞれ同じ縦列の(R)にコールし、そのターン終了時、そのコールされたユニットすべてをソウルに置く'))return [action('attack',['V'],'phantomGabeCall',[cost('damage',1)])];
    if(has('直前の相手のターンにあなたが【ファントムスキル】能力で無効にしたトリガー効果を得る'))return [action('main',['V'],'phantomGabeEffect',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{once:true,phantom:true})];
    if(has('「ガブエリウス」を含むグレード3以上のあなたのヴァンガードの能力で(R)からソウルに置かれた時')&&has('このカードをバインドする'))return [rule('soulPlaced',['soul'],'piasBind')];
    if(body==='【永】:このカードはあなたの【ファントムスキル】能力のコスト以外でバインドされない。')return [rule('restriction',[],'phantomBindOnly')];
    if(body==='【永】【バインドゾーン】:このカードはいずれかのカードの能力で、選べず、他の領域に移動できない。')return [rule('restriction',[],'protectBound')];
    if(has('あなたのヴァンガードが〈幻影〉ならプレイできる!')&&has('公開したカードが赫月カードなら、手札に加える'))return [rule('normalOrder',['hand'],'hekkoOrder')];
    if(has('あなたの表のバインドゾーンが10枚以上なら')&&has('あなたの表のバインドゾーンから1枚選び、(R)にコールする'))return [action('main',['V'],'phantomBragAura',[cost('damage',1),{op:'bindCost',sources:['drop'],min:4,max:4}],{once:true})];
    if(has('あなたのバインドゾーンの赫月カードの枚数により以下すべてを行う')&&has('このターンにあなたがペルソナライドしているなら、あなたのダメージゾーンから1枚選び、回復する'))return [action('main',['V'],'phantomBragEffect',[cost('energy',3),{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:2,max:4}],{once:true,phantom:true})];
    if(has('このバトルフェイズにこのユニットがあなたのヴァンガードの能力で(R)に登場しているなら')&&has('この効果で+10000したなら')&&has('「ブラグドマイヤー」を含むグレード3以上'))return [rule('attack',['R'],'zamugPower',{condition:{kind:'ownVanguard',name:'ブラグドマイヤー',min:3},forced:true})];
    if(has('「LettiaMateS」を含むあなたのユニットすべてのシールド+5000')&&has('このコストで2枚バインドされたなら'))return [action('turnEnd',['V'],'phantomMagnolia',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:2}],{phantom:true})];
    if(has('「LettiaMateS」を含むグレード2以下のユニットカードを1枚まで選び')&&has('コールしなかったなら、このカードを(R)にコールし'))return [rule('ridden',['V'],'latticeRide',{forced:true,rideTo:{name:'マグノリア',nameMode:'contains',grade:3,gradeMode:'exact'}})];
    if(has('「LettiaMateS」を含むユニットカードと、ノーマルオーダーをそれぞれ1枚まで選び')&&has('「LettiaMateS ラティス」にライドされた時'))return [rule('ridden',['V'],'calisRide',{forced:true,rideTo:{name:'LettiaMateS ラティス',nameMode:'exact',grade:null,gradeMode:'exact'}})];
    if(has('あなたの手札からグレード4を1枚まで選び、公開する。公開したか、あなたのヴァンガードがグレード4なら')&&has('そのバトル中、このユニットのシールド+15000'))return [rule('enter',['R'],'wolbreesiaRear'),rule('guardianEnter',['G'],'wolbreesiaGuard',{forced:true})];
    if(has('ライドデッキからグレード3にライドする際か【超越】のコストを払う際に')&&has('1枚引く'))return [
      rule('rideDiscard',['drop'],'wolbreesiaDiscard',{forced:true}),
      rule('strideDiscard',['drop'],'wolbreesiaStrideDraw',{forced:true,steps:[{op:'draw',count:1}]})
    ];
    if(has('あなたのライドフェイズに「マグノリア」を含むグレード3以上のあなたのヴァンガードが登場した時')&&has('このカードと同名のあなたのリアガードがいないなら'))return [rule('vanguardEntered',['drop'],'tarnuCall',{condition:{kind:'noSameRear'}})];
    if(has('「LettiaMateS」を含むなら')&&has('赫月オーダー以外のオーダーをプレイできない'))return [rule('normalOrder',['hand','drop'],'matesOrder')];
    if(body==='(【治】トリガーはデッキに合計4枚まで入れられる)'||/^\(【治】トリガーはデッキに合計4枚まで入れられる。トリガーで出たら、あなたのユニットを1枚選び、そのターン中、パワー\+10000!さらにあなたのダメージゾーンの枚数が相手のダメージゾーンの枚数以上なら、あなたのダメージゾーンから1枚選び、回復する!\)$/u.test(body))return [rule('deckRule',[],'standardTrigger')];
    if(has('【ドラグドレス】-【自】【(V)】')&&has('あなたの手札から「滅龍燎騎」を含むカードを1枚まで選び')&&has('【レスト】でライドする'))return [rule('battleEnd',['V'],'dragDress',{forced:true})];
    if(has('「滅龍燎騎」を含むカードか、グレード2以下を1枚まで選び')&&has('残りすべてを捨ててよい'))return [action('main',['V'],'youthSearch',[cost('hand',1)],{once:true})];
    if(has('あなたのメインフェイズ開始時')&&has('種族に〈ドラゴン〉を含むあなたのドロップ1枚につき'))return [rule('mainStart',['V'],'youthDragonAura',{forced:true})];
    if(has('【ドラグドレス】能力を持つグレード3にライドされた時')&&has('あなたのドロップからグレード2以上を1枚選び、手札に加える'))return [action('ridden',['V'],'youthRideRecover',[cost('energy',3)])];
    if(has('このカードが赫月カードの能力で公開されている間、このカードは赫月カードとして扱う'))return [rule('restriction',[],'youthReveal')];
    if(has('このユニットが【ドラグドレス】能力で(V)に登場した時')&&has('相手のヴァンガードがグレード3以上なら、さらにクリティカル+1'))return [rule('enter',['V'],'youthDragEnter',{forced:true})];
    if(has('相手のリアガードを、このコストでバインドされたカードと同じ枚数選び、退却させ')&&has('あなたのバインドゾーンに赫月カードが3枚以上なら、さらにパワー+5000'))return [action('attack',['V'],'youthPhantom',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:2}],{once:true,phantom:true})];
    if(has('バトルフェイズ以外にこのカードが山札か手札から捨てられた時')&&has('「ユースベルク」を含むグレード3以上'))return ['handDiscard','deckDiscard'].map(event=>action(event,['drop'],'vanishingCall',[cost('soul',1)],{condition:{kind:'ownVanguard',name:'ユースベルク',min:3}}));
    if(has('極大魔法オーダーをプレイした時か、オーダーゾーンの魔法の【起】能力を発動した時'))return [{...rule('orderUsed',['V'],'belleOrderPower',{forced:true}),steps:[{op:'belleOrderPower'}]}];
    if(has('オーダーゾーンから魔法を1枚【レスト】させる')&&has('このコストで【レスト】された魔法の【起】能力を1つ選び'))return [action('main',['V'],'freeMagic',[cost('soul',1)],{once:true})];
    if(has('「回復魔法 エクスルーナス」の【永】能力の影響を受けない')&&has('「ベルクレア」を含むカードか、極大魔法カード')){
      const condition={kind:'ownVanguard',name:'ベルクレア',min:0};
      return [rule('continuous',['R'],'nilsImmune',{condition}),action('enter',['R'],'nilsSearch',[cost('damage',1)],{condition}),rule('unitAttack',['R'],'nilsPower',{condition,forced:true})];
    }
    if(has('あなたのヴァンガードのドライブはそのユニットの効果で減らない')&&has('「ベルクレア」を含み'))return [rule('normalOrder',['hand','drop'],'protectVanguardDrive')];
    if(has('あなたの他のユニットを1枚選び、そのターン中、そのユニットとこのユニットのパワー+10000')&&has('ペルソナライドしているなら'))return [action('main',['R'],'tidePower',[cost('soul',1)],{condition:{kind:'persona'},once:true})];
    if(has('このターン1回目のバトルで、あなたのヴァンガードが「旗艦竜 フラッグバーグ・ドラゴン」なら'))return [action('battleEnd',['R'],'inletStand',[cost('soul',1)],{targetV:true,targetMinGrade:3,condition:{kind:'ownExact',name:'旗艦竜 フラッグバーグ・ドラゴン'}})];
    if(has('バトルフェイズ以外にこのユニットが手札から(R)に登場した時')&&has('【レガリスピース】を持たないオーダーカードを1枚選び')&&has('グレード1以下のユニットカードを1枚選び'))return [action('enter',['R'],'alvinaChoose',[cost('energy',3)],{phaseOnly:'notBattle',enterFrom:'hand'})];
    if(has('泡沫の大魔法師 ゼーリス “幻影”・トークンを1枚中央後列の(R)にコールし')&&has('このユニットがアタックしたバトルでは、ドライブチェックを行う'))return [action('main',['V'],'phantomZerisToken',[cost('damage',1)],{once:true})];
    if(has('ソウルとドロップから、赫月カードすべてをバインドする')&&has('このユニットと同名のユニットの【ファントムスキル】能力のコストを払えない'))return [rule('main',['V'],'phantomZerisRecycle',{phantom:true,condition:{kind:'enemyGrade',min:3}})];
    if(has('このカードをバインドし')&&has('泡沫の極大魔法 グリド・ラディアール」が3枚以上'))return [rule('normalOrder',['hand','drop'],'gridAura')];
    if(has('このカードはこのカードの能力以外でバインドされず')&&has('「ゼーリス」を含むなら、このカードが赫月カードの能力で山札から公開されている間'))return [{...rule('restriction',[],'protectBind'),steps:[{op:'protectBind'},{op:'zereReveal'}]}];
    if(has('リアガードを1枚【レスト】させる')&&has('手札かソウルかドロップから楽装カードを1枚選び'))return [rule('main',['V'],'altisariaMusic',{once:true})];
    if(has('あなたの前列のユニットすべてが【レスト】しているなら')&&has('追加のバトルフェイズを行う'))return [action('battleEnd',['V'],'altisariaExtra',[cost('damage',1),{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{phantom:true,once:true})];
    if(has('あなたのダメージゾーン1枚につき、そのターン中、このユニットのパワー+3000')&&has('退却させなかったなら、相手は自分の手札から1枚選び、捨てる'))return [action('main',['V'],'alphaPower',[cost('soul',2)],{once:true})];
    if(has('このコストで4枚バインドしたなら、さらにパワー+10000/クリティカル+1/ドライブ+1')&&has('このターンにあなたがペルソナライドしているなら'))return [action('attack',['V'],'alphaPhantom',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:99}],{phantom:true,targetMinGrade:3})];
    if(has('リアガードを2枚以上、望む枚数ソウルに置く')&&has('「月華」を含むユニットカードを1枚まで探す')&&has('それぞれ同じ縦列の(R)にコール'))return [action('attack',['V'],'rishiaCall',[cost('damage',1)],{once:true})];
    if(has('このユニットがアタックされた時')&&has('あなたのソウルから「月華」を含むそれぞれ別名のカードを望む枚数選び、(G)にコールする'))return [action('attacked',['V'],'rishiaGuard',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{once:true,phantom:true})];
    if(has('あなたのリアガードが2枚いる縦列を2つまで選び')&&has('前列と後列を入れ替える'))return [action('attack',['V'],'verstraSwap',[cost('damage',1)])];
    if(has('オーダーゾーンから【クリティカル】を望む枚数裏にする')&&has('相手の【クリティカル】すべてのシールド-5000'))return [rule('main',['V'],'unicaFlip',{once:true})];
    if(has('あなたの裏のオーダーゾーンから3枚まで選び、表にする')&&has('3枚表にしたなら'))return [action('main',['V'],'unicaPhantom',[{op:'bindCost',sources:['hand','soul','drop'],subtype:'赫月',min:1,max:1}],{once:true,phantom:true})];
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
