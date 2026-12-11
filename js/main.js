import { auth } from './firebase-config.js';
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  $, showScreen, showToast, normalizeEmail, emailKey, refreshIcons
} from './utils.js';
import {
  getAcesso, listenPacientes, listenAcessos, listenSolicitacoes,
  listenConfig, listenHistorico, listenConexao, registrarHistorico
} from './db.js';
import { initAuthUi, limparFormularioLogin } from './auth.js';
import * as triagem from './triagem.js';
import * as config from './configuracoes.js';
import * as indicadores from './indicadores.js';
import * as idle from './idle.js';
import { definirExigencia } from './reautenticar.js';
import { aplicarAparencia, aplicarPrefs } from './preferencias.js';

let unsubs = [];
let runId = 0;
let emailAtual = '';
let pendente = null;

const TABS = ['triagem', 'indicadores', 'protocolo', 'config'];
const SESSAO = 'triagem:sessaoConfirmada';

function stopListeners() {
  unsubs.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
  unsubs = [];
}

function switchTab(tab) {
  TABS.forEach((t) => {
    $(`view-${t}`).classList.toggle('hidden', t !== tab);
    const btn = $(`tab-${t}`);
    if (t === tab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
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

// Registra a saída antes de encerrar a sessão (com limite de tempo, para nunca travar).
async function registrarSaida(acao, detalhe) {
  if (!emailAtual) return;
  await Promise.race([
    registrarHistorico(acao, detalhe, emailAtual),
    new Promise((resolve) => setTimeout(resolve, 1500))
  ]);
}

async function sair(acao, detalhe) {
  await registrarSaida(acao, detalhe);
  signOut(auth);
}

async function aoExpirarSessao(minutos) {
  idle.marcarEncerramento(minutos);
  await registrarSaida('sessao_inativa', `Sem atividade por ${minutos} minutos`);
  signOut(auth);
}

function setOnline(online) {
  $('conn-dot').className = `w-2 h-2 rounded-full ${online ? 'bg-emerald-500' : 'bg-red-500'}`;
  $('conn-text').textContent = online ? 'Online' : 'Offline';
  $('cfg-conn').textContent = online ? 'Online' : 'Offline';
}

function startApp(user, access) {
  const email = normalizeEmail(user.email);
  const isAdmin = access.papel === 'admin';

  $('user-email').textContent = email;
  $('user-role').textContent = isAdmin ? 'Administrador' : 'Usuário';

  triagem.setUser(email);
  triagem.setRole(isAdmin);
  config.setAdmin(isAdmin);
  unsubs.push(listenPacientes((lista) => {
    triagem.setPatients(lista);
    indicadores.setPatients(lista);
    if (isAdmin) config.setPatients(lista);
  }, onDbError));

  // Regras de segurança definidas pelo administrador. Se não puderem ser lidas, valem os padrões.
  unsubs.push(listenConfig((cfg) => {
    idle.definirLimite(cfg.inatividadeMin, cfg.avisoSeg);
    definirExigencia(cfg.exigirSenha);
    if (isAdmin) config.setConfig(cfg);
  }, () => {}));

  if (isAdmin) {
    config.setContext({ email });
    unsubs.push(listenAcessos((m) => config.setAcessos(m), onDbError));
    unsubs.push(listenSolicitacoes((m) => config.setSolicitacoes(m), onDbError));
    unsubs.push(listenHistorico((l) => config.setHistorico(l), () => {}));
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
  definirExigencia(true);
  triagem.setPatients([]);
  triagem.setRole(false);
  indicadores.setPatients([]);
  config.reset();
  config.setHistorico([]);

  if (!user) {
    emailAtual = '';
    limparFormularioLogin();
    const minutos = idle.consumirEncerramento();
    if (minutos) {
      $('idle-screen-min').textContent = minutos;
      showScreen('idle');
    } else {
      showScreen('auth');
    }
    return;
  }

  emailAtual = normalizeEmail(user.email);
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

aplicarAparencia();
initAuthUi({ onRefreshUser: () => handleUser(auth.currentUser) });
triagem.init();
indicadores.init();
config.init();

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
});
$('btn-logout').addEventListener('click', () => sair('logout', 'Saída pelo botão Sair'));
$('btn-idle-stay').addEventListener('click', idle.continuar);
$('btn-idle-exit').addEventListener('click', () => sair('logout', 'Saída pelo aviso de inatividade'));
$('btn-idle-relogin').addEventListener('click', () => showScreen('auth'));
$('btn-resume-yes').addEventListener('click', () => {
  try { sessionStorage.setItem(SESSAO, '1'); } catch (e) { /* ignore */ }
  const u = pendente;
  pendente = null;
  handleUser(u);
});
$('btn-resume-no').addEventListener('click', () => { pendente = null; signOut(auth); });

listenConexao(setOnline);
refreshIcons();
showScreen('loading');

// Na primeira abertura, se já existe uma sessão salva, pergunta se deve continuar.
let primeira = true;
onAuthStateChanged(auth, (user) => {
  let confirmada = false;
  try { confirmada = sessionStorage.getItem(SESSAO) === '1'; } catch (e) { confirmada = true; }

  if (primeira) {
    primeira = false;
    if (user && !confirmada) {
      pendente = user;
      $('resume-email').textContent = user.email;
      showScreen('resume');
      return;
    }
  }
  if (user) { try { sessionStorage.setItem(SESSAO, '1'); } catch (e) { /* ignore */ } }
  else { try { sessionStorage.removeItem(SESSAO); } catch (e) { /* ignore */ } }
  handleUser(user);
});
