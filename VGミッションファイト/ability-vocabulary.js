/* カード間で共有する用語・意味。長い一致を優先し、置換は一度だけ行う。 */
const AbilityVocabulary = (() => {
 const key='vanguard.abilityVocabulary.v1', aiKey='vanguard.aiVocabulary.v1', reviewKey='vanguard.abilityReviews.v1';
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
 function validateAI(rows){
  if(!Array.isArray(rows)||rows.length>2000)throw Error('AI用語一覧の形式を確認してください');
  const used=new Set();
  return rows.map(row=>{
   if(typeof row?.term!=='string'||!row.term.trim()||typeof row.meaning!=='string'||!row.meaning.trim()||used.has(norm(row.term.trim())))throw Error('用語と意味を入力し、用語の重複をなくしてください');
   used.add(norm(row.term.trim()));
   return {term:row.term.trim(),meaning:row.meaning.trim()};
  });
 }
 function aiTerms(){
  try{return validateAI(JSON.parse(localStorage.getItem(aiKey)||'[]'));}
  catch(error){if(typeof localStorage!=='undefined')console.warn('AI用語辞書の読み込みに失敗',error);return [];}
 }
 function saveAI(row){
  const [entry]=validateAI([row]);
  const rows=aiTerms().filter(item=>norm(item.term)!==norm(entry.term));
  rows.push(entry);
  localStorage.setItem(aiKey,JSON.stringify(validateAI(rows)));
 }
 function split(text,rows=all()){
  const source=norm(text), words=rows.slice().sort((a,b)=>norm(b.term).length-norm(a.term).length);const out=[];let pending='';
  for(let i=0;i<source.length;){const r=words.find(r=>source.startsWith(norm(r.term),i));if(r){if(pending){out.push({text:pending});pending='';}out.push({text:source.slice(i,i+norm(r.term).length),entry:r});i+=norm(r.term).length;}else pending+=source[i++];}if(pending)out.push({text:pending});return out;
 }

 // ミッションの基本動作・属性・領域は登録を要求しない。
 const builtins = new Set(('スタンド レスト アタック ブースト ガード インターセプト ペルソナライド ライド コール ノーマルコール スペリオルコール スペリオルライド クリティカル ドロー フロント ヒール オーバー トリガー クリティカルトリガー ドロートリガー フロントトリガー ヒールトリガー オーバートリガー スタンドトリガー ドライブチェック ダメージチェック ツインドライブ トリプルドライブ グレード パワー シールド ドライブ ユニット ノーマルユニット トリガーユニット リアガード ヴァンガード ガーディアン サークル ヴァンガードサークル リアガードサークル ガーディアンサークル ライドデッキ メインデッキ デッキ ソウル ドロップ バインド オーダー オーダーゾーン ダメージ ダメージゾーン バインドゾーン トリガーゾーン トリガーチェックゾーン エネルギー エネルギージェネレーター エネルギーチャージ エネルギーブラスト ノーマルオーダー セットオーダー ブリッツオーダー スキル コスト シャッフル ターン ファイト スタンドフェイズ ドローフェイズ ライドフェイズ メインフェイズ バトルフェイズ エンドフェイズ '+
  'カード ユニットカード オーダーカード セットオーダーカード バトル プレイ ヒット ゾーン ドロップゾーン 手札 山札 相手ターン 自分ターン 各ターン 追加ターン 指定カード 指定ユニット ノーマルライド トークン マーカー クレスト ルール').split(' '));
 let inheritedTerms=[];
 function setKnownTerms(rows){inheritedTerms=rows.flatMap(r=>[r.name,...(r.aliases||[])]).filter(Boolean).map(norm);}
 // 抽出は未知の専門語だけ。日本語の条件文を用語として登録させない。
 function candidates(text,rows=all()){
  const source=norm(text), known=new Set([...builtins,...inheritedTerms,...rows.map(r=>norm(r.term)),...aiTerms().map(r=>norm(r.term))]);
  const found=new Map();
  const masked=source.replace(/「[^」]*」/g,m=>' '.repeat(m.length));
  const add=(term,index)=>{term=term.trim();if(!term||known.has(term)||found.has(term))return;found.set(term,{term,kind:'未登録の専門用語候補',index});};
  for(const m of masked.matchAll(/[一-龯々]*[ァ-ヶー][ァ-ヶー・=＝]+/g)){
    // 「2回プレイ」「3枚バインド」など、数え方が用語の一部として抽出されるのを防ぐ。
    const countPrefix=/^(?:枚数|回数|枚|回)(?:以上|以下|まで)?/u.exec(m[0]);
    const word=countPrefix ? m[0].slice(countPrefix[0].length) : m[0];
    if(countPrefix && (known.has(word) || /\d/u.test(masked.charAt(m.index-1)))) {
      add(word,m.index+countPrefix[0].length);
    } else if (/^(中|前|後)[ァ-ヶー]/u.test(m[0]) && known.has(m[0].slice(1)) && /(?:ターン|フェイズ|バトル|チェック)$/u.test(masked.slice(0,m.index))) {
      // 「ターン中ドライブチェック」などの時期を指定する助詞を分ける。
      add(m[0].slice(1),m.index+1);
    } else add(m[0],m.index);
  }
  for(const m of masked.matchAll(/【([^】]+)】/g)){
    const term=m[1];
    if(/^(起|自|永|コスト|ターン\d+回|\d+)$/.test(term)||/[()]/.test(term)||
        term.split('/').every(zone => /^(?:(?:中央後列|前列|後列)の)?R$|^[VG]$/u.test(zone.trim())))continue;
    add(term,m.index);
  }
  return [...found.values()].sort((a,b)=>a.index-b.index);
 }

 function normalize(text){return split(text).map(s=>s.entry?s.entry.canonical:s.text).join('').replace(/したとき/g,'した時');}
 let reviewSignatures = new Map();
 const signature=card=>JSON.stringify([card.effect||'',all()]);
 const reviewStorage = (operation, write = false) =>
  BrowserData.request('vanguard.abilityReviews','cards',operation,{write,keyPath:'cardId'});
 function readReviewEntries(reviews) {
  if (!reviews || typeof reviews !== 'object' || Array.isArray(reviews) ||
    Object.values(reviews).some(value=>typeof value !== 'string')) throw Error('能力の確認記録の形式が違います。');
  return Object.entries(reviews);
 }
 async function loadReviews() {
  const raw = localStorage.getItem(reviewKey);
  const legacy = raw === null ? [] : readReviewEntries(JSON.parse(raw));
  if (legacy.length) {
   await reviewStorage(store=>{
    const request = store.getAllKeys();
    request.onsuccess = () => {
     const stored = new Set(request.result);
     for (const [cardId, signature] of legacy) {
      if (!stored.has(cardId)) store.put({cardId,signature});
     }
    };
    return request;
   },true);
  }
  const records = await reviewStorage(store=>store.getAll());
  reviewSignatures = new Map(records.map(({cardId,signature})=>[cardId,signature]));
  // 読み込み中に別のタブで更新された場合は、新しい記録を次回の移行に残す。
  if (raw !== null && localStorage.getItem(reviewKey) === raw) localStorage.removeItem(reviewKey);
 }
 async function mark(card) {
  const entry = {cardId:card.cardId,signature:signature(card)};
  await reviewStorage(store=>store.put(entry),true);
  reviewSignatures.set(entry.cardId,entry.signature);
 }
 function reviewed(card) {
  const savedSignature = reviewSignatures.get(card.cardId);
  return savedSignature !== undefined && savedSignature === signature(card);
 }
 async function exportData() {
  await loadReviews();
  return {version:1,terms:saved(),aiTerms:aiTerms(),reviews:Object.fromEntries(reviewSignatures)};
 }
 async function importData(data) {
  if (data.version !== 1) throw Error('登録データの形式が違います。');
  const entries = readReviewEntries(data.reviews);
  validate(data.terms);
  const importedAI=data.aiTerms===undefined?null:validateAI(data.aiTerms);
  localStorage.setItem(key,JSON.stringify(data.terms));
  if(importedAI!==null)localStorage.setItem(aiKey,JSON.stringify(importedAI));
  await reviewStorage(store=>{
   let request = store.clear();
   for (const [cardId,signature] of entries) request = store.put({cardId,signature});
   return request;
  },true);
  reviewSignatures = new Map(entries);
 }
 return {all,save,aiTerms,saveAI,split,candidates,setKnownTerms,normalize,loadReviews,mark,reviewed,exportData,importData,validate};
})();
if(typeof module!=='undefined')module.exports=AbilityVocabulary;
