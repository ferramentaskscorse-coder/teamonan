import { useState, useMemo } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { CalendarClock, AlertTriangle } from "lucide-react";
import { db, auth } from "./firebase";
import { nomeProfessor } from "./data";
import { C, PERIODS, fmtDate, fmtDateSemana, todayISO } from "./theme";
import { semAulaNaGrade, resumoGrade } from "./grade";
import { Modal, Select, FieldLabel } from "./ui";

// Corrigir a data (e o período) de uma presença lançada no dia errado
// (ex.: aluno marcou depois da meia-noite e a presença caiu no dia seguinte).
// A presença vai para a aula da mesma unidade e professor na data certa (cria a
// aula se ainda não existir). A aula antiga que ficar sem ninguém é apagada,
// senão ela continuaria contando como "dia com aula" nas faltas.
// Só a equipe (admin e professores com acesso) usa.
export async function moverPresenca({ att, classes, attendance, novaData, novoPeriodo, motivo, por }) {
  const atual = classes.find((c) => c.id === att.classId);
  if (!atual) throw new Error("Aula da presença não encontrada.");
  const destino = classes.find(
    (c) => c.unitId === atual.unitId && c.teacherId === atual.teacherId && c.period === novoPeriodo && c.date === novaData
  );
  let destinoId = destino?.id;
  if (!destinoId) {
    const ref = await addDoc(collection(db, "classes"), {
      unitId: atual.unitId,
      period: novoPeriodo,
      teacherId: atual.teacherId,
      date: novaData,
    });
    destinoId = ref.id;
  }
  const { id, ...dados } = att;
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "attendance")), {
    ...dados,
    classId: destinoId,
    dataCorrigida: {
      de: atual.date,
      periodoDe: atual.period,
      para: novaData,
      periodoPara: novoPeriodo,
      motivo,
      porTipo: por.tipo,
      porNome: por.nome || "",
      porUid: auth.currentUser?.uid || null,
      em: serverTimestamp(),
    },
  });
  batch.delete(doc(db, "attendance", id));
  await batch.commit();
  // aula antiga sem mais ninguém: apaga (senão vira "dia com aula" e gera falta)
  const sobra = attendance.filter((a) => a.classId === atual.id && a.id !== id).length;
  if (sobra === 0) {
    try {
      await deleteDoc(doc(db, "classes", atual.id));
    } catch (e) {
      console.error(e);
      return { aulaVaziaFicou: true };
    }
  }
  return { aulaVaziaFicou: false };
}

// Linha "Data corrigida de ... por ..." para mostrar nas listas
export function MarcaDataCorrigida({ registro }) {
  const d = registro?.dataCorrigida;
  if (!d) return null;
  return (
    <div style={{ color: C.textFaint }} className="text-xs mt-0.5 break-words">
      Data corrigida de {fmtDate(d.de)}
      {d.periodoDe && d.periodoDe !== d.periodoPara ? ` (${d.periodoDe.toLowerCase()})` : ""}
      {d.porNome ? ` por ${d.porTipo === "admin" ? "admin" : d.porNome}` : ""}
      {d.motivo ? `: ${d.motivo}` : ""}
    </div>
  );
}

