import { auth, ADMIN_EMAIL } from './firebase-config.js';
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  $, showScreen, showToast, normalizeEmail, emailKey, refreshIcons
} from './utils.js';
import {
  getAcesso, concederAcesso, listenPacientes, listenAcessos, listenSolicitacoes
} from './db.js';
import { initAuthUi, limparFormularioLogin } from './auth.js';
import * as triagem from './triagem.js';
import * as config from './configuracoes.js';

let unsubs = [];
let runId = 0;

const TAB_ATIVA = ['bg-white', 'text-slate-900', 'shadow-sm'];
const TAB_INATIVA = ['text-slate-600', 'hover:text-slate-900'];

function isSuperAdmin(email) {
  return normalizeEmail(email) === normalizeEmail(ADMIN_EMAIL);
}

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

// Descobre se o usuário logado tem acesso e qual perfil.
async function resolveAccess(user) {
  const email = normalizeEmail(user.email);
  const key = emailKey(email);
  const existente = await getAcesso(key);

  if (isSuperAdmin(email)) {
    if (!existente) {
      // Registra o admin principal na lista para ele aparecer em Configurações.
      await concederAcesso(
        { email, nome: user.displayName || '', ramal: '', setor: '', papel: 'admin' },
        email
      );
    }
    return { papel: 'admin', nome: existente?.nome || user.displayName || '', superAdmin: true };
  }
  return existente ? { ...existente, superAdmin: false } : null;
}

function onDbError(err) {
  console.error(err);
  const negado = String(err?.code || err?.message || '').toLowerCase().includes('permission');
  showToast(
    negado
      ? 'Sem permissão para acessar os dados. Verifique as regras do banco ou peça acesso ao administrador.'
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
  config.reset();

  if (!user) {
    limparFormularioLogin();
    showScreen('auth');
    return;
  }

  // E-mail/senha exige confirmação do e-mail (Google já vem verificado).
  // Exceção: o admin principal (e-mail fictício, que não recebe mensagens).
  if (!user.emailVerified && !isSuperAdmin(user.email)) {
    $('verify-email-text').textContent = user.email;
    showScreen('verify');
    return;
  }

  showScreen('loading');
  let access = null;
  try {
    access = await resolveAccess(user);
  } catch (err) {
    console.error(err);
    if (myRun !== runId) return;
    showToast('Não foi possível verificar seu acesso. Confira as regras do banco de dados.', true);
  }
  if (myRun !== runId) return; // outra execução mais recente assumiu

  if (!access) {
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
