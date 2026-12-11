import {
  $, escapeHtml, formatMonthLabel, formatDateBr, formatTime,
  showToast, refreshIcons, todayLocal, dateToLocalStr
} from './utils.js';
import { salvarPaciente, excluirPaciente } from './db.js';
import { confirmarSenha } from './reautenticar.js';

const SPECIALTY_BADGES = {
  'Transplante Renal': 'bg-cyan-50 text-cyan-800 border-cyan-200',
  'Transplante Hepático': 'bg-amber-50 text-amber-800 border-amber-200',
  'Bariátrico': 'bg-violet-50 text-violet-800 border-violet-200'
};

const TRIAGE_META = {
  Vermelho: {
    label: 'Vermelho', subtitle: 'Emergência (0 min)', priority: 1,
    dot: 'bg-red-600',
    badgeBg: 'bg-red-100 text-red-800 border-red-200',
    borderLeft: 'border-l-4 border-l-red-600',
    cardRing: 'ring-red-600 bg-red-50/70'
  },
  Laranja: {
    label: 'Laranja', subtitle: 'Muito Urgente (10 min)', priority: 2,
    dot: 'bg-orange-500',
    badgeBg: 'bg-orange-100 text-orange-800 border-orange-200',
    borderLeft: 'border-l-4 border-l-orange-500',
    cardRing: 'ring-orange-500 bg-orange-50/70'
  },
  Amarelo: {
    label: 'Amarelo', subtitle: 'Urgente (60 min)', priority: 3,
    dot: 'bg-amber-400',
    badgeBg: 'bg-amber-100 text-amber-900 border-amber-200',
    borderLeft: 'border-l-4 border-l-amber-400',
    cardRing: 'ring-amber-400 bg-amber-50/70'
  },
  Verde: {
    label: 'Verde', subtitle: 'Pouco Urgente (120 min)', priority: 4,
    dot: 'bg-emerald-600',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    borderLeft: 'border-l-4 border-l-emerald-600',
    cardRing: 'ring-emerald-600 bg-emerald-50/70'
  },
  Azul: {
    label: 'Azul', subtitle: 'Não Urgente (240 min)', priority: 5,
    dot: 'bg-blue-600',
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
    borderLeft: 'border-l-4 border-l-blue-600',
    cardRing: 'ring-blue-600 bg-blue-50/70'
  }
};

const OUTCOME_BADGES = {
  'Consulta': 'bg-slate-100 text-slate-700 border-slate-200',
  'Encaminhado para o Pronto-Socorro': 'bg-rose-50 text-rose-700 border-rose-200',
  'Encaminhado ao UPA': 'bg-indigo-50 text-indigo-700 border-indigo-200'
};

// ---------- Estado ----------
let patients = [];
let userEmail = '';
let isAdmin = false;
let activeMonthFilter = 'ALL';
let activeColorFilter = 'ALL';
let activeSpecialtyFilter = 'ALL';
let activeOutcomeFilter = 'ALL';
let monthlyCollapsed = false;
let searchQuery = '';
let sortOrder = 'priority';
let pendingDeleteId = null;

// ---------- DOM (preenchido no init) ----------
let el = {};

export function setUser(email) {
  userEmail = email;
}

export function setRole(admin) {
  isAdmin = !!admin;
  renderAll();
}

export function setPatients(list) {
  patients = list;
  renderAll();
}

/* ----------------------- Helpers de dados ----------------------- */

function getPatientDateStr(p) {
  if (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) return p.date;
  return dateToLocalStr(new Date(p.createdAt || Date.now()));
}

function getMonthKey(p) {
  return getPatientDateStr(p).slice(0, 7);
}

function getMonthScopedPatients() {
  if (activeMonthFilter === 'ALL') return patients;
  return patients.filter((p) => getMonthKey(p) === activeMonthFilter);
}

