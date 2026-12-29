const registrationRelations = (() => {
  const groups=document.querySelector('#relation-groups');
  const dialog=document.querySelector('#relation-picker');
  const search=dialog.querySelector('input');
  const grade=dialog.querySelector('#relation-grade');
  const grid=dialog.querySelector('.relation-grid');
  const status=dialog.querySelector('[role="status"]');
  const nations={KS:'ケテルサンクチュアリ',DS:'ダークステイツ',DE:'ドラゴンエンパイア',BG:'ブラントゲート',SK:'ストイケイア',LM:'リリカルモナステリオ'};
  const labels={rideLine:'ライドライン',recommended:'おすすめカード'};
  const relationKeys=[...Object.keys(labels),'externalCards'];
  const ryujuUses={other:'マスクス/グリフォギィラ用',zephirogila:'ゼフィロギィラ用'};
  const currentId=Symbol('入力中のカード');
  const selectionId=card=>card.current?currentId:card.cardId;
  let detail={},persist=false,active,collection=[],request=0;
  let previewUrl;
  function clearPreview() {
    if(previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl=undefined;
  }

  function mapIds(source, mapId) {
    const mapSection = section => {
      const next = {...section};
      for (const key of relationKeys) {
        if (Array.isArray(section[key])) next[key] = section[key].map(mapId);
      }
      if (section.ryujuMarkerArt) {
        next.ryujuMarkerArt = Object.fromEntries(Object.entries(section.ryujuMarkerArt)
          .map(([use,id]) => [use,mapId(id)]));
      }
      return next;
    };
    const next = mapSection(source);
    for (const scope of Object.keys(nations)) {
      if (source[scope]) next[scope] = mapSection(source[scope]);
    }
    return next;
  }
  function load(card) {
    request++;
    const base=card?.relatedCards;
    detail=mapIds(structuredClone(base || {}), id=>id && id===card?.cardId?currentId:id);
    persist=Boolean(base);
    renderGroups();
  }
  function renderGroups() {
    groups.replaceChildren();
    const external=document.createElement('button');external.type='button';
    external.textContent='能力で使用する外部カードを選択（'+externalCount(detail)+'件）';
    external.onclick=()=>open(detail,'externalCards','能力で使用する外部カード','');groups.append(external);
    const note=document.createElement('p');note.textContent='トークン・マーカーなどの画像を選びます。龍樹マーカーは編集中のカードの収録弾に合わせて、用途ごとに1枚ずつ登録できます。';groups.append(note);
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
  function externalCount(section) {
    return (section.externalCards || []).filter(Boolean).length + Object.keys(section.ryujuMarkerArt || {}).length;
  }
  function renderRyujuCard(item, card) {
    const section=active.section, id=selectionId(card), lookup=value=>active.bySelection.get(value);
    const source={name:active.draft?.name,relatedCards:section};
    for (const [use,label] of Object.entries(ryujuUses)) {
      const selected=VGCardMetadata.ryujuMarkerId(source,use,lookup);
      const choice=document.createElement('button');
      choice.type='button';
      choice.textContent=label;
      choice.setAttribute('aria-label',card.name+' '+card.cardId+' '+label);
      choice.setAttribute('aria-pressed',String(selected===id));
      choice.onclick=()=>{
        const art={...section.ryujuMarkerArt};
        const legacyUse=VGCardMetadata.ryujuMarkerUse(source);
        const legacy=VGCardMetadata.ryujuMarkerId(source,legacyUse,lookup);
        if (legacy) art[legacyUse]=legacy;
        const remaining=(section.externalCards || []).filter(value=>!VGCardMetadata.isRyujuMarker(lookup(value)));
        if (remaining.length) section.externalCards=remaining;else delete section.externalCards;
        if (selected===id) delete art[use];else art[use]=id;
        if (Object.keys(art).length) section.ryujuMarkerArt=art;else delete section.ryujuMarkerArt;
        persist=true;
        renderGroups();
        renderCards();
      };
      item.append(choice);
    }
  }
  function rideSlots(selected) {
    const starter = selected.map(id => active.bySelection.get(id))
      .find(card => card?.cardType === 'ノーマルユニット' && String(card.grade) === '0');
    const nations = active.targets.filter(nation => VGDeckRules.supportedNations.includes(nation));
    return (nations.length ? nations : ['']).flatMap(nation => VGDeckRules.rideLineSlots(starter, nation))
      .filter(slot => !slot.crest);
  }
  function rideSlot(card, slots) {
    const slot = slots.find(candidate => VGDeckRules.availableInZone(card, 'ride', candidate));
    if (!slot) return;
    const special = slot.overTrigger || slot.orderSubtype || VGDeckRules.rideOrderSubtype(card);
    if (special && Array.isArray(card.regulations) && !card.regulations.includes('D')) return;
    if (slot.overTrigger) return slot;
    if (special && active.targets.some(nation => VGDeckRules.allowedInDeck(card, {nation, ride:{}}, active.bySelection))) return slot;
    if (matchesAffiliation(card, active.targets)) return slot;
  }
  function matchesAffiliation(card, targets) {
    const cardNations = Array.isArray(card.nation) ? card.nation : [card.nation];
    return targets.some(nation => cardNations.includes(nation)
      && (nation !== 'なし' || !selectedClan || card.clan === selectedClan));
  }
  function assignRideCard(ids, id, card, slots) {
    if (ids.includes(id)) ids = ids.filter(value => value !== id);
    else {
      const key = rideSlot(card, slots).key;
      ids = ids.filter(value => {
        const selected = active.bySelection.get(value);
        return !selected || rideSlot(selected, slots)?.key !== key;
      }).concat(id);
    }
    if (String(card.grade) === '0' && !VGDeckRules.isOverTrigger(card)) {
      const updated = rideSlots(ids);
      ids = ids.filter(value => {
        const selected = active.bySelection.get(value);
        return !selected || rideSlot(selected, updated);
      });
    }
    return ids.sort((a, b) => VGDeckRules.compareRideCards(active.bySelection.get(a), active.bySelection.get(b)));
  }
  function renderCards(){
    const selected=active.section[active.key] || [];
    const isExternal=active.key==='externalCards';
    const query=search.value.normalize('NFKC').trim().toLowerCase();
    const isRide = active.key === 'rideLine';
    const slots = isRide ? rideSlots(selected) : [];
    if (isRide) {
      const previous = grade.value;
      grade.replaceChildren(new Option('すべて', ''), ...[...new Map(slots.map(slot => [slot.key, slot])).values()]
        .map(slot => new Option(slot.label, slot.key)));
      if ([...grade.options].some(option => option.value === previous)) grade.value = previous;
    }
    const matches=collection.filter(card=>{
      const cardGrade = isRide ? rideSlot(card, slots)?.key : String(card.grade ?? 'なし') || 'なし';
      return cardGrade && (!grade.value || cardGrade === grade.value)
        && (card.name+' '+card.cardId).normalize('NFKC').toLowerCase().includes(query);
    });
    const fragment = document.createDocumentFragment();
    for(const card of matches){
      const ryuju=isExternal && VGCardMetadata.isRyujuMarker(card);
      const item=document.createElement(ryuju?'div':'button'),img=new Image();
      const id=selectionId(card);
      img.loading='lazy';img.decoding='async';img.alt='';
      if(card.image)img.src=card.image;
      const name=[card.name,card.cardNumber || card.cardId].filter(Boolean).join(' ');
      item.append(img,document.createTextNode(card.current?'入力中のカード '+name:name));
      fragment.append(item);
      if (ryuju) {
        item.className='relation-ryuju-card';
        renderRyujuCard(item,card);
        continue;
      }
      item.type='button';item.setAttribute('aria-pressed',String(selected.includes(id)));
      item.onclick=()=>{
        const ids=(active.section[active.key] || []).filter(Boolean);
        const add=!ids.includes(id);
        const identity=c=>String(c?.name||'').normalize('NFKC').replace(/\s/g,'')+'|'+(c?.cardType||'');
        const retained=isExternal?ids.filter(value=>identity(active.bySelection.get(value))!==identity(card)):ids;
        const next=isRide ? assignRideCard(ids,id,card,slots) : add?[...retained,id]:ids.filter(value=>value!==id);
        if(next.length)active.section[active.key]=next;else delete active.section[active.key];
        persist=true;
        item.setAttribute('aria-pressed',String(add));
        status.textContent='選択中 '+next.length+'枚';
        renderGroups();
        if(isRide || isExternal)renderCards();
      };
    }
    grid.replaceChildren(fragment);
    const count=isExternal ? externalCount(active.section) : selected.filter(Boolean).length;
    status.textContent=matches.length?'選択中 '+count+(isExternal?'件':'枚'):'該当するカードがありません。';
  }
  async function open(section,key,label,scope){
    clearPreview();
    const targets=scope ? [nations[scope]] : [...selectedNations];
    active={section,key,targets,bySelection:new Map()};collection=[];search.value='';grid.replaceChildren();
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
      const byId=new Map(all.map(c=>[c.cardId,c]));
      const draft=cfg.draft?.();
      active.draft=draft;
      const eligible=card=>{
        if(key==='externalCards')return VGCardMetadata.isAbilityExternalCard(card);
        if(key === 'rideLine') return /^[0-3]$/.test(String(card.grade)) || VGDeckRules.isOverTrigger(card);
        return matchesAffiliation(card, targets);
      };
      if(!byId.size && !draft && (published.status==='rejected'||local.status==='rejected'))throw Error();
      if(draft?.editingId) byId.delete(draft.editingId);
      collection=[...byId.values()].filter(card => card.catalogDeleted !== true && eligible(card));
      collection.sort(compareCards);
      if(draft && eligible(draft)) {
        if(draft.imageFile) previewUrl=URL.createObjectURL(draft.imageFile);
        collection.unshift({...draft,image:previewUrl || draft.image,current:true});
      }
      active.bySelection = new Map(collection.map(card => [selectionId(card), card]));
      const grades=[...new Set(collection.map(card=>String(card.grade ?? 'なし') || 'なし'))];
      grades.sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}));
      for(const value of grades) grade.add(new Option(value,value));
      renderCards();
    }catch{status.textContent='カードを読み込めませんでした。';}
  }
  grade.onchange=()=>{if(active)renderCards();};
  search.oninput=()=>{if(active)renderCards();};
  document.querySelector('#relation-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    if(dialog.open) return;
    request++;active=null;collection=[];grid.replaceChildren();
    clearPreview();
  });
  load(null);
  function fields(cardId) {
    return persist ? {relatedCards:structuredClone(mapIds(detail,id=>id===currentId?cardId:id))} : {};
  }
  return {load,fields};
})();
