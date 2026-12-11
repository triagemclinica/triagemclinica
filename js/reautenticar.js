import { auth } from './firebase-config.js';
import {
  EmailAuthProvider, GoogleAuthProvider,
  reauthenticateWithCredential, reauthenticateWithPopup
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { $ } from './utils.js';

// Pede a senha de novo antes de ações irreversíveis (excluir, importar, limpar histórico).
let exigir = true;

export function definirExigencia(valor) {
  exigir = valor !== false;
}

export function confirmarSenha(motivo = 'Esta ação não pode ser desfeita.') {
  const user = auth.currentUser;
  if (!exigir || !user) return Promise.resolve(true);

  // Contas Google não têm senha: a confirmação é feita pela janela do Google.
  const viaGoogle = user.providerData.some((p) => p.providerId === 'google.com')
    && !user.providerData.some((p) => p.providerId === 'password');
  if (viaGoogle) {
    return reauthenticateWithPopup(user, new GoogleAuthProvider()).then(() => true, () => false);
  }

  return new Promise((resolve) => {
    const modal = $('pwd-modal');
    const form = $('pwd-form');
    const campo = $('pwd-input');
    const erro = $('pwd-erro');
    const ok = $('btn-pwd-ok');

    $('pwd-texto').textContent = `${motivo} Digite sua senha para continuar.`;
    campo.value = '';
    erro.classList.add('hidden');
    modal.classList.remove('hidden');
    setTimeout(() => campo.focus(), 50);

    const fechar = (resultado) => {
      modal.classList.add('hidden');
      campo.value = '';
      form.removeEventListener('submit', enviar);
      $('btn-pwd-cancel').removeEventListener('click', cancelar);
      resolve(resultado);
    };
    const cancelar = () => fechar(false);
    const enviar = async (e) => {
      e.preventDefault();
      if (!campo.value) return;
      ok.disabled = true;
      try {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, campo.value));
        fechar(true);
      } catch (err) {
        erro.textContent = err?.code === 'auth/too-many-requests'
          ? 'Muitas tentativas. Aguarde alguns minutos.'
          : 'Senha incorreta.';
        erro.classList.remove('hidden');
        campo.select();
      } finally {
        ok.disabled = false;
      }
    };
    form.addEventListener('submit', enviar);
    $('btn-pwd-cancel').addEventListener('click', cancelar);
  });
}