function getFilteredPatients() {
  const q = searchQuery.trim().toLowerCase();
  return getMonthScopedPatients()
    .filter((p) => {
      if (activeColorFilter !== 'ALL' && p.triageColor !== activeColorFilter) return false;
      if (activeSpecialtyFilter !== 'ALL' && p.specialty !== activeSpecialtyFilter) return false;
      if (activeOutcomeFilter !== 'ALL' && p.outcome !== activeOutcomeFilter) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.specialty || ''} ${p.symptoms || ''} ${p.doctor || ''} ${p.examsDetail || ''} ${p.medicationDetail || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortOrder === 'priority') {
        const pa = TRIAGE_META[a.triageColor]?.priority ?? 99;
        const pb = TRIAGE_META[b.triageColor]?.priority ?? 99;
        if (pa !== pb) return pa - pb;
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      if (sortOrder === 'recent') return (b.createdAt || 0) - (a.createdAt || 0);
      return (a.name || '').localeCompare(b.name || '', 'pt-BR');
    });
}

/* --------------------------- Renderização --------------------------- */

function renderMonthlySection() {
  const monthMap = {};
  patients.forEach((p) => {
    const mk = getMonthKey(p);
    if (!monthMap[mk]) {
      monthMap[mk] = {
        key: mk, total: 0,
        Vermelho: 0, Laranja: 0, Amarelo: 0, Verde: 0, Azul: 0,
        exams: 0, meds: 0, consulta: 0, ps: 0, upa: 0
      };
    }
    const m = monthMap[mk];
    m.total++;
    if (m[p.triageColor] !== undefined) m[p.triageColor]++;
    if (p.requestedExams === 'Sim') m.exams++;
    if (p.givenMedication === 'Sim') m.meds++;
    if (p.outcome === 'Consulta') m.consulta++;
    else if (p.outcome === 'Encaminhado para o Pronto-Socorro') m.ps++;
    else if (p.outcome === 'Encaminhado ao UPA') m.upa++;
  });

  const sortedMonths = Object.keys(monthMap).sort((a, b) => b.localeCompare(a));

  const prevVal = activeMonthFilter;
  el.filterMonth.innerHTML = '<option value="ALL">Todos os meses</option>' +
    sortedMonths.map((mk) => `<option value="${mk}">${formatMonthLabel(mk)} (${monthMap[mk].total})</option>`).join('');
  el.filterMonth.value = sortedMonths.includes(prevVal) ? prevVal : 'ALL';
  activeMonthFilter = el.filterMonth.value;

  if (sortedMonths.length === 0) {
    el.monthlyTableBody.innerHTML = `
      <tr><td colspan="12" class="py-4 px-4 text-center text-slate-400">Nenhum dado mensal registrado.</td></tr>`;
    return;
  }

  el.monthlyTableBody.innerHTML = sortedMonths.map((mk) => {
    const m = monthMap[mk];
    const isSelected = activeMonthFilter === mk;
    return `
      <tr data-month="${mk}" class="cursor-pointer transition-colors ${isSelected ? 'bg-teal-50/90 font-semibold' : 'hover:bg-slate-50'}">
        <td class="py-2.5 px-4 whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5 text-slate-900 font-semibold">
            ${isSelected ? '<span class="w-2 h-2 rounded-full bg-teal-600"></span>' : ''}
            ${formatMonthLabel(mk)}
          </span>
        </td>
        <td class="py-2.5 px-3 text-center font-bold text-slate-900">${m.total}</td>
        <td class="py-2.5 px-2 text-center font-semibold text-red-700">${m.Vermelho}</td>
        <td class="py-2.5 px-2 text-center font-semibold text-orange-600">${m.Laranja}</td>
        <td class="py-2.5 px-2 text-center font-semibold text-amber-600">${m.Amarelo}</td>
        <td class="py-2.5 px-2 text-center font-semibold text-emerald-700">${m.Verde}</td>
        <td class="py-2.5 px-2 text-center font-semibold text-blue-700">${m.Azul}</td>
        <td class="py-2.5 px-3 text-center text-slate-700">${m.exams}</td>
        <td class="py-2.5 px-3 text-center text-slate-700">${m.meds}</td>
        <td class="py-2.5 px-3 text-center text-slate-700">${m.consulta}</td>
        <td class="py-2.5 px-3 text-center text-rose-700 font-medium">${m.ps}</td>
        <td class="py-2.5 px-3 text-center text-indigo-700 font-medium">${m.upa}</td>
      </tr>`;
  }).join('');
}

