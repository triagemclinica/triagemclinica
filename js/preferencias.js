import { $ } from './utils.js';

// Preferências de aparência e exibição, guardadas só neste navegador.
const CHAVE = 'triagem:prefs';
export const PADRAO = {
  tema: 'claro', paleta: 'marrom', barra: 'superior', densidade: 'confortavel',
  ordenacao: 'priority', ocultarResumo: false, guiaIndicadores: true, guiaProtocolo: true
};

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

// Tema, cores, densidade, posição da barra de guias e guias visíveis.
export function aplicarAparencia() {
  const p = carregarPrefs();
  const html = document.documentElement;
  html.classList.toggle('escuro', p.tema === 'escuro');
  html.dataset.paleta = p.paleta;
  html.classList.toggle('compacto', p.densidade === 'compacta');

  $('tab-indicadores').classList.toggle('hidden', !p.guiaIndicadores);
  $('tab-protocolo').classList.toggle('hidden', !p.guiaProtocolo);

  // Barra lateral só em telas médias ou maiores; no celular volta para o topo.
  const lateral = p.barra === 'lateral' && window.matchMedia('(min-width: 768px)').matches;
  const nav = $('main-nav');
  const destino = $(lateral ? 'nav-side' : 'nav-top');
  if (nav.parentElement !== destino) destino.appendChild(nav);
  $('nav-side').classList.toggle('hidden', !lateral);
  nav.classList.toggle('nav-lateral', lateral);

  const ativa = nav.querySelector('[aria-current="page"]');
  if (ativa && ativa.classList.contains('hidden')) $('tab-triagem').click();
}

// Aparência + ordenação inicial e resumo mensal (usados ao entrar na Triagem).
export function aplicarPrefs() {
  aplicarAparencia();
  const p = carregarPrefs();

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

window.matchMedia('(min-width: 768px)').addEventListener('change', aplicarAparencia);