export function CorrigirDataModal({ att, classes, attendance, students, units, por, onClose }) {
  // guarda a aula do começo: depois de salvar ela pode ser apagada
  const [aula] = useState(() => classes.find((c) => c.id === att.classId));
  const [novaData, setNovaData] = useState(aula?.date || "");
  const [novoPeriodo, setNovoPeriodo] = useState(aula?.period || "");
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [pronto, setPronto] = useState("");

  if (!aula) return null;
  const pessoa = students.find((s) => s.id === att.studentId);
  const unitName = units.find((u) => u.id === aula.unitId)?.name || "—";
  const hoje = todayISO();
  const mudou = novaData !== aula.date || novoPeriodo !== aula.period;
  const futura = novaData > hoje;
  // mesma pessoa já com presença nesse dia + período (em qualquer aula)
  const conflito =
    mudou &&
    attendance.find((a) => {
      if (a.id === att.id || a.studentId !== att.studentId) return false;
      const c = classes.find((x) => x.id === a.classId);
      return c && c.date === novaData && c.period === novoPeriodo;
    });
  const conflitoAula = conflito ? classes.find((x) => x.id === conflito.classId) : null;
  const semAula = mudou && semAulaNaGrade(unitName, novaData, novoPeriodo);
  const pode = mudou && novaData && novoPeriodo && !futura && !conflito && motivo.trim() && !busy;

  async function salvar() {
    if (!pode) return;
    setBusy(true);
    setErro("");
    try {
      const r = await moverPresenca({ att, classes, attendance, novaData, novoPeriodo, motivo: motivo.trim(), por });
      setPronto(
        `Presença movida para ${fmtDateSemana(novaData)} (${novoPeriodo.toLowerCase()}).` +
          (r.aulaVaziaFicou
            ? " A aula antiga ficou sem ninguém mas não consegui apagá-la; peça ao admin para conferir (Manutenção)."
            : "")
      );
    } catch (e) {
      console.error(e);
      setErro("Não consegui corrigir. (" + (e.code || e.message || e) + ")");
    }
    setBusy(false);
  }

  return (
    <Modal onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold flex items-center gap-2">
          <CalendarClock size={18} color={C.brass} />
          Corrigir data da presença
        </div>
        <div style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }} className="border rounded-md p-2 text-xs leading-relaxed">
          <div style={{ color: C.text }} className="font-semibold text-sm">
            {pessoa?.name || "—"}
          </div>
          Está lançada em: {fmtDateSemana(aula.date)} · {aula.period} · {unitName} · professor {nomeProfessor(aula.teacherId, students)}
        </div>

        {pronto ? (
          <>
            <div style={{ color: C.oliveBright }} className="text-sm">
              {pronto}
            </div>
            <button onClick={onClose} style={{ background: C.olive, color: C.text }} className="rounded-md py-2 text-sm font-semibold">
              Fechar
            </button>
          </>
        ) : (
          <>
            <div>
              <FieldLabel>Data certa</FieldLabel>
              <input
                type="date"
                value={novaData}
                max={hoje}
                onChange={(e) => setNovaData(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text, colorScheme: "dark", height: "42px" }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
              {novaData && (
                <div style={{ color: C.brass }} className="text-xs mt-1">
                  {fmtDateSemana(novaData)}
                </div>
              )}
            </div>
            <div>
              <FieldLabel>Período</FieldLabel>
              <Select value={novoPeriodo} onChange={setNovoPeriodo} options={PERIODS.map((p) => ({ value: p, label: p }))} placeholder="Período" />
            </div>
            <div>
              <FieldLabel>Motivo da correção (obrigatório)</FieldLabel>
              <input
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: marcou depois da meia-noite"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>

            {futura && (
              <div style={{ color: C.red }} className="text-xs">
                Não dá para colocar data futura.
              </div>
            )}
            {conflito && (
              <div style={{ color: C.red }} className="text-xs flex gap-1.5">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>
                  {pessoa?.name} já tem presença em {fmtDateSemana(novaData)} ({novoPeriodo.toLowerCase()})
                  {conflitoAula
                    ? `, com o professor ${nomeProfessor(conflitoAula.teacherId, students)} (${units.find((u) => u.id === conflitoAula.unitId)?.name || "—"})`
                    : ""}
                  . Se esta presença está sobrando, apague-a em vez de mudar a data.
                </span>
              </div>
            )}
            {semAula && !conflito && (
              <div style={{ color: C.brass }} className="text-xs leading-relaxed">
                Atenção: pela grade, {unitName} não tem aula nesse dia e período ({resumoGrade(unitName)}).
              </div>
            )}
            {mudou && !conflito && !futura && (
              <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
                A presença vai para a aula de {unitName} com o mesmo professor nessa data. Se a aula antiga ficar sem ninguém, ela é
                apagada (assim ela não gera falta para os outros alunos).
              </div>
            )}
            {erro && (
              <div style={{ color: C.red }} className="text-xs">
                {erro}
              </div>
            )}
            <button
              onClick={salvar}
              disabled={!pode}
              style={{ background: C.olive, color: C.text }}
              className="rounded-md py-2 text-sm font-semibold disabled:opacity-50"
            >
              {busy ? "Salvando..." : "Salvar data certa"}
            </button>
            <button onClick={onClose} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2">
              Cancelar
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

// Cartão para a equipe achar a presença: escolhe a pessoa (ou o dia) e vê as presenças.
export function CorrigirDataCard({ students, units, classes, attendance, por }) {
  const [pessoaId, setPessoaId] = useState("");
  const [dia, setDia] = useState("");
  const [editando, setEditando] = useState(null);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const pessoas = useMemo(
    () =>
      students
        .filter((s) => s.status !== "pendente" && s.status !== "recusado")
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR")),
    [students]
  );

  const lista = useMemo(() => {
    if (!pessoaId && !dia) return [];
    return attendance
      .filter((a) => {
        const c = classById.get(a.classId);
        if (!c) return false;
        if (pessoaId && a.studentId !== pessoaId) return false;
        if (dia && c.date !== dia) return false;
        return true;
      })
      .map((a) => ({ a, c: classById.get(a.classId) }))
      .sort((x, y) => (y.c.date || "").localeCompare(x.c.date || "") || (x.c.period || "").localeCompare(y.c.period || ""));
  }, [attendance, classById, pessoaId, dia]);

  const nomeDe = (id) => students.find((s) => s.id === id)?.name || "—";
  const unidade = (id) => units.find((u) => u.id === id)?.name || "—";
  const hora = (a) => {
    const t = a.confirmedAt?.toDate ? a.confirmedAt.toDate() : null;
    return t ? t.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "";
  };

  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
      <div style={{ color: C.text }} className="font-semibold text-sm flex items-center gap-2">
        <CalendarClock size={16} color={C.brass} />
        Corrigir data de presença
      </div>
      <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
        Para presença que caiu no dia errado (ex.: marcada depois da meia-noite). Escolha a pessoa e/ou o dia, ache a presença e toque
        em "Mudar data".
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select
          value={pessoaId}
          onChange={setPessoaId}
          options={pessoas.map((s) => ({ value: s.id, label: s.name + (s.tipo === "professor" ? " (professor)" : "") }))}
          placeholder="Todas as pessoas"
        />
        <input
          type="date"
          value={dia}
          max={todayISO()}
          onChange={(e) => setDia(e.target.value)}
          style={{ background: C.bgRaised, borderColor: C.line, color: dia ? C.text : C.textFaint, colorScheme: "dark", height: "42px" }}
          className="border rounded-md px-3 py-2 text-sm outline-none w-full"
        />
      </div>
      {dia && (
        <div style={{ color: C.brass }} className="text-xs -mt-1">
          {fmtDateSemana(dia)}
        </div>
      )}
      {(pessoaId || dia) &&
        (lista.length === 0 ? (
          <div style={{ color: C.textFaint }} className="text-xs">
            Nenhuma presença encontrada.
          </div>
        ) : (
          <div className="flex flex-col max-h-96 overflow-y-auto">
            {lista.map(({ a, c }) => {
              const semAula = semAulaNaGrade(unidade(c.unitId), c.date, c.period);
              return (
                <div key={a.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 py-2 flex items-center gap-2">
                  <div className="min-w-0 flex-1 text-sm">
                    <div style={{ color: C.text }} className="font-medium">
                      {pessoaId ? fmtDateSemana(c.date) : nomeDe(a.studentId)}
                    </div>
                    <div style={{ color: C.textFaint }} className="text-xs">
                      {c.period} · {unidade(c.unitId)} · professor {nomeProfessor(c.teacherId, students)}
                      {hora(a) ? ` · marcada às ${hora(a)}` : ""}
                    </div>
                    {semAula && (
                      <div style={{ color: C.red }} className="text-xs">
                        Fora da grade (sem aula nesse dia e período)
                      </div>
                    )}
                    <MarcaDataCorrigida registro={a} />
                  </div>
                  <button
                    onClick={() => setEditando(a)}
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-2.5 py-1.5 text-xs font-medium shrink-0"
                  >
                    Mudar data
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      {editando && (
        <CorrigirDataModal
          att={editando}
          classes={classes}
          attendance={attendance}
          students={students}
          units={units}
          por={por}
          onClose={() => setEditando(null)}
        />
      )}
    </div>
  );
}
