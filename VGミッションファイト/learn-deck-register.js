(() => {
  const editor = '../VGデッキ作成/VG-Deck-menu.html';
  const form = document.querySelector('#learn-deck-new');
  const clan = document.querySelector('#clan');
  const list = document.querySelector('#learn-deck-list');
  const status = document.querySelector('#learn-deck-status');
  const download = document.querySelector('#learn-deck-export');

  clan.replaceChildren(new Option('選択してください', ''), ...VGDeckRules.clans.map(name => new Option(name, name)));
  form.onsubmit = event => {
    event.preventDefault();
    const params = new URLSearchParams(new FormData(form));
    params.set('learnDeck', '1');
    location.assign(editor + '?' + params);
  };
  function renderDecks(decks) {
    const characters = new Map(LearnDeckStore.characters().map(character => [character.id, character.name]));
    list.replaceChildren();
    for (const deck of decks) {
      const link = document.createElement('a');
      link.href = editor + '?' + new URLSearchParams({ learnDeck: '1', deck: deck.id });
      const name = document.createElement('strong');
      const details = document.createElement('span');
      name.textContent = deck.name;
      details.textContent = deck.regulation + ' ｜ ' + deck.clan + ' ｜ メイン ' + VGDeckRules.total(deck.main) + '枚';
      if (characters.has(deck.characterId)) details.textContent += ' ｜ 相手役 ' + characters.get(deck.characterId);
      link.append(name, details);
      list.append(link);
    }
    status.textContent = decks.length ? decks.length + '件' : '登録済みデッキはありません。';
    download.disabled = !decks.length && !characters.size;
  }
  download.onclick = async () => {
    download.disabled = true;
    try { await LearnDeckStore.publish(); status.textContent = '練習用デッキとキャラの公開用JSONを上書きしました。'; }
    catch (error) { status.textContent = error.message; }
    finally { download.disabled = false; }
  };

  const characterForm = document.querySelector('#learn-character-editor');
  const fields = document.querySelector('#learn-character-fields');
  const characterEdit = document.querySelector('#learn-character-edit');
  const characterName = document.querySelector('#learn-character-name');
  const profileContainer = document.querySelector('#learn-character-profiles');
  const profileTemplate = document.querySelector('#learn-character-profile-template');
  const characterStatus = document.querySelector('#learn-character-status');
  const storyFields = ['対戦前', 'プレイヤー勝利', 'プレイヤー敗北', '再挑戦の確認', '再挑戦する時', 'ルール紹介へ戻る時'];

  function addDialogueFields(container, names, dialogueFields) {
    for (const name of names) {
      const label = document.createElement('label');
      const input = document.createElement('textarea');
      input.rows = 2;
      label.append(name, input);
      container.append(label);
      dialogueFields.set(name, input);
    }
  }
  function profileEditor(regulation, open) {
    const panel = profileTemplate.content.firstElementChild.cloneNode(true);
    panel.dataset.regulation = regulation;
    panel.open = open;
    panel.firstElementChild.textContent = regulation + 'の画像・セリフ';
    const imageInput = panel.querySelector('input[type="file"]');
    const preview = panel.querySelector('.learn-character-preview');
    const removeImage = panel.querySelector('[data-remove-image]');
    const dialogueFields = new Map();
    addDialogueFields(panel.querySelector('[data-story-fields]'), storyFields, dialogueFields);
    addDialogueFields(panel.querySelector('[data-coach-fields]'), Object.keys(learnDialogueDefaults), dialogueFields);
    profileContainer.append(panel);
    let imageUrl = '';
    let savedDialogue = {};

    function showImage(src) {
      if (preview.src.startsWith('blob:')) URL.revokeObjectURL(preview.src);
      preview.hidden = removeImage.hidden = !src;
      if (src) preview.src = src;
      else preview.removeAttribute('src');
    }
    imageInput.onchange = () => {
      showImage(imageInput.files[0] ? URL.createObjectURL(imageInput.files[0]) : imageUrl);
    };
    removeImage.onclick = () => {
      imageInput.value = '';
      imageUrl = '';
      showImage('');
    };
    return {
      edit(profile) {
        imageInput.value = '';
        imageUrl = profile?.image || '';
        savedDialogue = profile?.dialogue || {};
        showImage(imageUrl);
        for (const [name, input] of dialogueFields) input.value = savedDialogue[name]?.join('\n') || '';
      },
      async read() {
        const dialogue = { ...savedDialogue };
        for (const [name, input] of dialogueFields) {
          dialogue[name] = input.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        }
        const file = imageInput.files[0];
        const image = file ? await readImage(file) : imageUrl;
        return [regulation, { image, dialogue }];
      }
    };
  }
  const profiles = new Map(LearnDeckStore.regulations.map((regulation, index) => [regulation, profileEditor(regulation, index === 0)]));

  function editCharacter() {
    const character = LearnDeckStore.characters().find(item => item.id === characterEdit.value);
    characterName.value = character?.name || '';
    for (const [regulation, editor] of profiles) editor.edit(character?.profiles[regulation]);
  }
  function refreshCharacters(id = '') {
    characterEdit.replaceChildren(new Option('新しいキャラを登録', ''), ...LearnDeckStore.characters().map(character => new Option(character.name, character.id)));
    characterEdit.value = id;
    editCharacter();
  }
  characterEdit.onchange = () => {
    editCharacter();
    characterStatus.textContent = '';
  };
  async function readImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', .88);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  characterForm.onsubmit = async event => {
    event.preventDefault();
    if (fields.disabled) return;
    fields.disabled = true;
    try {
      const settings = await Promise.all([...profiles.values()].map(editor => editor.read()));
      const saved = await LearnDeckStore.saveCharacter({
        id: characterEdit.value, name: characterName.value.trim(),
        profiles: Object.fromEntries(settings)
      });
      refreshCharacters(saved.id);
      renderDecks(LearnDeckStore.read());
      characterStatus.textContent = 'キャラを保存しました。';
    } catch (error) {
      characterStatus.textContent = 'キャラを保存できませんでした。' + error.message;
    } finally {
      fields.disabled = false;
    }
  };
  LearnDeckStore.load().then(decks => {
    renderDecks(decks);
    refreshCharacters();
    fields.disabled = false;
  }).catch(error => { status.textContent = error.message; });
})();
