/* 元カードデータは変更せず、用語辞書とカード単位の確認記録を保存する。 */
(async()=>{
 const $=id=>document.getElementById(id);let cards=[],selected=null;
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const rules=c=>MissionTextCompiler.compile(c.effect||'');
 const executable=c=>{const r=rules(c);return r.length>0&&r.every(x=>x.ok);};
 const done=c=>AbilityVocabulary.reviewed(c)&&executable(c);
 function options(){ $('vocab-options').replaceChildren(...AbilityVocabulary.all().map(r=>new Option(r.meaning,r.term))); }
 function chooseTerm(text){$('vocab-term').value=text;const r=AbilityVocabulary.all().find(r=>r.term.normalize('NFKC')===text.normalize('NFKC'));$('vocab-meaning').value=r?.meaning||'';$('vocab-canonical').value=r?.canonical||text;}
 function render(){
  const q=$('ability-card-search').value.trim().normalize('NFKC').toLowerCase(),filter=$('ability-filter').value;
  const found=cards.filter(c=>(c.name+' '+c.cardId).normalize('NFKC').toLowerCase().includes(q)&&(filter==='all'||(filter==='done'?done(c):!done(c))));
  $('ability-load-status').textContent=`${found.length}件（先頭60件を表示。カード名・番号で絞り込めます）`;
  $('ability-card-results').replaceChildren(...found.slice(0,60).map(c=>{const b=el('button','');b.type='button';if(c.image){const img=document.createElement('img');img.src=c.image;img.alt=c.name;img.loading='lazy';b.append(img);}b.append(el('span',c.name+' / '+c.cardId),el('small',done(c)?'処理済み':'未処理'));b.onclick=()=>{selected=c;detail();};return b;}));
 }
 function detail(){
  if(!selected)return;$('ability-selected').replaceChildren(el('h3',selected.name+' / '+selected.cardId));
  $('ability-parts').replaceChildren();const rr=rules(selected);
  rr.forEach(r=>{const box=el('section','');box.className='ability-line';const activation=MissionTextCompiler.describeActivation(r.text);if(activation)box.append(el('p','基本ルール（登録不要）：'+activation));box.append(el('p',r.ok?'解釈済み：発動条件と処理を読み取れます':'未対応部分あり：'+r.reason));
   box.append(el('p',r.text));
   const table=el('table','');table.className='ability-candidates';box.append(el('h4','登録が必要そうな専門用語'));box.append(el('p','登録済み用語・基本動作・日本語の条件表現は除外しています。未知の専門用語だけ確認してください。'));const head=el('tr','');head.append(el('th','用語・表現'),el('th','分類・登録状態'),el('th','意味'));table.append(head);
   const candidates=AbilityVocabulary.candidates(r.text);if(!candidates.length)box.append(el('p','追加登録が必要そうな用語はありません。能力全体の対応状況は別途表示します。'));for(const t of candidates){const tr=el('tr',''),cell=el('td',''),b=el('button',t.term);b.type='button';b.onclick=()=>{chooseTerm(t.term);$('vocab-term').focus();$('vocab-term').scrollIntoView({block:'center',behavior:'smooth'});};cell.append(b);tr.append(cell,el('td',t.kind+' / '+(t.entry?'登録済み':'未登録候補')),el('td',t.entry?.meaning||'未設定'));table.append(tr);}box.append(table);
   if(!r.ok)box.append(el('pre','文章全体の処理は未対応（用語の再登録は不要）：'+r.rest));$('ability-parts').append(box);
  });
  const blockers=$('ability-blockers');blockers.replaceChildren();
  const failures=rr.map((r,i)=>({...r,number:i+1})).filter(r=>!r.ok);
  if(!rr.length){
   blockers.append(el('strong','登録できない理由：このカードの効果テキストが空です。'),el('p','カード登録画面で効果テキストを確認・保存し、更新したカードJSONを読み込んでください。'));
  }else if(failures.length){
   blockers.append(el('strong',`登録できない理由：${rr.length}件中${failures.length}件の能力を最後まで解釈できません。`));
   const advice={
    '発動形式が未対応':'能力の先頭の形式（【起】【自】【永】、有効な領域、区切り）を読み取れません。原文に入力漏れがなければ、この表記を読み取る処理の追加が必要です。',
    '発動タイミングが未対応':'いつ発動するかを読み取る処理が、この文章の書き方に対応していません。タイミングの判定処理の追加が必要です。',
    '永続能力の条件・処理が未対応':'【永】は認識していますが、その後の適用条件や効果の組み合わせに対応していません。条件・効果を判定する処理の追加が必要です。',
    '追加ターンの参照先がありません':'追加ターンの条件を結び付ける先を読み取れません。原文を確認し、正しければ文章同士を結び付ける処理の追加が必要です。'
   };
   for(const r of failures){const section=el('section','');section.append(el('h4',`能力${r.number}：${r.reason}`),el('p','読み取れなかった箇所：'),el('pre',r.rest||r.text),el('p','必要な対応：'+(advice[r.reason]||'この文の対象・条件・動作の組み合わせを読み取る処理が未対応です。原文に間違いがなければ、システム側の文章解釈・実行処理の追加が必要です。')));const full=el('details','');full.append(el('summary','この能力の全文を見る'),el('pre',r.text));section.append(full);blockers.append(section);}
   blockers.append(el('p','基本用語の再登録やページ更新だけでは解消しません。既存のカード専用処理で動く能力でも、この画面の共通判定が未対応の場合があります。'));
  }else blockers.append(el('p','登録を妨げる未対応箇所はありません。内容を確認して下のボタンを押してください。'));
  blockers.classList.toggle('is-ready',rr.length>0&&!failures.length);
  $('ability-review').disabled=!executable(selected);
  $('ability-review-status').textContent=done(selected)?'処理済み：この能力文と辞書で確認・登録されています。':executable(selected)?'未処理：解釈可能です。内容を確認して登録してください。':'未処理：未対応の文章があります。用語の意味だけでは能力全体の実行は確定できません。';
 }
 $('ability-card-search').oninput=render;$('ability-filter').onchange=render;
 $('vocab-term').oninput=()=>chooseTerm($('vocab-term').value);
 $('vocab-save').onclick=()=>{try{AbilityVocabulary.save({term:$('vocab-term').value.trim(),meaning:$('vocab-meaning').value.trim(),canonical:$('vocab-canonical').value.trim()});options();render();detail();$('ability-review-status').textContent+=' 用語を保存しました。同じ用語は他のカードにも自動適用されます。';}catch(e){$('ability-review-status').textContent=e.message;}};
 $('ability-review').onclick=()=>{if(!selected||!executable(selected))return;try{AbilityVocabulary.mark(selected);render();detail();}catch(e){$('ability-review-status').textContent='保存できませんでした：'+e.message;}};
 function download(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 $('vocab-export').onclick=()=>download(AbilityVocabulary.exportData(),'ability-card-settings.json');
 $('vocab-import').onchange=async e=>{try{if(!e.target.files[0])return;AbilityVocabulary.importData(JSON.parse(await e.target.files[0].text()));options();render();detail();}catch(err){$('ability-review-status').textContent=err.message;}finally{e.target.value='';}};
 function load(data){const list=Array.isArray(data)?data:data.cards;if(!Array.isArray(list))throw Error('カードJSONの形式を確認してください');cards=list.filter(c=>c&&typeof c.cardId==='string'&&typeof c.name==='string');render();}
 $('ability-card-file').onchange=async e=>{try{if(e.target.files[0])load(JSON.parse(await e.target.files[0].text()));}catch(err){$('ability-load-status').textContent=err.message;}finally{e.target.value='';}};
 try{AbilityVocabulary.setKnownTerms(await AbilityTerms.load());}catch(e){console.warn('従来の用語辞書の確認に失敗',e);}
 window.addEventListener('ability-terms-saved',e=>{AbilityVocabulary.setKnownTerms(e.detail);detail();});
 options();try{const r=await CardCatalog.fetch('../VGカードリスト/cards_data.json',{cache:'no-store'});if(!r.ok)throw Error('読み込み失敗');load(await r.json());}catch{$('ability-load-status').textContent='自動読み込みできませんでした。「別のカードJSONを読み込む」から分割前のバックアップJSONを選択してください。';}
})();
