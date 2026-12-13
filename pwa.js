// ============================================================
//  pwa.js — registra o service worker e oferece "Instalar app"
//
//  - Android/Chrome/Edge/desktop: captura o evento beforeinstallprompt e
//    mostra um botão "Instalar" (só em login e feed, pra não poluir telas
//    de operação)
//  - iOS/Safari: não existe prompt nativo; mostra a dica
//    "Compartilhar → Adicionar à Tela de Início"
//  - já instalado (modo standalone): não mostra nada
// ============================================================
(function () {
  'use strict';

  // ── Service worker ──
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function (e) {
        console.warn('[pwa] Falha ao registrar o service worker:', e.message);
      });
    });
  }

  // ── Helpers (localStorage pode falhar: modo privado, bloqueio etc.) ──
  function lerLS(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function gravarLS(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }

  var standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (standalone) return;

  var pagina = location.pathname.split('/').pop() || 'index.html';
  var PAGINAS_COM_CONVITE = ['login.html', 'feed.html'];
  if (PAGINAS_COM_CONVITE.indexOf(pagina) === -1) return;

  var DISPENSADO = 'pombitos_install_dispensado';
  var dispensadoEm = parseInt(lerLS(DISPENSADO) || '0', 10);
  var SETE_DIAS = 7 * 24 * 60 * 60 * 1000;
  if (dispensadoEm && Date.now() - dispensadoEm < SETE_DIAS) return;

  function criarBanner(texto, botaoTexto, aoClicar) {
    if (document.getElementById('pwa-banner')) return;
    var b = document.createElement('div');
    b.id = 'pwa-banner';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-label', 'Instalar aplicativo');
    b.style.cssText =
      'position:fixed;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:9999;' +
      'max-width:460px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:12px 14px;' +
      'background:#170f28;color:#fff;border-radius:16px;box-shadow:0 8px 28px rgba(23,15,40,.35);' +
      'font:500 13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

    var img = document.createElement('img');
    img.src = '/icons/icon-192.png'; img.alt = '';
    img.style.cssText = 'width:40px;height:40px;border-radius:10px;flex:none';

    var t = document.createElement('span');
    t.textContent = texto;
    t.style.cssText = 'flex:1';

    b.appendChild(img);
    b.appendChild(t);

    if (botaoTexto) {
      var ok = document.createElement('button');
      ok.textContent = botaoTexto;
      ok.style.cssText = 'flex:none;background:#8b5fc4;color:#fff;border:0;border-radius:10px;padding:9px 14px;font:600 13px system-ui;cursor:pointer';
      ok.onclick = function () { aoClicar && aoClicar(); };
      b.appendChild(ok);
    }

    var x = document.createElement('button');
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Dispensar');
    x.style.cssText = 'flex:none;background:none;color:#ece0fa;border:0;font-size:16px;cursor:pointer;padding:4px 6px';
    x.onclick = function () { gravarLS(DISPENSADO, String(Date.now())); b.remove(); };
    b.appendChild(x);

    document.body.appendChild(b);
  }

  // ── Chrome / Edge / Android ──
  var promptAdiado = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    promptAdiado = e;
    criarBanner('Instale o Los Pombitos no seu aparelho', 'Instalar', function () {
      if (!promptAdiado) return;
      promptAdiado.prompt();
      promptAdiado.userChoice.finally(function () {
        promptAdiado = null;
        var b = document.getElementById('pwa-banner'); if (b) b.remove();
      });
    });
  });

  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('pwa-banner'); if (b) b.remove();
    promptAdiado = null;
  });

  // ── iOS (Safari não dispara beforeinstallprompt) ──
  var ua = navigator.userAgent || '';
  var ehIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var ehSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  if (ehIOS && ehSafari) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        criarBanner('Para instalar: toque em Compartilhar e depois em “Adicionar à Tela de Início”.', null, null);
      }, 2500);
    });
  }
})();
