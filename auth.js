// ============================================================
//  LOS POMBITOS — auth.js  (versão corrigida e segura)
//  Rede social + Simuladora de Corretora
//  Login direto com Google · Capital inicial R$ 500.000
// ============================================================

// ----------------------------------------------------------
// 1. CONFIGURAÇÃO DO FIREBASE
//    ⚠️  Em produção mova estas chaves para variáveis de
//    ambiente (ex: Firebase Hosting env ou um backend).
//    Nunca suba em repositório público sem Security Rules.
// ----------------------------------------------------------
var firebaseConfig = {
  apiKey: "AIzaSyDuAp97sXt63-JKeRRVpT6AYhGqWjrDb-s",
  authDomain: "los-pombitos.firebaseapp.com",
  projectId: "los-pombitos",
  storageBucket: "los-pombitos.firebasestorage.app",
  messagingSenderId: "760554231943",
  appId: "1:760554231943:web:e84acedd43eeb32a678022",
  measurementId: "G-3YL5YL7MKK"
};

// ----------------------------------------------------------
// 2. INICIALIZAÇÃO (guard para evitar duplo init)
// ----------------------------------------------------------
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const db   = firebase.firestore();
const auth = firebase.auth();

// Mantém a sessão entre aberturas do app (padrão do navegador, explícito aqui)
try { auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function (e) { console.warn('Persistência:', e); }); } catch (e) { /* SDK sem suporte: usa o padrão (já é LOCAL) */ }

// ----------------------------------------------------------
// 3. VERIFICAÇÃO DE SESSÃO ATIVA
//    Esta checagem só controla PARA ONDE redirecionar — não é
//    controle de acesso a dado nenhum (isso é papel do
//    firestore.rules). Regras de navegação:
//    - Sem sessão        → só pode ver index.html / login.html
//    - Perfil incompleto → só pode ver germinar.html
//    - Perfil completo   → pode ver qualquer página que não seja
//      pública (não existe mais uma lista fechada de páginas de
//      membro — se precisar travar isso de verdade no futuro, é
//      preciso montar a lista completa de páginas do site antes).
// ----------------------------------------------------------

const PAGINAS_PUBLICAS = ["index.html", "login.html", "", "/"];

let entrandoComGoogle = false; // evita corrida: o fluxo de login cuida do próprio redirecionamento

auth.onAuthStateChanged(async (user) => {
  if (entrandoComGoogle) return;
  const paginaAtual = window.location.pathname.split("/").pop() || "index.html";
  try { user ? localStorage.setItem('pombitos_sessao', '1') : localStorage.removeItem('pombitos_sessao'); } catch (e) {}
  if (!user) document.documentElement.classList.remove('chk'); // sem sessão: mostra o login

  if (!user) {
    // Sem sessão: redireciona para login se tentar acessar página protegida
    if (!PAGINAS_PUBLICAS.includes(paginaAtual)) {
      window.location.href = "login.html";
    }
    return;
  }

  // Tem sessão: verifica perfil no Firestore
  try {
    const snap = await db.collection("usuarios").doc(user.uid).get();

    if (snap.exists && snap.data().perfil_completo === true) {
      // Membro completo — pode acessar feed, praia e galeria livremente
      // Se estiver em página pública, manda pro feed
      if (PAGINAS_PUBLICAS.includes(paginaAtual)) {
        window.location.href = "feed.html";
      }
      // Nas páginas de membro não redireciona — deixa carregar normalmente
    } else {
      // Perfil incompleto → só pode estar no setup
      if (paginaAtual !== "germinar.html") {
        window.location.href = "germinar.html";
      }
    }
  } catch (e) {
    console.error("Erro ao verificar sessão:", e);
  }
});

// ----------------------------------------------------------
// 4. UTILITÁRIOS DE UI
//    Substitui alert() por mensagens inline na tela.
// ----------------------------------------------------------

/**
 * Exibe uma mensagem de feedback no elemento #msg-feedback.
 * @param {string} texto  - Mensagem a exibir
 * @param {"erro"|"ok"|"info"} tipo - Estilo visual
 */
function exibirMensagem(texto, tipo = "info") {
  const el = document.getElementById("msg-feedback");
  if (!el) return; // fallback silencioso se o elemento não existir
  el.textContent = texto;
  el.className = `msg-feedback msg-${tipo}`;
  el.style.display = "block";
}

