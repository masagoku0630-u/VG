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

  function npc(name) {
    const panel = document.createElement('details');
    panel.className = 'free-chat npc-fight-chat';
    panel.innerHTML = `<summary>NPCチャット</summary><ol role="log" aria-label="NPCチャット"></ol>
      <form><input aria-label="メッセージ" placeholder="メッセージを入力" maxlength="300" required autocomplete="off">
      <button type="submit">送信</button></form>`;
    const log = panel.querySelector('ol'), input = panel.querySelector('input');
    input.addEventListener('keydown', event => event.stopPropagation());
    let id = 0;
    const messages = [];
    function add(name, message) {
      messages.push({id:++id, name, message});
      render(log, messages.slice(-40));
    }
    panel.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message) return;
      input.value = '';
      add('自分', message);
      const reply = /ありがとう|お疲れ/.test(message) ? 'こちらこそ、ありがとう。'
        : /よろしく|こんにちは/.test(message) ? 'よろしくお願いします！'
          : 'このままファイトを続けよう。';
      setTimeout(() => add(name + '（NPC）', reply), 350);
    });
    document.body.append(panel);
  }

  return {render, npc};
})();
