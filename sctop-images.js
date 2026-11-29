/* Render private SC-TOP PDF bytes into ordinary, cropped PNG page images. */
(() => {
  'use strict';

  const scriptUrl = document.currentScript?.src || document.baseURI;
  const vendorUrl = new URL('./vendor/pdfjs/', scriptUrl);
  const TARGET_WIDTH = 1800;
  const MAX_PIXELS = 3000000;
  const MAX_SIDE = 3072;
  const WHITE_THRESHOLD = 250;
  let modulePromise;
  let renderQueue = Promise.resolve();

  function getPdfJs() {
    if (!modulePromise) {
      modulePromise = import(new URL('pdf.min.mjs', vendorUrl).href)
        .then(pdfjs => {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', vendorUrl).href;
          return pdfjs;
        })
        .catch(error => {
          modulePromise = undefined;
          throw new Error('Không tải được bộ tạo ảnh PDF: ' + (error?.message || error));
        });
    }
    return modulePromise;
  }

  function makeCanvas(width, height, readFrequently = false) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', {alpha: false, willReadFrequently: readFrequently});
    if (!context) throw new Error('Trình duyệt không tạo được ảnh.');
    return {canvas, context};
  }

  function releaseCanvas(canvas) {
    if (canvas) { canvas.width = 1; canvas.height = 1; }
  }

  function viewportForPage(page) {
    const base = page.getViewport({scale: 1});
    if (!(Number.isFinite(base.width) && Number.isFinite(base.height) && base.width > 0 && base.height > 0)) {
      throw new Error('Kích thước trang PDF không hợp lệ.');
    }
    let scale = Math.min(3, TARGET_WIDTH / base.width, (MAX_SIDE - 1) / base.width,
      (MAX_SIDE - 1) / base.height, Math.sqrt((MAX_PIXELS - 8000) / (base.width * base.height)));
    let viewport = page.getViewport({scale});
    let width = Math.max(1, Math.ceil(viewport.width));
    let height = Math.max(1, Math.ceil(viewport.height));
    // Account for rounding before allocating any canvases on mobile Safari.
    while (width * height > MAX_PIXELS || width > MAX_SIDE || height > MAX_SIDE) {
      scale *= .99;
      viewport = page.getViewport({scale});
      width = Math.max(1, Math.ceil(viewport.width));
      height = Math.max(1, Math.ceil(viewport.height));
    }
    return {viewport, width, height};
  }

  // Only trim blank outer paper margins. Scan all pixels, including small marks
  // and pale coloured watermarks, and leave a generous safety margin. Reading in
  // short strips avoids allocating a second full-page RGBA buffer on iOS.
  function cropBounds(context, width, height) {
    let left = width, right = -1, top = height, bottom = -1;
    const stride = width * 4;
    const isInk = (pixels, p) => pixels[p + 3] > 0 &&
      (pixels[p] < WHITE_THRESHOLD || pixels[p + 1] < WHITE_THRESHOLD || pixels[p + 2] < WHITE_THRESHOLD);

    for (let y0 = 0; y0 < height; y0 += 96) {
      const rows = Math.min(96, height - y0);
      const pixels = context.getImageData(0, y0, width, rows).data;
      for (let y = 0; y < rows; y++) {
        const row = y * stride;
        let x = 0;
        while (x < width && !isInk(pixels, row + x * 4)) x++;
        if (x === width) continue;
        left = Math.min(left, x);
        top = Math.min(top, y0 + y);
        bottom = y0 + y;
        let last = width - 1;
        while (last > x && !isInk(pixels, row + last * 4)) last--;
        right = Math.max(right, last);
      }
    }

    // Keep a truly blank page at its original size, and remove no detected ink.
    if (right < left || bottom < top) return {x: 0, y: 0, width, height};
    const pad = Math.max(24, Math.round(Math.min(width, height) * .018));
    const x = Math.max(0, left - pad);
    const y = Math.max(0, top - pad);
    return {
      x, y,
      width: Math.min(width, right + 1 + pad) - x,
      height: Math.min(height, bottom + 1 + pad) - y
    };
  }

  function encodePng(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob && blob.size) resolve(blob);
        else reject(new Error('Trình duyệt không lưu được ảnh PNG.'));
      }, 'image/png');
    });
  }

  async function pageText(page) {
    try {
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        text += item.str + (item.hasEOL ? '\n' : '');
      }
      return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[\t\u3000]/g,' ').replace(/ +\n/g,'\n').trim();
    } catch (_) { return ''; } // Image-only pages still remain readable as PNG.
  }

  async function renderPage(page, number, total) {
    const {viewport, width, height} = viewportForPage(page);
    let source, crop;
    try {
      source = makeCanvas(width, height, true);
      // Explicit opaque white paper also keeps transparent areas from being
      // misidentified as dark pixels while finding the margins.
      source.context.fillStyle = '#fff';
      source.context.fillRect(0, 0, width, height);
      await page.render({canvasContext: source.context, viewport, background: 'rgb(255,255,255)'}).promise;

      const bounds = cropBounds(source.context, width, height);
      let canvas = source.canvas;
      if (bounds.x || bounds.y || bounds.width !== width || bounds.height !== height) {
        crop = makeCanvas(bounds.width, bounds.height);
        crop.context.drawImage(source.canvas, bounds.x, bounds.y, bounds.width, bounds.height,
          0, 0, bounds.width, bounds.height);
        canvas = crop.canvas;
        releaseCanvas(source.canvas);
      }
      const blob = await encodePng(canvas);
      const text = await pageText(page);
      return {blob, width: bounds.width, height: bounds.height, page: number, total, text};
    } finally {
      releaseCanvas(crop?.canvas);
      releaseCanvas(source?.canvas);
      try { page.cleanup(); } catch (_) { /* PDF.js document cleanup follows. */ }
    }
  }

  async function renderNow(pdfBlob) {
    if (!pdfBlob || typeof pdfBlob.arrayBuffer !== 'function' || pdfBlob.size === 0) {
      throw new Error('Tệp PDF nguồn không hợp lệ hoặc bị trống.');
    }
    const pdfjs = await getPdfJs();
    let loadingTask, documentPdf;
    try {
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(await pdfBlob.arrayBuffer()),
        cMapUrl: new URL('cmaps/', vendorUrl).href,
        cMapPacked: true,
        standardFontDataUrl: new URL('standard_fonts/', vendorUrl).href,
        isEvalSupported: false
      });
      documentPdf = await loadingTask.promise;
      const total = documentPdf.numPages;
      if (!total) throw new Error('PDF không có trang nào.');
      const result = [];
      // Keep just one full-size canvas alive at once, and render every page in
      // source order, including multi-page question groups and transcripts.
      for (let number = 1; number <= total; number++) {
        try { result.push(await renderPage(await documentPdf.getPage(number), number, total)); }
        catch (error) { throw new Error('Không tạo được ảnh trang ' + number + '/' + total + ': ' + (error?.message || error)); }
      }
      return result;
    } finally {
      try {
        if (documentPdf) await documentPdf.destroy();
        else if (loadingTask) await loadingTask.destroy();
      } catch (_) { /* Do not mask a rendering error with cleanup. */ }
    }
  }

  function render(pdfBlob) {
    // Serialise concurrent navigation requests to limit memory on iPhone/iPad.
    // A bad file never breaks the queue for later documents.
    const task = renderQueue.then(() => renderNow(pdfBlob));
    renderQueue = task.catch(() => {});
    return task;
  }

  window.LLSCTOPImages = Object.freeze({render});
})();
