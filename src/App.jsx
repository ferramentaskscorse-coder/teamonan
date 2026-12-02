import { useState, useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, logoutAny } from "./firebase";
import { C } from "./theme";
import AlunoAuth from "./pages/AlunoAuth";
import AlunoHome from "./pages/AlunoHome";
import AdminApp from "./AdminApp";

// Endereços:
//   teamonan.com.br        -> alunos e professores (a tela inicial não mostra o acesso da administração)
//   teamonan.com.br/admin  -> administração (login com e-mail e senha)
// Atenção: esconder o endereço NÃO é a proteção. Quem protege os dados são o login
// de administrador e as regras do Firestore.
const isAdminPath = () => window.location.pathname.replace(/\/+$/, "") === "/admin";

export default function App() {
  const admin = isAdminPath();
  const [alunoUser, setAlunoUser] = useState(undefined); // undefined = ainda não sabemos

  useEffect(() => {
    if (admin) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      // usuário anônimo (resquício antigo) não conta como aluno logado
      setAlunoUser(user && !user.isAnonymous ? user : null);
    });
    return unsub;
  }, [admin]);

  async function goHome() {
    await logoutAny().catch(() => {});
    window.location.assign("/");
  }

  if (admin) {
    return <AdminApp onBack={goHome} />;
  }

  if (alunoUser === undefined) {
    return (
      <div style={{ background: C.bg, color: C.textDim }} className="w-full min-h-screen flex items-center justify-center text-sm">
        Carregando...
      </div>
    );
  }
  if (!alunoUser) {
    return <AlunoAuth />;
  }
  return <AlunoHome onBack={() => logoutAny().catch(() => {})} />;
}
