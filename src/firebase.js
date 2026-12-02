import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc, writeBatch, serverTimestamp } from "firebase/firestore";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateEmail,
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

async function resolveAuthEmail(cpf) {
  const entry = await getCpfIndexEntry(cpf);
  return entry?.authEmail || null;
}

export async function loginAluno(cpf, senha) {
  // contas criadas antes de existir o índice caem no e-mail sintético direto
  const authEmail = (await resolveAuthEmail(cpf)) || cpfToEmail(cpf);
  return signInWithEmailAndPassword(auth, authEmail, senha);
}

// "Concluir cadastro" — para quem já tem um registro em students (feito
// manualmente pela equipe) mas nunca criou login. Cria a conta, vincula o
// uid ao cadastro já existente (em vez de criar um novo) e atualiza o índice.
export async function claimExistingStudent(studentId, cpf, senha, recoveryEmail, dataNascimento, docFoto) {
  const cred = await signUpAluno(cpf, senha);
  const uid = cred.user.uid;
  let authEmail = cpfToEmail(cpf);
  if (recoveryEmail) {
    try {
      await updateEmail(cred.user, recoveryEmail);
      authEmail = recoveryEmail;
    } catch (e) {
      // segue com o e-mail sintético se não conseguir trocar
    }
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "students", studentId), { uid });
    batch.set(
      doc(db, "studentsPrivate", studentId),
      { uid, dataNascimento: dataNascimento || "", termosAceitos: true, termosAceitosEm: serverTimestamp(), ...(docFoto ? { docFoto } : {}) },
      { merge: true }
    );
    await batch.commit();
    await setCpfIndex(cpf, authEmail, uid);
  } catch (e) {
    // não deixa uma conta "órfã" para trás (senão a pessoa não consegue tentar de novo)
    await cred.user.delete().catch(() => {});
    throw e;
  }
  return cred;
}

// Nunca lança erro — a tela sempre mostra uma mensagem amigável.
// hasRealEmail=false cobre tanto "CPF não encontrado" quanto "encontrado,
// mas sem e-mail de recuperação salvo" — nos dois casos a orientação para
// quem esqueceu a senha é a mesma: falar com a equipe.
export async function requestPasswordReset(cpf) {
  const authEmail = await resolveAuthEmail(cpf);
  if (!authEmail || authEmail.endsWith("@teamonan.app")) {
    return { hasRealEmail: false };
  }
  await sendPasswordResetEmail(auth, authEmail);
  return { hasRealEmail: true };
}

export function logoutAny() {
  return signOut(auth);
}
