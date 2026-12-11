import {
  $, escapeHtml, emailKey, normalizeEmail, isValidEmail,
  showToast, refreshIcons, formatDateTime
} from './utils.js';
import {
  concederAcesso, recusarSolicitacao, removerAcesso, alterarPapel, salvarConfig,
  registrarHistorico, limparHistorico, importarPacientes
} from './db.js';
import { carregarPrefs, salvarPrefs, aplicarPrefs } from './preferencias.js';
import { confirmarSenha } from './reautenticar.js';

let acessos = {};
let solicitacoes = {};
let ctx = { email: '' };

export function setContext(c) {
  ctx = c;
}

export function setAcessos(map) {
  acessos = map || {};
  renderAcessos();
}

export function setSolicitacoes(map) {
  solicitacoes = map || {};
  renderSolicitacoes();
}

export function reset() {
  acessos = {};
  solicitacoes = {};
  renderAcessos();
  renderSolicitacoes();
}

// O próprio usuário logado e contas protegidas (marcadas "isento" no console) não podem
// ser removidas/rebaixadas por aqui.
function isProtected(key) {
  return key === emailKey(ctx.email) || acessos[key]?.isento === true;
}

/* --------------------------- Solicitações --------------------------- */

function renderSolicitacoes() {
  const entries = Object.entries(solicitacoes)
    .sort((a, b) => (a[1].criadoEm || 0) - (b[1].criadoEm || 0));

  $('solicitacoes-count').textContent = entries.length;

  const badge = $('tab-config-badge');
  badge.textContent = entries.length;
  badge.classList.toggle('hidden', entries.length === 0);
  badge.classList.toggle('inline-flex', entries.length > 0);

  const box = $('solicitacoes-list');
  if (entries.length === 0) {
    box.innerHTML = '<p class="px-4 py-6 text-xs text-slate-400 text-center">Nenhuma solicitação pendente.</p>';
    return;
  }

  box.innerHTML = entries.map(([key, s]) => `
    <div class="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3" data-card data-key="${escapeHtml(key)}">
      <div class="min-w-0 space-y-0.5">
        <div class="text-sm font-semibold text-slate-900">${escapeHtml(s.nome)}</div>
        <div class="text-xs text-slate-600">${escapeHtml(s.email)}</div>
        <div class="text-[11px] text-slate-500">
          Ramal: <strong>${escapeHtml(s.ramal)}</strong> &bull; Setor: <strong>${escapeHtml(s.setor)}</strong>
          &bull; ${formatDateTime(s.criadoEm)}
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <select data-role class="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500">
          <option value="usuario">Usuário</option>
          <option value="admin">Administrador</option>
        </select>
        <button type="button" data-action="approve" class="px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors">Aprovar</button>
        <button type="button" data-action="reject" class="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors">Recusar</button>
      </div>
    </div>`).join('');
}

