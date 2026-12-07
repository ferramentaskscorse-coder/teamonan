import { useState, useMemo } from "react";
import { C, GRAUS, fmtDate, todayISO, somarDias, FUSO } from "../theme";
import { professoresComMestre } from "../data";
import { Select, EmptyState, StatCard, SectionTitle, TaxaBar } from "../ui";
import { avisoFaltas, contarFaltas, limitesFaltas } from "../faltas";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function bucketKey(dateStr, granularidade) {
  const [y, m] = dateStr.split("-").map(Number);
  if (granularidade === "dia") return dateStr;
  if (granularidade === "trimestre") return `${y}-T${Math.ceil(m / 3)}`;
  if (granularidade === "semestre") return `${y}-S${m <= 6 ? 1 : 2}`;
  return `${y}-${String(m).padStart(2, "0")}`; // mes
}

function bucketLabel(key, granularidade) {
  if (granularidade === "dia") return fmtDate(key);
  if (granularidade === "trimestre") {
    const [y, t] = key.split("-T");
    return `${t}º tri/${y.slice(2)}`;
  }
  if (granularidade === "semestre") {
    const [y, s] = key.split("-S");
    return `${s}º sem/${y.slice(2)}`;
  }
  const [y, m] = key.split("-");
  return `${MESES[Number(m) - 1]}/${y.slice(2)}`;
}

const GRANULARIDADES = [
  { value: "mes", label: "Mês" },
  { value: "trimestre", label: "Trimestre" },
  { value: "semestre", label: "Semestre" },
  { value: "dia", label: "Dia" },
];

