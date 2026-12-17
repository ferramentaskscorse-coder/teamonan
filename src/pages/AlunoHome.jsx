import { useState, useEffect } from "react";
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, getDoc, query, where, serverTimestamp, writeBatch } from "firebase/firestore";
import { Camera, Check, LogOut, Pencil, AlertTriangle, Loader2, Users, Clock, X, Home, CalendarDays, ClipboardList, MapPin, Image as ImageIcon, Ticket } from "lucide-react";
import { db, auth, logoutAny, setCpfIndex, getMyRole, getCpfIndexEntry, pedirEmailRecuperacao } from "../firebase";
import { createStudent, approveStudent, rejectStudent, mergeStudents, NOME_MESTRE, professoresComMestre, nomeProfessor } from "../data";
import { useEventos, EventoCheckInCard, EventosEquipe } from "../Eventos";
import { registrarUnidades, validarHorarios, horariosParaSalvar, periodoFixo, periodosDaUnidade, avisoPeriodoFixo, presencaAindaTravada, horaBrasilia, fmtHora, semAulaNaGrade, resumoGrade } from "../grade";
import { C, PERIODS, GRAUS, tipoFromGrau, fmtDate, todayISO, grauEdicaoLiberada, calcularIdade, ehMenorDeIdade, compressPhoto, pegarLocalizacao, carimbarFoto, dataHoraBrasilia, localizarCadastro, msgErroLocalizacaoCadastro } from "../theme";
import { Select, FieldLabel, Modal, TermoAceite, FotoCampo, BlocoResponsavel, validarResponsavel, DocumentosConferencia, faltandoParaAprovar, RecusaModal, JustificativaRetroativa, MarcaRetroativa, Navegacao, MenuCelular, ObservacaoGeral, SelecionarTodos, ConfirmarTodos, listaPresenca, FiltroLista, TagCadastro } from "../ui";
import { CorrigirDataCard, MarcaDataCorrigida } from "../CorrigirData";
import { HorariosEditor, HORARIO_VAZIO } from "../HorariosUnidade";
import { avisoFaltas, contarFaltas } from "../faltas";
import { CadastroPresencialModal } from "../CadastroPresencial";
import MinhasPresencas from "../MinhasPresencas";
import logo from "../assets/logo.jpg";