/**
 * Alterna o estado do botão principal da tela.
 * @param {boolean} carregando
 * @param {string}  textoPadrao - Texto quando não está carregando
 */
function setBotaoCarregando(carregando, textoPadrao = "Entrar") {
  const btn = document.getElementById("btn-principal");
  if (!btn) return;
  btn.disabled = carregando;
  btn.textContent = carregando ? "Germinando..." : textoPadrao;
}

// ----------------------------------------------------------
// 5. LOGIN DIRETO COM GOOGLE (app aberto — qualquer conta Google entra)
//
//    1. Abre o Google para o usuário criar/usar a conta dele
//    2. Se já é membro com perfil completo → feed direto
//    3. Se é conta nova (ou perfil incompleto) → finaliza cadastro
// ----------------------------------------------------------
async function entrarComGoogle() {
  setBotaoCarregando(true, "Entrar");
  exibirMensagem("Conectando com o Google...", "info");

  let user;
  entrandoComGoogle = true;
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    const resultado = await auth.signInWithPopup(provider);
    user = resultado.user;

  } catch (e) {
    entrandoComGoogle = false;
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") {
      setBotaoCarregando(false, "Entrar");
      exibirMensagem("Login cancelado. Tente novamente.", "info");
    } else if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      // Navegadores que bloqueiam popup (alguns celulares): usa a tela cheia do Google
      exibirMensagem("Abrindo o Google...", "info");
      try { await auth.signInWithRedirect(new firebase.auth.GoogleAuthProvider()); return; } catch (e2) { e = e2; }
      setBotaoCarregando(false, "Entrar");
      exibirMensagem("Não foi possível abrir o login do Google: " + e.message, "erro");
    } else if (e.code === "auth/network-request-failed") {
      setBotaoCarregando(false, "Entrar");
      exibirMensagem("Sem internet. Conecte-se e tente de novo.", "erro");
    } else if (e.code === "auth/unauthorized-domain") {
      setBotaoCarregando(false, "Entrar");
      exibirMensagem("Este endereço ainda não está autorizado no login do Google. Avise o administrador.", "erro");
    } else {
      setBotaoCarregando(false, "Entrar");
      exibirMensagem("Erro no Google: " + e.message, "erro");
    }
    return;
  }

  try {
    const usuarioSnap = await db.collection("usuarios").doc(user.uid).get();

    if (usuarioSnap.exists && usuarioSnap.data().perfil_completo === true) {
      exibirMensagem("Bem-vindo de volta, Pombito! 🪶", "ok");
      window.location.href = "feed.html";
      return;
    }

    // Conta nova ou perfil incompleto — finaliza/continua o cadastro
    await finalizarCadastroPombito(user);

  } catch (e) {
    console.error("Erro ao entrar:", e);
    entrandoComGoogle = false;
    exibirMensagem(e.message || "Erro inesperado. Tente novamente.", "erro");
    setBotaoCarregando(false, "Entrar");
  }
}

// ----------------------------------------------------------
// 8. FINALIZAR CADASTRO DO NOVO POMBITO
//    Salva dados iniciais do membro no Firestore.
// ----------------------------------------------------------
async function finalizarCadastroPombito(user) {
  try {
    const docRef  = db.collection("usuarios").doc(user.uid);
    const docSnap = await docRef.get();

    // Se perfil já existia e estava completo, vai direto ao feed
    if (docSnap.exists && docSnap.data().perfil_completo === true) {
      window.location.href = "feed.html";
      return;
    }

    // Dados básicos (seguro em conta nova ou existente)
    const basico = {
      uid:                user.uid,
      nome:               user.displayName || "Pombito",
      email:              user.email,
      foto_google:        user.photoURL || null,
      perfil_investidor:  null
      // perfil_completo NÃO é escrito aqui (ausente = incompleto): evita sobrescrever
      // um perfil que o germinar.html já tenha completado.
    };

    if (docSnap.exists) {
      // Conta existente: NÃO toca em saldo/patrimônio (só o servidor escreve)
      await docRef.set(basico, { merge: true });
    } else {
      // Conta nova: capital inicial da corretora simulada
      await docRef.set({
        ...basico,
        perfil_completo:    false,
        saldo_disponivel:   500000.00,
        saldo_investido:    0,
        patrimonio_total:   500000.00,
        rentabilidade_pct:  0,
        data_adesao:        firebase.firestore.FieldValue.serverTimestamp()
      });
    }

    window.location.href = "germinar.html";

  } catch (e) {
    console.error("Erro ao finalizar cadastro:", e);
    // Propaga o erro para quem chamou tratar
    throw e;
  }
}

