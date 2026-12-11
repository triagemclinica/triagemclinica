import { auth } from './firebase-config.js';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  GoogleAuthProvider,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { criarSolicitacao, registrarHistorico } from './db.js';
import { $, showToast, isValidEmail, normalizeEmail } from './utils.js';

const ERROS = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/email-already-in-use': 'Este e-mail já possui cadastro. Use "Entrar" ou "Esqueci minha senha".',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  'auth/network-request-failed': 'Falha de conexão. Verifique sua internet.',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.',
  'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase (Authentication > Configurações > Domínios autorizados).',
  'auth/operation-not-allowed': 'Este método de login não está ativado no Firebase.',
  'custom/mismatch': 'As senhas não conferem.',
  'custom/missing': 'Informe e-mail e senha.'
};
const SILENCIOSOS = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

function msgErro(err) {
  return ERROS[err?.code] || 'Não foi possível concluir. Tente novamente.';
}

let falhas = 0;
let bloqueioAte = 0;

function lembrarEmail(email) {
  try {
    if ($('auth-remember').checked) localStorage.setItem('triagem:email', email);
    else localStorage.removeItem('triagem:email');
  } catch (e) { /* ignore */ }
}

let modo = 'signin'; // 'signin' | 'signup'
let onRefresh = () => {};

function setBusy(busy) {
  ['auth-submit', 'btn-google'].forEach((id) => { $(id).disabled = busy; });
}

function mostrarErro(msg) {
  const el = $('auth-error');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
  if (msg) $('auth-info').classList.add('hidden');
}

function mostrarInfo(msg) {
  const el = $('auth-info');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
  if (msg) $('auth-error').classList.add('hidden');
}

function setModo(novo) {
  modo = novo;
  const cadastro = modo === 'signup';
  $('auth-confirm-wrap').classList.toggle('hidden', !cadastro);
  $('auth-submit').textContent = cadastro ? 'Criar conta' : 'Entrar';
  $('btn-toggle-mode').textContent = cadastro ? 'Já tenho conta' : 'Criar conta';
  $('btn-forgot').classList.toggle('hidden', cadastro);
  $('auth-subtitle').textContent = cadastro
    ? 'Crie sua conta (o acesso depende de aprovação)'
    : 'Entre para acessar o sistema';
  $('auth-password').autocomplete = cadastro ? 'new-password' : 'current-password';
  mostrarErro('');
  mostrarInfo('');
}

/* ------------------------ Solicitar acesso ------------------------ */

export function abrirSolicitacao({ email = '', nome = '', travarEmail = false } = {}) {
  $('request-form').reset();
  $('request-error').classList.add('hidden');
  $('req-email').value = email;
  $('req-email').readOnly = travarEmail;
  $('req-name').value = nome;
  $('request-modal').classList.remove('hidden');
  setTimeout(() => (nome ? $('req-ramal') : $('req-name')).focus(), 50);
}

function fecharSolicitacao() {
  $('request-modal').classList.add('hidden');
}

