(() => {
  const params = new URLSearchParams(location.search), id = params.get('mission'), side = params.get('side'); let data, mission;
  const area = document.getElementById('recipeRegistration'); area.replaceChildren(); const title = document.createElement('h2'); title.textContent = (side === 'opponent' ? '相手' : '自分') + 'のミッション用デッキ'; area.append(title);
  const back = document.createElement('a'); back.textContent = 'ミッション設定へ戻る'; back.href = '../登録・開発/mission-editor.html?mission=' + encodeURIComponent(id || ''); area.append(back);
  document.getElementById('missionEditorBack').href = back.href;
  const script = document.createElement('script'); script.src = '../VGミッションファイト/mission-data.js'; const ready = new Promise((resolve, reject) => { script.onload = resolve; script.onerror = () => reject(Error('保存処理を読み込めません')); }); document.head.append(script);
  window.VGRecipeRegistration = {
    loaded() { }, store: {
      async load() { await ready; if (!['player', 'opponent'].includes(side)) throw Error('自分または相手を選択してください'); data = await MissionData.load(); mission = data.missions.find(m => m.id === id); if (!mission) throw Error('先にミッションを登録してください'); }, read() { return mission[side]?.editorDeck ? [mission[side].editorDeck] : []; }, async save(deck) {
        // 別タブで編集した他のミッション・反対側のデッキも保持する。
        data = await MissionData.load(); mission = data.missions.find(m => m.id === id); if (!mission) throw Error('ミッションが見つかりません');
        const previous = mission[side] || {}; deck = { ...structuredClone(deck), id: side };
        const entries = map => Object.entries(map || {}).map(([cardId, count]) => ({ cardId, count }));
        const ride = {}; Object.values(deck.ride || {}).forEach(c => ride[c] = (ride[c] || 0) + 1);
        mission[side] = { ...previous, editorDeck: deck, main: entries(deck.main), ride: entries(ride), g: entries(deck.g), field: previous.field || {}, hand: previous.hand || [], damage: previous.damage || [], soul: previous.soul || [], drop: previous.drop || [], order: previous.order || [] };
        mission.placementNeedsReview = true; MissionData.save(data);
        // 共通編集画面のURL更新後にも、ミッションの登録先を保持する。
        setTimeout(() => {
          const savedURL = new URL(location.href);
          savedURL.search = new URLSearchParams({ mission: id, side, deck: side }).toString();
          history.replaceState(null, '', savedURL);
        }, 0);
        return { deck, message: 'ミッション用デッキを保存しました。「ミッション設定へ戻る」から開始配置を設定してください。' };
      }
    }
  };
})();
