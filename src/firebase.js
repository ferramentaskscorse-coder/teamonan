import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc, writeBatch, serverTimestamp, deleteField } from "firebase/firestore";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  verifyBeforeUpdateEmail,
} from "firebase/auth";

// Todas essas chaves vêm do arquivo .env (veja .env.example).
// São "públicas" no sentido de que não são secretas — quem protege os
// dados são as Firestore/Storage Security Rules, não essas chaves.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// ---------------------------------------------------------------------------
// Modo ADMIN — login real (e-mail + senha) de uma conta criada por você no
// console do Firebase. Ser admin = existir o documento roles/{uid} com
// role == "admin" (criado manualmente no console; ninguém consegue se
// promover pelo app, as regras bloqueiam).
// ---------------------------------------------------------------------------
export async function getMyRole(uid) {
  try {
    const snap = await getDoc(doc(db, "roles", uid));
    return snap.exists() ? snap.data().role || null : null;
  } catch (e) {
    return null;
  }
}

export async function loginAdmin(email, senha) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), senha);
  const role = await getMyRole(cred.user.uid);
  if (role !== "admin") {
    await signOut(auth);
    const err = new Error("not-admin");
    err.code = "app/not-admin";
    throw err;
  }
  return cred.user;
}

export function resetAdminPassword(email) {
  return sendPasswordResetEmail(auth, email.trim());
}

// ---------------------------------------------------------------------------
// Modo ALUNO — login individual por CPF + senha. O Firebase Auth exige um
// e-mail, então cada conta nasce com um e-mail sintético a partir do CPF
// (ex: 12345678900@teamonan.app) — nunca exibido, é só a chave interna de
// login. Se a pessoa informar um e-mail de verdade no cadastro, esse e-mail
// passa a ser o de fato usado na conta (para poder receber recuperação de
// senha) e o vínculo "CPF -> e-mail atual" fica guardado na coleção pública
// cpfIndex, para o login continuar funcionando por CPF de qualquer forma.
// ---------------------------------------------------------------------------
export function cpfDigits(cpf) {
  return (cpf || "").replace(/\D/g, "");
}

export function cpfToEmail(cpf) {
  return `${cpfDigits(cpf)}@teamonan.app`;
}

export function signUpAluno(cpf, senha) {
  return createUserWithEmailAndPassword(auth, cpfToEmail(cpf), senha);
}

export async function setCpfIndex(cpf, authEmail, uid) {
  await setDoc(doc(db, "cpfIndex", cpfDigits(cpf)), { authEmail, uid });
}

// Retorna o registro do índice (ou null se o CPF nunca apareceu por lá).
// { studentId, authEmail } — authEmail vazio/null quer dizer "tem cadastro
// mas ninguém criou login ainda" (ex: cadastro feito manualmente pela equipe).
export async function getCpfIndexEntry(cpf) {
  const snap = await getDoc(doc(db, "cpfIndex", cpfDigits(cpf)));
  return snap.exists() ? snap.data() : null;
}

export async function loginAluno(cpf, senha) {
  // contas criadas antes de existir o índice caem no e-mail sintético direto
  const entry = await getCpfIndexEntry(cpf);
  const principal = entry?.authEmail || cpfToEmail(cpf);
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, principal, senha);
  } catch (e) {
    // a pessoa pode ter confirmado o e-mail de recuperação: aí o login passou a ser ele
    if (!entry?.emailPendente || entry.emailPendente === principal) throw e;
    cred = await signInWithEmailAndPassword(auth, entry.emailPendente, senha);
  }
  // e-mail de login mudou (confirmou o e-mail de recuperação): atualiza o índice
  if (entry && cred.user.email && cred.user.email !== entry.authEmail) {
    await setDoc(
      doc(db, "cpfIndex", cpfDigits(cpf)),
      { authEmail: cred.user.email, uid: cred.user.uid, emailPendente: deleteField() },
      { merge: true }
    ).catch(() => {});
  }
  return cred;
}

// E-mail de recuperação: o Firebase manda um link de confirmação para o
// e-mail informado, e ele só vira o e-mail da conta depois do clique (troca
// direta é bloqueada pela proteção do Firebase). Enquanto isso, o índice
// guarda o e-mail como "emailPendente" para o login e o "esqueci a senha".
export async function pedirEmailRecuperacao(user, email, cpf) {
  await verifyBeforeUpdateEmail(user, email.trim());
  await setDoc(doc(db, "cpfIndex", cpfDigits(cpf)), { emailPendente: email.trim() }, { merge: true }).catch((e) =>
    console.error("Falha ao guardar o e-mail pendente no índice", e)
  );
}

// "Concluir cadastro" — para quem já tem um registro em students (feito
// manualmente pela equipe) mas nunca criou login. Cria a conta, vincula o
// uid ao cadastro já existente (em vez de criar um novo) e atualiza o índice.
export async function claimExistingStudent(studentId, cpf, senha, recoveryEmail, dataNascimento, docFoto, termoLocalizacao) {
  const cred = await signUpAluno(cpf, senha);
  const uid = cred.user.uid;
  const authEmail = cpfToEmail(cpf);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "students", studentId), { uid });
    batch.set(
      doc(db, "studentsPrivate", studentId),
      {
        uid,
        dataNascimento: dataNascimento || "",
        termosAceitos: true,
        termosAceitosEm: serverTimestamp(),
        // o termo inclui a cláusula 8 (localização) e registra onde foi aceito
        localizacaoAceita: true,
        localizacaoAceitaEm: serverTimestamp(),
        ...(termoLocalizacao ? { termoLocalizacao } : {}),
        ...(docFoto ? { docFoto } : {}),
      },
      { merge: true }
    );
    await batch.commit();
    await setCpfIndex(cpf, authEmail, uid);
  } catch (e) {
    // não deixa uma conta "órfã" para trás (senão a pessoa não consegue tentar de novo)
    await cred.user.delete().catch(() => {});
    throw e;
  }
  if (recoveryEmail) {
    // se falhar (ex.: e-mail já usado em outra conta), dá para tentar de novo pelo perfil
    await pedirEmailRecuperacao(cred.user, recoveryEmail, cpf).catch((e) => console.error("Falha ao pedir confirmação do e-mail", e));
  }
  return cred;
}

// Nunca lança erro — a tela sempre mostra uma mensagem amigável.
// hasRealEmail=false cobre tanto "CPF não encontrado" quanto "encontrado,
// mas sem e-mail de recuperação salvo" — nos dois casos a orientação para
// quem esqueceu a senha é a mesma: falar com a equipe.
export async function requestPasswordReset(cpf) {
  const entry = await getCpfIndexEntry(cpf);
  const real = (e) => !!e && !e.endsWith("@teamonan.app");
  const destinos = [...new Set([entry?.authEmail, entry?.emailPendente].filter(real))];
  if (destinos.length === 0) return { hasRealEmail: false };
  for (const e of destinos) await sendPasswordResetEmail(auth, e).catch(() => {});
  // só "pendente": o link só chega se a pessoa já confirmou o e-mail
  return { hasRealEmail: true, pendente: !real(entry?.authEmail) };
}

export function logoutAny() {
  return signOut(auth);
}
