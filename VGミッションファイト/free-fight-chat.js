const FreeFightChat = (() => {
  function render(log, messages) {
    const ids = new Set(messages.map(message => String(message.id)));
    for (const line of [...log.children]) if (!ids.has(line.dataset.id)) line.remove();
    const visible = new Set(Array.from(log.children, line => line.dataset.id));
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
    for (const {id, name, message} of messages) {
      if (visible.has(String(id))) continue;
      const line = document.createElement('li');
      const speaker = document.createElement('strong');
      speaker.textContent = name + '　';
      line.dataset.id = id;
      line.append(speaker, message);
      log.append(line);
    }
    if (atBottom) log.scrollTop = log.scrollHeight;
  }

  function create(controls, send) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'チャット';
    toggle.className = 'fight-chat-toggle';
    toggle.setAttribute('aria-haspopup', 'dialog');
    const panel = document.createElement('dialog');
    panel.className = 'free-chat fight-chat-dialog';
    panel.setAttribute('aria-label', 'チャット');
    panel.innerHTML = `<header><h2>チャット</h2><button type="button" class="fight-chat-close">閉じる</button></header>
      <ol role="log" aria-label="チャット"></ol>
      <form><input aria-label="メッセージ" placeholder="メッセージを入力" maxlength="300" required autocomplete="off">
      <button type="submit">送信</button></form><p role="status"></p>`;
    const log = panel.querySelector('ol'), input = panel.querySelector('input');
    const status = panel.querySelector('[role=status]');
    const submit = panel.querySelector('[type=submit]');
    input.addEventListener('keydown', event => event.stopPropagation());
    toggle.onclick = () => {
      panel.showModal();
      log.scrollTop = log.scrollHeight;
      input.focus();
    };
    panel.querySelector('.fight-chat-close').onclick = () => panel.close();
    panel.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message || submit.disabled) return;
      submit.disabled = true;
      try {
        await send(message);
        if (input.value.trim() === message) input.value = '';
        status.textContent = '';
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = input.disabled; }
    };
    controls.append(toggle);
    document.body.append(panel);
    return {
      update:messages => render(log, messages),
      disable() { input.disabled = submit.disabled = true; }
    };
  }

  function npc(name, controls) {
    let id = 0;
    const messages = [];
    function add(name, message) {
      messages.push({id:++id, name, message});
      chat.update(messages.slice(-40));
    }
    const chat = create(controls, message => {
      add('自分', message);
      const reply = /ありがとう|お疲れ/.test(message) ? 'こちらこそ、ありがとう。'
        : /よろしく|こんにちは/.test(message) ? 'よろしくお願いします！'
          : 'このままファイトを続けよう。';
      setTimeout(() => add(name + '（NPC）', reply), 350);
    });
  }

  return {render, npc, create};
})();
