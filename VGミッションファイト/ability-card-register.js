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
  let clearLegacyExecution = false;
  const exactMatches = new Map();
  const blocks = new Map();
  const rules = card => MissionTextCompiler.compile(card.effect, registrations);
  const executable = rows => rows.length > 0 && rows.every(rule => rule.ok);
  function done(card) {
    const texts = blocks.get(card);
    return (texts.some(text => registrations.has(text)) || AbilityVocabulary.reviewed(card)) && executable(rules(card));
  }
  const source = () => blocks.get(selected)?.[blockIndex];
  const normalizeSearch = text => text.normalize('NFKC').toLowerCase();
  const filters = {format:'', affiliations:[], grades:[], cardTypes:[], triggers:[]};
  const filterGroups = {
    format:'ability-regulation-buttons', affiliations:'ability-affiliation-buttons', grades:'ability-grade-buttons',
    cardTypes:'ability-type-buttons', triggers:'ability-trigger-buttons'
  };

  function setFilterButtons(key, choices) {
    $(filterGroups[key]).replaceChildren(...choices.map(choice=>{
      const [value,label] = Array.isArray(choice) ? choice : [choice,choice];
      const control = button(label,()=>{
        if (key === 'format') {
          filters.format = filters.format === value ? '' : value;
          resetAffiliations();
        } else {
          const values = filters[key];
          const index = values.indexOf(value);
          if (index === -1) values.push(value);
          else values.splice(index,1);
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
    setFilterButtons('affiliations',clans ? VGCardMetadata.listClans : VGCardMetadata.listNations);
  }

  function updateFilterButtons() {
    for (const [key,id] of Object.entries(filterGroups)) {
      for (const control of $(id).children) {
        const {value} = control.dataset;
        if (key === 'format') {
          control.setAttribute('aria-pressed', String(filters.format === value));
          continue;
        }
        const trigger = key === 'triggers';
        control.hidden = trigger && VGCardMetadata.hidesTrigger(filters.format,value);
        control.disabled = control.hidden ||
          ((key === 'cardTypes' || trigger) && !VGCardMetadata.gradeAllowsFilter(filters.grades,trigger ? 'triggerType' : 'cardType',value)) ||
          (trigger && filters.cardTypes.length > 0 && !filters.cardTypes.includes('トリガーユニット'));
        const index = filters[key].indexOf(value);
        if (control.disabled && index !== -1) filters[key].splice(index,1);
        control.setAttribute('aria-pressed', String(filters[key].includes(value)));
      }
    }
  }

  function scrollToProcessing() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (source()) {
      $('ability-block-form').focus({preventScroll:true});
      $('ability-block-notes').scrollIntoView({block:'center',behavior:reduced ? 'auto' : 'smooth'});
    } else $('ability-selected').scrollIntoView({block:'start',behavior:reduced ? 'auto' : 'smooth'});
  }

  function renderCards() {
    const criteria = {...filters,keyword:VGCardMetadata.searchText($('ability-card-search').value).trim(),
      nameOnly:$('ability-card-name-only').checked};
    const pack = $('ability-pack-filter').value;
    const filter = $('ability-filter').value;
    const found = cards.filter(card => (!pack || getCardSet(card.cardId) === pack) &&
      VGCardMetadata.matchesListFilters(card,criteria) &&
      (filter === 'all' || (filter === 'done') === done(card)));
    $('ability-load-status').textContent = `${found.length}件${found.length > 60 ? '（先頭60件を表示）' : ''}`;
    $('ability-card-results').replaceChildren(...found.slice(0, 60).map(card => {
      const entry = button('', () => {
        selected = card;
        blockIndex = 0;
        $('ability-card-results').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
        entry.setAttribute('aria-pressed','true');
        renderSelection();
        scrollToProcessing();
      });
      entry.setAttribute('aria-pressed',String(card === selected));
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

  function draftRegistration() {
    const text = source();
    const notes = $('ability-block-notes').value.trim();
    const saved = registrations.get(text);
    const legacy = !clearLegacyExecution && saved?.execution && saved.execution !== saved.notes &&
      (!saved.ai || notes === saved.notes) ? saved.execution : '';
    const editingLegacyMemo = legacy && notes === saved.notes;
    const enteredRule = MissionTextCompiler.compileReplacement(notes, text);
    const matchesOriginal = MissionTextCompiler.compareSummary(notes,text) === true;
    let execution = legacy;
    if (!editingLegacyMemo) {
      if (matchesOriginal || notes === text) execution = '';
      else if (enteredRule?.ok) execution = notes;
    }
    const registration = {text, notes, execution};
    if (saved?.ai && execution && execution === legacy) registration.ai = true;
    return registration;
  }

  function renderDraft() {
    if (!source()) return;
    const {text, notes, execution, ai} = draftRegistration();
    const usesSavedExecution = execution && execution !== notes;
    const canExecute = MissionTextCompiler.compileReplacement(execution, text)?.ok;
    const summaryMatches = MissionTextCompiler.compareSummary(notes,text);
    let message;
    if (canExecute) {
      message = ai ? 'ファイトではAIで解釈した実行文を使います。' :
        usesSavedExecution ? 'ファイトでは保存済みの実行文を使います。' : 'ファイトではこの欄の能力文を使います。';
    } else if (summaryMatches === true) {
      message = '短い説明と原文の処理が一致しました。ファイトでは原文の発動条件と回数制限も適用します。';
    } else if (MissionTextCompiler.compileLine(text).ok) {
      if (summaryMatches === false) message = '入力した処理とカードの原文に違いがあります。ファイトではカードの原文を使います。';
      else message = notes && notes !== text ? '入力はメモとして保存し、ファイトではカードの原文を使います。' : 'カードの原文で自動処理できます。';
    } else {
      message = 'メモとして保存できます。保存時にブラウザ内蔵AIで自動処理用の文章への変換を試みます。';
    }
    const plan = $('ability-input-plan');
    if (plan.textContent !== message) plan.textContent = message;
    $('ability-draft-legacy').hidden = !usesSavedExecution;
    $('ability-draft-legacy-text').textContent = usesSavedExecution ? execution : '';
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
      detail.append(el('p', candidate.notes), button('処理案として入力', () => draftNotes(candidate.notes)));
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
        $('ability-block-notes').value = registration?.notes || '';
        $('ability-block-status').textContent = registration ? '登録済み' : '';
      }
      $('ability-block-delete').hidden = !registration;
      $('ability-block-preview').hidden = !registration || !rows[blockIndex]?.ok;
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
    section.append(el('summary', 'この能力の処理状況・共通用語'));
    const activation = MissionTextCompiler.describeActivation(row.text);
    if (activation) section.append(el('p', activation));
    if (registrations.has(row.text)) section.append(el('p', '処理内容は保存済みです。'));
    section.append(el('p', row.registered ? '登録した能力文を自動処理に使用します。' : row.ok ? '原文から発動条件と処理を読み取れます。' : `自動処理未対応：${row.reason}`));
    if (!row.ok) section.append(el('pre', row.rest || row.text), el('p', '条件・コスト・動作を処理内容欄で確認してください。'));
    const candidates = AbilityVocabulary.candidates(row.text);
    if (candidates.length) {
      const table = el('table');
      table.className = 'ability-candidates';
      table.createCaption().textContent = '未登録の専門用語候補';
      for (const candidate of candidates) {
        const tr = table.insertRow();
        tr.insertCell().append(button(candidate.term, () => {
          chooseTerm(candidate.term);
          $('vocab-term').closest('details').open = true;
          $('vocab-term').focus();
        }));
        tr.insertCell().textContent = candidate.kind;
      }
      section.append(table);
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
    const registration = registrations.get(source());
    const program = selected && rules(selected)[blockIndex];
    if (!registration || !program?.ok) return;
    const examples = new Map();
    const orderNames = {magic: new Set(), other: new Set()};
    const steps = [...program.steps];
    for (const step of steps) if (step.steps) steps.push(...step.steps);
    const tokenName = name => normalizeSearch(name).replace(/\s/g, '');
    const tokens = new Set(steps.filter(step => step.op === 'externalCall').map(step => tokenName(step.name)));
    const needsOrders = steps.some(step => step.op === 'placeOrder');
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
      if ((card.cardType === 'トークン' && tokens.has(tokenName(card.name))) ||
        (needsEnergy && card.name === 'エネルギージェネレーター')) examples.set(card.cardId, card);
      if (needsOrders && String(card.cardType || '').startsWith('セットオーダー')) {
        const order = VGCardMetadata.normalizeOrderSubtype(card);
        const names = VGCardMetadata.isMagicOrder(order) ? orderNames.magic : orderNames.other;
        if (names.size < 6 && !names.has(order.name)) {
          names.add(order.name);
          examples.set(order.cardId, order);
        }
      }
    }
    previewRequest = {type: 'vg-ability-preview-start', card: selected, registration, examples: [...examples.values()]};
    $('ability-preview-title').textContent = selected.name + 'の処理を盤面で確認';
    const unified = program.registered && (!registration.execution || registration.notes === registration.execution);
    const matchesOriginal = registration.notes === registration.text;
    const usesNotes = unified || (!program.registered && matchesOriginal);
    $('ability-preview-notes-label').textContent = usesNotes ? '実行に使う処理内容' : '保存した処理内容';
    $('ability-preview-notes').textContent = registration.notes;
    $('ability-preview-text').textContent = registration.text;
    $('ability-preview-original').hidden = matchesOriginal;
    $('ability-preview-execution').textContent = registration.execution;
    $('ability-preview-execution-label').textContent = registration.ai ? 'AIで解釈した実行文' : '実行に使う登録文';
    $('ability-preview-override').hidden = !program.registered || unified;
    preview.querySelector('details').open = !!registration.ai;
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
    '【自】【(R)】【ターン1回】:このユニットがアタックした時、【コスト】[【カウンターブラスト】(1)]することで、相手のリアガードを1枚選び、退却させる。',
    '【起】【(V)】:【コスト】[【ソウルブラスト】(1)]することで、あなたのドロップからグレード2以下のユニットを1枚まで選び、(R)にコールする。',
    '【起】【(R)】:【コスト】[手札から1枚捨てる]ことで、あなたのユニットを1枚選び、そのターン中、パワー+5000。',
    '【自】【(V)】:このユニットがヴァンガードにアタックした時、相手のヴァンガードがグレード3以上なら、1枚引く。',
    '【自】【(V)】:あなたのバトルフェイズ開始時、そのターン中、あなたの前列のリアガードすべてのパワー+5000。',
    '【永】【(R)/(G)】:あなたのヴァンガードが「ヴァルガ」を含むグレード3以上なら、このユニットのパワー+5000/シールド+5000。(相手ターンも有効)',
    '【永】【(V)】:あなたのターン中、このユニットのパワー+5000。',
    '【自】【(V)】【ターン1回】:このユニットがヴァンガードにアタックした時、【コスト】[【カウンターブラスト】(1)]することで、あなたと相手の、前列のリアガードすべてを退却させ、そのターン中、このユニットのパワー+10000。そのバトル終了時、このユニットを【スタンド】させ、そのターン中、ドライブ-2。'
  ];

  function aiUnavailable() {
    return navigator.userAgent.includes('Edg/')
      ? 'Edgeの内蔵AIを利用できません。edge://flags で Prompt API を Enabled にして再起動し、端末の対応状況を確認してください。'
      : 'ブラウザの内蔵AIを利用できません。Prompt APIの設定と端末の対応状況を確認してください。';
  }

  async function openAI(request, report) {
    const model = globalThis.LanguageModel;
    if (!model) throw Error(aiUnavailable());
    const availability = await model.availability?.();
    if (availability === 'unavailable') throw Error(aiUnavailable());
    request.signal.throwIfAborted();
    report(availability === 'downloadable' || availability === 'downloading'
      ? '内蔵AIのモデルをダウンロードしています。' : '内蔵AIを準備しています。');
    // EdgeとChromeの共通のPrompt APIを利用する。
    try {
      return await model.create({signal:request.signal, monitor:monitor => {
        monitor.addEventListener('downloadprogress', event => report('内蔵AIのモデルをダウンロード中 ' + Math.round(event.loaded * 100) + '%'));
      }});
    } catch (error) {
      if (request.signal.aborted) throw error;
      throw Error('内蔵AIを開始できませんでした。' + aiUnavailable());
    }
  }

  const aiHeader = value => MissionTextCompiler.readHeader(String(value).normalize('NFKC').replace(/[ \t]*\r?\n[ \t]*/g, '').trim());

  function verifiedAIExecution(execution, text) {
    const rule = MissionTextCompiler.compileReplacement(execution, text);
    if (!rule?.ok) throw Error(rule?.reason || '能力文を1件にまとめてください。');
    const sourceHeader = aiHeader(text), resultHeader = aiHeader(rule.text);
    const activation = header => header && [header.kind,header.zones,header.once,header.divine];
    if (!sourceHeader?.zones || JSON.stringify(activation(sourceHeader)) !== JSON.stringify(activation(resultHeader))) {
      throw Error('原文の発動形式・サークル・回数制限を保持してください。');
    }
    const steps = [...rule.steps];
    for (const step of steps) {
      if (step.steps) steps.push(...step.steps);
      if (Object.values(step).some(value => typeof value === 'number' && !Number.isSafeInteger(value)) || step.count > 100) {
        throw Error('処理の枚数や数値を確認してください。');
      }
    }
    return rule.text;
  }

  async function interpretWithAI(registration, request, report) {
    const {text, notes} = registration;
    if (!aiHeader(text)?.zones) throw Error('この能力の発動形式にはまだ対応していません。');
    let session;
    try {
      session = await openAI(request, report);
      const references = AbilityBlocks.similar(text, registrations).flatMap(row => {
        const [program] = MissionTextCompiler.compile(row.text, new Map([[row.text,row]]));
        return program?.ok ? [{原文:row.text,登録内容:row.notes,実行文:row.execution || row.text}] : [];
      });
      const prompt = [
        'ヴァンガードのカード能力を、ファイトで実行できる日本語の能力文1件に変換してください。',
        '原文の発動形式（【自】【起】【永】）、サークル、ターン1回、ディヴァインスキルをそのまま使ってください。',
        'ユーザーの処理内容を参考に、原文の条件、コスト、任意選択、対象、枚数、処理順、効果の持続期間をすべて保持してください。',
        '実行可能な能力文の表記例を参考にして、実行できない動作や判断できない処理がある場合は、executionを空文字にしてreasonに理由を書いてください。処理を省略したりJavaScriptを生成したりしないでください。',
        JSON.stringify({原文:text,処理内容:notes,表記例:aiExamples.filter(example=>MissionTextCompiler.compileLine(example).ok),似ている登録例:references}),
        'JSONオブジェクト {"execution":"能力文","reason":"未対応の場合の理由"} だけを返してください。'
      ].join('\n');
      const responseConstraint = {type:'object',properties:{execution:{type:'string'},reason:{type:'string'}},required:['execution','reason'],additionalProperties:false};
      let nextPrompt = prompt;
      for (let attempt = 0; attempt < 2; attempt++) {
        request.signal.throwIfAborted();
        report('AIが処理内容を自動実行用の能力文に変換しています。');
        const response = await session.prompt(nextPrompt, {signal:request.signal,responseConstraint});
        let result;
        try { result = JSON.parse(response); }
        catch {
          if (attempt) throw Error('AIの返答を読み取れませんでした。');
          nextPrompt = '前の回答はJSONとして読み取れません。指定されたJSONオブジェクトだけを返してください。';
          continue;
        }
        if (!result || typeof result.execution !== 'string' || !result.execution.trim()) throw Error(result?.reason || 'AIで実行できる形に変換できませんでした。');
        try { return verifiedAIExecution(result.execution.trim(),text); }
        catch (error) {
          if (attempt) throw error;
          nextPrompt = '前の能力文を実行できません。理由：' + error.message + '\n原文と条件を保ち、実行可能なJSONをもう一度返してください。';
        }
      }
    } finally { session?.destroy(); }
  }

  $('ability-block-form').onsubmit = async event => {
    event.preventDefault();
    const card = selected, text = source();
    const save = $('ability-block-save');
    if (!text || save.disabled) return;
    let registration = draftRegistration();
    let aiError = '';
    save.disabled = true;
    try {
      const [program] = MissionTextCompiler.compile(text, new Map([[text,registration]]));
      if (!program?.ok && registration.notes && !(clearLegacyExecution && registrations.get(text)?.execution)) {
        generation?.abort();
        const request = new AbortController();
        generation = request;
        $('ability-generate').disabled = true;
        const report = message => { if (generation === request && source() === text) $('ability-block-status').textContent = message; };
        const conversion = interpretWithAI(registration,request,report).then(execution=>({execution}),error=>({error}));
        try {
          // 初回のモデル準備中でも、入力済みの文章を先に保存しておく。
          await AbilityBlocks.update([registration]);
          const {execution,error} = await conversion;
          if (!request.signal.aborted && execution) {
            const converted = {...registration,execution,ai:true};
            if (await AbilityBlocks.updateIfCurrent(converted,registration)) registration = converted;
            else aiError = ' AI変換中に登録内容が変更されました。';
          } else if (!request.signal.aborted && error) aiError = ' AI変換：' + error.message;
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
        const ready = rules(selected)[blockIndex]?.ok;
        $('ability-block-status').textContent = '保存しました。同じ能力文のカードにも反映されました。' +
          (registration.ai ? ' AIで解釈した能力文を自動処理に反映しました。' : ready ? ' 自動処理にも反映されました。' : ' この能力の自動処理には追加の対応が必要です。') + aiError +
          (reviewed ? '' : ' 確認記録を保存できませんでした。');
        if (selected === card) openPreview();
      }
    } catch (error) { $('ability-block-status').textContent = error.message; }
    finally { save.disabled = false; }
  };

  $('ability-block-delete').onclick = async () => {
    const text = source();
    if (!text || !confirm('同じ能力文のすべてのカードから登録を削除しますか？')) return;
    try {
      await AbilityBlocks.update([{text, deleted: true}]);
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
    let session;
    try {
      session = await openAI(request, message=>{if (generation === request) status.textContent = message;});
      if (request.signal.aborted) return;
      status.textContent = '処理案を作成しています。';
      const examples = AbilityBlocks.similar(text, registrations).map(row => ({原文: row.text, 処理: row.notes}));
      const prompt = [
        'ヴァンガードのカード能力について、日本語で短い手順案を書いてください。',
        '対象の原文を根拠に、タイミング、発動条件、コスト、対象、枚数、処理順を読み取れる範囲で書いてください。任意の処理は任意と明示してください。',
        '参考例と違う箇所は対象の原文を優先してください。書かれていない条件やコストを補わず、不明な点は要確認としてください。',
        JSON.stringify({対象の原文: text, 入力済みの処理内容:$('ability-block-notes').value.trim(), 参考例: examples})
      ].join('\n');
      const notes = (await session.prompt(prompt, {signal: request.signal})).trim();
      if (request.signal.aborted) return;
      if (!notes) throw Error();
      status.textContent = 'AIの処理案です。原文と照合してください。';
      result.append(el('p', notes), button('AIの処理案を入力', () => draftNotes(notes)));
    } catch (error) {
      if (!request.signal.aborted) status.textContent = error.message || aiUnavailable();
    } finally {
      session?.destroy();
      if (generation === request) {
        generation = null;
        $('ability-generate').disabled = false;
      }
    }
  };

  const options = () => $('vocab-options').replaceChildren(...AbilityVocabulary.all().map(row => new Option(row.meaning, row.term)));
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
    for (const values of [filters.grades,filters.cardTypes,filters.triggers]) values.length = 0;
    resetAffiliations();
    updateFilterButtons();
    renderCards();
  };
  setFilterButtons('format',[['D','Dスタンダード'],['V','Vスタンダード'],['legacy','それ以前のカード']]);
  resetAffiliations();
  setFilterButtons('grades',['0','1','2','3','4','5','10','11']);
  setFilterButtons('cardTypes',['ノーマルユニット','トリガーユニット','Gユニット','ノーマルオーダー','ブリッツオーダー',
    'セットオーダー','ライドデッキクレスト','マーカー','トークン','トークンセットオーダー','エネルギー']);
  setFilterButtons('triggers',['クリティカル','ドロー','フロント','ヒール','オーバー','スタンド']);
  updateFilterButtons();
  $('vocab-term').oninput = () => chooseTerm($('vocab-term').value);
  $('vocab-save').onclick = async () => {
    const card = selected;
    try {
      AbilityVocabulary.save({term: $('vocab-term').value.trim(), meaning: $('vocab-meaning').value.trim(), canonical: $('vocab-canonical').value.trim()});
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
      const data = {...await AbilityVocabulary.exportData(), blocks: [...AbilityBlocks.snapshot().values()]};
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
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
    populateVGPackOptions($('ability-pack-filter'),cards);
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
  window.addEventListener('ability-terms-saved', event => {
    AbilityVocabulary.setKnownTerms(event.detail);
    refresh(false);
  });
  options();
  await Promise.all([
    AbilityBlocks.load().catch(error => { $('ability-sync-status').textContent = error.message; }),
    AbilityVocabulary.loadReviews().catch(error => {
      $('ability-sync-status').textContent = 'ブラウザから以前の確認記録を読み込めませんでした。';
      console.warn(error);
    }),
    AbilityTerms.load().then(AbilityVocabulary.setKnownTerms).catch(error => console.warn(error.message))
  ]);
  try {
    const response = await CardCatalog.fetch('../VGカードリスト/cards_data.json', {cache: 'no-store'});
    if (!response.ok) throw Error('読み込み失敗');
    const data = await response.json();
    loadCards(await CardCatalog.withLocal(Array.isArray(data) ? data : data.cards, 'VanguardCardDB'));
  } catch {
    $('ability-load-status').textContent = '自動読み込みできませんでした。「別のカードJSONを読み込む」から分割前のバックアップJSONを選択してください。';
  }
})();
