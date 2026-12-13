// ============================================================
//  /api/analise-ia.js — Proxy serverless para a API da Anthropic
//
//  Usado por relatorio.html (análise inteligente do ativo). Este arquivo
//  estava referenciado nos docs mas não existia no repositório, então a
//  chamada do front dava 404 e caía sempre no fallback estático.
//
//  Variáveis de ambiente (Vercel):
//    ANTHROPIC_API_KEY  (obrigatória)
//    ANTHROPIC_MODEL    (opcional, padrão claude-sonnet-5-5)
//
//  Responde { texto } com o texto bruto do modelo.
// ============================================================

const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const LIMITE_POR_MINUTO = 6;
const usos = new Map();

function estourouLimite(uid) {
  const agora = Date.now();
  const recentes = (usos.get(uid) || []).filter((t) => agora - t < 60_000);
  recentes.push(agora);
  usos.set(uid, recentes);
  return recentes.length > LIMITE_POR_MINUTO;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Use POST.' });
    return;
  }

  let uid;
  try {
    uid = await require('./_lib/firebaseAdmin').verificarToken(req);
  } catch (e) {
    res.status(e.status || 401).json({ error: e.message });
    return;
  }

  if (estourouLimite(uid)) {
    res.status(429).json({ error: 'Muitas requisições. Aguarde um minuto.' });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('[api/analise-ia] ANTHROPIC_API_KEY não configurada no ambiente da Vercel.');
    res.status(500).json({ error: 'Serviço de IA temporariamente indisponível.' });
    return;
  }

  const { prompt } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Campo "prompt" (string) é obrigatório.' });
    return;
  }
  if (prompt.length > 6000) {
    res.status(400).json({ error: 'Prompt excede o tamanho máximo permitido.' });
    return;
  }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 900,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!r.ok) {
      const errBody = await r.text().catch(() => '');
      console.error('[api/analise-ia] Erro upstream:', r.status, errBody.slice(0, 500));
      res.status(502).json({ error: 'Erro ao consultar o serviço de IA.' });
      return;
    }

    const data = await r.json();
    const texto = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!texto) {
      res.status(502).json({ error: 'Resposta vazia do serviço de IA.' });
      return;
    }
    res.status(200).json({ texto });
  } catch (e) {
    console.error('[api/analise-ia] Erro inesperado:', e.message);
    res.status(500).json({ error: 'Erro inesperado ao consultar o serviço de IA.' });
  }
};
