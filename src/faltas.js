// Regras de limite de faltas para graduação (vigentes desde 02/12/2026).
//
// - Branco até Vermelho (e quem ainda não tem grau): regular até 15 faltas,
//   16 a 20 sujeito à análise individual, acima de 20 ultrapassa o limite.
// - Vermelho ponta azul claro em diante: regular até 10, 11 a 15 análise
//   individual, acima de 15 ultrapassa o limite.
//
// Falta = dia em que houve aula na unidade e período do aluno e ele não
// marcou presença em nenhuma aula daquele dia. Conta a partir de 02/12/2026
// ou da última mudança de grau (o que for mais recente). O dia de hoje não
// entra, porque o aluno ainda pode marcar presença.

export const FALTAS_INICIO = "2026-12-02";

const GRUPO_BASICO = new Set(["", "Branco", "Branco ponta vermelho", "Vermelho"]);

export function limitesFaltas(grau) {
  if (GRUPO_BASICO.has(grau || "")) return { regular: 15, analiseAte: 20 };
  return { regular: 10, analiseAte: 15 };
}

export function contarFaltas(me, classes, attendance, hoje) {
  if (!me?.unitId || !me?.periodo) return 0;
  const desde = me.grauDesde && me.grauDesde > FALTAS_INICIO ? me.grauDesde : FALTAS_INICIO;
  const classDate = {};
  for (const c of classes) classDate[c.id] = c.date;
  const presentes = new Set();
  for (const a of attendance) {
    if (a.studentId !== me.id) continue;
    const d = classDate[a.classId];
    if (d) presentes.add(d);
  }
  const diasComAula = new Set(
    classes.filter((c) => c.unitId === me.unitId && c.period === me.periodo && c.date >= desde && c.date < hoje).map((c) => c.date)
  );
  let faltas = 0;
  for (const d of diasComAula) if (!presentes.has(d)) faltas++;
  return faltas;
}

// Retorna null (sem aviso) ou { nivel, titulo, texto, cor } conforme a faixa.
export function avisoFaltas(grau, faltas) {
  const { regular, analiseAte } = limitesFaltas(grau);
  const faixa = (p) => Math.ceil(regular * p);
  const base = `Você tem ${faltas} falta${faltas === 1 ? "" : "s"} desde a última graduação (limite regular: ${regular}).`;
  if (faltas > analiseAte) {
    return {
      nivel: "excedeu",
      titulo: "Você ultrapassou o limite de faltas",
      texto: `${base} Com mais de ${analiseAte} faltas, você ultrapassa o limite estabelecido para a graduação. Fale com o seu professor.`,
    };
  }
  if (faltas > regular) {
    return {
      nivel: "analise",
      titulo: "Você passou de 100% do limite de faltas",
      texto: `${base} De ${regular + 1} a ${analiseAte} faltas, a sua graduação fica sujeita à análise individual. Fale com o seu professor.`,
    };
  }
  if (faltas >= regular) {
    return { nivel: "100", titulo: "Você atingiu 100% do limite de faltas", texto: `${base} Mais uma falta e a sua graduação passa para análise individual.` };
  }
  if (faltas >= faixa(0.75)) {
    return { nivel: "75", titulo: "Você já atingiu 75% do limite de faltas", texto: `${base} Cuidado para não passar do limite.` };
  }
  if (faltas >= faixa(0.5)) {
    return { nivel: "50", titulo: "Você já atingiu 50% do limite de faltas", texto: `${base} Procure não faltar mais.` };
  }
  if (faltas >= faixa(0.25)) {
    return { nivel: "25", titulo: "Você já atingiu 25% do limite de faltas", texto: `${base} Fique de olho na sua frequência.` };
  }
  return null;
}
