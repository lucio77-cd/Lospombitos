// ============================================================
//  api/executar-ordem.js — Execução de ordem com preço validado
//  no servidor.
//
//  REGRA DE OURO: o preço de execução NUNCA vem do navegador.
//   - ações / FIIs / cripto: cotação real (api/_lib/precos.js)
//   - tesouro: catálogo do servidor (api/_lib/tesouro.js)
//   - limitada / stop: o preço enviado é só a CONDIÇÃO da ordem; ela só
//     executa se o preço real já satisfaz a condição, e executa ao
//     preço REAL. (Ainda não existe fila de ordens pendentes: se a
//     condição não é satisfeita agora, a ordem é recusada.)
//
//  Variáveis de ambiente (ver api/_lib/firebaseAdmin.js):
//    FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
//  Opcional: BRAPI_TOKEN
// ============================================================

const TIPOS_VALIDOS = ['acoes', 'fiis', 'cripto', 'tesouro', 'cdb', 'lci'];
const LADOS_VALIDOS = ['compra', 'venda'];
const ORDENS_VALIDAS = ['mercado', 'limitada', 'stop'];
const CAPITAL_INICIAL = 500000;

const RE_TICKER = {
  acoes: /^[A-Z0-9.\-^]{1,15}$/,
  fiis: /^[A-Z0-9.\-^]{1,15}$/,
  cripto: /^[A-Z0-9\-]{1,40}$/,
  tesouro: /^[A-Z0-9 .\-+]{1,40}$/,
};
const RE_ORDEM_ID = /^[A-Za-z0-9_-]{8,64}$/;

const round2 = (n) => Math.round(n * 100) / 100;
const round8 = (n) => Math.round(n * 1e8) / 1e8;

