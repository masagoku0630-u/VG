const MissionLearningView = (() => {
  const dialog = document.createElement('dialog');
  dialog.id = 'learning-dialog';
  dialog.setAttribute('aria-labelledby', 'learning-title');
  dialog.innerHTML = `
    <h2 id="learning-title">NPCの学習データ</h2>
    <div class="learning-actions" role="group" aria-label="履歴の保存先">
      <button type="button" id="learning-public" aria-pressed="true">公開サイト</button>
      <button type="button" id="learning-local" aria-pressed="false">ローカル</button>
    </div>
    <p id="learning-stats"></p>
    <section id="learning-history-panel" aria-labelledby="learning-history-title">
      <h3 id="learning-history-title">フリーファイトの学習履歴</h3>
      <p id="learning-empty">NPC・オンライン対戦の記録がまだありません。</p>
      <ol id="learning-history" role="list"></ol>
      <button type="button" id="learning-older" hidden>過去の公開対戦を表示</button>
    </section>
    <section id="learning-review" aria-labelledby="learning-review-title" hidden>
      <button type="button" id="learning-back">学習履歴に戻る</button>
      <h3 id="learning-review-title">判断とNPCへの反映</h3>
      <p id="learning-review-match"></p>
      <p id="learning-review-rules"></p>
      <p id="learning-review-shared" hidden></p>
      <ol id="learning-judgments" role="list"></ol>
      <button type="button" id="learning-more" hidden>さらに表示</button>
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
  const historyPanel = dialog.querySelector('#learning-history-panel');
  const review = dialog.querySelector('#learning-review');
  const reviewList = dialog.querySelector('#learning-judgments');
  const reviewBack = dialog.querySelector('#learning-back');
  const more = dialog.querySelector('#learning-more');
  const publicButton = dialog.querySelector('#learning-public');
  const localButton = dialog.querySelector('#learning-local');
  const older = dialog.querySelector('#learning-older');
  const message = dialog.querySelector('#learning-message');
  const input = dialog.querySelector('input');
  const dates = new Intl.DateTimeFormat('ja-JP', {dateStyle:'medium', timeStyle:'medium'});
  const pageSize = 24;
  const archive = {records:[], sharedIds:new Set(), next:null};
  let selection, cards, visibleCount = pageSize, sharedStatus = 'loading';
  let published = true, loadingPublic = false, publicError = '';

  function renderStats() {
    const stats = dialog.querySelector('#learning-stats');
    if (published) {
      const matches = MissionLearning.history(undefined, archive.records).length;
      stats.textContent = publicError || (loadingPublic && !matches ? '公開サイトの学習履歴を読み込み中…' :
        `読み込み済みの公開対戦 ${matches}件。公開NPC戦はブラウザから、オンライン戦はサーバーから保存されます。`);
      return;
    }
    const {matches, online, sharedMatches, decisions, situations, storageError} = MissionLearning.stats();
    stats.textContent =
      `完了した対戦 ${matches}件（オンライン ${online}件）／判断の記録 ${decisions}件／学習した状況 ${situations}種類\n` +
      `アタック・ガードなどの選択を対戦結果から更新します。共有オンライン対戦 ${sharedMatches}件を参照しています。\n` +
      (storageError || '自分の対戦記録はこのブラウザに保存します。');
  }

  function renderMatch({id, mode, decisions, match, bothSeats}) {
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
    const player = bothSeats ? 'プレイヤー1' : published ? 'プレイヤー' : '自分';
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
    const inspect = document.createElement('button');
    inspect.type = 'button';
    inspect.className = 'learning-inspect';
    inspect.dataset.matchId = id;
    inspect.textContent = '判断とNPCへの反映を見る';
    inspect.onclick = () => {
      selection = id;
      visibleCount = pageSize;
      renderReview();
      review.scrollTop = 0;
      reviewBack.focus();
    };
    row.append(summary, when, details, inspect);
    return row;
  }

  function renderReview() {
    const details = selection == null ? undefined : MissionLearning.matchDetails(selection, undefined, published ? archive : undefined);
    review.hidden = !details;
    historyPanel.hidden = !!details;
    if (!details) return;
    const {mode, match, bothSeats, judgments} = details;
    const online = mode === 'online';
    const kind = online ? 'オンラインファイト' : 'NPCファイト';
    dialog.querySelector('#learning-review-match').textContent = [kind, match && dates.format(match.finishedAt)].filter(Boolean).join('　');
    dialog.querySelector('#learning-review-rules').textContent = judgments.length ?
      `同じ学習条件で選ばれた同じ行動をまとめています。NPCは次の対戦で、同じ条件の場面で選べる候補を比べます。基本評価を${MissionLearning.priorWeight}件分として、現在の記録の評価点と平均します。アタックなどは判断した側の勝敗、ガードは防げたか、使った枚数、勝敗などで評価します。実際の選択には盤面に応じた補正や探索も影響します。` :
      'この対戦で記録された判断はありません。';
    const shared = dialog.querySelector('#learning-review-shared');
    shared.hidden = !online || !judgments.length;
    const sharedReady = published ? 'loaded' : sharedStatus;
    shared.textContent = sharedReady === 'loaded' ?
      'オンライン共有の件数は、直近の共有データに含まれる、この履歴の判断数です。別の公開サイトでNPC戦を開く場合は、共有された判断が利用されます。' :
      sharedReady === 'loading' ? 'オンライン共有の反映状況を確認しています。' : 'オンライン共有の反映状況を取得できませんでした。';
    reviewList.replaceChildren(...judgments.slice(0, visibleCount).map(judgment =>
      MissionLearningJudgments.render(judgment, {mode, bothSeats, cards, sharedStatus:sharedReady, published})));
    more.hidden = judgments.length <= visibleCount;
  }

  function render() {
    renderStats();
    const history = MissionLearning.history(undefined, published ? archive.records : undefined);
    dialog.querySelector('#learning-empty').hidden = history.length > 0 || published && (loadingPublic || !!publicError);
    publicButton.setAttribute('aria-pressed', String(published));
    localButton.setAttribute('aria-pressed', String(!published));
    older.hidden = !published || !archive.next;
    older.disabled = loadingPublic;
    for (const id of ['learning-export', 'learning-import']) dialog.querySelector('#' + id).hidden = published;
    list.replaceChildren(...history.map(renderMatch));
    renderReview();
  }

  async function loadPublic(next) {
    if (loadingPublic) return;
    loadingPublic = true;
    publicError = '';
    render();
    try {
      const url = new URL('learning-history/public', location.href);
      if (next) {
        url.searchParams.set('beforeTime', next.time);
        url.searchParams.set('beforeId', next.id);
      }
      const response = await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(10000)});
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      const records = MissionLearning.validate(data);
      const previous = next ? archive.records : [];
      archive.records = [...new Map([...previous, ...records].map(record => [record.id, record])).values()];
      archive.sharedIds = new Set(data.sharedIds);
      archive.next = data.next;
    } catch (error) {
      publicError = error.message || '公開サイトの学習履歴を読み込めませんでした。';
    } finally {
      loadingPublic = false;
      if (dialog.open && published) render();
    }
  }

  function open() {
    selection = undefined;
    sharedStatus = 'loading';
    message.textContent = '';
    render();
    dialog.showModal();
    if (published) void loadPublic();
    void MissionLearning.refresh().then(() => { if (dialog.open) render(); });
    void FreeFightConnection.request('learning', {signal:AbortSignal.timeout(3000)})
      .then(MissionLearning.useShared).then(() => { sharedStatus = 'loaded'; }, () => { sharedStatus = 'failed'; })
      .then(() => { if (dialog.open) { renderStats(); renderReview(); } });
  }

  publicButton.onclick = () => {
    published = true;
    selection = undefined;
    message.textContent = '';
    if (loadingPublic) render();
    else void loadPublic();
  };
  localButton.onclick = () => {
    published = false;
    selection = undefined;
    message.textContent = '';
    render();
  };
  older.onclick = () => { if (archive.next) void loadPublic(archive.next); };

  reviewBack.onclick = () => {
    const id = selection;
    selection = undefined;
    renderReview();
    list.querySelector(`button[data-match-id="${CSS.escape(id)}"]`)?.focus();
  };
  more.onclick = () => {
    const previousCount = visibleCount;
    visibleCount += pageSize;
    renderReview();
    const next = reviewList.children[previousCount];
    next.tabIndex = -1;
    next.focus();
  };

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
  function setCards(catalog) {
    cards = catalog;
    if (dialog.open && selection != null) renderReview();
  }
  return {open, setCards};
})();

const learningButton = document.querySelector('#learning-data');
learningButton.onclick = () => MissionLearningView.open();
void MissionData.cards().then(catalog => {
  MissionLearningView.setCards(new Map(catalog.map(card => [card.cardId, card])));
}).catch(() => {});
learningButton.click();
