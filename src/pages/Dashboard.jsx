import { useState, useMemo } from "react";
import { C, GRAUS, PERIODS, fmtDate, todayISO, somarDias, FUSO, linkMapa, diaSemana, fmtDateSemana } from "../theme";
import { professoresComMestre, MESTRE } from "../data";
import { Select, EmptyState, StatCard, SectionTitle, TaxaBar } from "../ui";
import { CorrigirDataModal, MarcaDataCorrigida } from "../CorrigirData";
import { avisoFaltas, contarFaltas, limitesFaltas, FALTAS_INICIO } from "../faltas";
import { semAulaNaGrade } from "../grade";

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

// Aula = unidade + dia: várias turmas (períodos/professores) da mesma unidade no
// mesmo dia contam como 1 aula (decisão da Karen, 08/12/2026).
function contarAulas(aulas) {
  return new Set(aulas.map((c) => `${c.unitId}|${c.date}`)).size;
}

// Frequência de uma pessoa num recorte de aulas.
// Dias com aula = dias distintos em que houve aula na unidade + período da pessoa
// (várias turmas no mesmo dia contam 1 dia, igual à regra de faltas).
// Presente = dia em que ela tem presença em qualquer aula do recorte (ou, para
// professor, também deu aula). Frequência = dias com aula em que esteve presente.
function frequenciaDe(pessoa, aulas, diasPresente) {
  const dias = new Set(
    aulas.filter((c) => c.unitId === pessoa.unitId && (!pessoa.periodo || c.period === pessoa.periodo)).map((c) => c.date)
  );
  let presentesNosDias = 0;
  for (const d of dias) if (diasPresente.has(d)) presentesNosDias++;
  return {
    dias,
    diasComAula: dias.size,
    diasPresente: diasPresente.size,
    presentesNosDias,
    taxa: dias.size ? Math.round((presentesNosDias / dias.size) * 100) : null,
  };
}

const CORES_UNIDADES = ["#7C8F58", "#BB8C43", "#5B8DB8", "#C0679A", "#D9772B", "#8A7FD1"];

// Rosca única: uma fatia por unidade, do tamanho das presenças esperadas dela
// (soma dos dias com aula dos alunos). Passando o mouse (ou tocando) aparece
// "Unidade: X%".
function RoscaUnidades({ porUnid, taxa, presentes, esperados }) {
  const [tip, setTip] = useState(null);
  const r = 38;
  const circ = 2 * Math.PI * r;
  let acumulado = 0;
  function mostrar(e, u) {
    const box = e.currentTarget.ownerSVGElement.parentNode.getBoundingClientRect();
    setTip({
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      texto: `${u.name}: ${u.taxa}%`,
      detalhe: `${u.presentes} de ${u.esperados} presença(s) esperada(s)`,
    });
  }
  const arco = (key, len, cor, opacidade, u) => {
    const el = (
      <circle
        key={key}
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={cor}
        strokeOpacity={opacidade}
        strokeWidth="14"
        strokeDasharray={`${len} ${circ - len}`}
        strokeDashoffset={-acumulado}
        transform="rotate(-90 50 50)"
        style={{ cursor: "pointer" }}
        onMouseEnter={(e) => mostrar(e, u)}
        onMouseMove={(e) => mostrar(e, u)}
        onClick={(e) => mostrar(e, u)}
      />
    );
    acumulado += len;
    return el;
  };
  return (
    <div className="relative shrink-0">
      <svg viewBox="0 0 100 100" className="w-44 h-44" role="img" aria-label={`Frequência: ${taxa}%`} onMouseLeave={() => setTip(null)}>
        <circle cx="50" cy="50" r={r} fill="none" stroke={C.lineSoft} strokeWidth="14" onMouseEnter={() => setTip(null)} />
        <circle cx="50" cy="50" r={r - 7} fill="transparent" onMouseEnter={() => setTip(null)} />
        {esperados > 0 &&
          porUnid.map((u, i) => {
            // uma fatia por unidade, do tamanho da turma esperada dela
            const len = (u.esperados / esperados) * circ;
            return len > 0 ? arco(u.id, len, CORES_UNIDADES[i % CORES_UNIDADES.length], 1, u) : null;
          })}
        <text x="50" y="50" textAnchor="middle" fill={C.text} fontSize="16" fontWeight="700" pointerEvents="none">
          {taxa}%
        </text>
        <text x="50" y="62" textAnchor="middle" fill={C.textFaint} fontSize="7" pointerEvents="none">
          {presentes} de {esperados}
        </text>
      </svg>
      {tip && (
        <div
          style={{ left: tip.x + 12, top: tip.y + 12, background: C.bgRaised, borderColor: C.line, color: C.text }}
          className="absolute z-10 border rounded-md px-2 py-1 text-xs whitespace-nowrap pointer-events-none shadow-lg"
        >
          <div className="font-semibold">{tip.texto}</div>
          <div style={{ color: C.textFaint }}>{tip.detalhe}</div>
        </div>
      )}
    </div>
  );
}

