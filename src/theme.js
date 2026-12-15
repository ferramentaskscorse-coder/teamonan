// Paleta — canto de academia: fundo carvão, vermelho de faixa/luva,
// pergaminho pra texto, verde-oliva pra "presente", latão pra destaques.
export const C = {
  bg: "#141310",
  bgPanel: "#1C1A16",
  bgRaised: "#242119",
  line: "#39352C",
  lineSoft: "#2A271F",
  text: "#EDE6D6",
  textDim: "#A79E8C",
  textFaint: "#6E6858",
  red: "#B8272B",
  redDim: "#7A2224",
  olive: "#5C6B45",
  oliveBright: "#7C8F58",
  brass: "#BB8C43",
};

export const TERMO_TEXTO = `TERMO DE RESPONSABILIDADE E AUTORIZAÇÃO DE USO DE IMAGEM

Eu declaro, para os devidos fins, que:

1. TERMO DE RESPONSABILIDADE:
1. Estou ciente de que a prática de atividades físicas envolve riscos inerentes, podendo ocasionar lesões leves, moderadas ou graves.
2. Declaro que me encontro em condições físicas e de saúde adequadas para a prática das atividades propostas, estando apto(a) a realizar treinos físicos, isentando o(a) profissional, academia ou instituição de qualquer responsabilidade por problemas de saúde decorrentes de omissões de informações médicas relevantes.
3. Comprometo-me a respeitar as orientações técnicas, normas de segurança e recomendações fornecidas pelo profissional responsável durante os treinos.
4. Assumo total responsabilidade por quaisquer danos físicos, emocionais ou materiais que possam ocorrer em decorrência da minha participação nas atividades.

2. AUTORIZAÇÃO DE USO DE IMAGEM:
5. Autorizo, de forma gratuita, definitiva e irrevogável, o uso da minha imagem, voz e nome, captados durante treinos, aulas, eventos ou atividades relacionadas, para fins institucionais, promocionais e publicitários.
6. A autorização abrange a veiculação do material em mídias impressas, digitais, redes sociais, sites, vídeos e demais meios de comunicação no Brasil e no exterior.
7. Declaro estar ciente de que não haverá qualquer compensação financeira pelo uso da imagem.

3. LOCALIZAÇÃO NA MARCAÇÃO DE PRESENÇA:
8. Autorizo a coleta da minha localização no momento da marcação de presença, apenas para conferência da presença.

4. DISPOSIÇÕES GERAIS:
9. Este termo tem validade por prazo indeterminado, a partir da data de sua assinatura (o aceite eletrônico abaixo, com CPF e data/hora registrados pelo sistema).

Declaro que li e compreendi todas as cláusulas deste termo, estando de pleno acordo com seu conteúdo.`;

export const PERIODS = ["Manhã", "Tarde", "Noite"];

export const GRAUS = [
  "Branco",
  "Branco ponta vermelho",
  "Vermelho",
  "Vermelho ponta azul claro",
  "Azul claro",
  "Azul claro ponta azul escuro",
  "Azul escuro",
  "Azul escuro ponta preto",
  "Preto",
];

// Grau azul claro pra cima conta como professor — quem ainda não tem grau
// ou está abaixo disso é aluno. Uma única fonte de verdade usada em todo
// formulário de cadastro, pra Tipo nunca precisar ser escolhido à mão.
const GRAUS_PROFESSOR = new Set(["Azul escuro", "Azul escuro ponta preto", "Preto"]);

export function tipoFromGrau(grau) {
  return GRAUS_PROFESSOR.has(grau) ? "professor" : "aluno";
}

