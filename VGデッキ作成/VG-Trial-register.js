/* 商品のカードに加え、エネルギージェネレーターの全絵柄を選べるようにする。 */
(()=>{
 const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),area=$('recipeRegistration');let rows=[],products=[],selectedId=params.get('deck')||'',catalog=[]; const productCode=()=>rows.find(r=>r.id===selectedId)?.productCode||selectedId; const normalize=s=>String(s).replace(/[\s　]/g,'');
 const matchesProduct = card => getCardSet(card.cardId) === productCode();
 const filterCard = card => matchesProduct(card) || VGDeckRules.isEnergyGenerator(card);
 let catalogPromise;
 function loadCatalog() {
   catalogPromise ??= CardCatalog.fetch('../VGカードリスト/cards_data.json').then(async response => {
     if (!response.ok) throw Error('カードJSONを読み込めません');
     const data = await response.json();
     if (!Array.isArray(data)) throw Error('カードデータの形式が不正です。');
     return catalog = data;
   }).catch(error => { catalogPromise = undefined; throw error; });
   return catalogPromise;
 }
 area.innerHTML='<h2>構築済みデッキの商品選択</h2><div id="trialCovers" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px"></div><label hidden>商品名 <select id="trialProduct"><option value="">選択してください</option></select></label><p>商品情報にある構築済みデッキを表示します。表紙を選択してください。国家は収録カード数から自動判定します（同数・未登録の場合は選択してください）。</p><label>国家 <select id="trialNation"></select></label><label>クラン <select id="trialClan"></select></label><button id="trialOpen" type="button">この商品のカードで登録する</button><label><input id="trialPublish" type="checkbox">公開側の「トライアルデッキから作成」に表示する</label><button type="button" id="trialExport">保存済みの全商品をJSONに書き出す</button><label>以前のJSONを取り込む<input id="trialImport" type="file" accept=".json"></label><p id="trialStatus" role="status"></p>';
 const nations=['ドラゴンエンパイア','ダークステイツ','ブラントゲート','ケテルサンクチュアリ','ストイケイア','リリカルモナステリオ'];$('trialNation').add(new Option('国家を選択',''));for(const n of nations)$('trialNation').add(new Option(n));for(const c of VGDeckRules.clans)$('trialClan').add(new Option(c));
 if(!selectedId)for(const el of area.parentElement.children)if(el!==area&&el.tagName!=='H1')el.hidden=true;
 async function choose() {
   const chosen = $('trialProduct').value;
   const r = rows.find(row => row.id === chosen);
   if (!r) return;
   $('trialOpen').disabled = true;
   $('trialStatus').textContent = '収録カードを確認しています。';
   try {
     const data = await loadCatalog();
     if ($('trialProduct').value !== chosen) return;
     const counts = new Map();
     const names = r.cardNames && new Set(r.cardNames.map(normalize));
     for (const card of data) {
       if (getCardSet(card.cardId) !== (r.productCode || r.id) || (names && !names.has(normalize(card.name)))) continue;
       for (const nation of Array.isArray(card.nation) ? card.nation : [card.nation]) {
         if (nations.includes(nation)) counts.set(nation, (counts.get(nation) || 0) + 1);
       }
     }
     const ranked = [...counts].sort((a, b) => b[1] - a[1]);
     $('trialNation').value = ranked.length && (!ranked[1] || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : (r.nation || '');
     $('trialStatus').textContent = ranked.length
       ? '国家の収録カード数：' + ranked.map(([nation, count]) => nation + ' ' + count + '枚').join(' / ')
       : '該当商品のカードが未登録です。カード登録後に候補が表示されます。';
     $('trialClan').value = r.clan || VGDeckRules.clans[0];
     $('trialNation').parentElement.hidden = r.regulation !== 'Dスタンダード';
     $('trialClan').parentElement.hidden = r.regulation === 'Dスタンダード';
     $('trialPublish').checked = !!r.published;
     $('trialOpen').disabled = false;
   } catch (error) {
     if ($('trialProduct').value === chosen) $('trialStatus').textContent = error.message;
   }
 }
 $('trialProduct').onchange=choose;
 $('trialOpen').onclick=()=>{const id=$('trialProduct').value;if(!id){$('trialStatus').textContent='商品を選んでください';return;}location.href='../登録・開発/VG-Trial-register.html?'+new URLSearchParams({deck:id,nation:$('trialNation').value,clan:$('trialClan').value});};
 $('trialExport').onclick=()=>VGTemplateStore.download('trial',rows);
 $('trialImport').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const incoming=VGTemplateStore.validate('trial',JSON.parse(await file.text()));const m=new Map(rows.map(r=>[r.id,r]));incoming.forEach(r=>m.set(r.id,r));const next=[...m.values()];await VGTemplateStore.save('trial',next);location.href='../登録・開発/VG-Trial-register.html';}catch(error){$('trialStatus').textContent=error.message;}};
 window.VGRecipeRegistration={requiresExisting:true,cardCatalog:()=>catalog,matchesProduct,filterCard,loaded:deck=>{$('trialPublish').checked=!!rows.find(r=>r.id===deck.id)?.published;},afterSaved:saved=>{location.href='../登録・開発/VG-Trial-register.html';},store:{
 async load(){
 const [all, groups, saved] = await Promise.all([
   VGProducts.load(),
   fetch('VG-trial-characters.json').then(response => {
     if (!response.ok) throw Error('キャラ一覧を読み込めません');
     return response.json();
   }),
   VGTemplateStore.load('trial'),
   selectedId ? loadCatalog() : undefined,
 ]);
 products=all.filter(p=>p.category==='deck').map(p=>{const id=p.productCode.replace(/^VG-/,'');return {id,name:p.title.replace(/\s+/g,' ').trim(),cover:VGProducts.url(p.image),regulation:p.regulation==='D'?'Dスタンダード':p.regulation==='V'?'Vスタンダード':'Pスタンダード',nation:'',clan:'',ride:{},main:{},g:{},published:false};});
 products=products.flatMap(p=>groups[p.id]?groups[p.id].map(c=>({...p,...c,productCode:p.id,id:p.id+':'+c.character,name:p.name+' / '+c.character})):p);
 const map=new Map(saved.map(r=>[r.id,r]));rows=[...new Map([...products.map(p=>({...p,...map.get(p.id),name:p.name})),...saved.filter(r=>!products.some(p=>p.id===r.id))].map(r=>[r.id,r])).values()];for(const p of products)$('trialProduct').add(new Option(p.name,p.id));const titles = new Map(all.map(p => [p.productCode.replace(/^VG-/,''), p.title]));
 for (const p of selectedId ? [] : products) {
   const button = document.createElement('button');
   button.type = 'button';
   button.className = 'trial-product-cover';
   const img = new Image();
   img.loading = 'lazy';
   img.decoding = 'async';
   img.src = p.cover;
   img.alt = '';
   const label = document.createElement('span');
   label.className = 'trial-product-label';
   const title = titles.get(p.productCode || p.id) || p.name;
   const number = /^【[^】]+】/.exec(title)?.[0];
   if (number) {
     const code = document.createElement('span');
     code.className = 'trial-product-code';
     code.style.setProperty('--product-code-width', 2 + (number.length - 2) * .7);
     code.textContent = number;
     label.append(code);
   }
   const name = document.createElement('span');
   name.className = 'trial-product-title';
   name.textContent = title.slice(number?.length || 0).trim() + (p.character ? ' / ' + p.character : '');
   label.append(name);
   button.append(img, label);
   button.onclick = () => {
     $('trialProduct').value = p.id;
     choose();
     for (const cover of $('trialCovers').children) cover.setAttribute('aria-pressed', String(cover === button));
   };
   $('trialCovers').append(button);
 } $('trialCovers').hidden=!!selectedId;$('trialProduct').value=selectedId;await choose();
 },read(){return rows.filter(r=>r.id===selectedId).map(r=>({...r,nation:params.get('nation')||r.nation,clan:params.get('clan')||r.clan}));},
 async save(deck){
  if($('trialProduct').value!==selectedId)throw Error('編集中の商品と選択が異なります。商品を開き直してください');
  for(const id of [...Object.values(deck.ride),...Object.keys(deck.main),...Object.keys(deck.g)]){
   if(!filterCard(catalog.find(card=>card.cardId===id) || {cardId:id}))throw Error('別商品のカードが含まれています：'+id);
  }
  const row={...rows.find(r=>r.id===selectedId),...deck,id:selectedId,published:$('trialPublish').checked};
  if(row.published&&!Object.keys(row.main).length)throw Error('公開する前にカードを登録してください');
  const next=rows.filter(r=>r.id!==selectedId).concat(row);
  VGTemplateStore.validate('trial',{decks:next});
  let browserSaved=true;
  try{await VGTemplateStore.save('trial',next);}catch{browserSaved=false;}
  rows=next;
  VGTemplateStore.download('trial',rows);
  const message=browserSaved?'トライアルデッキを保存しました':'ブラウザに保存できなかったため、全デッキを含むJSONをダウンロードしました。再読み込み後はこのJSONを取り込んでください。';
  return {deck:row,message,browserSaved};
 }
 }};
})();
