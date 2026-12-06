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
    <p>対象のキャラクター・話数を「レシピ選択」から選ぶと編集画面を開きます。</p><div id="recipeMedia"></div>`;
  const $ = id => document.getElementById(id);
  const option = (text,value=text) => { const el = document.createElement('option'); el.textContent=text;el.value=value;return el; };
  const params = new URLSearchParams(location.search);
  // レシピ選択を選ぶまではカード編集欄を表示しない。
  if (!params.has('deck')) for (const el of area.parentElement.children) {
    if (el !== area && el.tagName !== 'H1') el.hidden = true;
  }
  function navigate(query) {
    const url = new URL(location.href);
    url.search = query;
    url.hash = '';
    location.assign(url.href);
  }

  function showEditingTarget() {
    const current = recipes.find(r => r.recipeId === params.get('deck'));
    if (!current) return;
    $('recipeEditing').replaceChildren('編集中：' + current.character, document.createElement('br'), formatVGRecipeTitle(current.title),
        $('recipeExisting').value !== current.recipeId ? '（別のレシピを選択しています）' : '');
  }
  $('recipeExisting').addEventListener('change', () => {
    const selected = $('recipeExisting').value;
    if (selected) navigate(new URLSearchParams({deck:selected}));
    $('recipeExisting').value = params.get('deck') || '';
  });
  let recipes = [], catalog = [], cards = new Map();
  $('recipeRecover').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const count = await VGRecipeStore.recover(JSON.parse(await file.text()));
      recipes = await VGDeckRecipes.load();
      const selected = $('recipeExisting').value;
      populateExisting();
      $('recipeExisting').value = selected;
      $('recipeRecoveryStatus').textContent = count + '件のカード構成を取り込みました。対象のレシピを選び直すと反映されます。次の登録時にまとめて書き出します。';
      if (count && params.has('deck')) {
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
        apply(values);
        status.textContent = files.map(file => file.name).join('、');
      } catch {
        status.textContent = '読み込めませんでした。もう一度選んでください。';
      } finally {
        filesLoading--;
        input.disabled = false;
        input.value = '';
      }
    };
    label.append(input, status);
    return label;
  }
  function editMedia(recipe) {
    const host = $('recipeMedia');
    host.replaceChildren();
    const details = document.createElement('details');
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
      legend.append(formatVGRecipeTitle(episode.title || recipe.title));
      const photos = document.createElement('div');
      const photoValues = new Map();
      function addPhoto(src) {
        const row = document.createElement('div');
        const img = document.createElement('img');
        img.src = src;
        img.alt = '登録写真';
        img.width = 96;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '写真を外す';
        remove.onclick = () => { photoValues.delete(row); row.remove(); };
        row.append(img, remove);
        photos.append(row);
        photoValues.set(row, src);
      }
      for (const src of episode.photos || []) addPhoto(src);
      const photoPicker = picker('写真を追加', 'image/*', true, values => values.forEach(addPhoto));
      const videos = document.createElement('div');
      function addVideo(item = {}) {
        const row = document.createElement('fieldset');
        for (const [key, caption] of [['src','動画のパス'],['thumbnail','サムネイルのパス（任意）'],['title','動画タイトル（任意）']]) {
          const field = document.createElement('label');
          field.textContent = caption + ' ';
          const input = document.createElement('input');
          input.name = key;
          input.value = item[key] || '';
          field.append(input);
          if (key !== 'title') {
            input.type = 'hidden';
            field.replaceChildren(input);
            const isVideo = key === 'src';
            const selected = document.createElement('span');
            selected.textContent = input.value ? '登録済み ' : '';
            field.append(selected);
            row.append(picker(isVideo ? '動画ファイル' : 'サムネイル画像（任意）',
              isVideo ? 'video/*' : 'image/*', false, ([value]) => { input.value = value; selected.textContent = ''; }));
          }
          row.append(field);
        }
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'この動画を外す';
        remove.onclick = () => row.remove();
        row.append(remove);
        videos.append(row);
      }
      for (const video of episode.videos || []) addVideo(typeof video === 'string' ? {src:video} : video);
      const add = document.createElement('button');
      add.type = 'button';
      add.textContent = '動画を追加';
      add.onclick = () => addVideo();
      box.append(legend, photos, photoPicker, videos, add);
      details.append(box);
      return () => ({
        ...episode,
        photos:[...photoValues.values()],
        videos:Array.from(videos.children, row => Object.fromEntries(
          Array.from(row.querySelectorAll('input[name]'), input => [input.name,input.value.trim()])
        )).filter(video => video.src || video.title || video.thumbnail)
      });
    });
  }
  function toDeck(recipe) {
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
    $('recipeExisting').replaceChildren(option('選択してください',''),...recipes.map(r=>option(`${r.character}：${r.title}`,r.recipeId)));
    $('recipeExisting').value = params.get('deck') || '';
  }
  window.VGRecipeRegistration = {
    requiresExisting: true,
    animeRecipe: true,
    cardCatalog: () => catalog,
    mediaContents: () => mediaReaders.map(read => read()),
    afterSaved(saved) {
      mediaReaders = [];
      $('recipeMedia').replaceChildren();
      params.delete('deck');
      history.replaceState(null, '', location.pathname);
      $('recipeExisting').value = '';
      $('recipeEditing').textContent = saved.message + ' 次のレシピを選択してください。';
      document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
      for (const el of area.parentElement.children) {
        if (el !== area && el.tagName !== 'H1') el.hidden = true;
      }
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
      editMedia(recipes.find(recipe => recipe.recipeId === deck.id));
      $('deckName').readOnly = true;
      $('reviewDeckName').readOnly = true;
    },
    store: {
      async load() {
        recipes=await VGDeckRecipes.load();
        const response=await CardCatalog.fetch('../VGカードリスト/cards_data.json',{cache:'no-store'});
        if(!response.ok)throw new Error('カードデータを読み込めませんでした。');
        catalog=await response.json();
        cards=new Map(catalog.map(c=>[c.cardId,c]));
        populateExisting();
      },
      read() {
        // 未登録カードがある他のレシピは、現在編集中のレシピを妨げない。
        return recipes.filter(r=>r.recipeId===params.get('deck')).map(toDeck);
      },
      async save(deck) {
        if (filesLoading) throw new Error('素材の読み込みが終わってから登録してください。');
        const id=deck.id;
        if ($('recipeExisting').value !== id) {
          throw new Error('レシピ選択と編集中のレシピが異なります。レシピを選び直してください。');
        }
        const previous=recipes.find(r=>r.recipeId===id);
        if(!previous)throw new Error('レシピ選択から登録先の話数を選択してください。');
        const entries=map=>Object.entries(map).map(([cardNumber,quantity])=>({cardNumber,quantity}));
        const episodes = mediaReaders.map(read => read());
        for (const episode of episodes) {
          if (episode.videos.some(video => !video.src)) throw new Error(episode.title + 'の動画のパスを入力してください。');
        }
        const recipe={...previous,episodes,recipeId:id,character:previous.character,title:previous.title,nation:deck.nation,regulation:deck.regulation,clan:deck.clan,
          rideDeck:VGDeckRules.slots(deck,cards).map(slot=>deck.ride[slot.key]).filter(Boolean).map(cardNumber=>({cardNumber,quantity:1})),mainDeck:entries(deck.main),gDeck:entries(deck.g),
          editorDeck:structuredClone({...deck,id}),updatedAt:new Date().toISOString()};
        const count = await VGRecipeStore.save(recipe);
        recipes=recipes.filter(r=>r.recipeId!==id).concat(recipe);populateExisting();$('recipeExisting').value=id;
        return {deck:{...deck,id},message:'カード構成のある再現デッキ'+count+'件をまとめてJSONに書き出しました。'+VGRecipeStore.persistenceWarning};
      }
    }
  };
})();