export default function AlunoHome({ onBack }) {
  const uid = auth.currentUser?.uid;
  const [units, setUnits] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentsPriv, setStudentsPriv] = useState([]);
  const [classes, setClasses] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [studentsLoaded, setStudentsLoaded] = useState(false);
  // Acesso de professor vem do documento roles/{uid} (criado por quem
  // aprova) — o campo "tipo" do cadastro sozinho não dá nenhum poder.
  const [role, setRole] = useState(undefined);
  const isStaffUser = role === "professor" || role === "admin";

  useEffect(() => {
    getMyRole(uid).then(setRole);
  }, [uid]);

  // eventos da equipe (aba Eventos)
  const { eventos, presencas: presencasEventos } = useEventos(role !== undefined ? uid : null, isStaffUser);

  useEffect(() => {
    if (role === undefined) return;
    const mapDocs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const onErr = (n) => (e) => console.error(`Falha ao sincronizar ${n}`, e);
    const attQuery = isStaffUser
      ? collection(db, "attendance")
      : query(collection(db, "attendance"), where("studentUid", "==", uid));
    const unsubs = [
      onSnapshot(collection(db, "units"), (s) => registrarUnidades(mapDocs(s)) || setUnits(mapDocs(s).sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR"))), onErr("units")),
      onSnapshot(
        collection(db, "students"),
        (s) => {
          setStudents(mapDocs(s).sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR")));
          setStudentsLoaded(true);
        },
        onErr("students")
      ),
      onSnapshot(collection(db, "classes"), (s) => setClasses(mapDocs(s)), onErr("classes")),
      // dados privados (fotos, CPF, termo) só chegam para equipe
      ...(isStaffUser ? [onSnapshot(collection(db, "studentsPrivate"), (s) => setStudentsPriv(mapDocs(s)), onErr("studentsPrivate"))] : []),
      onSnapshot(attQuery, (s) => setAttendance(mapDocs(s)), onErr("attendance")),
    ];
    return () => unsubs.forEach((u) => u());
  }, [role, isStaffUser, uid]);

  // Motivo da recusa (se um cadastro anterior foi recusado): fica em
  // recusas/{uid} até a pessoa mandar um cadastro novo.
  const [recusa, setRecusa] = useState(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, "recusas", uid),
      (d) => setRecusa(d.exists() ? d.data() : null),
      (e) => console.error("Falha ao ler recusa", e)
    );
  }, [uid]);

  const me = students.find((s) => s.uid === uid);

  // Autorização da localização (cláusula 8 do termo). Quem se cadastrou antes
  // dela vê o pop-up a cada acesso até autorizar; sem isso não marca presença.
  const [meuPriv, setMeuPriv] = useState(null);
  const [pedirLocal, setPedirLocal] = useState(false);
  useEffect(() => {
    if (!me?.id) return;
    return onSnapshot(
      doc(db, "studentsPrivate", me.id),
      (d) => setMeuPriv(d.exists() ? d.data() : {}),
      () => setMeuPriv({})
    );
  }, [me?.id]);
  const precisaAutorizarLocal = !!me && me.status !== "bloqueado" && meuPriv !== null && !meuPriv.localizacaoAceita;
  useEffect(() => {
    if (precisaAutorizarLocal) setPedirLocal(true);
  }, [precisaAutorizarLocal]);
  const professores = professoresComMestre(students);
  const studentsCompletos = isStaffUser ? mergeStudents(students, studentsPriv) : students;

  // Aviso de limite de faltas: aparece toda vez que o aluno abre o app,
  // enquanto estiver a partir de 25% do limite.
  const [avisoFechado, setAvisoFechado] = useState(false);
  const [aba, setAba] = useState("inicio");
  // professor com acesso liberado ganha as abas "Presença da turma" e "Cadastros"
  const professorEquipe = me?.tipo === "professor" && isStaffUser;
  const pendentesCount = isStaffUser ? students.filter((s) => s.status === "pendente").length : 0;
  const itensMenu = [
    { key: "inicio", label: professorEquipe ? "Minha presença" : "Início", icon: Home },
    ...(professorEquipe
      ? [
          { key: "turma", label: "Presença da turma", icon: Users },
          { key: "cadastros", label: "Cadastros", icon: ClipboardList, badge: pendentesCount },
        ]
      : []),
    { key: "eventos", label: "Eventos", icon: Ticket },
    { key: "presencas", label: "Minhas presenças", icon: CalendarDays },
  ];
  const avisoFaltasAtual =
    me && me.status === "aprovado" && me.tipo !== "professor" && role !== undefined
      ? avisoFaltas(me.grau, contarFaltas(me, classes, attendance, todayISO()))
      : null;

  async function handleLogout() {
    await logoutAny();
    onBack();
  }

  // Ainda carregando os dados pela primeira vez — normal, deve ser rápido.
  if (!studentsLoaded) {
    return (
      <div style={{ background: C.bg, color: C.textDim }} className="w-full min-h-screen flex items-center justify-center gap-2 text-sm">
        <Loader2 className="animate-spin" size={18} />
        Carregando...
      </div>
    );
  }

  // Já carregou tudo e não achou um cadastro vinculado a esse login — em vez
  // de ficar girando sem explicação, pede os dados que faltam direto aqui.
  if (!me) {
    return <CompleteCadastro units={units} onLogout={handleLogout} recusa={recusa} />;
  }

  // Acesso bloqueado pela equipe (cadeado em Alunos e Professores): só o aviso.
  if (me.status === "bloqueado") {
    return (
      <div style={{ background: C.bg }} className="w-full min-h-screen flex items-center justify-center p-4">
        <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-6 max-w-sm w-full flex flex-col gap-3 text-center items-center">
          <img src={logo} alt="Team Onan" className="w-14 h-14 rounded-full object-cover" style={{ border: `1.5px solid ${C.red}` }} />
          <div style={{ color: C.red }} className="font-bold text-base">
            Acesso bloqueado
          </div>
          <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
            O seu acesso ao app da Team Onan foi bloqueado. Se tiver alguma dúvida, procure o {NOME_MESTRE}.
          </div>
          <button onClick={handleLogout} style={{ background: C.bgRaised, borderColor: C.line, color: C.text }} className="border rounded-md px-4 py-2 text-sm font-medium flex items-center gap-1.5">
            <LogOut size={14} />
            Sair
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg }} className="w-full min-h-screen flex flex-col">
      {pedirLocal && precisaAutorizarLocal && <AutorizacaoLocalizacaoModal me={me} onClose={() => setPedirLocal(false)} />}
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border-b flex items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="Team Onan" className="w-9 h-9 rounded-full object-cover shrink-0" style={{ border: `1.5px solid ${C.red}` }} />
          <div style={{ color: C.text }} className="font-bold tracking-tight text-sm sm:text-base">
            Team Onan
          </div>
        </div>
        <button onClick={handleLogout} style={{ color: C.textDim }} className={`${me.status !== "pendente" ? "hidden sm:flex" : "flex"} items-center gap-1.5 text-xs hover:opacity-80`}>
          <LogOut size={14} />
          Sair
        </button>
        {me.status !== "pendente" && (
          <MenuCelular itens={itensMenu} ativo={aba} onChange={setAba} acoes={[{ label: "Sair", icon: LogOut, onClick: handleLogout }]} />
        )}
      </div>

      {me.status !== "pendente" && <Navegacao itens={itensMenu} ativo={aba} onChange={setAba} />}

      <div className="flex-1 p-4 sm:p-6 flex flex-col gap-6 max-w-xl mx-auto w-full">
        {me.status === "pendente" ? (
          <>
            <ProfileCard me={me} units={units} />
            <EmailRecuperacaoCard me={me} />
            <div style={{ background: C.bgPanel, borderColor: C.brass, color: C.brass }} className="border rounded-md p-4 text-sm flex items-center gap-2">
              <Clock size={16} className="shrink-0" />
              Seu cadastro está aguardando aprovação de um professor ou da equipe. Assim que for aprovado, você já pode
              marcar presença.
            </div>
          </>
        ) : aba === "eventos" ? (
          <>
            <EventoCheckInCard
              me={me}
              units={units}
              eventos={eventos}
              presencas={presencasEventos}
              precisaAutorizarLocal={precisaAutorizarLocal}
              onPedirAutorizacao={() => setPedirLocal(true)}
            />
            {professorEquipe && (
              <EventosEquipe units={units} students={students} eventos={eventos} presencas={presencasEventos} criadoPorTipo="professor" criadoPorNome={me.name} />
            )}
          </>
        ) : aba === "presencas" ? (
          <MinhasPresencas me={me} units={units} students={students} classes={classes} attendance={attendance} />
        ) : aba === "turma" && professorEquipe ? (
          // professor: marcar presença de uma ou mais pessoas da turma
          <>
            <TurmaCard me={me} units={units} students={students} classes={classes} attendance={attendance} />
            <CorrigirDataCard
              students={students}
              units={units}
              classes={classes}
              attendance={attendance}
              por={{ tipo: "professor", nome: me.name || "" }}
            />
          </>
        ) : aba === "cadastros" && professorEquipe ? (
          // professor: aprovações pendentes e cadastro presencial
          <>
            <AprovacoesCard students={studentsCompletos} units={units} me={me} />
            {pendentesCount === 0 && (
              <div style={{ background: C.bgPanel, borderColor: C.line, color: C.textFaint }} className="border rounded-md p-4 text-sm">
                Nenhum cadastro esperando aprovação.
              </div>
            )}
            <CadastrarAlunoCard units={units} />
            <CadastrarUnidadeCard units={units} me={me} />
          </>
        ) : professorEquipe ? (
          // professor: a primeira tela é marcar a própria presença (quando ele treina)
          <>
            <CheckInCard me={me} units={units} professores={professores} classes={classes} attendance={attendance} podeRetroativo precisaAutorizarLocal={precisaAutorizarLocal} onPedirAutorizacao={() => setPedirLocal(true)} />
            <ProfileCard me={me} units={units} />
            <EmailRecuperacaoCard me={me} />
          </>
        ) : (
          <>
            <ProfileCard me={me} units={units} />
            <EmailRecuperacaoCard me={me} />
            {me.tipo === "professor" && (
              <div style={{ background: C.bgPanel, borderColor: C.brass, color: C.brass }} className="border rounded-md p-4 text-sm flex items-center gap-2">
                <Clock size={16} className="shrink-0" />
                O acesso de professor ainda não foi liberado. Fale com a administração.
              </div>
            )}
            <CheckInCard me={me} units={units} professores={professores} classes={classes} attendance={attendance} precisaAutorizarLocal={precisaAutorizarLocal} onPedirAutorizacao={() => setPedirLocal(true)} />
          </>
        )}
      </div>

      {avisoFaltasAtual && !avisoFechado && (
        <Modal onClose={() => setAvisoFechado(true)}>
          <div className="flex flex-col gap-3">
            <div
              style={{ color: avisoFaltasAtual.nivel === "excedeu" || avisoFaltasAtual.nivel === "analise" ? C.red : C.brass }}
              className="flex items-center gap-2 font-bold text-base"
            >
              <AlertTriangle size={18} className="shrink-0" />
              {avisoFaltasAtual.titulo}
            </div>
            <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
              {avisoFaltasAtual.texto}
            </div>
            <button
              onClick={() => setAvisoFechado(true)}
              style={{ background: C.red, color: C.text }}
              className="rounded-md py-2 text-sm font-semibold"
            >
              Entendi
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CompleteCadastro({ units, onLogout, recusa }) {
  const [name, setName] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [unitId, setUnitId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [grau, setGrau] = useState("");
  const [aceite, setAceite] = useState(false);
  const [docFoto, setDocFoto] = useState(null);
  const [respForm, setRespForm] = useState({ responsavelNome: "", responsavelDocTipo: "", responsavelDocNumero: "" });
  const [respDocFoto, setRespDocFoto] = useState(null);
  const [autorizacaoFoto, setAutorizacaoFoto] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isProfessor = tipoFromGrau(grau) === "professor";
  const menorDeIdade = ehMenorDeIdade(dataNascimento);

  // se o login foi feito por CPF, o e-mail interno da conta já traz o CPF —
  // aproveita pra não pedir de novo.
  const email = auth.currentUser?.email || "";
  const cpf = email.endsWith("@teamonan.app") ? email.replace("@teamonan.app", "") : "";

  const completo =
    !!name.trim() &&
    !!dataNascimento &&
    (isProfessor || (!!unitId && !!periodo)) &&
    !!docFoto &&
    (!menorDeIdade || !validarResponsavel(respForm, respDocFoto, autorizacaoFoto)) &&
    aceite;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Preencha seu nome.");
      return;
    }
    if (!dataNascimento) {
      setError("Preencha sua data de nascimento.");
      return;
    }
    if (menorDeIdade) {
      const msg = validarResponsavel(respForm, respDocFoto, autorizacaoFoto);
      if (msg) {
        setError(msg);
        return;
      }
    }
    if (!isProfessor && (!unitId || !periodo)) {
      setError("Para aluno, unidade e período são obrigatórios.");
      return;
    }
    if (!docFoto) {
      setError("Tire uma selfie (foto do seu rosto).");
      return;
    }
    if (!aceite) {
      setError("Você precisa aceitar o termo para continuar.");
      return;
    }
    setBusy(true);
    // data, hora e localização do aceite do termo (localização obrigatória)
    let localCadastro;
    try {
      localCadastro = await localizarCadastro([docFoto, menorDeIdade ? respDocFoto : null]);
    } catch (err) {
      setError(msgErroLocalizacaoCadastro(err));
      setBusy(false);
      return;
    }
    try {
      if (cpf) {
        // sem isso, o próximo login não acha o cadastro (era exatamente o
        // bug que fazia essa conta ficar presa em "não encontrado" depois).
        await setCpfIndex(cpf, auth.currentUser.email, auth.currentUser.uid);
      }
      await createStudent({
        uid: auth.currentUser.uid,
        name: name.trim(),
        cpf,
        dataNascimento,
        tipo: tipoFromGrau(grau),
        unitId: unitId || "",
        periodo: periodo || "",
        grau: grau || "",
        status: "pendente",
        docFoto: localCadastro.fotos[0],
        ...(menorDeIdade
          ? {
              responsavelNome: respForm.responsavelNome.trim(),
              responsavelDocTipo: respForm.responsavelDocTipo,
              responsavelDocNumero: respForm.responsavelDocNumero.trim(),
              responsavelDocFoto: localCadastro.fotos[1],
              autorizacaoResponsavelFoto: autorizacaoFoto || null,
            }
          : {}),
        termosAceitos: true,
        termosAceitosEm: serverTimestamp(),
        // o termo inclui a cláusula 8 (localização na marcação de presença)
        localizacaoAceita: true,
        localizacaoAceitaEm: serverTimestamp(),
        termoLocalizacao: localCadastro.loc,
      });
      // cadastro novo enviado: o aviso da recusa anterior não vale mais
      if (recusa) await deleteDoc(doc(db, "recusas", auth.currentUser.uid)).catch(() => {});
      // a tela sai sozinha assim que o onSnapshot de students encontrar
      // esse novo registro — não precisa fazer nada aqui.
    } catch (err) {
      setError("Não consegui salvar. Tente de novo.");
      setBusy(false);
    }
  }

  return (
    <div style={{ background: C.bg }} className="w-full min-h-screen flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        style={{ background: C.bgPanel, borderColor: C.line }}
        className="w-full max-w-sm border rounded-md p-8 flex flex-col gap-4"
      >
        <div className="flex flex-col items-center gap-3 mb-1">
          <img src={logo} alt="Team Onan" className="w-14 h-14 rounded-full object-cover" style={{ border: `2px solid ${C.red}` }} />
          <div style={{ color: C.text }} className="font-bold text-lg tracking-tight text-center">
            {recusa ? "Seu cadastro não foi aprovado" : "Falta completar seu cadastro"}
          </div>
          <div style={{ color: C.textFaint }} className="text-xs text-center">
            {recusa ? "Depois de conversar, você pode preencher seus dados de novo aqui embaixo." : "Seu login já existe, só falta preencher seus dados."}
          </div>
        </div>

        {recusa && (
          <div style={{ background: C.bgRaised, borderColor: C.red }} className="border rounded-md p-3 flex flex-col gap-2 text-sm">
            <div style={{ color: C.red }} className="font-semibold flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              Cadastro recusado
            </div>
            {recusa.motivo ? (
              <div style={{ color: C.text }} className="leading-relaxed whitespace-pre-wrap break-words">
                <span style={{ color: C.textFaint }}>Motivo: </span>
                {recusa.motivo}
              </div>
            ) : null}
            <div style={{ color: C.textDim }} className="leading-relaxed">
              Procure {recusa.recusadoPorTipo === "professor" && recusa.recusadoPorNome ? `o professor ${recusa.recusadoPorNome}` : recusa.recusadoPorNome || "o mestre Onan"}
              {recusa.recusadoPorUnidade ? ` (unidade ${recusa.recusadoPorUnidade})` : ""} para entender e resolver.
            </div>
          </div>
        )}

        <div>
          <FieldLabel>Nome</FieldLabel>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text, height: "42px", boxSizing: "border-box" }}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full"
          />
        </div>
        <div>
          <FieldLabel>Data de nascimento</FieldLabel>
          <input
            type="date"
            value={dataNascimento}
            onChange={(e) => setDataNascimento(e.target.value)}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text, height: "42px", boxSizing: "border-box", width: "100%", maxWidth: "100%", minWidth: 0 }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
        </div>

        {menorDeIdade && (
          <BlocoResponsavel
            form={respForm}
            setField={(k, v) => setRespForm((f) => ({ ...f, [k]: v }))}
            dataNascimento={dataNascimento}
            autorizacaoFoto={autorizacaoFoto}
            setAutorizacaoFoto={setAutorizacaoFoto}
            docFoto={respDocFoto}
            setDocFoto={setRespDocFoto}
          />
        )}
        {(
          <>
        <div>
          <FieldLabel>Grau</FieldLabel>
          <Select value={grau} onChange={setGrau} placeholder="Grau (ainda não definido)" options={GRAUS.map((g) => ({ value: g, label: g }))} />
          <div style={{ color: C.textFaint }} className="text-xs mt-1">
            {grau ? `→ cadastro como ${isProfessor ? "Professor" : "Aluno"}.` : "Sem grau → cadastro como Aluno."}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={unitId}
            onChange={setUnitId}
            placeholder={isProfessor ? "Unidade (opcional)" : "Unidade"}
            options={units.map((u) => ({ value: u.id, label: u.name }))}
          />
          <Select
            value={periodo}
            onChange={setPeriodo}
            placeholder={isProfessor ? "Período (opcional)" : "Período"}
            options={PERIODS.map((p) => ({ value: p, label: p }))}
          />
        </div>

        <FotoCampo value={docFoto} onChange={setDocFoto} label="Tirar selfie" trocarLabel="Tirar outra selfie" hint="Tire uma selfie: só o seu rosto, de frente, bem iluminado, sem óculos escuros ou boné. Não precisa mostrar documento." ilustracao />
        <TermoAceite checked={aceite} onChange={setAceite} />

        {error && (
          <div style={{ color: C.red }} className="text-xs">
            {error}
          </div>
        )}

        <button type="submit" disabled={busy || !completo} style={{ background: C.red, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
          {busy ? "Salvando..." : "Salvar cadastro"}
        </button>
          </>
        )}
        <button type="button" onClick={onLogout} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
          Sair
        </button>
      </form>
    </div>
  );
}