function renderKpis() {
  const scoped = getMonthScopedPatients();
  const counts = { Vermelho: 0, Laranja: 0, Amarelo: 0, Verde: 0, Azul: 0 };
  scoped.forEach((p) => { if (counts[p.triageColor] !== undefined) counts[p.triageColor]++; });

  const total = scoped.length;
  const allActive = activeColorFilter === 'ALL';

  let html = `
    <button type="button" data-color="ALL" class="text-left p-3 rounded-lg border transition-all ${allActive ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'}">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold ${allActive ? 'text-slate-300' : 'text-slate-500'}">Todos</span>
        <span class="w-2.5 h-2.5 rounded-full ${allActive ? 'bg-teal-400' : 'bg-slate-300'}"></span>
      </div>
      <div class="text-xl font-bold mt-1">${total}</div>
      <div class="text-[11px] ${allActive ? 'text-slate-300' : 'text-slate-400'}">Total na triagem</div>
    </button>`;

  ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Azul'].forEach((color) => {
    const meta = TRIAGE_META[color];
    const isActive = activeColorFilter === color;
    html += `
      <button type="button" data-color="${color}" class="text-left p-3 rounded-lg border transition-all ${isActive ? `ring-2 ${meta.cardRing} border-transparent` : 'bg-white border-slate-200 hover:bg-slate-50'}">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-700">${meta.label}</span>
          <span class="w-3 h-3 rounded-full ${meta.dot}"></span>
        </div>
        <div class="text-xl font-bold text-slate-900 mt-1">${counts[color]}</div>
        <div class="text-[11px] text-slate-500 truncate">${meta.subtitle}</div>
      </button>`;
  });

  el.kpiGrid.innerHTML = html;
}

function renderSummary(filteredCount) {
  const scoped = getMonthScopedPatients();
  const examsCount = scoped.filter((p) => p.requestedExams === 'Sim').length;
  const medCount = scoped.filter((p) => p.givenMedication === 'Sim').length;
  const consultaCount = scoped.filter((p) => p.outcome === 'Consulta').length;
  const psCount = scoped.filter((p) => p.outcome === 'Encaminhado para o Pronto-Socorro').length;
  const upaCount = scoped.filter((p) => p.outcome === 'Encaminhado ao UPA').length;
  const monthTag = activeMonthFilter === 'ALL' ? 'Todos os meses' : formatMonthLabel(activeMonthFilter);

  el.operationalSummary.innerHTML = `
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>Exibindo <strong class="text-slate-900">${filteredCount}</strong> de <strong class="text-slate-900">${scoped.length}</strong> registros (${monthTag})</span>
      <span class="hidden sm:inline text-slate-300">|</span>
      <span>Exames solicitados: <strong class="text-slate-800">${examsCount}</strong></span>
      <span>Medicações feitas: <strong class="text-slate-800">${medCount}</strong></span>
    </div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>Consulta: <strong class="text-slate-800">${consultaCount}</strong></span>
      <span>Pronto-Socorro: <strong class="text-rose-700">${psCount}</strong></span>
      <span>UPA: <strong class="text-indigo-700">${upaCount}</strong></span>
    </div>`;

  const hasFilter = activeMonthFilter !== 'ALL' || activeColorFilter !== 'ALL' ||
    activeSpecialtyFilter !== 'ALL' || activeOutcomeFilter !== 'ALL' || searchQuery.trim() !== '';
  el.btnResetFilters.classList.toggle('hidden', !hasFilter);
  el.btnClearSearch.classList.toggle('hidden', searchQuery.trim() === '');
}

