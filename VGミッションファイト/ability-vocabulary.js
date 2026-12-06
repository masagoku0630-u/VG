/* カード間で共有する用語・意味。長い一致を優先し、置換は一度だけ行う。 */
const AbilityVocabulary = (() => {
 const key='vanguard.abilityVocabulary.v1', reviewKey='vanguard.abilityReviews.v1';
 const norm=s=>String(s||'').normalize('NFKC');
 const defaults=[
 ['エネルギーブラスト','指定した数のエネルギーを消費する'],
 ['カウンターブラスト','ダメージの表向きカードを指定枚数裏向きにする'],
 ['カウンターチャージ','ダメージの裏向きカードを指定枚数表向きにする'],
 ['ソウルブラスト','ソウルから指定枚数をドロップに置く'],
 ['ソウルチャージ','山札の上から指定枚数をソウルに置く'],
 ['バインド','バインドゾーンに置く'],['退却','ドロップゾーンに置く'],['除外','ゲーム外に置く'],
 ['コール','指定のリアガードサークルに置く'],['ライド','ヴァンガードに重ねる'],
 ['アタックした時','アタック時に発動する'],['登場した時','登場時に発動する'],
 ['バトルフェイズ開始時','バトルフェイズ開始時に発動する'],['ターン終了時','ターン終了時に発動する'],
 ['したとき','直前の行動が起きた時（発動タイミング）','した時'],
 ['なら','前の条件が成立した場合に後の処理を行う'],['することで','前のコストを支払った場合に後の処理を行う'],
 ['そのターン中','現在のターンの終了まで有効'],['ターン1回','そのターンに1回だけ使用できる'],
 ['ディヴァインスキル','ファイト中1回だけ使用できる'],['パワー','ユニットのパワー'],['シールド','ガード時のシールド値']
 ].map(([term,meaning,canonical=term])=>({term,meaning,canonical}));
 const code=typeof AbilityVocabularyData!=='undefined'?AbilityVocabularyData:typeof require==='function'?require('./ability-vocabulary-data.js'):[];
 function validate(rows){
  if(!Array.isArray(rows)||rows.length>2000)throw Error('用語一覧の形式を確認してください');
  const used=new Set();for(const r of rows){if(!r||['term','meaning','canonical'].some(k=>typeof r[k]!=='string'||!r[k].trim())||used.has(norm(r.term)))throw Error('用語・意味・処理表現を入力し、用語の重複をなくしてください');used.add(norm(r.term));}return rows;
 }
 function saved(){try{return validate(JSON.parse(localStorage.getItem(key)||'[]'));}catch(e){if(typeof localStorage!=='undefined')console.warn('用語辞書の読み込みに失敗',e);return [];}}
 function all(){const m=new Map();for(const r of [...defaults,...validate(code),...saved()])m.set(norm(r.term),r);return [...m.values()];}
 function save(row){const rows=saved().filter(r=>norm(r.term)!==norm(row.term));rows.push(row);localStorage.setItem(key,JSON.stringify(validate(rows)));}
 function split(text,rows=all()){
  const source=norm(text), words=rows.slice().sort((a,b)=>norm(b.term).length-norm(a.term).length);const out=[];let pending='';
  for(let i=0;i<source.length;){const r=words.find(r=>source.startsWith(norm(r.term),i));if(r){if(pending){out.push({text:pending});pending='';}out.push({text:source.slice(i,i+norm(r.term).length),entry:r});i+=norm(r.term).length;}else pending+=source[i++];}if(pending)out.push({text:pending});return out;
 }

 // ミッションの基本動作・属性・領域は登録を要求しない。
 const builtins = new Set(('スタンド レスト アタック ブースト ガード インターセプト ペルソナライド ライド コール ノーマルコール スペリオルコール スペリオルライド クリティカル ドロー フロント ヒール オーバー トリガー クリティカルトリガー ドロートリガー フロントトリガー ヒールトリガー オーバートリガー スタンドトリガー ドライブチェック ダメージチェック ツインドライブ トリプルドライブ グレード パワー シールド ドライブ ユニット ノーマルユニット トリガーユニット リアガード ヴァンガード ガーディアン サークル ヴァンガードサークル リアガードサークル ガーディアンサークル ライドデッキ メインデッキ デッキ ソウル ドロップ バインド オーダー オーダーゾーン ダメージ ダメージゾーン バインドゾーン トリガーゾーン トリガーチェックゾーン エネルギー エネルギージェネレーター エネルギーチャージ エネルギーブラスト ノーマルオーダー セットオーダー ブリッツオーダー スキル コスト シャッフル ターン ファイト スタンドフェイズ ドローフェイズ ライドフェイズ メインフェイズ バトルフェイズ エンドフェイズ').split(' '));
 let inheritedTerms=[];
 function setKnownTerms(rows){inheritedTerms=rows.flatMap(r=>[r.name,...(r.aliases||[])]).filter(Boolean).map(norm);}
 // 抽出は未知の専門語だけ。日本語の条件文を用語として登録させない。
 function candidates(text,rows=all()){
  const source=norm(text), known=new Set([...builtins,...inheritedTerms,...rows.map(r=>norm(r.term))]);
  const found=new Map();
  const masked=source.replace(/「[^」]*」/g,m=>' '.repeat(m.length));
  const add=(term,index)=>{term=term.trim();if(!term||known.has(term)||found.has(term))return;found.set(term,{term,kind:'未登録の専門用語候補',index});};
  for(const m of masked.matchAll(/[一-龯々]*[ァ-ヶー][ァ-ヶー・=＝]+/g)){
    // 「このユニット」「相手のグレード」等から取得した基本名詞を除外。
    add(m[0],m.index);
  }
  for(const m of masked.matchAll(/【([^】]+)】/g)){
    const term=m[1];
    if(/^(起|自|永|コスト|ターン\d+回|\d+)$/.test(term)||/[()]/.test(term))continue;
    add(term,m.index);
  }
  return [...found.values()].sort((a,b)=>a.index-b.index);
 }

 function normalize(text){return split(text).map(s=>s.entry?s.entry.canonical:s.text).join('').replace(/したとき/g,'した時');}
 function reviews(){try{return JSON.parse(localStorage.getItem(reviewKey)||'{}');}catch{return {};}}
 const signature=card=>JSON.stringify([card.effect||'',all()]);
 function mark(card){const r=reviews();r[card.cardId]=signature(card);localStorage.setItem(reviewKey,JSON.stringify(r));}
 function reviewed(card){return reviews()[card.cardId]===signature(card);}
 function exportData(){return {version:1,terms:saved(),reviews:reviews()};}
 function importData(data){if(data.version!==1||!data.reviews||typeof data.reviews!=='object'||Array.isArray(data.reviews)||Object.values(data.reviews).some(v=>typeof v!=='string'))throw Error('登録データの形式が違います');validate(data.terms);localStorage.setItem(key,JSON.stringify(data.terms));localStorage.setItem(reviewKey,JSON.stringify(data.reviews));}
 return {all,save,split,candidates,setKnownTerms,normalize,mark,reviewed,exportData,importData,validate};
})();
if(typeof module!=='undefined')module.exports=AbilityVocabulary;
