import { useState, useMemo } from "react";
import { Check, X } from "lucide-react";
import { C, fmtDate, todayISO, FUSO } from "./theme";
import { nomeProfessor } from "./data";
import { Select } from "./ui";
import { FALTAS_INICIO, contarFaltas, limitesFaltas } from "./faltas";

const NOMES_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (ym) => `${NOMES_MESES[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}`;

// Aba "Minhas presenças" do aluno/professor: dias em que treinou (local, período,
// professor) e dias com aula na unidade + período do cadastro em que não veio
// (faltas, desde 02/12/2026, mesma regra de src/faltas.js; hoje não conta).
export default function MinhasPresencas({ me, units, students, classes, attendance }) {
  const [mes, setMes] = useState("");
  const hoje = todayISO();
  const ehProfessor = me.tipo === "professor";

  const linhas = useMemo(() => {
    const classById = new Map(classes.map((c) => [c.id, c]));
    const unitName = (id) => units.find((u) => u.id === id)?.name || "—";
    const itens = [];
    const diasPresente = new Set();
    for (const a of attendance) {
      if (a.studentId !== me.id) continue;
      const c = classById.get(a.classId);
      if (!c) continue;
      diasPresente.add(c.date);
      itens.push({
        key: a.id,
        tipo: "presenca",
        date: c.date,
        period: c.period,
        unitName: unitName(c.unitId),
        teacherName: nomeProfessor(c.teacherId, students),
        observacao: a.observacao || "",
        hora: a.confirmedAt?.toDate ? a.confirmedAt.toDate().toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }) : null,
      });
    }
    // professor: dia em que deu aula também conta como presente
    if (ehProfessor) {
      const vistos = new Set();
      for (const c of classes) {
        if (c.teacherId !== me.id) continue;
        const k = `${c.date}|${c.period}|${c.unitId}`;
        if (vistos.has(k)) continue;
        vistos.add(k);
        diasPresente.add(c.date);
        itens.push({ key: `aula-${c.id}`, tipo: "deuAula", date: c.date, period: c.period, unitName: unitName(c.unitId) });
      }
    }
    // faltas: dias com aula na unidade + período do cadastro, sem presença em nenhuma aula do dia
    if (me.unitId && me.periodo) {
      const diasComAula = new Set(
        classes.filter((c) => c.unitId === me.unitId && c.period === me.periodo && c.date >= FALTAS_INICIO && c.date < hoje).map((c) => c.date)
      );
      for (const d of diasComAula) {
        if (!diasPresente.has(d)) itens.push({ key: `falta-${d}`, tipo: "falta", date: d, period: me.periodo, unitName: unitName(me.unitId) });
      }
    }
    const ordemPeriodo = { Manhã: 0, Tarde: 1, Noite: 2 };
    return itens.sort((a, b) => (a.date === b.date ? (ordemPeriodo[a.period] ?? 9) - (ordemPeriodo[b.period] ?? 9) : a.date < b.date ? 1 : -1));
  }, [me, units, students, classes, attendance, ehProfessor, hoje]);

  const meses = [...new Set(linhas.map((l) => l.date.slice(0, 7)))].sort().reverse();
  const visiveis = mes ? linhas.filter((l) => l.date.slice(0, 7) === mes) : linhas;
  const diasTreinados = new Set(visiveis.filter((l) => l.tipo !== "falta").map((l) => l.date)).size;
  const nFaltas = visiveis.filter((l) => l.tipo === "falta").length;
  const faltasGraduacao = contarFaltas(me, classes, attendance, hoje);
  const limite = limitesFaltas(me.grau).regular;

  // agrupa por mês para a lista
  const grupos = [];
  for (const l of visiveis) {
    const ym = l.date.slice(0, 7);
    if (!grupos.length || grupos[grupos.length - 1].ym !== ym) grupos.push({ ym, itens: [] });
    grupos[grupos.length - 1].itens.push(l);
  }

  return (
    <div className="flex flex-col gap-4">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Minhas presenças
        </div>
        <Select
          value={mes}
          onChange={setMes}
          placeholder="Todos os meses"
          options={meses.map((m) => ({ value: m, label: nomeMes(m).replace(/^./, (x) => x.toUpperCase()) }))}
        />
        <div className="grid grid-cols-2 gap-2">
          <div style={{ background: C.bgRaised }} className="rounded-md p-3">
            <div style={{ color: C.textFaint }} className="text-xs">
              Dias que treinei
            </div>
            <div style={{ color: C.oliveBright }} className="text-2xl font-bold tabular-nums">
              {diasTreinados}
            </div>
          </div>
          <div style={{ background: C.bgRaised }} className="rounded-md p-3">
            <div style={{ color: C.textFaint }} className="text-xs">
              Faltas
            </div>
            <div style={{ color: nFaltas ? C.red : C.text }} className="text-2xl font-bold tabular-nums">
              {nFaltas}
            </div>
          </div>
        </div>
        {!ehProfessor && me.unitId && me.periodo && (
          <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
            Faltas para a graduação: {faltasGraduacao} de {limite} (limite regular), contadas desde a última graduação. Falta = dia com aula
            na sua unidade e no seu período ({units.find((u) => u.id === me.unitId)?.name || "—"} · {me.periodo}) sem presença sua em
            nenhuma aula do dia. Hoje ainda não conta.
          </div>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
        {grupos.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
            Nenhuma presença ou falta registrada ainda.
          </div>
        )}
        {grupos.map((g) => (
          <div key={g.ym}>
            <div style={{ background: C.bgRaised, color: C.textDim }} className="px-4 py-1.5 text-xs font-semibold">
              {nomeMes(g.ym).replace(/^./, (x) => x.toUpperCase())}
            </div>
            {g.itens.map((l) => (
              <div key={l.key} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-start gap-3 px-4 py-2.5">
                <div
                  style={{ background: l.tipo === "falta" ? C.redDim : C.bgRaised, color: l.tipo === "falta" ? C.text : C.oliveBright }}
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                >
                  {l.tipo === "falta" ? <X size={13} /> : <Check size={13} />}
                </div>
                <div className="flex-1 min-w-0">
                  <div style={{ color: C.text }} className="text-sm">
                    {fmtDate(l.date)} · {l.period}
                    {l.tipo === "falta" && (
                      <span style={{ color: C.red }} className="font-semibold">
                        {" "}
                        · Falta
                      </span>
                    )}
                    {l.tipo === "deuAula" && <span style={{ color: C.brass }}> · Deu aula</span>}
                  </div>
                  <div style={{ color: C.textFaint }} className="text-xs">
                    {l.unitName}
                    {l.teacherName ? ` · professor ${l.teacherName}` : ""}
                    {l.hora ? ` · às ${l.hora}` : ""}
                  </div>
                  {l.observacao && (
                    <div style={{ color: C.brass }} className="text-xs break-words">
                      Obs.: {l.observacao}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
