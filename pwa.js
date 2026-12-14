// ============================================================
//  pwa.js — registra o service worker e cuida da instalação do app
//
//  Expõe window.PombitosInstall para qualquer página (login, onboarding):
//    .standalone     já está instalado/aberto como app
//    .ios / .safari  plataforma
//    .emApp          navegador embutido (Instagram, WhatsApp...) — não instala
//                    e o Google bloqueia o login nele
//    .nativo()       o navegador ofereceu o prompt de instalação (Android/Chrome)
//    .instalar()     dispara o prompt; devolve Promise<'instalado'|'recusado'|'manual'>
//    .instrucoes()   texto "como instalar" para quando não há prompt nativo
//  O banner flutuante só aparece no feed (login/onboarding têm botão próprio).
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

  function lerLS(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function gravarLS(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }

  var ua = navigator.userAgent || '';
  var standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android/.test(ua);
  var emApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Messenger|Line\/|TikTok|Twitter|Snapchat|LinkedInApp|; wv\)/i.test(ua);

  var promptAdiado = null, bannerOk = false;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    promptAdiado = e;
    document.dispatchEvent(new Event('pombitos:instalavel'));
    mostrarBannerNativo();
  });
  window.addEventListener('appinstalled', function () {
    promptAdiado = null;
    var b = document.getElementById('pwa-banner'); if (b) b.remove();
    document.dispatchEvent(new Event('pombitos:instalado'));
  });

  window.PombitosInstall = {
    standalone: standalone, ios: ios, safari: safari, emApp: emApp,
    nativo: function () { return !!promptAdiado; },
    instalar: function () {
      if (!promptAdiado) return Promise.resolve('manual');
      var p = promptAdiado;
      p.prompt();
      return p.userChoice.then(function (r) {
        promptAdiado = null;
        return r && r.outcome === 'accepted' ? 'instalado' : 'recusado';
      });
    },
    instrucoes: function () {
      if (ios && !safari) return 'No iPhone, abra este link no Safari: toque em Compartilhar (quadrado com seta) e depois em “Adicionar à Tela de Início”.';
      if (ios) return 'Toque em Compartilhar (quadrado com seta, na barra do Safari) e depois em “Adicionar à Tela de Início”.';
      return 'No menu do navegador (⋮), toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.';
    },
  };

  // ── Banner (só no feed, e dispensável por 7 dias) ──
  if (standalone) return;
  var pagina = location.pathname.split('/').pop() || 'index.html';
  if (pagina !== 'feed.html') return;

  var DISPENSADO = 'pombitos_install_dispensado';
  var dispensadoEm = parseInt(lerLS(DISPENSADO) || '0', 10);
  if (dispensadoEm && Date.now() - dispensadoEm < 7 * 24 * 60 * 60 * 1000) return;

  bannerOk = true;
  function criarBanner(texto, botaoTexto, aoClicar) {
    if (document.getElementById('pwa-banner') || !document.body) return;
    var b = document.createElement('div');
    b.id = 'pwa-banner';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-label', 'Instalar aplicativo');
    b.style.cssText =
      'position:fixed;left:12px;right:12px;bottom:calc(72px + env(safe-area-inset-bottom));z-index:9999;' +
      'max-width:460px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:12px 14px;' +
      'background:#170f28;color:#fff;border-radius:16px;box-shadow:0 8px 28px rgba(23,15,40,.35);' +
      'font:500 13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
    var img = document.createElement('img');
    img.src = '/icons/icon-192.png'; img.alt = '';
    img.style.cssText = 'width:40px;height:40px;border-radius:10px;flex:none';
    var t = document.createElement('span');
    t.textContent = texto; t.style.cssText = 'flex:1';
    b.appendChild(img); b.appendChild(t);
    if (botaoTexto) {
      var ok = document.createElement('button');
      ok.textContent = botaoTexto;
      ok.style.cssText = 'flex:none;background:#8b5fc4;color:#fff;border:0;border-radius:10px;padding:9px 14px;font:600 13px system-ui;cursor:pointer';
      ok.onclick = function () { aoClicar && aoClicar(); };
      b.appendChild(ok);
    }
    var x = document.createElement('button');
    x.textContent = '✕'; x.setAttribute('aria-label', 'Dispensar');
    x.style.cssText = 'flex:none;background:none;color:#ece0fa;border:0;font-size:16px;cursor:pointer;padding:4px 6px';
    x.onclick = function () { gravarLS(DISPENSADO, String(Date.now())); b.remove(); };
    b.appendChild(x);
    document.body.appendChild(b);
  }

  function mostrarBannerNativo() {
    if (!bannerOk) return;
    criarBanner('Instale o Los Pombitos no seu aparelho', 'Instalar', function () {
      window.PombitosInstall.instalar().then(function () {
        var b = document.getElementById('pwa-banner'); if (b) b.remove();
      });
    });
  }

  if (ios && safari) {
    window.addEventListener('load', function () {
      setTimeout(function () { criarBanner(window.PombitosInstall.instrucoes(), null, null); }, 2500);
    });
  }
})();
