// 部品の用意：同梱の PDF.js・日本語の文字の対応表（CMap）・標準フォント・pdf-lib を、ネットワークを使わずに読む
(function () {
  'use strict';
  const Z = window.ZDC = window.ZDC || {};
  const lib = window.pdfjsLib;
  const blobUrl = (s) => URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
  const workerText = document.getElementById('pdfWorkerSrc').textContent;
  let mode = 'worker';
  try {
    // Blob から Worker を作れるか試す（会社の設定で止められているときは、ページの中で処理する）
    const w = new Worker(blobUrl('self.onmessage=function(){}')); w.terminate();
    lib.GlobalWorkerOptions.workerSrc = blobUrl(workerText);
  } catch (e) {
    mode = 'main';
    const s = document.createElement('script'); s.textContent = workerText; document.head.appendChild(s);   // window.pdfjsWorker ができる
  }
  const b64 = (v) => { const bin = atob(v), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  let cm = null, ft = null;
  class EmbeddedCMapReaderFactory {
    constructor() {}
    async fetch({ name }) {
      cm = cm || JSON.parse(document.getElementById('cmapData').textContent);
      if (!cm[name]) throw new Error('Unable to load CMap: ' + name);
      return { cMapData: b64(cm[name]), compressionType: 1 };
    }
  }
  class EmbeddedStandardFontDataFactory {
    constructor() {}
    async fetch({ filename }) {
      ft = ft || JSON.parse(document.getElementById('fontData').textContent);
      if (!ft[filename]) throw new Error('Unable to load font: ' + filename);
      return b64(ft[filename]);
    }
  }
  Z.env = {
    mode, pdfjsLib: lib,
    docOptions: { CMapReaderFactory: EmbeddedCMapReaderFactory, StandardFontDataFactory: EmbeddedStandardFontDataFactory, useWorkerFetch: false, cMapUrl: 'embedded:cmaps/', cMapPacked: true, standardFontDataUrl: 'embedded:standard_fonts/' },
    loadPdfLib() {
      if (window.PDFLib) return Promise.resolve(window.PDFLib);
      const s = document.createElement('script'); s.textContent = document.getElementById('pdfLibSrc').textContent; document.head.appendChild(s);
      return window.PDFLib ? Promise.resolve(window.PDFLib) : Promise.reject(new Error('PDF作成用のライブラリを読み込めませんでした'));
    },
  };
})();
