import { db } from './firebase-config.js';
import {
  ref, set, push, get, onValue, update, remove
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { emailKey, normalizeEmail } from './utils.js';

/* =========================== PACIENTES =========================== */

export function listenPacientes(onData, onError) {
  return onValue(
    ref(db, 'pacientes'),
    (snap) => {
      const val = snap.val() || {};
      onData(Object.entries(val).map(([id, p]) => ({ id, ...p })));
    },
    onError
  );
}

export async function salvarPaciente(record, id, userEmail) {
  const data = { ...record, updatedAt: Date.now(), atualizadoPor: userEmail || '' };
  if (id) {
    await set(ref(db, `pacientes/${id}`), data);
  } else {
    const novo = push(ref(db, 'pacientes'));
    await set(novo, data);
  }
}

export async function excluirPaciente(id) {
  await remove(ref(db, `pacientes/${id}`));
}

/* ============================ ACESSOS ============================ */

export async function getAcesso(key) {
  const snap = await get(ref(db, `acessos/${key}`));
  return snap.exists() ? snap.val() : null;
}

export function listenAcessos(onData, onError) {
  return onValue(ref(db, 'acessos'), (snap) => onData(snap.val() || {}), onError);
}

// Cria/atualiza o acesso e remove a solicitação pendente (se existir) numa única operação.
export async function concederAcesso({ email, nome, ramal, setor, papel }, adminEmail) {
  const mail = normalizeEmail(email);
  const key = emailKey(mail);
  await update(ref(db), {
    [`acessos/${key}`]: {
      email: mail,
      nome: (nome || '').trim(),
      ramal: (ramal || '').trim(),
      setor: (setor || '').trim(),
      papel: papel === 'admin' ? 'admin' : 'usuario',
      adicionadoPor: normalizeEmail(adminEmail),
      criadoEm: Date.now()
    },
    [`solicitacoes/${key}`]: null
  });
}

export async function removerAcesso(key) {
  await remove(ref(db, `acessos/${key}`));
}

export async function alterarPapel(key, papel) {
  await update(ref(db, `acessos/${key}`), { papel: papel === 'admin' ? 'admin' : 'usuario' });
}

/* ========================== SOLICITAÇÕES ========================== */

export function listenSolicitacoes(onData, onError) {
  return onValue(ref(db, 'solicitacoes'), (snap) => onData(snap.val() || {}), onError);
}

// Pode ser chamada sem login. A chave é o próprio e-mail: só existe 1 solicitação por e-mail.
export async function criarSolicitacao({ nome, email, ramal, setor }) {
  const mail = normalizeEmail(email);
  await set(ref(db, `solicitacoes/${emailKey(mail)}`), {
    email: mail,
    nome: nome.trim(),
    ramal: ramal.trim(),
    setor: setor.trim(),
    criadoEm: Date.now()
  });
}

export async function recusarSolicitacao(key) {
  await remove(ref(db, `solicitacoes/${key}`));
}

/* ========================== CONFIGURAÇÕES ========================== */

// Nó /configuracoes: leitura para usuários logados, escrita só para administradores (regras do banco).
export function listenConfig(onData, onError) {
  return onValue(ref(db, 'configuracoes'), (snap) => onData(snap.val() || {}), onError);
}

export async function salvarConfig(cfg) {
  await update(ref(db, 'configuracoes'), cfg);
}