export default function Dashboard({ units, students, classes, attendance }) {
  const [mesAno, setMesAno] = useState("");
  const [unitId, setUnitId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [granularidade, setGranularidade] = useState("mes");
  const [showGranularidade, setShowGranularidade] = useState(false);

  const professores = professoresComMestre(students);
  const alunos = students.filter((s) => s.tipo !== "professor");

  const hasFilters = mesAno || unitId || teacherId || studentId;

  const studentOptions = unitId ? alunos.filter((s) => s.unitId === unitId) : alunos;
  const selectedStudent = studentId ? alunos.find((s) => s.id === studentId) : null;

  const scopeClasses = classes.filter(
    (c) =>
      (!mesAno || c.date.slice(0, 7) === mesAno) &&
      (!unitId || c.unitId === unitId) &&
      (!teacherId || c.teacherId === teacherId)
  );
  const scopeClassIds = new Set(scopeClasses.map((c) => c.id));

  const scopeAttendance = attendance.filter((a) => scopeClassIds.has(a.classId) && (!studentId || a.studentId === studentId));

  // Alunos aprovados (sem professores), respeitando só o filtro de unidade.
  const totalAlunos = alunos.filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId)).length;
  const totalAulas = scopeClasses.length;
  const totalPresencas = scopeAttendance.length;
  const mediaPorAula = totalAulas ? (totalPresencas / totalAulas).toFixed(1) : "0";
  // Faltas no recorte atual (mesmo filtro de mês/unidade/professor/aluno), contadas
  // desde 02/12/2026 e sem zerar na mudança de grau, para ser um total geral.
  const totalFaltas = useMemo(() => {
    const hojeISO = todayISO();
    return alunos
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && (!studentId || s.id === studentId))
      .reduce((soma, s) => soma + contarFaltas({ ...s, grauDesde: undefined }, scopeClasses, attendance, hojeISO), 0);
  }, [alunos, scopeClasses, attendance, unitId, studentId]);
  const presencasDeProfessores = scopeAttendance.filter((a) => {
    const pessoa = students.find((s) => s.id === a.studentId);
    return pessoa?.tipo === "professor";
  }).length;

  const unitsInScope = unitId ? units.filter((u) => u.id === unitId) : units;
  const porUnidade = useMemo(() => {
    return unitsInScope.map((u) => {
      const aulasU = scopeClasses.filter((c) => c.unitId === u.id);
      const idsU = new Set(aulasU.map((c) => c.id));
      const presU = scopeAttendance.filter((a) => idsU.has(a.classId));
      // frequência = presenças de alunos / (aulas × alunos da unidade), igual à tabela por aluno
      const alunosU = alunos.filter((a) => a.unitId === u.id && (a.status || "aprovado") === "aprovado");
      const presAlunosU = presU.filter((a) => alunosU.some((x) => x.id === a.studentId)).length;
      const possiveis = aulasU.length * alunosU.length;
      return {
        alunos: alunosU.length,
        taxa: possiveis ? Math.round((presAlunosU / possiveis) * 100) : null,
        id: u.id,
        name: u.name,
        aulas: aulasU.length,
        presencas: presU.length,
        media: aulasU.length ? (presU.length / aulasU.length).toFixed(1) : "0",
      };
    });
  }, [unitsInScope, scopeClasses, scopeAttendance, alunos]);

  const studentsInScope = studentId ? alunos.filter((s) => s.id === studentId) : alunos.filter((s) => !unitId || s.unitId === unitId);
  const porAluno = useMemo(() => {
    return studentsInScope
      .map((s) => {
        const aulasOferecidas = scopeClasses.filter((c) => c.unitId === s.unitId).length;
        const presencas = attendance.filter((a) => a.studentId === s.id && scopeClassIds.has(a.classId)).length;
        const taxa = aulasOferecidas ? Math.round((presencas / aulasOferecidas) * 100) : 0;
        return {
          id: s.id,
          name: s.name,
          unitName: units.find((u) => u.id === s.unitId)?.name || "—",
          aulasOferecidas,
          presencas,
          taxa,
        };
      })
      .sort((a, b) => b.taxa - a.taxa);
  }, [studentsInScope, units, scopeClasses, scopeClassIds, attendance]);

  // histórico de dias — só quando um aluno específico está filtrado
  const historicoAluno = useMemo(() => {
    if (!selectedStudent) return [];
    return attendance
      .filter((a) => a.studentId === selectedStudent.id)
      .map((a) => {
        const cls = classes.find((c) => c.id === a.classId);
        if (!cls) return null;
        const horaConfirmada = a.confirmedAt?.toDate
          ? a.confirmedAt.toDate().toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })
          : null;
        return {
          id: a.id,
          date: cls.date,
          period: cls.period,
          teacherName: professores.find((p) => p.id === cls.teacherId)?.name || "—",
          unitName: units.find((u) => u.id === cls.unitId)?.name || "—",
          hasPhoto: !!a.photoUrl,
          horaConfirmada,
        };
      })
      .filter(Boolean)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [selectedStudent, attendance, classes, professores, units]);

  // gráfico por período — não considera o filtro de mês/ano (o objetivo aqui
  // é justamente mostrar a evolução ao longo do tempo), mas respeita
  // unidade/professor/aluno.
  const chartBaseClasses = classes.filter((c) => (!unitId || c.unitId === unitId) && (!teacherId || c.teacherId === teacherId));
  const chartData = useMemo(() => {
    const relevantClasses = selectedStudent ? chartBaseClasses.filter((c) => c.unitId === selectedStudent.unitId) : chartBaseClasses;
    const relevantIds = new Set(relevantClasses.map((c) => c.id));
    const buckets = {};
    relevantClasses.forEach((c) => {
      const key = bucketKey(c.date, granularidade);
      buckets[key] = buckets[key] || { aulas: 0, presencas: 0 };
      buckets[key].aulas++;
    });
    attendance.forEach((a) => {
      if (!relevantIds.has(a.classId)) return;
      if (selectedStudent && a.studentId !== selectedStudent.id) return;
      const cls = classes.find((c) => c.id === a.classId);
      if (!cls) return;
      const key = bucketKey(cls.date, granularidade);
      if (!buckets[key]) return;
      buckets[key].presencas++;
    });
    return Object.entries(buckets)
      .map(([key, v]) => ({
        key,
        label: bucketLabel(key, granularidade),
        aulas: v.aulas,
        presencas: v.presencas,
        taxa: v.aulas ? Math.round((v.presencas / v.aulas) * 100) : 0,
      }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);
  }, [chartBaseClasses, attendance, classes, selectedStudent, granularidade]);

  const alunosParaGrau = unitId ? alunos.filter((a) => a.unitId === unitId) : alunos;
  const porGrau = useMemo(() => {
    const counts = {};
    GRAUS.forEach((g) => (counts[g] = 0));
    let semGrau = 0;
    alunosParaGrau.forEach((a) => {
      if (a.grau && counts[a.grau] !== undefined) counts[a.grau]++;
      else semGrau++;
    });
    const rows = GRAUS.map((g) => ({ grau: g, count: counts[g] }));
    rows.push({ grau: "Sem grau definido", count: semGrau });
    return rows;
  }, [alunosParaGrau]);
  const maxGrauCount = Math.max(1, ...porGrau.map((r) => r.count));

  function limparFiltros() {
    setMesAno("");
    setUnitId("");
    setTeacherId("");
    setStudentId("");
  }

  const noAulasYet = classes.length === 0;

  // ---- Hoje ----
  const hoje = todayISO();
  const hojeResumo = useMemo(() => {
    const aulasHoje = classes.filter((c) => c.date === hoje && (!unitId || c.unitId === unitId));
    const ids = new Set(aulasHoje.map((c) => c.id));
    const presHoje = attendance.filter((a) => ids.has(a.classId));
    const porUnid = units
      .filter((u) => !unitId || u.id === unitId)
      .map((u) => {
        const aulasU = aulasHoje.filter((c) => c.unitId === u.id);
        const idsU = new Set(aulasU.map((c) => c.id));
        return { id: u.id, name: u.name, aulas: aulasU.length, presencas: presHoje.filter((a) => idsU.has(a.classId)).length };
      })
      .filter((u) => u.aulas > 0);
    return { aulas: aulasHoje.length, presencas: presHoje.length, porUnid };
  }, [classes, attendance, units, unitId, hoje]);

  // ---- Alunos sem aparecer há mais de 15 dias ----
  const DIAS_AUSENTE = 15;
  const ausentes = useMemo(() => {
    const corteISO = somarDias(todayISO(), -DIAS_AUSENTE);
    const classById = new Map(classes.map((c) => [c.id, c]));
    const ultima = {};
    for (const a of attendance) {
      const c = classById.get(a.classId);
      if (!c) continue;
      if (!ultima[a.studentId] || c.date > ultima[a.studentId]) ultima[a.studentId] = c.date;
    }
    // só conta unidades que tiveram aula recentemente (senão todo mundo aparece como ausente)
    const unidadesAtivas = new Set(classes.filter((c) => c.date >= corteISO).map((c) => c.unitId));
    return alunos
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && unidadesAtivas.has(s.unitId))
      .map((s) => ({ id: s.id, name: s.name, unitName: units.find((u) => u.id === s.unitId)?.name || "—", ultima: ultima[s.id] || null }))
      .filter((s) => !s.ultima || s.ultima < corteISO)
      .sort((a, b) => (a.ultima || "") < (b.ultima || "") ? -1 : 1);
  }, [alunos, classes, attendance, units, unitId]);

  // ---- Limite de faltas para graduação (regras de 02/12/2026) ----
  const FAIXAS_FALTAS = [
    { key: "ok", label: "Abaixo de 25% do limite", cor: "#7C8F58" },
    { key: "meio", label: "25% a 74% do limite", cor: "#D4B45A" },
    { key: "75", label: "75% a 99% do limite", cor: "#D9772B" },
    { key: "100", label: "No limite (100%)", cor: "#E0524F" },
    { key: "analise", label: "Análise individual", cor: "#B8272B" },
    { key: "excedeu", label: "Ultrapassou o limite", cor: "#7A1F4D" },
  ];
  const faltasResumo = useMemo(() => {
    const hojeISO = todayISO();
    const linhas = alunos
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId))
      .map((s) => {
        const faltas = contarFaltas(s, classes, attendance, hojeISO);
        const aviso = avisoFaltas(s.grau, faltas);
        const nivel = aviso?.nivel || "ok";
        const faixa = nivel === "25" || nivel === "50" ? "meio" : nivel;
        return {
          id: s.id,
          name: s.name,
          unitName: units.find((u) => u.id === s.unitId)?.name || "—",
          faltas,
          limite: limitesFaltas(s.grau).regular,
          faixa,
        };
      });
    const contagem = Object.fromEntries(FAIXAS_FALTAS.map((f) => [f.key, 0]));
    for (const l of linhas) contagem[l.faixa]++;
    const criticos = linhas
      .filter((l) => ["75", "100", "analise", "excedeu"].includes(l.faixa))
      .sort((a, b) => b.faltas / b.limite - a.faltas / a.limite);
    return { total: linhas.length, contagem, criticos };
  }, [alunos, classes, attendance, units, unitId]);

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="col-span-2 sm:col-span-1">
          <input
            type="month"
            value={mesAno}
            onChange={(e) => setMesAno(e.target.value)}
            style={{ background: C.bgRaised, borderColor: C.line, color: mesAno ? C.text : C.textFaint, height: "42px", boxSizing: "border-box" }}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full"
          />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={unitId} onChange={setUnitId} placeholder="Todas as unidades" options={units.map((u) => ({ value: u.id, label: u.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={teacherId} onChange={setTeacherId} placeholder="Todos os professores" options={professores.map((t) => ({ value: t.id, label: t.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={studentId} onChange={setStudentId} placeholder="Todos os alunos" options={studentOptions.map((s) => ({ value: s.id, label: s.name }))} />
        </div>
        {hasFilters && (
          <button onClick={limparFiltros} style={{ color: C.textDim }} className="col-span-2 sm:col-span-4 text-xs text-left underline underline-offset-2 hover:opacity-80">
            Limpar filtros
          </button>
        )}
      </div>

      {noAulasYet ? (
        <EmptyState text="Ainda não há aulas registradas. Os números de presença aparecem aqui assim que a primeira aula for marcada." />
      ) : (
        <>
          <div>
            <SectionTitle>Hoje — {fmtDate(hoje)}</SectionTitle>
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md px-4 py-3 text-sm">
              {hojeResumo.aulas === 0 ? (
                <span style={{ color: C.textFaint }}>Nenhuma aula registrada hoje ainda.</span>
              ) : (
                <>
                  <div style={{ color: C.text }} className="font-semibold">
                    {hojeResumo.aulas} aula(s) · {hojeResumo.presencas} presença(s)
                  </div>
                  <div style={{ color: C.textDim }} className="mt-1.5 flex flex-col gap-0.5">
                    {hojeResumo.porUnid.map((u) => (
                      <div key={u.id}>
                        {u.name}: {u.aulas} aula(s), {u.presencas} presença(s)
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <StatCard label="Total de alunos" value={totalAlunos} />
            </div>
            <StatCard label="Total de aulas" value={totalAulas} />
            <StatCard label="Total de presenças" value={totalPresencas} />
            <StatCard label="Total de faltas" value={totalFaltas} />
            <StatCard label="Média por aula" value={mediaPorAula} />
          </div>
          {presencasDeProfessores > 0 && (
            <div style={{ color: C.textFaint }} className="text-xs -mt-3">
              * {presencasDeProfessores} dessas presenças são de professores confirmando a própria participação — por isso o total acima
              pode ser maior que a soma da tabela "Por aluno" abaixo, que conta só quem é Tipo=Aluno.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionTitle>Taxa de frequência ao longo do tempo{selectedStudent ? ` — ${selectedStudent.name}` : ""}</SectionTitle>
              <button onClick={() => setShowGranularidade((v) => !v)} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2 shrink-0 ml-2">
                mudar visualização
              </button>
            </div>
            {showGranularidade && (
              <div className="flex gap-1.5 mb-3">
                {GRANULARIDADES.map((g) => (
                  <button
                    key={g.value}
                    onClick={() => setGranularidade(g.value)}
                    style={{
                      background: granularidade === g.value ? C.red : C.bgRaised,
                      borderColor: granularidade === g.value ? C.red : C.line,
                      color: granularidade === g.value ? C.text : C.textDim,
                    }}
                    className="border rounded-md px-3 py-1.5 text-xs font-medium"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}
            <div style={{ color: C.textFaint }} className="text-xs mb-2">
              Não considera o filtro de mês/ano acima — mostra a evolução completa (respeitando unidade/professor/aluno).
            </div>
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4">
              {chartData.length === 0 ? (
                <div style={{ color: C.textFaint }} className="text-sm text-center py-6">
                  Sem aulas nesse recorte ainda.
                </div>
              ) : (
                <div className="flex items-end gap-2 overflow-x-auto" style={{ minHeight: 160 }}>
                  {chartData.map((b) => {
                    const barColor = b.taxa >= 70 ? C.oliveBright : b.taxa >= 40 ? C.brass : C.red;
                    return (
                      <div key={b.key} className="flex flex-col items-center gap-1 shrink-0" style={{ width: 44 }}>
                        <div style={{ color: C.textDim }} className="text-xs tabular-nums">
                          {b.taxa}%
                        </div>
                        <div style={{ background: C.bgRaised, height: 120, width: 22 }} className="rounded-t-sm overflow-hidden flex items-end">
                          <div style={{ background: barColor, height: `${b.taxa}%`, width: "100%" }} />
                        </div>
                        <div style={{ color: C.textFaint }} className="text-xs text-center whitespace-nowrap">
                          {b.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {porUnidade.length > 0 && (
            <div>
              <SectionTitle>Por unidade</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      <th className="font-medium px-4 py-2">Unidade</th>
                      <th className="font-medium px-4 py-2 text-right">Aulas</th>
                      <th className="font-medium px-4 py-2 text-right">Presenças</th>
                      <th className="font-medium px-4 py-2 text-right">Média/aula</th>
                      <th className="font-medium px-4 py-2 text-right">Frequência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porUnidade.map((u) => (
                      <tr
                        key={u.id}
                        onClick={() => {
                          setUnitId(u.id);
                          setStudentId("");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        style={{ borderColor: C.lineSoft, cursor: "pointer" }}
                        className="border-b last:border-0 hover:opacity-80"
                      >
                        <td style={{ color: C.text }} className="px-4 py-2.5 underline underline-offset-2 decoration-dotted">
                          {u.name}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {u.aulas}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {u.presencas}
                        </td>
                        <td style={{ color: C.brass }} className="px-4 py-2.5 text-right font-semibold">
                          {u.media}
                        </td>
                        <td style={{ color: C.text }} className="px-4 py-2.5 text-right font-semibold">
                          {u.taxa === null ? "—" : `${u.taxa}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!unitId && (
                <div style={{ color: C.textFaint }} className="text-xs mt-1.5">
                  Toque em uma unidade para ver só ela.
                </div>
              )}
            </div>
          )}

          {!studentId && (
            <div>
              <SectionTitle>Limite de faltas para graduação</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4">
                {faltasResumo.total === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-sm text-center py-3">
                    Nenhum aluno aprovado nesse recorte.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <svg viewBox="0 0 100 100" className="w-36 h-36 shrink-0" role="img" aria-label="Alunos por faixa do limite de faltas">
                        <circle cx="50" cy="50" r="38" fill="none" stroke={C.lineSoft} strokeWidth="14" />
                        {(() => {
                          const circ = 2 * Math.PI * 38;
                          let acumulado = 0;
                          return FAIXAS_FALTAS.map((f) => {
                            const n = faltasResumo.contagem[f.key];
                            if (!n) return null;
                            const len = (n / faltasResumo.total) * circ;
                            const el = (
                              <circle
                                key={f.key}
                                cx="50"
                                cy="50"
                                r="38"
                                fill="none"
                                stroke={f.cor}
                                strokeWidth="14"
                                strokeDasharray={`${len} ${circ - len}`}
                                strokeDashoffset={-acumulado}
                                transform="rotate(-90 50 50)"
                              />
                            );
                            acumulado += len;
                            return el;
                          });
                        })()}
                        <text x="50" y="49" textAnchor="middle" fill={C.text} fontSize="16" fontWeight="700">
                          {faltasResumo.total}
                        </text>
                        <text x="50" y="62" textAnchor="middle" fill={C.textFaint} fontSize="7">
                          alunos
                        </text>
                      </svg>
                      <div className="flex flex-col gap-1.5 text-sm w-full">
                        {FAIXAS_FALTAS.map((f) => (
                          <div key={f.key} className="flex items-center gap-2">
                            <span style={{ background: f.cor }} className="w-3 h-3 rounded-sm shrink-0" />
                            <span style={{ color: C.textDim }} className="flex-1">
                              {f.label}
                            </span>
                            <span style={{ color: C.text }} className="font-semibold tabular-nums">
                              {faltasResumo.contagem[f.key]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {faltasResumo.criticos.length > 0 && (
                      <div style={{ borderColor: C.lineSoft }} className="border-t mt-4 pt-3">
                        <div style={{ color: C.textFaint }} className="text-xs mb-2">
                          A partir de 75% do limite
                        </div>
                        <table className="w-full text-sm">
                          <tbody>
                            {faltasResumo.criticos.map((l) => {
                              const f = FAIXAS_FALTAS.find((x) => x.key === l.faixa);
                              return (
                                <tr key={l.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                                  <td style={{ color: C.text }} className="py-1.5">
                                    {l.name}
                                    <div style={{ color: C.textFaint }} className="text-xs">
                                      {l.unitName}
                                    </div>
                                  </td>
                                  <td className="py-1.5 text-right text-xs">
                                    <span style={{ color: f.cor }} className="font-semibold">
                                      {l.faltas} de {l.limite}
                                    </span>
                                    <div style={{ color: C.textFaint }}>{f.label}</div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div style={{ color: C.textFaint }} className="text-xs mt-1.5">
                Falta = dia com aula na unidade e período do aluno sem presença dele. Conta desde 02/12/2026 ou desde a última mudança de grau.
              </div>
            </div>
          )}

          {!studentId && (
            <div>
              <SectionTitle>Sem aparecer há mais de {DIAS_AUSENTE} dias</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
                {ausentes.length === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-sm px-4 py-5 text-center">
                    Ninguém sumido nesse recorte.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <tbody>
                      {ausentes.map((s) => (
                        <tr key={s.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                          <td style={{ color: C.text }} className="px-4 py-2">
                            {s.name}
                            <div style={{ color: C.textFaint }} className="text-xs">
                              {s.unitName}
                            </div>
                          </td>
                          <td style={{ color: C.textDim }} className="px-4 py-2 text-right text-xs">
                            {s.ultima ? `última: ${fmtDate(s.ultima)}` : "nunca veio"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          <div>
            <SectionTitle>Por aluno — taxa de frequência</SectionTitle>
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
              {porAluno.length === 0 && (
                <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                  Nenhum aluno nesse recorte.
                </div>
              )}
              {porAluno.length > 0 && (
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      <th className="font-medium px-4 py-2">Aluno</th>
                      <th className="font-medium px-4 py-2">Unidade</th>
                      <th className="font-medium px-4 py-2 text-right">Aulas oferecidas</th>
                      <th className="font-medium px-4 py-2 text-right">Presenças</th>
                      <th className="font-medium px-4 py-2 text-right">Taxa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porAluno.map((r) => (
                      <tr key={r.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                        <td style={{ color: C.text }} className="px-4 py-2.5">
                          {r.name}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5">
                          {r.unitName}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.aulasOferecidas}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.presencas}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <TaxaBar taxa={r.taxa} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {selectedStudent && (
            <div>
              <SectionTitle>Histórico de presenças — {selectedStudent.name}</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
                {historicoAluno.length === 0 && (
                  <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                    Nenhuma presença registrada ainda.
                  </div>
                )}
                {historicoAluno.map((h) => (
                  <div key={h.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-4 py-2.5">
                    <div>
                      <div style={{ color: C.text }} className="text-sm">
                        {fmtDate(h.date)} · {h.period}
                        {h.horaConfirmada && (
                          <span style={{ color: C.textFaint }}> · confirmado às {h.horaConfirmada}</span>
                        )}
                      </div>
                      <div style={{ color: C.textFaint }} className="text-xs">
                        {h.teacherName} · {h.unitName}
                        {h.hasPhoto ? " · com foto" : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div>
        <SectionTitle>Distribuição por grau{unitId ? ` — ${units.find((u) => u.id === unitId)?.name || ""}` : ""}</SectionTitle>
        <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
          {alunosParaGrau.length === 0 ? (
            <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
              Nenhum aluno cadastrado nesse recorte.
            </div>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {porGrau.map((r) => (
                  <tr key={r.grau} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                    <td style={{ color: r.grau === "Sem grau definido" ? C.textFaint : C.text }} className="px-4 py-2 whitespace-nowrap">
                      {r.grau}
                    </td>
                    <td className="px-4 py-2 w-full">
                      <div style={{ background: C.bgRaised }} className="h-2 rounded-full overflow-hidden">
                        <div style={{ background: C.brass, width: `${(r.count / maxGrauCount) * 100}%` }} className="h-full" />
                      </div>
                    </td>
                    <td style={{ color: C.textDim }} className="px-4 py-2 text-right font-semibold tabular-nums">
                      {r.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
