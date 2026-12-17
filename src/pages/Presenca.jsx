import { useState, useEffect } from "react";
import { collection, addDoc, deleteDoc, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { Check, AlertTriangle } from "lucide-react";
import { db, auth } from "../firebase";
import { professoresComMestre, nomeProfessor } from "../data";
import { C, fmtDate, todayISO } from "../theme";
import { periodosDaUnidade, avisoPeriodoFixo } from "../grade";
import { CorrigirDataCard, MarcaDataCorrigida } from "../CorrigirData";
import { Select, FieldLabel, EmptyState, Modal, JustificativaRetroativa, MarcaRetroativa, ObservacaoGeral, SelecionarTodos, ConfirmarTodos, listaPresenca, FiltroLista, TagCadastro } from "../ui";

export default function Presenca({ units, students, classes, attendance }) {
  const [selUnit, setSelUnit] = useState("");
  const [selTeacher, setSelTeacher] = useState("");
  const [selDate, setSelDate] = useState(todayISO());
  const [selPeriod, setSelPeriod] = useState("");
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
  const periodosUnidade = periodosDaUnidade(units.find((u) => u.id === selUnit)?.name);
  const chavePeriodos = periodosUnidade.join("|");
  useEffect(() => {
    if (!selUnit) return;
    setSelPeriod((atual) => (periodosUnidade.includes(atual) ? atual : periodosUnidade.length === 1 ? periodosUnidade[0] : ""));
    setPeriodoLista((atual) => (periodosUnidade.includes(atual) ? atual : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selUnit, chavePeriodos]);

  // trocou a aula: desmarca o "Selecionar todos" e limpa o resultado
  useEffect(() => {
    setTodos(false);
    setResultadoTodos("");
  }, [selUnit, selTeacher, selDate, selPeriod]);

  const professores = professoresComMestre(students);
  const ready = selUnit && selTeacher && selDate && selPeriod;
  // data anterior a hoje = presença retroativa, que exige justificativa
  const retroativa = !!selDate && selDate < todayISO();
  const faltaJustificativa = retroativa && !justificativa.trim();

  const currentClass = classes.find(
    (c) => c.unitId === selUnit && c.period === selPeriod && c.teacherId === selTeacher && c.date === selDate
  );

  // lista: alunos desta unidade (todos os períodos, ou o período escolhido no filtro);
  // a busca pelo nome acha gente de outra unidade (ver listaPresenca)
  const presentesIds = new Set(currentClass ? attendance.filter((a) => a.classId === currentClass.id).map((a) => a.studentId) : []);
  const roster = listaPresenca({ students, unitId: selUnit, presentesIds, periodoLista, busca });

  function registroDe(personId) {
    if (!currentClass) return null;
    return attendance.find((a) => a.classId === currentClass.id && a.studentId === personId) || null;
  }

  // regra: 1 presença por pessoa por dia + período — conflito é outra aula na
  // mesma data e no mesmo período (qualquer professor/unidade). Manhã e noite pode.
  function conflitoDe(personId) {
    return (
      attendance.find((a) => {
        if (a.studentId !== personId) return false;
        const cls = classes.find((c) => c.id === a.classId);
        if (!cls) return false;
        if (cls.date !== selDate || cls.period !== selPeriod) return false;
        if (currentClass && cls.id === currentClass.id) return false;
        return true;
      }) || null
    );
  }

  // campos extras gravados em cada presença lançada por aqui
  function extrasPresenca() {
    return {
      ...(retroativa
        ? { retroativo: true, justificativa: justificativa.trim(), lancadoPorTipo: "admin", lancadoPorNome: "admin", lancadoPorUid: auth.currentUser?.uid || null }
        : {}),
      ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
    };
  }

  // "Selecionar todos": quem ainda não tem presença nessa aula nem em outra aula do
  // mesmo dia e período (o professor da aula fica de fora: ele conta por dar a aula)
  const semPresenca = roster.filter((p) => !registroDe(p.id) && p.id !== selTeacher);
  const paraTodos = semPresenca.filter((p) => !conflitoDe(p.id));
  const comConflito = semPresenca.filter((p) => conflitoDe(p.id));

  async function confirmarTodos() {
    if (!ready || busy || faltaJustificativa || paraTodos.length === 0) return;
    setBusy(true);
    setResultadoTodos("");
    try {
      let classId = currentClass?.id;
      if (!classId) {
        const ref = await addDoc(collection(db, "classes"), { unitId: selUnit, period: selPeriod, teacherId: selTeacher, date: selDate });
        classId = ref.id;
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
        const ref = await addDoc(collection(db, "classes"), {
          unitId: selUnit,
          period: selPeriod,
          teacherId: selTeacher,
          date: selDate,
        });
        classId = ref.id;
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
    <div className="max-w-2xl">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 sm:p-5 grid grid-cols-2 gap-3 mb-5">
        <div className="col-span-2 sm:col-span-1">
          <FieldLabel>Unidade</FieldLabel>
          <Select value={selUnit} onChange={setSelUnit} placeholder="Selecione a unidade" options={units.map((u) => ({ value: u.id, label: u.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <FieldLabel>Professor</FieldLabel>
          <Select value={selTeacher} onChange={setSelTeacher} placeholder="Selecione o professor" options={professores.map((t) => ({ value: t.id, label: t.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1" style={{ minWidth: 0 }}>
          <FieldLabel>Data</FieldLabel>
          <input
            type="date"
            value={selDate}
            onChange={(e) => setSelDate(e.target.value)}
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
        <div className="col-span-2 sm:col-span-1">
          <FieldLabel>Período</FieldLabel>
          <Select value={selPeriod} onChange={setSelPeriod} placeholder="Período da aula" options={periodosUnidade.map((p) => ({ value: p, label: p }))} />
          {avisoPeriodoFixo(units.find((u) => u.id === selUnit)?.name, selDate, false) && (
            <div style={{ color: C.textFaint }} className="text-xs mt-1">
              {avisoPeriodoFixo(units.find((u) => u.id === selUnit)?.name, selDate, false)}
            </div>
          )}
        </div>
      </div>

      {professores.length === 0 && (
        <EmptyState text="Nenhum professor cadastrado ainda. Cadastre em Cadastros (Tipo: Professor)." />
      )}

      {professores.length > 0 && !ready && <EmptyState text="Selecione unidade, professor, data e período para abrir a lista." />}

      {ready && retroativa && (
        <div className="mb-3">
          <JustificativaRetroativa value={justificativa} onChange={setJustificativa} />
        </div>
      )}

      {ready && (
        <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 mb-3 flex flex-col gap-3">
          <ObservacaoGeral value={observacao} onChange={setObservacao} />
          <FiltroLista periodoLista={periodoLista} onPeriodoLista={setPeriodoLista} periodos={periodosUnidade} busca={busca} onBusca={setBusca} />
          {roster.length > 0 && (
            <SelecionarTodos
              marcado={todos}
              onChange={(v) => {
                setTodos(v);
                setResultadoTodos("");
              }}
            />
          )}
        </div>
      )}

      {ready && roster.length === 0 && <EmptyState text={busca ? "Ninguém encontrado com esse nome." : "Ninguém cadastrado nessa unidade."} />}

      {ready && roster.length > 0 && (
        <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
          <div style={{ borderColor: C.lineSoft, color: C.textDim }} className="border-b px-4 py-2.5 flex items-center justify-between text-xs">
            <span>
              {fmtDate(selDate)} · {selPeriod}
            </span>
            <span style={{ color: C.oliveBright }} className="font-semibold">
              {checkedCount}/{roster.length} presentes
            </span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                <th className="font-medium px-4 py-2">Nome</th>
                <th className="font-medium px-4 py-2 w-28 text-center">Presença</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((p) => {
                const registro = registroDe(p.id);
                const checked = !!registro;
                return (
                  <tr key={p.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                    <td style={{ color: C.text }} className="px-4 py-2.5">
                      {p.name}
                      {p.tipo === "professor" && (
                        <span style={{ color: C.brass }} className="text-xs ml-2">
                          (professor)
                        </span>
                      )}
                      <TagCadastro pessoa={p} unitId={selUnit} periodo={selPeriod} units={units} />
                      <MarcaRetroativa registro={registro} />
                      <MarcaDataCorrigida registro={registro} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-center">
                        <button
                          onClick={() => toggleAttendance(p.id, p.name)}
                          style={{
                            background: checked ? C.olive : "transparent",
                            borderColor: checked || (todos && paraTodos.includes(p)) ? C.olive : C.line,
                            borderStyle: !checked && todos && paraTodos.includes(p) ? "dashed" : "solid",
                          }}
                          className="w-8 h-8 rounded-md border flex items-center justify-center disabled:opacity-50"
                          aria-label={`Marcar presença de ${p.name}`}
                          disabled={busy || (!checked && faltaJustificativa)}
                          title={!checked && faltaJustificativa ? "Escreva a justificativa da presença retroativa" : undefined}
                        >
                          {checked && <Check size={16} color={C.text} />}
                          {!checked && todos && paraTodos.includes(p) && <Check size={16} color={C.olive} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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

      <div className="mt-6">
        <CorrigirDataCard students={students} units={units} classes={classes} attendance={attendance} por={{ tipo: "admin", nome: "admin" }} />
      </div>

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
              {popup.personName} já tem presença em {fmtDate(selDate)} (período da {(popup.period || "").toLowerCase()}, com o professor{" "}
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
