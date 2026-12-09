/* 両ゲームのホームで使う発売日判定・同日商品の切り替え。 */
const HomeProducts = {
  render(products, goodsURL, renderName = (node, name) => { node.textContent = name; }) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const upcoming = products.filter(p => p.date > today).sort((a, b) => a.date.localeCompare(b.date));
    const released = products.filter(p => p.date <= today).sort((a, b) => b.date.localeCompare(a.date));
    const featuredDate = products.find(p => p.date === today)?.date || upcoming[0]?.date || released[0]?.date;
    const featuredProducts = products.filter(p => p.date === featuredDate);
    const dateLabel = product => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(product.date + 'T00:00:00+09:00')) + ' 発売';
    const statusLabel = product => product.date > today ? '発売予定' : '発売中';
    function productImage(product) {
      if (!product.image) {
        const fallback = document.createElement('span');
        fallback.className = 'product-art-fallback';
        fallback.textContent = product.code || '商品画像未登録';
        return fallback;
      }
      const img = document.createElement('img');
      img.src = product.image;
      img.alt = product.name;
      return img;
    }
    if (featuredProducts.length) {
      const featured = featuredProducts[0];
      const art = document.querySelector('#hero-art');
      const title = document.querySelector('#hero-title');
      const category = document.querySelector('#hero-category');
      title.replaceChildren();
      const mixedCategories = new Set(featuredProducts.map(product => product.category)).size > 1;
      if (!mixedCategories) category.textContent = featured.category;
      function layer(container, element, index) {
        container.classList.add('hero-stack');
        element.classList.add('hero-layer');
        element.classList.toggle('is-current', index === 0);
        element.setAttribute('aria-hidden', String(index !== 0));
        container.append(element);
        return element;
      }
      const slides = featuredProducts.map((product, index) => {
        const name = document.createElement('span');
        renderName(name, product.name);
        const elements = [layer(art, productImage(product), index), layer(title, name, index)];
        if (mixedCategories) {
          const label = document.createElement('span');
          label.textContent = product.category;
          elements.push(layer(category, label, index));
        }
        return elements;
      });
      document.querySelector('#hero-date').textContent = dateLabel(featured);
      document.querySelector('#hero-status').textContent = statusLabel(featured);
      document.querySelector('#hero-status').classList.toggle('released', featured.date <= today);
      if (featuredProducts.length > 1) {
        let index = 0;
        async function advance() {
          let next = index;
          for (let step = 1; step < slides.length; step++) {
            const candidate = (index + step) % slides.length;
            try { await slides[candidate][0].decode?.(); }
            catch { continue; }
            next = candidate;
            break;
          }
          if (next !== index) {
            for (const i of [index, next]) {
              for (const element of slides[i]) {
                element.classList.toggle('is-current', i === next);
                element.setAttribute('aria-hidden', String(i !== next));
              }
            }
            index = next;
          }
          window.setTimeout(advance, 5000);
        }
        window.setTimeout(advance, 5000);
      }
    }
    const recentSelection = [...upcoming.filter(p => p.date !== featuredDate).slice(0, 2), ...released.slice(0, 1)];
    for (const product of [...recentSelection, ...upcoming, ...released].filter((p, i, all) => p.date !== featuredDate && all.indexOf(p) === i).slice(0, 3)) {
      const card = document.createElement('a');
      card.className = 'release-card';
      card.href = goodsURL;
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
      const artwork = document.createElement('div');
      artwork.className = 'release-image';
      const img = productImage(product);
      if (img instanceof HTMLImageElement) img.loading = 'lazy';
      artwork.append(img);
      const info = document.createElement('div');
      info.className = 'release-info';
      const status = document.createElement('span');
      status.className = 'status' + (product.date <= today ? ' released' : '');
      status.textContent = statusLabel(product);
      const title = document.createElement('h3');
      title.textContent = product.name;
      const date = document.createElement('time');
      date.dateTime = product.date;
      date.textContent = dateLabel(product);
      info.append(status, title, date);
      card.append(artwork, info);
      document.querySelector('#release-grid').append(card);
    }
  }
};
