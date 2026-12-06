(() => {
  if (!new URLSearchParams(location.search).has('learnDeck')) return;
  const hub = '../登録・開発/learn-deck-register.html';
  document.title = 'ゲームで覚える用デッキ編集 | ヴァンガード';
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex,nofollow';
  document.head.append(robots);
  document.querySelector('main h1').textContent = 'ゲームで覚える用デッキ編集';
  document.querySelector('#deckStatus').previousElementSibling.textContent =
    '登録したデッキは、同じブラウザの「ゲームで覚える」で自分用・相手用に選べます。';
  const characterLabel = document.createElement('label');
  characterLabel.textContent = '相手として登場するキャラ ';
  const characterSelect = document.createElement('select');
  characterLabel.append(characterSelect);
  document.querySelector('#deckName').closest('.deck-toolbar').after(characterLabel);
  for (const link of document.querySelectorAll('a[href="VG-Deck-top.html"]')) {
    link.href = hub;
    link.textContent = '練習用デッキ登録に戻る';
  }
  window.VGRecipeRegistration = {
    allowedRegulation: LearnDeckStore.supports,
    store: {
      load: LearnDeckStore.load,
      read: LearnDeckStore.read,
      save: deck => LearnDeckStore.save({ ...deck, characterId: characterSelect.value })
    },
    loaded(deck) {
      characterSelect.add(new Option('指定なし', ''));
      for (const character of LearnDeckStore.characters()) {
        characterSelect.add(new Option(character.name, character.id));
      }
      if (deck.characterId && ![...characterSelect.options].some(option => option.value === deck.characterId)) {
        characterSelect.add(new Option('登録元のキャラが見つかりません', deck.characterId));
      }
      characterSelect.value = deck.characterId || '';
    },
    extraContents: () => characterSelect.value,
    afterSaved: () => location.assign(hub)
  };
})();