function renderTableAndCards() {
  const list = getFilteredPatients();
  renderSummary(list.length);

  if (list.length === 0) {
    el.tableBody.innerHTML = '';
    el.cardsList.innerHTML = '';
    el.emptyState.classList.remove('hidden');
    return;
  }
  el.emptyState.classList.add('hidden');

  el.tableBody.innerHTML = list.map((p) => {
    const meta = TRIAGE_META[p.triageColor] || TRIAGE_META.Verde;
    const outcomeCls = OUTCOME_BADGES[p.outcome] || 'bg-slate-100 text-slate-700 border-slate-200';
    const examsYes = p.requestedExams === 'Sim';
    const medYes = p.givenMedication === 'Sim';

    return `
      <tr class="hover:bg-slate-50/80 transition-colors ${meta.borderLeft}">
        <td class="py-3.5 px-4 whitespace-nowrap align-top">
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.badgeBg}">
            <span class="w-2 h-2 rounded-full ${meta.dot}"></span>${meta.label}
          </span>
          <div class="text-[11px] text-slate-400 mt-1">${formatDateBr(getPatientDateStr(p))} &bull; ${formatTime(p.createdAt)}</div>
        </td>
        <td class="py-3.5 px-4 align-top"><div class="font-semibold text-slate-900">${escapeHtml(p.name)}</div></td>
        <td class="py-3.5 px-4 whitespace-nowrap align-top">
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border ${SPECIALTY_BADGES[p.specialty] || 'bg-slate-100 text-slate-700 border-slate-200'}">
            ${escapeHtml(p.specialty || 'Não informada')}
          </span>
        </td>
        <td class="py-3.5 px-4 align-top max-w-xs"><p class="text-slate-600 text-xs leading-relaxed">${escapeHtml(p.symptoms)}</p></td>
        <td class="py-3.5 px-4 whitespace-nowrap align-top text-slate-700 font-medium text-xs">${escapeHtml(p.doctor)}</td>
        <td class="py-3.5 px-4 align-top">
          <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${examsYes ? 'bg-teal-50 text-teal-800 border border-teal-200' : 'bg-slate-100 text-slate-500'}">${examsYes ? 'Sim' : 'Não'}</span>
          ${examsYes && p.examsDetail ? `<div class="text-[11px] text-slate-500 mt-1 max-w-[160px]">${escapeHtml(p.examsDetail)}</div>` : ''}
        </td>
        <td class="py-3.5 px-4 align-top">
          <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${medYes ? 'bg-sky-50 text-sky-800 border border-sky-200' : 'bg-slate-100 text-slate-500'}">${medYes ? 'Sim' : 'Não'}</span>
          ${medYes && p.medicationDetail ? `<div class="text-[11px] text-slate-500 mt-1 max-w-[160px]">${escapeHtml(p.medicationDetail)}</div>` : ''}
        </td>
        <td class="py-3.5 px-4 whitespace-nowrap align-top">
          <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium border ${outcomeCls}">${escapeHtml(p.outcome)}</span>
        </td>
        <td class="py-3.5 px-4 whitespace-nowrap align-top text-right">
          <div class="inline-flex items-center gap-1">
            <button type="button" data-action="edit" data-id="${escapeHtml(p.id)}" class="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors" title="Editar">
              <i data-lucide="pencil" class="w-4 h-4"></i>
            </button>
            ${isAdmin ? `<button type="button" data-action="delete" data-id="${escapeHtml(p.id)}" class="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Excluir">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>` : ''}
          </div>
        </td>
      </tr>`;
  }).join('');

  el.cardsList.innerHTML = list.map((p) => {
    const meta = TRIAGE_META[p.triageColor] || TRIAGE_META.Verde;
    const outcomeCls = OUTCOME_BADGES[p.outcome] || 'bg-slate-100 text-slate-700 border-slate-200';
    const examsYes = p.requestedExams === 'Sim';
    const medYes = p.givenMedication === 'Sim';

    return `
      <article class="bg-white border border-slate-200 rounded-lg p-4 ${meta.borderLeft} space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badgeBg}">
                <span class="w-2 h-2 rounded-full ${meta.dot}"></span>${meta.label}
              </span>
              <span class="text-[11px] text-slate-400">${formatDateBr(getPatientDateStr(p))} &bull; ${formatTime(p.createdAt)}</span>
            </div>
            <h3 class="text-sm font-bold text-slate-900 mt-1.5">${escapeHtml(p.name)}</h3>
            <span class="inline-flex items-center mt-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${SPECIALTY_BADGES[p.specialty] || 'bg-slate-100 text-slate-700 border-slate-200'}">
              ${escapeHtml(p.specialty || 'Não informada')}
            </span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-action="edit" data-id="${escapeHtml(p.id)}" class="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg" aria-label="Editar">
              <i data-lucide="pencil" class="w-4 h-4"></i>
            </button>
            ${isAdmin ? `<button type="button" data-action="delete" data-id="${escapeHtml(p.id)}" class="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg" aria-label="Excluir">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>` : ''}
          </div>
        </div>

        <p class="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
          <span class="font-semibold text-slate-700">Sintomas:</span> ${escapeHtml(p.symptoms)}
        </p>

        <div class="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span class="text-slate-400 block text-[11px]">Médico</span>
            <span class="font-medium text-slate-800">${escapeHtml(p.doctor)}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[11px]">Desfecho</span>
            <span class="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${outcomeCls}">${escapeHtml(p.outcome)}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[11px]">Pediu Exames?</span>
            <span class="font-medium ${examsYes ? 'text-teal-700' : 'text-slate-600'}">${examsYes ? 'Sim' : 'Não'}</span>
            ${examsYes && p.examsDetail ? `<span class="block text-[11px] text-slate-500">${escapeHtml(p.examsDetail)}</span>` : ''}
          </div>
          <div>
            <span class="text-slate-400 block text-[11px]">Fez Medicação?</span>
            <span class="font-medium ${medYes ? 'text-sky-700' : 'text-slate-600'}">${medYes ? 'Sim' : 'Não'}</span>
            ${medYes && p.medicationDetail ? `<span class="block text-[11px] text-slate-500">${escapeHtml(p.medicationDetail)}</span>` : ''}
          </div>
        </div>
      </article>`;
  }).join('');
}

