/* カード名に依存しない能力文コンパイラー。
 * compileLine → timing / zones / condition / steps（共通命令）。
 * 文を先頭からすべて消費できた場合だけ実行可能。未知の残りは diagnostics に返す。
 * 新しい構文は statements に追加し、実行命令は mission-text-runtime.js に実装する。
 */
const MissionTextCompiler = (() => {
  const vocabulary = typeof AbilityVocabulary !== 'undefined' ? AbilityVocabulary : typeof require === 'function' ? require('./ability-vocabulary.js') : null;
  const blocks = typeof AbilityBlocks !== 'undefined' ? AbilityBlocks : require('./ability-blocks.js');
  const normalize = text => (vocabulary ? vocabulary.normalize(text) : String(text || '').normalize('NFKC')).replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
  const rows = { 前列: 'front', 後列: 'back', 中央後列: 'backCenter' };
  const circleNames = { V: 'ヴァンガードサークル', R: 'リアガードサークル', G: 'ガーディアンサークル', order: 'オーダーゾーン' };
  const sourceNames = { 山札: 'deck', 手札: 'hand', ドロップ: 'drop', ソウル: 'soul' };
  const timings = [
    ['このユニットがヴァンガードにアタックした時、','attack','targetV'],
    ['このユニットがアタックしたバトル終了時、','battleEnd'],
    ['このユニットがアタックした時、','attack'],
    ['あなたのバトルフェイズ開始時、','battleStart'],
    ['バトルフェイズ開始時、','battleStart'],
    ['このユニットが登場した時、','enter'],
    ['あなたのターン終了時、','turnEnd']
  ];
  const entryTiming = /^このユニットが((?:(?:中央後列|前列|後列)の)?\([VRG]\))に登場した時、/u;
  const rideTiming = /^このユニットが「([^」]+)」からライドして登場した時、/u;
  const riddenDraw = /^このユニットがライドされた時、あなたが後攻なら、?(\d+)枚引く。$/u;
  const gradedBattleEnd = /^このユニットがグレード(\d+)以上にアタックしたバトル終了時、相手のダメージゾーンが(\d+)枚以上で、このターンにこのユニットが(\d+)回以上アタックしているなら、/u;
  const divineReminder = /\(ディヴァインスキルはあなたの他のカードも含めてファイト中合計1回だけ使える\)$/u;
  const turnPrefix = /^(あなた|自分|相手)のターン中、/u;
  const ownVanguardGate = /^あなたのヴァンガードが「([^」]+)」を含むグレード(\d+)以上なら、/u;
  function readCircle(text) {
    if (text.trim() === 'オーダーゾーン') return {circle: 'order'};
    const match = /^(?:(中央後列|前列|後列)の[ \t]*)?(?:\(([VRG])\)|([VRG]))$/u.exec(text.trim());
    if (!match) return null;
    const [, label, parenthesized, bare] = match, circle = parenthesized || bare;
    if (label && circle !== 'R') return null;
    return {circle, row: rows[label], label};
  }
  function readHeader(line) {
    const match = /^(【ディヴァインスキル】-)?【(起|自|永)】([^:]*):(.*)$/u.exec(line);
    if (!match) return null;
    const [, divine, kind, header, body] = match;
    const tag = /(?:(中央後列|前列|後列)の[ \t]*)?【([^】]+)】/gu;
    if (header.replace(tag, '').trim()) return null;
    const tags = [...header.matchAll(tag)].map(([, row, text]) => (row ? row + 'の' : '') + text.trim());
    const once = tags.includes('ターン1回');
    const zones = tags.filter(text => text !== 'ターン1回').flatMap(text => text.split('/').map(readCircle));
    return {kind, body, divine: Boolean(divine), once, zones: zones.includes(null) ? null : zones};
  }
  function matchesRow(row, slot) {
    return !row || (row === 'backCenter' ? slot === row : slot.startsWith(row));
  }
  function matchesZone(zones, slot) {
    const boardCircles = {vanguard: 'V', guardian: 'G', order: 'order'};
    const circle = boardCircles[slot] || (/^(?:front|back)/u.test(slot) ? 'R' : null);
    return zones.some(zone => zone.circle === circle && matchesRow(zone.row, slot));
  }
  function sequence(source) {
    let rest=source; const steps=[];
    const take=(re,build)=>{const m=re.exec(rest);if(!m)return false;steps.push(build(m));rest=rest.slice(m[0].length);return true;};
    while(rest){
      // 条件に続く文全体は同じ分岐。未対応の条件を読み飛ばさない。
      const condition=/^(相手のヴァンガードがグレード(\d+)以上|あなたの時刻印ゲージが(\d+)枚以上)なら、(?:さらに)?/.exec(rest);
      if(condition){const nested=sequence(rest.slice(condition[0].length));return {steps:[...steps,{op:'if',condition:condition[2]?{kind:'enemyGrade',min:+condition[2]}:{kind:'gauge',min:+condition[3]},steps:nested.steps}],rest:nested.rest};}
      if(take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\((\d+)\)\]することで、/,m=>({op:'cost',zone:({'カウンターブラスト':'damage','ソウルブラスト':'soul','エネルギーブラスト':'energy'})[m[1]],count:+m[2]})))continue;
      if(take(/^【コスト】\[手札から(\d+)枚捨てる\]ことで、/,m=>({op:'cost',zone:'hand',count:+m[1]})))continue;
      if(take(/^【コスト】\[このカードを【レスト】させる\]ことで、/,()=>({op:'restOrder'})))continue;
      if(take(/^あなたの山札から(福音)カードを(\d+)枚(まで)?探し、公開して手札に加え、山札をシャッフルする。/u,m=>({op:'searchOrder',subtype:m[1],count:+m[2],optional:!!m[3]})))continue;
      if(take(/^あなたの、?((?:山札|手札|ドロップ|ソウル)(?:か(?:山札|手札|ドロップ|ソウル))*)から、?(それぞれ別名の)?(魔法カード|セットオーダー(?:カード)?)を(?:合計)?(\d+)枚(まで)?(?:選び|探し)、オーダーゾーンに置く。(?:山札から探したなら、山札をシャッフルする。)?(?:手札から(?:1枚以上)?置いたなら、(\d+)枚引く。)?/u,m=>({
        op:'placeOrder',sources:m[1].split('か').map(source=>sourceNames[source]),distinctNames:!!m[2],
        magicOnly:m[3]==='魔法カード',count:+m[4],optional:!!m[5],drawIfHand:Number(m[6]||0)
      })))continue;
      if(take(/^あなたのドロップから守護者を持たないノーマルユニットを(\d+)枚(まで)?選び、\(R\)にコールする。/u,m=>({op:'call',source:'ドロップ',count:+m[1],optional:!!m[2],normalNonSentinel:true})))continue;
      if(take(/^あなたのユニットを1枚選び、そのターン中、(?:そのユニットの)?パワー([+-]\d+)。/u,m=>({op:'unitPower',amount:+m[1]})))continue;
      if(take(/^そのターン中、あなたは自分のオーダーゾーンの魔法を「魔法師」を含むユニットの能力以外で【レスト】できない。/u,()=>({op:'restrictMagicRest'})))continue;
      if(take(/^このファイト中、この能力を失う。/u,()=>({op:'loseOrderSkill'})))continue;
      if(take(/^あなたの手札から(\d+)枚選び、捨てる。/u,m=>({op:'cost',zone:'hand',count:+m[1]})))continue;
      if(take(/^(?:あなたは)?「([^」]+)」を(\d+)枚(まで)?(?:選び、)?(?:(?:(中央後列|前列|後列)の)?\(R\)に)?コールする。/,m=>({op:'externalCall',name:m[1],count:+m[2],optional:!!m[3],row:rows[m[4]]})))continue;
      if(take(/^あなたの(ドロップ|手札|山札)から、?グレードの合計があなたのダメージゾーンの枚数以下になるように、それぞれ異なるグレードを(\d+)枚まで選び、(?:(中央後列|前列|後列)の)?\(R\)にコールする。/,m=>({op:'call',source:m[1],count:+m[2],optional:true,distinctGrade:true,totalDamage:true,row:rows[m[3]]})))continue;
      if(take(/^あなたの(ドロップ|手札|山札)から、?(?:グレード(\d+)以下の)?(?:ユニット|カード)を(\d+)枚(まで)?選び、(?:(?:(中央後列|前列|後列)の)?\(R\)に)?コールする。/,m=>({op:'call',source:m[1],maxGrade:m[2]===undefined?null:+m[2],count:+m[3],optional:!!m[4],row:rows[m[5]]})))continue;
      if(take(/^あなたの(後列の)?リアガードを(\d+)枚(まで)?選び、そのターン中、そのユニットは後列からでもアタックできる。/,m=>({op:'rearAttack',backOnly:!!m[1],count:+m[2],optional:!!m[3],duration:'turn'})))continue;
      if(take(/^そのターン中、あなたの(後列|前列)のリアガードすべてのパワー([+-]\d+)(?:し、|。)/,m=>({op:'rowPower',row:m[1]==='後列'?'back':'front',amount:+m[2],duration:'turn'})))continue;
      if(take(/^(次の相手のターン終了時まで|そのターン中)、このユニットのグレード([+-]\d+)\/ドライブ([+-]\d+)。/,m=>({op:'stats',grade:+m[2],drive:+m[3],duration:m[1]==='そのターン中'?'turn':'enemyEnd'})))continue;
      if(take(/^そのターン中、このユニットのパワー([+-]\d+)。/,m=>({op:'stats',power:+m[1],duration:'turn'})))continue;
      if(take(/^あなたと相手の、?(前列|後列)のリアガードすべてを退却させ(?:、|る。)/u,m=>({op:'retireBothRows',row:rows[m[1]]})))continue;
      if(take(/^そのバトル終了時、このユニットを【スタンド】させ、そのターン中、ドライブ([+-]\d+)。/u,m=>({
        op:'atBattleEnd',steps:[{op:'standSelf'},{op:'stats',drive:+m[1],duration:'turn'}]
      })))continue;
      if(take(/^このユニットを【スタンド】(?:させる。|させ、(?=.))/u,()=>({op:'standSelf'})))continue;
      if(steps.at(-1)?.op==='standSelf' && take(/^そのターン中、ドライブ([+-]\d+)。/u,m=>({op:'stats',drive:+m[1],duration:'turn'})))continue;
      if(take(/^あなたの、\(R\)か手札から(\d+)枚選び、時刻印ゲージとして表で置く。/,m=>({op:'gauge',count:+m[1]})))continue;
      if(take(/^置いたなら、そのターン中、このユニットは『トリプルドライブ』を得る。/,()=>({op:'ifMoved',steps:[{op:'stats',driveBase:3,duration:'turn'}]})))continue;
      if(take(/^あなたは追加(\d+)ターンを得る。/,m=>({op:'extraTurn',count:+m[1],skip:[],drive:0})))continue;
      if(take(/^その追加ターン中、このユニットのドライブ([+-]\d+)し、その追加ターンではライドフェイズとメインフェイズを行わない。/,m=>({op:'extraOptions',drive:+m[1],skip:['ride','main']})))continue;
      if(take(/^(?:あなたは)?(?:山札から)?(\d+)枚引(?:く。|き、(?=.))/,m=>({op:'draw',count:+m[1]})))continue;
      if(take(/^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。/,m=>({op:m[1]==='ソウルチャージ'?'sc':'cc',count:+m[2]})))continue;
      if(take(/^相手の(?:(中央後列|前列|後列)の)?(?:リアガード|\(R\)のユニット)を(\d+)枚(まで)?選び、(退却させる|バインドする|除外する)。/,m=>({op:'removeRear',count:+m[2],optional:!!m[3],row:rows[m[1]],to:{退却させる:'drop',バインドする:'bind',除外する:'removed'}[m[4]]})))continue;
      break;
    }
    return {steps,rest};
  }
  // 基本種別は登録不要。後続の文が未対応でも種別の説明とは区別する。
  function describeActivation(text) {
    const line = normalize(text), head = readHeader(line);
    const kind = head?.kind || /^\s*(?:【[^】]+】-)?【([起自永])】/u.exec(line)?.[1];
    if (!kind) return '';
    const body = head?.body || '';
    const period = turnPrefix.exec(body)?.[1];
    const timing = /^(.*?(?:した時|された時|開始時|終了時|置かれた時))、/u.exec(body)?.[1];
    const descriptions = {
      起: '【起】自分のメインフェイズに任意で使えます。',
      自: '【自】' + (timing ? '「' + timing + '」' : 'テキストで指定されたタイミング') + 'に発動します。コストや選択がある場合は、使うか選べます。',
      永: '【永】' + (period === '相手' ? '相手のターン中' : period ? '自分のターン中' : '自分・相手のターン中') + '、条件を満たしている間に適用されます。'
    };
    const zones = head?.zones?.length ? head.zones : rideTiming.test(body) || riddenDraw.test(body)
      ? [readCircle('V')] : [readCircle(entryTiming.exec(body)?.[1] || '')].filter(Boolean);
    const zoneText = zones.map(zone => (zone.label ? zone.label + 'の' : '') + circleNames[zone.circle]).join('、');
    return descriptions[kind] + (zoneText ? ' 有効な場所は' + zoneText + 'です。' : '') +
      (head?.once ? ' 【ターン1回】この能力を使えるのは同じターン中に1回です。' : '');
  }
  function compileLine(text) {
    const line=normalize(text);
    const head=readHeader(line);
    const fail=(reason,rest=line)=>({ok:false,text,reason,rest});
    if(!head?.zones)return fail('発動形式が未対応');
    let {body,zones} = head, event = head.kind === '起' ? 'main' : head.kind === '永' ? 'continuous' : null;
    if (head.divine) body = body.replace(divineReminder,'');
    let condition = null, triggerZone = null, targetV = false, rideFrom = null;
    if(event==='continuous'){
      if(!zones.length || head.once || head.divine)return fail('発動形式が未対応');
      if(zones.some(zone=>zone.circle==='order') && body==='このカードの能力でユニットをコールする際、そのコールではコールされたユニットの【自】能力は発動しない。') {
        return {ok:true,text,event,zones,steps:[{op:'suppressCalledAuto'}]};
      }
      const period = turnPrefix.exec(body);
      let statsBody = period ? body.slice(period[0].length) : body;
      const gate = ownVanguardGate.exec(statsBody);
      if (gate) statsBody = statsBody.slice(gate[0].length);
      const stat = /^このユニットの(パワー|シールド)([+-]\d+)(?:\/シールド([+-]\d+))?。(?:\(相手ターンも有効\))?$/.exec(statsBody);
      if (stat) return {ok:true,text,event,zones,
        condition:gate ? {kind:'ownVanguard',name:gate[1],min:+gate[2]} : null,
        steps:[{op:'continuousStats',turn:period?.[1]||'both',stat:stat[1],amount:+stat[2],shield:stat[3]===undefined?null:+stat[3]}]};
      const m=/^あなたのターン中、あなたの時刻印ゲージの「([^」]+)」1枚につき、あなたの前列のリアガードすべてのパワー([+-]\d+)。$/.exec(body);
      if(!m)return fail('永続能力の条件・処理が未対応',body);
      return {ok:true,text,event,zones,steps:[{op:'gaugeAura',name:m[1],amount:+m[2]}]};
    }
    if(head.kind==='自'){
      const starterDraw = riddenDraw.exec(body);
      if (starterDraw && zones.every(zone => zone.circle === 'V')) {
        return {ok:true,text,event:'ridden',zones:[readCircle('V')],condition:{kind:'wentSecond'},
          once:head.once,divine:head.divine,steps:[{op:'draw',count:Number(starterDraw[1])}]};
      }
      const entry = entryTiming.exec(body);
      const ride = rideTiming.exec(body);
      const gradedAttack = gradedBattleEnd.exec(body);
      if (entry || ride) {
        triggerZone = readCircle(entry ? entry[1] : 'V');
        if (!triggerZone || triggerZone.circle === 'G') return fail('発動タイミングが未対応',body);
        if (!zones.length) zones = [triggerZone];
        event = 'enter';
        body = body.slice((entry || ride)[0].length);
        rideFrom = ride?.[1] ?? null;
      } else if (gradedAttack) {
        const [phrase, grade, damage, attacks] = gradedAttack;
        event = 'battleEnd';
        condition = {kind:'gradedAttackEnd',grade:Number(grade),damage:Number(damage),attacks:Number(attacks)};
        body = body.slice(phrase.length);
      } else {
        const timing = timings.find(([phrase]) => body.startsWith(phrase));
        if (!timing) return fail('発動タイミングが未対応',body);
        body = body.slice(timing[0].length);
        event = timing[1];
        targetV = timing[2] === 'targetV';
      }
    }
    if(!zones.length || zones.some(zone=>zone.circle==='G'))return fail('発動形式が未対応');
    // 発動条件はコスト支払いより前に判定。
    const gate=/^(あなたの時刻印ゲージが(\d+)枚以上|相手のヴァンガードがグレード(\d+)以上)なら、/.exec(body);
    if(!condition&&gate){condition=gate[2]?{kind:'gauge',min:+gate[2]}:{kind:'enemyGrade',min:+gate[3]};body=body.slice(gate[0].length);}
    const vanguardGate = ownVanguardGate.exec(body);
    if (!condition && vanguardGate) {
      condition = {kind:'ownVanguard',name:vanguardGate[1],min:+vanguardGate[2]};
      body = body.slice(vanguardGate[0].length);
    }
    const parsed=sequence(body);if(parsed.rest||!parsed.steps.length)return fail('この部分の解釈が未対応',parsed.rest||body);
    const hasStep = (steps, op) => steps.some(step => step.op === op || (step.steps && hasStep(step.steps, op)));
    const includesOrder = zones.some(zone => zone.circle === 'order');
    if (hasStep(parsed.steps,'atBattleEnd') && (event !== 'attack' || includesOrder)) {
      return fail('バトル終了時の処理にはアタック時の能力が必要です',body);
    }
    if (includesOrder && hasStep(parsed.steps,'standSelf')) return fail('スタンドするユニットの有効範囲が未対応',body);
    if (parsed.steps.some(step => ['restOrder','loseOrderSkill'].includes(step.op)) && zones.some(zone => zone.circle !== 'order')) return fail('発動形式が未対応');
    // 追加ターンの修飾を単独で実行しない。
    if(parsed.steps.some((s,i)=>s.op==='extraOptions'&&parsed.steps[i-1]?.op!=='extraTurn'))return fail('追加ターンの参照先がありません',body);
    return {ok:true,text,event,zones,triggerZone,targetV,rideFrom,condition,once:head.once,divine:head.divine,steps:parsed.steps};
  }
  function compileReplacement(execution, source) {
    if (!execution || blocks.split(execution).length !== 1) return null;
    const direct = compileLine(execution);
    if (direct.ok || !source || readHeader(normalize(execution))) return direct;
    // 処理内容の欄では、選択した原文の【自】【起】【永】・サークル・回数制限を引き継げる。
    const original = String(source).normalize('NFKC').replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
    const header = readHeader(original);
    if (!header?.zones) return direct;
    const prefix = original.slice(0, original.length - header.body.length);
    const body = String(execution).normalize('NFKC').trim();
    const inferred = compileLine(prefix + (body.endsWith('。') || body.endsWith(')') ? body : body + '。'));
    if (!inferred.ok) return inferred;
    // 原文で判定できる発動条件が短い入力で失われる場合は、原文の処理を優先する。
    const originalRule = compileLine(source);
    const activation = rule => [rule.event,rule.zones,rule.triggerZone,rule.targetV,rule.rideFrom,rule.condition,
      rule.event === 'continuous' ? rule.steps[0]?.turn : null];
    if (originalRule.ok && JSON.stringify(activation(originalRule)) !== JSON.stringify(activation(inferred))) return direct;
    return inferred;
  }
  function compareSummary(input, source) {
    const text = normalize(input).replace(/\s/g, '').replace(/−/g, '-');
    const continuousSummary = /^リアガードサークルかガーディアンサークルにこの(?:カード|ユニット)がある時、?(?:あなたの)?ヴァンガードが(?:「([^」]+)」|([^「」]+?))を含むグレード(\d+)以上なら、?このユニットのパワー([+-]\d+)\/シールド([+-]\d+)[。.]?\(?相手ターンも有効\)?[。.]?$/u.exec(text);
    if (continuousSummary) {
      const [, quotedName, name, grade, power, shield] = continuousSummary;
      const rule = compileLine(source);
      const step = rule.steps?.[0];
      return rule.ok && rule.event === 'continuous' && rule.zones.length === 2 &&
        ['R','G'].every(circle => rule.zones.some(zone => zone.circle === circle && !zone.row)) &&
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
  function compileNormalOrder(effect) {
    const text = normalize(effect).replace(/ことでプレイできる[!！]/g, 'ことで、');
    const parsed = sequence(text);
    if (parsed.rest || !parsed.steps.length) return null;
    // オーダー自身やバトル中のユニットを参照する処理は、対応するまで実行しない。
    const supported = new Set(['cost', 'draw', 'sc', 'cc', 'unitPower', 'call', 'removeRear', 'rowPower', 'placeOrder', 'searchOrder', 'retireBothRows']);
    if (!parsed.steps.every(step => supported.has(step.op))) return null;
    return {steps: parsed.steps};
  }
  function compile(effect, registrations) {
    return blocks.split(effect).map(text => {
      const entry = registrations?.get(text);
      const rule = compileReplacement(entry?.execution, text);
      if (rule?.ok) return {...rule, text, registered: true};
      const original = compileLine(text);
      if (original.ok || !entry?.notes || entry.notes === text) return original;
      // 旧形式で保存したメモも、現在のコンパイラーで解釈できる場合はそのまま反映する。
      const notes = compileReplacement(entry.notes, text);
      return notes?.ok ? {...notes, text, registered:true} : original;
    });
  }
  return {compileLine,compileReplacement,compareSummary,describeActivation,compile,compileNormalOrder,readHeader,matchesZone,matchesRow};
})();
if(typeof module!=='undefined')module.exports=MissionTextCompiler;
