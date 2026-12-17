import { useState, useEffect, useMemo } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { LogOut, CalendarCheck, BarChart3, ClipboardList, Loader2, RefreshCw, Ticket } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth, getMyRole, logoutAny } from "./firebase";
import { mergeStudents } from "./data";
import { C } from "./theme";
import { Navegacao, MenuCelular } from "./ui";
import logo from "./assets/logo.jpg";
import Login from "./pages/Login";
import Presenca from "./pages/Presenca";
import { registrarUnidades } from "./grade";
import Dashboard from "./pages/Dashboard";
import Cadastros from "./pages/Cadastros";
import { EventosAdmin } from "./Eventos";

function watch(name, setter) {
  return onSnapshot(
    collection(db, name),
    (snap) => setter(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => console.error(`Falha ao sincronizar ${name}`, err)
  );
}

export default function AdminApp({ onBack }) {
  // booted = já sabemos se há sessão de admin válida (a sessão do Firebase
  // persiste sozinha entre F5/fechar aba; sair = botão "Sair").
  const [booted, setBooted] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [page, setPage] = useState("presenca");

  const [units, setUnits] = useState([]);
  const [studentsPub, setStudentsPub] = useState([]);
  const [studentsPriv, setStudentsPriv] = useState([]);
  const [roles, setRoles] = useState([]);
  const [classes, setClasses] = useState([]);
  const [attendance, setAttendance] = useState([]);

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      if (user && !user.isAnonymous && (await getMyRole(user.uid)) === "admin") setAuthed(true);
      else setAuthed(false);
      setBooted(true);
    });
  }, []);

  useEffect(() => {
    if (!authed) return;
    const unsubs = [
      watch("units", (lista) => registrarUnidades(lista) || setUnits([...lista].sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR")))),
      watch("students", setStudentsPub),
      watch("studentsPrivate", setStudentsPriv),
      watch("roles", setRoles),
      watch("classes", setClasses),
      watch("attendance", setAttendance),
    ];
    return () => unsubs.forEach((u) => u());
  }, [authed]);

  // ordem alfabética para todas as listas e filtros
  const students = useMemo(
    () => mergeStudents(studentsPub, studentsPriv).sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR")),
    [studentsPub, studentsPriv]
  );

  async function handleLogout() {
    await logoutAny().catch(() => {});
    setAuthed(false);
    onBack();
  }

  const itensMenu = [
    { key: "presenca", label: "Presença", icon: CalendarCheck },
    { key: "eventos", label: "Eventos", icon: Ticket },
    { key: "dashboard", label: "Painel", icon: BarChart3 },
    { key: "cadastros", label: "Cadastros", icon: ClipboardList, badge: students.filter((s) => s.status === "pendente").length },
  ];

  if (!booted) {
    return (
      <div style={{ background: C.bg, color: C.textDim }} className="w-full min-h-screen flex items-center justify-center gap-2 text-sm">
        <Loader2 className="animate-spin" size={18} />
        Carregando...
      </div>
    );
  }

  if (!authed) {
    return <Login onSuccess={() => setAuthed(true)} onBack={onBack} />;
  }

  return (
    <div style={{ background: C.bg }} className="w-full min-h-screen flex flex-col">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border-b flex items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="Team Onan" className="w-9 h-9 rounded-full object-cover shrink-0" style={{ border: `1.5px solid ${C.red}` }} />
          <div style={{ color: C.text }} className="font-bold tracking-tight text-sm sm:text-base">
            Team Onan
          </div>
        </div>
        <MenuCelular
          itens={itensMenu}
          ativo={page}
          onChange={setPage}
          acoes={[
            { label: "Atualizar", icon: RefreshCw, onClick: () => window.location.reload() },
            { label: "Sair", icon: LogOut, onClick: handleLogout },
          ]}
        />
        <div className="hidden sm:flex items-center gap-3">
          <button onClick={() => window.location.reload()} title="Atualizar" style={{ color: C.textDim }} className="flex items-center gap-1.5 text-xs hover:opacity-80">
            <RefreshCw size={14} />
            Atualizar
          </button>
          <button onClick={handleLogout} style={{ color: C.textDim }} className="flex items-center gap-1.5 text-xs hover:opacity-80">
            <LogOut size={14} />
            Sair
          </button>
        </div>
      </div>

      <Navegacao itens={itensMenu} ativo={page} onChange={setPage} />

      <div className="flex-1 p-4 sm:p-6">
        {page === "presenca" && <Presenca units={units} students={students} classes={classes} attendance={attendance} />}
        {page === "eventos" && <EventosAdmin units={units} students={students} />}
        {page === "dashboard" && <Dashboard units={units} students={students} classes={classes} attendance={attendance} />}
        {page === "cadastros" && <Cadastros units={units} students={students} roles={roles} classes={classes} />}
      </div>
    </div>
  );
}
