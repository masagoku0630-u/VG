(async () => {
  const $ = id => document.getElementById(id);
  const el = (tag, text = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  function button(text, action) {
    const element = el('button', text);
    element.type = 'button';
    element.onclick = action;
    return element;
  }

  let cards = [], selected = null, blockIndex = 0;
  let registrations = AbilityBlocks.snapshot(), generation;
  let termActions = [];
  let clearLegacyExecution = false;
  let draftClarifications = new Map();
  const exactMatches = new Map();
  const blocks = new Map();
  const rules = card => {
    const grouped = new Map();
    for (const rule of MissionTextCompiler.compile(card.effect, registrations)) {
      if (!grouped.has(rule.text)) grouped.set(rule.text, []);
      grouped.get(rule.text).push(rule);
    }
    return [...grouped.values()].map(variants => ({ ...(variants.find(rule => !rule.ok) || variants[0]), variants }));
  };
  const executable = rows => rows.length > 0 && rows.every(rule => rule.ok);
  function done(card) {
    const texts = blocks.get(card);
    return (texts.some(text => registrations.has(text)) || AbilityVocabulary.reviewed(card)) && executable(rules(card));
  }
  const source = () => blocks.get(selected)?.[blockIndex];
  const normalizeSearch = text => text.normalize('NFKC').toLowerCase();
  const filters = { format: '', affiliations: [], grades: [], cardTypes: [], triggers: [] };
  const filterGroups = {
    format: 'ability-regulation-buttons', affiliations: 'ability-affiliation-buttons', grades: 'ability-grade-buttons',
    cardTypes: 'ability-type-buttons', triggers: 'ability-trigger-buttons'
  };

  function setFilterButtons(key, choices) {
    $(filterGroups[key]).replaceChildren(...choices.map(choice => {
      const [value, label] = Array.isArray(choice) ? choice : [choice, choice];
      const control = button(label, () => {
        if (key === 'format') {
          filters.format = filters.format === value ? '' : value;
          resetAffiliations();
        } else {
          const values = filters[key];
          const index = values.indexOf(value);
          if (index === -1) values.push(value);
          else values.splice(index, 1);
        }
        updateFilterButtons();
        renderCards();
      });
      control.dataset.value = value;
      return control;
    }));
  }

  function resetAffiliations() {
    const clans = VGCardMetadata.usesClan(filters.format);
    filters.affiliations.length = 0;
    $('ability-affiliation-label').textContent = clans ? 'クラン' : '国家';
    setFilterButtons('affiliations', clans ? VGCardMetadata.listClans : VGCardMetadata.listNations);
  }

  function updateFilterButtons() {
    for (const [key, id] of Object.entries(filterGroups)) {
      for (const control of $(id).children) {
        const { value } = control.dataset;
        if (key === 'format') {
          control.setAttribute('aria-pressed', String(filters.format === value));
          continue;
        }
        const trigger = key === 'triggers';
        control.hidden = trigger && VGCardMetadata.hidesTrigger(filters.format, value);
        control.disabled = control.hidden ||
          ((key === 'cardTypes' || trigger) && !VGCardMetadata.gradeAllowsFilter(filters.grades, trigger ? 'triggerType' : 'cardType', value)) ||
          (trigger && filters.cardTypes.length > 0 && !filters.cardTypes.includes('トリガーユニット'));
        const index = filters[key].indexOf(value);
        if (control.disabled && index !== -1) filters[key].splice(index, 1);
        control.setAttribute('aria-pressed', String(filters[key].includes(value)));
      }
    }
  }

  function scrollToProcessing() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (source()) {
      $('ability-block-form').focus({ preventScroll: true });
      $('ability-block-notes').scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    } else $('ability-selected').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }

  function renderCards() {
    const criteria = {
      ...filters, keyword: VGCardMetadata.searchText($('ability-card-search').value).trim(),
      nameOnly: $('ability-card-name-only').checked
    };
    const pack = $('ability-pack-filter').value;
    const filter = $('ability-filter').value;
    const found = cards.filter(card => (!pack || getCardSet(card.cardId) === pack) &&
      VGCardMetadata.matchesListFilters(card, criteria) &&
      (filter === 'all' || (filter === 'done') === done(card)));
    $('ability-load-status').textContent = `${found.length}件${found.length > 60 ? '（先頭60件を表示）' : ''}`;
    $('ability-card-results').replaceChildren(...found.slice(0, 60).map(card => {
      const entry = button('', () => {
        selected = card;
        blockIndex = 0;
        $('ability-card-results').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        entry.setAttribute('aria-pressed', 'true');
        renderSelection();
        scrollToProcessing();
      });
      entry.setAttribute('aria-pressed', String(card === selected));
      if (card.image) {
        const image = el('img');
        image.src = card.image;
        image.alt = '';
        image.loading = 'lazy';
        entry.append(image);
      }
      entry.append(el('span', card.name + ' / ' + card.cardId), el('small', done(card) ? '処理済み' : '未処理'));
      return entry;
    }));
  }

  function draftNotes(notes) {
    setInput(notes);
    $('ability-block-status').textContent = '処理案を入力しました。対象・枚数・条件を確認して保存してください。';
  }

  function setInput(text) {
    const field = $('ability-block-notes');
    field.value = text;
    field.focus();
    renderDraft();
  }

  function draftTiming() {
    if ($('ability-timing-settings').hidden) return null;
    let canonical = $('ability-timing-event').value;
    if (!canonical) return null;
    if (canonical === 'このユニットがライドされた時') canonical = MissionTextCompiler.formatRideTiming({
      name: $('ability-ride-name').value, nameMode: $('ability-ride-name-mode').value, grade: $('ability-ride-grade').value, gradeMode: $('ability-ride-grade-mode').value
    });
    const phrase = $('ability-timing-phrase').value.normalize('NFKC').trim().replace(/[,、]$/u, '');
    if (canonical === 'このユニットがライドされた時') {
      const target = MissionTextCompiler.readRideTarget(phrase);
      if (target) canonical = MissionTextCompiler.formatRideTiming(target);
    }
    return { phrase, canonical };
  }

  function renderTiming() {
    const text = source(), timing = draftTiming();
    const status = $('ability-timing-status');
    if (!text || $('ability-timing-settings').hidden) return;
    $('ability-ride-target').hidden = $('ability-timing-event').value !== 'このユニットがライドされた時';
    if (timing) {
      const rule = MissionTextCompiler.timingRule(text, timing);
      status.textContent = rule.ok ? '登録する発動タイミング　' + timing.canonical + '。同じ発動文の未対応能力にも適用されます。' : MissionTextCompiler.failureMessage(rule);
    } else {
      const rule = MissionTextCompiler.compileLine(text);
      status.textContent = rule.reason === '発動タイミングが未対応' ? '原文の発動部分に対応するタイミングを選んでください。' : '原文から発動タイミングを判定します。';
    }
  }

  function draftRegistration() {
    const text = source();
    const notes = $('ability-block-notes').value.trim();
    const saved = registrations.get(text);
    const timing = draftTiming();
    const clarifications = [...draftClarifications].filter(([, explanation]) => explanation.trim())
      .map(([fragment, explanation]) => ({ fragment, explanation: explanation.trim() }));
    const changed = JSON.stringify(clarifications) !== JSON.stringify(saved?.clarifications || []);
    let legacy = !clearLegacyExecution && saved?.execution && saved.execution !== saved.notes &&
      !changed && (!saved.ai || notes === saved.notes) ? saved.execution : '';
    if (saved?.ai && legacy && !MissionTextCompiler.compileReplacement(legacy, text, timing)?.ok) legacy = '';
    const editingLegacyMemo = legacy && notes === saved.notes;
    const enteredRule = MissionTextCompiler.compileReplacement(notes, text, timing);
    const matchesOriginal = MissionTextCompiler.compareSummary(notes, MissionTextCompiler.mappedTiming(text, timing) || text) === true;
    let execution = legacy;
    if (!editingLegacyMemo) {
      if (matchesOriginal || notes === text) execution = '';
      else if (enteredRule?.ok) execution = notes;
      const clarified = MissionTextCompiler.compileClarifications(text, notes, timing, clarifications);
      if (clarified?.ok) execution = clarified.text;
    }
    const registration = { text, notes, execution };
    if (saved?.ai && execution && execution === legacy) registration.ai = true;
    if (timing) registration.timing = timing;
    if (clarifications.length) registration.clarifications = clarifications;
    return registration;
  }

  function updateClarificationRequirement() {
    $('ability-block-notes').required = ![...draftClarifications.values()].some(value => value.trim());
  }

  function clarificationEditor(fragment, showFragment = true) {
    const editor = el('div'); editor.className = 'ability-clarification';
    if (showFragment) editor.append(el('p', '補足する箇所'), el('pre', fragment));
    const label = el('label', 'この箇所の意味・処理を補足');
    const input = el('textarea');
    input.dataset.fragment = fragment;
    input.placeholder = '例：山札の一番上のカードを1枚、手札に加える。';
    input.value = draftClarifications.get(fragment) || '';
    input.rows = 2;
    input.oninput = () => {
      draftClarifications.set(fragment, input.value);
      updateClarificationRequirement();
    };
    label.append(input);
    const save = button('補足を保存して再判定', () => {
      if (!input.value.trim()) { input.focus(); return; }
      $('ability-block-form').requestSubmit();
    });
    editor.append(label, save);
    return editor;
  }

  function focusClarification(fragment) {
    if (!draftClarifications.has(fragment)) draftClarifications.set(fragment, '');
    renderDraft();
    const input = [...$('ability-block-form').querySelectorAll('textarea[data-fragment]')].find(field => field.dataset.fragment === fragment);
    input?.focus();
  }

  function renderDraft() {
    if (!source()) return;
    const { text, notes, execution, ai, timing, clarifications } = draftRegistration();
    const usesSavedExecution = execution && execution !== notes;
    const canExecute = MissionTextCompiler.compileReplacement(execution, text, timing)?.ok;
    const sourceRule = MissionTextCompiler.compileSource(text, timing);
    const summaryMatches = MissionTextCompiler.compareSummary(notes, MissionTextCompiler.mappedTiming(text, timing) || text);
    let message;
    if (canExecute) {
      message = ai ? 'ファイトではAIで解釈した実行文を使います。' : clarifications?.length ? '補足を反映した能力文をファイトで使えます。' :
        usesSavedExecution ? 'ファイトでは保存済みの実行文を使います。' : 'ファイトではこの欄の能力文を使います。';
    } else if (summaryMatches === true) {
      message = '短い説明と原文の処理が一致しました。ファイトでは原文の発動条件と回数制限も適用し、追加効果を含めた原文全体の処理を実行します。';
    } else if (sourceRule.ok) {
      if (summaryMatches === false) message = '入力した処理とカードの原文に違いがあります。ファイトではカードの原文を使います。';
      else message = notes && notes !== text ? '入力はメモとして保存し、ファイトではカードの原文を使います。' : 'カードの原文で自動処理できます。';
    } else {
      message = 'メモとして保存できます。保存時にブラウザ内蔵AIで自動処理用の文章への変換を試みます。';
    }
    const plan = $('ability-input-plan');
    if (plan.textContent !== message) plan.textContent = message;
    const draftDiagnostic = $('ability-draft-diagnostic');
    draftDiagnostic.replaceChildren();
    draftDiagnostic.hidden = !!(canExecute || sourceRule.ok || summaryMatches === true);
    let activeFragment = '';
    if (!draftDiagnostic.hidden) {
      const editing = notes && notes !== text;
      const clarified = MissionTextCompiler.compileClarifications(text, notes, timing, clarifications);
      const failure = clarified || (editing ? MissionTextCompiler.compileReplacement(notes, text, timing) || { ok: false, text: notes, rest: notes, reason: '処理内容を1件の能力文にまとめてください。' } : sourceRule);
      if (!failure.ok) {
        const diagnostic = diagnosticBlock(failure, clarified ? '補足を反映した文章' : editing ? '入力した処理内容' : 'カードの原文');
        activeFragment = MissionTextCompiler.diagnose(failure).fragment;
        if (activeFragment) diagnostic.append(clarificationEditor(activeFragment, false));
        draftDiagnostic.append(diagnostic);
      }
      else draftDiagnostic.hidden = true;
    }
    const otherClarifications = $('ability-clarifications');
    otherClarifications.replaceChildren();
    for (const fragment of draftClarifications.keys()) {
      if (fragment !== activeFragment) otherClarifications.append(clarificationEditor(fragment));
    }
    otherClarifications.hidden = !otherClarifications.childElementCount;
    updateClarificationRequirement();
    $('ability-draft-legacy').hidden = !usesSavedExecution;
    $('ability-draft-legacy-text').textContent = usesSavedExecution ? execution : '';
    renderTiming();
  }

  function renderSimilar(text) {
    const section = $('ability-similar');
    const similar = AbilityBlocks.similar(text, registrations);
    section.replaceChildren();
    if (!similar.length) return;
    section.append(el('h4', '似ている登録済みの能力'));
    for (const candidate of similar) {
      const detail = el('details');
      detail.append(el('summary', candidate.text.split('\n')[0]));
      if (candidate.text.includes('\n')) detail.append(el('p', candidate.text));
      if (candidate.notes) detail.append(el('p', candidate.notes), button('処理案として入力', () => draftNotes(candidate.notes)));
      for (const { fragment, explanation } of candidate.clarifications || []) detail.append(el('p', fragment + ' → ' + explanation));
      section.append(detail);
    }
  }

  function renderSelection(resetDraft = true) {
    const editor = $('ability-block-editor');
    const text = source();
    const rows = selected ? rules(selected) : [];
    $('ability-selected').replaceChildren();
    if (selected) $('ability-selected').append(el('h3', selected.name + ' / ' + selected.cardId));
    editor.hidden = !text;
    if (resetDraft) {
      generation?.abort();
      generation = null;
      $('ability-generate').disabled = false;
      $('ability-ai-status').textContent = '';
      $('ability-ai-result').replaceChildren();
    }
    if (text) {
      $('ability-block-list').replaceChildren(...blocks.get(selected).map((block, index) => {
        const select = button(block, () => {
          if (blockIndex === index) return;
          blockIndex = index;
          renderSelection();
          $('ability-block-list').children[index].focus();
        });
        select.setAttribute('aria-pressed', String(index === blockIndex));
        const ready = rows[index]?.ok;
        const saved = registrations.has(block);
        const status = el('small', `${saved ? '登録済み' : '未登録'}・${ready ? '自動処理可' : '自動処理未対応'}`);
        status.className = ready ? 'is-ready' : 'needs-processing';
        select.append(status);
        return select;
      }));
      const registration = registrations.get(text);
      const count = exactMatches.get(text).size;
      $('ability-block-match').textContent = `このカードを含む${count}件のカードに同じ能力文があります。保存した処理は全件に反映されます。`;
      if (resetDraft) {
        clearLegacyExecution = false;
        draftClarifications = new Map((registration?.clarifications || []).map(item => [item.fragment, item.explanation]));
        $('ability-block-notes').value = registration?.notes || '';
        $('ability-block-status').textContent = registration ? '登録済み' : '';
        const timing = MissionTextCompiler.configuredTiming(text, registrations);
        const settings = $('ability-timing-settings');
        settings.hidden = aiHeader(text)?.kind !== '自';
        $('ability-timing-phrase').value = timing?.phrase || MissionTextCompiler.timingPhrase(text);
        const rideTarget = MissionTextCompiler.readRideTarget(timing?.canonical || MissionTextCompiler.timingPhrase(text));
        $('ability-timing-event').value = timing ? (rideTarget ? 'このユニットがライドされた時' : timing.canonical) : '';
        $('ability-ride-name').value = rideTarget?.name || '';
        $('ability-ride-name-mode').value = rideTarget?.nameMode || 'contains';
        $('ability-ride-grade').value = rideTarget?.grade ?? '';
        $('ability-ride-grade-mode').value = rideTarget?.gradeMode || 'exact';
        settings.open = !!timing || MissionTextCompiler.compileLine(text).reason === '発動タイミングが未対応';
      }
      $('ability-block-delete').hidden = !registration;
      $('ability-block-preview').hidden = !registration || !rows[blockIndex]?.ok || ['restriction', 'deckRule'].includes(rows[blockIndex]?.event);
      renderDraft();
      renderSimilar(text);
    }
    renderInterpretation(rows);
  }

  function chooseTerm(text) {
    $('vocab-term').value = text;
    const row = AbilityVocabulary.all().find(rule => rule.term.normalize('NFKC') === text.normalize('NFKC'));
    $('vocab-meaning').value = row?.meaning || '';
    $('vocab-canonical').value = row?.canonical || text;
    $('vocab-save-status').textContent = '';
  }

  function diagnosticBlock(result, label, canClarify = false) {
    const issue = MissionTextCompiler.diagnose(result);
    const detail = el('div'); detail.className = 'ability-diagnostic';
    detail.append(el('strong', label + '　' + issue.category + 'が未対応'), el('p', issue.reason));
    if (issue.fragment) detail.append(el('p', '解釈が止まった箇所'), el('pre', issue.fragment));
    if (issue.terms.length) detail.append(el('p', '未登録の用語候補　' + issue.terms.join('、')));
    detail.append(el('p', issue.detail));
    if (result.rest && issue.fragment && result.rest !== issue.fragment) {
      const remaining = el('details');
      remaining.append(el('summary', '解釈できていない文章全体'), el('pre', result.rest));
      detail.append(remaining);
    }
    if (canClarify && issue.fragment) detail.append(button('この箇所に補足する', () => focusClarification(issue.fragment)));
    return detail;
  }

  function renderInterpretation(rows) {
    const ready = executable(rows);
    const blockers = $('ability-blockers');
    blockers.classList.toggle('is-ready', ready);
    const available = rows.filter(row => row.ok).length;
    blockers.textContent = !rows.length ? '効果テキストは空です。' : ready
      ? `自動処理 ${available}/${rows.length}件　すべての能力をファイト中に自動処理できます。`
      : `自動処理 ${available}/${rows.length}件　未対応の能力を選んで処理内容を登録してください。`;

    const parts = $('ability-parts');
    parts.replaceChildren();
    const row = rows[blockIndex];
    if (!row) return;
    const section = el('details');
    section.className = 'ability-line';
    section.open = true;
    section.append(el('summary', 'この能力の処理状況'));
    const activation = MissionTextCompiler.describeActivation(row.text);
    if (activation) section.append(el('p', activation));
    const saved = registrations.get(row.text);
    if (saved?.notes) section.append(el('p', '処理内容は保存済みです。'));
    if (saved?.clarifications?.length) section.append(el('p', `補足 ${saved.clarifications.length}件を保存済みです。`));
    const timing = MissionTextCompiler.configuredTiming(row.text, registrations);
    if (timing) section.append(el('p', '登録した発動タイミング　' + timing.canonical));
    section.append(el('p', row.registered ? '登録した能力文を自動処理に使用します。' : row.ok ? '原文から発動条件と処理を読み取れます。' : `自動処理未対応：${row.reason}`));
    if (!row.ok) {
      for (const { label, result } of [{ label: 'カードの原文', result: row }, ...(row.attempts || [])]) {
        section.append(diagnosticBlock(result, label, true));
      }
      section.append(el('p', '条件・コスト・動作を処理内容欄で確認してください。'));
    }
    parts.append(section);
  }

  function refresh(resetDraft = true) {
    registrations = AbilityBlocks.snapshot();
    renderCards();
    renderSelection(resetDraft);
  }

  async function markReadyCard(card) {
    if (!card || !executable(rules(card))) return true;
    try {
      await AbilityVocabulary.mark(card);
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  const preview = $('ability-preview');
  const previewBoard = $('ability-preview-board');
  let previewRequest;
  function openPreview() {
    const saved = registrations.get(source());
    const timing = MissionTextCompiler.configuredTiming(source(), registrations);
    const registration = saved && (timing ? { ...saved, timing } : saved);
    const program = selected && rules(selected)[blockIndex];
    if (!registration || !program?.ok) return;
    const examples = new Map();
    const orderNames = { magic: new Set(), other: new Set() };
    const steps = program.variants.flatMap(rule => rule.steps);
    for (const step of steps) {
      if (step.steps) steps.push(...step.steps);
      if (step.options) steps.push(...step.options);
    }
    const tokenName = name => normalizeSearch(name).replace(/\s/g, '');
    const tokens = new Set(steps.filter(step => step.op === 'externalCall').map(step => tokenName(step.name)));
    const needsOrders = steps.some(step => step.op === 'placeOrder');
    const searchOrder = steps.find(step => ['searchOrderToDrop', 'searchDeckOrderToDrop'].includes(step.op));
    const needsKakugetsu = steps.some(step => step.placeKakugetsuMarker || step.op === 'standMarkedRear' || step.op === 'markedRearProtection' || (step.op === 'searchOrder' && step.subtype === '赫月'));
    const orderTokens = new Set(steps.filter(step => step.op === 'placeOrderToken').map(step => tokenName(step.name)));
    const namedCall = steps.find(step => step.op === 'call' && step.nameIncludes);
    const callNames = new Set();
    const needsEnergy = steps.some(step => step.op === 'cost' && step.zone === 'energy');
    const vanguardCondition = program.condition?.kind === 'ownVanguard' ? program.condition : null;
    for (const card of cards) {
      if (card.cardId === selected.cardId) continue;
      if (card.cardType === 'ノーマルユニット' && !String(card.effect || '').includes('守護者')) {
        const key = 'unit-' + card.grade;
        if (!examples.has(key)) examples.set(key, card);
      }
      if (vanguardCondition && card.cardType === 'ノーマルユニット' && Number(card.grade) >= vanguardCondition.min &&
        normalizeSearch(card.name).includes(normalizeSearch(vanguardCondition.name)) &&
        !examples.has('condition-vanguard')) examples.set('condition-vanguard', card);
      if (program.rideTo && card.cardType === 'ノーマルユニット' && MissionTextCompiler.matchesRideTarget(program.rideTo, card.name, card.grade) &&
        Number(card.grade) >= Number(selected.grade) && Number(card.grade) <= Number(selected.grade) + 1 &&
        !examples.has('ride-target')) examples.set('ride-target', card);
      if ((card.cardType === 'トークン' && tokens.has(tokenName(card.name))) ||
        (card.cardType === 'トークンセットオーダー' && orderTokens.has(tokenName(card.name))) ||
        (needsEnergy && card.name === 'エネルギージェネレーター')) examples.set(card.cardId, card);
      if (searchOrder && !examples.has('search-order')) {
        const order = VGCardMetadata.normalizeOrderSubtype(card);
        if (order.orderSubtype?.split('/').some(value => searchOrder.subtypes.includes(value))) examples.set('search-order', order);
      }
      if (needsKakugetsu && !examples.has('kakugetsu-order') && VGCardMetadata.isKakugetsuOrder(card)) examples.set('kakugetsu-order', card);
      if (namedCall && callNames.size < namedCall.count && !callNames.has(card.name) && /ユニット/.test(card.cardType || '') &&
        Number(card.grade) >= (namedCall.minGrade || 0) && (namedCall.maxGrade == null || Number(card.grade) <= namedCall.maxGrade) && card.name.includes(namedCall.nameIncludes)) {
        callNames.add(card.name);
        examples.set(card.cardId, card);
      }
      if (needsOrders && String(card.cardType || '').startsWith('セットオーダー')) {
        const order = VGCardMetadata.normalizeOrderSubtype(card);
        const names = VGCardMetadata.isMagicOrder(order) ? orderNames.magic : orderNames.other;
        if (names.size < 6 && !names.has(order.name)) {
          names.add(order.name);
          examples.set(order.cardId, order);
        }
      }
    }
    previewRequest = { type: 'vg-ability-preview-start', card: selected, registration, examples: [...examples.values()], variantIndex: 0 };
    const variants = $('ability-preview-variant');
    const eventLabels = { attack: 'アタックした時', vanguardBattleEnd: 'ヴァンガードのバトル終了時', enter: 'リアガードに登場した時', guardianEnter: 'ガーディアンに置かれた時' };
    variants.replaceChildren(...program.variants.map((rule, index) => new Option(eventLabels[rule.event] || rule.event, index)));
    variants.parentElement.hidden = program.variants.length < 2;
    variants.onchange = () => {
      previewRequest.variantIndex = Number(variants.value);
      setPreviewResult('確認用の盤面を準備しています。');
      previewBoard.firstElementChild?.contentWindow?.postMessage(previewRequest, location.origin);
    };
    $('ability-preview-title').textContent = selected.name + 'の処理を盤面で確認';
    const unified = program.registered && (!registration.execution || registration.notes === registration.execution);
    const matchesOriginal = registration.notes === registration.text;
    const usesNotes = unified || (!program.registered && matchesOriginal);
    $('ability-preview-notes-label').textContent = usesNotes ? '実行に使う処理内容' : '保存した処理内容';
    $('ability-preview-notes').textContent = [registration.notes || registration.text, ...(registration.clarifications || []).map(item => item.fragment + ' → ' + item.explanation)].join('\n');
    $('ability-preview-text').textContent = registration.text;
    $('ability-preview-original').hidden = matchesOriginal;
    $('ability-preview-execution').textContent = registration.execution;
    $('ability-preview-execution-label').textContent = registration.ai ? 'AIで解釈した実行文' : '実行に使う登録文';
    $('ability-preview-override').hidden = !program.registered || unified;
    preview.querySelector('details').open = !!(registration.ai || registration.clarifications?.length);
    setPreviewResult('確認用の盤面を準備しています。');
    const frame = el('iframe');
    frame.title = '能力確認用のファイト盤面';
    frame.src = 'VG-mission.html?ability-preview=1';
    previewBoard.replaceChildren(frame);
    preview.showModal();
  }
  function setPreviewResult(message, changes = []) {
    $('ability-preview-status').textContent = message;
    const list = $('ability-preview-changes');
    list.replaceChildren(...changes.map(change => el('li', change)));
    list.hidden = !changes.length;
  }
  window.addEventListener('message', event => {
    if (!preview.open || event.origin !== location.origin || event.source !== previewBoard.firstElementChild?.contentWindow) return;
    if (event.data?.type === 'vg-ability-preview-ready') event.source.postMessage(previewRequest, location.origin);
    if (event.data?.type === 'vg-ability-preview-result') setPreviewResult(event.data.message, event.data.changes);
  });
  preview.addEventListener('close', () => {
    if (preview.open) return;
    previewBoard.replaceChildren();
    previewRequest = null;
    if (!$('ability-block-preview').hidden) $('ability-block-preview').focus();
  });
  $('ability-block-preview').onclick = openPreview;
  $('ability-block-notes').oninput = renderDraft;
  $('ability-timing-event').replaceChildren(new Option('原文・共通登録から自動判定', ''),
    ...MissionTextCompiler.timingChoices.map(([value, label]) => new Option(label, value)));
  $('ability-timing-event').onchange = renderDraft;
  $('ability-timing-phrase').oninput = renderDraft;
  $('ability-ride-name').oninput = renderDraft;
  for (const id of ['ability-ride-name-mode', 'ability-ride-grade', 'ability-ride-grade-mode']) $(id).onchange = renderDraft;
  $('ability-timing-save').onclick = async () => {
    const card = selected, text = source(), timing = draftTiming(), control = $('ability-timing-save');
    if (!text || control.disabled || $('ability-block-save').disabled) return;
    control.disabled = true;
    try {
      if (timing) {
        const rule = MissionTextCompiler.timingRule(text, timing);
        if (!rule.ok) throw Error(rule.reason);
      }
      const previous = registrations.get(text);
      if (!timing && !previous) { renderTiming(); return; }
      const row = previous ? { ...previous } : { text, notes: '', execution: '' };
      if (timing) row.timing = timing;
      else { delete row.timing; if (!row.notes && row.execution) row.notes = row.execution; }
      await AbilityBlocks.update([row.notes || row.timing || row.clarifications?.length ? row : { text, deleted: true }]);
      registrations = AbilityBlocks.snapshot();
      await markReadyCard(card);
      refresh(false);
      if (source() === text) $('ability-timing-status').textContent = timing
        ? '発動タイミングを保存しました。同じ発動文の未対応能力にも適用されます。'
        : '原文・共通登録から自動判定する設定を保存しました。';
    } catch (error) { if (source() === text) $('ability-timing-status').textContent = error.message; }
    finally { control.disabled = false; }
  };
  $('ability-block-copy-source').onclick = () => {
    clearLegacyExecution = true;
    setInput(source());
  };
  $('ability-draft-edit-legacy').onclick = () => setInput(draftRegistration().execution);
  $('ability-draft-clear-legacy').onclick = () => {
    clearLegacyExecution = true;
    renderDraft();
  };

  const aiExamples = [
    '【起】【(V)】:山札から1枚引く。',
    '【自】:このユニットが(R)に登場した時、【ソウルチャージ】(1)。',
    '【自】:このユニットがライドされた時、あなたが後攻なら、1枚引く。',
    '【自】:このユニットが「ベルクレア」を含むグレード3にライドされた時、あなたの山札を上から7枚見て、2枚まで選び、捨て、山札をシャッフルする。',
    '【自】:このユニットが「躍進の騎士 アゼンシオル」にライドされた時、このカードを(R)にコールし、【ソウルチャージ】(1)。',
    '【自】【(R)】:このユニットがブーストしたバトル終了時、【コスト】[【ソウルブラスト】(1),このユニットを退却させる]ことで、1枚引く。',
    '【自】【(R)】【ターン1回】:このユニットがアタックした時、【コスト】[【カウンターブラスト】(1)]することで、相手のリアガードを1枚選び、退却させる。',
    '【起】【(V)】:【コスト】[【ソウルブラスト】(1)]することで、あなたのドロップからグレード2以下のユニットを1枚まで選び、(R)にコールする。',
    '【起】【(R)】:【コスト】[手札から1枚捨てる]ことで、あなたのユニットを1枚選び、そのターン中、パワー+5000。',
    '【自】【(V)】:このユニットがヴァンガードにアタックした時、相手のヴァンガードがグレード3以上なら、1枚引く。',
    '【自】【(V)】:あなたのバトルフェイズ開始時、そのターン中、あなたの前列のリアガードすべてのパワー+5000。',
    '【永】【(R)/(G)】:あなたのヴァンガードが「ヴァルガ」を含むグレード3以上なら、このユニットのパワー+5000/シールド+5000。(相手ターンも有効)',
    '【永】【(V)】:あなたのターン中、このユニットのパワー+5000。',
    '【永】【(G)】:相手のヴァンガードがグレード3以上なら、このユニットのシールド+5000。',
    '【自】【(V)】【ターン1回】:このユニットがヴァンガードにアタックした時、【コスト】[【カウンターブラスト】(1)]することで、あなたと相手の、前列のリアガードすべてを退却させ、そのターン中、このユニットのパワー+10000。そのバトル終了時、このユニットを【スタンド】させ、そのターン中、ドライブ-2。',
    '【自】【(R)】:このユニットがヴァンガードにアタックした時、あなたのヴァンガードが「ヴァルガ」を含むグレード3以上なら、そのバトル中、このユニットのパワー+5000し、そのバトル終了時、このユニットを退却させ、1枚引く。(この効果は強制)'
  ];

  const basicTermDefinitions = [
    ['【自】', '能力文で指定された出来事が起きたときに発動する自動能力。条件を満たす場合、このファイトではコストや選択がない処理は強制発動する。'],
    ['【起】', '自分のメインフェイズに任意で発動する起動能力。'],
    ['【永】', '能力文で指定された条件・場所・期間を満たす間、適用される永続能力。'],
    ['ドライブチェック', '通常はヴァンガードのアタック時にドライブの数だけ山札の上のカードを順に公開し、トリガーを処理して手札に加える。'],
    ['ダメージチェック', 'ヴァンガードがダメージを受けたとき、山札の上のカードを1枚ずつ公開してトリガーを処理し、ダメージゾーンに置く。'],
    ['スタンド', 'ユニットやカードを縦向きの状態にする。'],
    ['レスト', 'ユニットやカードを横向きの状態にする。'],
    ['ブースト', '後列のユニットをレストして、同じ縦列の前列のアタックにそのパワーを加える。'],
    ['アタック', 'アタックするユニットをレストし、相手の対象ユニットとバトルする。'],
    ['ガード', 'ガーディアンサークルに置いたカードのシールドを使ってアタックを防ぐ。'],
    ['ドロー', '山札の一番上から指定枚数を手札に加える。'],
    ['インターセプト', 'ガード時に条件を満たす前列のリアガードをガーディアンサークルに移してガードする。'],
    ['ペルソナライド', '条件を満たして同名のヴァンガードにライドしたとき、1枚引き、そのターン中、自分の前列のユニットすべてのパワーを+10000する。'],
    ['ドライブ', 'ドライブチェックを行う回数。増減はアタック時に行うチェックの数に適用する。'],
    ['クリティカル', 'アタックがヴァンガードにヒットしたときに与えるダメージの数。'],
    ['ヴァンガードサークル', '自分のヴァンガードがいる中央前列のサークル。表記は(V)またはV。'],
    ['リアガードサークル', '自分のリアガードがいるサークル。表記は(R)またはR。前列と後列がある。'],
    ['ガーディアンサークル', 'ガード中のガーディアンを置くサークル。表記は(G)またはG。'],
    ['ソウル', 'ヴァンガードの下に重ねられているカード。'],
    ['ドロップ', '退却したユニットや捨てたカードなどを置く領域。'],
    ['バインドゾーン', 'バインドしたカードを置く領域。'],
    ['オーダーゾーン', 'セットオーダーを配置し、そこにあるカードの能力を使う領域。'],
    ['ダメージゾーン', 'ダメージチェックで置かれたカードの領域。カードは表向きか裏向きの状態を持つ。'],
    ['トリガーゾーン', 'ドライブチェックやダメージチェックで公開されたカードを処理中に置く領域。'],
    ['ノーマルオーダー', '主にメインフェイズにプレイし、効果を解決するオーダー。'],
    ['ブリッツオーダー', '主に相手のバトル中のガード時にプレイするオーダー。'],
    ['セットオーダー', 'プレイしてオーダーゾーンに置くオーダー。魔法オーダーもこの種類に含まれる。'],
    ['エネルギーチャージ', '指定された数のエネルギーを増やす。'],
    ['クリティカルトリガー', 'トリガー効果のパワー増加に加え、ユニットのクリティカルを増やす。'],
    ['ドロートリガー', 'トリガー効果のパワー増加に加え、1枚引く。'],
    ['フロントトリガー', '自分の前列のユニットすべてのパワーを増やす。'],
    ['ヒールトリガー', 'トリガー効果のパワー増加に加え、条件を満たすとダメージゾーンから1枚ドロップに置く。'],
    ['オーバートリガー', 'チェックで出たとき特別な処理を行うトリガー。効果を処理して除外される。']
  ].map(([term, meaning]) => ({ term, meaning, canonical: term }));

  // 公式の基礎ルールと、現在のミッションファイトの扱いを能力解釈用に記述する。
  const aiBasicRules = [
    '勝敗と準備：通常はダメージが6枚以上になるか山札がなくなると敗北。Dスタンダードでは各自グレード0のファーストヴァンガードと、ライドデッキ、メインデッキ、最初の手札5枚を用意してファイトを始める。',
    'ターン進行：スタンド→ドロー→ライド→メイン→バトル→エンドの順。スタンドフェイズには自分のレストしたカードをスタンドさせ、ドローフェイズには1枚引く。先攻の最初のターンはアタックできない。エンドで「そのターン中」の効果が終了する。',
    'ライド：ライドフェイズに通常1回、手札から現在と同じか1つ上のグレードにライドできる。このファイトではライドデッキから1つ上のグレードにライドするときは手札1枚を捨てる。以前のヴァンガードはソウルに置く。ライドした時とライドされた時は別のユニットの発動条件。',
    'メインフェイズ：通常コールできる手札のユニットは自分のヴァンガードと同じグレード以下。指定のリアガードサークルにコールし、元のリアガードを上書きする場合は元のユニットをドロップへ置く。能力でコールするときは能力本文の指示に従う。',
    'オーダー：ノーマルオーダーのプレイとセットオーダーのプレイは合計で自分のターンに1回。ドロップからオーダーをプレイする場合も同じ上限を使う。能力でオーダーゾーンに置く場合はプレイ回数に含めない。オーダーに記載された起動能力の発動はプレイ回数と別で、カード本文の条件・コスト・回数制限に従う。追加プレイ回数の効果はカード本文に従う。',
    'バトル：通常はスタンドしている前列のユニットで相手のヴァンガードか前列のリアガードへアタックする。アタック宣言時にアタッカーをレストし、ブーストをするユニットもレストする。アタック時の自動能力はガードやチェックの前に処理する。後列からアタックできるか等は能力本文に従う。',
    'ガード・チェック：ガーディアンのシールドを被アタックユニットのパワーに加える。通常ヴァンガードのアタックではドライブの数だけドライブチェックをする。アタック側のパワーが防御側以上ならヒットする。ヴァンガードにヒットした場合はクリティカルの数だけダメージチェック、リアガードにヒットした場合はそのリアガードを退却させる。そのバトル終了時と、ブーストしたバトル終了時の能力はバトル終了時に処理する。',
    'トリガー：山札からドライブ・ダメージチェックで公開したトリガーユニットはトリガー効果を適用する。Dスタンダードの一般的なトリガーのパワー増加は+10000、オーバートリガーは+100000000。クリティカル、ドロー、フロント、ヒール、オーバーの追加効果と適用条件を区別する。ドライブチェックで公開したカードは原則手札、ダメージチェックで公開したカードは原則ダメージゾーン、オーバートリガーは除外する。',
    '能力の種類：【自】は本文で指定された出来事が起きたときに発動。このファイトではコストや選択のない自動能力は条件成立時に強制処理し、コストや選択のあるものは発動を確認する。【起】は自分のメインフェイズに任意発動。【永】は指定の条件・有効範囲・期間を満たす間適用される。',
    '場所と回数：【(V)】はヴァンガードサークル、【(R)】はリアガードサークル、【(G)】はガーディアンサークル。「前列の」「後列の」は指定された列だけが対象。【ターン1回】は同じ能力をそのターン1回だけ使う制限。使わなかった場合は回数を消費しない。ディヴァインスキルは自分の他のカードも含めてファイト中合計1回。',
    '能力処理：【コスト】は効果の発動前に支払う条件。コストと効果を区別する。条件は指定された時点で判定。「N枚まで」は0枚からN枚の任意選択、「すべて」は条件に合うすべての対象。自分・相手、カード名を含む・完全一致、グレードの指定・以上・以下、処理の順番と持続期間を原文通りに扱う。',
    '山札と領域：「引く」は山札の上から手札に加える。「見る」は見たカードの中から指定された処理を行う。「探す」は指定の領域から条件を満たすカードを選ぶ。「公開する」と「シャッフルする」は本文の指示に従う。手札、ソウル、ドロップ、ダメージ、バインド、オーダーの移動先を混同しない。',
    '個別カードの条件、特殊能力、レギュレーションによる例外は該当カードの原文と登録した補足を優先する。ゲーム側で未実装の動作は、正しい意味を説明できても実行可能と判断しない。'
  ];

  function aiVocabulary() {
    const entries = new Map([...basicTermDefinitions, ...AbilityVocabulary.all()].map(row => [row.term.normalize('NFKC'), row]));
    for (const row of AbilityVocabulary.aiTerms()) {
      const key = row.term.normalize('NFKC');
      const registered = entries.get(key);
      entries.set(key, { term: row.term, meaning: row.meaning, canonical: registered?.canonical || row.term });
    }
    return [...entries.values()];
  }

  function termReferenceLines(rows) {
    return rows.map(row => `「${row.term}」の意味：${row.meaning}` + (row.canonical !== row.term ? `　処理表現：${row.canonical}` : '')).join('\n');
  }

  function gameRulesPrompt(focus = '') {
    const matches = word => !focus || focus.normalize('NFKC').includes(word.normalize('NFKC'));
    const dictionary = aiVocabulary().filter(row => matches(row.term) || matches(row.canonical));
    const rules = focus ? [
      'スタンド→ドロー→ライド→メイン→バトル→エンド。ダメージ6枚または山札切れで敗北。ライドされた旧ヴァンガードはソウルに置く。',
      '【自】は指定の出来事で発動、【起】はメインフェイズ、【永】は条件・期間・範囲内で適用。V/R/Gは各サークル。ターン1回、ディヴァインスキル、強制・任意を保持する。',
      'アタック、ブースト、ガード、ドライブチェック、ダメージチェック、バトル終了の順に処理。バトル中だけの効果はそのバトル終了で失い、ターン中の効果はエンドで失う。',
      '通常のコールは自分のVと同じか以下のグレード。能力によるコール・オーダー配置・条件・枚数は本文に従う。通常オーダーと魔法などのセットオーダーはファイト設定の別々のプレイ回数を持つ。',
      '原文の発動条件、支払うコスト、対象、枚数、方向、移動先、処理順、効果の期間、任意選択、追加効果をすべて保持する。辞書の定義を優先する。'
    ] : aiBasicRules;
    return [
      'あなたはカードファイト!! ヴァンガードの能力を扱うアシスタントです。以下の基本ルールと現在登録されている辞書をすべて参照してから質問に答えてください。',
      '登録済みの用語の意味・処理表現・用語処理はそのまま使い、一般知識による別の意味に置き換えないでください。カード個別の条件も保持してください。',
      '辞書に意味が記載されている用語は、その定義が既知の情報です。自分の事前知識にない用語であっても、記載された意味に従って解釈してください。',
      '特に【カウンターブラスト】【ソウルブラスト】【エネルギーブラスト】のコストを別のコストと取り違えないでください。原文のコスト名と枚数は能力文でもそのまま維持してください。',
      '用語処理の number は suffix=直後の指定枚数、fixed=固定枚数、op は move=移動、flip=表裏の反転、source/destination は移動元/移動先、face は up=表、down=裏、any=指定なし、selection は top=上から、choose=選択です。',
      JSON.stringify({ 基本ルール: rules, 登録されている用語辞書: dictionary, 登録されている用語処理: termActions.filter(row => [row.name, ...row.aliases].some(matches)) })
    ].join('\n');
  }

  function aiContext(text, notes, timing, clarifications = []) {
    const input = [text, notes, timing?.canonical || '', ...clarifications.flatMap(item => [item.fragment, item.explanation])].join('\n').normalize('NFKC');
    const matches = word => input.includes(word.normalize('NFKC'));
    const vocabulary = aiVocabulary().filter(row => matches(row.term) || matches(row.canonical));
    const normalized = AbilityVocabulary.normalize(input);
    const mapped = MissionTextCompiler.mappedTiming(text, timing);
    return {
      登録済みの共通用語: vocabulary,
      登録済みの用語処理: termActions.filter(row => [row.name, ...row.aliases].some(matches)),
      ...(normalized !== input ? { 用語の処理表現を反映した文章: normalized } : {}),
      能力の基本ルール: MissionTextCompiler.describeActivation(text),
      未対応箇所の補足: clarifications.map(item => ({ 該当箇所: item.fragment, 意味と処理: item.explanation })),
      登録した発動タイミング: timing?.canonical || '',
      ...(mapped && mapped !== text ? { 発動タイミング反映後: mapped } : {})
    };
  }

  function aiUnavailable() {
    return navigator.userAgent.includes('Edg/')
      ? 'Edgeの内蔵AIを利用できません。edge://flags で Prompt API を Enabled にして再起動し、端末の対応状況を確認してください。'
      : 'ブラウザの内蔵AIを利用できません。Prompt APIの設定と端末の対応状況を確認してください。';
  }

  function isContextError(error) {
    return error?.name === 'QuotaExceededError' || /remaining available context|context(?: window| length| size)|読み込み容量|応答用の容量/u.test(String(error?.message || '').toLowerCase());
  }

  async function openAI(request, report, focus = '') {
    const model = globalThis.LanguageModel;
    if (!model) throw Error(aiUnavailable());
    const availability = await model.availability?.();
    if (availability === 'unavailable') throw Error(aiUnavailable());
    request.signal.throwIfAborted();
    report(availability === 'downloadable' || availability === 'downloading'
      ? '内蔵AIのモデルをダウンロードしています。' : '基本ルールと登録済み用語をAIに読み込ませています。');
    // EdgeとChromeの共通のPrompt APIを利用する。
    try {
      const options = {
        signal: request.signal, monitor: monitor => {
          monitor.addEventListener('downloadprogress', event => report('内蔵AIのモデルをダウンロード中 ' + Math.round(event.loaded * 100) + '%'));
        }
      };
      // 別タブで更新された用語処理も、新しいAIセッションに取り込む。
      try { termActions = await AbilityTerms.load(); } catch (error) { console.warn(error.message); }
      request.signal.throwIfAborted();
      options.initialPrompts = [{ role: 'system', content: gameRulesPrompt(focus) }];
      return await model.create(options);
    } catch (error) {
      if (request.signal.aborted) throw error;
      if (isContextError(error)) throw error;
      throw Error('内蔵AIを開始できませんでした。' + (error.message || aiUnavailable()));
    }
  }

  function relevantAIExamples(text, limit) {
    const valid = aiExamples.filter(example => MissionTextCompiler.compileLine(example).ok);
    const entries = new Map(valid.map(example => [example, { text: example, notes: example }]));
    const nearby = AbilityBlocks.similar(text, entries).map(row => row.text);
    const kind = aiHeader(text)?.kind;
    return [...new Set([...nearby, ...valid.filter(example => aiHeader(example)?.kind === kind), ...valid])].slice(0, limit);
  }

  async function askAI(request, report, focus, buildPrompt, options = {}) {
    const modes = ['full', 'compact', 'focused'];
    for (const mode of modes) {
      let session;
      try {
        session = await openAI(request, report, mode === 'focused' ? focus : '');
        const prompt = buildPrompt(mode);
        const measure = session.measureContextUsage || session.measureInputUsage;
        const capacity = session.contextWindow ?? session.inputQuota;
        const consumed = session.contextUsage ?? session.inputUsage;
        if (measure && Number.isFinite(capacity) && Number.isFinite(consumed)) {
          let size;
          try { size = await measure.call(session, prompt, { ...options, signal: request.signal }); }
          catch (error) { if (request.signal.aborted || isContextError(error)) throw error; }
          if (size + 256 > capacity - consumed && mode !== 'focused') throw Error('AIの応答用の容量が不足しています。');
        }
        return await session.prompt(prompt, { ...options, signal: request.signal });
      } catch (error) {
        if (request.signal.aborted || !isContextError(error)) throw error;
        if (mode === 'focused') throw Error('AIが一度に扱える文章量を超えました。対象能力の原文と補足が収まるよう、文章量を確認してください。');
        report('AIの容量に合わせて、資料を絞って新しいセッションで再試行しています。');
      } finally { session?.destroy(); }
    }
  }

  const aiHeader = value => MissionTextCompiler.readHeader(String(value).normalize('NFKC').replace(/[ \t]*\r?\n[ \t]*/g, '').trim());

  function printedResourceCosts(text) {
    const normalize = AbilityVocabulary.normalize(text);
    const costs = [...normalize.matchAll(/【コスト】\[[^\]]*\]/gu)];
    return costs.flatMap(cost => [...cost[0].matchAll(/【(カウンターブラスト|ソウルブラスト|エネルギーブラスト)】\s*\((\d+)\)/gu)]
      .map(match => [match[1], Number(match[2])]));
  }

  function verifiedAIExecution(execution, text, timing) {
    const rule = MissionTextCompiler.compileReplacement(execution, text, timing);
    if (!rule?.ok) {
      const error = Error(MissionTextCompiler.failureMessage(rule) || '能力文を1件にまとめてください。');
      error.diagnostic = rule;
      throw error;
    }
    const sourceHeader = aiHeader(text), resultHeader = aiHeader(rule.text);
    const activation = header => header && [header.kind, header.once, header.divine, header.phantom];
    if (!sourceHeader?.zones || JSON.stringify(activation(sourceHeader)) !== JSON.stringify(activation(resultHeader)) ||
      (!timing && JSON.stringify(sourceHeader.zones) !== JSON.stringify(resultHeader?.zones))) {
      const headerText = value => String(value || '').normalize('NFKC').split(':')[0];
      const differences = [];
      if (sourceHeader?.kind !== resultHeader?.kind) differences.push('【自】【起】【永】の種別');
      if (sourceHeader?.once !== resultHeader?.once) differences.push('【ターン1回】');
      if (sourceHeader?.divine !== resultHeader?.divine) differences.push('ディヴァインスキル');
      if (sourceHeader?.phantom !== resultHeader?.phantom) differences.push('ファントムスキル');
      if (!timing && JSON.stringify(sourceHeader?.zones) !== JSON.stringify(resultHeader?.zones)) differences.push('有効なサークル');
      throw Error('原文の発動形式・サークル・回数制限を保持してください。' + (differences.length ? '一致しない項目　' + differences.join('、') + '。' : '') + '原文「' + headerText(text) + '」、AIの実行文「' + headerText(rule.text) + '」。');
    }
    const sourceCosts = printedResourceCosts(text);
    const outputCosts = printedResourceCosts(rule.text);
    if (sourceCosts.length && JSON.stringify(sourceCosts) !== JSON.stringify(outputCosts)) {
      const describe = costs => costs.map(([name, count]) => name + '(' + count + ')').join('、');
      throw Error('原文のコストと一致しません。原文「' + describe(sourceCosts) + '」、AIの実行文「' + (describe(outputCosts) || '記載なし') + '」。');
    }
    const steps = [...rule.steps];
    for (const step of steps) {
      if (step.steps) steps.push(...step.steps);
      if (step.options) steps.push(...step.options);
      if (Object.values(step).some(value => typeof value === 'number' && !Number.isSafeInteger(value)) || step.count > 100) {
        throw Error('処理の枚数や数値を確認してください。');
      }
    }
    return rule.text;
  }

  async function interpretWithAI(registration, request, report) {
    const { text, notes, timing, clarifications } = registration;
    if (!aiHeader(text)?.zones) throw Error(MissionTextCompiler.failureMessage(MissionTextCompiler.compileLine(text)));
    const references = AbilityBlocks.similar(text, registrations).flatMap(row => {
      const [program] = MissionTextCompiler.compile(row.text, new Map([[row.text, row]]));
      return program?.ok ? [{ 原文: row.text, 登録内容: row.notes, 補足: row.clarifications || [], 実行文: row.execution || row.text }] : [];
    });
    const focus = [text, notes, timing?.canonical || '', ...(clarifications || []).flatMap(item => [item.fragment, item.explanation])].join('\n');
    const responseConstraint = { type: 'object', properties: { execution: { type: 'string' }, reason: { type: 'string' } }, required: ['execution', 'reason'], additionalProperties: false };
    let feedback = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      request.signal.throwIfAborted();
      const response = await askAI(request, report, focus, mode => {
        const context = aiContext(text, notes, timing, clarifications);
        report('AIが処理内容を自動実行用の能力文に変換しています。');
        return [
          'ヴァンガードの原文・補足から実行可能な日本語の能力文1件を作成してください。種別、サークル、発動条件、コスト名と枚数、回数制限、任意選択、対象、処理順、持続期間、強制効果をすべて保持してください。',
          '登録済み用語を使用します。処理を省略せず、未対応ならexecutionを空文字にし、reasonに該当箇所と理由を短く書いてください。',
          ...(mode === 'full' ? ['この能力に関係する用語の定義', termReferenceLines(context.登録済みの共通用語)] : []),
          feedback,
          JSON.stringify({ 原文: text, ...context, 処理内容: notes, 表記例: relevantAIExamples(text, mode === 'full' ? 4 : mode === 'compact' ? 1 : 0), 似ている登録例: mode === 'full' ? references : [] }),
          'JSON {"execution":"能力文","reason":"未対応の理由"} のみ回答してください。'
        ].filter(Boolean).join('\n');
      }, { responseConstraint });
      let result;
      try { result = JSON.parse(response); }
      catch {
        if (attempt) throw Error('AIの返答を読み取れませんでした。');
        feedback = '前の回答はJSONとして読み取れません。指定されたJSONオブジェクトだけを返してください。';
        continue;
      }
      if (!result || typeof result.execution !== 'string' || !result.execution.trim()) throw Error(result?.reason || 'AIで実行できる形に変換できませんでした。');
      try { return verifiedAIExecution(result.execution.trim(), text, timing); }
      catch (error) {
        if (attempt) throw error;
        feedback = '前の能力文を実行できません。理由：' + error.message + '\n原文と条件を保持してください。';
      }
    }
  }

  $('ability-block-form').onsubmit = async event => {
    event.preventDefault();
    const card = selected, text = source();
    const save = $('ability-block-save');
    if (!text || save.disabled || $('ability-timing-save').disabled) return;
    let registration = draftRegistration();
    let aiError = '';
    let aiDiagnostic;
    save.disabled = true;
    try {
      if (registration.timing) {
        const rule = MissionTextCompiler.timingRule(text, registration.timing);
        if (!rule.ok) throw Error(MissionTextCompiler.failureMessage(rule));
      }
      const [program] = MissionTextCompiler.compile(text, new Map([[text, registration]]));
      if (!program?.ok && (registration.notes || registration.clarifications?.length) && !(clearLegacyExecution && registrations.get(text)?.execution && !registration.clarifications?.length)) {
        generation?.abort();
        const request = new AbortController();
        generation = request;
        $('ability-generate').disabled = true;
        const report = message => { if (generation === request && source() === text) $('ability-block-status').textContent = message; };
        const conversion = interpretWithAI(registration, request, report).then(execution => ({ execution }), error => ({ error }));
        try {
          // 初回のモデル準備中でも、入力済みの文章を先に保存しておく。
          await AbilityBlocks.update([registration]);
          const { execution, error } = await conversion;
          if (!request.signal.aborted && execution) {
            const converted = { ...registration, execution, ai: true };
            if (await AbilityBlocks.updateIfCurrent(converted, registration)) registration = converted;
            else aiError = ' AI変換中に登録内容が変更されました。';
          } else if (!request.signal.aborted && error) {
            aiError = ' AI変換：' + error.message;
            aiDiagnostic = error.diagnostic;
          }
        } catch (error) {
          request.abort();
          throw error;
        } finally {
          if (generation === request) {
            generation = null;
            $('ability-generate').disabled = false;
          }
        }
      } else await AbilityBlocks.update([registration]);
      registrations = AbilityBlocks.snapshot();
      const reviewed = await markReadyCard(card);
      refresh(source() === text);
      if (source() === text) {
        const result = rules(selected)[blockIndex];
        const ready = result?.ok;
        const savedFailure = result?.attempts?.at(-1);
        $('ability-block-status').textContent = '保存しました。同じ能力文のカードにも反映されました。' +
          (registration.ai && ready ? ' AIで解釈した能力文を自動処理に反映しました。' : ready ? ' 自動処理にも反映されました。' : ' 自動処理未対応　' + (savedFailure ? savedFailure.label + '　' : '') + MissionTextCompiler.failureMessage(savedFailure?.result || result)) + aiError +
          (reviewed ? '' : ' 確認記録を保存できませんでした。');
        if (!ready && aiDiagnostic) $('ability-parts').firstElementChild?.append(diagnosticBlock(aiDiagnostic, 'AIが変換した文章', true));
        if (selected === card) openPreview();
      }
    } catch (error) { $('ability-block-status').textContent = error.message; }
    finally { save.disabled = false; }
  };

  $('ability-block-delete').onclick = async () => {
    const text = source();
    if (!text || !confirm('同じ能力文のすべてのカードから登録を削除しますか？')) return;
    try {
      await AbilityBlocks.update([{ text, deleted: true }]);
      refresh(source() === text);
      if (source() === text) $('ability-block-status').textContent = '登録を削除しました。';
    } catch (error) { $('ability-block-status').textContent = error.message; }
  };

  $('ability-generate').onclick = async () => {
    const text = source();
    if (!text) return;
    const status = $('ability-ai-status');
    const result = $('ability-ai-result');
    result.replaceChildren();
    const request = new AbortController();
    generation = request;
    $('ability-generate').disabled = true;
    status.textContent = '内蔵AIを準備しています。初回はモデルのダウンロードが必要な場合があります。';
    try {
      const examples = AbilityBlocks.similar(text, registrations).map(row => ({ 原文: row.text, 処理: row.notes, 補足: row.clarifications || [] }));
      const notesInput = $('ability-block-notes').value.trim();
      const timing = draftTiming(), clarifications = draftRegistration().clarifications;
      const focus = [text, notesInput, timing?.canonical || '', ...(clarifications || []).flatMap(item => [item.fragment, item.explanation])].join('\n');
      const notes = (await askAI(request, message => { if (generation === request) status.textContent = message; }, focus, mode => {
        status.textContent = '処理案を作成しています。';
        const context = aiContext(text, notesInput, timing, clarifications);
        return [
          '原文・補足と登録済み用語を根拠に、ヴァンガードの能力の短い手順案を日本語で書いてください。発動条件、任意選択、コスト、対象、枚数、処理順、期間を保持してください。',
          '不明な箇所は要確認とし、原文にない処理や条件を追加しないでください。',
          ...(mode === 'full' ? [termReferenceLines(context.登録済みの共通用語)] : []),
          JSON.stringify({ 対象の原文: text, 入力済みの処理内容: notesInput, ...context, 参考例: mode === 'full' ? examples : [] })
        ].join('\n');
      })).trim();
      if (request.signal.aborted) return;
      if (!notes) throw Error();
      status.textContent = 'AIの処理案です。原文と照合してください。';
      result.append(el('p', notes), button('AIの処理案を入力', () => draftNotes(notes)));
    } catch (error) {
      if (!request.signal.aborted) status.textContent = error.message || aiUnavailable();
    } finally {
      if (generation === request) {
        generation = null;
        $('ability-generate').disabled = false;
      }
    }
  };

  function chooseAITerm(text) {
    $('ai-vocab-term').value = text;
    const row = aiVocabulary().find(item => item.term.normalize('NFKC') === text.trim().normalize('NFKC'));
    $('ai-vocab-meaning').value = row?.meaning || '';
    $('ai-vocab-status').textContent = '';
  }

  function options() {
    $('vocab-options').replaceChildren(...AbilityVocabulary.all().map(row => new Option(row.meaning, row.term)));
    const entries = aiVocabulary();
    $('ai-vocab-options').replaceChildren(...entries.map(row => new Option(row.meaning, row.term)));
    const remaining = new Map(entries.map(row => [row.term.normalize('NFKC'), row]));
    const rows = [];
    for (const saved of AbilityVocabulary.aiTerms().reverse()) {
      const key = saved.term.normalize('NFKC');
      rows.push(remaining.get(key));
      remaining.delete(key);
    }
    rows.push(...remaining.values());
    $('ai-vocab-count').textContent = `AIが参照する用語一覧（${rows.length}件）`;
    $('ai-vocab-list').replaceChildren(...rows.map(row => {
      const line = el('tr');
      const term = el('td');
      term.append(button(row.term, () => { chooseAITerm(row.term); $('ai-vocab-meaning').focus(); }));
      line.append(term, el('td', row.meaning));
      return line;
    }));
  }

  $('ai-vocab-term').oninput = () => chooseAITerm($('ai-vocab-term').value);
  $('ai-vocab-form').onsubmit = event => {
    event.preventDefault();
    try {
      const term = $('ai-vocab-term').value.trim();
      AbilityVocabulary.saveAI({ term, meaning: $('ai-vocab-meaning').value.trim() });
      options();
      $('ai-vocab-table-wrap').scrollTop = 0;
      chooseAITerm('');
      refresh(false);
      $('ai-vocab-status').textContent = `「${term}」をAI用語辞書に登録しました。以降の能力解釈に反映されます。`;
    } catch (error) { $('ai-vocab-status').textContent = error.message; }
  };
  $('ability-card-search').oninput = renderCards;
  $('ability-card-name-only').onchange = renderCards;
  $('ability-pack-filter').onchange = renderCards;
  $('ability-filter').onchange = renderCards;
  $('ability-filter-reset').onclick = () => {
    $('ability-card-search').value = '';
    $('ability-card-name-only').checked = false;
    $('ability-pack-filter').value = '';
    $('ability-filter').value = 'all';
    filters.format = '';
    for (const values of [filters.grades, filters.cardTypes, filters.triggers]) values.length = 0;
    resetAffiliations();
    updateFilterButtons();
    renderCards();
  };
  setFilterButtons('format', [['D', 'Dスタンダード'], ['V', 'Vスタンダード'], ['legacy', 'それ以前のカード']]);
  resetAffiliations();
  setFilterButtons('grades', ['0', '1', '2', '3', '4', '5', '10', '11']);
  setFilterButtons('cardTypes', ['ノーマルユニット', 'トリガーユニット', 'Gユニット', 'ノーマルオーダー', 'ブリッツオーダー',
    'セットオーダー', 'ライドデッキクレスト', 'マーカー', 'トークン', 'トークンセットオーダー', 'エネルギー']);
  setFilterButtons('triggers', ['クリティカル', 'ドロー', 'フロント', 'ヒール', 'オーバー', 'スタンド']);
  updateFilterButtons();
  $('vocab-term').oninput = () => chooseTerm($('vocab-term').value);
  $('vocab-save').onclick = async () => {
    const card = selected;
    try {
      AbilityVocabulary.save({ term: $('vocab-term').value.trim(), meaning: $('vocab-meaning').value.trim(), canonical: $('vocab-canonical').value.trim() });
      options();
      chooseTerm('');
      const reviewed = await markReadyCard(card);
      refresh(false);
      $('vocab-save-status').textContent = '用語を保存しました。同じ用語は他のカードにも自動適用されます。' +
        (reviewed ? '' : ' 確認記録を保存できませんでした。');
    } catch (error) { $('vocab-save-status').textContent = error.message; }
  };

  $('ability-block-publish').onclick = async event => {
    const publish = event.currentTarget;
    publish.disabled = true;
    $('ability-sync-status').textContent = '公開JSONを保存しています。';
    try {
      await AbilityBlocks.publish();
      refresh(false);
      $('ability-sync-status').textContent = '能力ブロックの公開JSONを保存しました。';
    } catch (error) { $('ability-sync-status').textContent = error.message; }
    finally { publish.disabled = false; }
  };
  $('vocab-export').onclick = async () => {
    try {
      await AbilityBlocks.refreshLocal();
      const data = { ...await AbilityVocabulary.exportData(), blocks: [...AbilityBlocks.snapshot().values()] };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const download = el('a');
      download.href = url;
      download.download = 'ability-card-settings.json';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { $('ability-sync-status').textContent = error.message; }
  };
  $('vocab-import').onchange = async event => {
    const input = event.currentTarget;
    try {
      if (!input.files[0]) return;
      const data = JSON.parse(await input.files[0].text());
      const imported = AbilityBlocks.validate(data.blocks ?? []);
      await AbilityVocabulary.importData(data);
      if (imported.length) await AbilityBlocks.update(imported);
      options();
      refresh();
      $('ability-sync-status').textContent = '登録データを読み込みました。';
    } catch (error) { $('ability-sync-status').textContent = error.message; }
    finally { input.value = ''; }
  };

  function loadCards(list) {
    if (!Array.isArray(list)) throw Error('カードJSONの形式を確認してください。');
    cards = list.filter(card => card && typeof card.cardId === 'string' && typeof card.name === 'string');
    blocks.clear();
    exactMatches.clear();
    selected = null;
    blockIndex = 0;
    for (const card of cards) {
      const texts = AbilityBlocks.split(card.effect);
      blocks.set(card, texts);
      for (const text of texts) {
        if (!exactMatches.has(text)) exactMatches.set(text, new Set());
        exactMatches.get(text).add(card.cardId);
      }
    }
    populateVGPackOptions($('ability-pack-filter'), cards);
    refresh();
  }

  $('ability-card-file').onchange = async event => {
    const input = event.currentTarget;
    try {
      if (!input.files[0]) return;
      const data = JSON.parse(await input.files[0].text());
      loadCards(Array.isArray(data) ? data : data.cards);
    } catch (error) { $('ability-load-status').textContent = error.message; }
    finally { input.value = ''; }
  };
  const setTermActions = rows => {
    termActions = rows;
    AbilityVocabulary.setKnownTerms(rows);
  };
  window.addEventListener('ability-terms-saved', event => {
    setTermActions(event.detail);
    refresh(false);
  });
  options();
  await Promise.all([
    AbilityBlocks.load().catch(error => { $('ability-sync-status').textContent = error.message; }),
    AbilityVocabulary.loadReviews().catch(error => {
      $('ability-sync-status').textContent = 'ブラウザから以前の確認記録を読み込めませんでした。';
      console.warn(error);
    }),
    AbilityTerms.load().then(setTermActions).catch(error => console.warn(error.message))
  ]);
  try {
    const response = await CardCatalog.fetch('../VGカードリスト/cards_data.json', { cache: 'no-store' });
    if (!response.ok) throw Error('読み込み失敗');
    const data = await response.json();
    loadCards(await CardCatalog.withLocal(Array.isArray(data) ? data : data.cards, 'VanguardCardDB'));
  } catch {
    $('ability-load-status').textContent = '自動読み込みできませんでした。「別のカードJSONを読み込む」から分割前のバックアップJSONを選択してください。';
  }
})();
