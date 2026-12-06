(async()=>{
  const goods = 'VG商品別フォルダ/VG-goods-top.html';
  const products = (await VGProducts.load()).filter(p => p.date).map(p => ({
    name: p.name, image: VGProducts.url(p.image), date: p.date,
    category: p.category === 'deck' ? '構築済みデッキ' : 'ブースターパック'
  }));
  HomeProducts.render(products, goods, (node, name) => {
    if (name === 'リリカルモナステリオ 伝説のアイドル！') {
      node.append('リリカルモナステリオ', document.createElement('br'), '伝説のアイドル!');
    } else node.textContent = name;
  });
})().catch(console.error);