async function handleSolicitacaoAction(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const card = btn.closest('[data-card]');
  const key = card.getAttribute('data-key');
  const s = solicitacoes[key];
  if (!s) return;

  btn.disabled = true;
  try {
    if (btn.dataset.action === 'approve') {
      const papel = card.querySelector('[data-role]').value;
      await concederAcesso({ ...s, papel }, ctx.email);
      registrarHistorico('acesso_liberado', s.email, ctx.email);
      showToast(`Acesso liberado para ${s.email}.`);
    } else if (btn.dataset.action === 'reject') {
      if (!confirm(`Recusar a solicitação de ${s.nome} (${s.email})?`)) return;
      await recusarSolicitacao(key);
      registrarHistorico('solicitacao_recusada', s.email, ctx.email);
      showToast('Solicitação recusada.');
    }
  } catch (err) {
    console.error(err);
    showToast('Não foi possível concluir a ação.', true);
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------------ Acessos ------------------------------ */

function renderAcessos() {
  const entries = Object.entries(acessos)
    .sort((a, b) => (a[1].nome || a[1].email || '').localeCompare(b[1].nome || b[1].email || '', 'pt-BR'));

  $('acessos-count').textContent = entries.length;

  const body = $('acessos-list');
  if (entries.length === 0) {
    body.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">Nenhum usuário liberado.</td></tr>';
    return;
  }

  body.innerHTML = entries.map(([key, a]) => {
    const locked = isProtected(key);
    return `
      <tr data-key="${escapeHtml(key)}" class="hover:bg-slate-50/70">
        <td class="py-2.5 px-4 font-medium text-slate-900">${escapeHtml(a.nome) || '<span class="text-slate-400">—</span>'}</td>
        <td class="py-2.5 px-3 text-slate-700">${escapeHtml(a.email)}</td>
        <td class="py-2.5 px-3 text-slate-600">${escapeHtml(a.ramal) || '—'}</td>
        <td class="py-2.5 px-3 text-slate-600">${escapeHtml(a.setor) || '—'}</td>
        <td class="py-2.5 px-3">
          <select data-action="role" ${locked ? 'disabled' : ''} class="text-xs bg-white border border-slate-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-500">
            <option value="usuario" ${a.papel !== 'admin' ? 'selected' : ''}>Usuário</option>
            <option value="admin" ${a.papel === 'admin' ? 'selected' : ''}>Administrador</option>
          </select>
        </td>
        <td class="py-2.5 px-3 text-right">
          ${locked
            ? '<span class="text-[11px] text-slate-400">protegido</span>'
            : `<button type="button" data-action="remove" class="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Remover acesso">
                 <i data-lucide="trash-2" class="w-4 h-4"></i>
               </button>`}
        </td>
      </tr>`;
  }).join('');

  refreshIcons();
}

async function handleAcessoClick(e) {
  const btn = e.target.closest('button[data-action="remove"]');
  if (!btn) return;
  const key = btn.closest('tr').getAttribute('data-key');
  const a = acessos[key];
  if (!a || isProtected(key)) return;
  if (!confirm(`Remover o acesso de ${a.email}?`)) return;
  if (!(await confirmarSenha('Remover um acesso não pode ser desfeito.'))) return;
  try {
    await removerAcesso(key);
    registrarHistorico('acesso_removido', a.email, ctx.email);
    showToast('Acesso removido.');
  } catch (err) {
    console.error(err);
    showToast('Não foi possível remover o acesso.', true);
  }
}

async function handleAcessoChange(e) {
  const select = e.target.closest('select[data-action="role"]');
  if (!select) return;
  const key = select.closest('tr').getAttribute('data-key');
  if (isProtected(key)) return;
  try {
    await alterarPapel(key, select.value);
    registrarHistorico('perfil_alterado', `${acessos[key]?.email || key} → ${select.value}`, ctx.email);
    showToast('Perfil atualizado.');
  } catch (err) {
    console.error(err);
    showToast('Não foi possível alterar o perfil.', true);
    renderAcessos();
  }
}

/* ------------------------ Liberar e-mail manual ------------------------ */

async function handleAddAccess(e) {
  e.preventDefault();
  const email = normalizeEmail($('acc-email').value);
  if (!isValidEmail(email)) return showToast('Informe um e-mail válido.', true);

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await concederAcesso({
      email,
      nome: $('acc-nome').value,
      ramal: $('acc-ramal').value,
      setor: $('acc-setor').value,
      papel: $('acc-papel').value
    }, ctx.email);
    e.target.reset();
    registrarHistorico('acesso_liberado', email, ctx.email);
    showToast(`Acesso liberado para ${email}.`);
  } catch (err) {
    console.error(err);
    showToast('Não foi possível liberar o acesso.', true);
  } finally {
    btn.disabled = false;
  }
}

/* ------------- Aparência, segurança, histórico e dados ------------- */

let pacientes = [];
let historico = [];
let paletaAtual = 'marrom';

const ROTULOS = {
  login: 'Login', login_google: 'Login com Google', logout: 'Logout',
  sessao_inativa: 'Sessão encerrada por inatividade',
  paciente_criado: 'Paciente cadastrado', paciente_editado: 'Paciente editado', paciente_excluido: 'Paciente excluído',
  acesso_liberado: 'Acesso liberado', acesso_removido: 'Acesso removido', perfil_alterado: 'Perfil alterado',
  solicitacao_recusada: 'Solicitação recusada', backup_importado: 'Backup importado', historico_limpo: 'Histórico limpo'
};

export function setPatients(list) {
  pacientes = list || [];
  $('backup-count').textContent = pacientes.length;
}

export function setConfig(cfg) {
  $('cfg-idle').value = String(cfg.inatividadeMin || 6);
  $('cfg-aviso').value = String(cfg.avisoSeg || 60);
  $('cfg-exigir-senha').checked = cfg.exigirSenha !== false;
}

export function setHistorico(lista) {
  historico = lista || [];
  renderHistorico();
}

export function setAdmin(admin) {
  document.querySelectorAll('[data-admin]').forEach((el) => el.classList.toggle('hidden', !admin));
  abrirSecao(admin ? 'acessos' : 'aparencia');
}

function renderHistorico() {
  const filtro = $('hist-filtro').value;
  const lista = historico.filter((h) => filtro === 'ALL' || h.acao === filtro);
  $('hist-count').textContent = lista.length;
  $('hist-list').innerHTML = lista.length === 0
    ? '<tr><td colspan="4" class="px-4 py-6 text-center text-slate-400">Nenhum registro.</td></tr>'
    : lista.map((h) => `
      <tr class="hover:bg-slate-50/70">
        <td class="py-2 px-4 whitespace-nowrap text-slate-600">${formatDateTime(h.em)}</td>
        <td class="py-2 px-3 text-slate-800">${escapeHtml(h.usuario)}</td>
        <td class="py-2 px-3 whitespace-nowrap font-medium text-slate-900">${escapeHtml(ROTULOS[h.acao] || h.acao)}</td>
        <td class="py-2 px-3 text-slate-600">${escapeHtml(h.detalhe) || '—'}</td>
      </tr>`).join('');
}

async function limparHist() {
  if (!confirm('Apagar todo o histórico de atividades?')) return;
  if (!(await confirmarSenha('Apagar o histórico não pode ser desfeito.'))) return;
  try {
    await limparHistorico();
    registrarHistorico('historico_limpo', '', ctx.email);
    showToast('Histórico apagado.');
  } catch (err) {
    console.error(err);
    showToast('Não foi possível apagar o histórico.', true);
  }
}

async function salvarSeguranca(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await salvarConfig({
      inatividadeMin: Number($('cfg-idle').value),
      avisoSeg: Number($('cfg-aviso').value),
      exigirSenha: $('cfg-exigir-senha').checked
    });
    showToast('Configurações de segurança salvas.');
  } catch (err) {
    console.error(err);
    showToast('Não foi possível salvar. Confira as regras do banco para o nó "configuracoes".', true);
  } finally {
    btn.disabled = false;
  }
}

