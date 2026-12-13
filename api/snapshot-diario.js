// ============================================================
//  api/snapshot-diario.js — Tira uma "foto" do valor de cada
//  carteira uma vez por dia, e salva em
//  carteiras/{uid}/historico_valor/{YYYY-MM-DD}.
//
//  Também grava o patrimônio a VALOR DE MERCADO em carteiras/{uid},
//  usuarios/{uid} e perfis_publicos/{uid} (o executar-ordem só conhece
//  o custo das posições; é este job que corrige o patrimônio/ranking).
//
//  Só a Vercel Cron pode chamar (ver vercel.json) — protegido por
//  CRON_SECRET (header "Authorization: Bearer <CRON_SECRET>").
//
//  Variáveis de ambiente:
//    FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
//    CRON_SECRET
// ============================================================

const crypto = require('crypto');

const CAPITAL_INICIAL = 500000;
const CONCORRENCIA = 10;
const round2 = (n) => Math.round(n * 100) / 100;

function segredoValido(auth) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false;
  const esperado = Buffer.from(`Bearer ${segredo}`);
  const recebido = Buffer.from(auth || '');
  return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
}

module.exports = async (req, res) => {
  if (!segredoValido(req.headers.authorization)) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }

  let getDb, obterPrecoReal, admin;
  try {
    ({ getDb, admin } = require('./_lib/firebaseAdmin'));
    ({ obterPrecoReal } = require('./_lib/precos'));
  } catch (e) {
    console.error('[api/snapshot-diario] Falha ao carregar módulos:', e.message);
    res.status(500).json({ error: 'Erro interno ao carregar dependências.' });
    return;
  }

  const db = getDb();
  const hoje = new Date().toISOString().slice(0, 10);

  // Cache de PROMESSAS por ticker+tipo: se 500 usuários têm PETR4, busca 1 vez
  // (mesmo com vários usuários sendo processados em paralelo).
  const cachePreco = new Map();
  function precoComCache(tipo, ticker) {
    const chave = `${tipo}:${ticker}`;
    if (!cachePreco.has(chave)) {
      cachePreco.set(chave, obterPrecoReal(tipo, ticker).then((r) => r?.preco || 0).catch(() => 0));
    }
    return cachePreco.get(chave);
  }

  let processadas = 0;
  let erros = 0;

  async function processar(doc) {
    const uid = doc.id;
    const dados = doc.data();
    const posicoes = Array.isArray(dados.posicoes) ? dados.posicoes : [];

    try {
      const porAtivo = {};
      let valorInvestido = 0;

      for (const p of posicoes) {
        const rendaFixa = p.tipo === 'tesouro' || p.tipo === 'cdb' || p.tipo === 'lci';
        // renda fixa não tem cotação de mercado — usa o próprio custo
        const preco = rendaFixa ? p.preco_medio : await precoComCache(p.tipo || 'acoes', p.ticker);
        const usado = preco || p.preco_medio || 0;
        const valor = (p.quantidade || 0) * usado;
        valorInvestido += valor;
        porAtivo[p.ticker] = { tipo: p.tipo || 'acoes', quantidade: p.quantidade || 0, preco: usado, valor };
      }

      valorInvestido = round2(valorInvestido);
      const saldoDisponivel = dados.saldo_disponivel || 0;
      const patrimonioTotal = round2(saldoDisponivel + valorInvestido);
      const rentabilidade = round2(((patrimonioTotal - CAPITAL_INICIAL) / CAPITAL_INICIAL) * 100);
      const ts = admin.firestore.FieldValue.serverTimestamp();
      const uSnap = await db.collection('usuarios').doc(uid).get();
      const u = uSnap.exists ? uSnap.data() : {};

      const batch = db.batch();
      batch.set(
        db.collection('carteiras').doc(uid).collection('historico_valor').doc(hoje),
        {
          data: hoje,
          saldo_disponivel: saldoDisponivel,
          valor_investido: valorInvestido,
          patrimonio_total: patrimonioTotal,
          por_ativo: porAtivo,
          criado_em: ts,
        },
        { merge: true } // se o cron rodar 2x no mesmo dia, sobrescreve em vez de duplicar
      );
      batch.set(db.collection('carteiras').doc(uid),
        { saldo_investido: valorInvestido, patrimonio_total: patrimonioTotal }, { merge: true });
      batch.set(db.collection('usuarios').doc(uid),
        { patrimonio_total: patrimonioTotal, rentabilidade_pct: rentabilidade }, { merge: true });
      // Também cria/atualiza a vitrine pública (backfill de contas antigas)
      batch.set(db.collection('perfis_publicos').doc(uid), {
        uid,
        username: u.username || 'pombito',
        foto_perfil: u.foto_perfil || null,
        perfil_completo: u.perfil_completo === true,
        data_adesao: u.data_adesao || ts,
        patrimonio_total: patrimonioTotal,
        rentabilidade_pct: rentabilidade,
      }, { merge: true });
      await batch.commit();

      processadas++;
    } catch (e) {
      erros++;
      console.error(`[api/snapshot-diario] Falhou pro uid ${uid}:`, e.message);
    }
  }

  try {
    const carteirasSnap = await db.collection('carteiras').get();
    const docs = carteirasSnap.docs;

    // Em lotes de CONCORRENCIA — rápido o bastante pra não estourar o timeout
    // da função, sem martelar a brapi/CoinGecko.
    for (let i = 0; i < docs.length; i += CONCORRENCIA) {
      await Promise.all(docs.slice(i, i + CONCORRENCIA).map(processar));
    }

    res.status(200).json({ ok: true, data: hoje, carteiras_processadas: processadas, erros });
  } catch (e) {
    console.error('[api/snapshot-diario] Erro geral:', e.message);
    res.status(500).json({ error: 'Erro ao gerar snapshots.' });
  }
};
