(async () => {
  const goods = 'VG商品別フォルダ/VG-goods-top.html';
  const products = (await VGProducts.load({ fresh: false })).filter(p => p.date).map(p => ({
    name: p.name, image: VGProducts.url(p.image), date: p.date,
    category: p.category === 'deck' ? '構築済みデッキ' : 'ブースターパック'
  }));
  HomeProducts.render(products, goods, (node, name) => {
    const title = name.match(/^(トリプルドライブブースター|リリカルモナステリオ|Master Deckset|Stride Deckset)[ 　]+(.+)$/);
    if (title) {
      const [, series, subtitle] = title;
      node.classList.add('hero-title-lines');
      node.append(series, document.createElement('br'), subtitle);
    } else {
      node.textContent = name;
    }
  });
})().catch(console.error);
