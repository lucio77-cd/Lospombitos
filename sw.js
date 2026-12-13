// ============================================================
//  sw.js — Service Worker do Los Pombitos (PWA)
//
//  O que ele faz:
//   - guarda o "casco" do app (HTML/JS/CSS/ícones) pra abrir offline
//   - páginas e scripts próprios: REDE primeiro (sempre pega a versão nova
//     do deploy), cache só quando está sem internet
//   - SDK do Firebase e fontes: cache (são versionados/estáticos)
//
//  O que ele NUNCA faz (dados financeiros não podem ficar velhos/vazar):
//   - não intercepta /api/* (ordens, cotações, IA) nem nada que não seja GET
//   - não guarda Firestore, Firebase Auth, brapi, CoinGecko, BCB etc.
//
//  Ao publicar mudanças relevantes, aumente VERSAO pra renovar o cache.
// ============================================================

const VERSAO = 'pombitos-v2';
const CACHE_CASCO = `${VERSAO}-casco`;
const CACHE_EXTERNO = `${VERSAO}-externo`;

const CASCO = [
  '/offline.html',
  '/app.css',
  '/manifest.webmanifest',
  '/pwa.js',
  '/auth.js',
  '/firebase.js',
  '/mercado-api.js',
  '/glossario.js',
  '/germinador.js',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/login.html',
  '/feed.html',
  '/investir.html',
  '/carteira.html',
  '/perfil.html',
  '/ordem.html',
  '/relatorio.html',
  '/germinar.html',
];

// Só estes hosts externos são guardados em cache (SDK e fontes — conteúdo estático)
function externoCacheavel(url) {
  return (
    (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_CASCO)
      // um arquivo faltando não pode derrubar a instalação inteira
      .then((cache) => Promise.allSettled(CASCO.map((u) => cache.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes.filter((n) => n.startsWith('pombitos-') && !n.startsWith(VERSAO)).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro, com tempo limite; cai no cache se falhar/demorar
async function redePrimeiro(request, nomeCache, { ignoreSearch = false, timeoutMs = 5000 } = {}) {
  const cache = await caches.open(nomeCache);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(request, { signal: ctrl.signal });
    clearTimeout(timer);
    if (resp && resp.ok && resp.type === 'basic') cache.put(request, resp.clone());
    return resp;
  } catch (_) {
    const guardado = await cache.match(request, { ignoreSearch });
    if (guardado) return guardado;
    throw _;
  }
}

// Cache primeiro, atualiza em segundo plano (stale-while-revalidate)
async function cachePrimeiro(request, nomeCache) {
  const cache = await caches.open(nomeCache);
  const guardado = await cache.match(request);
  const atualiza = fetch(request).then((resp) => {
    if (resp && (resp.ok || resp.type === 'opaque')) cache.put(request, resp.clone());
    return resp;
  }).catch(() => null);
  return guardado || (await atualiza) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Externos: só SDK do Firebase e fontes; todo o resto vai direto pra rede
  if (url.origin !== self.location.origin) {
    if (externoCacheavel(url)) event.respondWith(cachePrimeiro(request, CACHE_EXTERNO));
    return;
  }

  // Nunca interceptar a API (ordens, cotações, IA, cron)
  if (url.pathname.startsWith('/api/')) return;

  // Navegação (abrir/trocar de página): rede → cache → página offline
  if (request.mode === 'navigate') {
    event.respondWith(
      redePrimeiro(request, CACHE_CASCO, { ignoreSearch: true })
        .catch(async () => (await caches.match('/offline.html')) || Response.error())
    );
    return;
  }

  // Demais arquivos do próprio app (js/css/ícones): rede → cache
  event.respondWith(redePrimeiro(request, CACHE_CASCO).catch(() => Response.error()));
});
