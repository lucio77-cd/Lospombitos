// ============================================================
//  /api/gemini.js — Proxy serverless para a API Gemini
//
//  A chave (GEMINI_API_KEY) vive só aqui, como variável de ambiente da
//  Vercel; o navegador chama este endpoint (mesma origem) com o token
//  do Firebase. NÃO prefixe a variável com NEXT_PUBLIC_ ou VITE_.
//
//  Opcional: GEMINI_MODEL (padrão gemini-2.5-flash). O modelo antigo
//  gemini-1.5-flash foi descontinuado pelo Google.
// ============================================================

const MODELO = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const LIMITE_POR_MINUTO = 10;
const usos = new Map(); // uid -> timestamps (por instância; proteção "melhor esforço")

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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[api/gemini] GEMINI_API_KEY não configurada no ambiente da Vercel.');
    res.status(500).json({ error: 'Serviço de IA temporariamente indisponível.' });
    return;
  }

  const { prompt, temperature, maxOutputTokens } = req.body || {};

  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Campo "prompt" (string) é obrigatório.' });
    return;
  }
  if (prompt.length > 8000) {
    res.status(400).json({ error: 'Prompt excede o tamanho máximo permitido.' });
    return;
  }

  const temp = typeof temperature === 'number' ? Math.min(Math.max(temperature, 0), 2) : 0.9;
  const maxTokens = typeof maxOutputTokens === 'number' ? Math.min(Math.max(Math.floor(maxOutputTokens), 1), 1024) : 300;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`;

    const generationConfig = { temperature: temp, maxOutputTokens: maxTokens };
    // Modelos 2.5 "pensam" por padrão e gastariam o limite curto de tokens
    // sem devolver texto; desliga o raciocínio pra respostas curtas.
    if (/2\.5/.test(MODELO)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
      signal: AbortSignal.timeout(20000),
    });

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text().catch(() => '');
      console.error('[api/gemini] Erro upstream:', geminiRes.status, errBody.slice(0, 500));
      res.status(502).json({ error: 'Erro ao consultar o serviço de IA.' });
      return;
    }

    const data = await geminiRes.json();
    const texto = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!texto) {
      res.status(502).json({ error: 'Resposta vazia do serviço de IA.' });
      return;
    }

    res.status(200).json({ texto });
  } catch (e) {
    console.error('[api/gemini] Erro inesperado:', e.message);
    res.status(500).json({ error: 'Erro inesperado ao consultar o serviço de IA.' });
  }
};
