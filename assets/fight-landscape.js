/* スマホ・タブレットのファイト開始と横向き案内を共通化する。 */
const FightLandscape = {
  applies() {
    return matchMedia('(any-pointer: coarse), (max-width: 767px), (max-width: 1050px) and (max-height: 540px)').matches;
  },

  // iframeのビューポートを横長にすると、盤面・ダイアログ・タップ位置も横画面になる。
  // iPhoneの画面回転ロックが有効でも、親側のCSSだけで横向きに表示できる。
  mountFrame(container, url, title) {
    container.classList.add('fight-viewport');
    container.classList.toggle('is-mobile-fight', this.applies());
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.src = url;
    frame.allow = 'fullscreen';
    container.append(frame);
    return frame;
  },

  ready(theme, onReturn) {
    if (!this.applies()) return Promise.resolve();

    const guide = document.createElement('dialog');
    guide.className = 'fight-landscape';
    guide.dataset.theme = theme;
    guide.setAttribute('aria-labelledby', 'fight-landscape-title');
    guide.innerHTML = `
      <div class="fight-landscape-panel">
        <h2 id="fight-landscape-title">横画面でプレイ</h2>
        <div class="fight-landscape-illustration" aria-hidden="true">
          <span class="fight-landscape-phone"></span>
        </div>
        <p class="fight-landscape-hint">端末を横に持ってプレイしてください。</p>
        <button type="button" class="fight-landscape-start">TAP TO START</button>
        <button type="button" class="fight-landscape-back">戻る</button>
      </div>`;
    const start = guide.querySelector('.fight-landscape-start');
    guide.querySelector('.fight-landscape-back').onclick = onReturn;
    guide.addEventListener('cancel', event => {
      event.preventDefault();
      onReturn();
    });
    document.body.append(guide);

    return new Promise(resolve => {
      start.addEventListener('click', () => {
        guide.close();
        guide.remove();
        resolve();
      }, {once: true});
      guide.showModal();
    });
  }
};
