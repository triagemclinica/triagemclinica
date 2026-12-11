import { auth } from './firebase-config.js';
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  $, showScreen, showToast, normalizeEmail, emailKey, refreshIcons
} from './utils.js';
import {
  getAcesso, listenPacientes, listenAcessos, listenSolicitacoes, listenConfig
} from './db.js';
import { initAuthUi, limparFormularioLogin, mostrarAvisoInatividade } from './auth.js';
import * as triagem from './triagem.js';
import * as config from './configuracoes.js';
import * as indicadores from './indicadores.js';
import * as idle from './idle.js';
import { aplicarPrefs } from './preferencias.js';

let unsubs = [];
let runId = 0;

const TABS = ['triagem', 'indicadores', 'protocolo', 'config'];
const TAB_ATIVA = ['text-white', 'border-white'];
const TAB_INATIVA = ['text-teal-200', 'border-transparent', 'hover:text-white'];

function stopListeners() {
  unsubs.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
  unsubs = [];
}

function switchTab(tab) {
  TABS.forEach((t) => {
    $(`view-${t}`).classList.toggle('hidden', t !== tab);
    const btn = $(`tab-${t}`);
    TAB_ATIVA.forEach((c) => btn.classList.toggle(c, t === tab));
    TAB_INATIVA.forEach((c) => btn.classList.toggle(c, t !== tab));
  });
  refreshIcons();
}

function onDbError(err) {
  console.error(err);
  const negado = String(err?.code || err?.message || '').toLowerCase().includes('permission');
  showToast(
    negado
      ? 'Sem permissão para acessar os dados. Peça acesso ao administrador.'
      : 'Erro ao sincronizar dados com o servidor.',
    true
  );
}

function aoExpirarSessao(minutos) {
  try { localStorage.setItem('triagem:desconectadoPorInatividade', String(minutos)); } catch (e) { /* ignore */ }
  signOut(auth);
}

function startApp(user, access) {
  const email = normalizeEmail(user.email);
  const isAdmin = access.papel === 'admin';

  $('user-email').textContent = email;
  $('user-role').textContent = isAdmin ? 'Administrador' : 'Usuário';
  $('tab-config').classList.toggle('hidden', !isAdmin);

  triagem.setUser(email);
  triagem.setRole(isAdmin);
  unsubs.push(listenPacientes((lista) => {
    triagem.setPatients(lista);
    indicadores.setPatients(lista);
    if (isAdmin) config.setPatients(lista);
  }, onDbError));

  // Tempo de inatividade definido pelo administrador. Se o nó não puder ser lido, vale o padrão (6 min).
  unsubs.push(listenConfig((cfg) => {
    idle.definirLimite(cfg.inatividadeMin, cfg.avisoSeg);
    if (isAdmin) config.setConfig(cfg);
  }, () => {}));

  if (isAdmin) {
    config.setContext({ email });
    unsubs.push(listenAcessos((m) => config.setAcessos(m), onDbError));
    unsubs.push(listenSolicitacoes((m) => config.setSolicitacoes(m), onDbError));
  }

  aplicarPrefs();
  switchTab('triagem');
  showScreen('app');
  idle.iniciar(aoExpirarSessao);
}

async function handleUser(user) {
  const myRun = ++runId;
  stopListeners();
  idle.parar();
  idle.definirLimite();
  triagem.setPatients([]);
  triagem.setRole(false);
  indicadores.setPatients([]);
  config.reset();

  if (!user) {
    limparFormularioLogin();
    mostrarAvisoInatividade();
    showScreen('auth');
    return;
  }

  showScreen('loading');

  // Quem define o acesso e o perfil é o BANCO (nó /acessos), nunca o código do site.
  // Se o usuário ainda não confirmou o e-mail, as regras bloqueiam a leitura (exceto contas
  // marcadas como "isento" direto no console) e caímos na tela de verificação.
  let access = null;
  let erroLeitura = false;
  try {
    access = await getAcesso(emailKey(user.email));
  } catch (err) {
    erroLeitura = true;
    console.error(err);
  }
  if (myRun !== runId) return;

  if (!user.emailVerified && access?.isento !== true) {
    $('verify-email-text').textContent = user.email;
    showScreen('verify');
    return;
  }

  if (!access) {
    if (erroLeitura) showToast('Não foi possível verificar seu acesso. Tente novamente.', true);
    $('denied-email').textContent = user.email;
    showScreen('denied');
    return;
  }
  startApp(user, access);
}

/* ------------------------------ Boot ------------------------------ */

initAuthUi({ onRefreshUser: () => handleUser(auth.currentUser) });
triagem.init();
indicadores.init();
config.init();

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
});
$('btn-logout').addEventListener('click', () => signOut(auth));
$('btn-idle-stay').addEventListener('click', idle.continuar);

refreshIcons();
showScreen('loading');
onAuthStateChanged(auth, handleUser);