// Datas do sistema sempre no horário de Brasília (antes era UTC, que vira o
// dia às 21h daqui). Devolve "AAAA-MM-DD" do instante informado.
export const FUSO = "America/Sao_Paulo";
export function dataBrasilia(instante = new Date()) {
  // en-CA formata como AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

// Soma dias a uma data "AAAA-MM-DD" (conta feita em UTC, sem efeito de fuso).
export function somarDias(iso, dias) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function todayISO() {
  return dataBrasilia();
}

// Janela de 7 dias em que o próprio aluno pode alterar o grau, liberada
// pela equipe quando avisa "a graduação foi hoje" numa unidade.
export function grauEdicaoLiberada(unit) {
  return !!unit?.grauLiberadoAte && unit.grauLiberadoAte >= todayISO();
}

export function seteDiasAPartirDeHoje() {
  return somarDias(todayISO(), 7);
}

export function calcularIdade(dataNascimento) {
  if (!dataNascimento) return null;
  const hoje = new Date();
  const nasc = new Date(dataNascimento + "T00:00:00");
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

export function ehMenorDeIdade(dataNascimento) {
  const idade = calcularIdade(dataNascimento);
  return idade !== null && idade < 18;
}

// Reduz uma foto para uma miniatura leve (JPEG, lado máximo 480px) e devolve
// como data URL (texto), pra guardar direto no Firestore sem precisar de
// Storage. Usada tanto pra foto de presença quanto pra foto da autorização
// assinada do responsável de um menor de idade.
export function compressPhoto(file, maxDim = 480, quality = 0.6) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function fmtDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// ---------- foto de presença: localização + carimbo ----------
// Pega a localização do aparelho (o navegador pergunta "Permitir?" na 1ª vez).
// Rejeita com { code: 1 } (negou), 2 (GPS indisponível), 3 (demorou) ou 0 (sem suporte).
export function pegarLocalizacao() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: 0 });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
          lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
          precisao: Math.round(pos.coords.accuracy || 0),
        }),
      (err) => reject({ code: err?.code || 2 }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
    );
  });
}

export function linkMapa(loc) {
  return loc ? `https://www.google.com/maps?q=${loc.lat},${loc.lng}` : "";
}

// "11/12/2026 21:05" no horário de Brasília
export function dataHoraBrasilia(instante = new Date()) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    .format(instante)
    .replace(",", "");
}

// Escreve linhas de texto numa faixa escura embaixo da foto (data URL JPEG).
export function carimbarFoto(dataUrl, linhas) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = reject;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const fonte = Math.max(11, Math.round(img.width / 32));
      const alturaLinha = Math.round(fonte * 1.35);
      const faixa = alturaLinha * linhas.length + Math.round(fonte * 0.8);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(0, img.height - faixa, img.width, faixa);
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${fonte}px sans-serif`;
      ctx.textBaseline = "top";
      linhas.forEach((t, i) => {
        ctx.fillText(t, Math.round(fonte * 0.5), img.height - faixa + Math.round(fonte * 0.4) + i * alturaLinha, img.width - fonte);
      });
      resolve(canvas.toDataURL("image/jpeg", 0.7));
    };
    img.src = dataUrl;
  });
}

// ---------- primeiro cadastro: data, hora e localização do aceite ----------
// Pega a localização (obrigatória) e carimba as selfies com data/hora e local.
// Lança o erro de pegarLocalizacao ({code}) se não conseguir.
export async function localizarCadastro(fotos) {
  const loc = await pegarLocalizacao();
  const linhas = [`Cadastro: ${dataHoraBrasilia()} (Brasília)`, `Local: ${loc.lat}, ${loc.lng} (±${loc.precisao} m)`];
  const carimbadas = await Promise.all(fotos.map((f) => (f ? carimbarFoto(f, linhas).catch(() => f) : f)));
  return { loc, fotos: carimbadas };
}

export function msgErroLocalizacaoCadastro(err) {
  return err?.code === 1
    ? "Para concluir o cadastro, permita o acesso à localização. Android (Chrome): toque no cadeado ao lado do endereço do site → Permissões → Localização → Permitir. iPhone: Ajustes → Privacidade → Serviços de Localização (ligado) → Safari (ou Chrome) → \"Ao Usar o App\". Depois toque em enviar de novo."
    : "Não consegui pegar sua localização. Ligue a localização (GPS) do celular e tente de novo.";
}

// Dia da semana de uma data "AAAA-MM-DD" ("terça-feira") e data com o dia ("08/12/2026 · terça").
const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export function diaSemana(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return DIAS_SEMANA[new Date(y, m - 1, d).getDay()];
}
export function fmtDateSemana(iso) {
  if (!iso) return "";
  return `${fmtDate(iso)} · ${diaSemana(iso).replace("-feira", "")}`;
}