class ErroOrdem extends Error {}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Use POST.' });
    return;
  }

  let verificarToken, getDb, admin, obterPrecoReal, precoTesouro;
  try {
    ({ verificarToken, getDb, admin } = require('./_lib/firebaseAdmin'));
    ({ obterPrecoReal } = require('./_lib/precos'));
    ({ precoTesouro } = require('./_lib/tesouro'));
  } catch (e) {
    console.error('[api/executar-ordem] Falha ao carregar módulos:', e.message);
    res.status(500).json({ error: 'Erro interno ao carregar dependências.' });
    return;
  }

  let uid;
  try {
    uid = await verificarToken(req);
  } catch (e) {
    res.status(e.status || 401).json({ error: e.message });
    return;
  }

  const {
    ticker,
    tipo,
    lado,
    quantidade,
    tipo_ordem: tipoOrdem,
    preco_limite: precoLimiteClient, // só a CONDIÇÃO de limitada/stop
    ordem_id: ordemId,               // chave de idempotência (opcional)
  } = req.body || {};

  // ── Validação de entrada ──
  if (!ticker || typeof ticker !== 'string') {
    res.status(400).json({ error: 'Ticker inválido.' });
    return;
  }
  if (!TIPOS_VALIDOS.includes(tipo)) {
    res.status(400).json({ error: 'Tipo de ativo inválido.' });
    return;
  }
  if (tipo === 'cdb' || tipo === 'lci') {
    res.status(400).json({ error: 'Compra de CDB/LCI ainda não está disponível.' });
    return;
  }
  if (!LADOS_VALIDOS.includes(lado)) {
    res.status(400).json({ error: 'Lado da ordem inválido.' });
    return;
  }
  if (!ORDENS_VALIDAS.includes(tipoOrdem)) {
    res.status(400).json({ error: 'Tipo de ordem inválido.' });
    return;
  }
  if (ordemId !== undefined && (typeof ordemId !== 'string' || !RE_ORDEM_ID.test(ordemId))) {
    res.status(400).json({ error: 'Identificador da ordem inválido.' });
    return;
  }

  const tickerSalvo = ticker.toUpperCase().trim();
  if (!RE_TICKER[tipo].test(tickerSalvo)) {
    res.status(400).json({ error: 'Ticker inválido.' });
    return;
  }

  // Cripto aceita fração (8 casas); ações/FIIs/tesouro só inteiros.
  const qNum = Number(quantidade);
  const qtd = tipo === 'cripto' ? round8(qNum) : qNum;
  if (!Number.isFinite(qtd) || qtd <= 0 || qtd > 1_000_000 || (tipo !== 'cripto' && !Number.isInteger(qtd))) {
    res.status(400).json({ error: 'Quantidade inválida.' });
    return;
  }

  // ── Preço: SEMPRE do servidor ──
  let preco;
  let mercadoAberto = true;

  if (tipo === 'tesouro') {
    preco = precoTesouro(tickerSalvo);
    if (!preco) {
      res.status(400).json({ error: 'Título do Tesouro não encontrado.' });
      return;
    }
  } else {
    const real = await obterPrecoReal(tipo, tickerSalvo);
    if (!real) {
      res.status(502).json({ error: 'Não foi possível confirmar a cotação real no momento. Tente novamente.' });
      return;
    }
    preco = real.preco;
    mercadoAberto = real.mercado_aberto;

    if (tipoOrdem !== 'mercado') {
      const alvo = parseFloat(precoLimiteClient);
      if (!Number.isFinite(alvo) || alvo <= 0) {
        res.status(400).json({ error: 'Preço-alvo inválido.' });
        return;
      }
      let satisfeita;
      if (tipoOrdem === 'limitada') {
        satisfeita = lado === 'compra' ? preco <= alvo : preco >= alvo;
      } else { // stop
        satisfeita = lado === 'venda' ? preco <= alvo : preco >= alvo;
      }
      if (!satisfeita) {
        res.status(400).json({
          error: `Ordem não executável agora: preço atual R$ ${preco.toFixed(2)} não atinge a condição (${tipoOrdem} R$ ${alvo.toFixed(2)}).`,
        });
        return;
      }
    }
  }

  const total = round2(qtd * preco);
  if (!preco || preco <= 0 || !total || total <= 0) {
    res.status(400).json({ error: 'Valor da ordem inválido.' });
    return;
  }

  const db = getDb();
  const cRef = db.collection('carteiras').doc(uid);
  const uRef = db.collection('usuarios').doc(uid);
  const pubRef = db.collection('perfis_publicos').doc(uid);
  const ordemRef = ordemId
    ? db.collection('ordens').doc(`${uid}_${ordemId}`)
    : db.collection('ordens').doc();

  try {
    const resultado = await db.runTransaction(async (t) => {
      // Todas as leituras antes das escritas
      const [cSnap, uSnap, oSnap] = await Promise.all([t.get(cRef), t.get(uRef), t.get(ordemRef)]);

      // Idempotência: mesma ordem_id já processada → devolve o resultado anterior
      if (oSnap.exists && oSnap.data().uid === uid) {
        const o = oSnap.data();
        const c0 = cSnap.exists ? cSnap.data() : {};
        return {
          saldo: c0.saldo_disponivel ?? CAPITAL_INICIAL,
          patrimonio: c0.patrimonio_total ?? CAPITAL_INICIAL,
          preco: o.preco,
          status: o.status,
          fora_do_pregao: !!o.fora_do_pregao,
          duplicada: true,
        };
      }

      const c = cSnap.exists ? cSnap.data() : {};
      const u = uSnap.exists ? uSnap.data() : {};
      let saldo = c.saldo_disponivel ?? CAPITAL_INICIAL;
      const posicoes = [...(c.posicoes || [])];
      const agora = new Date().toISOString();

      if (lado === 'compra') {
        if (total > saldo) throw new ErroOrdem('Saldo insuficiente.');
        saldo = round2(saldo - total);
        const idx = posicoes.findIndex((p) => p.ticker === tickerSalvo);
        if (idx >= 0) {
          const qtdAnt = posicoes[idx].quantidade;
          const totAnt = qtdAnt * posicoes[idx].preco_medio;
          const novaQtd = tipo === 'cripto' ? round8(qtdAnt + qtd) : qtdAnt + qtd;
          posicoes[idx] = {
            ...posicoes[idx],
            quantidade: novaQtd,
            preco_medio: (totAnt + total) / novaQtd,
            ultima_atualizacao: agora,
          };
        } else {
          posicoes.push({
            ticker: tickerSalvo,
            tipo,
            quantidade: qtd,
            preco_medio: preco,
            data_compra: agora,
            ultima_atualizacao: agora,
          });
        }
      } else {
        const idx = posicoes.findIndex((p) => p.ticker === tickerSalvo);
        if (idx < 0) throw new ErroOrdem('Ativo não encontrado na carteira.');
        if (posicoes[idx].quantidade + 1e-9 < qtd) throw new ErroOrdem('Quantidade insuficiente.');
        saldo = round2(saldo + total);
        const restante = tipo === 'cripto'
          ? round8(posicoes[idx].quantidade - qtd)
          : posicoes[idx].quantidade - qtd;
        if (restante <= (tipo === 'cripto' ? 1e-8 : 0)) posicoes.splice(idx, 1);
        else posicoes[idx] = { ...posicoes[idx], quantidade: restante, ultima_atualizacao: agora };
      }

      // Obs.: patrimônio aqui usa o CUSTO das posições. O valor de mercado
      // é recalculado e gravado diariamente por api/snapshot-diario.js.
      const investido = round2(posicoes.reduce((a, p) => a + p.quantidade * p.preco_medio, 0));
      const patrimonio = round2(saldo + investido);
      const rentabilidade = round2(((patrimonio - CAPITAL_INICIAL) / CAPITAL_INICIAL) * 100);
      const foraDoPregao = !mercadoAberto;
      const status = 'executada';
      const ts = admin.firestore.FieldValue.serverTimestamp();

      t.set(cRef, {
        uid,
        saldo_disponivel: saldo,
        saldo_investido: investido,
        patrimonio_total: patrimonio,
        posicoes,
        ultima_atualizacao: ts,
      }, { merge: true });

      t.set(ordemRef, {
        uid,
        ticker: tickerSalvo,
        tipo,
        lado,
        quantidade: qtd,
        preco,
        total,
        tipo_ordem: tipoOrdem,
        status,
        fora_do_pregao: foraDoPregao,
        data: ts,
      });

      t.set(db.collection('posts').doc(), {
        uid,
        username: u.username || 'pombito',
        foto_perfil: u.foto_perfil || null,
        tipo: 'trade',
        tipo_ativo: tipo,
        ticker: tickerSalvo,
        lado,
        quantidade: qtd,
        preco,
        total,
        auto: true,
        likes: 0,
        curtido_por: [],
        data_post: ts,
      });

      t.set(uRef, {
        saldo_disponivel: saldo,
        patrimonio_total: patrimonio,
        rentabilidade_pct: rentabilidade,
      }, { merge: true });

      // Vitrine pública (único lugar onde outros membros leem o patrimônio)
      t.set(pubRef, {
        uid,
        username: u.username || 'pombito',
        foto_perfil: u.foto_perfil || null,
        perfil_completo: u.perfil_completo === true,
        data_adesao: u.data_adesao || ts,
        patrimonio_total: patrimonio,
        rentabilidade_pct: rentabilidade,
      }, { merge: true });

      return { saldo, patrimonio, preco, status, fora_do_pregao: foraDoPregao };
    });

    res.status(200).json({ ok: true, ...resultado });
  } catch (e) {
    if (e instanceof ErroOrdem) {
      res.status(400).json({ error: e.message });
      return;
    }
    console.error('[api/executar-ordem]', uid, tickerSalvo, e);
    res.status(500).json({ error: 'Erro ao executar a ordem. Tente novamente.' });
  }
};
