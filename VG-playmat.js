const VGPlaymat = (() => {
  const descriptions = {
    vanguard: ['ヴァンガードサークル', 'あなたの分身となるヴァンガードを置く、中央のサークルです。ライドすると、新しいユニットを今のヴァンガードに重ねます。下に重なったカードはソウルになります。'],
    rear: ['リアガードサークル', '仲間となるユニットをコールする場所です。前列に2か所、後列に3か所あります。基本的に前列のユニットがアタックし、後列の「ブースト」を持つユニットが同じ縦列の仲間を支援します。'],
    guardian: ['ガーディアンサークル', '相手のアタックから守るために、ガードするユニットを置く場所です。ガーディアンのシールドを、アタックされているユニットのパワーに加えます。バトル終了時、ガーディアンは通常ドロップに置かれます。'],
    order: ['オーダーゾーン', 'プレイしたセットオーダーなどを置く場所です。ここにあるカードは、それぞれの能力に従って使用します。すべてのオーダーカードをここに残すわけではありません。'],
    damage: ['ダメージゾーン', 'ダメージチェックを終えたカードを置く場所です。通常、ここにカードが6枚あると敗北になります。カウンターブラストなどで裏向きにしたカードも、ダメージの枚数に数えます。'],
    deck: ['山札', 'メインデッキを裏向きで置く場所です。カードを引くときやチェックするときは、山札の上からカードを取ります。ライドデッキとは分けて置きます。'],
    ride: ['ライドデッキ置場', 'ライドに使うカードをメインデッキと分けて用意する場所です。ライドデッキを使う形式では、通常、ライドフェイズに手札を1枚捨てて、現在のヴァンガードよりグレードが1つ高いカードへライドできます。'],
    drop: ['ドロップゾーン', '手札から捨てたカードや退却したユニット、使い終えたオーダーなどを置く場所です。基本的に表向きで置き、能力でここからカードを使う場合もあります。'],
    trigger: ['トリガーチェックゾーン', 'ドライブチェックやダメージチェックで、山札の上のカードを公開する場所です。通常、ドライブチェック後は手札へ、ダメージチェック後はダメージゾーンへ移します。トリガーや能力による指示がある場合は、その処理を行います。']
  };
  // mission-playmat.svg の自分側の中心座標とサイズ。
  const half = [
    ['order', -7.5, 129, 148, 146], ['damage', -7.5, 386, 148, 242],
    ['vanguard', 480, 220, 184, 184],
    ['rear', 290, 220, 158, 158, '前列・左'], ['rear', 670, 220, 158, 158, '前列・右'],
    ['rear', 290, 420, 158, 158, '後列・左'], ['rear', 480, 420, 158, 158, '後列・中央'],
    ['rear', 670, 420, 158, 158, '後列・右'], ['trigger', 900, 103, 170, 66],
    ['deck', 900, 229, 120, 150], ['ride', 1035, 229, 120, 150], ['drop', 900, 407, 120, 150]
  ];
  const areas = [['guardian', -72, 0, 144, 72]];
  for (const [key, cx, cy, w, h, position] of half) {
    areas.push([key, cx - 480 - w / 2, cy - 45 - h / 2, w, h, position]);
  }
  const dialog = document.querySelector('.playmat-zone-dialog');
  function open(key, position) {
    const [title, text] = descriptions[key];
    document.getElementById('playmat-zone-title').textContent = title + (position ? `（${position}）` : '');
    document.getElementById('playmat-zone-text').textContent = text;
    dialog.showModal(); dialog.scrollTop = 0;
  }
  dialog.querySelectorAll('.dialog-close,.playmat-return').forEach(b => b.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', e => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
  });
  function mount(root) {
    const board = root.querySelector('.playmat-board'), list = root.querySelector('.playmat-zone-list');
    for (const [key, x, y, w, h, position] of areas) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'playmat-hotspot';
      button.dataset.zone = key; button.style.cssText = `left:${(584 + x) / 1216 * 100}%;top:${y / 481 * 100}%;width:${w / 1216 * 100}%;height:${h / 481 * 100}%;`;
      if (['rear', 'vanguard', 'guardian'].includes(key)) button.classList.add('is-circle');
      const label = descriptions[key][0] + (position ? `（${position}）` : ''); button.setAttribute('aria-label', label); button.title = label; button.setAttribute('aria-haspopup', 'dialog');
      button.addEventListener('click', () => open(key, position)); board.append(button);
    }
    for (const [key, [title]] of Object.entries(descriptions)) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'rules-button'; button.textContent = title; button.setAttribute('aria-haspopup', 'dialog'); button.addEventListener('click', () => open(key)); list.append(button);
    }
  }
  return { mount };
})();
