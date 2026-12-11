import { $ } from './utils.js';

// Desconecta o usuário depois de um período sem uso. A última atividade fica no
// localStorage, então várias abas abertas contam como o mesmo "uso".
const CHAVE = 'triagem:ultimaAtividade';
const EVENTOS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'];
const PADRAO_MIN = 6;
const PADRAO_AVISO_SEG = 60;

let limiteMs = PADRAO_MIN * 60 * 1000;
let avisoMs = PADRAO_AVISO_SEG * 1000;
let ultima = Date.now();
let intervalo = null;
let aoExpirar = () => {};
let ativo = false;
let avisando = false;

function lerUltimaGlobal() {
  try { return Number(localStorage.getItem(CHAVE)) || 0; } catch (e) { return 0; }
}

function registrar() {
  ultima = Date.now();
  try { localStorage.setItem(CHAVE, String(ultima)); } catch (e) { /* ignore */ }
}

function aoMexer() {
  // Durante o aviso, só o botão "Continuar conectado" renova a sessão.
  if (!ativo || avisando) return;
  if (Date.now() - ultima > 1000) registrar();
}

function esconderAviso() {
  avisando = false;
  $('idle-modal').classList.add('hidden');
}

function verificar() {
  const parado = Date.now() - Math.max(ultima, lerUltimaGlobal());
  const restante = limiteMs - parado;

  if (restante <= 0) {
    const minutos = Math.round(limiteMs / 60000);
    parar();
    aoExpirar(minutos);
    return;
  }
  if (restante <= avisoMs) {
    if (!avisando) {
      avisando = true;
      $('idle-modal').classList.remove('hidden');
      $('btn-idle-stay').focus();
    }
    $('idle-count').textContent = Math.ceil(restante / 1000);
  } else if (avisando) {
    esconderAviso();
  }
}

export function definirLimite(minutos, avisoSeg) {
  const m = Number(minutos);
  limiteMs = (m >= 1 && m <= 120 ? m : PADRAO_MIN) * 60 * 1000;
  const a = Number(avisoSeg);
  avisoMs = Math.min((a >= 5 && a <= 300 ? a : PADRAO_AVISO_SEG) * 1000, limiteMs / 2);
}

export function iniciar(callback) {
  aoExpirar = callback;
  if (ativo) return;
  ativo = true;
  registrar();
  EVENTOS.forEach((ev) => window.addEventListener(ev, aoMexer, { passive: true }));
  intervalo = setInterval(verificar, 1000);
}

export function parar() {
  ativo = false;
  clearInterval(intervalo);
  intervalo = null;
  EVENTOS.forEach((ev) => window.removeEventListener(ev, aoMexer));
  esconderAviso();
}

export function continuar() {
  esconderAviso();
  registrar();
}

// Mensagem exibida na tela depois que a sessão é encerrada por inatividade.
const CHAVE_FIM = 'triagem:encerradoPorInatividade';

export function marcarEncerramento(minutos) {
  try { localStorage.setItem(CHAVE_FIM, String(minutos)); } catch (e) { /* ignore */ }
}

export function consumirEncerramento() {
  try {
    const m = localStorage.getItem(CHAVE_FIM);
    localStorage.removeItem(CHAVE_FIM);
    return m;
  } catch (e) { return null; }
}
