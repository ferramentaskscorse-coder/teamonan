import { collection, doc, setDoc, getDoc, writeBatch, deleteField, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

// Dados sensíveis ficam em "studentsPrivate" (mesmo id do aluno), legíveis
// só pela equipe e pelo próprio dono. Em "students" ficam só os campos
// públicos (nome, unidade, período, grau, tipo, status...).
export const PRIVATE_FIELDS = [
  "cpf",
  "dataNascimento",
  "responsavelNome",
  "responsavelDocTipo",
  "responsavelDocNumero",
  "responsavelDocFoto",
  "autorizacaoResponsavelFoto",
  "docFoto",
  "termosAceitos",
  "termosAceitosEm",
  "localizacaoAceita",
  "localizacaoAceitaEm",
  "termoLocalizacao",
];

export function splitStudent(data) {
  const pub = {};
  const priv = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (PRIVATE_FIELDS.includes(k)) priv[k] = v;
    else pub[k] = v;
  }
  return { pub, priv };
}

// Cria aluno + parte privada de forma atômica. Retorna o id.
export async function createStudent(data) {
  const ref = doc(collection(db, "students"));
  const { pub, priv } = splitStudent(data);
  const batch = writeBatch(db);
  batch.set(ref, pub);
  const privData = { ...priv };
  if (pub.uid) privData.uid = pub.uid;
  if (Object.keys(privData).length) batch.set(doc(db, "studentsPrivate", ref.id), privData);
  await batch.commit();
  return ref.id;
}

export async function updateStudent(id, data) {
  const { pub, priv } = splitStudent(data);
  const batch = writeBatch(db);
  if (Object.keys(pub).length) batch.update(doc(db, "students", id), pub);
  if (Object.keys(priv).length) batch.set(doc(db, "studentsPrivate", id), priv, { merge: true });
  await batch.commit();
}

export async function deleteStudent(id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "students", id));
  batch.delete(doc(db, "studentsPrivate", id));
  await batch.commit();
}

// Une as listas (público + privado) para a equipe continuar usando s.cpf etc.
export function mergeStudents(students, privList) {
  const byId = {};
  for (const p of privList) byId[p.id] = p;
  return students.map((s) => {
    const p = byId[s.id];
    if (!p) return s;
    const { id, ...rest } = p;
    return { ...rest, ...s };
  });
}


// Aprova um cadastro. Se for professor e já tiver login, libera também o
// acesso de professor (roles/{uid}).
export async function approveStudent(s) {
  const batch = writeBatch(db);
  batch.update(doc(db, "students", s.id), { status: "aprovado", approvedAt: serverTimestamp() });
  if (s.tipo === "professor" && s.uid) {
    batch.set(doc(db, "roles", s.uid), { role: "professor", studentId: s.id, grantedAt: serverTimestamp() });
  }
  await batch.commit();
}

// Bloqueia o acesso (cadeado na aba Alunos e Professores): o cadastro fica
// com status "bloqueado" (não marca presença nem aparece nas listas de
// presença) e, se for professor com login, perde o acesso de professor.
export async function bloquearStudent(s, motivo) {
  const batch = writeBatch(db);
  batch.update(doc(db, "students", s.id), {
    status: "bloqueado",
    bloqueadoEm: serverTimestamp(),
    bloqueadoMotivo: (motivo || "").trim(),
  });
  if (s.uid) {
    const role = await getDoc(doc(db, "roles", s.uid));
    if (role.exists() && role.data().role === "professor") batch.delete(doc(db, "roles", s.uid));
  }
  await batch.commit();
}

// Desbloqueia: volta a aprovado e, se for professor com login, devolve o acesso.
export async function desbloquearStudent(s) {
  const batch = writeBatch(db);
  batch.update(doc(db, "students", s.id), { status: "aprovado", bloqueadoEm: deleteField(), bloqueadoMotivo: deleteField() });
  if (s.tipo === "professor" && s.uid) {
    batch.set(doc(db, "roles", s.uid), { role: "professor", studentId: s.id, grantedAt: serverTimestamp() });
  }
  await batch.commit();
}

// Quem recusa um cadastro feito pelo admin aparece para a pessoa como o mestre.
export const NOME_MESTRE = "mestre Onan";

// Recusa um cadastro pendente: guarda o motivo (opcional) em recusas/{uid}
// para a pessoa ver ao entrar de novo, e apaga o cadastro. "por" diz quem
// recusou: { tipo: "admin" } ou { tipo: "professor", nome, unidade }.
export async function rejectStudent(s, motivo, por) {
  if (s.uid) {
    try {
      await setDoc(doc(db, "recusas", s.uid), {
        motivo: (motivo || "").trim(),
        recusadoPorTipo: por.tipo,
        recusadoPorNome: por.tipo === "professor" ? por.nome || "" : NOME_MESTRE,
        recusadoPorUnidade: por.tipo === "professor" ? por.unidade || "" : "",
        nomeCadastro: s.name || "",
        recusadoEm: serverTimestamp(),
      });
    } catch (e) {
      // se as regras novas ainda não foram publicadas, a recusa segue mesmo assim
      console.error("Falha ao salvar o motivo da recusa", e);
    }
  }
  await deleteStudent(s.id);
}

// O Mestre Onan usa a conta de admin (não tem cadastro de aluno/professor),
// mas precisa aparecer como professor (grau Preto) nas listas de presença.
// As aulas com ele ficam com teacherId = MESTRE_ID.
export const MESTRE_ID = "mestre-onan";
export const MESTRE = { id: MESTRE_ID, name: "Mestre Onan", tipo: "professor", grau: "Preto", status: "aprovado" };

// Professores para escolher na presença: Mestre Onan primeiro, depois os
// cadastrados (em ordem alfabética). Bloqueados ficam de fora, a não ser que
// incluirBloqueados seja true (ex.: filtro do Painel, para ver o histórico).
export function professoresComMestre(students, incluirBloqueados = false) {
  const cadastrados = students
    .filter((s) => s.tipo === "professor" && s.id !== MESTRE_ID && (incluirBloqueados || s.status !== "bloqueado"))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR"));
  return [MESTRE, ...cadastrados];
}

export function nomeProfessor(teacherId, students) {
  if (teacherId === MESTRE_ID) return MESTRE.name;
  return students.find((s) => s.id === teacherId)?.name || "—";
}