function ProfileCard({ me, units }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me.name || "");
  const [unitId, setUnitId] = useState(me.unitId || "");
  const [periodo, setPeriodo] = useState(me.periodo || "");
  const [grau, setGrau] = useState(me.grau || "");
  const [busy, setBusy] = useState(false);
  const isProfessor = tipoFromGrau(grau) === "professor";

  // Grau só é editável pelo próprio aluno dentro da janela de 7 dias que a
  // equipe libera por unidade (avisando "a graduação foi hoje"). Professor
  // já tem confiança suficiente pra editar o próprio grau livremente.
  const minhaUnidade = units.find((u) => u.id === me.unitId);
  const grauBloqueado = me.tipo !== "professor" && !grauEdicaoLiberada(minhaUnidade);

  async function handleSave() {
    if (!name.trim()) return;
    if (!isProfessor && (!unitId || !periodo)) return;
    if (grauBloqueado && grau !== (me.grau || "")) return;
    setBusy(true);
    await updateDoc(doc(db, "students", me.id), {
      name: name.trim(),
      unitId: unitId || "",
      periodo: periodo || "",
      grau: grau || "",
      tipo: tipoFromGrau(grau),
      ...(grau !== (me.grau || "") ? { grauDesde: todayISO() } : {}),
    });
    setBusy(false);
    setEditing(false);
  }

  if (!editing) {
    return (
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex items-start justify-between gap-3">
        <div>
          <div style={{ color: C.text }} className="font-semibold">
            {me.name}
          </div>
          <div style={{ color: C.textFaint }} className="text-xs mt-0.5">
            {units.find((u) => u.id === me.unitId)?.name || "sem unidade"} · {me.periodo || "sem período"}
            {me.grau ? ` · ${me.grau}` : " · grau ainda não definido"}
          </div>
        </div>
        <button onClick={() => setEditing(true)} style={{ color: C.textFaint }} className="shrink-0">
          <Pencil size={16} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-2">
      <FieldLabel>Nome</FieldLabel>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
        className="border rounded-md px-3 py-2 text-sm outline-none"
      />
      <Select value={grau} onChange={setGrau} placeholder="Grau (ainda não definido)" options={GRAUS.map((g) => ({ value: g, label: g }))} disabled={grauBloqueado} />
      <div style={{ color: grauBloqueado ? C.textFaint : C.textFaint }} className="text-xs -mt-1 flex items-center gap-1">
        {grauBloqueado ? (
          <>
            <Clock size={11} />
            Só muda com autorização da equipe após uma graduação. Fale com seu professor.
          </>
        ) : grau ? (
          `→ ${isProfessor ? "Professor" : "Aluno"}.`
        ) : (
          "Sem grau → Aluno."
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={unitId} onChange={setUnitId} placeholder={isProfessor ? "Unidade (opcional)" : "Unidade"} options={units.map((u) => ({ value: u.id, label: u.name }))} />
        <Select value={periodo} onChange={setPeriodo} placeholder={isProfessor ? "Período (opcional)" : "Período"} options={PERIODS.map((p) => ({ value: p, label: p }))} />
      </div>
      <div className="flex gap-2 mt-1">
        <button onClick={handleSave} disabled={busy} style={{ background: C.red, color: C.text }} className="rounded-md px-3 py-2 text-sm font-semibold flex-1 disabled:opacity-60">
          Salvar
        </button>
        <button onClick={() => setEditing(false)} style={{ color: C.textFaint }} className="text-sm px-3">
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AprovacoesCard — só para professores já aprovados: aprovar novos
// autocadastros (aluno ou professor). Quem aprovar primeiro resolve — some
// da tela de todo mundo assim que aprovado.
// ---------------------------------------------------------------------------
function AprovacoesCard({ students, units, me }) {
  const pendentes = students.filter((s) => s.status === "pendente");
  const [confirmandoRecusa, setConfirmandoRecusa] = useState(null);
  const [conferidos, setConferidos] = useState({});
  if (pendentes.length === 0) return null;

  async function aprovar(s) {
    if (faltandoParaAprovar(s).length > 0 || !conferidos[s.id]) return;
    await approveStudent(s);
  }

  async function recusar(s, motivo) {
    await rejectStudent(s, motivo, {
      tipo: "professor",
      nome: me?.name || "",
      unidade: units.find((u) => u.id === me?.unitId)?.name || "",
    });
    setConfirmandoRecusa(null);
  }

  return (
    <div style={{ background: C.bgPanel, borderColor: C.brass }} className="border rounded-md p-4 flex flex-col gap-3">
      <div style={{ color: C.brass }} className="font-semibold text-sm flex items-center gap-2">
        <Clock size={16} />
        Aprovações pendentes
      </div>
      {pendentes.map((s) => (
        <div key={s.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 pb-3 last:pb-0 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div style={{ color: C.text }} className="text-sm truncate">
              {s.name || "(sem nome)"}
              <span style={{ color: s.tipo === "professor" ? C.brass : C.textFaint }} className="text-xs ml-2">
                {s.tipo === "professor" ? "Professor" : "Aluno"}
              </span>
            </div>
            <div style={{ color: C.textFaint }} className="text-xs truncate">
              {units.find((u) => u.id === s.unitId)?.name || "sem unidade"}
              {s.periodo ? ` · ${s.periodo}` : ""}
              {s.grau ? ` · ${s.grau}` : ""}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {confirmandoRecusa === s.id && (
              <RecusaModal nome={s.name} onConfirm={(motivo) => recusar(s, motivo)} onClose={() => setConfirmandoRecusa(null)} />
            )}
              <>
                <button
                  onClick={() => setConfirmandoRecusa(s.id)}
                  style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
                  className="border rounded-md px-2.5 py-1.5 text-xs font-medium flex items-center gap-1"
                >
                  <X size={13} />
                  Recusar
                </button>
                <button
                  onClick={() => aprovar(s)}
                  disabled={!conferidos[s.id] || faltandoParaAprovar(s).length > 0}
                  style={{ background: C.red, color: C.text }}
                  className="rounded-md px-3 py-1.5 text-xs font-medium flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Check size={13} />
                  Aprovar
                </button>
              </>
          </div>
          </div>
          <DocumentosConferencia s={s} conferido={!!conferidos[s.id]} onConferido={(v) => setConferidos((c) => ({ ...c, [s.id]: v }))} />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// CadastrarAlunoCard — só para professores: cadastrar alguém presencialmente,
// com os mesmos campos e validações do autocadastro (janela compartilhada
// com o admin, em src/CadastroPresencial.jsx).
// ---------------------------------------------------------------------------
// Professor cadastra unidade nova (nome + horários de aula). Editar e excluir ficam com o admin.
function CadastrarUnidadeCard({ units, me }) {
  const [nome, setNome] = useState("");
  const [horarios, setHorarios] = useState([{ ...HORARIO_VAZIO }]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, texto }
  const [aberto, setAberto] = useState(false);
  const [sucesso, setSucesso] = useState("");
  const norm = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const repetida = nome.trim() && units.find((u) => norm(u.name) === norm(nome));
  const problema = validarHorarios(horarios);

  async function salvar(e) {
    e.preventDefault();
    if (!nome.trim() || repetida || problema || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await addDoc(collection(db, "units"), {
        name: nome.trim(),
        horarios: horariosParaSalvar(horarios),
        criadoPorTipo: "professor",
        criadoPorNome: me.name || "",
        criadoPorUid: auth.currentUser?.uid || null,
      });
      setSucesso(`Unidade "${nome.trim()}" cadastrada com sucesso.`);
      setNome("");
      setHorarios([{ ...HORARIO_VAZIO }]);
      setAberto(false);
    } catch (err) {
      console.error(err);
      setMsg({ ok: false, texto: "Não consegui cadastrar a unidade. (" + (err.code || err.message || err) + ")" });
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={() => {
          setSucesso("");
          setMsg(null);
          setAberto(true);
        }}
        style={{ background: C.bgPanel, borderColor: C.line, color: C.textDim }}
        className="border rounded-md p-4 text-sm font-medium text-left flex items-center gap-2"
      >
        <MapPin size={16} />
        Cadastrar unidade
      </button>
      {sucesso && (
        <div style={{ color: C.oliveBright }} className="text-xs px-1">
          {sucesso}
        </div>
      )}
      {aberto && (
        <Modal onClose={() => !busy && setAberto(false)}>
          <div className="flex flex-col gap-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div style={{ color: C.text }} className="font-semibold">
                Cadastrar unidade
              </div>
              <button onClick={() => !busy && setAberto(false)} style={{ color: C.textFaint }} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={salvar} className="flex flex-col gap-2">
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Nome da unidade"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
              {repetida && (
                <div style={{ color: C.red }} className="text-xs">
                  Já existe a unidade "{repetida.name}".
                </div>
              )}
              <div style={{ color: C.textDim }} className="text-xs mt-1">
                Horários de aula (período, dias da semana e horário)
              </div>
              <HorariosEditor value={horarios} onChange={setHorarios} />
              {nome.trim() && problema && (
                <div style={{ color: C.brass }} className="text-xs">
                  {problema}
                </div>
              )}
              {msg && !msg.ok && (
                <div style={{ color: C.red }} className="text-xs">
                  {msg.texto}
                </div>
              )}
              <button
                type="submit"
                disabled={!nome.trim() || !!repetida || !!problema || busy}
                style={{ background: C.red, color: C.text }}
                className="rounded-md px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {busy ? "Salvando..." : "Cadastrar unidade"}
              </button>
            </form>
            <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
              Unidades cadastradas: {units.map((u) => u.name).join(", ") || "nenhuma"}. Para mudar o nome, os horários ou excluir uma
              unidade, fale com o Mestre Onan.
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CadastrarAlunoCard({ units }) {
  const [aberto, setAberto] = useState(false);
  const [sucesso, setSucesso] = useState("");
  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={() => {
          setSucesso("");
          setAberto(true);
        }}
        style={{ background: C.bgPanel, borderColor: C.line, color: C.textDim }}
        className="border rounded-md p-4 text-sm font-medium text-left flex items-center gap-2"
      >
        <Users size={16} />
        Cadastrar aluno presencialmente
      </button>
      {sucesso && (
        <div style={{ color: C.oliveBright }} className="text-xs px-1">
          {sucesso}
        </div>
      )}
      {aberto && <CadastroPresencialModal units={units} onClose={() => setAberto(false)} onSaved={(nome) => setSucesso(`${nome} cadastrado(a) com sucesso.`)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// EmailRecuperacaoCard — a própria pessoa inclui/troca o e-mail usado no
// "Esqueci a senha". O Firebase manda um link de confirmação; o e-mail só
// passa a valer depois do clique.
// ---------------------------------------------------------------------------
function EmailRecuperacaoCard({ me }) {
  const emailConta = auth.currentUser?.email || "";
  const temEmailReal = !!emailConta && !emailConta.endsWith("@teamonan.app");
  const [cpf, setCpf] = useState(emailConta.endsWith("@teamonan.app") ? emailConta.replace("@teamonan.app", "") : "");
  const [pendente, setPendente] = useState("");
  const [aberto, setAberto] = useState(false);
  const [emailDigitado, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      let c = cpf;
      if (!c) {
        const priv = await getDoc(doc(db, "studentsPrivate", me.id)).catch(() => null);
        c = (priv?.exists() && priv.data().cpf) || "";
        if (ativo) setCpf(c);
      }
      if (c) {
        const entry = await getCpfIndexEntry(c).catch(() => null);
        if (ativo && entry?.emailPendente && entry.emailPendente !== emailConta) setPendente(entry.emailPendente);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [me.id]);

  async function enviar(e, emailAlvo) {
    e?.preventDefault?.();
    const email = (emailAlvo ?? emailDigitado).trim();
    if (!email || busy) return;
    if (!cpf) {
      setMsg({ erro: true, texto: "Não encontrei o CPF do seu cadastro. Peça ajuda à equipe." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await pedirEmailRecuperacao(auth.currentUser, email, cpf);
      setPendente(email.trim());
      setEmail("");
      setAberto(false);
      setMsg({ erro: false, texto: `Enviamos um link para ${email.trim()}. Abra o e-mail e clique no link para confirmar (veja também o spam).` });
    } catch (err) {
      const code = err?.code || "";
      const texto =
        code === "auth/requires-recent-login"
          ? "Por segurança, saia, entre de novo e tente outra vez."
          : code === "auth/invalid-email"
          ? "Esse e-mail não parece válido."
          : code === "auth/email-already-in-use"
          ? "Esse e-mail já está sendo usado em outra conta."
          : code === "auth/too-many-requests"
          ? "Muitas tentativas seguidas. Espere alguns minutos e tente de novo."
          : `Não consegui enviar o link agora. Tente de novo. Se continuar, mande este código para a equipe: ${code || err?.message || "sem código"}`;
      setMsg({ erro: true, texto });
    }
    setBusy(false);
  }

  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div style={{ color: C.textFaint }} className="text-xs">
            E-mail de recuperação de senha
          </div>
          <div style={{ color: temEmailReal ? C.text : C.textDim }} className="truncate">
            {temEmailReal ? emailConta : "Nenhum confirmado"}
          </div>
          {pendente && (
            <div style={{ color: C.brass }} className="text-xs break-words">
              Aguardando confirmação: {pendente} (abra o link que enviamos; veja também o spam).{" "}
              <button type="button" onClick={() => enviar(null, pendente)} disabled={busy} className="underline underline-offset-2">
                {busy ? "Reenviando..." : "Reenviar link"}
              </button>
            </div>
          )}
        </div>
        {!aberto && (
          <button onClick={() => setAberto(true)} style={{ color: C.textDim }} className="text-xs underline underline-offset-2 shrink-0">
            {temEmailReal || pendente ? "Trocar" : "Incluir"}
          </button>
        )}
      </div>
      {aberto && (
        <form onSubmit={enviar} className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={emailDigitado}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
            autoFocus
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none flex-1 min-w-0"
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setAberto(false)} style={{ color: C.textFaint }} className="text-xs px-2">
              Cancelar
            </button>
            <button type="submit" disabled={busy || !emailDigitado.trim()} style={{ background: C.red, color: C.text }} className="rounded-md px-3 py-2 text-xs font-semibold disabled:opacity-50">
              {busy ? "Enviando..." : "Enviar link de confirmação"}
            </button>
          </div>
        </form>
      )}
      {msg && (
        <div style={{ color: msg.erro ? C.red : C.oliveBright }} className="text-xs">
          {msg.texto}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// TurmaCard — só para professores: marcar presença de vários alunos de uma
// vez (o professor é ele mesmo, fixo). Igual ao fluxo do admin, sem foto.
// ---------------------------------------------------------------------------
function TurmaCard({ me, units, students, classes, attendance }) {
  const [unitId, setUnitId] = useState(me.unitId || "");
  const [date, setDate] = useState(todayISO());
  const [periodo, setPeriodo] = useState("");
  const [popup, setPopup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [observacao, setObservacao] = useState("");
  const [todos, setTodos] = useState(false);
  const [resultadoTodos, setResultadoTodos] = useState("");
  const [periodoLista, setPeriodoLista] = useState("");
  const [busca, setBusca] = useState("");
  // período da aula: vem vazio e só oferece os períodos que a unidade tem nos horários
  // (com 1 período só, já vem marcado; unidade sem horários: os 3)
  const periodosTurma = periodosDaUnidade(units.find((u) => u.id === unitId)?.name);
  const chavePeriodosTurma = periodosTurma.join("|");
  useEffect(() => {
    if (!unitId) return;
    setPeriodo((atual) => (periodosTurma.includes(atual) ? atual : periodosTurma.length === 1 ? periodosTurma[0] : ""));
    setPeriodoLista((atual) => (periodosTurma.includes(atual) ? atual : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitId, chavePeriodosTurma]);

  const ready = unitId && date && periodo;
  // data anterior a hoje = presença retroativa, que exige justificativa
  const retroativa = !!date && date < todayISO();
  const faltaJustificativa = retroativa && !justificativa.trim();
  const currentClass = classes.find((c) => c.unitId === unitId && c.period === periodo && c.teacherId === me.id && c.date === date);
  // lista: alunos desta unidade (todos os períodos, ou o período escolhido no filtro);
  // a busca pelo nome acha gente de outra unidade (ver listaPresenca)
  const presentesIds = new Set(currentClass ? attendance.filter((a) => a.classId === currentClass.id).map((a) => a.studentId) : []);
  const roster = listaPresenca({ students, unitId, presentesIds, periodoLista, busca });

  useEffect(() => {
    setTodos(false);
    setResultadoTodos("");
  }, [unitId, date, periodo]);

  function registroDe(personId) {
    if (!currentClass) return null;
    return attendance.find((a) => a.classId === currentClass.id && a.studentId === personId) || null;
  }

  // regra: 1 presença por pessoa por dia + período (qualquer professor/unidade).
  // Manhã e noite no mesmo dia pode.
  function conflitoDe(personId) {
    return (
      attendance.find((a) => {
        if (a.studentId !== personId) return false;
        const cls = classes.find((c) => c.id === a.classId);
        if (!cls) return false;
        if (cls.date !== date || cls.period !== periodo) return false;
        if (currentClass && cls.id === currentClass.id) return false;
        return true;
      }) || null
    );
  }

  function extrasPresenca() {
    return {
      ...(retroativa
        ? { retroativo: true, justificativa: justificativa.trim(), lancadoPorTipo: "professor", lancadoPorNome: me.name || "", lancadoPorUid: auth.currentUser?.uid || null }
        : {}),
      ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
    };
  }

  // "Selecionar todos": quem ainda não tem presença (o próprio professor fica de fora: ele conta por dar a aula)
  const semPresenca = roster.filter((p) => !registroDe(p.id) && p.id !== me.id);
  const paraTodos = semPresenca.filter((p) => !conflitoDe(p.id));
  const comConflito = semPresenca.filter((p) => conflitoDe(p.id));

  async function confirmarTodos() {
    if (!ready || busy || faltaJustificativa || paraTodos.length === 0) return;
    setBusy(true);
    setResultadoTodos("");
    try {
      let classId = currentClass?.id;
      if (!classId) {
        const ref1 = await addDoc(collection(db, "classes"), { unitId, period: periodo, teacherId: me.id, date });
        classId = ref1.id;
      }
      const batch = writeBatch(db);
      for (const p of paraTodos) {
        batch.set(doc(collection(db, "attendance")), {
          classId,
          studentId: p.id,
          studentUid: p.uid || null,
          confirmedAt: serverTimestamp(),
          ...extrasPresenca(),
        });
      }
      await batch.commit();
      setResultadoTodos(
        `Presença confirmada para ${paraTodos.length} pessoa(s).` +
          (comConflito.length
            ? ` ${comConflito.length} já tinha(m) presença em outra aula nesse dia e período e ficou(aram) de fora: ${comConflito.map((p) => p.name).join(", ")}.`
            : "")
      );
      setTodos(false);
    } catch (e) {
      console.error(e);
      setResultadoTodos("Não consegui confirmar. Tente de novo. (" + (e.code || e.message || e) + ")");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAttendance(personId, personName) {
    if (!ready || busy) return;

    const conflict = conflitoDe(personId);
    if (conflict) {
      const cls = classes.find((c) => c.id === conflict.classId);
      const teacherName = nomeProfessor(cls.teacherId, students);
      const unitName = units.find((u) => u.id === cls.unitId)?.name || "—";
      setPopup({ personName, teacherName, unitName, period: cls.period });
      return;
    }

    setBusy(true);
    try {
      if (currentClass) {
        const existing = attendance.find((a) => a.classId === currentClass.id && a.studentId === personId);
        if (existing) {
          await deleteDoc(doc(db, "attendance", existing.id));
          setBusy(false);
          return;
        }
      }
      if (faltaJustificativa) return;
      let classId = currentClass?.id;
      if (!classId) {
        const ref1 = await addDoc(collection(db, "classes"), { unitId, period: periodo, teacherId: me.id, date });
        classId = ref1.id;
      }
      await addDoc(collection(db, "attendance"), {
        classId,
        studentId: personId,
        studentUid: students.find((s) => s.id === personId)?.uid || null,
        confirmedAt: serverTimestamp(),
        ...extrasPresenca(),
      });
    } finally {
      setBusy(false);
    }
  }

  const checkedCount = currentClass ? attendance.filter((a) => a.classId === currentClass.id).length : 0;

  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
      <div style={{ color: C.text }} className="font-semibold text-sm flex items-center gap-2">
        <Users size={16} />
        Marcar presença da turma
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Select value={unitId} onChange={setUnitId} placeholder="Unidade" options={units.map((u) => ({ value: u.id, label: u.name }))} />
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          style={{
            background: C.bgRaised,
            borderColor: C.line,
            color: C.text,
            height: "42px",
            boxSizing: "border-box",
            width: "100%",
            maxWidth: "100%",
            minWidth: 0,
          }}
          className="border rounded-md px-3 py-2 text-sm outline-none"
        />
        <Select value={periodo} onChange={setPeriodo} placeholder="Período da aula" options={periodosTurma.map((p) => ({ value: p, label: p }))} />
      </div>
      {avisoPeriodoFixo(units.find((u) => u.id === unitId)?.name, date, false) && (
        <div style={{ color: C.textFaint }} className="text-xs -mt-1">
          {avisoPeriodoFixo(units.find((u) => u.id === unitId)?.name, date, false)}
        </div>
      )}

      {!ready && (
        <div style={{ color: C.textFaint }} className="text-xs">
          Selecione unidade, data e período para ver a lista.
        </div>
      )}

      {ready && retroativa && <JustificativaRetroativa value={justificativa} onChange={setJustificativa} />}

      {ready && (
        <>
          <ObservacaoGeral value={observacao} onChange={setObservacao} />
          <FiltroLista periodoLista={periodoLista} onPeriodoLista={setPeriodoLista} periodos={periodosTurma} busca={busca} onBusca={setBusca} />
          {roster.length > 0 && (
            <SelecionarTodos
              marcado={todos}
              onChange={(v) => {
                setTodos(v);
                setResultadoTodos("");
              }}
            />
          )}
        </>
      )}

      {ready && roster.length === 0 && (
        <div style={{ color: C.textFaint }} className="text-xs">
          {busca ? "Ninguém encontrado com esse nome." : "Ninguém cadastrado nessa unidade."}
        </div>
      )}

      {ready && roster.length > 0 && (
        <div style={{ borderColor: C.line }} className="border rounded-md overflow-hidden">
          <div style={{ borderColor: C.lineSoft, color: C.textDim }} className="border-b px-3 py-2 flex items-center justify-between text-xs">
            <span>
              {fmtDate(date)} · {periodo}
            </span>
            <span style={{ color: C.oliveBright }} className="font-semibold">
              {checkedCount}/{roster.length} presentes
            </span>
          </div>
          {roster.map((p) => {
            const registro = registroDe(p.id);
            const checked = !!registro;
            return (
              <div key={p.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-3 py-2">
                <div style={{ color: C.text }} className="text-sm min-w-0">
                  {p.name}
                  {p.tipo === "professor" && (
                    <span style={{ color: C.brass }} className="text-xs ml-2">
                      (professor)
                    </span>
                  )}
                  <TagCadastro pessoa={p} unitId={unitId} periodo={periodo} units={units} />
                  <MarcaRetroativa registro={registro} />
                  <MarcaDataCorrigida registro={registro} />
                </div>
                <button
                  onClick={() => toggleAttendance(p.id, p.name)}
                  disabled={busy || (!checked && faltaJustificativa)}
                  title={!checked && faltaJustificativa ? "Escreva a justificativa da presença retroativa" : undefined}
                  style={{
                    background: checked ? C.olive : "transparent",
                    borderColor: checked || (todos && paraTodos.includes(p)) ? C.olive : C.line,
                    borderStyle: !checked && todos && paraTodos.includes(p) ? "dashed" : "solid",
                  }}
                  className="w-7 h-7 rounded-md border flex items-center justify-center disabled:opacity-50 shrink-0"
                >
                  {checked && <Check size={14} color={C.text} />}
                  {!checked && todos && paraTodos.includes(p) && <Check size={14} color={C.olive} />}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {ready && roster.length > 0 && (todos || resultadoTodos) && (
        <ConfirmarTodos
          mostrarBotao={todos}
          faltam={paraTodos.length}
          onConfirmar={confirmarTodos}
          busy={busy}
          bloqueado={faltaJustificativa}
          motivoBloqueio="Escreva a justificativa da presença retroativa acima."
          resultado={resultadoTodos}
        />
      )}

      {popup && (
        <Modal onClose={() => setPopup(null)}>
          <div className="flex flex-col items-center text-center gap-3 p-2">
            <div style={{ background: C.redDim }} className="w-11 h-11 rounded-full flex items-center justify-center">
              <AlertTriangle size={20} color={C.text} />
            </div>
            <div style={{ color: C.text }} className="font-semibold">
              Presença já confirmada
            </div>
            <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
              {popup.personName} já tem presença em {fmtDate(date)} (período da {(popup.period || "").toLowerCase()}, com o professor{" "}
              {popup.teacherName}, {popup.unitName}). Cada pessoa só pode ter 1 presença por período no mesmo dia.
            </div>
            <button onClick={() => setPopup(null)} style={{ background: C.red, color: C.text }} className="mt-1 rounded-md px-4 py-2 text-sm font-semibold w-full">
              Entendi
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// podeRetroativo: professor com acesso de equipe pode lançar a própria presença
// de um dia anterior, com justificativa (igual à tela da equipe); aluno não.
function CheckInCard({ me, units, professores, classes, attendance, podeRetroativo = false, precisaAutorizarLocal = false, onPedirAutorizacao }) {
  const [unitId, setUnitId] = useState(me.unitId || "");
  const [teacherId, setTeacherId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [periodo, setPeriodo] = useState(me.periodo || "");
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState(null);
  const [done, setDone] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  // "camera" = tirada agora pelo app; "galeria" = foto escolhida (ex.: enviada pelo professor)
  const [fotoOrigem, setFotoOrigem] = useState("");
  const [etapa, setEtapa] = useState("");

  // grade fixa (Matraca/Takeda): período definido pela unidade + dia da semana
  const fixoCheckIn = periodoFixo(units.find((u) => u.id === unitId)?.name, date);
  useEffect(() => {
    if (fixoCheckIn) setPeriodo(fixoCheckIn);
  }, [fixoCheckIn]);
  // só os períodos que a unidade tem na grade (unidade sem grade: todos)
  const periodosUnidade = periodosDaUnidade(units.find((u) => u.id === unitId)?.name);
  const chavePeriodos = periodosUnidade.join("|");
  useEffect(() => {
    if (!unitId) return;
    setPeriodo((atual) => {
      if (periodosUnidade.includes(atual)) return atual;
      return periodosUnidade.length === 1 ? periodosUnidade[0] : "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitId, chavePeriodos]);

  const retroativa = podeRetroativo && !!date && date < todayISO();

  // presença de hoje só a partir do horário de término da aula (grade da unidade)
  const [agora, setAgora] = useState(horaBrasilia());
  useEffect(() => {
    const t = setInterval(() => setAgora(horaBrasilia()), 20000);
    return () => clearInterval(t);
  }, []);
  const unitName = units.find((u) => u.id === unitId)?.name || "";
  const travada = presencaAindaTravada(unitName, date, periodo, todayISO(), agora);
  // unidade da grade sem aula nesse dia + período: não deixa marcar
  const semAula = semAulaNaGrade(unitName, date, periodo);

  // retroativa: foto opcional, justificativa obrigatória
  const ready = unitId && teacherId && date && periodo && !travada && !semAula && (photoDataUrl || retroativa) && (!retroativa || justificativa.trim());

  const currentClass = classes.find((c) => c.unitId === unitId && c.period === periodo && c.teacherId === teacherId && c.date === date);
  // regra: 1 presença por dia + período. Qualquer presença do aluno nessa data e
  // nesse período (em qualquer professor ou unidade) já conta; outro período pode.
  const presencaDoDia =
    attendance.find((a) => {
      if (a.studentId !== me.id) return false;
      const c = classes.find((cl) => cl.id === a.classId);
      return c?.date === date && c?.period === periodo;
    }) || null;
  const aulaDoDia = presencaDoDia ? classes.find((c) => c.id === presencaDoDia.classId) : null;
  const alreadyMarked = !!presencaDoDia;

  async function handlePhoto(e, origem) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDone(false);
    setCompressing(true);
    try {
      const dataUrl = await compressPhoto(file);
      setPhotoDataUrl(dataUrl);
      setFotoOrigem(origem);
    } catch (err) {
      setPopup({ genericError: true });
    }
    setCompressing(false);
  }

  const hoje = todayISO();
  const teacherName = professores.find((p) => p.id === teacherId)?.name || "";

  async function handleConfirm() {
    if (!ready || busy || alreadyMarked) return;

    // O aluno só marca presença no dia da aula. Presença de outro dia, só com
    // o mestre ou o professor (eles lançam pela tela da equipe).
    if (date !== hoje && !retroativa) {
      setPopup({ dataInvalida: date < hoje ? "passada" : "futura" });
      return;
    }
    if (semAula || presencaAindaTravada(unitName, date, periodo, todayISO(), horaBrasilia())) return;
    // presença do dia exige a autorização da localização (cláusula 8 do termo)
    if (!retroativa && precisaAutorizarLocal) {
      onPedirAutorizacao?.();
      return;
    }

    setBusy(true);

    // localização obrigatória na presença do dia (não na retroativa do professor)
    let localizacao = null;
    if (!retroativa) {
      setEtapa("Pegando sua localização...");
      try {
        localizacao = await pegarLocalizacao();
      } catch (err) {
        setEtapa("");
        setBusy(false);
        setPopup({ semLocalizacao: err?.code === 1 ? "negada" : "falhou" });
        return;
      }
    }

    // carimbo na foto: data/hora (Brasília), unidade, origem e localização
    let fotoFinal = photoDataUrl;
    if (photoDataUrl) {
      setEtapa("Preparando a foto...");
      try {
        fotoFinal = await carimbarFoto(photoDataUrl, [
          `${dataHoraBrasilia()} · ${unitName} · ${periodo}`,
          fotoOrigem === "galeria" ? "Foto da galeria (enviada)" : "Foto tirada na hora",
          localizacao ? `Local: ${localizacao.lat}, ${localizacao.lng} (±${localizacao.precisao} m)` : "Sem localização (presença retroativa)",
        ]);
      } catch (err) {
        fotoFinal = photoDataUrl;
      }
    }
    setEtapa("Enviando...");

    try {
      let classId = currentClass?.id;
      if (!classId) {
        const ref1 = await addDoc(collection(db, "classes"), { unitId, period: periodo, teacherId, date });
        classId = ref1.id;
      }
      await addDoc(collection(db, "attendance"), {
        classId,
        studentId: me.id,
        studentUid: me.uid || auth.currentUser.uid,
        ...(fotoFinal ? { photoUrl: fotoFinal, fotoOrigem: fotoOrigem || "galeria" } : {}),
        ...(localizacao ? { localizacao } : {}),
        confirmedAt: serverTimestamp(),
        ...(retroativa
          ? { retroativo: true, justificativa: justificativa.trim(), lancadoPorTipo: "professor", lancadoPorNome: me.name || "", lancadoPorUid: auth.currentUser?.uid || null }
          : { selfCheckIn: true }),
      });
      setJustificativa("");
      setDone(true);
      setPhotoDataUrl(null);
      setFotoOrigem("");
    } catch (err) {
      setPopup({ genericError: true });
    }
    setEtapa("");
    setBusy(false);
  }

  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
      <div style={{ color: C.text }} className="font-semibold text-sm">
        Marcar minha presença
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <FieldLabel>Unidade</FieldLabel>
          <Select value={unitId} onChange={setUnitId} placeholder="Unidade" options={units.map((u) => ({ value: u.id, label: u.name }))} />
        </div>
        <div>
          <FieldLabel>Período</FieldLabel>
          <Select value={periodo} onChange={setPeriodo} placeholder="Período" options={periodosUnidade.map((p) => ({ value: p, label: p }))} />
        </div>
        <div>
          <FieldLabel>Professor</FieldLabel>
          <Select value={teacherId} onChange={setTeacherId} placeholder="Professor" options={professores.map((p) => ({ value: p.id, label: p.name }))} />
        </div>
        <div style={{ minWidth: 0 }}>
          <FieldLabel>Data</FieldLabel>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            max={hoje}
            style={{
              background: C.bgRaised,
              borderColor: C.line,
              color: C.text,
              height: "42px",
              boxSizing: "border-box",
              width: "100%",
              maxWidth: "100%",
              minWidth: 0,
            }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
        </div>
      </div>
      {avisoPeriodoFixo(units.find((u) => u.id === unitId)?.name, date) && (
        <div style={{ color: C.textFaint }} className="text-xs -mt-1">
          {avisoPeriodoFixo(units.find((u) => u.id === unitId)?.name, date)}
        </div>
      )}

      {retroativa && !alreadyMarked && <JustificativaRetroativa value={justificativa} onChange={setJustificativa} />}

      {semAula && !alreadyMarked && (
        <div style={{ background: C.bgRaised, borderColor: C.brass, color: C.brass }} className="border rounded-md p-3 text-xs leading-relaxed flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            <b>Sem aula nesse dia e período</b> em {unitName}. Aulas de {unitName}: {resumoGrade(unitName)}. Confira a unidade, a data e o
            período.
          </span>
        </div>
      )}

      {travada && !alreadyMarked && (
        <div style={{ background: C.bgRaised, borderColor: C.brass, color: C.brass }} className="border rounded-md p-3 text-xs leading-relaxed flex items-start gap-2">
          <Clock size={14} className="shrink-0 mt-0.5" />
          <span>
            A presença desta aula ({unitName}, {periodo.toLowerCase()}, das {fmtHora(travada.inicio)} às {fmtHora(travada.fim)}) fica liberada a partir
            das <b>{fmtHora(travada.fim)}</b>, depois que a aula termina, e vale até o fim do dia.
          </span>
        </div>
      )}

      {date && date !== hoje && !retroativa && !alreadyMarked && (
        <div style={{ background: C.bgRaised, borderColor: C.brass, color: C.brass }} className="border rounded-md p-3 text-xs leading-relaxed flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            Só dá para marcar presença no dia da aula ({fmtDate(hoje)}). Para uma aula de outro dia, procure o {NOME_MESTRE}
            {teacherName ? ` ou o professor ${teacherName}` : " ou o seu professor"}.
          </span>
        </div>
      )}

      {alreadyMarked ? (
        <div style={{ background: C.bgRaised, color: C.oliveBright }} className="rounded-md p-3 text-sm flex items-center gap-2">
          <Check size={16} />
          <span>
            <b>Presença já confirmada</b> para {fmtDate(date)}
            {aulaDoDia && (
              <>
                {" "}· {aulaDoDia.period} · professor {professores.find((p) => p.id === aulaDoDia.teacherId)?.name || "—"} ·{" "}
                {units.find((u) => u.id === aulaDoDia.unitId)?.name || "—"}
              </>
            )}
            . Só pode ter 1 presença por período no mesmo dia; se treinou em outro período hoje, troque o período acima.
            {presencaDoDia?.observacao && (
              <span style={{ color: C.brass }} className="block text-xs mt-1">
                Obs. da equipe: {presencaDoDia.observacao}
              </span>
            )}
          </span>
        </div>
      ) : (
        <>
          {retroativa && (
            <div style={{ color: C.textFaint }} className="text-xs -mb-1">
              Foto opcional na presença retroativa.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label
              style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
              className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {compressing ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
              {compressing ? "Preparando foto..." : photoDataUrl && fotoOrigem === "camera" ? "Tirar outra foto" : "Tirar foto agora"}
              <input type="file" accept="image/*" capture="user" onChange={(e) => handlePhoto(e, "camera")} className="hidden" disabled={compressing} />
            </label>
            <label
              style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
              className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImageIcon size={16} />
              {photoDataUrl && fotoOrigem === "galeria" ? "Escolher outra foto" : "Usar foto enviada pelo professor"}
              <input type="file" accept="image/*" onChange={(e) => handlePhoto(e, "galeria")} className="hidden" disabled={compressing} />
            </label>
          </div>
          {!retroativa && (
            <div style={{ color: C.textFaint }} className="text-xs -mt-1 flex items-start gap-1.5">
              <MapPin size={12} className="shrink-0 mt-0.5" />
              <span>Ao confirmar, o app pega sua localização (permita quando o celular perguntar). A data, a hora e o local ficam carimbados na foto.</span>
            </div>
          )}

          {photoDataUrl && (
            <img src={photoDataUrl} alt="Prévia da foto" className="rounded-md w-full max-h-48 object-cover" />
          )}

          {done && (
            <div style={{ color: C.oliveBright }} className="text-sm flex items-center gap-2">
              <Check size={16} />
              Presença confirmada!
            </div>
          )}

          <button
            onClick={handleConfirm}
            disabled={!ready || busy}
            style={{ background: C.red, color: C.text }}
            className="rounded-md py-2.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {busy && etapa ? etapa : "Confirmar presença"}
          </button>
        </>
      )}

      {popup && (
        <Modal onClose={() => setPopup(null)}>
          <div className="flex flex-col items-center text-center gap-3 p-2">
            <div style={{ background: C.redDim }} className="w-11 h-11 rounded-full flex items-center justify-center">
              <AlertTriangle size={20} color={C.text} />
            </div>
            {popup.genericError ? (
              <div style={{ color: C.textDim }} className="text-sm">
                Não consegui enviar sua presença agora. Tente de novo.
              </div>
            ) : popup.semLocalizacao ? (
              <>
                <div style={{ color: C.text }} className="font-semibold">
                  {popup.semLocalizacao === "negada" ? "Ative a localização para marcar presença" : "Não consegui pegar sua localização"}
                </div>
                <div style={{ color: C.textDim }} className="text-sm leading-relaxed text-left">
                  {popup.semLocalizacao === "negada" ? (
                    <>
                      A presença só é marcada com a localização. Para liberar:
                      <br />• <b>Android (Chrome):</b> toque no cadeado ao lado do endereço do site → Permissões → Localização → Permitir.
                      <br />• <b>iPhone:</b> Ajustes → Privacidade → Serviços de Localização (ligado) → Safari (ou Chrome) → "Ao Usar o App".
                      <br />Depois toque em Confirmar presença de novo.
                    </>
                  ) : (
                    <>Confira se a localização (GPS) do celular está ligada e tente de novo. Se continuar, vá para um lugar aberto ou perto de uma janela.</>
                  )}
                </div>
              </>
            ) : popup.dataInvalida ? (
              <>
                <div style={{ color: C.text }} className="font-semibold">
                  {popup.dataInvalida === "passada" ? "Não é possível marcar presença retroativa" : "Ainda não é o dia dessa aula"}
                </div>
                <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
                  Você só pode marcar presença no dia da aula ({fmtDate(hoje)}).
                  {popup.dataInvalida === "passada" &&
                    ` Se você treinou nesse dia e esqueceu de marcar, procure o ${NOME_MESTRE}${teacherName ? ` ou o professor ${teacherName}` : " ou o seu professor"} para lançar a presença.`}
                </div>
              </>
            ) : null}
            <button onClick={() => setPopup(null)} style={{ background: C.red, color: C.text }} className="mt-1 rounded-md px-4 py-2 text-sm font-semibold w-full">
              Entendi
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Pop-up de autorização da localização (cláusula 8 do termo) para quem já era
// cadastrado antes dela. "Autorizo" grava em studentsPrivate e já pede a
// permissão de localização do celular; "Agora não" volta no próximo acesso.
function AutorizacaoLocalizacaoModal({ me, onClose }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");

  async function autorizar() {
    setBusy(true);
    setErro("");
    try {
      await setDoc(
        doc(db, "studentsPrivate", me.id),
        { uid: auth.currentUser?.uid || me.uid, localizacaoAceita: true, localizacaoAceitaEm: serverTimestamp() },
        { merge: true }
      );
    } catch (err) {
      setErro("Não consegui salvar a autorização agora. Tente de novo.");
      setBusy(false);
      return;
    }
    // já dispara o "Permitir localização?" do celular (o resultado não importa aqui)
    await pegarLocalizacao().catch(() => {});
    setBusy(false);
    onClose();
  }

  return (
    <Modal onClose={() => {}}>
      <div className="flex flex-col gap-3 p-2">
        <div className="flex items-center gap-2" style={{ color: C.text }}>
          <MapPin size={18} color={C.red} />
          <span className="font-semibold">Autorização de localização</span>
        </div>
        <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
          O termo da Team Onan ganhou uma cláusula nova. Para marcar presença, o app passa a usar a localização do seu celular
          no momento da marcação.
        </div>
        <div style={{ background: C.bgRaised, borderColor: C.line, color: C.text }} className="border rounded-md p-3 text-sm leading-relaxed">
          <b>3. LOCALIZAÇÃO NA MARCAÇÃO DE PRESENÇA:</b>
          <br />
          8. Autorizo a coleta da minha localização no momento da marcação de presença, apenas para conferência da presença.
        </div>
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          Ao tocar em "Autorizo", o celular pode perguntar se permite o acesso à localização: toque em <b>Permitir</b>. Sem essa
          autorização não é possível marcar presença.
        </div>
        {erro && (
          <div style={{ color: C.red }} className="text-xs">
            {erro}
          </div>
        )}
        <button onClick={autorizar} disabled={busy} style={{ background: C.red, color: C.text }} className="rounded-md py-2.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Autorizo
        </button>
        <button onClick={onClose} disabled={busy} style={{ color: C.textDim }} className="text-xs underline underline-offset-2">
          Agora não (vou ver de novo no próximo acesso)
        </button>
      </div>
    </Modal>
  );
}
