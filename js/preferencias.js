import { $ } from './utils.js';

// Preferências de exibição guardadas só neste navegador.
const CHAVE = 'triagem:prefs';
const PADRAO = { densidade: 'confortavel', ordenacao: 'priority', ocultarResumo: false };

export function carregarPrefs() {
  try {
    return { ...PADRAO, ...JSON.parse(localStorage.getItem(CHAVE) || '{}') };
  } catch (e) {
    return { ...PADRAO };
  }
}

export function salvarPrefs(prefs) {
  try { localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
}

export function aplicarPrefs() {
  const p = carregarPrefs();
  document.documentElement.classList.toggle('compacto', p.densidade === 'compacta');

  const ordem = $('sort-order');
  if (ordem && ordem.value !== p.ordenacao) {
    ordem.value = p.ordenacao;
    ordem.dispatchEvent(new Event('change'));
  }

  const corpo = $('monthly-summary-body');
  if (corpo && corpo.classList.contains('hidden') !== p.ocultarResumo) {
    $('btn-toggle-monthly').click();
  }
}
