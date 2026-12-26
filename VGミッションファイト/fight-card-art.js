const FightCardArt = (() => {
  const cache = new Map();
  const white = (pixels, index) => pixels[index+3] < 28 ||
    Math.min(pixels[index], pixels[index+1], pixels[index+2]) >= 238;

  function trim(pixels, width, height) {
    function margin(cross, length, pixelAt) {
      for (let depth = 0; depth < Math.floor(cross * .16); depth++) {
        let colored = 0;
        for (let along = 0; along < length; along++) {
          if (!white(pixels, pixelAt(depth, along)) && ++colored > length * .025) return depth;
        }
      }
      // 白い絵柄が縁から続く場合は残す。
      return 0;
    }
    const top = margin(height, width, (depth, x) => 4 * (depth * width + x));
    const bottom = height - margin(height, width, (depth, x) => 4 * ((height - 1 - depth) * width + x));
    const left = margin(width, bottom-top, (depth, y) => 4 * ((top + y) * width + depth));
    const right = width - margin(width, bottom-top, (depth, y) => 4 * ((top + y) * width + width - 1 - depth));
    let changed = top > 0 || left > 0 || right < width || bottom < height;

    // 四隅に残る明るい下地だけを、角から連続する範囲で透明にする。
    const radius = Math.floor(Math.min(right-left, bottom-top) * .065);
    for (const [x, y, dx, dy] of [[left,top,1,1],[right-1,top,-1,1],[left,bottom-1,1,-1],[right-1,bottom-1,-1,-1]]) {
      const connected = new Uint8Array(radius * radius);
      for (let row = 0; row < radius; row++) for (let col = 0; col + row < radius; col++) {
        const cell = row * radius + col;
        if (cell && !(col && connected[cell-1]) && !(row && connected[cell-radius])) continue;
        const index = 4 * ((y + dy * row) * width + x + dx * col);
        if (!white(pixels, index)) continue;
        connected[cell] = 1;
        if (pixels[index+3]) {
          pixels[index+3] = 0;
          changed = true;
        }
      }
    }
    return changed ? {left,top,width:right-left,height:bottom-top} : null;
  }

  async function prepare(source) {
    const sample = new Image();
    sample.crossOrigin = 'anonymous';
    sample.src = source;
    await sample.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 700 / sample.naturalHeight);
    canvas.width = Math.round(sample.naturalWidth * scale);
    canvas.height = Math.round(sample.naturalHeight * scale);
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(sample, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const crop = trim(data.data, canvas.width, canvas.height);
    if (!crop) return null;
    canvas.width = crop.width;
    canvas.height = crop.height;
    ctx.putImageData(data, -crop.left, -crop.top);
    return canvas.toDataURL('image/webp', .96);
  }

  function set(image, source) {
    const original = new URL(source, document.baseURI).href;
    if (!cache.has(original)) {
      if (cache.size >= 120) cache.delete(cache.keys().next().value);
      const pending = prepare(original).catch(() => null).then(result => {
        if (cache.get(original) === pending) cache.set(original, result);
        return result;
      });
      cache.set(original, pending);
    }
    const art = cache.get(original);
    image.src = typeof art === 'string' ? art : original;
    if (art instanceof Promise) void art.then(result => {
      if (result && image.src === original) image.src = result;
    });
  }

  return {set, trim};
})();
if (typeof module !== 'undefined') module.exports = FightCardArt;
