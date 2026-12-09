/* 再現デッキ専用UI。カードの選択・詳細・枚数操作は通常の編集画面と共通。 */
(() => {
  const area = document.getElementById('recipeRegistration');
  area.innerHTML = `<h2>再現デッキの情報</h2>
    <p>登録のたびに保存先を選びます。初期フォルダは「ダウンロード」です。直接保存に対応していないブラウザではJSONをダウンロードします。</p>
    <p>JSONを更新したら、表示ページを再読み込みしてください。</p>
    <div class="deck-toolbar"><label>レシピ選択 <select id="recipeExisting"><option value="">選択してください</option></select></label></div>
    <label>以前のJSONから未登録のカード構成を取り込む <input id="recipeRecover" type="file" accept=".json"></label>
    <p id="recipeRecoveryStatus" role="status"></p>
    <p id="recipeEditing" role="status"></p>
    <p>「レシピ選択」から新規登録、または編集するキャラクター・話数を選んでください。</p>
    <div id="recipeNew"></div><div id="recipeCharacterMedia"></div><div id="recipeMedia"></div>`;
  const $ = id => document.getElementById(id);
  const option = (text,value=text) => { const el = document.createElement('option'); el.textContent=text;el.value=value;return el; };
  const params = new URLSearchParams(location.search);
  const newRecipeId = 'new';
  const seriesNames = VGRecipeStore.seriesNames;
  // レシピ選択を選ぶまではカード編集欄を表示しない。
  function showDeckEditor(visible) {
    for (const el of area.parentElement.children) {
      if (el !== area && el.tagName !== 'H1') el.hidden = !visible;
    }
  }
  if (!params.has('deck')) showDeckEditor(false);
  function navigate(query) {
    const url = new URL(location.href);
    url.search = query;
    url.hash = '';
    location.assign(url.href);
  }

  function showEditingTarget() {
    const current = editingRecipe();
    if (!current) return;
    const heading = current.recipeId === newRecipeId ? '新規登録：' : '編集中：';
    $('recipeEditing').replaceChildren(heading + current.character, document.createElement('br'), formatVGRecipeTitle(current.title),
        $('recipeExisting').value !== current.recipeId ? '（別のレシピを選択しています）' : '');
  }
  $('recipeExisting').addEventListener('change', () => {
    const selected = $('recipeExisting').value;
    if (selected === newRecipeId) navigate(new URLSearchParams({new:'1'}));
    else if (selected) navigate(new URLSearchParams({deck:selected}));
    else if (params.has('new')) navigate('');
    $('recipeExisting').value = selectedRecipeId();
  });
  let recipes = [], catalog = [];
  let characterNames = [];
  let draftForm;

  function selectedRecipeId() {
    return params.get('deck') || (params.has('new') ? newRecipeId : '');
  }

  function newRecipe(values, complete = true) {
    const character = values.get('character');
    const regulation = values.get('regulation');
    const affiliation = values.get('affiliation');
    const series = values.get('series');
    const titles = (values.get('episodes') || '').split(/\r?\n/)
      .map(line => line.trim().replace(/^(#\d+)[ \t　]*(?=[^\d\s/#])/, '$1 '))
      .filter(Boolean);
    const isD = regulation === 'Dスタンダード';
    const choices = isD ? VGDeckRules.supportedNations : VGDeckRules.clans;
    const validTitle = seriesNames.includes(series) && titles.length && titles.every(title => /^#\d+\s+\S/.test(title));
    if (complete && (!characterNames.includes(character) || !VGDeckRules.regulations.includes(regulation) ||
        !choices.includes(affiliation) || !validTitle)) {
      throw new Error('キャラクター、レギュレーション、国家・クラン、作品名、話数と題名を確認してください。');
    }
    return {
      recipeId:newRecipeId, character, regulation, nation:isD ? affiliation : '', clan:isD ? '' : affiliation,
      title:validTitle ? series + ' ' + titles.join('/') : '', episodes:titles.map(title => ({title}))
    };
  }

  function editingRecipe() {
    if (draftForm) return newRecipe(new FormData(draftForm));
    const id = params.get('deck');
    return id === newRecipeId ? newRecipe(params) : recipes.find(recipe => recipe.recipeId === id);
  }

  function showNewForm() {
    const form = document.createElement('form');
    form.innerHTML = `<div class="deck-toolbar">
      <label>キャラクター <select id="recipeCharacter" name="character" required></select></label>
      <label>レギュレーション <select id="recipeRegulation" name="regulation" required disabled></select></label>
      <label><span id="recipeAffiliationLabel">国家</span> <select id="recipeAffiliation" name="affiliation" required disabled></select></label>
    </div><div class="deck-toolbar">
      <label>作品名 <select id="recipeSeries" name="series" required></select></label>
      <label>話数と題名（1話につき1行） <textarea name="episodes" required maxlength="1000" rows="2" placeholder="#01 奇跡の運命者"></textarea></label>
    </div>`;
    $('recipeNew').replaceChildren(form);
    draftForm = form;
    $('recipeCharacter').append(option('選択してください',''), ...characterNames.map(name => option(name)));
    $('recipeRegulation').append(...VGDeckRules.regulations.map(name => option(name)));
    $('recipeSeries').append(option('選択してください',''), ...seriesNames.map(name => option(name)));
    $('recipeCharacter').addEventListener('change', event => {
      const select = event.target;
      if (characterMediaEditor && (filesLoading || changedCharacterMedia()) &&
          !window.confirm('このキャラクターの写真・動画に未保存の変更があります。キャラクターを切り替えますか？')) {
        select.value = characterMediaEditor.name;
        return;
      }
      editCharacterMedia(select.value);
    });
    updateAffiliationOptions();
    form.addEventListener('submit', event => event.preventDefault());
  }

  function updateAffiliationOptions() {
    const isD = $('recipeRegulation').value === 'Dスタンダード';
    $('recipeAffiliationLabel').textContent = isD ? '国家' : 'クラン';
    $('recipeAffiliation').replaceChildren(option('選択してください',''), ...(isD ? VGDeckRules.supportedNations : VGDeckRules.clans).map(name => option(name)));
  }

  function openDraftEditor(selectDeck, updateTitle) {
    const regulation = $('recipeRegulation'), affiliation = $('recipeAffiliation');
    let previousRegulation = regulation.value, previousAffiliation = '';
    regulation.disabled = false;
    affiliation.disabled = false;
    $('deckName').readOnly = true;
    $('reviewDeckName').readOnly = true;
    function selectAffiliation() {
      const draft = newRecipe(new FormData(draftForm), false);
      if (selectDeck(affiliation.value ? toDeck(draft) : null)) {
        previousRegulation = regulation.value;
        previousAffiliation = affiliation.value;
        return;
      }
      regulation.value = previousRegulation;
      updateAffiliationOptions();
      affiliation.value = previousAffiliation;
    }
    regulation.addEventListener('change', () => {
      updateAffiliationOptions();
      selectAffiliation();
    });
    affiliation.addEventListener('change', selectAffiliation);
    draftForm.addEventListener('input', () => updateTitle(newRecipe(new FormData(draftForm), false).title));
    draftForm.addEventListener('change', () => syncDraftMedia());
  }

  function syncDraftMedia() {
    if (!draftForm || filesLoading) return;
    const draft = newRecipe(new FormData(draftForm), false);
    if (!draft.title) return;
    const prior = mediaReaders.map(read => read());
    if (prior.length === draft.episodes.length && prior.every((episode, index) => episode.title === draft.episodes[index].title)) return;
    const newTitles = new Set(draft.episodes.map(episode => episode.title));
    draft.episodes = draft.episodes.map((episode, index) => {
      const sameTitle = prior.find(item => item.title === episode.title);
      const renamed = prior.length === draft.episodes.length && !newTitles.has(prior[index].title) ? prior[index] : undefined;
      return {...(sameTitle || renamed), ...episode};
    });
    editMedia(draft);
  }

  $('recipeRecover').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const count = await VGRecipeStore.recover(await VGRecipeStore.readFile(file));
      recipes = await VGDeckRecipes.load();
      const selected = $('recipeExisting').value;
      populateExisting();
      $('recipeExisting').value = selected;
      $('recipeRecoveryStatus').textContent = count + '件のカード構成を取り込みました。対象のレシピを選び直すと反映されます。次の登録時にまとめて書き出します。';
      if (count && params.has('deck') && params.get('deck') !== newRecipeId) {
        // 復元直後に古い編集内容で上書きすることを防ぐ。
        $('saveDeck').disabled = true;
        $('reviewSaveDeck').disabled = true;
      }
    } catch (error) {
      $('recipeRecoveryStatus').textContent = '取り込めませんでした：' + error.message;
    } finally {
      event.target.value = '';
    }
  });
  let mediaReaders = [];
  let characterMediaEditor;
  let filesLoading = 0;
  function picker(caption, accept, multiple, apply) {
    const label = document.createElement('label');
    label.textContent = caption + ' ';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    input.onchange = async () => {
      const files = Array.from(input.files);
      if (!files.length) return;
      filesLoading++;
      input.disabled = true;
      status.textContent = '読み込み中…';
      try {
        const values = [];
        for (const file of files) {
          const value = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          values.push(value);
        }
        apply(values, files);
        status.textContent = files.map(file => file.name).join('、');
      } catch {
        status.textContent = '読み込めませんでした。もう一度選んでください。';
      } finally {
        filesLoading--;
        input.disabled = false;
        input.value = '';
        syncDraftMedia();
      }
    };
    label.append(input, status);
    return label;
  }
  function editCharacterMedia(name) {
    const host = $('recipeCharacterMedia');
    host.replaceChildren();
    characterMediaEditor = undefined;
    if (!name) return;
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'キャラクターの写真・動画';
    const hint = document.createElement('p');
    hint.textContent = name + 'の「使用デッキ」の下に表示します。';
    details.append(summary, hint);
    const read = editGallery(details, VGRecipeStore.mediaFor(name) || {});
    characterMediaEditor = {name, read, initial:JSON.stringify(read())};
    host.append(details);
  }
  function changedCharacterMedia() {
    if (!characterMediaEditor) return;
    const media = characterMediaEditor.read();
    if (JSON.stringify(media) !== characterMediaEditor.initial) return media;
  }
  function editMedia(recipe) {
    const host = $('recipeMedia');
    const wasOpen = host.querySelector('details')?.open;
    host.replaceChildren();
    const details = document.createElement('details');
    details.open = wasOpen || false;
    const heading = document.createElement('summary');
    heading.textContent = '各話の写真・動画';
    const hint = document.createElement('p');
    hint.textContent = '選んだファイルはレシピのJSONに含まれます。写真は上から順に表示します。';
    details.append(heading, hint);
    host.append(details);
    const episodes = recipe.episodes?.length ? recipe.episodes : [{title:recipe.title}];
    mediaReaders = episodes.map(episode => {
      const box = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.className = 'recipe-episode-legend';
      legend.textContent = episode.title || recipe.title;
      box.append(legend);
      const read = editGallery(box, episode);
      details.append(box);
      return () => ({...episode, ...read()});
    });
  }
  function editGallery(box, media) {
    const photos = document.createElement('div');
    const photoValues = new Map();
    function addPhoto(src) {
      const row = document.createElement('div');
      const img = document.createElement('img');
      img.src = src;
      img.alt = '登録写真';
      img.width = 96;
      img.loading = 'lazy';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '写真を外す';
      remove.onclick = () => { photoValues.delete(row); row.remove(); };
      row.append(img, remove);
      photos.append(row);
      photoValues.set(row, src);
    }
    for (const src of media.photos || []) addPhoto(src);
    const videos = document.createElement('div');
    const videoValues = new Map();
    function addVideo(item) {
      const row = document.createElement('fieldset');
      row.className = 'recipe-video-fields';
      const values = {...item};
      const youtube = VGRecipeStore.youtubeVideo(values.src);
      const source = document.createElement('legend');
      source.textContent = youtube ? 'YouTube動画' : '動画ファイル';
      row.append(source);
      row.append(
        picker('動画を差し替え', 'video/*', false, ([value]) => {
          values.src = value;
          source.textContent = '動画ファイル';
        }),
        picker('サムネイル画像（任意）', 'image/*', false, ([value]) => { values.thumbnail = value; })
      );
      const title = document.createElement('label');
      title.textContent = '動画タイトル（任意） ';
      const input = document.createElement('input');
      input.value = item.title || '';
      title.append(input);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'この動画を外す';
      remove.onclick = () => { videoValues.delete(row); row.remove(); };
      row.append(title, remove);
      videos.append(row);
      videoValues.set(row, () => ({...values, title:input.value.trim()}));
    }
    for (const video of media.videos || []) addVideo(typeof video === 'string' ? {src:video} : video);
    const addPhotos = picker('写真を追加', 'image/*', true, values => values.forEach(addPhoto));
    const addVideos = picker('動画を追加', 'video/*', true, (values, files) => values.forEach((src, index) =>
      addVideo({src, title:files[index].name.replace(/\.[^.]+$/, '')})));
    const youtubeField = document.createElement('div');
    youtubeField.className = 'recipe-youtube-link';
    const label = document.createElement('label');
    label.textContent = 'YouTubeリンク';
    const link = document.createElement('input');
    link.type = 'url';
    link.placeholder = 'https://youtu.be/…';
    label.append(link);
    const addLink = document.createElement('button');
    addLink.type = 'button';
    addLink.textContent = 'リンクを追加';
    const linkStatus = document.createElement('span');
    linkStatus.setAttribute('role', 'status');
    function addYouTubeVideo() {
      const video = VGRecipeStore.youtubeVideo(link.value);
      if (!video) {
        linkStatus.textContent = 'YouTubeの動画リンクを入力してください。';
        link.setAttribute('aria-invalid', 'true');
        link.focus();
        return;
      }
      addVideo({src:video.watch, title:''});
      link.value = '';
      link.removeAttribute('aria-invalid');
      linkStatus.textContent = 'YouTube動画を追加しました。';
    }
    addLink.addEventListener('click', addYouTubeVideo);
    link.addEventListener('input', () => {
      link.removeAttribute('aria-invalid');
      linkStatus.textContent = '';
    });
    link.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      addYouTubeVideo();
    });
    youtubeField.append(label, addLink, linkStatus);
    const pickers = document.createElement('div');
    pickers.className = 'recipe-gallery-pickers';
    pickers.append(addPhotos, addVideos);
    box.append(pickers, youtubeField, photos, videos);
    return () => ({photos:[...photoValues.values()], videos:[...videoValues.values()].map(read => read())});
  }
  function toDeck(recipe, cards) {
    const deck = {id:recipe.recipeId,name:recipe.title,nation:recipe.nation||'',clan:recipe.clan||'',regulation:recipe.regulation||'Dスタンダード',ride:{},main:{},g:{}};
    if(recipe.editorDeck) return {...structuredClone(recipe.editorDeck),id:recipe.recipeId,name:recipe.title};
    for(const entry of VGDeckRules.orderedRideEntries(recipe.rideDeck||[],cards)) {
      const card=cards.get(entry.cardNumber);
      const slot=card && VGDeckRules.slots(deck,cards).find(s=>!deck.ride[s.key]&&VGDeckRules.fitsSlot(card,s));
      if(!slot || (entry.quantity??1)!==1) throw new Error(`ライドラインのカード情報または例外設定を確認してください：${entry.cardNumber}`);
      deck.ride[slot.key]=entry.cardNumber;
    }
    for(const [field,entries] of [['main',recipe.mainDeck],['g',recipe.gDeck||recipe.gZone]]) for(const e of entries||[])deck[field][e.cardNumber]=(deck[field][e.cardNumber]||0)+(e.quantity??1);
    return deck;
  }
  function populateExisting() {
    $('recipeExisting').replaceChildren(option('選択してください',''), option('新規登録',newRecipeId),
      ...recipes.map(r=>option(`${r.character}：${r.title}`,r.recipeId)));
    $('recipeExisting').value = selectedRecipeId();
  }
  window.VGRecipeRegistration = {
    requiresExisting: true,
    animeRecipe: true,
    cardCatalog: () => catalog,
    mediaContents: () => ({episodes:mediaReaders.map(read => read()), character:changedCharacterMedia()}),
    extraContents: () => draftForm && [...new FormData(draftForm).values()],
    openDraftEditor: params.has('new') ? openDraftEditor : undefined,
    showDeckEditor,
    draftError() {
      if (!draftForm) return;
      try {
        const draft = editingRecipe();
        if (recipes.some(recipe => recipe.character === draft.character && recipe.title === draft.title)) {
          return '同じキャラクター・題名のレシピが登録されています。「レシピ選択」から編集してください。';
        }
      } catch (error) {
        return error.message;
      }
    },
    afterSaved(saved) {
      mediaReaders = [];
      characterMediaEditor = undefined;
      draftForm = null;
      $('recipeNew').replaceChildren();
      $('recipeCharacterMedia').replaceChildren();
      $('recipeMedia').replaceChildren();
      for (const key of [...params.keys()]) params.delete(key);
      history.replaceState(null, '', location.pathname);
      $('recipeExisting').value = '';
      $('recipeEditing').textContent = saved.message + ' 次のレシピを選択してください。';
      document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
      showDeckEditor(false);
      $('deckName').value = '';
      $('reviewDeckName').value = '';
      $('cardList').replaceChildren();
      $('deckSummary').replaceChildren();
      $('recipeExisting').focus();
      window.scrollTo(0, 0);
    },
    loaded(deck) {
      $('recipeExisting').value = deck.id;
      showEditingTarget();
      const recipe = editingRecipe();
      editCharacterMedia(recipe.character);
      editMedia(recipe);
      $('deckName').readOnly = true;
      $('reviewDeckName').readOnly = true;
    },
    store: {
      async load() {
        try {
          recipes = await VGDeckRecipes.load();
          populateExisting();
          if (selectedRecipeId() === newRecipeId) {
            const response = await fetch('VG-recipe-characters.json', {cache:'no-store'});
            if (!response.ok) throw new Error('キャラクター一覧を読み込めませんでした。');
            characterNames = [...new Set(await response.json())];
          }
          if (params.has('new')) showNewForm();
          if (params.has('deck') || params.has('new')) {
            const response = await CardCatalog.fetch('../VGカードリスト/cards_data.json',{cache:'no-store'});
            if (!response.ok) throw new Error('カードデータを読み込めませんでした。');
            catalog = await response.json();
          }
        } catch (error) {
          $('recipeEditing').textContent = error.message;
          throw error;
        }
      },
      read(cards) {
        // 未登録カードがある他のレシピは、現在編集中のレシピを妨げない。
        const recipe = editingRecipe();
        return recipe ? [toDeck(recipe, cards)] : [];
      },
      async save(deck, cards) {
        if (filesLoading) throw new Error('素材の読み込みが終わってから登録してください。');
        syncDraftMedia();
        const id=deck.id;
        if ($('recipeExisting').value !== id) {
          throw new Error('レシピ選択と編集中のレシピが異なります。レシピを選び直してください。');
        }
        const previous=editingRecipe();
        if(!previous)throw new Error('レシピ選択から登録先の話数を選択してください。');
        const entries=map=>Object.entries(map).map(([cardNumber,quantity])=>({cardNumber,quantity}));
        const episodes = mediaReaders.map(read => read());
        for (const episode of episodes) {
          if (episode.videos.some(video => !video.src)) throw new Error(episode.title + 'の動画ファイルを選択してください。');
        }
        const recipe={...previous,episodes,recipeId:id,character:previous.character,title:previous.title,nation:deck.nation,regulation:deck.regulation,clan:deck.clan,
          rideDeck:VGDeckRules.slots(deck,cards).map(slot=>deck.ride[slot.key]).filter(Boolean).map(cardNumber=>({cardNumber,quantity:1})),mainDeck:entries(deck.main),gDeck:entries(deck.g),
          editorDeck:structuredClone({...deck,id}),updatedAt:new Date().toISOString()};
        const {recipe:saved, recipes:updated, count} = await VGRecipeStore.save(recipe, {
          create:id === newRecipeId, gallery:changedCharacterMedia()
        });
        recipes = updated;
        populateExisting();
        return {deck:{...deck,id:saved.recipeId},message:'カード構成のある再現デッキ'+count+'件をまとめてJSONに書き出しました。'+VGRecipeStore.persistenceWarning};
      }
    }
  };
})();