function renderAll() {
  if (!el.tableBody) return; // ainda não inicializado
  renderMonthlySection();
  renderKpis();
  renderTableAndCards();
  refreshIcons();
}

/* ----------------------------- Modais ----------------------------- */

function toggleConditionalInputs() {
  const examsVal = document.querySelector('input[name="requestedExams"]:checked')?.value;
  const medVal = document.querySelector('input[name="givenMedication"]:checked')?.value;
  el.fieldExamsDetail.classList.toggle('hidden', examsVal !== 'Sim');
  el.fieldMedicationDetail.classList.toggle('hidden', medVal !== 'Sim');
}

function openPatientModal(patient) {
  el.patientForm.reset();
  if (patient) {
    el.modalTitle.textContent = 'Editar Registro de Triagem';
    el.fieldId.value = patient.id;
    el.fieldName.value = patient.name || '';
    el.fieldSpecialty.value = patient.specialty || 'Transplante Renal';
    el.fieldDoctor.value = patient.doctor || '';
    el.fieldDate.value = getPatientDateStr(patient);
    el.fieldSymptoms.value = patient.symptoms || '';
    el.fieldOutcome.value = patient.outcome || 'Consulta';
    el.fieldExamsDetail.value = patient.examsDetail || '';
    el.fieldMedicationDetail.value = patient.medicationDetail || '';

    const colorRadio = document.querySelector(`input[name="triageColor"][value="${patient.triageColor}"]`);
    if (colorRadio) colorRadio.checked = true;
    const examRadio = document.querySelector(`input[name="requestedExams"][value="${patient.requestedExams || 'Não'}"]`);
    if (examRadio) examRadio.checked = true;
    const medRadio = document.querySelector(`input[name="givenMedication"][value="${patient.givenMedication || 'Não'}"]`);
    if (medRadio) medRadio.checked = true;
  } else {
    el.modalTitle.textContent = 'Novo Registro de Triagem';
    el.fieldId.value = '';
    el.fieldDate.value = todayLocal();
    const defaultColor = document.querySelector('input[name="triageColor"][value="Verde"]');
    if (defaultColor) defaultColor.checked = true;
  }
  toggleConditionalInputs();
  el.patientModal.classList.remove('hidden');
  refreshIcons();
  setTimeout(() => el.fieldName.focus(), 50);
}

function closePatientModal() {
  el.patientModal.classList.add('hidden');
}

function openDeleteModal(id) {
  const p = patients.find((item) => item.id === id);
  if (!p) return;
  pendingDeleteId = id;
  el.deleteModalText.textContent = `Tem certeza que deseja remover "${p.name}" da lista de triagem?`;
  el.deleteModal.classList.remove('hidden');
}

function closeDeleteModal() {
  pendingDeleteId = null;
  el.deleteModal.classList.add('hidden');
}