function marcarPaleta() {
  document.querySelectorAll('[data-paleta]').forEach((b) => {
    const ativa = b.dataset.paleta === paletaAtual;
    b.classList.toggle('ring-2', ativa);
    b.classList.toggle('ring-teal-600', ativa);
    b.setAttribute('aria-pressed', ativa);
  });
}

function salvarAparencia() {
  salvarPrefs({
    tema: $('pref-tema').value,
    paleta: paletaAtual,
    barra: $('pref-barra').value,
    densidade: $('pref-densidade').value,
    ordenacao: $('pref-ordenacao').value,
    ocultarResumo: $('pref-resumo').checked,
    guiaIndicadores: $('pref-guia-indicadores').checked,
    guiaProtocolo: $('pref-guia-protocolo').checked
  });
  aplicarPrefs();
  marcarPaleta();
}

function baixarBackup() {
  const dados = { geradoEm: new Date().toISOString(), total: pacientes.length, pacientes };
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `triagem_backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Backup baixado.');
}

async function importarBackup(e) {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    const lista = Array.isArray(dados) ? dados : dados.pacientes;
    const validos = (Array.isArray(lista) ? lista : []).filter((p) => p && typeof p === 'object'
      && p.name && p.triageColor && p.symptoms && p.doctor && p.outcome);
    if (validos.length === 0) return showToast('O arquivo não tem registros válidos.', true);
    if (validos.length > 2000) return showToast('Arquivo grande demais (máximo de 2000 registros).', true);
    if (!confirm(`Importar ${validos.length} registros? Os que tiverem o mesmo identificador serão sobrescritos.`)) return;
    if (!(await confirmarSenha('A importação altera os dados dos pacientes.'))) return;
    await importarPacientes(validos, ctx.email);
    registrarHistorico('backup_importado', `${validos.length} registros`, ctx.email);
    showToast(`${validos.length} registros importados.`);
  } catch (err) {
    console.error(err);
    showToast('Não foi possível importar o arquivo.', true);
  }
}

const NAV_ATIVO = ['bg-white', 'border-slate-200', 'text-slate-900', 'font-semibold'];
const NAV_INATIVO = ['border-transparent', 'text-slate-600', 'hover:bg-white/60'];

function abrirSecao(nome) {
  document.querySelectorAll('[data-cfg]').forEach((btn) => {
    const ativo = btn.dataset.cfg === nome;
    $(`cfg-${btn.dataset.cfg}`).classList.toggle('hidden', !ativo);
    NAV_ATIVO.forEach((c) => btn.classList.toggle(c, ativo));
    NAV_INATIVO.forEach((c) => btn.classList.toggle(c, !ativo));
  });
}

/* -------------------------------- Init -------------------------------- */

export function init() {
  $('solicitacoes-list').addEventListener('click', handleSolicitacaoAction);
  $('acessos-list').addEventListener('click', handleAcessoClick);
  $('acessos-list').addEventListener('change', handleAcessoChange);
  $('access-form').addEventListener('submit', handleAddAccess);

  document.querySelectorAll('[data-cfg]').forEach((btn) => {
    btn.addEventListener('click', () => abrirSecao(btn.dataset.cfg));
  });
  $('cfg-form').addEventListener('submit', salvarSeguranca);
  $('btn-backup').addEventListener('click', baixarBackup);
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', importarBackup);
  $('btn-hist-clear').addEventListener('click', limparHist);

  $('hist-filtro').innerHTML = '<option value="ALL">Todas as ações</option>' +
    Object.entries(ROTULOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('hist-filtro').addEventListener('change', renderHistorico);

  const p = carregarPrefs();
  paletaAtual = p.paleta;
  $('pref-tema').value = p.tema;
  $('pref-barra').value = p.barra;
  $('pref-densidade').value = p.densidade;
  $('pref-ordenacao').value = p.ordenacao;
  $('pref-resumo').checked = p.ocultarResumo;
  $('pref-guia-indicadores').checked = p.guiaIndicadores;
  $('pref-guia-protocolo').checked = p.guiaProtocolo;
  ['pref-tema', 'pref-barra', 'pref-densidade', 'pref-ordenacao', 'pref-resumo',
    'pref-guia-indicadores', 'pref-guia-protocolo'].forEach((id) => $(id).addEventListener('change', salvarAparencia));
  document.querySelectorAll('[data-paleta]').forEach((b) => {
    b.addEventListener('click', () => { paletaAtual = b.dataset.paleta; salvarAparencia(); });
  });
  marcarPaleta();

  abrirSecao('aparencia');
}
