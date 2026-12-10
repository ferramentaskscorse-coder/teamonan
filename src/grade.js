// Grade fixa de horários por unidade (decisão da Karen; horários em 10/12/2026).
// CT F4: segunda, quarta e sexta, noite, 20h–21h.
// Academia Takeda: manhã seg/qua 7h30–8h30; noite ter/qui 19h30–20h30.
// Matraca: manhã ter/qui 8h–9h; noite seg/qua 19h–20h.
// Academia Iron: noite ter/qui 20h–21h.
// Nesses dias o período já vem preenchido, mas pode ser trocado (a pessoa pode
// treinar em qualquer unidade e período). No "Marcar minha presença" de hoje, a
// presença só é liberada a partir do horário de TÉRMINO da aula (horário de
// Brasília) e vale até o fim do dia. Unidade/dia/período fora da grade: sem trava.
// A unidade é reconhecida pelo nome (sem acento, espaço ou diferença de maiúsculas).

function semAcento(str) {
  return (str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const N = (inicio, fim) => ({ periodo: "Noite", inicio, fim });
const M = (inicio, fim) => ({ periodo: "Manhã", inicio, fim });

const GRADE = [
  { chave: "f4", dias: { 1: N("20:00", "21:00"), 3: N("20:00", "21:00"), 5: N("20:00", "21:00") } },
  { chave: "matraca", dias: { 1: N("19:00", "20:00"), 3: N("19:00", "20:00"), 2: M("08:00", "09:00"), 4: M("08:00", "09:00") } },
  { chave: "takeda", dias: { 1: M("07:30", "08:30"), 3: M("07:30", "08:30"), 2: N("19:30", "20:30"), 4: N("19:30", "20:30") } },
  { chave: "iron", dias: { 2: N("20:00", "21:00"), 4: N("20:00", "21:00") } },
];

function aulaDaGrade(unitName, dateISO) {
  const dia = diaDaSemana(dateISO);
  if (dia === null) return null;
  const nome = semAcento(unitName).replace(/[^a-z0-9]/g, "");
  if (!nome) return null;
  const regra = GRADE.find((g) => nome.includes(g.chave));
  return regra?.dias[dia] || null;
}

// "08:00" → "8h"; "07:30" → "7h30"
export function fmtHora(hhmm) {
  const [h, m] = hhmm.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

// Hora atual em Brasília, "HH:MM".
export function horaBrasilia(instante = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instante);
}

// Aula da grade nessa unidade, data e período ({inicio, fim}) ou null.
export function horarioAula(unitName, dateISO, periodo) {
  const aula = aulaDaGrade(unitName, dateISO);
  return aula && aula.periodo === periodo ? aula : null;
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
export function periodoFixo(unitName, dateISO) {
  return aulaDaGrade(unitName, dateISO)?.periodo || null;
}

export function avisoPeriodoFixo(unitName, dateISO) {
  const aula = aulaDaGrade(unitName, dateISO);
  if (!aula) return "";
  return `${unitName} às ${DIAS[diaDaSemana(dateISO)]}s: aula da ${aula.periodo.toLowerCase()}, das ${fmtHora(aula.inicio)} às ${fmtHora(aula.fim)} (período já preenchido; troque se foi em outro período).`;
}
