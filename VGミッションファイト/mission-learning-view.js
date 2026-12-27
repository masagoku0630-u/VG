const MissionLearningView = (() => {
  const dialog = document.createElement('dialog');
  dialog.id = 'learning-dialog';
  dialog.setAttribute('aria-labelledby', 'learning-title');
  dialog.innerHTML = `
    <h2 id="learning-title">NPCの学習データ</h2>
    <p id="learning-stats"></p>
    <section aria-labelledby="learning-history-title">
      <h3 id="learning-history-title">フリーファイトの学習履歴</h3>
      <p id="learning-empty">NPC・オンライン対戦の記録がまだありません。</p>
      <ol id="learning-history" role="list"></ol>
    </section>
    <p id="learning-message" role="status"></p>
    <div class="learning-actions">
      <button type="button" id="learning-export">JSONを書き出す</button>
      <button type="button" id="learning-import">JSONを読み込む</button>
      <button type="button" id="learning-close" autofocus>閉じる</button>
      <input type="file" accept=".json,application/json" hidden>
    </div>`;
  document.body.append(dialog);

  const list = dialog.querySelector('#learning-history');
  const message = dialog.querySelector('#learning-message');
  const input = dialog.querySelector('input');
  const dates = new Intl.DateTimeFormat('ja-JP', {dateStyle:'medium', timeStyle:'medium'});
  let preferredId;

  function renderStats() {
    const {matches, online, sharedMatches, decisions, situations, storageError} = MissionLearning.stats();
    dialog.querySelector('#learning-stats').textContent =
      `完了した対戦 ${matches}件（オンライン ${online}件）／判断の記録 ${decisions}件／学習した状況 ${situations}種類\n` +
      `アタック・ガードなどの選択を対戦結果から更新します。共有オンライン対戦 ${sharedMatches}件を参照しています。\n` +
      (storageError || '自分の対戦記録はこのブラウザに保存します。');
  }

  function renderMatch({mode, decisions, match, bothSeats}) {
    const row = document.createElement('li');
    const summary = document.createElement('h4');
    const when = document.createElement(match ? 'time' : 'span');
    const online = mode === 'online';
    summary.textContent = online ? 'オンラインファイト' : 'NPCファイト';
    if (match) {
      when.dateTime = new Date(match.finishedAt).toISOString();
      when.textContent = dates.format(match.finishedAt);
    } else when.textContent = '終了日時の記録なし';
    const details = document.createElement('dl');
    const player = bothSeats ? 'プレイヤー1' : '自分';
    const opponent = bothSeats ? 'プレイヤー2' : '相手';
    const fields = [
      [bothSeats ? 'プレイヤー1の名前' : '自分のプレイヤー名', match?.player.name],
      [player + 'のデッキ', match?.player.deckName],
      [bothSeats ? 'プレイヤー2の名前' : '相手のプレイヤー名', match?.opponent.name],
      [opponent + 'のデッキ', match?.opponent.deckName],
      ['記録した判断', `${decisions}件`]
    ];
    for (const [label, value] of online ? fields : fields.slice(1)) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value || '記録なし';
      details.append(term, description);
    }
    row.append(summary, when, details);
    return row;
  }

  function render() {
    renderStats();
    const history = MissionLearning.history(preferredId);
    dialog.querySelector('#learning-empty').hidden = history.length > 0;
    list.replaceChildren(...history.map(renderMatch));
  }

  function open(recordId) {
    preferredId = recordId;
    message.textContent = '';
    render();
    dialog.showModal();
    void MissionLearning.refresh().then(() => { if (dialog.open) render(); });
    void FreeFightConnection.request('learning', {signal:AbortSignal.timeout(3000)})
      .then(MissionLearning.useShared).then(renderStats).catch(() => {});
  }

  dialog.querySelector('#learning-export').onclick = () => {
    const blob = new Blob([JSON.stringify(MissionLearning.exportData(), null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = 'VG-fight-learning.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  dialog.querySelector('#learning-import').onclick = () => input.click();
  dialog.querySelector('#learning-close').onclick = () => dialog.close();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    try {
      if (file.size > 20 * 1024 * 1024) throw Error('20MB以内のJSONを選んでください。');
      const count = await MissionLearning.importData(JSON.parse(await file.text()));
      render();
      message.textContent = `${count}件を追加しました。同じ対戦の重複は除外しました。`;
    } catch (error) {
      message.textContent = `読み込めませんでした：${error.message}`;
    }
  };
  document.querySelector('#learning-data').onclick = () => open();
  return {open};
})();
