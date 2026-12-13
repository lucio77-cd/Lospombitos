// ============================================================
//  api/_lib/tesouro.js — Catálogo de títulos do Tesouro no servidor
//
//  Espelha MercadoAPI.buscarTesouroDireto() (mercado-api.js). O preço
//  de uma ordem de Tesouro vem DAQUI, nunca do que o navegador manda —
//  senão dava pra comprar barato e vender caro com o preço forjado.
//  Se mudar a lista no client, mude aqui também.
// ============================================================

const CATALOGO = [
  { nome: 'Tesouro Selic 2027',     preco: 13879.44 },
  { nome: 'Tesouro Selic 2029',     preco: 12456.78 },
  { nome: 'Tesouro IPCA+ 2029',     preco: 3456.89 },
  { nome: 'Tesouro IPCA+ 2035',     preco: 2987.34 },
  { nome: 'Tesouro IPCA+ 2045',     preco: 1876.23 },
  { nome: 'Tesouro Prefixado 2027', preco: 756.89 },
  { nome: 'Tesouro Prefixado 2031', preco: 534.67 },
];

/** @returns {number|null} preço do título, ou null se não existir no catálogo */
function precoTesouro(ticker) {
  const t = String(ticker || '').trim().toUpperCase();
  const item = CATALOGO.find((c) => c.nome.toUpperCase() === t);
  return item ? item.preco : null;
}

module.exports = { precoTesouro, CATALOGO };
