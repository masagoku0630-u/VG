/* カード名に依存しない能力文コンパイラー。
 * compileLine → timing / zones / condition / steps（共通命令）。
 * 文を先頭からすべて消費できた場合だけ実行可能。未知の残りは diagnostics に返す。
 * 新しい構文は statements に追加し、実行命令は mission-text-runtime.js に実装する。
 */
const MissionTextCompiler = (() => {
  const vocabulary = typeof AbilityVocabulary !== 'undefined' ? AbilityVocabulary : typeof require === 'function' ? require('./ability-vocabulary.js') : null;
  const normalize = text => (vocabulary ? vocabulary.normalize(text) : String(text || '').normalize('NFKC')).replace(/\r/g, '').trim();
  function sequence(source) {
    let rest=source; const steps=[];
    const take=(re,build)=>{const m=re.exec(rest);if(!m)return false;steps.push(build(m));rest=rest.slice(m[0].length);return true;};
    while(rest){
      // 条件に続く文全体は同じ分岐。未対応の条件を読み飛ばさない。
      const condition=/^(相手のヴァンガードがグレード(\d+)以上|あなたの時刻印ゲージが(\d+)枚以上)なら、(?:さらに)?/.exec(rest);
      if(condition){const nested=sequence(rest.slice(condition[0].length));return {steps:[...steps,{op:'if',condition:condition[2]?{kind:'enemyGrade',min:+condition[2]}:{kind:'gauge',min:+condition[3]},steps:nested.steps}],rest:nested.rest};}
      if(take(/^【コスト】\[【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\((\d+)\)\]することで、/,m=>({op:'cost',zone:({'カウンターブラスト':'damage','ソウルブラスト':'soul','エネルギーブラスト':'energy'})[m[1]],count:+m[2]})))continue;
      if(take(/^【コスト】\[手札から(\d+)枚捨てる\]ことで、/,m=>({op:'cost',zone:'hand',count:+m[1]})))continue;
      if(take(/^(?:あなたは)?「([^」]+)」を(\d+)枚(まで)?(?:選び、)?(?:\(R\)に)?コールする。/,m=>({op:'externalCall',name:m[1],count:+m[2],optional:!!m[3]})))continue;
      if(take(/^あなたの(ドロップ|手札|山札)から、?グレードの合計があなたのダメージゾーンの枚数以下になるように、それぞれ異なるグレードを(\d+)枚まで選び、\(R\)にコールする。/,m=>({op:'call',source:m[1],count:+m[2],optional:true,distinctGrade:true,totalDamage:true})))continue;
      if(take(/^あなたの(ドロップ|手札|山札)から、?(?:グレード(\d+)以下の)?(?:ユニット|カード)を(\d+)枚(まで)?選び、(?:\(R\)に)?コールする。/,m=>({op:'call',source:m[1],maxGrade:m[2]===undefined?null:+m[2],count:+m[3],optional:!!m[4]})))continue;
      if(take(/^あなたの(後列の)?リアガードを(\d+)枚(まで)?選び、そのターン中、そのユニットは後列からでもアタックできる。/,m=>({op:'rearAttack',backOnly:!!m[1],count:+m[2],optional:!!m[3],duration:'turn'})))continue;
      if(take(/^そのターン中、あなたの(後列|前列)のリアガードすべてのパワー([+-]\d+)(?:し、|。)/,m=>({op:'rowPower',row:m[1]==='後列'?'back':'front',amount:+m[2],duration:'turn'})))continue;
      if(take(/^(次の相手のターン終了時まで|そのターン中)、このユニットのグレード([+-]\d+)\/ドライブ([+-]\d+)。/,m=>({op:'stats',grade:+m[2],drive:+m[3],duration:m[1]==='そのターン中'?'turn':'enemyEnd'})))continue;
      if(take(/^そのターン中、このユニットのパワー([+-]\d+)。/,m=>({op:'stats',power:+m[1],duration:'turn'})))continue;
      if(take(/^あなたの、\(R\)か手札から(\d+)枚選び、時刻印ゲージとして表で置く。/,m=>({op:'gauge',count:+m[1]})))continue;
      if(take(/^置いたなら、そのターン中、このユニットは『トリプルドライブ』を得る。/,()=>({op:'ifMoved',steps:[{op:'stats',driveBase:3,duration:'turn'}]})))continue;
      if(take(/^あなたは追加(\d+)ターンを得る。/,m=>({op:'extraTurn',count:+m[1],skip:[],drive:0})))continue;
      if(take(/^その追加ターン中、このユニットのドライブ([+-]\d+)し、その追加ターンではライドフェイズとメインフェイズを行わない。/,m=>({op:'extraOptions',drive:+m[1],skip:['ride','main']})))continue;
      if(take(/^(?:あなたは)?(?:山札から)?(\d+)枚引く。/,m=>({op:'draw',count:+m[1]})))continue;
      if(take(/^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。/,m=>({op:m[1]==='ソウルチャージ'?'sc':'cc',count:+m[2]})))continue;
      if(take(/^相手のリアガードを(\d+)枚(まで)?選び、(退却させる|バインドする|除外する)。/,m=>({op:'removeRear',count:+m[1],optional:!!m[2],to:{退却させる:'drop',バインドする:'bind',除外する:'removed'}[m[3]]})))continue;
      break;
    }
    return {steps,rest};
  }
  // 基本種別は登録不要。後続の文が未対応でも種別の説明とは区別する。
  function describeActivation(text) {
    const line=normalize(text),kind=line.match(/【(起|自|永)】/)?.[1];
    if(kind==='起')return '【起】自分のメインフェイズ中に使用する能力。後続の条件・コストも確認します。';
    if(kind==='自'){
      const timing=line.match(/:(.*?(?:した時|された時|開始時|終了時|置かれた時))、/)?.[1];
      return '【自】'+(timing?timing+'に発動する能力。':'後続の文で指定されたタイミングに発動する能力。')+'後続の条件・処理は別に判定します。';
    }
    if(kind==='永')return '【永】'+(/(?:あなた|自分)のターン中/.test(line)?'自分のターン中のみ':/相手のターン中/.test(line)?'相手のターン中のみ':'自分・相手の両方のターンで')+'、有効な領域にあり条件を満たしている間、継続して適用します。';
    return '';
  }
  function compileLine(text) {
    const line=normalize(text);
    const head=/^(【ディヴァインスキル】-)?【(起|自|永)】【(\([VR]\)(?:\/\([VR]\))*)】(【ターン1回】)?:(.*)$/.exec(line);
    const fail=(reason,rest=line)=>({ok:false,text,reason,rest});
    if(!head)return fail('発動形式が未対応');
    let body=head[5],event=head[2]==='起'?'main':head[2]==='永'?'continuous':null,condition=null;
    if(event==='continuous'){
      const stat=/^(?:(あなた|自分|相手)のターン中、)?このユニットの(パワー|シールド)([+-]\d+)(?:\/シールド([+-]\d+))?。$/.exec(body);
      if(stat)return {ok:true,text,event,zones:head[3],steps:[{op:'continuousStats',turn:stat[1]||'both',stat:stat[2],amount:+stat[3],shield:stat[4]===undefined?null:+stat[4]}]};
      const m=/^あなたのターン中、あなたの時刻印ゲージの「([^」]+)」1枚につき、あなたの前列のリアガードすべてのパワー([+-]\d+)。$/.exec(body);
      if(!m)return fail('永続能力の条件・処理が未対応',body);
      return {ok:true,text,event,zones:head[3],steps:[{op:'gaugeAura',name:m[1],amount:+m[2]}]};
    }
    if(head[2]==='自'){
      const timings=[['このユニットがヴァンガードにアタックした時、','attack','targetV'],['このユニットがアタックしたバトル終了時、','battleEnd'],['このユニットがアタックした時、','attack'],['あなたのバトルフェイズ開始時、','battleStart'],['バトルフェイズ開始時、','battleStart'],['このユニットが登場した時、','enter'],['あなたのターン終了時、','turnEnd']];
      const t=timings.find(t=>body.startsWith(t[0]));if(!t)return fail('発動タイミングが未対応',body);body=body.slice(t[0].length);event=t[1];condition=t[2]?{kind:t[2]}:null;
    }
    // 発動条件はコスト支払いより前に判定。
    const gate=/^(あなたの時刻印ゲージが(\d+)枚以上|相手のヴァンガードがグレード(\d+)以上)なら、/.exec(body);
    if(gate){condition=gate[2]?{kind:'gauge',min:+gate[2]}:{kind:'enemyGrade',min:+gate[3]};body=body.slice(gate[0].length);}
    const parsed=sequence(body);if(parsed.rest||!parsed.steps.length)return fail('この部分の解釈が未対応',parsed.rest||body);
    // 追加ターンの修飾を単独で実行しない。
    if(parsed.steps.some((s,i)=>s.op==='extraOptions'&&parsed.steps[i-1]?.op!=='extraTurn'))return fail('追加ターンの参照先がありません',body);
    return {ok:true,text,event,zones:head[3],condition,once:!!head[4],divine:!!head[1],steps:parsed.steps};
  }
  return {compileLine,describeActivation,compile:effect=>String(effect||'').split(/\r?\n/).filter(s=>s.trim()).map(compileLine)};
})();
if(typeof module!=='undefined')module.exports=MissionTextCompiler;