function resetAllFilters() {
  activeMonthFilter = 'ALL';
  activeColorFilter = 'ALL';
  activeSpecialtyFilter = 'ALL';
  activeOutcomeFilter = 'ALL';
  searchQuery = '';
  el.searchInput.value = '';
  el.filterMonth.value = 'ALL';
  el.filterSpecialty.value = 'ALL';
  el.filterOutcome.value = 'ALL';
  renderAll();
}

/* ------------------------------ CSV ------------------------------ */

function exportCsv() {
  const list = getFilteredPatients();
  if (list.length === 0) {
    showToast('Nenhum registro para exportar.');
    return;
  }
  const headers = [
    'Classificação', 'Nome do Paciente', 'Especialidade', 'Sintomas Apresentados',
    'Médico que Atendeu', 'Pediu Exames', 'Detalhes dos Exames', 'Fez Medicação',
    'Detalhes da Medicação', 'Desfecho', 'Data', 'Mês/Ano', 'Horário'
  ];
  const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = list.map((p) => [
    p.triageColor, p.name, p.specialty || '', p.symptoms, p.doctor,
    p.requestedExams, p.examsDetail || '', p.givenMedication, p.medicationDetail || '',
    p.outcome, formatDateBr(getPatientDateStr(p)), formatMonthLabel(getMonthKey(p)),
    formatTime(p.createdAt)
  ].map(csvCell).join(';'));

  const csvContent = '\uFEFF' + [headers.map(csvCell).join(';'), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `triagem_pacientes_${todayLocal()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Arquivo CSV exportado.');
}

/* ----------------------------- Salvar ----------------------------- */

async function handleSubmit(e) {
  e.preventDefault();
  const id = el.fieldId.value.trim();
  const existing = id ? patients.find((p) => p.id === id) : null;
  const requestedExams = document.querySelector('input[name="requestedExams"]:checked')?.value || 'Não';
  const givenMedication = document.querySelector('input[name="givenMedication"]:checked')?.value || 'Não';

  const record = {
    triageColor: document.querySelector('input[name="triageColor"]:checked')?.value || 'Verde',
    name: el.fieldName.value.trim(),
    specialty: el.fieldSpecialty.value,
    doctor: el.fieldDoctor.value.trim(),
    symptoms: el.fieldSymptoms.value.trim(),
    requestedExams,
    examsDetail: requestedExams === 'Sim' ? el.fieldExamsDetail.value.trim() : '',
    givenMedication,
    medicationDetail: givenMedication === 'Sim' ? el.fieldMedicationDetail.value.trim() : '',
    outcome: el.fieldOutcome.value,
    date: el.fieldDate.value || todayLocal(),
    createdAt: existing?.createdAt || Date.now(),
    criadoPor: existing?.criadoPor || userEmail
  };

  el.btnSave.disabled = true;
  try {
    await salvarPaciente(record, id || null, userEmail);
    showToast(id ? 'Registro atualizado.' : 'Paciente cadastrado na triagem.');
    closePatientModal();
  } catch (err) {
    console.error(err);
    showToast('Não foi possível salvar. Verifique sua conexão e permissões.', true);
  } finally {
    el.btnSave.disabled = false;
  }
}

async function confirmDelete() {
  if (!pendingDeleteId) return;
  const id = pendingDeleteId;
  try {
    if (!(await confirmarSenha('A exclusão do registro não pode ser desfeita.'))) return;
    const alvo = patients.find((p) => p.id === id);
    await excluirPaciente(id, userEmail, alvo?.name);
    closeDeleteModal();
    showToast('Registro excluído.');
  } catch (err) {
    console.error(err);
    showToast('Não foi possível excluir.', true);
  }
}

/* ------------------------------ Init ------------------------------ */

export function init() {
  el = {
    monthlyTableBody: $('monthly-table-body'),
    monthlySummaryBody: $('monthly-summary-body'),
    btnToggleMonthly: $('btn-toggle-monthly'),
    kpiGrid: $('triage-kpi-grid'),
    operationalSummary: $('operational-summary'),
    tableBody: $('patients-table-body'),
    cardsList: $('patients-cards-list'),
    emptyState: $('empty-state'),
    searchInput: $('search-input'),
    btnClearSearch: $('btn-clear-search'),
    filterMonth: $('filter-month'),
    filterSpecialty: $('filter-specialty'),
    filterOutcome: $('filter-outcome'),
    sortSelect: $('sort-order'),
    btnResetFilters: $('btn-reset-filters'),
    patientModal: $('patient-modal'),
    modalTitle: $('modal-title'),
    patientForm: $('patient-form'),
    fieldId: $('field-id'),
    fieldName: $('field-name'),
    fieldSpecialty: $('field-specialty'),
    fieldDoctor: $('field-doctor'),
    fieldDate: $('field-date'),
    fieldSymptoms: $('field-symptoms'),
    fieldExamsDetail: $('field-exams-detail'),
    fieldMedicationDetail: $('field-medication-detail'),
    fieldOutcome: $('field-outcome'),
    btnSave: $('btn-save-patient'),
    deleteModal: $('delete-modal'),
    deleteModalText: $('delete-modal-text')
  };

  el.kpiGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-color]');
    if (!btn) return;
    const color = btn.getAttribute('data-color');
    activeColorFilter = activeColorFilter === color && color !== 'ALL' ? 'ALL' : color;
    renderAll();
  });

  el.searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderTableAndCards();
    refreshIcons();
  });

  el.btnClearSearch.addEventListener('click', () => {
    searchQuery = '';
    el.searchInput.value = '';
    renderTableAndCards();
    refreshIcons();
  });

  el.monthlyTableBody.addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-month]');
    if (!row) return;
    const mk = row.getAttribute('data-month');
    activeMonthFilter = activeMonthFilter === mk ? 'ALL' : mk;
    el.filterMonth.value = activeMonthFilter;
    renderAll();
  });

  el.btnToggleMonthly.addEventListener('click', () => {
    monthlyCollapsed = !monthlyCollapsed;
    el.monthlySummaryBody.classList.toggle('hidden', monthlyCollapsed);
    el.btnToggleMonthly.textContent = monthlyCollapsed ? 'Mostrar resumo' : 'Ocultar resumo';
  });

  el.filterMonth.addEventListener('change', (e) => { activeMonthFilter = e.target.value; renderAll(); });
  el.filterSpecialty.addEventListener('change', (e) => { activeSpecialtyFilter = e.target.value; renderTableAndCards(); refreshIcons(); });
  el.filterOutcome.addEventListener('change', (e) => { activeOutcomeFilter = e.target.value; renderTableAndCards(); refreshIcons(); });
  el.sortSelect.addEventListener('change', (e) => { sortOrder = e.target.value; renderTableAndCards(); refreshIcons(); });

  el.btnResetFilters.addEventListener('click', resetAllFilters);
  $('btn-empty-reset').addEventListener('click', resetAllFilters);
  $('btn-empty-add').addEventListener('click', () => openPatientModal(null));
  $('btn-new-patient').addEventListener('click', () => openPatientModal(null));
  $('btn-export-csv').addEventListener('click', exportCsv);

  function handleListAction(e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const id = btn.getAttribute('data-id');
    if (action === 'edit') {
      const patient = patients.find((p) => p.id === id);
      if (patient) openPatientModal(patient);
    } else if (action === 'delete') {
      openDeleteModal(id);
    }
  }
  el.tableBody.addEventListener('click', handleListAction);
  el.cardsList.addEventListener('click', handleListAction);

  document.querySelectorAll('input[name="requestedExams"], input[name="givenMedication"]').forEach((input) => {
    input.addEventListener('change', toggleConditionalInputs);
  });

  el.patientForm.addEventListener('submit', handleSubmit);

  $('btn-close-modal').addEventListener('click', closePatientModal);
  $('btn-cancel-modal').addEventListener('click', closePatientModal);
  el.patientModal.addEventListener('click', (e) => { if (e.target === el.patientModal) closePatientModal(); });

  $('btn-cancel-delete').addEventListener('click', closeDeleteModal);
  $('btn-confirm-delete').addEventListener('click', confirmDelete);
  el.deleteModal.addEventListener('click', (e) => { if (e.target === el.deleteModal) closeDeleteModal(); });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!el.patientModal.classList.contains('hidden')) closePatientModal();
    if (!el.deleteModal.classList.contains('hidden')) closeDeleteModal();
    const req = $('request-modal');
    if (!req.classList.contains('hidden')) req.classList.add('hidden');
  });

  renderAll();
}
