// Grade de horários por unidade.
// Desde 17/12/2026 os horários ficam no próprio cadastro da unidade
// (units/{id}.horarios = [{ dias: [1,3], periodo: "Noite", inicio: "20:00", fim: "21:00" }],
// dias 0 = domingo ... 6 = sábado). Unidade sem o campo "horarios" usa a grade antiga
// (fixa, abaixo), reconhecida pelo nome; "horarios: []" = sem grade (sem trava).
// Nesses dias o período já vem preenchido, mas pode ser trocado (a pessoa pode
// treinar em qualquer unidade e período). No "Marcar minha presença" de hoje, a
// presença só é liberada a partir do horário de TÉRMINO da aula (horário de
// Brasília) e vale até o fim do dia. Unidade com grade em dia/período sem aula:
// bloqueado ("sem aula nesse dia e período"). Unidade sem grade: sem trava.

function semAcento(str) {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
const chaveNome = (nome) => semAcento(nome).replace(/[^a-z0-9]/g, "");

export const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// Grade antiga (10/12/2026), usada enquanto a unidade não tiver horários salvos.
const GRADE_ANTIGA = [
  { chave: "f4", horarios: [{ dias: [1, 3, 5], periodo: "Noite", inicio: "20:00", fim: "21:00" }] },
  {
    chave: "matraca",
    horarios: [
      { dias: [2, 4], periodo: "Manhã", inicio: "08:00", fim: "09:00" },
      { dias: [1, 3], periodo: "Noite", inicio: "19:00", fim: "20:00" },
    ],
  },
  {
    chave: "takeda",
    horarios: [
      { dias: [1, 3], periodo: "Manhã", inicio: "07:30", fim: "08:30" },
      { dias: [2, 4], periodo: "Noite", inicio: "19:30", fim: "20:30" },
    ],
  },
  { chave: "iron", horarios: [{ dias: [2, 4], periodo: "Noite", inicio: "20:00", fim: "21:00" }] },
];

// Horários salvos nas unidades (preenchido por registrarUnidades a cada atualização da lista).
let salvos = new Map();
export function registrarUnidades(units) {
  const m = new Map();
  for (const u of units || []) {
    if (Array.isArray(u.horarios)) m.set(chaveNome(u.name), u.horarios);
  }
  salvos = m;
}

// Lista de horários da unidade ([] = sem grade).
export function horariosDaUnidade(unitName) {
  const chave = chaveNome(unitName);
  if (!chave) return [];
  if (salvos.has(chave)) return salvos.get(chave);
  return GRADE_ANTIGA.find((g) => chave.includes(g.chave))?.horarios || [];
}

// Períodos que a unidade tem na grade (em qualquer dia), na ordem Manhã/Tarde/Noite.
// Unidade sem grade: todos os períodos. Usado no "Marcar minha presença" para não
// oferecer um período que a unidade não tem (ex.: unidade só de manhã não mostra Noite).
const ORDEM_PERIODOS = ["Manhã", "Tarde", "Noite"];
export function periodosDaUnidade(unitName) {
  const hs = horariosDaUnidade(unitName);
  if (!hs.length) return ORDEM_PERIODOS;
  const tem = new Set(hs.map((h) => h.periodo));
  return ORDEM_PERIODOS.filter((p) => tem.has(p));
}

const temGrade = (unitName) => horariosDaUnidade(unitName).length > 0;

// Aulas da unidade nesse dia ([{periodo, inicio, fim}], por horário).
function aulasDoDia(unitName, dateISO) {
  const dia = diaDaSemana(dateISO);
  if (dia === null) return [];
  return horariosDaUnidade(unitName)
    .filter((h) => (h.dias || []).includes(dia))
    .map((h) => ({ periodo: h.periodo, inicio: h.inicio, fim: h.fim }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}

// Unidade tem grade, mas não tem aula nesse dia + período?
export function semAulaNaGrade(unitName, dateISO, periodo) {
  if (!dateISO || !periodo || !temGrade(unitName)) return false;
  return !horarioAula(unitName, dateISO, periodo);
}

// "segunda e quarta, noite, 19h às 20h; terça e quinta, manhã, 8h às 9h"
export function resumoHorarios(horarios) {
  return (horarios || [])
    .map((h) => {
      const ds = [...(h.dias || [])].sort((a, b) => a - b).map((d) => DIAS[d]);
      const lista = ds.length > 1 ? ds.slice(0, -1).join(", ") + " e " + ds[ds.length - 1] : ds[0] || "";
      return `${lista}, ${(h.periodo || "").toLowerCase()}, ${fmtHora(h.inicio)} às ${fmtHora(h.fim)}`;
    })
    .join("; ");
}

export function resumoGrade(unitName) {
  return resumoHorarios(horariosDaUnidade(unitName));
}

// "08:00" → "8h"; "07:30" → "7h30"
export function fmtHora(hhmm) {
  const [h, m] = (hhmm || "").split(":");
  if (!h) return "";
  return `${Number(h)}h${m === "00" || !m ? "" : m}`;
}

// Hora atual em Brasília, "HH:MM".
export function horaBrasilia(instante = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instante);
}

// Aula da grade nessa unidade, data e período ({inicio, fim}) ou null.
export function horarioAula(unitName, dateISO, periodo) {
  return aulasDoDia(unitName, dateISO).find((a) => a.periodo === periodo) || null;
}

// Presença do próprio aluno ainda não liberada (hoje, antes do fim da aula)?
// Devolve a aula ({inicio, fim}) quando estiver travada, senão null.
export function presencaAindaTravada(unitName, dateISO, periodo, hojeISO, agoraHHMM) {
  if (dateISO !== hojeISO) return null;
  const aula = horarioAula(unitName, dateISO, periodo);
  return aula && agoraHHMM < aula.fim ? aula : null;
}

export function diaDaSemana(dateISO) {
  if (!dateISO) return null;
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

// Período da aula dessa unidade nessa data (sugestão), ou null se não houver.
// Com mais de uma aula no dia, sugere a primeira cujo término ainda não passou
// (ou a última do dia).
export function periodoFixo(unitName, dateISO) {
  const aulas = aulasDoDia(unitName, dateISO);
  if (aulas.length === 0) return null;
  if (aulas.length === 1) return aulas[0].periodo;
  const agora = horaBrasilia();
  return (aulas.find((a) => agora < a.fim) || aulas[aulas.length - 1]).periodo;
}

export function avisoPeriodoFixo(unitName, dateISO, preenchido = true) {
  const aulas = aulasDoDia(unitName, dateISO);
  if (aulas.length === 0) return "";
  const lista = aulas.map((a) => `${a.periodo.toLowerCase()}, das ${fmtHora(a.inicio)} às ${fmtHora(a.fim)}`).join("; ");
  return `${unitName} às ${DIAS[diaDaSemana(dateISO)]}s: aula da ${lista}` + (preenchido ? " (período já preenchido; troque se foi em outro período)." : ".");
}

// Confere a lista de horários do formulário; devolve o problema ou "".
export function validarHorarios(horarios) {
  if (!horarios || horarios.length === 0) return "Inclua pelo menos um horário de aula.";
  for (const [i, h] of horarios.entries()) {
    const n = horarios.length > 1 ? ` (horário ${i + 1})` : "";
    if (!h.periodo) return `Escolha o período${n}.`;
    if (!h.dias || h.dias.length === 0) return `Marque pelo menos um dia da semana${n}.`;
    if (!h.inicio || !h.fim) return `Preencha o horário de início e de término${n}.`;
    if (h.fim <= h.inicio) return `O término tem que ser depois do início${n}.`;
  }
  // mesmo dia + mesmo período em dois horários confunde a trava
  for (let i = 0; i < horarios.length; i++)
    for (let j = i + 1; j < horarios.length; j++) {
      const a = horarios[i];
      const b = horarios[j];
      if (a.periodo === b.periodo && a.dias.some((d) => b.dias.includes(d)))
        return `Os horários ${i + 1} e ${j + 1} têm o mesmo dia e período (${a.periodo.toLowerCase()}). Junte num só.`;
    }
  return "";
}

// Limpa para gravar no Firestore.
export function horariosParaSalvar(horarios) {
  return horarios.map((h) => ({
    dias: [...h.dias].sort((a, b) => a - b),
    periodo: h.periodo,
    inicio: h.inicio,
    fim: h.fim,
  }));
}