// ----------------------------------------------------------
// 9. COMPLETAR PERFIL (germinar.html)
//    Chamada quando o usuário salva username + foto.
// ----------------------------------------------------------
function gerarUsername(user) {
  const base = (user.displayName || "pombito")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "pombito";
  return base + user.uid.slice(0, 4).toLowerCase();
}

async function germinarEsalvarPombito(dadosFicha) {
  const user = auth.currentUser;

  if (!user) {
    exibirMensagem("Sessão expirada. Faça login novamente.", "erro");
    window.location.href = "login.html";
    return false;
  }

  setBotaoCarregando(true, "Salvar");
  exibirMensagem("Salvando seu perfil...", "info");

  try {
    const fotoPadrao = `https://api.dicebear.com/7.x/identicon/svg?seed=${user.uid}`;
    const fotoFinal  = user.photoURL || fotoPadrao;

    // FIX: o username nunca era gravado — todos apareciam como "@pombito".
    const uRef  = db.collection("usuarios").doc(user.uid);
    const uSnap = await uRef.get();
    const atual = uSnap.exists ? uSnap.data() : {};
    const username = dadosFicha.username || atual.username || gerarUsername(user);

    // Conta criada fora do fluxo do popup (ex.: login por redirect): garante o capital inicial
    const capital = uSnap.exists ? {} : {
      uid: user.uid, nome: user.displayName || "Pombito", email: user.email, foto_google: user.photoURL || null,
      saldo_disponivel: 500000.00, saldo_investido: 0, patrimonio_total: 500000.00, rentabilidade_pct: 0,
      data_adesao: firebase.firestore.FieldValue.serverTimestamp()
    };
    await uRef.set({
      ...capital,
      ...dadosFicha,
      username:        username,
      foto_perfil:     fotoFinal,
      perfil_completo: true,
      data_germina:    firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    // Vitrine pública (o que OUTROS membros podem ver: sem e-mail, sem posições)
    await db.collection("perfis_publicos").doc(user.uid).set({
      uid:             user.uid,
      username:        username,
      foto_perfil:     fotoFinal,
      perfil_completo: true,
      data_adesao:     atual.data_adesao || firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    // Cria carteira no Firestore se não existir
    const carteiraRef = db.collection("carteiras").doc(user.uid);
    const carteiraSnap = await carteiraRef.get();
    if (!carteiraSnap.exists) {
      await carteiraRef.set({
        uid:              user.uid,
        saldo_disponivel: 500000.00,
        saldo_investido:  0,
        patrimonio_total: 500000.00,
        posicoes:         [],
        historico_ordens: [],
        criada_em:        firebase.firestore.FieldValue.serverTimestamp()
      });
    }

    // FIX: esta função não decide mais pra onde navegar — antes ela
    // sempre mandava de volta pro germinar.html, o que causava um loop
    // infinito quando era o PRÓPRIO germinar.html quem a chamava (a
    // página se recarregava pra sempre). Agora só confirma sucesso;
    // quem chamou decide o próximo passo.
    return true;

  } catch (e) {
    console.error("Erro ao salvar perfil:", e);
    exibirMensagem("Não foi possível salvar o perfil: " + e.message, "erro");
    setBotaoCarregando(false, "Salvar");
    return false;
  }
}

// ----------------------------------------------------------
// 10. LOGOUT
// ----------------------------------------------------------
async function sairDaOrdem() {
  const confirmou = confirm("Deseja realmente sair do Ninho?");
  if (!confirmou) return;

  try {
    await auth.signOut();
    // Redireciona para login, não para setup
    window.location.href = "login.html";
  } catch (e) {
    console.error("Erro ao sair:", e);
    exibirMensagem("Erro ao sair. Tente novamente.", "erro");
  }
}

// ----------------------------------------------------------
// 11. CARREGAR DADOS DO USUÁRIO LOGADO (uso no feed/perfil)
//    Retorna os dados do Firestore ou null se não logado.
// ----------------------------------------------------------
async function obterDadosMembro() {
  const user = auth.currentUser;
  if (!user) return null;

  try {
    const snap = await db.collection("usuarios").doc(user.uid).get();
    return snap.exists ? snap.data() : null;
  } catch (e) {
    console.error("Erro ao obter dados do membro:", e);
    return null;
  }
}
