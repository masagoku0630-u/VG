(() => {
  const evidence = document.querySelector('#ability-evidence');
  const search = document.querySelector('#ability-search');
  const filter = document.querySelector('#ability-filter');
  const count = document.querySelector('#ability-count');
  const list = document.querySelector('#ability-card-results');
  const more = document.querySelector('#ability-more');
  const recheck = document.querySelector('#ability-recheck');
  const labels = {
    missing:'未処理', pending:'未処理(承認待ち)',
    implemented:'処理済み(未検証)', verified:'処理済み(検証済み)'
  };
  const pageSize = 30;
  let rows = [];
  let visible = pageSize;
  let updating = false;
  let refreshRequested = false;
  let poll;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function badge(status, suffix = '') {
    const node = element('span', labels[status] + suffix);
    node.className = 'ability-badge';
    node.dataset.status = status;
    return node;
  }

  function cardRow(card, abilities) {
    const item = document.createElement('li');
    const details = document.createElement('details');
    const summary = element('summary', `${card.name}（${card.cardId}）`);
    for (const [status, blocks] of Map.groupBy(abilities, block => block.status)) {
      summary.append(badge(status, abilities.length > 1 ? ` ${blocks.length}件` : ''));
    }
    details.append(summary, element('p', card.type || ''));
    for (const ability of abilities) {
      const block = document.createElement('section');
      block.className = 'ability-block';
      block.append(badge(ability.status), element('pre', ability.text));
      if (ability.reason) block.append(element('p', ability.reason));
      if (ability.draft?.reason) block.append(element('p', `Edgeの調査結果　${ability.draft.reason}`));
      if (ability.draft?.time) {
        block.append(element('p', `調査日時　${new Date(ability.draft.time).toLocaleString('ja-JP')}`));
      }
      if (ability.status === 'pending') {
        const approve = element('button', 'この処理案を承認');
        approve.type = 'button';
        const message = element('p', '');
        message.setAttribute('role', 'status');
        approve.addEventListener('click', () => void EdgeAbilityReview.approve(ability.draft, approve, message));
        block.append(element('p', '実行文の案'), element('pre', ability.draft.execution), approve, message);
      }
      details.append(block);
    }
    item.append(details);
    return item;
  }

  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

  function render() {
    const query = normalize(search.value);
    const status = filter.value;
    let abilities = 0;
    let cards = 0;
    const fragment = document.createDocumentFragment();
    for (const card of rows) {
      if (query && ![card.name || '', card.cardId].some(text => normalize(text).includes(query))) continue;
      const matches = status === 'all' ? card.abilities : card.abilities.filter(block => block.status === status);
      if (!matches.length) continue;
      abilities += matches.length;
      if (++cards <= visible) fragment.append(cardRow(card, matches));
    }
    count.textContent = cards ? `${cards.toLocaleString('ja-JP')}枚 ／ ${abilities.toLocaleString('ja-JP')}能力` : '該当するカードがありません。';
    more.hidden = cards <= visible;
    list.replaceChildren(fragment);
  }

  function describeAudit(audit) {
    if (audit.running) return '既存の能力を検証中です。完了すると一覧が更新されます。';
    if (audit.failedAt) return '再検証が完了しませんでした。開発サーバーの出力を確認してください。';
    if (audit.status === 'missing') return '動作検証結果がありません。検証が済むと結果が表示されます。';
    if (audit.status === 'stale') return 'カードやエンジンが更新されたため、以前の動作検証結果を保留しています。';
    const notes = [
      `${new Date(audit.checkedAt).toLocaleString('ja-JP')} の動作検証`,
      `能力単体 ${audit.tests.focused}件合格`,
      `再現デッキ ${audit.tests.recipes ? '合格' : '要確認'}`,
      `構築済みデッキ ${audit.tests.trials ? '合格' : '要確認'}`
    ];
    if (audit.tests.failed.length) notes.push(`要確認　${audit.tests.failed.join('、')}`);
    return notes.join(' ｜ ');
  }

  async function refresh() {
    if (updating) { refreshRequested = true; return; }
    updating = true;
    try {
      let audit;
      try {
        const response = await fetch('ability-review/evidence', {cache:'no-store', signal:AbortSignal.timeout(15_000)});
        if (!response.ok) throw Error();
        audit = await response.json();
      } catch { audit = {status:'missing', verified:[]}; }
      rows = await EdgeAbilityReview.inventory(audit);
      evidence.textContent = describeAudit(audit);
      recheck.disabled = !!audit.running;
      clearTimeout(poll);
      if (audit.running) poll = setTimeout(() => void refresh(), 5_000);
      render();
    } catch {
      evidence.textContent = 'カード能力の検査結果を読み込めませんでした。開発サーバーを確認してください。';
    } finally {
      updating = false;
      if (refreshRequested) { refreshRequested = false; void refresh(); }
    }
  }

  recheck.addEventListener('click', async () => {
    recheck.disabled = true;
    evidence.textContent = '既存の能力を検証中です。';
    try {
      const response = await fetch('ability-review/evidence', {method:'POST', headers:{'X-VG-Ability-Audit':'1'}, signal:AbortSignal.timeout(15_000)});
      if (!response.ok) throw Error();
      void refresh();
    } catch {
      evidence.textContent = '再検証を開始できませんでした。開発サーバーを確認してください。';
      recheck.disabled = false;
    }
  });

  function applyFilter() { visible = pageSize; render(); }
  search.addEventListener('input', applyFilter);
  filter.addEventListener('change', applyFilter);
  more.addEventListener('click', () => { visible += pageSize; render(); });
  document.addEventListener('vg-ability-review-refresh', () => void refresh());
  window.addEventListener('storage', event => {
    if (event.key === 'vg.edgeBatch.lastMetrics') void refresh();
  });
  void refresh();
})();