function erroSolicitacao(msg) {
  const el = $('request-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function enviarSolicitacao(e) {
  e.preventDefault();
  const nome = $('req-name').value.trim();
  const email = normalizeEmail($('req-email').value);
  const ramal = $('req-ramal').value.trim();
  const setor = $('req-setor').value.trim();

  if (!nome || !ramal || !setor) return erroSolicitacao('Preencha nome, ramal e setor.');
  if (!isValidEmail(email)) return erroSolicitacao('Informe um e-mail válido.');

  const btn = $('btn-send-request');
  btn.disabled = true;
  try {
    await criarSolicitacao({ nome, email, ramal, setor });
    fecharSolicitacao();
    showToast('Solicitação enviada! Aguarde a aprovação do administrador.');
  } catch (err) {
    console.error(err);
    const negado = String(err?.code || err?.message || '').toUpperCase().includes('PERMISSION');
    erroSolicitacao(
      negado
        ? 'Já existe uma solicitação pendente para este e-mail.'
        : 'Não foi possível enviar a solicitação. Tente novamente.'
    );
  } finally {
    btn.disabled = false;
  }
}

/* ----------------------------- Init ----------------------------- */

export function initAuthUi({ onRefreshUser }) {
  onRefresh = onRefreshUser;

  // E-mail lembrado neste computador
  try {
    const salvo = localStorage.getItem('triagem:email');
    if (salvo) { $('auth-email').value = salvo; $('auth-remember').checked = true; }
  } catch (e) { /* ignore */ }

  // Aviso de Caps Lock nos campos de senha
  ['auth-password', 'auth-password2'].forEach((id) => {
    const campo = $(id);
    const checar = (ev) => $('caps-warning').classList.toggle(
      'hidden', !(ev.getModifierState && ev.getModifierState('CapsLock'))
    );
    campo.addEventListener('keydown', checar);
    campo.addEventListener('keyup', checar);
    campo.addEventListener('blur', () => $('caps-warning').classList.add('hidden'));
  });

  // Mostrar ou ocultar a senha
  $('btn-toggle-pw').addEventListener('click', () => {
    const campo = $('auth-password');
    const mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    $('btn-toggle-pw').textContent = mostrar ? 'Ocultar' : 'Mostrar';
  });

  // Login / cadastro com e-mail e senha
  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarErro('');
    mostrarInfo('');
    const email = normalizeEmail($('auth-email').value);
    const senha = $('auth-password').value;
    if (!email || !senha) return mostrarErro(ERROS['custom/missing']);
    if (!isValidEmail(email)) return mostrarErro(ERROS['auth/invalid-email']);
    if (Date.now() < bloqueioAte) {
      return mostrarErro(`Muitas tentativas incorretas. Aguarde ${Math.ceil((bloqueioAte - Date.now()) / 1000)} segundos.`);
    }

    setBusy(true);
    try {
      if (modo === 'signin') {
        await signInWithEmailAndPassword(auth, email, senha);
        falhas = 0;
        lembrarEmail(email);
        registrarHistorico('login', 'E-mail e senha', email);
      } else {
        if (senha !== $('auth-password2').value) throw { code: 'custom/mismatch' };
        const cred = await createUserWithEmailAndPassword(auth, email, senha);
        await sendEmailVerification(cred.user);
      }
    } catch (err) {
      if (['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password'].includes(err?.code)) {
        falhas++;
        if (falhas >= 5) { bloqueioAte = Date.now() + 30000; falhas = 0; }
      }
      if (!SILENCIOSOS.includes(err?.code)) mostrarErro(msgErro(err));
    } finally {
      setBusy(false);
    }
  });

  $('btn-toggle-mode').addEventListener('click', () => setModo(modo === 'signin' ? 'signup' : 'signin'));

  // Login com Google
  $('btn-google').addEventListener('click', async () => {
    mostrarErro('');
    setBusy(true);
    try {
      const r = await signInWithPopup(auth, new GoogleAuthProvider());
      registrarHistorico('login_google', 'Conta Google', r.user.email);
    } catch (err) {
      if (!SILENCIOSOS.includes(err?.code)) mostrarErro(msgErro(err));
    } finally {
      setBusy(false);
    }
  });

  // Esqueci a senha
  $('btn-forgot').addEventListener('click', async () => {
    const email = normalizeEmail($('auth-email').value);
    if (!isValidEmail(email)) return mostrarErro('Digite seu e-mail no campo acima e clique novamente.');
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      // Não revelamos se o e-mail existe ou não
      console.error(err);
    }
    mostrarInfo('Se este e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  });

  // Solicitar acesso (tela de login)
  $('btn-request-access-login').addEventListener('click', () => {
    abrirSolicitacao({ email: normalizeEmail($('auth-email').value) });
  });

  // Tela: verificar e-mail
  const msgVerify = (texto, ok) => {
    const el = $('verify-msg');
    el.textContent = texto;
    el.className = `text-xs rounded-lg px-3 py-2 ${ok
      ? 'text-teal-800 bg-teal-50 border border-teal-200'
      : 'text-red-700 bg-red-50 border border-red-200'}`;
  };

  $('btn-verify-resend').addEventListener('click', async () => {
    try {
      await sendEmailVerification(auth.currentUser);
      msgVerify('E-mail reenviado. Verifique também a caixa de spam.', true);
    } catch (err) {
      msgVerify(
        err?.code === 'auth/too-many-requests'
          ? 'Aguarde alguns minutos antes de reenviar.'
          : 'Não foi possível reenviar agora.',
        false
      );
    }
  });

  $('btn-verify-check').addEventListener('click', async () => {
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true); // atualiza o token com email_verified = true
      if (auth.currentUser.emailVerified) {
        $('verify-msg').classList.add('hidden');
        onRefresh();
      } else {
        msgVerify('Ainda não identificamos a confirmação. Clique no link do e-mail e tente de novo.', false);
      }
    } catch (err) {
      console.error(err);
      msgVerify('Não foi possível verificar agora.', false);
    }
  });

  $('btn-verify-logout').addEventListener('click', () => signOut(auth));

  // Tela: acesso negado
  $('btn-denied-request').addEventListener('click', () => {
    const u = auth.currentUser;
    abrirSolicitacao({ email: u?.email || '', nome: u?.displayName || '', travarEmail: true });
  });
  $('btn-denied-recheck').addEventListener('click', () => onRefresh());
  $('btn-denied-logout').addEventListener('click', () => signOut(auth));

  // Modal de solicitação
  $('request-form').addEventListener('submit', enviarSolicitacao);
  $('btn-close-request').addEventListener('click', fecharSolicitacao);
  $('btn-cancel-request').addEventListener('click', fecharSolicitacao);
  $('request-modal').addEventListener('click', (e) => {
    if (e.target === $('request-modal')) fecharSolicitacao();
  });

  setModo('signin');
}

export function limparFormularioLogin() {
  $('auth-password').value = '';
  $('auth-password2').value = '';
  mostrarErro('');
  mostrarInfo('');
}
