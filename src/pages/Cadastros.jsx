import { useState, useRef, useEffect } from "react";
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, getDoc, getDocs, writeBatch, deleteField, serverTimestamp } from "firebase/firestore";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Plus, Trash2, Pencil, X, Mic, Upload, Loader2, AlertTriangle, Check, Clock, Camera, Lock, LockOpen } from "lucide-react";
import { db, auth } from "../firebase";
import { CadastroPresencialModal, JanelaFormulario } from "../CadastroPresencial";
import { createStudent, updateStudent, deleteStudent, approveStudent, rejectStudent, splitStudent, PRIVATE_FIELDS, nomeProfessor, bloquearStudent, desbloquearStudent } from "../data";
import { C, PERIODS, GRAUS, tipoFromGrau, fmtDate, grauEdicaoLiberada, seteDiasAPartirDeHoje, calcularIdade, ehMenorDeIdade, compressPhoto, todayISO, dataBrasilia, FUSO } from "../theme";
import { periodoFixo, resumoGrade, validarHorarios, horariosParaSalvar } from "../grade";
import { HorariosEditor, HorariosModal, HORARIO_VAZIO } from "../HorariosUnidade";
import { Select, Modal, BlocoResponsavel, validarResponsavel, DocumentosConferencia, faltandoParaAprovar, RecusaModal } from "../ui";

