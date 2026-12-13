// ============================================================
//  api/brapi-proxy.js — Proxy pra brapi.dev
//
//  O token da brapi só existe aqui no servidor (BRAPI_TOKEN na
//  Vercel). NUNCA escreva o token em código/comentário.
//
//  Proteções (pra ninguém gastar a cota paga do projeto):
//   - exige login (ID token do Firebase)
//   - allowlist de paths e de parâmetros
//   - cache de borda de 30s (várias telas pedindo a mesma cotação
//     viram uma única chamada à brapi)
// ============================================================

const BRAPI_TOKEN = process.env.BRAPI_TOKEN || '';

// tickers (PETR4), índices (^BVSP), câmbio (USDBRL=X), cripto (BTC-USD),
// listas separadas por vírgula
const PATHS_PERMITIDOS = [/^\/quote\/list$/, /^\/quote\/[A-Za-z0-9,%^=.\-]+$/];
const PARAMS_PERMITIDOS = new Set(['fundamental', 'dividends', 'range', 'interval', 'search', 'limit']);

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido. Use GET.' });
    return;
  }

  try {
    await require('./_lib/firebaseAdmin').verificarToken(req);
  } catch (e) {
    res.status(e.status || 401).json({ error: e.message });
    return;
  }

  const { path, ...params } = req.query || {};
  if (!path || typeof path !== 'string') {
    res.status(400).json({ error: 'Informe o path.' });
    return;
  }
  if (!PATHS_PERMITIDOS.some((re) => re.test(path))) {
    res.status(400).json({ error: 'Path não permitido.' });
    return;
  }

  const url = new URL('https://brapi.dev/api' + path);
  Object.entries(params).forEach(([k, v]) => {
    if (PARAMS_PERMITIDOS.has(k) && typeof v === 'string') url.searchParams.set(k, v);
  });
  if (BRAPI_TOKEN) url.searchParams.set('token', BRAPI_TOKEN);

  try {
    const r = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
    const data = await r.json();
    if (r.ok) res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    res.status(r.status).json(data);
  } catch (e) {
    console.error('[api/brapi-proxy]', path, e.message);
    res.status(502).json({ error: 'Falha ao consultar a brapi.' });
  }
};
