/* ═══════════════════════════════════════════════════════════════
   Pombal Feliz — cena isométrica (SVG desenhado em código, arte própria)
   estatica(): cenário que não muda (floresta, prado, moinho, pombal…)
   plots(): os 9 canteiros, redesenhados a cada mudança de estado.
   Coordenadas em viewBox 360 × 640.
═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  const W = 360, H = 640;
  const CX0 = 180, CY0 = 306;       // centro do canteiro (0,0)
  const HW = 48, HH = 24;           // meia-largura / meia-altura do ladrilho isométrico

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const centro = i => {
    const r = Math.floor(i / 3), c = i % 3;
    return { x: CX0 + (c - r) * HW, y: CY0 + (c + r) * HH, ordem: r + c };
  };

  /* ── Árvores ── */
  function arvore(x, y, s, tipo) {
    if (tipo === 0) { // pinheiro
      return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-2.5" y="-6" width="5" height="10" fill="#7a4c30"/><path d="M0-44 L13-18 H-13Z" fill="#2f7a4a"/><path d="M0-34 L16-8 H-16Z" fill="#368a52"/><path d="M0-22 L19 0 H-19Z" fill="#3f9a5a"/></g>`;
    }
    const c1 = tipo === 1 ? '#4fae55' : '#5cbd5f', c2 = tipo === 1 ? '#3f9a4a' : '#49a853';
    return `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="3" rx="16" ry="5" fill="#000" opacity=".12"/><rect x="-3" y="-16" width="6" height="19" rx="2" fill="#7a4c30"/><circle cx="0" cy="-30" r="18" fill="${c2}"/><circle cx="-11" cy="-22" r="12" fill="${c1}"/><circle cx="11" cy="-23" r="12" fill="${c1}"/><circle cx="-4" cy="-36" r="9" fill="#6fcf6a" opacity=".55"/></g>`;
  }
  function macieira(x, y, s) {
    return `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="3" rx="16" ry="5" fill="#000" opacity=".12"/><rect x="-3" y="-16" width="6" height="19" rx="2" fill="#7a4c30"/><circle cx="0" cy="-30" r="19" fill="#49a853"/><circle cx="-12" cy="-21" r="12" fill="#5cbd5f"/><circle cx="12" cy="-22" r="12" fill="#5cbd5f"/><g fill="#e5483f"><circle cx="-9" cy="-26" r="3.2"/><circle cx="8" cy="-34" r="3.2"/><circle cx="12" cy="-20" r="3.2"/><circle cx="-14" cy="-15" r="3.2"/><circle cx="0" cy="-22" r="3.2"/></g></g>`;
  }

  function floresta() {
    const R = rng(20261214), lista = [];
    for (let k = 0; k < 120 && lista.length < 62; k++) {
      const x = R() * (W + 40) - 20, y = 96 + R() * (H - 90);
      // fora do prado (losango) para a floresta ficar na borda
      if (Math.abs(x - 180) / 168 + Math.abs(y - 356) / 205 < 1.02) continue;
      lista.push({ x, y, s: 0.8 + R() * 0.55, t: Math.floor(R() * 3) });
    }
    lista.sort((a, b) => a.y - b.y);
    return lista.map(a => arvore(a.x.toFixed(1), a.y.toFixed(1), a.s.toFixed(2), a.t)).join('');
  }

  function flores() {
    const R = rng(77), cores = ['#ff9aa8', '#ffe27a', '#ffffff', '#c9a6f0'];
    let s = '';
    for (let k = 0; k < 220 && s.length < 3200; k++) {
      const x = 30 + R() * 300, y = 170 + R() * 370;
      if (Math.abs(x - 180) / 150 + Math.abs(y - 356) / 190 > 0.92) continue;           // dentro do prado
      if (Math.abs(x - 180) / 168 + Math.abs(y - 354) / 100 < 1) continue;              // fora do canteiro
      s += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="2.2" fill="${cores[k % 4]}"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r=".9" fill="#f2c94c"/>`;
    }
    return s;
  }

  function cerca() {
    // duas bordas de trás do canteiro (esq→topo→dir), levemente para fora
    const pts = [[22, 350], [180, 269], [338, 350]];
    let s = '', postes = '';
    for (let e = 0; e < 2; e++) {
      const [x1, y1] = pts[e], [x2, y2] = pts[e + 1];
      s += `<path d="M${x1} ${y1 - 7}L${x2} ${y2 - 7}M${x1} ${y1 - 14}L${x2} ${y2 - 14}" stroke="#f3ead9" stroke-width="3" stroke-linecap="round" fill="none"/>`;
      for (let k = 0; k <= 8; k++) {
        const x = x1 + (x2 - x1) * k / 8, y = y1 + (y2 - y1) * k / 8;
        postes += `<rect x="${(x - 2.2).toFixed(1)}" y="${(y - 20).toFixed(1)}" width="4.4" height="21" rx="1.6" fill="#e8dcc4" stroke="#cdbf9f" stroke-width=".8"/>`;
      }
    }
    return s + postes;
  }

  function moinho() { // = Celeiro (toque para abrir)
    return `<g data-acao="celeiro" role="button" aria-label="Celeiro" class="toque" transform="translate(74 300)">
      <ellipse cx="0" cy="2" rx="26" ry="8" fill="#000" opacity=".15"/>
      <path d="M-19 0 L19 0 L13 -56 L-13 -56Z" fill="#f4f0fa" stroke="#d4c5ec" stroke-width="1.5"/>
      <path d="M6 0 L19 0 L13 -56 L4 -56Z" fill="#e3d9f5" opacity=".8"/>
      <path d="M-6 0 V-14 a6 6 0 0 1 12 0 V0Z" fill="#8d5a36"/>
      <circle cx="0" cy="-32" r="5" fill="#cfe9ff" stroke="#b9a6dc" stroke-width="1.5"/>
      <path d="M-17 -56 H17 L0 -80Z" fill="#5b2a99"/><path d="M0 -80 L17 -56 H5Z" fill="#3d1a70"/>
      <g transform="translate(0 -62) scale(.82)"><g class="pas">
        <g fill="#fff" stroke="#b9a6dc" stroke-width="1.4">
          <rect x="-3" y="-40" width="6" height="38" rx="1.5"/><rect x="2" y="-3" width="38" height="6" rx="1.5"/>
          <rect x="-3" y="2" width="6" height="38" rx="1.5"/><rect x="-40" y="-3" width="38" height="6" rx="1.5"/>
        </g></g><circle r="4.5" fill="#c9962e"/></g>
      <g transform="translate(0 14)"><rect x="-27" y="-8" width="54" height="17" rx="8.5" fill="#170f28" opacity=".78"/><text id="tag-celeiro" x="0" y="4" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">🏚️ 0</text></g>
    </g>`;
  }

  function pombal() { // = Pombo Sábio (toque para uma dica)
    return `<g data-acao="sabio" role="button" aria-label="Pombo Sábio" class="toque" transform="translate(292 304)">
      <ellipse cx="0" cy="2" rx="22" ry="7" fill="#000" opacity=".15"/>
      <rect x="-5" y="-26" width="10" height="28" fill="#8d5a36"/>
      <rect x="-19" y="-52" width="38" height="30" rx="3" fill="#d9a066" stroke="#b97f48" stroke-width="1.5"/>
      <path d="M-24 -50 L0 -72 L24 -50Z" fill="#5b2a99"/><path d="M0 -72 L24 -50 H7Z" fill="#3d1a70"/>
      <ellipse cx="0" cy="-37" rx="6" ry="7" fill="#3a2418"/>
      <path d="M-14 -24 H14" stroke="#b97f48" stroke-width="2.5"/>
      <g transform="translate(0 -76)"><g class="bob">
        <ellipse cx="0" cy="0" rx="9" ry="7" fill="#fff" stroke="#5b2a99" stroke-width="1.6"/>
        <circle cx="-5" cy="-6" r="5" fill="#fff" stroke="#5b2a99" stroke-width="1.6"/><path d="M-10-6 l-5 2 l5 2z" fill="#f2a23a"/>
        <circle cx="-5.5" cy="-6.5" r="1.1" fill="#170f28"/><path d="M1 -1 Q9 -1 11 4 Q5 5 0 3Z" fill="#c8b0ea"/>
      </g></g>
      <g transform="translate(0 14)"><rect x="-19" y="-8" width="38" height="17" rx="8.5" fill="#170f28" opacity=".78"/><text x="0" y="4" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">🕊️ Dica</text></g>
    </g>`;
  }

  function vaca(x, y) {
    return `<g transform="translate(${x} ${y})"><g class="bob2"><ellipse cx="0" cy="12" rx="22" ry="5" fill="#000" opacity=".13"/>
      <g fill="#fff" stroke="#d6cfe4" stroke-width="1"><rect x="-15" y="2" width="5" height="11" rx="2"/><rect x="-5" y="3" width="5" height="10" rx="2"/><rect x="6" y="2" width="5" height="11" rx="2"/><rect x="14" y="3" width="5" height="10" rx="2"/>
      <ellipse cx="0" cy="-3" rx="22" ry="12"/></g>
      <g fill="#3a2f45"><ellipse cx="-8" cy="-6" rx="6" ry="4.5"/><ellipse cx="9" cy="0" rx="5" ry="4"/></g>
      <path d="M21 -4 Q27 -1 25 7" stroke="#d6cfe4" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <circle cx="-22" cy="-8" r="9" fill="#fff" stroke="#d6cfe4" stroke-width="1"/>
      <ellipse cx="-27" cy="-5" rx="5.5" ry="4" fill="#ffb8c4"/><circle cx="-28.5" cy="-5.5" r=".9" fill="#3a2f45"/><circle cx="-25.5" cy="-5.5" r=".9" fill="#3a2f45"/>
      <circle cx="-22" cy="-11" r="1.4" fill="#3a2f45"/><circle cx="-17" cy="-11" r="1.4" fill="#3a2f45"/>
      <path d="M-26 -16 l-2 -5 M-18 -16 l1 -5" stroke="#e8dcc4" stroke-width="2.4" stroke-linecap="round"/></g></g>`;
  }

  function colmeia(x, y) {
    return `<g transform="translate(${x} ${y})"><ellipse cx="0" cy="3" rx="13" ry="4" fill="#000" opacity=".13"/><rect x="-10" y="-2" width="20" height="5" rx="1.5" fill="#8d5a36"/>
      <ellipse cx="0" cy="-8" rx="11" ry="7" fill="#f2c94c"/><ellipse cx="0" cy="-16" rx="9" ry="6" fill="#f7d86a"/><ellipse cx="0" cy="-23" rx="6.5" ry="5" fill="#f2c94c"/>
      <path d="M-10 -8 Q0 -4 10 -8M-8.5 -16 Q0 -12 8.5 -16" stroke="#b9892a" stroke-width="1.6" fill="none"/><ellipse cx="0" cy="-5" rx="3" ry="2.4" fill="#5b3a1e"/></g>`;
  }

  function lago(x, y) {
    return `<g transform="translate(${x} ${y})"><ellipse cx="0" cy="0" rx="34" ry="15" fill="#7fb9dd"/><ellipse cx="0" cy="-1" rx="30" ry="12" fill="#9bd0ee"/><path d="M-14 -3 Q-8 -6 -2 -3M6 2 Q11 0 16 2" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>
      <g fill="#6cc27a"><ellipse cx="14" cy="-3" rx="5" ry="2.4"/></g><g stroke="#5fb36b" stroke-width="2" stroke-linecap="round"><path d="M-30 4 V-6M-27 5 V-3M32 3V-7"/></g></g>`;
  }

  function feno(x, y) {
    return `<g transform="translate(${x} ${y})"><ellipse cx="0" cy="3" rx="16" ry="5" fill="#000" opacity=".12"/><path d="M-14 2 Q-14 -18 0 -20 Q14 -18 14 2Z" fill="#e8c14f"/><path d="M-9 0 Q-8 -12 0 -15M2 -15 Q9 -10 10 0" stroke="#c9a038" stroke-width="1.4" fill="none"/></g>`;
  }

  function nuvens() {
    return `<g class="nuvem n1" fill="#fff" opacity=".9"><ellipse cx="60" cy="40" rx="26" ry="9"/><ellipse cx="78" cy="34" rx="17" ry="9"/><ellipse cx="44" cy="35" rx="14" ry="7"/></g>
            <g class="nuvem n2" fill="#fff" opacity=".8"><ellipse cx="250" cy="66" rx="22" ry="8"/><ellipse cx="266" cy="60" rx="14" ry="8"/></g>`;
  }

  let cacheEstatica = null;
  function estatica() {
    if (cacheEstatica) return cacheEstatica;
    cacheEstatica = `
    <defs>
      <linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cdb8f0"/><stop offset="1" stop-color="#eaf5ff"/></linearGradient>
      <radialGradient id="prado" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#b9ea8a"/><stop offset="1" stop-color="#8fd065"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#5aa94c"/>
    <rect width="${W}" height="130" fill="url(#ceu)"/>
    ${nuvens()}
    <ellipse cx="60" cy="128" rx="150" ry="46" fill="#86c274"/><ellipse cx="300" cy="132" rx="150" ry="50" fill="#74b564"/>
    <rect y="120" width="${W}" height="${H - 120}" fill="#5aa94c"/>
    <path d="M165 ${H} Q172 590 180 540 L196 540 Q200 590 214 ${H}Z" fill="#e3cd9c"/>
    <path d="M180 150 L346 332 L180 560 L14 332Z" fill="url(#prado)" stroke="#7fcb59" stroke-width="10" stroke-linejoin="round"/>
    ${floresta()}
    ${flores()}
    ${lago(284, 506)}
    ${feno(62, 508)}
    ${macieira(38, 410, 0.95)}
    ${vaca(66, 452)}
    ${colmeia(300, 440)}
    ${cerca()}
    ${moinho()}
    ${pombal()}`;
    return cacheEstatica;
  }

  /* ── Canteiros ── */
  function plots(S, E, spriteFn, rotuloFn) {
    const ordem = Array.from({ length: E.CFG.TOTAL_CANTEIROS }, (_, i) => i).sort((a, b) => centro(a).ordem - centro(b).ordem || a - b);
    let s = '', rot = '';
    for (const i of ordem) {
      const { x, y } = centro(i), p = S.plots[i];
      const topo = `${x},${y - 21} ${x + 44},${y} ${x},${y + 21} ${x - 44},${y}`;
      if (i >= S.desbloq) {
        const prox = i === S.desbloq;
        s += `<g data-i="${i}" role="button" aria-label="Canteiro bloqueado" class="toque">
          <polygon points="${x},${y - 20} ${x + 42},${y} ${x},${y + 20} ${x - 42},${y}" fill="#a9de7e" stroke="#6fb54c" stroke-width="2" stroke-dasharray="5 4"/>
          <text x="${x}" y="${y + 2}" text-anchor="middle" font-size="17">🔒</text>
          ${prox ? `<g transform="translate(${x} ${y + 34})"><rect x="-22" y="-8" width="44" height="16" rx="8" fill="#fff" opacity=".92"/><text y="4" text-anchor="middle" font-size="9.5" font-weight="700" fill="#5b2a99">${E.custoDesbloqueio(S)} 🪙</text></g>` : ''}</g>`;
        continue;
      }
      const pronto = p && ((p.pronto && p.t !== 'pomar') || p.frutas > 0);
      s += `<g data-i="${i}" role="button" aria-label="Canteiro ${i + 1}" class="toque">
        <polygon points="${x - 44},${y} ${x},${y + 21} ${x},${y + 28} ${x - 44},${y + 7}" fill="#85573a"/>
        <polygon points="${x},${y + 21} ${x + 44},${y} ${x + 44},${y + 7} ${x},${y + 28}" fill="#6e442b"/>
        <polygon points="${topo}" fill="${p && p.estragou ? '#8a7766' : '#a87250'}"/>`;
      for (const v of [0.25, 0.5, 0.75]) {
        const ax = x + (0.08 * 46) + v * -46, ay = y - 22 + 0.08 * 22 + v * 22;
        const bx = x + (0.92 * 46) + v * -46, by = y - 22 + 0.92 * 22 + v * 22;
        s += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#8a5a3b" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>`;
      }
      if (p) {
        s += `<g transform="translate(${x - 38} ${y - 68}) scale(.76)"><g class="${pronto ? 'pula' : ''}">${spriteFn(p)}</g></g>`;
        if (p.frutas > 0) rot += `<text x="${x + 22}" y="${y - 38}" font-size="15" class="pula2">🍎</text>`;
        const txt = rotuloFn(p), w = Math.max(30, txt.length * 5.6 + 14);
        rot += `<g transform="translate(${x} ${y + 36})"><rect x="${-w / 2}" y="-8" width="${w}" height="16" rx="8" fill="${pronto ? '#c9962e' : '#fff'}" opacity=".95"/><text y="4" text-anchor="middle" font-size="9.5" font-weight="700" fill="${pronto ? '#fff' : '#170f28'}">${txt}</text></g>`;
      } else {
        s += `<g opacity=".85"><circle cx="${x}" cy="${y - 2}" r="9" fill="#fff"/><path d="M${x - 4.5} ${y - 2} H${x + 4.5} M${x} ${y - 6.5} V${y + 2.5}" stroke="#5b2a99" stroke-width="2.4" stroke-linecap="round"/></g>`;
      }
      s += `<polygon points="${x - 46},${y} ${x},${y - 66} ${x + 46},${y} ${x},${y + 30}" fill="transparent"/></g>`;
    }
    return s + rot;   // rótulos por cima de todos os canteiros
  }

  root.PombalCena = { estatica, plots, W, H };
})(window);
