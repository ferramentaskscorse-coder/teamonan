// Grade fixa de horários por unidade (decisão da Karen, 08/12/2026).
// Matraca: segunda e quarta = Noite; terça e quinta = Manhã.
// Academia Takeda: segunda e quarta = Manhã; terça e quinta = Noite.
// Academia Iron: terça e quinta = Noite (09/12/2026).
// Nesses dias o período já vem preenchido, mas pode ser trocado (a pessoa pode
// treinar em qualquer unidade e período). Outras unidades/dias: sem sugestão.
// A unidade é reconhecida pelo nome (sem acento, sem diferença de maiúsculas).

function semAcento(str) {
  return (str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const GRADE = [
  { chave: "matraca", dias: { 1: "Noite", 3: "Noite", 2: "Manhã", 4: "Manhã" } },
  { chave: "takeda", dias: { 1: "Manhã", 3: "Manhã", 2: "Noite", 4: "Noite" } },
  { chave: "iron", dias: { 2: "Noite", 4: "Noite" } },
];

export function diaDaSemana(dateISO) {
  if (!dateISO) return null;
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

// Período obrigatório para essa unidade nessa data, ou null se for livre.
export function periodoFixo(unitName, dateISO) {
  const dia = diaDaSemana(dateISO);
  if (dia === null) return null;
  const nome = semAcento(unitName);
  const regra = GRADE.find((g) => nome.includes(g.chave));
  return regra?.dias[dia] || null;
}

export function avisoPeriodoFixo(unitName, dateISO) {
  const p = periodoFixo(unitName, dateISO);
  if (!p) return "";
  return `${unitName} às ${DIAS[diaDaSemana(dateISO)]}s: a aula costuma ser no período da ${p.toLowerCase()} (já preenchido; troque se foi em outro período).`;
}
