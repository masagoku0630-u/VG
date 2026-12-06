const registrationRelations = (() => {
  const groups=document.querySelector('#relation-groups');
  const dialog=document.querySelector('#relation-picker');
  const search=dialog.querySelector('input');
  const grade=dialog.querySelector('#relation-grade');
  const grid=dialog.querySelector('.relation-grid');
  const status=dialog.querySelector('[role="status"]');
  const nations={KS:'ケテルサンクチュアリ',DS:'ダークステイツ',DE:'ドラゴンエンパイア',BG:'ブラントゲート',SK:'ストイケイア',LM:'リリカルモナステリオ'};
  const labels={rideLine:'ライドライン',recommended:'おすすめカード'};
  let detail={},persist=false,active,collection=[],request=0;

  function load(card) {
    request++;
    const base=card?.relatedCards;
    detail=structuredClone(base || {});
    persist=Boolean(base);
    renderGroups();
  }
  function renderGroups() {
    groups.replaceChildren();
    const external=document.createElement('button');external.type='button';
    external.textContent='能力で使用する外部カードを選択（'+(detail.externalCards||[]).length+'種類）';
    external.onclick=()=>open(detail,'externalCards','能力で使用する外部カード','');groups.append(external);
    const note=document.createElement('p');note.textContent='トークン・マーカー等の画像を選びます。同じ名前・種類は1つのイラストを保存します。出す場所・枚数・タイミングは能力処理に従います。';groups.append(note);
    const scopes=Object.keys(nations).filter(key=>detail[key]);
    for(const scope of scopes.length?scopes:['']){
      const section=scope?detail[scope]:detail;
      if(scope){const h=document.createElement('h3');h.textContent=nations[scope];groups.append(h);}
      for(const [key,label] of Object.entries(labels)){
        const edit=document.createElement('button');
        edit.type='button';
        edit.textContent=label+'を選択（'+(section[key] || []).filter(Boolean).length+'枚）';
        edit.onclick=()=>open(section,key,label,scope);
        groups.append(edit);
      }
    }
  }
  function renderCards(){
    const selected=active.section[active.key] || [];
    const query=search.value.normalize('NFKC').trim().toLowerCase();
    const matches=collection.filter(c=>(!grade.value || (String(c.grade ?? 'なし') || 'なし') === grade.value) && (c.name+' '+c.cardId).normalize('NFKC').toLowerCase().includes(query));
    const fragment = document.createDocumentFragment();
    for(const card of matches){
      const item=document.createElement('button'),img=new Image();
      item.type='button';item.setAttribute('aria-pressed',String(selected.includes(card.cardId)));
      img.loading='lazy';img.decoding='async';img.src=card.image || '';img.alt='';
      item.append(img,document.createTextNode(card.name+' '+card.cardId));
      item.onclick=()=>{
        const ids=(active.section[active.key] || []).filter(Boolean);
        const add=!ids.includes(card.cardId);
        const identity=c=>String(c?.name||'').normalize('NFKC').replace(/\s/g,'')+'|'+(c?.cardType||'');
        const retained=active.key==='externalCards'?ids.filter(id=>identity(collection.find(c=>c.cardId===id))!==identity(card)):ids;
        const next=add?[...retained,card.cardId]:ids.filter(id=>id!==card.cardId);
        if(next.length)active.section[active.key]=next;else delete active.section[active.key];
        persist=true;
        item.setAttribute('aria-pressed',String(add));
        status.textContent='選択中 '+next.length+'枚';
        renderGroups();
        if(active.key==='externalCards')renderCards();
      };
      fragment.append(item);
    }
    grid.replaceChildren(fragment);
    status.textContent=matches.length?'選択中 '+selected.filter(Boolean).length+'枚':'該当するカードがありません。';
  }
  async function open(section,key,label,scope){
    active={section,key};search.value='';grid.replaceChildren();
    const targets=scope ? [nations[scope]] : [...selectedNations];
    grade.replaceChildren(new Option('すべて',''));
    dialog.querySelector('h2').textContent=label+'を選択';
    status.textContent='カードを読み込み中…';dialog.showModal();
    const version=++request;
    if(key!=='externalCards'&&!targets.length){status.textContent='先に登録画面で国家を選択してください。';return;}
    const cfg=window.registrationCopyOptions;
    try {
      const [published,local]=await Promise.allSettled([
        cfg.published(),cfg.local()
      ]);
      if(version!==request || !dialog.open)return;
      const all=[...(published.value || []),...(local.value || [])];
      collection=[...new Map(all.map(c=>[c.cardId,c])).values()];
      if(!collection.length && (published.status==='rejected'||local.status==='rejected'))throw Error();
      collection=collection.filter(card=>{
        if(key==='externalCards')return ['トークン','マーカー','トークンセットオーダー','イマジナリーギフト'].includes(card.cardType);
        if(key === "rideLine" && !/^[0-3]$/.test(String(card.grade))) return false;
        const cardNations=Array.isArray(card.nation) ? card.nation : [card.nation];
        return targets.some(nation=>cardNations.includes(nation)
          && (nation !== 'なし' || !selectedClan || card.clan === selectedClan));
      });
      collection.sort(compareCards);
      const grades=[...new Set(collection.map(card=>String(card.grade ?? 'なし') || 'なし'))];
      grades.sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}));
      for(const value of grades) grade.add(new Option(value,value));
      renderCards();
    }catch{status.textContent='カードを読み込めませんでした。';}
  }
  grade.onchange=()=>{if(active)renderCards();};
  search.oninput=()=>{if(active)renderCards();};
  document.querySelector('#relation-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{request++;active=null;collection=[];grid.replaceChildren();});
  load(null);
  return {load,fields:()=>persist?{relatedCards:structuredClone(detail)}:{}};
})();