function normalize(str) {
  return (str || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export default function Cadastros({ units, students, roles = [], classes = [] }) {
  const [tab, setTab] = useState("unidades");
  const pendentesCount = students.filter((s) => s.status === "pendente").length;
  // Manutenção só aparece para quem tem dev:true no próprio documento roles/{uid}
  // (só você, no console). É controle de tela; as regras continuam sendo admin.
  const uid = auth.currentUser?.uid;
  const isDev = !!uid && roles.some((r) => r.id === uid && r.dev === true);

  return (
    <div className="max-w-2xl">
      <div style={{ borderColor: C.line }} className="border-b flex gap-1 mb-4 flex-wrap">
        {[
          ["unidades", "Unidades"],
          ["pessoas", "Alunos e Professores"],
          ["aprovacoes", `Aprovações${pendentesCount ? ` (${pendentesCount})` : ""}`],
          ["termos", "Termos"],
          ...(isDev ? [["manutencao", "Manutenção"]] : []),
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{ color: tab === key ? C.text : key === "aprovacoes" && pendentesCount ? C.brass : C.textFaint, borderColor: tab === key ? C.red : "transparent" }}
            className="text-sm px-3 py-2 border-b-2 -mb-px font-medium"
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "unidades" && <UnitList units={units} students={students} classes={classes} />}
      {tab === "pessoas" && <PeopleList units={units} students={students} />}
      {tab === "aprovacoes" && <Aprovacoes students={students} units={units} />}
      {tab === "termos" && <Termos students={students} />}
      {isDev && tab === "manutencao" && <Manutencao students={students} units={units} roles={roles} classes={classes} />}
    </div>
  );
}

function Aprovacoes({ students, units }) {
  const pendentes = students.filter((s) => s.status === "pendente");
  const [confirmandoRecusa, setConfirmandoRecusa] = useState(null);
  const [conferidos, setConferidos] = useState({});

  async function aprovar(s) {
    if (faltandoParaAprovar(s).length > 0 || !conferidos[s.id]) return;
    await approveStudent(s);
  }

  async function recusar(s, motivo) {
    await rejectStudent(s, motivo, { tipo: "admin" });
    setConfirmandoRecusa(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
        Novos cadastros feitos pela própria pessoa (aluno ou professor) ficam aqui até alguém da equipe ou um professor já
        aprovado confirmar. Quem aprovar primeiro resolve — some da lista dos dois. Recusar apaga o cadastro; a pessoa
        continua com o login, vê o motivo da recusa ao entrar e pode preencher os dados de novo.
      </div>
      {pendentes.length === 0 && (
        <div style={{ background: C.bgPanel, borderColor: C.line, color: C.textFaint }} className="border rounded-md p-6 text-sm text-center">
          Nenhum cadastro esperando aprovação.
        </div>
      )}
      {pendentes.map((s) => (
        <div key={s.id} style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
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
          <div className="flex items-center gap-2 shrink-0">
            {confirmandoRecusa === s.id && (
              <RecusaModal nome={s.name} onConfirm={(motivo) => recusar(s, motivo)} onClose={() => setConfirmandoRecusa(null)} />
            )}
              <>
                <button
                  onClick={() => setConfirmandoRecusa(s.id)}
                  style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
                  className="border rounded-md px-3 py-2 text-sm font-medium flex items-center gap-1.5"
                >
                  <X size={14} />
                  Recusar
                </button>
                <button
                  onClick={() => aprovar(s)}
                  disabled={!conferidos[s.id] || faltandoParaAprovar(s).length > 0}
                  style={{ background: C.red, color: C.text }}
                  className="rounded-md px-3 py-2 text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Check size={14} />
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

function Termos({ students }) {
  const aceitaram = students
    .filter((s) => s.termosAceitos)
    .map((s) => ({
      id: s.id,
      name: s.name || "(sem nome)",
      cpf: s.cpf || "",
      tipo: s.tipo,
      quando: s.termosAceitosEm?.toDate ? s.termosAceitosEm.toDate() : null,
    }))
    .sort((a, b) => (b.quando?.getTime() || 0) - (a.quando?.getTime() || 0));
  const naoAceitaram = students.filter((s) => !s.termosAceitos);

  return (
    <div className="flex flex-col gap-4">
      <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
        Registro de quem já aceitou o termo de responsabilidade e uso de imagem pelo app, com data e hora (do servidor,
        não do celular da pessoa — não dá pra falsificar).
      </div>
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
        {aceitaram.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
            Ninguém aceitou o termo pelo app ainda.
          </div>
        )}
        {aceitaram.map((s) => (
          <div key={s.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-4 py-2.5 gap-2">
            <div className="min-w-0">
              <div style={{ color: C.text }} className="text-sm truncate">
                {s.name}
                <span style={{ color: s.tipo === "professor" ? C.brass : C.textFaint }} className="text-xs ml-2">
                  {s.tipo === "professor" ? "Professor" : "Aluno"}
                </span>
              </div>
              {s.cpf && (
                <div style={{ color: C.textFaint }} className="text-xs truncate">
                  {s.cpf}
                </div>
              )}
            </div>
            <div style={{ color: C.oliveBright }} className="text-xs text-right shrink-0">
              {s.quando
                ? `${fmtDate(dataBrasilia(s.quando))} às ${s.quando.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}`
                : "—"}
            </div>
          </div>
        ))}
      </div>

      {naoAceitaram.length > 0 && (
        <div>
          <div style={{ color: C.textFaint }} className="text-xs font-medium mb-2">
            Ainda sem aceite registrado ({naoAceitaram.length}) — geralmente cadastros feitos direto pela equipe.
          </div>
          <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
            {naoAceitaram.map((s) => (
              <div key={s.id} style={{ borderColor: C.lineSoft, color: C.textFaint }} className="border-b last:border-0 px-4 py-2 text-xs truncate">
                {s.name || "(sem nome)"}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function semAcentoNome(str) {
  return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function UnitList({ units, students = [], classes = [] }) {
  const [excluir, setExcluir] = useState(null); // { unidade, alunos, aulas, destino }
  const [excluindo, setExcluindo] = useState(false);
  const [name, setName] = useState("");
  const [horarios, setHorarios] = useState([{ ...HORARIO_VAZIO }]);
  const [horariosDe, setHorariosDe] = useState(null); // unidade com a janela de horários aberta
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");

  async function handleAdd(e) {
    e.preventDefault();
    if (!name.trim() || busy || validarHorarios(horarios)) return;
    setBusy(true);
    await addDoc(collection(db, "units"), { name: name.trim(), horarios: horariosParaSalvar(horarios) });
    setName("");
    setHorarios([{ ...HORARIO_VAZIO }]);
    setBusy(false);
  }

  function usoDaUnidade(id) {
    return {
      alunos: students.filter((st) => st.unitId === id),
      aulas: new Set(classes.filter((c) => c.unitId === id).map((c) => c.date)).size,
    };
  }

  // Antes de excluir: unidade com aulas não sai (perderia o histórico). Se tiver
  // alunos, eles são movidos para outra unidade escolhida.
  function handleRemove(id) {
    const unidade = units.find((u) => u.id === id);
    const { alunos, aulas } = usoDaUnidade(id);
    const mesmoNome = units.find((u) => u.id !== id && semAcentoNome(u.name) === semAcentoNome(unidade.name));
    setExcluir({ unidade, alunos, aulas, destino: mesmoNome?.id || "" });
  }

  async function confirmarExclusao() {
    if (!excluir || excluir.aulas > 0) return;
    if (excluir.alunos.length && !excluir.destino) return;
    setExcluindo(true);
    try {
      const batch = writeBatch(db);
      for (const st of excluir.alunos) batch.update(doc(db, "students", st.id), { unitId: excluir.destino });
      batch.delete(doc(db, "units", excluir.unidade.id));
      await batch.commit();
      setExcluir(null);
    } catch (e) {
      console.error(e);
      alert("Não consegui excluir: " + (e.message || e));
    }
    setExcluindo(false);
  }

  function startEdit(u) {
    setEditingId(u.id);
    setEditValue(u.name);
  }

  async function saveEdit(id) {
    if (!editValue.trim()) return;
    await updateDoc(doc(db, "units", id), { name: editValue.trim() });
    setEditingId(null);
  }

  async function liberarGrau(id) {
    await updateDoc(doc(db, "units", id), { grauLiberadoAte: seteDiasAPartirDeHoje() });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleAdd} style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-3 flex flex-col gap-2">
        <div style={{ color: C.text }} className="text-sm font-semibold">
          Nova unidade
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome da unidade"
          style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
          className="border rounded-md px-3 py-2 text-sm outline-none w-full"
        />
        <div style={{ color: C.textDim }} className="text-xs">
          Horários de aula (período, dias da semana e horário)
        </div>
        <HorariosEditor value={horarios} onChange={setHorarios} />
        {name.trim() && validarHorarios(horarios) && (
          <div style={{ color: C.brass }} className="text-xs">
            {validarHorarios(horarios)}
          </div>
        )}
        <button
          type="submit"
          disabled={busy || !name.trim() || !!validarHorarios(horarios)}
          style={{ background: C.red, color: C.text }}
          className="rounded-md py-2 flex items-center justify-center gap-1.5 text-sm font-semibold disabled:opacity-50"
        >
          <Plus size={16} /> Cadastrar unidade
        </button>
      </form>
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
        {units.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
            Nada cadastrado ainda.
          </div>
        )}
        {[...units].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((u) => {
          const liberado = grauEdicaoLiberada(u);
          return (
            <div key={u.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex flex-wrap items-center justify-between px-4 py-2.5 gap-2">
              {editingId === u.id ? (
                <>
                  <input
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    autoFocus
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-2 py-1 text-sm outline-none flex-1"
                  />
                  <button onClick={() => saveEdit(u.id)} style={{ color: C.oliveBright }} className="text-xs font-semibold shrink-0">
                    Salvar
                  </button>
                  <button onClick={() => setEditingId(null)} style={{ color: C.textFaint }} className="shrink-0">
                    <X size={14} />
                  </button>
                </>
              ) : (
                <>
                  <div className="min-w-0 flex-1 basis-60">
                    <div style={{ color: C.text }} className="text-sm">
                      {u.name}
                    </div>
                    <div style={{ color: C.textFaint }} className="text-xs">
                      {usoDaUnidade(u.id).alunos.length} aluno(s)/professor(es) · {usoDaUnidade(u.id).aulas} dia(s) com aula
                    </div>
                    <div style={{ color: resumoGrade(u.name) ? C.textDim : C.brass }} className="text-xs">
                      {resumoGrade(u.name) ? `Aulas: ${resumoGrade(u.name)}` : "Sem horários cadastrados (presença sem trava de horário)"}
                    </div>
                    <div style={{ color: liberado ? C.oliveBright : C.textFaint }} className="text-xs flex items-center gap-1">
                      <Clock size={11} />
                      {liberado ? `Troca de grau liberada até ${fmtDate(u.grauLiberadoAte)}` : "Troca de grau bloqueada"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => setHorariosDe(u)} style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }} className="border rounded-md px-2 py-1 text-xs">
                      Horários
                    </button>
                    <button onClick={() => liberarGrau(u.id)} style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }} className="border rounded-md px-2 py-1 text-xs">
                      Liberar 7 dias
                    </button>
                    <button onClick={() => startEdit(u)} style={{ color: C.textFaint }}>
                      <Pencil size={14} />
                    </button>
                    <button onClick={() => handleRemove(u.id)} style={{ color: C.textFaint }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {horariosDe && <HorariosModal unidade={horariosDe} onClose={() => setHorariosDe(null)} />}

      {excluir && (
        <Modal onClose={() => setExcluir(null)}>
          <div className="flex flex-col gap-3 p-1">
            <div style={{ color: C.text }} className="font-semibold">
              Excluir a unidade "{excluir.unidade.name}"?
            </div>
            {excluir.aulas > 0 ? (
              <>
                <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
                  Essa unidade tem {excluir.aulas} dia(s) com aula registrados. Para não perder o histórico de presenças, ela não pode ser
                  excluída. Se existe outra unidade com o mesmo nome, exclua a outra (a que não tem aulas).
                </div>
                <button onClick={() => setExcluir(null)} style={{ background: C.bgRaised, color: C.text }} className="rounded-md py-2 text-sm font-semibold">
                  Entendi
                </button>
              </>
            ) : (
              <>
                <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
                  Ela não tem nenhuma aula registrada.
                  {excluir.alunos.length > 0
                    ? ` Tem ${excluir.alunos.length} aluno(s)/professor(es) cadastrados nela, que serão movidos para a unidade escolhida abaixo.`
                    : " Também não tem ninguém cadastrado nela."}
                </div>
                {excluir.alunos.length > 0 && (
                  <>
                    <div style={{ color: C.textFaint }} className="text-xs">
                      {excluir.alunos.map((a) => a.name).join(", ")}
                    </div>
                    <Select
                      value={excluir.destino}
                      onChange={(v) => setExcluir((e) => ({ ...e, destino: v }))}
                      placeholder="Mover essas pessoas para..."
                      options={units.filter((u) => u.id !== excluir.unidade.id).map((u) => ({ value: u.id, label: u.name }))}
                    />
                  </>
                )}
                <button
                  onClick={confirmarExclusao}
                  disabled={excluindo || (excluir.alunos.length > 0 && !excluir.destino)}
                  style={{ background: C.red, color: C.text }}
                  className="rounded-md py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {excluindo ? "Excluindo..." : excluir.alunos.length ? "Mover pessoas e excluir unidade" : "Excluir unidade"}
                </button>
                <button onClick={() => setExcluir(null)} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2">
                  Cancelar
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Manutencao({ students, units = [], roles = [], classes = [] }) {
  const [migrando, setMigrando] = useState(false);
  const [migracaoResultado, setMigracaoResultado] = useState("");
  const [confirmZerar, setConfirmZerar] = useState(false);
  const [zerando, setZerando] = useState(false);
  const [zeradoResultado, setZeradoResultado] = useState("");

  // Rode depois de publicar as novas regras. É segura para repetir:
  // 1) move CPF/nascimento/termo/autorização para a coleção privada;
  // 2) marca como aprovado quem não tinha status;
  // 3) prepara o índice de CPF dos cadastros sem login;
  // 4) libera acesso de professor a professores que já têm login.
  async function migrarCadastrosAntigos() {
    setMigrando(true);
    setMigracaoResultado("");
    try {
      const snap = await getDocs(collection(db, "students"));
      const roleUids = new Set(roles.map((r) => r.id));
      let movidos = 0,
        indices = 0,
        professores = 0;
      for (const d of snap.docs) {
        const s = { id: d.id, ...d.data() };
        const batch = writeBatch(db);
        const { priv } = splitStudent(s);
        const hasLegacy = PRIVATE_FIELDS.some((f) => f in s);
        if (hasLegacy) {
          const privData = { ...priv };
          if (s.uid) privData.uid = s.uid;
          batch.set(doc(db, "studentsPrivate", s.id), privData, { merge: true });
          const del = {};
          PRIVATE_FIELDS.forEach((f) => {
            if (f in s) del[f] = deleteField();
          });
          batch.update(d.ref, del);
          movidos++;
        }
        if (!s.status) batch.update(d.ref, { status: "aprovado" });
        if (s.uid && s.tipo === "professor" && (s.status || "aprovado") === "aprovado" && !roleUids.has(s.uid)) {
          batch.set(doc(db, "roles", s.uid), { role: "professor", studentId: s.id, grantedAt: serverTimestamp() });
          professores++;
        }
        await batch.commit();
        const cpfKey = (priv.cpf || "").replace(/\D/g, "");
        if (!s.uid && cpfKey) {
          const ref = doc(db, "cpfIndex", cpfKey);
          const ix = await getDoc(ref);
          if (!ix.exists()) {
            await setDoc(ref, { studentId: s.id, authEmail: null });
            indices++;
          }
        }
      }
      setMigracaoResultado(
        `Pronto: ${movidos} cadastro(s) com dados sensíveis movidos, ${indices} preparado(s) para login, ${professores} professor(es) com acesso liberado.`
      );
    } catch (e) {
      console.error(e);
      setMigracaoResultado("Deu erro: " + (e.message || e));
    }
    setMigrando(false);
  }

  // ---- aulas fora da grade fixa (Matraca/Takeda) ----
  const aulasForaDaGrade = classes
    .map((c) => {
      const unidade = units.find((u) => u.id === c.unitId);
      const certo = periodoFixo(unidade?.name, c.date);
      return certo && certo !== c.period ? { ...c, unitName: unidade.name, certo } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));
  const [gradeBusy, setGradeBusy] = useState(false);
  const [gradeResultado, setGradeResultado] = useState("");
  async function ajustarGrade() {
    setGradeBusy(true);
    setGradeResultado("");
    try {
      // se já existir a mesma aula (unidade + dia + professor) no período certo,
      // as presenças vão para ela e a aula errada é apagada; senão só troca o período
      const chave = (c, periodo) => `${c.unitId}|${c.date}|${c.teacherId}|${periodo}`;
      const finais = new Map();
      const idsFora = new Set(aulasForaDaGrade.map((c) => c.id));
      for (const c of classes) if (!idsFora.has(c.id)) finais.set(chave(c, c.period), c.id);
      let unidas = 0;
      for (const c of aulasForaDaGrade) {
        const destino = finais.get(chave(c, c.certo));
        if (destino) {
          const pres = await getDocs(query(collection(db, "attendance"), where("classId", "==", c.id)));
          for (const d of pres.docs) await updateDoc(d.ref, { classId: destino });
          await deleteDoc(doc(db, "classes", c.id));
          unidas++;
        } else {
          await updateDoc(doc(db, "classes", c.id), { period: c.certo });
          finais.set(chave(c, c.certo), c.id);
        }
      }
      setGradeResultado(
        `Pronto: ${aulasForaDaGrade.length} aula(s) corrigida(s)` + (unidas ? ` (${unidas} juntada(s) com a aula certa do mesmo professor).` : ".")
      );
    } catch (e) {
      console.error(e);
      setGradeResultado("Deu erro: " + (e.message || e));
    }
    setGradeBusy(false);
  }

  // ---- presenças duplicadas: 1 presença por pessoa por dia + período ----
  // Agrupa por pessoa + data + período (aulas a partir de DUPLICADAS_DESDE), mantém a
  // primeira presença registrada (confirmedAt mais antigo) e apaga as outras.
  // Aulas que ficarem sem nenhuma presença também são apagadas, senão contariam
  // como "dia com aula" para as faltas dos outros alunos da turma.
  const DUPLICADAS_DESDE = "2026-12-06";
  const [dupBusy, setDupBusy] = useState(false);
  const [dupPlano, setDupPlano] = useState(null); // { grupos, apagar, aulasVazias }
  const [dupResultado, setDupResultado] = useState("");

  async function verificarDuplicadas() {
    setDupBusy(true);
    setDupResultado("");
    setDupPlano(null);
    try {
      const [classesSnap, attendanceSnap] = await Promise.all([getDocs(collection(db, "classes")), getDocs(collection(db, "attendance"))]);
      const aulas = new Map(classesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
      const porPessoaDia = new Map();
      for (const d of attendanceSnap.docs) {
        const a = { id: d.id, ...d.data() };
        const aula = aulas.get(a.classId);
        if (!aula || !aula.date || aula.date < DUPLICADAS_DESDE) continue;
        const chave = `${a.studentId}|${aula.date}|${aula.period}`;
        if (!porPessoaDia.has(chave)) porPessoaDia.set(chave, []);
        porPessoaDia.get(chave).push({ ...a, aula });
      }
      const tempo = (a) => (a.confirmedAt?.toMillis ? a.confirmedAt.toMillis() : Number.MAX_SAFE_INTEGER);
      const grupos = [];
      const apagar = [];
      for (const lista of porPessoaDia.values()) {
        if (lista.length < 2) continue;
        lista.sort((x, y) => tempo(x) - tempo(y));
        const [fica, ...sai] = lista;
        grupos.push({
          nome: students.find((st) => st.id === fica.studentId)?.name || "(cadastro apagado)",
          data: fica.aula.date,
          fica,
          sai,
        });
        apagar.push(...sai);
      }
      // aulas que ficariam vazias depois de apagar as duplicadas
      const idsApagar = new Set(apagar.map((a) => a.id));
      const restantesPorAula = new Map();
      for (const d of attendanceSnap.docs) {
        if (idsApagar.has(d.id)) continue;
        const cid = d.data().classId;
        restantesPorAula.set(cid, (restantesPorAula.get(cid) || 0) + 1);
      }
      const aulasVazias = [...new Set(apagar.map((a) => a.classId))].filter((cid) => !restantesPorAula.get(cid));
      grupos.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, "pt-BR"));
      setDupPlano({ grupos, apagar, aulasVazias });
    } catch (e) {
      console.error(e);
      setDupResultado("Deu erro: " + (e.message || e));
    }
    setDupBusy(false);
  }

  async function apagarDuplicadas() {
    if (!dupPlano) return;
    setDupBusy(true);
    try {
      for (const a of dupPlano.apagar) await deleteDoc(doc(db, "attendance", a.id));
      for (const cid of dupPlano.aulasVazias) await deleteDoc(doc(db, "classes", cid));
      setDupResultado(
        `Pronto: ${dupPlano.apagar.length} presença(s) duplicada(s) apagada(s)` +
          (dupPlano.aulasVazias.length ? ` e ${dupPlano.aulasVazias.length} aula(s) que ficaram sem ninguém.` : ".")
      );
      setDupPlano(null);
    } catch (e) {
      console.error(e);
      setDupResultado("Deu erro: " + (e.message || e));
    }
    setDupBusy(false);
  }

  const nomeUnidade = (id) => units.find((u) => u.id === id)?.name || "—";
  const descreverAula = (aula) => `${aula.period} · ${nomeProfessor(aula.teacherId, students)} · ${nomeUnidade(aula.unitId)}`;

  async function zerarPresencas() {
    setZerando(true);
    setConfirmZerar(false);
    const [classesSnap, attendanceSnap] = await Promise.all([getDocs(collection(db, "classes")), getDocs(collection(db, "attendance"))]);
    for (const d of attendanceSnap.docs) await deleteDoc(d.ref);
    for (const d of classesSnap.docs) await deleteDoc(d.ref);
    setZerando(false);
    setZeradoResultado(`Apagadas ${attendanceSnap.docs.length} presença(s) e ${classesSnap.docs.length} aula(s). Os cadastros não foram afetados.`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Migrar cadastros antigos (segurança)
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
          Move CPF, data de nascimento, termo e autorização de menores para uma área restrita, prepara o "Concluir cadastro" das
          pessoas sem login e libera o acesso de professor a quem já tem login. Rode uma vez após cada atualização do sistema; pode
          repetir sem problema.
        </div>
        <button
          onClick={migrarCadastrosAntigos}
          disabled={migrando}
          style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
          className="border rounded-md py-2 text-sm font-medium disabled:opacity-60"
        >
          {migrando ? "Migrando..." : "Migrar cadastros antigos"}
        </button>
        {migracaoResultado && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            {migracaoResultado}
          </div>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Aulas fora da grade (Matraca e Takeda)
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
          Matraca: segunda e quarta à noite, terça e quinta de manhã. Academia Takeda: segunda e quarta de manhã, terça e quinta à noite.
          Aulas já registradas com outro período são corrigidas para o período certo (as presenças continuam nelas).
        </div>
        {aulasForaDaGrade.length === 0 ? (
          <div style={{ color: C.oliveBright }} className="text-xs">
            Todas as aulas estão de acordo com a grade.
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1 max-h-60 overflow-y-auto text-xs">
              {aulasForaDaGrade.map((c) => (
                <div key={c.id} style={{ color: C.textDim }}>
                  {fmtDate(c.date)} · {c.unitName}: {c.period} → <span style={{ color: C.oliveBright }}>{c.certo}</span>
                </div>
              ))}
            </div>
            <button
              onClick={ajustarGrade}
              disabled={gradeBusy}
              style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
              className="border rounded-md py-2 text-sm font-medium disabled:opacity-60"
            >
              {gradeBusy ? "Corrigindo..." : `Corrigir ${aulasForaDaGrade.length} aula(s)`}
            </button>
          </>
        )}
        {gradeResultado && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            {gradeResultado}
          </div>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Presenças duplicadas no mesmo dia e período
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
          Procura quem tem mais de 1 presença no mesmo dia e no mesmo período (manhã e noite no mesmo dia pode), desde {fmtDate(DUPLICADAS_DESDE)}. Fica só a primeira presença
          registrada; as outras são apagadas. Aulas que ficarem sem ninguém também são apagadas. Primeiro clique em "Verificar" para
          ver a lista; nada é apagado antes de você confirmar.
        </div>
        <button
          onClick={verificarDuplicadas}
          disabled={dupBusy}
          style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
          className="border rounded-md py-2 text-sm font-medium disabled:opacity-60"
        >
          {dupBusy && !dupPlano ? "Verificando..." : "Verificar presenças duplicadas"}
        </button>
        {dupPlano && dupPlano.grupos.length === 0 && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            Nenhuma presença duplicada encontrada. Está tudo certo.
          </div>
        )}
        {dupPlano && dupPlano.grupos.length > 0 && (
          <div className="flex flex-col gap-2">
            <div style={{ color: C.text }} className="text-xs">
              {dupPlano.grupos.length} pessoa(s)/dia/período com presença duplicada · {dupPlano.apagar.length} presença(s) a apagar
              {dupPlano.aulasVazias.length ? ` · ${dupPlano.aulasVazias.length} aula(s) ficariam vazias e serão apagadas` : ""}
            </div>
            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto">
              {dupPlano.grupos.map((g) => (
                <div key={g.fica.id} style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-2 text-xs leading-relaxed">
                  <div style={{ color: C.text }} className="font-semibold">
                    {g.nome} · {fmtDate(g.data)} · {g.fica.aula.period}
                  </div>
                  <div style={{ color: C.oliveBright }}>Fica: {descreverAula(g.fica.aula)}</div>
                  {g.sai.map((a) => (
                    <div key={a.id} style={{ color: C.red }}>
                      Sai: {descreverAula(a.aula)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <button
              onClick={apagarDuplicadas}
              disabled={dupBusy}
              style={{ background: C.red, color: C.text }}
              className="rounded-md py-2 text-sm font-semibold disabled:opacity-60"
            >
              {dupBusy ? "Apagando..." : `Apagar ${dupPlano.apagar.length} presença(s) duplicada(s)`}
            </button>
            <button onClick={() => setDupPlano(null)} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2">
              Cancelar
            </button>
          </div>
        )}
        {dupResultado && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            {dupResultado}
          </div>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.red }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.red }} className="font-semibold text-sm flex items-center gap-2">
          <AlertTriangle size={16} />
          Zona de risco
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
          Apaga TODAS as aulas e presenças já registradas (de todas as unidades). Os cadastros de alunos e professores não são
          afetados. Use antes de começar o uso real, para zerar dados de teste.
        </div>
        <button
          onClick={() => setConfirmZerar(true)}
          disabled={zerando}
          style={{ background: C.red, color: C.text }}
          className="rounded-md py-2 text-sm font-semibold disabled:opacity-60"
        >
          {zerando ? "Apagando..." : "Apagar todas as aulas e presenças"}
        </button>
        {zeradoResultado && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            {zeradoResultado}
          </div>
        )}
      </div>

      {confirmZerar && (
        <Modal onClose={() => setConfirmZerar(false)}>
          <div className="flex flex-col items-center text-center gap-3 p-2">
            <div style={{ background: C.redDim }} className="w-11 h-11 rounded-full flex items-center justify-center">
              <AlertTriangle size={20} color={C.text} />
            </div>
            <div style={{ color: C.text }} className="font-semibold">
              Tem certeza?
            </div>
            <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
              Isso vai apagar permanentemente todas as aulas e presenças registradas. Não tem como desfazer.
            </div>
            <button onClick={zerarPresencas} style={{ background: C.red, color: C.text }} className="rounded-md px-4 py-2 text-sm font-semibold w-full">
              Sim, apagar tudo
            </button>
            <button onClick={() => setConfirmZerar(false)} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2">
              Cancelar
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SimpleList({ items, collectionName, onAdd, placeholder, allowEdit }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");

  async function handleAdd(e) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    await onAdd(name.trim());
    setName("");
    setBusy(false);
  }

  async function handleRemove(id) {
    await deleteDoc(doc(db, collectionName, id));
  }

  function startEdit(it) {
    setEditingId(it.id);
    setEditValue(it.name);
  }

  async function saveEdit(id) {
    if (!editValue.trim()) return;
    await updateDoc(doc(db, collectionName, id), { name: editValue.trim() });
    setEditingId(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
          className="border rounded-md px-3 py-2 text-sm outline-none flex-1"
        />
        <button type="submit" disabled={busy} style={{ background: C.red, color: C.text }} className="rounded-md px-3 flex items-center justify-center disabled:opacity-60">
          <Plus size={16} />
        </button>
      </form>
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
        {items.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
            Nada cadastrado ainda.
          </div>
        )}
        {[...items].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((it) => (
          <div key={it.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-4 py-2.5 gap-2">
            {editingId === it.id ? (
              <>
                <input
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  autoFocus
                  style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                  className="border rounded-md px-2 py-1 text-sm outline-none flex-1"
                />
                <button onClick={() => saveEdit(it.id)} style={{ color: C.oliveBright }} className="text-xs font-semibold shrink-0">
                  Salvar
                </button>
                <button onClick={() => setEditingId(null)} style={{ color: C.textFaint }} className="shrink-0">
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                <span style={{ color: C.text }} className="text-sm flex-1">
                  {it.name}
                </span>
                {allowEdit && (
                  <button onClick={() => startEdit(it)} style={{ color: C.textFaint }} className="shrink-0">
                    <Pencil size={14} />
                  </button>
                )}
                <button onClick={() => handleRemove(it.id)} style={{ color: C.textFaint }} className="shrink-0">
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const EMPTY_FORM = { name: "", cpf: "", dataNascimento: "", unitId: "", periodo: "", grau: "", responsavelNome: "", responsavelDocTipo: "", responsavelDocNumero: "" };

function PeopleList({ units, students }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [novoAberto, setNovoAberto] = useState(false);
  const [sucesso, setSucesso] = useState("");
  const [formError, setFormError] = useState("");
  const [autorizacaoFoto, setAutorizacaoFoto] = useState(null);
  const [respDocFoto, setRespDocFoto] = useState(null);
  const [comprimindo, setComprimindo] = useState(false);
  const [certFoto, setCertFoto] = useState(null);
  const [historico, setHistorico] = useState([]);

  const editingStudent = editingId ? students.find((x) => x.id === editingId) : null;
  // Na lista só aparece quem já foi aprovado; pendentes ficam na aba Aprovações.
  // (Cadastro antigo sem status conta como aprovado.)
  // Bloqueados também ficam na lista (com o cadeado fechado), para dar para desbloquear.
  const aprovados = students.filter((s) => (s.status || "aprovado") === "aprovado" || s.status === "bloqueado");
  const [bloqueando, setBloqueando] = useState(null); // cadastro na janela de bloquear/desbloquear
  const grauMudou = !!editingStudent && (form.grau || "") !== (editingStudent.grau || "");

  // histórico de mudanças de grau (com foto do certificado, quando houver)
  useEffect(() => {
    if (!editingId) {
      setHistorico([]);
      return;
    }
    return onSnapshot(
      query(collection(db, "grauHistorico"), where("studentId", "==", editingId)),
      (snap) => setHistorico(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.em?.seconds || 0) - (a.em?.seconds || 0))),
      (err) => console.error("Falha ao ler histórico de grau", err)
    );
  }, [editingId]);

  async function handleCert(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setComprimindo(true);
    try {
      setCertFoto(await compressPhoto(file, 900, 0.7));
    } catch (err) {
      setFormError("Não consegui processar a foto. Tente de novo.");
    }
    setComprimindo(false);
  }

  const isProfessor = tipoFromGrau(form.grau) === "professor";
  const menorDeIdade = ehMenorDeIdade(form.dataNascimento);

  async function handleFoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setComprimindo(true);
    try {
      setAutorizacaoFoto(await compressPhoto(file, 900, 0.7));
    } catch (err) {
      setFormError("Não consegui processar a foto. Tente de novo.");
    }
    setComprimindo(false);
  }

  function setField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setFormError("");
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
    setAutorizacaoFoto(null);
    setRespDocFoto(null);
    setCertFoto(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (!form.name.trim()) {
      setFormError("Preencha o nome.");
      return;
    }
    if (!form.dataNascimento) {
      setFormError("Preencha a data de nascimento.");
      return;
    }
    if (!isProfessor && (!form.unitId || !form.periodo)) {
      const faltando = [];
      if (!form.unitId) faltando.push("unidade");
      if (!form.periodo) faltando.push("período");
      setFormError(`Para aluno, falta preencher: ${faltando.join(", ")}.`);
      return;
    }
    if (menorDeIdade && validarResponsavel(form, respDocFoto, autorizacaoFoto)) {
      setFormError("Para menor de idade, preencha o nome do responsável e a foto da autorização assinada.");
      return;
    }

    setFormError("");
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      cpf: form.cpf.trim(),
      dataNascimento: form.dataNascimento,
      tipo: tipoFromGrau(form.grau),
      unitId: form.unitId || "",
      periodo: form.periodo || "",
      grau: form.grau || "",
    };
    if (menorDeIdade) {
      payload.responsavelNome = form.responsavelNome.trim();
      payload.responsavelDocTipo = form.responsavelDocTipo;
      payload.responsavelDocNumero = form.responsavelDocNumero.trim();
      payload.responsavelDocFoto = respDocFoto;
      payload.autorizacaoResponsavelFoto = autorizacaoFoto;
    }
    // (esta tela só edita; cadastro novo é pelo botão "Cadastrar")
    {
      // nova graduação: a contagem de faltas recomeça a partir de hoje
      if (grauMudou) payload.grauDesde = todayISO();
      await updateStudent(editingId, payload);
      if (grauMudou) {
        const registro = {
          studentId: editingId,
          de: editingStudent.grau || "",
          para: form.grau || "",
          em: serverTimestamp(),
        };
        if (certFoto) registro.fotoUrl = certFoto;
        await addDoc(collection(db, "grauHistorico"), registro);
      }
      // quem já tem login ganha/perde acesso de professor junto com o grau
      // (salvar também recria o acesso de um professor que fez login novo)
      {
        if (editingStudent.uid) {
          const roleRef = doc(db, "roles", editingStudent.uid);
          if (payload.tipo === "professor" && editingStudent.status !== "bloqueado") {
            const atual = await getDoc(roleRef);
            if (!atual.exists()) await setDoc(roleRef, { role: "professor", studentId: editingId, grantedAt: serverTimestamp() });
          } else {
            const atual = await getDoc(roleRef);
            if (atual.exists() && atual.data().role === "professor") await deleteDoc(roleRef);
          }
        }
      }
    }
    resetForm();
    setBusy(false);
  }

  function startEdit(s) {
    setForm({
      name: s.name || "",
      cpf: s.cpf || "",
      dataNascimento: s.dataNascimento || "",
      unitId: s.unitId || "",
      periodo: s.periodo || "",
      grau: s.grau || "",
      responsavelNome: s.responsavelNome || "",
      responsavelDocTipo: s.responsavelDocTipo || "",
      responsavelDocNumero: s.responsavelDocNumero || "",
    });
    setAutorizacaoFoto(s.autorizacaoResponsavelFoto || null);
    setRespDocFoto(s.responsavelDocFoto || null);
    setEditingId(s.id);
    setFormError("");
    setSucesso("");
  }

  async function handleRemove(id) {
    await deleteStudent(id);
    if (editingId === id) resetForm();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={() => {
            resetForm();
            setSucesso("");
            setNovoAberto(true);
          }}
          disabled={units.length === 0}
          style={{ background: C.red, color: C.text }}
          className="rounded-md px-3 py-2 flex items-center justify-center gap-1.5 text-sm font-medium disabled:opacity-50 flex-1"
        >
          <Plus size={16} />
          Cadastrar
        </button>
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
          className="border rounded-md px-3 py-2 flex items-center justify-center gap-1.5 text-sm font-medium"
        >
          <Upload size={16} />
          Importar lote
        </button>
      </div>
      {sucesso && (
        <div style={{ color: C.oliveBright }} className="text-xs">
          {sucesso}
        </div>
      )}
      {novoAberto && (
        <CadastroPresencialModal units={units} onClose={() => setNovoAberto(false)} onSaved={(nome) => setSucesso(`${nome} cadastrado(a) com sucesso.`)} />
      )}

      {editingId && (
      <JanelaFormulario titulo="Editar cadastro" onClose={resetForm}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <input
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            placeholder="Nome"
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
          <input
            value={form.cpf}
            onChange={(e) => setField("cpf", e.target.value.replace(/\D/g, ""))}
            placeholder="CPF (opcional)"
            inputMode="numeric"
            maxLength={11}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
          <input
            type="date"
            value={form.dataNascimento}
            onChange={(e) => setField("dataNascimento", e.target.value)}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text, height: "38px", boxSizing: "border-box", width: "100%", maxWidth: "100%", minWidth: 0 }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
          <Select
            value={form.grau}
            onChange={(v) => setField("grau", v)}
            placeholder="Grau (ainda não definido)"
            options={GRAUS.map((g) => ({ value: g, label: g }))}
          />
          <Select
            value={form.unitId}
            onChange={(v) => setField("unitId", v)}
            placeholder={isProfessor ? "Unidade (opcional)" : "Unidade"}
            options={units.map((u) => ({ value: u.id, label: u.name }))}
          />
        </div>
        <Select
          value={form.periodo}
          onChange={(v) => setField("periodo", v)}
          placeholder={isProfessor ? "Período (opcional)" : "Período"}
          options={PERIODS.map((p) => ({ value: p, label: p }))}
        />
        <div style={{ color: C.textFaint }} className="text-xs -mt-1">
          {form.grau
            ? `Grau "${form.grau}" → cadastro como ${isProfessor ? "Professor" : "Aluno"}.`
            : "Sem grau selecionado → cadastro como Aluno. Grau azul escuro pra cima vira Professor automaticamente."}
        </div>

        {grauMudou && (
          <div style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-3 flex flex-col gap-2">
            <div style={{ color: C.textDim }} className="text-xs">
              Troca de grau: {editingStudent.grau || "sem grau"} → {form.grau || "sem grau"}. Se quiser, anexe a foto do certificado (opcional).
            </div>
            <label style={{ background: C.bgPanel, borderColor: C.line, color: C.textDim }} className="border rounded-md px-3 py-2 text-sm cursor-pointer text-center">
              {comprimindo ? "Processando..." : certFoto ? "Trocar foto do certificado" : "Foto do certificado (opcional)"}
              <input type="file" accept="image/*" onChange={handleCert} className="hidden" />
            </label>
            {certFoto && <img src={certFoto} alt="Certificado" className="rounded-md w-full max-h-48 object-cover" />}
          </div>
        )}

        {editingId && historico.length > 0 && (
          <div style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-3 flex flex-col gap-2">
            <div style={{ color: C.textFaint }} className="text-xs font-medium">
              Histórico de graus
            </div>
            {historico.map((h) => (
              <div key={h.id} style={{ color: C.textDim }} className="text-xs flex items-center gap-2">
                {h.fotoUrl && <img src={h.fotoUrl} alt="Certificado" className="w-10 h-10 rounded object-cover shrink-0" />}
                <span>
                  {h.em?.toDate ? fmtDate(dataBrasilia(h.em.toDate())) : "—"} · {h.de || "sem grau"} → {h.para || "sem grau"}
                </span>
              </div>
            ))}
          </div>
        )}

        {menorDeIdade && (
          <BlocoResponsavel
            form={form}
            setField={setField}
            dataNascimento={form.dataNascimento}
            autorizacaoFoto={autorizacaoFoto}
            setAutorizacaoFoto={setAutorizacaoFoto}
            docFoto={respDocFoto}
            setDocFoto={setRespDocFoto}
          />
        )}
        {editingStudent && <DocumentosConferencia s={editingStudent} />}
        {editingStudent && <LiberarNovoLogin s={editingStudent} />}

        {formError && (
          <div style={{ color: C.red }} className="text-xs -mt-1">
            {formError}
          </div>
        )}

        <div className="flex gap-2">
          <button type="button" onClick={resetForm} style={{ color: C.textFaint }} className="text-sm px-3">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            style={{ background: C.red, color: C.text }}
            className="rounded-md px-3 py-2 flex items-center justify-center gap-1.5 text-sm font-medium disabled:opacity-60 flex-1"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            Salvar alteração
          </button>
        </div>
      </form>
      </JanelaFormulario>
      )}

      {units.length === 0 && (
        <div style={{ color: C.textFaint }} className="text-xs">
          Cadastre uma unidade antes de adicionar alunos.
        </div>
      )}

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
        {aprovados.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
            Nada cadastrado ainda.
          </div>
        )}
        {[...aprovados].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((s) => (
          <div key={s.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-4 py-2.5 gap-2">
            <div className="min-w-0">
              <div style={{ color: C.text, opacity: s.status === "bloqueado" ? 0.6 : 1 }} className="text-sm truncate">
                {s.name}
                <span style={{ color: s.tipo === "professor" ? C.brass : C.textFaint }} className="text-xs ml-2">
                  {s.tipo === "professor" ? "Professor" : "Aluno"}
                </span>
              </div>
              {s.status === "bloqueado" && (
                <div style={{ color: C.red }} className="text-xs font-semibold truncate">
                  Acesso bloqueado
                  {s.bloqueadoEm?.toDate ? ` em ${fmtDate(dataBrasilia(s.bloqueadoEm.toDate()))}` : ""}
                  {s.bloqueadoMotivo ? ` · ${s.bloqueadoMotivo}` : ""}
                </div>
              )}
              <div style={{ color: C.textFaint }} className="text-xs truncate">
                {units.find((u) => u.id === s.unitId)?.name || (s.tipo === "professor" ? "todas as unidades" : "sem unidade")}
                {s.periodo ? ` · ${s.periodo}` : ""}
                {s.grau ? ` · ${s.grau}` : ""}
                {s.cpf ? ` · ${s.cpf}` : ""}
                {s.dataNascimento ? ` · ${calcularIdade(s.dataNascimento)} anos` : ""}
              </div>
              {s.responsavelNome && (
                <div style={{ color: C.brass }} className="text-xs truncate">
                  Responsável: {s.responsavelNome}
                  {s.responsavelDocFoto ? " · selfie do responsável anexada" : " · sem selfie do responsável"}
                </div>
              )}
              <div style={{ color: s.termosAceitos ? C.oliveBright : C.textFaint }} className="text-xs truncate">
                {s.termosAceitos
                  ? `Termo aceito${
                      s.termosAceitosEm?.toDate
                        ? ` em ${fmtDate(dataBrasilia(s.termosAceitosEm.toDate()))} às ${s.termosAceitosEm
                            .toDate()
                            .toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}`
                        : ""
                    }`
                  : "Termo não aceito"}
              </div>
              <div style={{ color: s.localizacaoAceita ? C.oliveBright : C.textFaint }} className="text-xs truncate">
                {s.localizacaoAceita
                  ? `Localização autorizada${
                      s.localizacaoAceitaEm?.toDate
                        ? ` em ${fmtDate(dataBrasilia(s.localizacaoAceitaEm.toDate()))} às ${s.localizacaoAceitaEm
                            .toDate()
                            .toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}`
                        : ""
                    }`
                  : "Localização não autorizada"}
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                onClick={() => setBloqueando(s)}
                style={{ color: s.status === "bloqueado" ? C.red : C.textFaint }}
                title={s.status === "bloqueado" ? "Desbloquear acesso" : "Bloquear acesso"}
                aria-label={s.status === "bloqueado" ? "Desbloquear acesso" : "Bloquear acesso"}
              >
                {s.status === "bloqueado" ? <Lock size={15} /> : <LockOpen size={15} />}
              </button>
              <button onClick={() => startEdit(s)} style={{ color: C.textFaint }}>
                <Pencil size={14} />
              </button>
              <button onClick={() => handleRemove(s.id)} style={{ color: C.textFaint }}>
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {importOpen && <ImportModal units={units} onClose={() => setImportOpen(false)} />}
      {bloqueando && <BloqueioModal s={bloqueando} onClose={() => setBloqueando(null)} />}
    </div>
  );
}

// Janela do cadeado: bloquear (com motivo opcional) ou desbloquear o acesso.
function BloqueioModal({ s, onClose }) {
  const bloqueado = s.status === "bloqueado";
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  async function confirmar() {
    setBusy(true);
    setErro("");
    try {
      if (bloqueado) await desbloquearStudent(s);
      else await bloquearStudent(s, motivo);
      onClose();
    } catch (e) {
      console.error(e);
      setErro("Não consegui salvar. Tente de novo. (" + (e.code || e.message || e) + ")");
      setBusy(false);
    }
  }
  return (
    <Modal onClose={busy ? () => {} : onClose}>
      <div className="flex flex-col gap-3">
        <div style={{ color: bloqueado ? C.text : C.red }} className="flex items-center gap-2 font-bold text-base">
          {bloqueado ? <LockOpen size={18} /> : <Lock size={18} />}
          {bloqueado ? "Desbloquear acesso" : "Bloquear acesso"}
        </div>
        <div style={{ color: C.textDim }} className="text-sm leading-relaxed">
          {bloqueado ? (
            <>
              <b>{s.name}</b> volta a entrar no app e a marcar presença
              {s.tipo === "professor" ? ", e recupera o acesso de professor" : ""}.
            </>
          ) : (
            <>
              <b>{s.name}</b> não vai mais conseguir marcar presença: ao entrar, verá só o aviso de acesso bloqueado
              {s.tipo === "professor" ? " e perde o acesso de professor" : ""}. Também some das listas de presença. O cadastro e o
              histórico continuam guardados, e dá para desbloquear depois pelo mesmo cadeado.
            </>
          )}
        </div>
        {!bloqueado && (
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value.slice(0, 300))}
            placeholder="Motivo (opcional, só a equipe vê)"
            rows={3}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full resize-none"
          />
        )}
        {erro && (
          <div style={{ color: C.red }} className="text-xs">
            {erro}
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
            className="flex-1 border rounded-md py-2 text-sm font-medium disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={busy}
            style={{ background: bloqueado ? C.olive : C.red, color: C.text }}
            className="flex-1 rounded-md py-2 text-sm font-semibold disabled:opacity-60"
          >
            {busy ? "Salvando..." : bloqueado ? "Desbloquear" : "Bloquear"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Preenchimento por voz — grava nome, CPF, unidade e período em sequência.
// Depende da Web Speech API (funciona bem no Chrome; navegadores sem suporte
// mostram um aviso e o formulário continua preenchível na mão).
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Importação em lote — CSV ou XLSX com colunas: Nome, CPF, DataNascimento,
// Unidade, Periodo, Grau (Tipo é derivado do Grau; menores de idade são
// recusados aqui, pois exigem foto da autorização do responsável)
// ---------------------------------------------------------------------------
function ImportModal({ units, onClose }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  function findUnit(name) {
    return units.find((u) => normalize(u.name) === normalize(name));
  }
  function matchPeriodo(value) {
    return PERIODS.find((p) => normalize(p) === normalize(value)) || "";
  }
  function matchGrau(value) {
    return GRAUS.find((g) => normalize(g) === normalize(value)) || "";
  }
  async function processRows(rows) {
    let added = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const name = (row.Nome || row.nome || "").toString().trim();
      const cpf = (row.CPF || row.cpf || "").toString().trim();
      const dataNascimento = (row.DataNascimento || row["Data de nascimento"] || row.dataNascimento || "").toString().trim();
      const unidadeNome = (row.Unidade || row.unidade || "").toString().trim();
      const periodoRaw = (row["Período"] || row.Periodo || row.periodo || "").toString().trim();
      const grauRaw = (row.Grau || row.grau || "").toString().trim();
      const grau = matchGrau(grauRaw);
      const tipo = tipoFromGrau(grau);

      if (!name) {
        errors.push(`Linha ${i + 2}: sem nome, ignorada.`);
        continue;
      }
      if (dataNascimento && ehMenorDeIdade(dataNascimento)) {
        errors.push(`Linha ${i + 2} (${name}): menor de idade — precisa ser cadastrado manualmente, com foto da autorização do responsável.`);
        continue;
      }

      let unitId = "";
      if (unidadeNome) {
        const unit = findUnit(unidadeNome);
        if (!unit) {
          if (tipo === "aluno") {
            errors.push(`Linha ${i + 2} (${name}): unidade "${unidadeNome}" não encontrada.`);
            continue;
          }
        } else {
          unitId = unit.id;
        }
      } else if (tipo === "aluno") {
        errors.push(`Linha ${i + 2} (${name}): unidade obrigatória para aluno.`);
        continue;
      }

      const periodo = matchPeriodo(periodoRaw);

      const newId = await createStudent({ name, cpf, dataNascimento, tipo, unitId, periodo, grau, status: "aprovado" });
      const cpfKey = cpf.replace(/\D/g, "");
      if (cpfKey) {
        await setDoc(doc(db, "cpfIndex", cpfKey), { studentId: newId, authEmail: null });
      }
      added++;
    }
    setResult({ added, errors });
    setBusy(false);
  }

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setResult(null);

    const isCsv = file.name.toLowerCase().endsWith(".csv");
    if (isCsv) {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (res) => processRows(res.data),
      });
    } else {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const wb = XLSX.read(evt.target.result, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
        processRows(rows);
      };
      reader.readAsArrayBuffer(file);
    }
  }

  function downloadTemplate() {
    const csv =
      "Nome,CPF,DataNascimento,Unidade,Periodo,Grau\n" +
      "Maria Silva,000.000.000-00,1990-05-12,Unidade Centro,Manhã,Branco\n" +
      "Denis Onan Perez de Souza,111.111.111-11,1985-01-20,,,Preto\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-cadastro.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Modal onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold">
          Importar em lote
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
          Envie um arquivo .csv ou .xlsx com as colunas <strong>Nome, CPF, DataNascimento, Unidade, Periodo, Grau</strong>{" "}
          (data no formato AAAA-MM-DD). O grau define automaticamente se a pessoa é Aluno ou Professor: azul escuro pra
          cima vira Professor (e nesse caso Unidade/Periodo podem ficar em branco); abaixo disso, ou sem grau, é Aluno.
          Menores de 18 anos não entram pela planilha — precisam de cadastro manual com a foto da autorização do
          responsável.
        </div>
        <button onClick={downloadTemplate} style={{ color: C.brass }} className="text-xs underline underline-offset-2 text-left">
          Baixar modelo .csv
        </button>
        <input type="file" accept=".csv,.xlsx" onChange={handleFile} style={{ color: C.textDim }} className="text-xs" />
        {busy && (
          <div style={{ color: C.textDim }} className="text-xs flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" />
            Importando...
          </div>
        )}
        {result && (
          <div style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-3 text-xs flex flex-col gap-1">
            <div style={{ color: C.oliveBright }} className="font-semibold">
              {result.added} cadastro(s) importado(s).
            </div>
            {result.errors.length > 0 && (
              <div style={{ color: C.red }} className="flex flex-col gap-0.5">
                {result.errors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
          </div>
        )}
        <button onClick={onClose} style={{ background: C.red, color: C.text }} className="mt-1 rounded-md px-4 py-2 text-sm font-semibold w-full">
          Fechar
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Liberar novo login: para quem esqueceu a senha e não tem e-mail de
// recuperação confirmado. Desvincula o login antigo do cadastro; depois de
// apagar esse login no console do Firebase, a pessoa entra com o CPF, cai em
// "Concluir cadastro" e cria uma senha nova (dados e presenças continuam).
// ---------------------------------------------------------------------------
function LiberarNovoLogin({ s }) {
  const [confirmando, setConfirmando] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feito, setFeito] = useState(null);
  const [erro, setErro] = useState("");
  const cpfKey = (s.cpf || "").replace(/\D/g, "");

  if (!s.uid && !feito) return null;

  async function liberar() {
    setBusy(true);
    setErro("");
    try {
      const indice = cpfKey ? await getDoc(doc(db, "cpfIndex", cpfKey)) : null;
      const loginAntigo = (indice?.exists() && indice.data().authEmail) || (cpfKey ? `${cpfKey}@teamonan.app` : "");
      const batch = writeBatch(db);
      batch.update(doc(db, "students", s.id), { uid: "" });
      batch.set(doc(db, "studentsPrivate", s.id), { uid: "" }, { merge: true });
      // "tem cadastro, mas sem login": a tela de login leva para "Concluir cadastro"
      batch.set(doc(db, "cpfIndex", cpfKey), { studentId: s.id, authEmail: null });
      const roleRef = doc(db, "roles", s.uid);
      const role = await getDoc(roleRef);
      if (role.exists() && role.data().role === "professor") batch.delete(roleRef);
      await batch.commit();
      setFeito({ loginAntigo });
      setConfirmando(false);
    } catch (e) {
      console.error(e);
      setErro("Não consegui liberar agora. Tente de novo.");
    }
    setBusy(false);
  }

  return (
    <div style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-3 flex flex-col gap-2 text-xs">
      <div style={{ color: C.textDim }} className="font-semibold">
        Acesso (login)
      </div>
      {feito ? (
        <div style={{ color: C.text }} className="leading-relaxed flex flex-col gap-1.5">
          <div style={{ color: C.oliveBright }} className="font-semibold">
            Pronto, o cadastro foi desvinculado do login antigo.
          </div>
          <div>
            1. No console do Firebase, vá em <b>Authentication → Users</b>, procure por <b>{feito.loginAntigo || "o login da pessoa"}</b> e
            exclua essa conta (menu ⋮ → Excluir conta).
          </div>
          <div>
            2. Peça para a pessoa entrar no site com o CPF. Vai abrir o <b>"Concluir cadastro"</b>: ela cria uma senha nova e informa o
            e-mail (e precisa clicar no link de confirmação que chega nele).
          </div>
        </div>
      ) : !cpfKey ? (
        <div style={{ color: C.textFaint }}>Esse cadastro não tem CPF; o login por CPF não funciona sem ele.</div>
      ) : confirmando ? (
        <div className="flex flex-col gap-2">
          <div style={{ color: C.text }} className="leading-relaxed">
            Isso desliga o login atual dessa pessoa para ela criar um novo (senha nova + e-mail). Cadastro, fotos e presenças continuam.
            Confirma?
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirmando(false)} disabled={busy} style={{ color: C.textFaint }} className="px-2">
              Cancelar
            </button>
            <button
              type="button"
              onClick={liberar}
              disabled={busy}
              style={{ background: C.red, color: C.text }}
              className="rounded-md px-3 py-1.5 font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy && <Loader2 size={12} className="animate-spin" />}
              Sim, liberar novo login
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: C.textFaint }} className="leading-relaxed">
            Esqueceu a senha e não tem e-mail de recuperação? Libere um login novo.
          </span>
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            style={{ borderColor: C.line, color: C.textDim }}
            className="border rounded-md px-2.5 py-1.5 font-medium shrink-0"
          >
            Liberar novo login
          </button>
        </div>
      )}
      {erro && <div style={{ color: C.red }}>{erro}</div>}
    </div>
  );
}
