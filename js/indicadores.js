import { $, escapeHtml, dateToLocalStr, todayLocal, MONTH_NAMES_PT } from './utils.js';

const COR_RISCO = {
  Vermelho: 'bg-red-600', Laranja: 'bg-orange-500', Amarelo: 'bg-amber-400',
  Verde: 'bg-emerald-600', Azul: 'bg-blue-600'
};
const DESFECHOS = [
  ['Consulta', 'Consulta'],
  ['Encaminhado para o Pronto-Socorro', 'Pronto-Socorro'],
  ['Encaminhado ao UPA', 'UPA']
];

let patients = [];

export function setPatients(list) {
  patients = list || [];
  render();
}

const dataDe = (p) => (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date)
  ? p.date
  : dateToLocalStr(new Date(p.createdAt || Date.now())));

const pct = (n, total) => (total ? Math.round((n * 100) / total) : 0);

function noPeriodo(p, periodo) {
  if (periodo === 'all') return true;
  const d = dataDe(p);
  if (periodo === 'month') return d.slice(0, 7) === todayLocal().slice(0, 7);
  const limite = new Date();
  limite.setDate(limite.getDate() - Number(periodo));
  return d >= dateToLocalStr(limite);
}

function barras(linhas, total) {
  if (!total) return '<p class="py-2 text-sm text-slate-400">Sem registros no período.</p>';
  return linhas.map(([nome, n, cor]) => `
    <div class="grid grid-cols-[7.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 py-1.5 text-sm">
      <span class="truncate text-slate-700" title="${escapeHtml(nome)}">${escapeHtml(nome)}</span>
      <span class="h-2 overflow-hidden rounded-full bg-slate-100"><span class="block h-full ${cor}" style="width:${pct(n, total)}%"></span></span>
      <span class="text-right font-medium tabular-nums text-slate-900">${n} <span class="text-xs font-normal text-slate-400">${pct(n, total)}%</span></span>
    </div>`).join('');
}

function painel(titulo, corpo) {
  return `
    <section class="rounded-lg border border-slate-200 bg-white">
      <h3 class="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">${titulo}</h3>
      <div class="px-4 py-3">${corpo}</div>
    </section>`;
}

function tendencia() {
  const hoje = new Date();
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const cont = Object.fromEntries(meses.map((m) => [m, 0]));
  patients.forEach((p) => { const k = dataDe(p).slice(0, 7); if (k in cont) cont[k]++; });
  const max = Math.max(1, ...Object.values(cont));

  return `<div class="flex gap-3">${meses.map((m) => {
    const n = cont[m];
    const altura = n ? Math.max(4, pct(n, max)) : 1;
    return `
      <div class="flex-1 text-center">
        <div class="flex h-28 items-end"><span class="w-full rounded-t bg-teal-700" style="height:${altura}%"></span></div>
        <div class="mt-1.5 text-sm font-medium tabular-nums text-slate-800">${n}</div>
        <div class="text-xs text-slate-500">${MONTH_NAMES_PT[Number(m.slice(5)) - 1].slice(0, 3)}/${m.slice(2, 4)}</div>
      </div>`;
  }).join('')}</div>`;
}

function render() {
  const raiz = $('ind-content');
  if (!raiz) return;

  const lista = patients.filter((p) => noPeriodo(p, $('ind-period').value));
  const total = lista.length;
  const conta = (fn) => lista.filter(fn).length;

  const alta = conta((p) => p.triageColor === 'Vermelho' || p.triageColor === 'Laranja');
  const enc = conta((p) => p.outcome === 'Encaminhado para o Pronto-Socorro' || p.outcome === 'Encaminhado ao UPA');
  const exames = conta((p) => p.requestedExams === 'Sim');
  const meds = conta((p) => p.givenMedication === 'Sim');

  const resumo = [
    ['Atendimentos', total, 'no período'],
    ['Vermelho e laranja', alta, `${pct(alta, total)}% do total`],
    ['Encaminhados', enc, `${pct(enc, total)}% (P.S. e UPA)`],
    ['Com exames', exames, `${pct(exames, total)}% do total`],
    ['Com medicação', meds, `${pct(meds, total)}% do total`]
  ];

  const porEsp = {};
  lista.forEach((p) => { const k = p.specialty || 'Não informada'; porEsp[k] = (porEsp[k] || 0) + 1; });

  const porMedico = {};
  lista.forEach((p) => {
    const k = (p.doctor || 'Não informado').trim();
    porMedico[k] = porMedico[k] || { n: 0, alta: 0 };
    porMedico[k].n++;
    if (p.triageColor === 'Vermelho' || p.triageColor === 'Laranja') porMedico[k].alta++;
  });
  const medicos = Object.entries(porMedico).sort((a, b) => b[1].n - a[1].n).slice(0, 8);

  raiz.innerHTML = `
    <dl class="grid grid-cols-2 rounded-lg border border-slate-200 bg-white lg:grid-cols-5">
      ${resumo.map(([nome, valor, nota], i) => `
        <div class="p-4 ${i ? 'lg:border-l lg:border-slate-100' : ''}">
          <dt class="text-xs text-slate-500">${nome}</dt>
          <dd class="mt-1 text-2xl font-semibold tabular-nums text-slate-900">${valor}</dd>
          <dd class="text-xs text-slate-400">${nota}</dd>
        </div>`).join('')}
    </dl>

    <div class="grid gap-5 lg:grid-cols-2">
      ${painel('Classificação de risco', barras(
        Object.keys(COR_RISCO).map((c) => [c, conta((p) => p.triageColor === c), COR_RISCO[c]]), total))}
      ${painel('Desfecho do atendimento', barras(
        DESFECHOS.map(([chave, rotulo]) => [rotulo, conta((p) => p.outcome === chave), 'bg-teal-600']), total))}
      ${painel('Especialidade', barras(
        Object.entries(porEsp).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n, 'bg-teal-600']), total))}
      ${painel('Atendimentos por médico', medicos.length ? `
        <table class="w-full text-sm">
          <thead><tr class="text-left text-xs text-slate-500"><th class="pb-1.5 font-medium">Médico</th><th class="pb-1.5 text-right font-medium">Atendimentos</th><th class="pb-1.5 text-right font-medium">Vermelho/laranja</th></tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${medicos.map(([nome, d]) => `<tr><td class="py-1.5 text-slate-800">${escapeHtml(nome)}</td><td class="py-1.5 text-right tabular-nums">${d.n}</td><td class="py-1.5 text-right tabular-nums text-slate-600">${d.alta}</td></tr>`).join('')}
          </tbody>
        </table>` : '<p class="py-2 text-sm text-slate-400">Sem registros no período.</p>')}
    </div>

    ${painel('Atendimentos nos últimos 6 meses', tendencia())}`;
}

export function init() {
  $('ind-period').addEventListener('change', render);
  render();
}
