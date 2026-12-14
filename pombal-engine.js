/* ═══════════════════════════════════════════════════════════════
   Pombal Feliz — motor do jogo (sem DOM; roda no navegador e no Node)
   Tudo é determinístico por (seed, dia): dá pra simular horas offline.
   Moedas do jogo NÃO têm valor real. Jogo educativo.
═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  const CFG = {
    DIA_MS: 3 * 60 * 1000,      // 1 dia de jogo = 3 min reais
    MAX_DIAS_OFFLINE: 80,       // no máx. ~4h reais de progresso acumulado
    MOEDAS_INICIAIS: 120,
    TOTAL_CANTEIROS: 9,
    CANTEIROS_INICIAIS: 4,
    FERRUGEM_DIA: 0.01,         // inflação: moedas soltas perdem 1%/dia (a partir do dia 4)
    CELEIRO_DIA: 0.005,         // reserva rende 0,5%/dia (Tesouro Selic, liquidez diária)
    FERRUGEM_A_PARTIR: 4,
    EVENTOS_A_PARTIR: 3,
  };

  const TIPOS = {
    trigo:   { nome: 'Trigo',   custo: 20, dias: 3, real: 'Renda fixa (Tesouro Selic, CDB)',
               desc: 'Cresce em 3 dias e rende +15%. Quase sem risco.' },
    pomar:   { nome: 'Pomar',   custo: 50, dias: 5, real: 'Ações',
               desc: 'Demora 5 dias, dá frutos de tempos em tempos e o valor da árvore sobe e desce.' },
    abobora: { nome: 'Abóbora', custo: 30, dias: 4, real: 'Cripto / aposta de alto risco',
               desc: 'Em 4 dias pode render muito… ou estragar tudo.' },
  };

  const TITULOS = ['Semente', 'Broto', 'Pombo Plantador', 'Fazendeiro', 'Investidor Paciente', 'Mestre do Pombal'];
  const nivelDeXp = xp => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 20));
  const tituloDeNivel = n => TITULOS[Math.min(TITULOS.length - 1, n - 1)];

  const CONQUISTAS = {
    primeira_colheita: { ico: '🌾', nome: 'Primeira colheita',    desc: 'Colha sua primeira planta.' },
    primeiro_fruto:    { ico: '🍎', nome: 'Primeiro fruto',       desc: 'Colha frutos de um pomar (dividendos).' },
    replantou:         { ico: '🔁', nome: 'Juros compostos',      desc: 'Colha e replante para a fazenda crescer.' },
    celeiro:           { ico: '🏚️', nome: 'Celeiro guardado',     desc: 'Tenha 60 moedas no celeiro.' },
    diversificado:     { ico: '🌈', nome: 'Fazenda diversificada', desc: 'Tenha trigo, pomar e abóbora ao mesmo tempo.' },
    geada:             { ico: '❄️', nome: 'Sobreviveu à geada',    desc: 'Passe por uma geada sem vender no susto.' },
    imprevisto:        { ico: '🛡️', nome: 'Preparado',             desc: 'Pague um imprevisto com o celeiro.' },
    rico:              { ico: '👑', nome: 'Patrimônio 300',       desc: 'Chegue a 300 moedas de patrimônio.' },
  };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const r2 = n => Math.round(n * 100) / 100;

  function novoJogo(agora) {
    return {
      v: 1,
      seed: Math.floor(Math.random() * 2 ** 31),
      moedas: CFG.MOEDAS_INICIAIS,
      celeiro: 0,
      dia: 1,
      ultimo: agora || Date.now(),
      xp: 0,
      desbloq: CFG.CANTEIROS_INICIAIS,
      plots: Array(CFG.TOTAL_CANTEIROS).fill(null),
      vistas: {},
      conq: {},
      stats: { colheitas: 0, frutos: 0, geadas: 0, pragas: 0, imprevistos: 0, forcadas: 0 },
    };
  }

  function patrimonio(S) {
    return r2(S.moedas + S.celeiro + S.plots.reduce((t, p) => t + (p ? p.val : 0), 0));
  }

  function ganharXp(S, n) { S.xp += n; }

  function darConquista(S, id, out) {
    if (S.conq[id]) return;
    S.conq[id] = S.dia;
    ganharXp(S, 25);
    out.push({ tipo: 'conquista', id });
  }

  function checarConquistas(S, out) {
    if (S.celeiro >= 60) darConquista(S, 'celeiro', out);
    const tipos = new Set(S.plots.filter(Boolean).map(p => p.t));
    if (tipos.size === 3) darConquista(S, 'diversificado', out);
    if (patrimonio(S) >= 300) darConquista(S, 'rico', out);
  }

  /* ── Ações do jogador ─────────────────────────────────────── */
  function plantar(S, i, tipo) {
    const T = TIPOS[tipo];
    const out = [];
    if (!T || i >= S.desbloq || S.plots[i]) return { ok: false, msg: 'Canteiro indisponível.' };
    if (S.moedas < T.custo) return { ok: false, msg: 'Moedas insuficientes.' };
    S.moedas = r2(S.moedas - T.custo);
    S.plots[i] = { t: tipo, d0: S.dia, inv: T.custo, val: T.custo, pronto: false, estragou: false, frutas: 0, ultFruta: S.dia };
    ganharXp(S, 5);
    out.push({ tipo: 'plantou', t: tipo });
    checarConquistas(S, out);
    return { ok: true, eventos: out };
  }

  function colherFrutos(S, i) {
    const p = S.plots[i], out = [];
    if (!p || p.t !== 'pomar' || p.frutas <= 0) return { ok: false };
    const v = r2(p.frutas);
    S.moedas = r2(S.moedas + v); p.frutas = 0;
    S.stats.frutos++; ganharXp(S, 4);
    darConquista(S, 'primeiro_fruto', out);
    out.push({ tipo: 'frutos', v });
    return { ok: true, v, eventos: out };
  }

  // colher planta pronta (trigo/abóbora) — replantar=true usa o mesmo tipo de novo
  function colher(S, i, replantar) {
    const p = S.plots[i], out = [];
    if (!p || p.t === 'pomar' || !p.pronto) return { ok: false };
    const v = r2(p.val), tipo = p.t, estragou = p.estragou, inv = p.inv;
    S.moedas = r2(S.moedas + v);
    S.plots[i] = null;
    S.stats.colheitas++; ganharXp(S, 10);
    darConquista(S, 'primeira_colheita', out);
    out.push({ tipo: 'colheu', t: tipo, v, inv, estragou });
    if (replantar) {
      const r = plantar(S, i, tipo);
      if (r.ok) { darConquista(S, 'replantou', out); out.push({ tipo: 'replantou', t: tipo }); }
    }
    checarConquistas(S, out);
    return { ok: true, v, eventos: out };
  }

  function venderPomar(S, i) {
    const p = S.plots[i], out = [];
    if (!p || p.t !== 'pomar') return { ok: false };
    const v = r2(p.val + p.frutas), dias = S.dia - p.d0, inv = p.inv;
    S.moedas = r2(S.moedas + v);
    S.plots[i] = null; ganharXp(S, 3);
    out.push({ tipo: 'vendeu', t: 'pomar', v, dias, inv });
    return { ok: true, v, eventos: out };
  }

  function custoDesbloqueio(S) { return 30 * (S.desbloq - CFG.CANTEIROS_INICIAIS + 1); }
  function desbloquear(S) {
    const c = custoDesbloqueio(S);
    if (S.desbloq >= CFG.TOTAL_CANTEIROS) return { ok: false, msg: 'Fazenda completa!' };
    if (S.moedas < c) return { ok: false, msg: 'Moedas insuficientes.' };
    S.moedas = r2(S.moedas - c); S.desbloq++; ganharXp(S, 8);
    return { ok: true, custo: c, eventos: [{ tipo: 'desbloqueou' }] };
  }

  function guardarCeleiro(S, v) {
    v = Math.min(r2(v), S.moedas);
    if (v <= 0) return { ok: false };
    S.moedas = r2(S.moedas - v); S.celeiro = r2(S.celeiro + v);
    const out = []; checarConquistas(S, out);
    return { ok: true, v, eventos: [{ tipo: 'celeiro_guardou', v }, ...out] };
  }
  function retirarCeleiro(S, v) {
    v = Math.min(r2(v), S.celeiro);
    if (v <= 0) return { ok: false };
    S.celeiro = r2(S.celeiro - v); S.moedas = r2(S.moedas + v);
    return { ok: true, v, eventos: [] };
  }

  /* ── Passagem do tempo ────────────────────────────────────── */
  function processarDia(S) {
    const out = [];
    S.dia++;
    const rng = mulberry32((S.seed ^ Math.imul(S.dia, 2654435761)) >>> 0);

    // Inflação (ferrugem) nas moedas soltas e rendimento do celeiro
    if (S.dia >= CFG.FERRUGEM_A_PARTIR && S.moedas > 0) {
      const perda = r2(S.moedas * CFG.FERRUGEM_DIA);
      if (perda > 0) { S.moedas = r2(S.moedas - perda); out.push({ tipo: 'ferrugem', v: perda }); }
    }
    if (S.celeiro > 0) S.celeiro = r2(S.celeiro * (1 + CFG.CELEIRO_DIA));

    // Mercado do dia (afeta os pomares): média ligeiramente positiva
    let m = 1 + (rng() - 0.25) * 0.10;

    // Eventos
    const r = rng();
    let evento = null;
    if (S.dia >= CFG.EVENTOS_A_PARTIR) {
      if (r < 0.04) evento = 'geada';
      else if (r < 0.08) evento = 'praga';
      else if (r < 0.12) evento = 'imprevisto';
      else if (r < 0.22) evento = 'chuva';
    }
    if (evento === 'chuva') m *= 1.05;
    if (evento === 'geada') m *= 0.88;

    // Crescimento
    S.plots.forEach((p, i) => {
      if (!p) return;
      const T = TIPOS[p.t], idade = S.dia - p.d0;
      if (p.t === 'pomar') {
        p.val = r2(p.val * m);
        if (idade >= T.dias) {
          if (!p.pronto) { p.pronto = true; out.push({ tipo: 'amadureceu', t: p.t, i }); }
          if (S.dia - p.ultFruta >= 4) { p.frutas = r2(p.frutas + p.val * 0.05); p.ultFruta = S.dia; out.push({ tipo: 'fruto', i }); }
        }
      } else if (!p.pronto && idade >= T.dias) {
        p.pronto = true;
        if (p.t === 'trigo') {
          p.val = r2(p.inv * 1.15);
        } else {
          const x = rng();
          if (x < 0.40) { p.val = r2(p.inv * 0.1); p.estragou = true; }
          else if (x < 0.85) p.val = r2(p.inv * 1.4);
          else p.val = r2(p.inv * 2.5);
        }
        out.push({ tipo: 'amadureceu', t: p.t, i, estragou: p.estragou });
      }
    });

    if (evento === 'geada') {
      S.stats.geadas++;
      out.push({ tipo: 'geada', temPomar: S.plots.some(p => p && p.t === 'pomar') });
    } else if (evento === 'chuva') {
      out.push({ tipo: 'chuva' });
    } else if (evento === 'praga') {
      S.stats.pragas++;
      let maior = -1, idx = -1;
      S.plots.forEach((p, i) => { if (p && p.val > maior) { maior = p.val; idx = i; } });
      if (idx >= 0) {
        const p = S.plots[idx], perda = r2(p.val * 0.35), total = patrimonio(S);
        p.val = r2(p.val - perda);
        out.push({ tipo: 'praga', i: idx, perda, concentrado: perda > total * 0.12 });
      }
    } else if (evento === 'imprevisto') {
      S.stats.imprevistos++;
      const custo = Math.max(15, Math.round(patrimonio(S) * 0.08));
      let falta = custo, doCeleiro = 0, forcada = false;
      const usaC = Math.min(S.celeiro, falta); S.celeiro = r2(S.celeiro - usaC); falta = r2(falta - usaC); doCeleiro = usaC;
      const usaM = Math.min(S.moedas, falta); S.moedas = r2(S.moedas - usaM); falta = r2(falta - usaM);
      let perdaVenda = 0;
      if (falta > 0) {
        // Venda forçada: as plantas são vendidas com 30% de desconto até cobrir a conta
        forcada = true; S.stats.forcadas++;
        const ordem = S.plots.map((p, i) => ({ p, i })).filter(x => x.p).sort((a, b) => a.p.val - b.p.val);
        for (const { p, i } of ordem) {
          if (falta <= 0) break;
          const bruto = r2(p.val + p.frutas), liquido = r2(bruto * 0.7);
          perdaVenda = r2(perdaVenda + (bruto - liquido));
          S.plots[i] = null;
          const usa = Math.min(liquido, falta); falta = r2(falta - usa); S.moedas = r2(S.moedas + (liquido - usa));
        }
        falta = Math.max(0, falta); // o que sobrar a fazenda "perdoa"
      }
      if (!forcada && doCeleiro >= custo) darConquista(S, 'imprevisto', out);
      out.push({ tipo: 'imprevisto', custo, doCeleiro, forcada, perdaVenda });
    }

    // Ajuda dos vizinhos se zerou tudo (o jogo nunca trava)
    if (S.moedas < 20 && S.celeiro < 1 && !S.plots.some(Boolean)) {
      S.moedas = r2(S.moedas + 40);
      out.push({ tipo: 'vizinhos', v: 40 });
    }

    checarConquistas(S, out);
    return out;
  }

  // Avança o relógio: processa os dias inteiros decorridos (limitado) e devolve eventos
  function avancar(S, agora) {
    agora = agora || Date.now();
    const out = [];
    let dias = Math.floor((agora - S.ultimo) / CFG.DIA_MS);
    if (dias < 0) { S.ultimo = agora; return out; } // relógio voltou
    const cortado = dias > CFG.MAX_DIAS_OFFLINE;
    if (cortado) dias = CFG.MAX_DIAS_OFFLINE;
    for (let k = 0; k < dias; k++) out.push(...processarDia(S));
    S.ultimo = cortado ? agora : S.ultimo + dias * CFG.DIA_MS;
    out.dias = dias; out.cortado = cortado;
    return out;
  }

  function passarDia(S, agora) { // botão "passar o dia"
    const out = processarDia(S);
    S.ultimo = agora || Date.now();
    return out;
  }

  function estagio(p, dia) { // 1 broto · 2 crescendo · 3 pronto
    if (p.pronto) return 3;
    const T = TIPOS[p.t], f = (dia - p.d0) / T.dias;
    return f < 0.5 ? 1 : 2;
  }

  const API = { CFG, TIPOS, TITULOS, CONQUISTAS, novoJogo, patrimonio, plantar, colher, colherFrutos, venderPomar,
    desbloquear, custoDesbloqueio, guardarCeleiro, retirarCeleiro, processarDia, avancar, passarDia, estagio,
    nivelDeXp, tituloDeNivel };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.PombalEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
