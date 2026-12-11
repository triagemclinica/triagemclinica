import { auth } from './firebase-config.js';
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  $, showScreen, showToast, normalizeEmail, emailKey, refreshIcons
} from './utils.js';
import {
  getAcesso, listenPacientes, listenAcessos, listenSolicitacoes
} from './db.js';
import { initAuthUi, limparFormularioLogin } from './auth.js';
import * as triagem from './triagem.js';
import * as config from './configuracoes.js';

let unsubs = [];
let runId = 0;

const TAB_ATIVA = ['bg-white', 'text-slate-900', 'shadow-sm'];
const TAB_INATIVA = ['text-slate-600', 'hover:text-slate-900'];

function stopListeners() {
  unsubs.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
  unsubs = [];
}

function switchTab(tab) {
  ['triagem', 'config'].forEach((t) => {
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

function startApp(user, access) {
  const email = normalizeEmail(user.email);
  const isAdmin = access.papel === 'admin';

  $('user-email').textContent = email;
  $('user-role').textContent = isAdmin ? 'Administrador' : 'Usuário';
  $('tab-config').classList.toggle('hidden', !isAdmin);

  triagem.setUser(email);
  triagem.setRole(isAdmin);
  unsubs.push(listenPacientes((lista) => triagem.setPatients(lista), onDbError));

  if (isAdmin) {
    config.setContext({ email });
    unsubs.push(listenAcessos((m) => config.setAcessos(m), onDbError));
    unsubs.push(listenSolicitacoes((m) => config.setSolicitacoes(m), onDbError));
  }

  switchTab('triagem');
  showScreen('app');
}

async function handleUser(user) {
  const myRun = ++runId;
  stopListeners();
  triagem.setPatients([]);
  triagem.setRole(false);
  config.reset();

  if (!user) {
    limparFormularioLogin();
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
config.init();

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
});
$('btn-logout').addEventListener('click', () => signOut(auth));

refreshIcons();
showScreen('loading');
onAuthStateChanged(auth, handleUser);
