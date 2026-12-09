/* スマホ・タブレットのファイト開始と横向き案内を共通化する。 */
const FightLandscape = {
  applies() {
    return matchMedia('(any-pointer: coarse), (max-width: 767px), (max-width: 1050px) and (max-height: 540px)').matches;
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