function GraficoLinha({ pontos, sufixo = "", onSelect, selecionado }) {
  const passo = 56;
  const alt = 170;
  const topo = 24;
  const base = alt - 34;
  const largura = Math.max(320, pontos.length * passo + 24);
  const max = Math.max(1, ...pontos.map((p) => p.valor));
  const x = (i) => 28 + i * passo;
  const y = (v) => base - (v / max) * (base - topo);
  const linha = pontos.map((p, i) => `${x(i)},${y(p.valor)}`).join(" ");
  return (
    <div className="overflow-x-auto">
      <svg width={largura} height={alt} role="img" aria-label="Gráfico de linha">
        <line x1="12" x2={largura - 8} y1={base} y2={base} stroke={C.line} />
        {pontos.length > 1 && <polyline points={linha} fill="none" stroke={C.brass} strokeWidth="2" strokeLinejoin="round" />}
        {pontos.map((p, i) => (
          <g
            key={p.key}
            onClick={onSelect ? () => onSelect(p) : undefined}
            style={{ cursor: onSelect ? "pointer" : "default" }}
          >
            {/* área maior para facilitar o toque no celular */}
            {onSelect && <rect x={x(i) - passo / 2} y={0} width={passo} height={alt} fill="transparent" />}
            <circle
              cx={x(i)}
              cy={y(p.valor)}
              r={selecionado === p.key ? 6 : 4}
              fill={selecionado === p.key ? C.red : C.brass}
              stroke={C.bgPanel}
              strokeWidth="2"
            >
              <title>{p.titulo}</title>
            </circle>
            <text x={x(i)} y={y(p.valor) - 9} textAnchor="middle" fill={C.text} fontSize="11" fontWeight="600">
              {p.valor}
              {sufixo}
            </text>
            <text x={x(i)} y={base + 16} textAnchor="middle" fill={selecionado === p.key ? C.red : C.textFaint} fontSize="10" fontWeight={selecionado === p.key ? "700" : "400"}>
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

const GRANULARIDADES = [
  { value: "dia", label: "Dia" },
  { value: "mes", label: "Mês" },
  { value: "trimestre", label: "Trimestre" },
  { value: "semestre", label: "Semestre" },
];

export default function Dashboard({ units, students, classes, attendance }) {
  // filtro de data: "" = todas as datas, "mes" = um mês (AAAA-MM), "dia" = um dia (AAAA-MM-DD)
  const [modoData, setModoData] = useState("");
  const [valorData, setValorData] = useState("");
  const naData = (d) => !modoData || !valorData || (modoData === "mes" ? d.slice(0, 7) === valorData : d === valorData);
  const [unitId, setUnitId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [verFotos, setVerFotos] = useState(false);
  const [fotoAberta, setFotoAberta] = useState(null);
  const [corrigindo, setCorrigindo] = useState(null);
  // aluno cujo período do cadastro bate com o filtro de período
  const noPeriodo = (s) => !periodo || s.periodo === periodo;
  const [studentId, setStudentId] = useState("");
  const [granularidade, setGranularidade] = useState("dia");
  const [showGranularidade, setShowGranularidade] = useState(false);

  const professores = professoresComMestre(students, true);
  // bloqueados (cadeado em Alunos e Professores) ficam fora das contas do Painel
  const alunos = students.filter((s) => s.tipo !== "professor" && s.status !== "bloqueado");

  const hasFilters = modoData || unitId || teacherId || studentId || periodo;

  const studentOptions = alunos.filter((s) => (!unitId || s.unitId === unitId) && noPeriodo(s));
  const selectedStudent = studentId ? alunos.find((s) => s.id === studentId) : null;

  const scopeClasses = classes.filter(
    (c) =>
      naData(c.date) &&
      (!unitId || c.unitId === unitId) &&
      (!teacherId || c.teacherId === teacherId) &&
      (!periodo || c.period === periodo)
  );
  const scopeClassIds = new Set(scopeClasses.map((c) => c.id));

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  // dias com presença de cada pessoa, só em aulas do recorte
  const diasPresentePorPessoa = useMemo(() => {
    const m = new Map();
    for (const a of attendance) {
      if (!scopeClassIds.has(a.classId)) continue;
      const c = classById.get(a.classId);
      if (!m.has(a.studentId)) m.set(a.studentId, new Set());
      m.get(a.studentId).add(c.date);
    }
    return m;
  }, [attendance, scopeClasses, classById]);
  const diasDe = (id) => diasPresentePorPessoa.get(id) || new Set();
  // dias com presença em qualquer aula (sem filtro): usado na frequência, porque
  // presença em outra unidade/turma no mesmo dia também vale (regra das faltas)
  const diasPresenteTodos = useMemo(() => {
    const m = new Map();
    for (const a of attendance) {
      const c = classById.get(a.classId);
      if (!c) continue;
      if (!m.has(a.studentId)) m.set(a.studentId, new Set());
      m.get(a.studentId).add(c.date);
    }
    return m;
  }, [attendance, classById]);
  const diasTodos = (id) => diasPresenteTodos.get(id) || new Set();

  const scopeAttendance = attendance.filter((a) => scopeClassIds.has(a.classId) && (!studentId || a.studentId === studentId));

  // Alunos aprovados (sem professores), respeitando só o filtro de unidade.
  const totalAlunos = alunos.filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && noPeriodo(s)).length;
  // com aluno no filtro: dias com aula na unidade + período dele
  const totalAulas = selectedStudent ? frequenciaDe(selectedStudent, scopeClasses, new Set()).diasComAula : contarAulas(scopeClasses);
  const totalPresencas = scopeAttendance.length;
  const mediaPorAula = totalAulas ? (totalPresencas / totalAulas).toFixed(1) : "0";
  // Faltas no recorte atual (mesmo filtro de mês/unidade/professor/aluno), contadas
  // desde 02/12/2026 e sem zerar na mudança de grau, para ser um total geral.
  const totalFaltas = useMemo(() => {
    const hojeISO = todayISO();
    return alunos
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && noPeriodo(s) && (!studentId || s.id === studentId))
      .reduce((soma, s) => soma + contarFaltas({ ...s, grauDesde: undefined }, scopeClasses, attendance, hojeISO), 0);
  }, [alunos, scopeClasses, attendance, unitId, studentId, periodo]);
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
      // frequência = soma dos dias presentes / soma dos dias com aula de cada aluno (igual à tabela por aluno)
      const alunosU = alunos.filter((a) => a.unitId === u.id && (a.status || "aprovado") === "aprovado" && noPeriodo(a) && (!studentId || a.id === studentId));
      let possiveis = 0;
      let presAlunosU = 0;
      for (const al of alunosU) {
        const f = frequenciaDe(al, aulasU, diasTodos(al.id));
        possiveis += f.diasComAula;
        presAlunosU += f.presentesNosDias;
      }
      return {
        alunos: alunosU.length,
        possiveis,
        presentesNosDias: presAlunosU,
        taxa: possiveis ? Math.round((presAlunosU / possiveis) * 100) : null,
        id: u.id,
        name: u.name,
        aulas: contarAulas(aulasU),
        presencas: presU.length,
        media: aulasU.length ? (presU.length / contarAulas(aulasU)).toFixed(1) : "0",
      };
    });
  }, [unitsInScope, scopeClasses, scopeAttendance, alunos, diasPresenteTodos, periodo, studentId]);

  // com unidade no filtro, também entram alunos de outras unidades que marcaram presença nela (visitantes)
  const studentsInScope = studentId
    ? alunos.filter((s) => s.id === studentId)
    : alunos.filter((s) => ((!unitId || s.unitId === unitId) && noPeriodo(s)) || diasDe(s.id).size > 0);
  const porAluno = useMemo(() => {
    return studentsInScope
      .map((s) => {
        const visitante = (!!unitId && s.unitId !== unitId) || !noPeriodo(s);
        const f = frequenciaDe(s, scopeClasses, diasTodos(s.id));
        // presenças no recorte em dias que não são dias com aula dele
        const extras = [...diasDe(s.id)].filter((d) => !f.dias.has(d)).length;
        return {
          id: s.id,
          name: s.name,
          unitName: units.find((u) => u.id === s.unitId)?.name || "—",
          periodo: s.periodo || "",
          visitante,
          outraUnidade: !!unitId && s.unitId !== unitId,
          diasComAula: visitante ? null : f.diasComAula,
          presencas: visitante ? diasDe(s.id).size : f.presentesNosDias,
          extras: visitante ? 0 : extras,
          taxa: visitante ? null : f.taxa,
        };
      })
      .sort((a, b) => a.visitante - b.visitante || (b.taxa ?? -1) - (a.taxa ?? -1) || b.presencas - a.presencas);
  }, [studentsInScope, units, scopeClasses, diasPresentePorPessoa, diasPresenteTodos, unitId, periodo]);

  // ---- Professores: aulas dadas e frequência ----
  const professorSel = teacherId ? professores.find((p) => p.id === teacherId) : null;
  const porProfessor = useMemo(() => {
    return professores
      .filter((p) => !teacherId || p.id === teacherId)
      .map((p) => {
        const aulasDadas = scopeClasses.filter((c) => c.teacherId === p.id);
        const diasDando = new Set(aulasDadas.map((c) => c.date));
        const diasDandoTodos = classes.filter((c) => c.teacherId === p.id).map((c) => c.date);
        const presentes = new Set([...diasTodos(p.id), ...diasDandoTodos]);
        const ehMestre = !p.unitId;
        const f = ehMestre ? null : frequenciaDe(p, scopeClasses, presentes);
        const idsDadas = new Set(aulasDadas.map((c) => c.id));
        const alunosNasAulas = attendance.filter((a) => idsDadas.has(a.classId)).length;
        const unidades = [...new Set(aulasDadas.map((c) => units.find((u) => u.id === c.unitId)?.name || "—"))];
        return {
          id: p.id,
          name: p.name,
          unitName: units.find((u) => u.id === p.unitId)?.name || "",
          aulas: aulasDadas.length,
          diasDando: diasDando.size,
          diasTreino: diasDe(p.id).size,
          unidades,
          mediaAlunos: aulasDadas.length ? (alunosNasAulas / aulasDadas.length).toFixed(1) : "—",
          diasComAula: f ? f.diasComAula : null,
          taxa: f ? f.taxa : null,
        };
      })
      .filter((r) => !unitId || r.aulas > 0 || professores.find((p) => p.id === r.id)?.unitId === unitId)
      .sort((a, b) => b.diasDando - a.diasDando || a.name.localeCompare(b.name, "pt-BR"));
  }, [professores, teacherId, unitId, scopeClasses, attendance, units, classes, diasPresentePorPessoa, diasPresenteTodos]);

  // onde o professor selecionado deu aula (respeita mês e unidade)
  const aulasDoProfessor = useMemo(() => {
    if (!teacherId) return [];
    return scopeClasses
      .map((c) => ({
        id: c.id,
        date: c.date,
        period: c.period,
        unitName: units.find((u) => u.id === c.unitId)?.name || "—",
        presentes: attendance.filter((a) => a.classId === c.id).length,
      }))
      .sort((a, b) => (a.date === b.date ? a.period.localeCompare(b.period) : a.date < b.date ? 1 : -1));
  }, [teacherId, scopeClasses, attendance, units]);

  // histórico de dias — só quando um aluno específico está filtrado
  // pessoa do histórico/fotos: o aluno filtrado ou, sem aluno, o professor filtrado
  const pessoaHistorico = selectedStudent || (professorSel && professorSel.id !== MESTRE.id ? professorSel : null);
  const historicoAluno = useMemo(() => {
    if (!pessoaHistorico) return [];
    return attendance
      .filter((a) => a.studentId === pessoaHistorico.id)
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
          photoUrl: a.photoUrl || null,
          fotoOrigem: a.fotoOrigem || "",
          localizacao: a.localizacao || null,
          observacao: a.observacao || "",
          horaConfirmada,
        };
      })
      .filter(Boolean)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [pessoaHistorico, attendance, classes, professores, units]);

  // dias com aula do aluno filtrado (unidade + período do cadastro) e o que houve em cada um
  const diasDoAluno = useMemo(() => {
    if (!selectedStudent) return [];
    const dias = [
      ...new Set(
        scopeClasses
          .filter((c) => c.unitId === selectedStudent.unitId && (!selectedStudent.periodo || c.period === selectedStudent.periodo))
          .map((c) => c.date)
      ),
    ].sort((a, b) => (a < b ? 1 : -1));
    return dias.map((d) => {
      const h = historicoAluno.find((x) => x.date === d);
      return { date: d, presenca: h || null };
    });
  }, [selectedStudent, scopeClasses, historicoAluno]);

  // gráfico por período — não considera o filtro de mês/ano (o objetivo aqui
  // é justamente mostrar a evolução ao longo do tempo), mas respeita
  // unidade/professor/aluno.
  // com um dia escolhido, o gráfico mostra o mês inteiro desse dia (o dia fica em
  // destaque) para dar para tocar em outro dia
  const naDataGrafico = (d) => (modoData === "dia" && valorData ? d.slice(0, 7) === valorData.slice(0, 7) : naData(d));
  const chartBaseClasses = classes.filter(
    (c) =>
      naDataGrafico(c.date) &&
      (!unitId || c.unitId === unitId) &&
      (!teacherId || c.teacherId === teacherId) &&
      (!periodo || c.period === periodo)
  );
  const chartData = useMemo(() => {
    const relevantClasses = selectedStudent ? chartBaseClasses : chartBaseClasses;
    const relevantIds = new Set(relevantClasses.map((c) => c.id));
    const buckets = {};
    relevantClasses.forEach((c) => {
      const key = bucketKey(c.date, granularidade);
      buckets[key] = buckets[key] || { aulas: 0, presencas: 0, unidadeDia: new Set() };
      if (!buckets[key].unidadeDia.has(`${c.unitId}|${c.date}`)) {
        buckets[key].unidadeDia.add(`${c.unitId}|${c.date}`);
        buckets[key].aulas++;
      }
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
        label: granularidade === "dia" ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : bucketLabel(key, granularidade),
        valor: v.presencas,
        titulo: `${bucketLabel(key, granularidade)}: ${v.presencas} presença(s) em ${v.aulas} aula(s)`,
      }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(granularidade === "dia" ? -31 : -12);
  }, [chartBaseClasses, attendance, classes, selectedStudent, granularidade, modoData, valorData]);

  const alunosParaGrau = alunos.filter((a) => (!unitId || a.unitId === unitId) && noPeriodo(a) && (!studentId || a.id === studentId));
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
    setModoData("");
    setValorData("");
    setUnitId("");
    setTeacherId("");
    setStudentId("");
    setPeriodo("");
  }

  const noAulasYet = classes.length === 0;

  const hoje = todayISO();
  // ---- Frequência no recorte (todas as datas, um mês ou um dia, conforme o filtro) ----
  // Por unidade: soma dos dias com aula dos alunos dela (unidade + período do
  // cadastro) e em quantos eles estiveram presentes — os mesmos números da
  // coluna Frequência da tabela "Por unidade".
  const freqResumo = useMemo(() => {
    const porUnid = porUnidade
      .filter((u) => u.possiveis > 0)
      .map((u) => ({ id: u.id, name: u.name, esperados: u.possiveis, presentes: u.presentesNosDias, taxa: u.taxa }));
    const esperados = porUnid.reduce((t, u) => t + u.esperados, 0);
    const presentes = porUnid.reduce((t, u) => t + u.presentes, 0);
    return { porUnid, esperados, presentes, taxa: esperados ? Math.round((presentes / esperados) * 100) : 0 };
  }, [porUnidade]);
  const NOMES_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const rotuloData =
    modoData === "mes" && valorData
      ? `${NOMES_MESES[Number(valorData.slice(5, 7)) - 1]} de ${valorData.slice(0, 4)}`
      : modoData === "dia" && valorData
      ? `${fmtDate(valorData)}, ${diaSemana(valorData)}`
      : "todas as datas";

  // ---- Presenças do dia escolhido no filtro (com unidade, período, professor e aluno do filtro) ----
  const presencasDoDia = useMemo(() => {
    if (modoData !== "dia" || !valorData) return [];
    return attendance
      .map((a) => ({ a, c: classById.get(a.classId) }))
      .filter(
        ({ a, c }) =>
          c &&
          c.date === valorData &&
          (!unitId || c.unitId === unitId) &&
          (!periodo || c.period === periodo) &&
          (!teacherId || c.teacherId === teacherId) &&
          (!studentId || a.studentId === studentId)
      )
      .map(({ a, c }) => {
        const pessoa = students.find((s) => s.id === a.studentId);
        return {
          id: a.id,
          name: pessoa?.name || "(cadastro removido)",
          tipo: pessoa?.tipo === "professor" ? "Professor" : "Aluno",
          unitName: units.find((u) => u.id === c.unitId)?.name || "—",
          period: c.period,
          date: c.date,
          teacherName: professores.find((p) => p.id === c.teacherId)?.name || "—",
          hora: a.confirmedAt?.toDate ? a.confirmedAt.toDate().toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }) : "",
          photoUrl: a.photoUrl || null,
          localizacao: a.localizacao || null,
          retroativo: !!a.retroativo,
        };
      })
      .sort((x, y) => x.unitName.localeCompare(y.unitName, "pt-BR") || x.period.localeCompare(y.period, "pt-BR") || x.name.localeCompare(y.name, "pt-BR"));
  }, [modoData, valorData, attendance, classById, students, units, unitId, periodo, teacherId, studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Toque no gráfico de linha: vira o filtro de data do Painel inteiro
  function selecionarNoGrafico(p) {
    if (granularidade === "dia") {
      setModoData("dia");
      setValorData(p.key);
    } else if (granularidade === "mes") {
      setModoData("mes");
      setValorData(p.key);
    } else return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const pontoSelecionado =
    modoData === "dia" && granularidade === "dia" ? valorData : modoData === "mes" && granularidade === "mes" ? valorData : null;

  // ---- Tabelona "Presenças e faltas por pessoa" (topo do Painel) ----
  // Presenças = todas as presenças da pessoa, em qualquer unidade/período (respeita
  // o filtro de data). Faltas = dias com aula na unidade + período do cadastro, desde
  // 02/12/2026, sem presença dela em nenhuma aula do dia (professor: dar aula também
  // conta como presente); hoje não conta. Unidade/período do filtro = os do cadastro.
  const [ordemPessoas, setOrdemPessoas] = useState({ campo: "name", desc: false });
  // guarda só o id: a janela se atualiza sozinha (ex.: depois de corrigir uma data)
  const [pessoaDetalheId, setPessoaDetalheId] = useState(null);
  const setPessoaDetalhe = (r) => setPessoaDetalheId(r ? r.id : null);
  const pessoasResumo = useMemo(() => {
    const linhas = students
      .filter(
        (s) =>
          (s.status || "aprovado") === "aprovado" &&
          (!unitId || s.unitId === unitId) &&
          noPeriodo(s) &&
          (!studentId || s.id === studentId) &&
          (!teacherId || s.id === teacherId)
      )
      .map((s) => {
        const ehProf = s.tipo === "professor";
        const nomeUnidade = (id) => units.find((u) => u.id === id)?.name || "—";
        const nomeProf = (id) => professores.find((p) => p.id === id)?.name || "—";
        const minhas = attendance.filter((a) => a.studentId === s.id && naData(classById.get(a.classId)?.date || ""));
        // lista detalhada (para a janela ao clicar no nome)
        const listaPresencas = minhas.map((a) => {
          const c = classById.get(a.classId);
          return {
            id: a.id,
            date: c.date,
            period: c.period,
            unitName: nomeUnidade(c.unitId),
            teacherName: nomeProf(c.teacherId),
            retroativo: !!a.retroativo,
            deuAula: false,
            photoUrl: a.photoUrl || null,
            localizacao: a.localizacao || null,
            dataCorrigida: a.dataCorrigida || null,
          };
        });
        const presente = new Set(diasTodos(s.id));
        if (ehProf) {
          // aula dada também é presença dele (1 por dia + período, sem contar de novo se ele já marcou)
          const marcados = new Set(minhas.map((a) => classById.get(a.classId)).map((c) => `${c.date}|${c.period}`));
          for (const c of classes) {
            if (c.teacherId !== s.id) continue;
            presente.add(c.date);
            const k = `${c.date}|${c.period}`;
            if (naData(c.date) && !marcados.has(k)) {
              marcados.add(k);
              listaPresencas.push({ id: `aula-${c.id}`, date: c.date, period: c.period, unitName: nomeUnidade(c.unitId), teacherName: "—", deuAula: true });
            }
          }
        }
        const presencas = listaPresencas.length;
        // faltas: dias com aula na unidade + período do cadastro sem presença no dia.
        // Guarda as aulas que fizeram o dia contar (professor e quantos marcaram),
        // para conferir se aquela aula existiu de verdade.
        const listaFaltas = [];
        if (s.unitId && s.periodo) {
          const porDia = new Map();
          for (const c of classes) {
            if (c.unitId === s.unitId && c.period === s.periodo && c.date >= FALTAS_INICIO && c.date < hoje && naData(c.date)) {
              (porDia.get(c.date) || porDia.set(c.date, []).get(c.date)).push(c);
            }
          }
          for (const [d, aulas] of porDia) {
            if (presente.has(d)) continue;
            listaFaltas.push({
              date: d,
              unitId: s.unitId,
              unitName: nomeUnidade(s.unitId),
              period: s.periodo,
              foraDaGrade: semAulaNaGrade(nomeUnidade(s.unitId), d, s.periodo),
              aulas: aulas.map((c) => ({
                id: c.id,
                teacherName: nomeProf(c.teacherId),
                presentes: attendance.filter((a) => a.classId === c.id).length,
              })),
            });
          }
        }
        listaPresencas.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        listaFaltas.sort((a, b) => (a.date < b.date ? 1 : -1));
        const faltas = listaFaltas.length;
        return {
          listaPresencas,
          listaFaltas,
          id: s.id,
          name: s.name || "",
          tipo: ehProf ? "Professor" : "Aluno",
          unitName: units.find((u) => u.id === s.unitId)?.name || "—",
          periodo: s.periodo || "",
          presencas,
          faltas,
        };
      });
    const { campo, desc } = ordemPessoas;
    const fator = desc ? -1 : 1;
    return linhas.sort((a, b) => {
      const va = a[campo];
      const vb = b[campo];
      const r = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
      return r * fator || a.name.localeCompare(b.name, "pt-BR");
    });
  }, [students, attendance, classes, classById, diasPresenteTodos, units, unitId, periodo, studentId, teacherId, modoData, valorData, hoje, ordemPessoas]);
  const pessoaDetalhe = pessoaDetalheId ? pessoasResumo.find((r) => r.id === pessoaDetalheId) || null : null;

  // ---- Resumo do dia (com "Selecionar dia" ou tocando no gráfico) ----
  // Uma linha por unidade + período com aula no dia: professores, presenças e faltas
  // (faltas = quem tem cadastro nessa unidade + período e não esteve em nenhuma aula do dia).
  const resumoDia = useMemo(() => {
    if (modoData !== "dia" || !valorData) return null;
    const grupos = new Map();
    for (const c of classes) {
      if (c.date !== valorData) continue;
      if (unitId && c.unitId !== unitId) continue;
      if (periodo && c.period !== periodo) continue;
      if (teacherId && c.teacherId !== teacherId) continue;
      const k = `${c.unitId}|${c.period}`;
      if (!grupos.has(k)) {
        const unitName = units.find((u) => u.id === c.unitId)?.name || "—";
        grupos.set(k, { key: k, unitId: c.unitId, unitName, period: c.period, professores: new Set(), presencas: 0, faltas: 0, foraDaGrade: semAulaNaGrade(unitName, valorData, c.period) });
      }
      grupos.get(k).professores.add(professores.find((p) => p.id === c.teacherId)?.name || "—");
    }
    for (const p of presencasDoDia) {
      const g = [...grupos.values()].find((x) => x.unitName === p.unitName && x.period === p.period);
      if (g) g.presencas++;
    }
    for (const r of pessoasResumo) {
      for (const f of r.listaFaltas) {
        if (f.date !== valorData) continue;
        const g = grupos.get(`${f.unitId}|${f.period}`);
        if (g) g.faltas++;
      }
    }
    const linhas = [...grupos.values()]
      .map((g) => ({ ...g, professores: [...g.professores].join(", ") }))
      .sort((a, b) => a.unitName.localeCompare(b.unitName, "pt-BR") || a.period.localeCompare(b.period, "pt-BR"));
    return {
      linhas,
      presencas: linhas.reduce((t, l) => t + l.presencas, 0),
      faltas: linhas.reduce((t, l) => t + l.faltas, 0),
      ehHoje: valorData >= hoje,
    };
  }, [modoData, valorData, classes, units, unitId, periodo, teacherId, professores, presencasDoDia, pessoasResumo, hoje]); // eslint-disable-line react-hooks/exhaustive-deps
  function ordenarPor(campo) {
    setOrdemPessoas((o) => (o.campo === campo ? { campo, desc: !o.desc } : { campo, desc: campo === "presencas" || campo === "faltas" }));
  }
  const setaOrdem = (campo) => (ordemPessoas.campo === campo ? (ordemPessoas.desc ? " ↓" : " ↑") : "");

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
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && noPeriodo(s) && unidadesAtivas.has(s.unitId))
      .map((s) => ({ id: s.id, name: s.name, unitName: units.find((u) => u.id === s.unitId)?.name || "—", ultima: ultima[s.id] || null }))
      .filter((s) => !s.ultima || s.ultima < corteISO)
      .sort((a, b) => (a.ultima || "") < (b.ultima || "") ? -1 : 1);
  }, [alunos, classes, attendance, units, unitId, periodo]);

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
      .filter((s) => (s.status || "aprovado") === "aprovado" && (!unitId || s.unitId === unitId) && noPeriodo(s) && (!studentId || s.id === studentId))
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
  }, [alunos, classes, attendance, units, unitId, periodo, studentId]);

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="col-span-2 sm:col-span-1 flex flex-col gap-2" style={{ minWidth: 0 }}>
          <Select
            value={modoData}
            onChange={(v) => {
              setModoData(v);
              // já começa no mês / dia de hoje; dá para trocar logo abaixo
              setValorData(v === "mes" ? hoje.slice(0, 7) : v === "dia" ? hoje : "");
            }}
            placeholder="Todas as datas"
            options={[
              { value: "mes", label: "Selecionar mês" },
              { value: "dia", label: "Selecionar dia" },
            ]}
          />
          {modoData && (
            <input
              type={modoData === "mes" ? "month" : "date"}
              value={valorData}
              max={modoData === "mes" ? hoje.slice(0, 7) : hoje}
              onChange={(e) => setValorData(e.target.value)}
              aria-label={modoData === "mes" ? "Mês" : "Dia"}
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
          )}
          {modoData === "dia" && valorData && (
            <div style={{ color: C.brass }} className="text-xs -mt-1">
              {diaSemana(valorData)}
            </div>
          )}
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={unitId} onChange={setUnitId} placeholder="Todas as unidades" options={units.map((u) => ({ value: u.id, label: u.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={periodo} onChange={setPeriodo} placeholder="Todos os períodos" options={PERIODS.map((p) => ({ value: p, label: p }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={teacherId} onChange={setTeacherId} placeholder="Todos os professores" options={professores.map((t) => ({ value: t.id, label: t.name }))} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Select value={studentId} onChange={setStudentId} placeholder="Todos os alunos" options={studentOptions.map((s) => ({ value: s.id, label: s.name }))} />
        </div>
        {hasFilters && (
          <button onClick={limparFiltros} style={{ color: C.textDim }} className="col-span-2 sm:col-span-5 text-xs text-left underline underline-offset-2 hover:opacity-80">
            Limpar filtros
          </button>
        )}
      </div>

      {noAulasYet ? (
        <EmptyState text="Ainda não há aulas registradas. Os números de presença aparecem aqui assim que a primeira aula for marcada." />
      ) : (
        <>
          {resumoDia && (
            <div>
              <SectionTitle>Resumo do dia — {rotuloData}</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-x-auto">
                {resumoDia.linhas.length === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-sm p-4">
                    Nenhuma aula registrada nesse dia{unitId || periodo || teacherId ? " com esses filtros" : ""}.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                        <th className="font-medium px-4 py-2">Unidade · período · professor</th>
                        <th className="font-medium px-4 py-2 text-right">Presenças</th>
                        <th className="font-medium px-4 py-2 text-right">Faltas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resumoDia.linhas.map((l) => (
                        <tr key={l.key} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                          <td style={{ color: C.text }} className="px-4 py-2">
                            <div className="font-medium">{l.unitName}</div>
                            <div style={{ color: C.textFaint }} className="text-xs">
                              {l.period} · {l.professores}
                            </div>
                            {l.foraDaGrade && (
                              <div style={{ color: C.red }} className="text-xs">
                                fora da grade (sem aula nesse dia e período)
                              </div>
                            )}
                          </td>
                          <td style={{ color: C.oliveBright }} className="px-4 py-2 text-right font-semibold">
                            {l.presencas}
                          </td>
                          <td style={{ color: l.faltas ? C.red : C.textFaint }} className="px-4 py-2 text-right font-semibold">
                            {resumoDia.ehHoje ? "—" : l.faltas}
                          </td>
                        </tr>
                      ))}
                      {resumoDia.linhas.length > 1 && (
                        <tr style={{ borderColor: C.lineSoft }} className="border-t">
                          <td style={{ color: C.text }} className="px-4 py-2 font-semibold">
                            Total
                          </td>
                          <td style={{ color: C.oliveBright }} className="px-4 py-2 text-right font-semibold">
                            {resumoDia.presencas}
                          </td>
                          <td style={{ color: resumoDia.faltas ? C.red : C.textFaint }} className="px-4 py-2 text-right font-semibold">
                            {resumoDia.ehHoje ? "—" : resumoDia.faltas}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
              <div style={{ color: C.textFaint }} className="text-xs mt-1 flex flex-wrap gap-x-3 gap-y-1 items-center">
                <span>
                  Faltas = quem tem cadastro nessa unidade e período e não esteve em nenhuma aula do dia
                  {resumoDia.ehHoje ? " (hoje ainda não conta falta)" : ""}. A lista de quem faltou está na tabela "Presenças e faltas por
                  pessoa" abaixo (ordene por Faltas).
                </span>
                <button
                  onClick={() => {
                    setModoData("");
                    setValorData("");
                  }}
                  style={{ color: C.brass }}
                  className="underline underline-offset-2"
                >
                  Voltar para todas as datas
                </button>
              </div>
            </div>
          )}

          {modoData === "dia" && valorData && (
            <div>
              <SectionTitle>Presenças do dia — {rotuloData}</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-3">
                {presencasDoDia.length === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-xs">
                    Ninguém marcou presença nesse dia{unitId || periodo || teacherId || studentId ? " com esses filtros" : ""}.
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {presencasDoDia.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!p.photoUrl}
                        onClick={() => p.photoUrl && setFotoAberta(p)}
                        style={{ borderColor: C.lineSoft }}
                        className="border-b last:border-0 py-2 text-sm text-left flex items-center gap-2 w-full"
                      >
                        {p.photoUrl ? (
                          <img src={p.photoUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
                        ) : (
                          <div style={{ background: C.bgRaised, color: C.textFaint }} className="w-10 h-10 rounded shrink-0 flex items-center justify-center text-[10px] text-center leading-tight">
                            sem foto
                          </div>
                        )}
                        <div className="min-w-0">
                          <div style={{ color: C.text }} className="truncate">
                            {p.name}
                            {p.tipo === "Professor" && (
                              <span style={{ color: C.brass }} className="text-xs">
                                {" "}
                                (professor)
                              </span>
                            )}
                          </div>
                          <div style={{ color: C.textFaint }} className="text-xs">
                            {p.unitName} · {p.period} · professor {p.teacherName}
                            {p.hora ? ` · ${p.hora}` : ""}
                            {p.retroativo ? " · retroativa" : ""}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ color: C.textFaint }} className="text-xs mt-2">
                  {presencasDoDia.length} presença(s). Toque na linha para ver a foto.
                </div>
              </div>
            </div>
          )}

          <div>
            <SectionTitle>Presenças e faltas por pessoa{rotuloData !== "todas as datas" ? ` — ${rotuloData}` : ""}</SectionTitle>
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-auto max-h-[480px]">
              {pessoasResumo.length === 0 ? (
                <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                  Ninguém nesse recorte.
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead style={{ background: C.bgPanel }} className="sticky top-0">
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      {[
                        ["name", "Nome", ""],
                        ["tipo", "Tipo", ""],
                        ["unitName", "Unidade (cadastro)", ""],
                        ["presencas", "Presenças", "text-right"],
                        ["faltas", "Faltas", "text-right"],
                      ].map(([campo, label, cls]) => (
                        <th
                          key={campo}
                          style={campo === "name" ? { background: C.bgPanel } : undefined}
                          className={`font-medium px-4 py-2 whitespace-nowrap ${cls} ${campo === "name" ? "sticky left-0 z-10" : ""}`}
                        >
                          <button onClick={() => ordenarPor(campo)} className="hover:opacity-80">
                            {label}
                            {setaOrdem(campo)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pessoasResumo.map((r) => (
                      <tr key={r.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                        <td style={{ background: C.bgPanel }} className="px-4 py-2 min-w-[150px] max-w-[180px] sticky left-0">
                          <button onClick={() => setPessoaDetalhe(r)} style={{ color: C.text }} className="text-left underline decoration-dotted underline-offset-4 hover:opacity-80">
                            {r.name}
                          </button>
                        </td>
                        <td style={{ color: r.tipo === "Professor" ? C.brass : C.textDim }} className="px-4 py-2 whitespace-nowrap">
                          {r.tipo}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2 whitespace-nowrap">
                          {r.unitName}
                          {r.periodo && <span style={{ color: C.textFaint }}> · {r.periodo}</span>}
                        </td>
                        <td style={{ color: C.oliveBright }} className="px-4 py-2 text-right font-semibold tabular-nums">
                          {r.presencas}
                        </td>
                        <td style={{ color: r.faltas ? C.red : C.textFaint }} className="px-4 py-2 text-right font-semibold tabular-nums">
                          {r.faltas}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div style={{ color: C.textFaint }} className="text-xs mt-1.5">
              {pessoasResumo.length} pessoa(s). Toque no nome para ver as presenças e faltas da pessoa. Presenças = todas as presenças marcadas, em qualquer unidade e período (para professor, aula dada também conta). Faltas = dias com aula na
              unidade e no período do cadastro sem presença em nenhuma aula do dia (desde 02/12/2026; hoje não conta; professor que deu aula conta
              como presente). Toque no título de uma coluna para ordenar.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col">
              <SectionTitle>Frequência — {rotuloData}</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex-1">
                {freqResumo.esperados === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-sm text-center py-6">
                    Nenhuma aula nesse recorte.
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <RoscaUnidades porUnid={freqResumo.porUnid} taxa={freqResumo.taxa} presentes={freqResumo.presentes} esperados={freqResumo.esperados} />
                    <div style={{ color: C.textFaint }} className="text-xs">
                      Passe o mouse (ou toque) em uma cor para ver a unidade.
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-col">
              <SectionTitle>Limite de faltas para graduação</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex-1">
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
            </div>

          </div>
          <div style={{ color: C.textFaint }} className="text-xs -mt-3">
            Frequência = dias com aula na unidade e período de cada aluno em que ele esteve presente, somando todos os alunos do recorte (sem
            data escolhida, é o total geral; cada cor é uma unidade, passe o mouse para ver a porcentagem dela). Faltas = dia com aula na unidade e período do aluno sem presença dele, desde 02/12/2026 ou desde a última
            mudança de grau (é um total acumulado: não muda com o filtro de mês nem de professor).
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
              <SectionTitle>
                Presenças por {GRANULARIDADES.find((g) => g.value === granularidade)?.label.toLowerCase()}
                {selectedStudent ? ` — ${selectedStudent.name}` : professorSel ? ` — aulas de ${professorSel.name}` : ""}
              </SectionTitle>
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
              {granularidade === "dia"
                ? "Cada ponto é um dia com aula (respeita todos os filtros; sem data escolhida, mostra os últimos 31 dias com aula). Toque num dia para ver tudo daquele dia no Painel."
                : granularidade === "mes"
                ? "Respeita todos os filtros acima. Toque num mês para ver tudo daquele mês no Painel."
                : "Respeita todos os filtros acima."}
            </div>
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4">
              {chartData.length === 0 ? (
                <div style={{ color: C.textFaint }} className="text-sm text-center py-6">
                  Sem aulas nesse recorte ainda.
                </div>
              ) : (
                <GraficoLinha pontos={chartData} onSelect={selecionarNoGrafico} selecionado={pontoSelecionado} />
              )}
            </div>
          </div>

          {porUnidade.length > 0 && (
            <div>
              <SectionTitle>Por unidade</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      <th className="font-medium px-4 py-2 whitespace-nowrap">Unidade</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Aulas</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Presenças</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Média/aula</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Frequência</th>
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
                        <td style={{ color: C.text }} className="px-4 py-2.5 underline underline-offset-2 decoration-dotted whitespace-nowrap">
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
            <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-x-auto">
              {porAluno.length === 0 && (
                <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                  Nenhum aluno nesse recorte.
                </div>
              )}
              {porAluno.length > 0 && (
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      <th className="font-medium px-4 py-2 whitespace-nowrap">Aluno</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap">Unidade</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Dias com aula</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Presenças</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Frequência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porAluno.map((r) => (
                      <tr key={r.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                        <td style={{ color: C.text }} className="px-4 py-2.5 min-w-[140px]">
                          {r.name}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 min-w-[140px]">
                          {r.unitName}
                          {r.periodo && <div style={{ color: C.textFaint }} className="text-xs">{r.periodo}</div>}
                          {r.visitante && (
                            <div style={{ color: C.brass }} className="text-xs">
                              {r.outraUnidade ? "treinou aqui (cadastro em outra unidade)" : "treinou neste período (cadastro em outro período)"}
                            </div>
                          )}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.diasComAula ?? "—"}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.presencas}
                          {r.extras > 0 && (
                            <div style={{ color: C.textFaint }} className="text-xs" title="Presenças em dias sem aula da unidade/período do cadastro dele">
                              +{r.extras} em outra turma
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {r.taxa === null ? <span style={{ color: C.textFaint }}>—</span> : <TaxaBar taxa={r.taxa} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div style={{ color: C.textFaint }} className="text-xs -mt-4">
            Dias com aula = dias em que houve aula na unidade e no período do aluno (várias turmas no mesmo dia contam 1). Presenças = dias
            com presença. Frequência = parte dos dias com aula em que ele esteve presente. Com uma unidade no filtro, aparecem também
            os alunos de outras unidades que treinaram nela (só com as presenças nessa unidade).
          </div>

          {!studentId && porProfessor.length > 0 && (
            <div>
              <SectionTitle>Por professor — aulas dadas e frequência</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                      <th className="font-medium px-4 py-2 whitespace-nowrap">Professor</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Dias dando aula</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Dias treinando</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Alunos/aula</th>
                      <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Frequência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porProfessor.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => {
                          setTeacherId(r.id);
                          setStudentId("");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        style={{ borderColor: C.lineSoft, cursor: "pointer" }}
                        className="border-b last:border-0 hover:opacity-80"
                      >
                        <td style={{ color: C.text }} className="px-4 py-2.5">
                          <span className="underline underline-offset-2 decoration-dotted">{r.name}</span>
                          <div style={{ color: C.textFaint }} className="text-xs">
                            {r.unidades.length ? `Deu aula em: ${r.unidades.join(", ")}` : "Sem aulas no recorte"}
                          </div>
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.diasDando}
                        </td>
                        <td style={{ color: C.textDim }} className="px-4 py-2.5 text-right">
                          {r.diasTreino}
                        </td>
                        <td style={{ color: C.brass }} className="px-4 py-2.5 text-right font-semibold">
                          {r.mediaAlunos}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {r.taxa === null ? <span style={{ color: C.textFaint }}>—</span> : <TaxaBar taxa={r.taxa} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ color: C.textFaint }} className="text-xs mt-1.5">
                Dias dando aula = dias com aula em que ele é o professor. Dias treinando = dias em que ele tem presença marcada como aluno.
                Frequência = parte dos dias com aula na unidade e período dele em que ele esteve presente (dando aula ou treinando). O {MESTRE.name} não tem unidade/período fixo, por isso fica sem frequência. Toque em um professor para ver onde ele
                deu aula.
              </div>
            </div>
          )}

          {professorSel && !studentId && (
            <div>
              <SectionTitle>Onde {professorSel.name} deu aula</SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-x-auto">
                {aulasDoProfessor.length === 0 ? (
                  <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                    Nenhuma aula dele nesse recorte.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr style={{ color: C.textFaint, borderColor: C.lineSoft }} className="border-b text-left text-xs">
                        <th className="font-medium px-4 py-2 whitespace-nowrap">Data</th>
                        <th className="font-medium px-4 py-2 whitespace-nowrap">Unidade</th>
                        <th className="font-medium px-4 py-2 whitespace-nowrap">Período</th>
                        <th className="font-medium px-4 py-2 whitespace-nowrap text-right">Presentes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aulasDoProfessor.map((a) => (
                        <tr key={a.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0">
                          <td style={{ color: C.text }} className="px-4 py-2">
                            {fmtDate(a.date)}
                          </td>
                          <td style={{ color: C.textDim }} className="px-4 py-2">
                            {a.unitName}
                          </td>
                          <td style={{ color: C.textDim }} className="px-4 py-2">
                            {a.period}
                          </td>
                          <td style={{ color: C.brass }} className="px-4 py-2 text-right font-semibold">
                            {a.presentes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {selectedStudent && (
            <div>
              <SectionTitle>
                Dias com aula — {units.find((u) => u.id === selectedStudent.unitId)?.name || "—"}
                {selectedStudent.periodo ? ` · ${selectedStudent.periodo}` : ""}
              </SectionTitle>
              <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md overflow-hidden">
                {diasDoAluno.length === 0 && (
                  <div style={{ color: C.textFaint }} className="text-sm px-4 py-6 text-center">
                    Nenhum dia com aula na unidade e período dele nesse recorte.
                  </div>
                )}
                {diasDoAluno.map((d) => (
                  <div key={d.date} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center justify-between px-4 py-2 text-sm">
                    <span style={{ color: C.text }}>{fmtDate(d.date)}</span>
                    {d.presenca ? (
                      <span style={{ color: C.oliveBright }} className="text-xs text-right">
                        Presente · {d.presenca.unitName} · {d.presenca.period}
                      </span>
                    ) : d.date >= hoje ? (
                      <span style={{ color: C.textFaint }} className="text-xs">
                        Hoje (ainda não conta)
                      </span>
                    ) : (
                      <span style={{ color: C.red }} className="text-xs font-semibold">
                        Falta
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ color: C.textFaint }} className="text-xs mt-1.5">
                São estes os "Dias com aula" da tabela por aluno: só a unidade e o período do cadastro dele. Presença em outra unidade no mesmo
                dia também vale.
              </div>
            </div>
          )}

          {pessoaHistorico && (
            <div>
              <div className="flex items-center justify-between mb-2 gap-2">
                <SectionTitle>Histórico de presenças — {pessoaHistorico.name}</SectionTitle>
                {historicoAluno.some((h) => h.photoUrl) && (
                  <button
                    onClick={() => setVerFotos(true)}
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-3 py-1.5 text-xs font-medium shrink-0 -mt-2"
                  >
                    Ver fotos ({historicoAluno.filter((h) => h.photoUrl).length})
                  </button>
                )}
              </div>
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
                        {h.hasPhoto ? (h.fotoOrigem === "camera" ? " · foto tirada na hora" : h.fotoOrigem === "galeria" ? " · foto da galeria" : " · com foto") : ""}
                        {h.localizacao && (
                          <>
                            {" · "}
                            <LinkMapa loc={h.localizacao} />
                          </>
                        )}
                      </div>
                      {h.observacao && (
                        <div style={{ color: C.brass }} className="text-xs break-words">
                          Obs.: {h.observacao}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {verFotos && pessoaHistorico && (
        <div onClick={() => setVerFotos(false)} style={{ background: "rgba(0,0,0,0.75)" }} className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: C.bgPanel, borderColor: C.line }}
            className="border rounded-md w-full max-w-3xl p-4 my-4"
          >
            <div className="flex items-center justify-between mb-3 gap-2">
              <div style={{ color: C.text }} className="font-semibold text-sm">
                Fotos de presença — {pessoaHistorico.name}
              </div>
              <button onClick={() => setVerFotos(false)} style={{ color: C.textDim }} className="text-xs underline underline-offset-2">
                Fechar
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {historicoAluno.map((h) => (
                <div key={h.id} style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md overflow-hidden flex flex-col">
                  {h.photoUrl ? (
                    <button onClick={() => setFotoAberta(h)} className="block">
                      <img src={h.photoUrl} alt={`Foto de ${fmtDate(h.date)}`} className="w-full h-40 object-cover" />
                    </button>
                  ) : (
                    <div style={{ color: C.textFaint }} className="h-40 flex items-center justify-center text-xs text-center px-2">
                      Sem foto (lançada pela equipe)
                    </div>
                  )}
                  <div className="p-2 text-xs">
                    <div style={{ color: C.text }} className="font-semibold">
                      {fmtDate(h.date)} · {h.period}
                    </div>
                    <div style={{ color: C.textFaint }}>
                      {h.unitName} · {h.teacherName}
                      {h.horaConfirmada ? ` · ${h.horaConfirmada}` : ""}
                      {h.fotoOrigem === "galeria" ? " · galeria" : h.fotoOrigem === "camera" ? " · na hora" : ""}
                    </div>
                    {h.localizacao && <LinkMapa loc={h.localizacao} />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {pessoaDetalhe && (
        <div onClick={() => setPessoaDetalhe(null)} style={{ background: "rgba(0,0,0,0.75)" }} className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div onClick={(e) => e.stopPropagation()} style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md w-full max-w-xl p-4 my-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div style={{ color: C.text }} className="font-semibold">
                  {pessoaDetalhe.name}
                </div>
                <div style={{ color: C.textDim }} className="text-xs">
                  {pessoaDetalhe.tipo} · cadastro: {pessoaDetalhe.unitName}
                  {pessoaDetalhe.periodo ? ` · ${pessoaDetalhe.periodo}` : " · sem período"}
                </div>
              </div>
              <button onClick={() => setPessoaDetalhe(null)} style={{ color: C.textDim }} className="text-xs underline underline-offset-2 shrink-0">
                Fechar
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div style={{ background: C.bgRaised }} className="rounded-md p-3">
                <div style={{ color: C.textFaint }} className="text-xs">
                  Presenças
                </div>
                <div style={{ color: C.oliveBright }} className="text-xl font-bold tabular-nums">
                  {pessoaDetalhe.presencas}
                </div>
              </div>
              <div style={{ background: C.bgRaised }} className="rounded-md p-3">
                <div style={{ color: C.textFaint }} className="text-xs">
                  Faltas
                </div>
                <div style={{ color: pessoaDetalhe.faltas ? C.red : C.textFaint }} className="text-xl font-bold tabular-nums">
                  {pessoaDetalhe.faltas}
                </div>
              </div>
            </div>
            <div style={{ color: C.textFaint }} className="text-xs">
              Recorte: {rotuloData}. Faltas contam desde {fmtDate(FALTAS_INICIO)}, só dias com aula na unidade e período do cadastro.
            </div>

            <div style={{ color: C.text }} className="font-semibold text-sm mt-1">
              Faltas ({pessoaDetalhe.listaFaltas.length})
            </div>
            {pessoaDetalhe.listaFaltas.length === 0 ? (
              <div style={{ color: C.textFaint }} className="text-xs">
                Nenhuma falta.
              </div>
            ) : (
              <div className="flex flex-col">
                {pessoaDetalhe.listaFaltas.map((f) => (
                  <div key={f.date} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 py-2 text-sm">
                    <div style={{ color: C.red }} className="font-medium">
                      {fmtDateSemana(f.date)} · {f.unitName} · {f.period}
                    </div>
                    <div style={{ color: C.textFaint }} className="text-xs">
                      Aula que gerou a falta:{" "}
                      {f.aulas.map((a, i) => (
                        <span key={a.id}>
                          {i > 0 ? "; " : ""}professor {a.teacherName} ({a.presentes} presença{a.presentes === 1 ? "" : "s"})
                        </span>
                      ))}
                    </div>
                    {f.aulas.every((x) => x.presentes === 0) && (
                      <div style={{ color: C.brass }} className="text-xs">
                        Atenção: essa aula está sem nenhuma presença marcada (pode ter sobrado depois de desmarcar alguém) e mesmo assim conta como dia de aula.
                      </div>
                    )}
                    {f.foraDaGrade && (
                      <div style={{ color: C.brass }} className="text-xs">
                        Atenção: pela grade não tem aula de {f.unitName} nesse dia e período. Confira se essa aula foi lançada na unidade ou período errado.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div style={{ color: C.text }} className="font-semibold text-sm mt-1">
              Presenças ({pessoaDetalhe.listaPresencas.length})
            </div>
            {pessoaDetalhe.listaPresencas.length === 0 ? (
              <div style={{ color: C.textFaint }} className="text-xs">
                Nenhuma presença.
              </div>
            ) : (
              <div className="flex flex-col">
                {pessoaDetalhe.listaPresencas.map((p) => (
                  <div key={p.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!p.photoUrl}
                    onClick={() => p.photoUrl && setFotoAberta(p)}
                    className="py-2 text-sm text-left flex items-center gap-2 flex-1 min-w-0"
                  >
                    {p.photoUrl ? (
                      <img src={p.photoUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
                    ) : (
                      <div style={{ background: C.bgRaised, color: C.textFaint }} className="w-10 h-10 rounded shrink-0 flex items-center justify-center text-[10px] text-center leading-tight">
                        sem foto
                      </div>
                    )}
                    <div className="min-w-0">
                      <div style={{ color: C.oliveBright }} className="font-medium">
                        {fmtDateSemana(p.date)} · {p.unitName} · {p.period}
                      </div>
                      <div style={{ color: C.textFaint }} className="text-xs">
                        {p.deuAula ? "Deu aula" : `Professor ${p.teacherName}`}
                        {p.retroativo ? " · lançada depois (retroativa)" : ""}
                        {p.photoUrl ? " · toque para ver a foto" : ""}
                      </div>
                      {p.dataCorrigida && <MarcaDataCorrigida registro={p} />}
                    </div>
                  </button>
                  {!p.deuAula && (
                    <button
                      type="button"
                      onClick={() => {
                        const a = attendance.find((x) => x.id === p.id);
                        if (a) setCorrigindo(a);
                      }}
                      style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                      className="border rounded-md px-2 py-1 text-xs font-medium shrink-0"
                    >
                      Mudar data
                    </button>
                  )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {corrigindo && (
        <div className="relative z-[70]">
          <CorrigirDataModal
            att={corrigindo}
            classes={classes}
            attendance={attendance}
            students={students}
            units={units}
            por={{ tipo: "admin", nome: "admin" }}
            onClose={() => setCorrigindo(null)}
          />
        </div>
      )}

      {fotoAberta && (
        <div onClick={() => setFotoAberta(null)} style={{ background: "rgba(0,0,0,0.9)" }} className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-4 gap-2">
          <img src={fotoAberta.photoUrl} alt="Foto ampliada" className="max-w-full max-h-[85vh] rounded-md object-contain" />
          <div style={{ color: C.text }} className="text-sm">
            {fmtDateSemana(fotoAberta.date)} · {fotoAberta.period} · {fotoAberta.unitName}
          </div>
          {fotoAberta.localizacao && (
            <div onClick={(e) => e.stopPropagation()} className="text-sm">
              <LinkMapa loc={fotoAberta.localizacao} />
            </div>
          )}
          <div style={{ color: C.textFaint }} className="text-xs">
            Toque para fechar
          </div>
        </div>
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

// link "ver no mapa (±N m)" para a localização gravada na presença
function LinkMapa({ loc }) {
  return (
    <a
      href={linkMapa(loc)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      style={{ color: C.oliveBright }}
      className="underline underline-offset-2"
    >
      ver no mapa (±{loc.precisao} m)
    </a>
  );
}
