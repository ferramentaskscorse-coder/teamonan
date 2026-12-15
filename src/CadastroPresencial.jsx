import { useState, useRef } from "react";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { Mic, X, Loader2 } from "lucide-react";
import { db, getCpfIndexEntry } from "./firebase";
import { createStudent } from "./data";
import { C, PERIODS, GRAUS, tipoFromGrau, ehMenorDeIdade, localizarCadastro, msgErroLocalizacaoCadastro } from "./theme";
import { Select, FieldLabel, TermoAceite, FotoCampo, BlocoResponsavel, validarResponsavel } from "./ui";

// ---------------------------------------------------------------------------
// Cadastro presencial (admin e professor): os mesmos campos e a mesma
// validação do autocadastro (data de nascimento, responsável se for menor,
// selfie, termo). Abre numa janela, a partir de um botão.
// ---------------------------------------------------------------------------

const EMPTY = { name: "", cpf: "", dataNascimento: "", unitId: "", periodo: "", grau: "", responsavelNome: "", responsavelDocTipo: "", responsavelDocNumero: "" };

export function normalize(str) {
  return (str || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// Janela grande com rolagem, para formulários compridos.
export function JanelaFormulario({ titulo, onClose, children }) {
  return (
    <div style={{ background: "rgba(0,0,0,0.6)" }} className="fixed inset-0 z-50 overflow-y-auto p-4 flex justify-center items-start">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md w-full max-w-md p-5 my-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-bold text-base flex items-center justify-between gap-2">
          {titulo}
          <button type="button" onClick={onClose} style={{ color: C.textFaint }} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function CadastroPresencialModal({ units, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [docFoto, setDocFoto] = useState(null);
  const [respDocFoto, setRespDocFoto] = useState(null);
  const [autorizacaoFoto, setAutorizacaoFoto] = useState(null);
  const [aceite, setAceite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isProfessor = tipoFromGrau(form.grau) === "professor";
  const menorDeIdade = ehMenorDeIdade(form.dataNascimento);
  const cpfDigitos = form.cpf.replace(/\D/g, "");

  function setField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setError("");
  }

  const completo =
    !!form.name.trim() &&
    !!form.dataNascimento &&
    (isProfessor || (!!form.unitId && !!form.periodo)) &&
    (!cpfDigitos || cpfDigitos.length === 11) &&
    !!docFoto &&
    (!menorDeIdade || !validarResponsavel(form, respDocFoto, autorizacaoFoto)) &&
    aceite;

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy || !completo) return;
    setError("");
    setBusy(true);
    // data, hora e localização do aceite do termo (aparelho de quem está cadastrando)
    let localCadastro;
    try {
      localCadastro = await localizarCadastro([docFoto, menorDeIdade ? respDocFoto : null]);
    } catch (err) {
      setError(msgErroLocalizacaoCadastro(err));
      setBusy(false);
      return;
    }
    try {
      if (cpfDigitos) {
        // não deixa cadastrar o mesmo CPF duas vezes (isso quebraria o login de quem já tem)
        const existente = await getCpfIndexEntry(cpfDigitos);
        if (existente) {
          setError("Já existe um cadastro com esse CPF. Procure a pessoa na lista.");
          setBusy(false);
          return;
        }
      }
      const payload = {
        name: form.name.trim(),
        cpf: cpfDigitos,
        dataNascimento: form.dataNascimento,
        tipo: tipoFromGrau(form.grau),
        unitId: form.unitId || "",
        periodo: form.periodo || "",
        grau: form.grau || "",
        // cadastro feito pela equipe, com a pessoa presente, já entra aprovado
        status: "aprovado",
        docFoto: localCadastro.fotos[0],
        termosAceitos: true,
        termosAceitosEm: serverTimestamp(),
        // o termo inclui a cláusula 8 (localização na marcação de presença)
        localizacaoAceita: true,
        localizacaoAceitaEm: serverTimestamp(),
        termoLocalizacao: localCadastro.loc,
      };
      if (menorDeIdade) {
        payload.responsavelNome = form.responsavelNome.trim();
        payload.responsavelDocTipo = form.responsavelDocTipo;
        payload.responsavelDocNumero = form.responsavelDocNumero.trim();
        payload.responsavelDocFoto = localCadastro.fotos[1];
        payload.autorizacaoResponsavelFoto = autorizacaoFoto || null;
      }
      const newId = await createStudent(payload);
      if (cpfDigitos) {
        // "tem cadastro, mas ainda sem login": a tela de login oferece "Concluir cadastro"
        await setDoc(doc(db, "cpfIndex", cpfDigitos), { studentId: newId, authEmail: null }).catch(() => {});
      }
      onSaved?.(payload.name);
      onClose();
    } catch (err) {
      console.error(err);
      setError("Não consegui salvar o cadastro. Tente de novo.");
      setBusy(false);
    }
  }

  const inputStyle = { background: C.bgRaised, borderColor: C.line, color: C.text, height: "42px", boxSizing: "border-box" };

  return (
    <JanelaFormulario titulo="Novo cadastro" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <VoiceFillButton units={units} setForm={setForm} />

        <div>
          <FieldLabel>Nome</FieldLabel>
          <input value={form.name} onChange={(e) => setField("name", e.target.value)} style={inputStyle} className="border rounded-md px-3 py-2 text-sm outline-none w-full" />
        </div>
        <div>
          <FieldLabel>CPF (opcional)</FieldLabel>
          <input
            value={form.cpf}
            onChange={(e) => setField("cpf", e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            maxLength={11}
            placeholder="Só números"
            style={inputStyle}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full"
          />
          {cpfDigitos && cpfDigitos.length !== 11 && (
            <div style={{ color: C.textFaint }} className="text-xs mt-1">
              O CPF tem 11 números.
            </div>
          )}
        </div>
        <div>
          <FieldLabel>Data de nascimento</FieldLabel>
          <input
            type="date"
            value={form.dataNascimento}
            onChange={(e) => setField("dataNascimento", e.target.value)}
            style={{ ...inputStyle, width: "100%", maxWidth: "100%", minWidth: 0 }}
            className="border rounded-md px-3 py-2 text-sm outline-none"
          />
        </div>

        {menorDeIdade && (
          <BlocoResponsavel
            form={form}
            setField={setField}
            dataNascimento={form.dataNascimento}
            autorizacaoFoto={autorizacaoFoto}
            setAutorizacaoFoto={setAutorizacaoFoto}
            docFoto={respDocFoto}
            setDocFoto={setRespDocFoto}
          />
        )}

        <div>
          <FieldLabel>Grau</FieldLabel>
          <Select value={form.grau} onChange={(v) => setField("grau", v)} placeholder="Grau (ainda não definido)" options={GRAUS.map((g) => ({ value: g, label: g }))} />
          <div style={{ color: C.textFaint }} className="text-xs mt-1">
            {form.grau ? `→ cadastro como ${isProfessor ? "Professor" : "Aluno"}.` : "Sem grau → cadastro como Aluno."}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={form.unitId} onChange={(v) => setField("unitId", v)} placeholder={isProfessor ? "Unidade (opcional)" : "Unidade"} options={units.map((u) => ({ value: u.id, label: u.name }))} />
          <Select value={form.periodo} onChange={(v) => setField("periodo", v)} placeholder={isProfessor ? "Período (opcional)" : "Período"} options={PERIODS.map((p) => ({ value: p, label: p }))} />
        </div>

        <FotoCampo
          value={docFoto}
          onChange={setDocFoto}
          label="Tirar selfie da pessoa"
          trocarLabel="Trocar foto"
          hint="Tire uma selfie da pessoa: só o rosto, de frente e bem iluminado. Não precisa mostrar documento."
          ilustracao
        />
        <TermoAceite checked={aceite} onChange={setAceite} />

        {error && (
          <div style={{ color: C.red }} className="text-xs">
            {error}
          </div>
        )}
        {!completo && (
          <div style={{ color: C.textFaint }} className="text-xs">
            O botão libera quando tudo o que é obrigatório estiver preenchido.
          </div>
        )}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} style={{ color: C.textFaint }} className="text-sm px-3">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || !completo}
            style={{ background: C.red, color: C.text }}
            className="flex-1 rounded-md py-2 text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {busy ? "Salvando..." : "Salvar cadastro"}
          </button>
        </div>
      </form>
    </JanelaFormulario>
  );
}

// ---------------------------------------------------------------------------
// Preencher por voz: pergunta nome, CPF, unidade e período, um de cada vez.
// ---------------------------------------------------------------------------
const VOICE_STEPS = [
  { field: "name", label: "nome" },
  { field: "cpf", label: "CPF" },
  { field: "unitId", label: "unidade" },
  { field: "periodo", label: "período" },
];

export function VoiceFillButton({ units, setForm }) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [unsupported, setUnsupported] = useState(false);
  const recognitionRef = useRef(null);

  function getRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;
    const rec = new SpeechRecognition();
    rec.lang = "pt-BR";
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    return rec;
  }

  function startSequence() {
    const rec = getRecognition();
    if (!rec) {
      setUnsupported(true);
      return;
    }
    setUnsupported(false);
    setActive(true);
    setStepIndex(0);
    listenStep(rec, 0);
  }

  function listenStep(rec, idx) {
    if (idx >= VOICE_STEPS.length) {
      setActive(false);
      return;
    }
    setStepIndex(idx);
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      applyTranscript(VOICE_STEPS[idx].field, transcript);
      setTimeout(() => {
        const nextRec = getRecognition();
        if (nextRec) listenStep(nextRec, idx + 1);
        else setActive(false);
      }, 400);
    };
    rec.onerror = () => setActive(false);
    recognitionRef.current = rec;
    rec.start();
  }

  function applyTranscript(field, transcript) {
    if (field === "unitId") {
      const match = units.find((u) => normalize(transcript).includes(normalize(u.name)) || normalize(u.name).includes(normalize(transcript)));
      setForm((f) => ({ ...f, unitId: match ? match.id : f.unitId }));
    } else if (field === "periodo") {
      const match = PERIODS.find((p) => normalize(transcript).includes(normalize(p)));
      setForm((f) => ({ ...f, periodo: match || f.periodo }));
    } else if (field === "cpf") {
      setForm((f) => ({ ...f, cpf: transcript.replace(/\D/g, "").slice(0, 11) }));
    } else {
      setForm((f) => ({ ...f, [field]: transcript.trim() }));
    }
  }

  function stopSequence() {
    recognitionRef.current?.stop();
    setActive(false);
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={active ? stopSequence : startSequence}
        style={{
          background: active ? C.red : C.bgRaised,
          borderColor: active ? C.red : C.line,
          color: active ? C.text : C.textDim,
        }}
        className="border rounded-md px-3 py-2 flex items-center justify-center gap-1.5 text-sm font-medium"
      >
        <Mic size={16} />
        {active ? `Ouvindo ${VOICE_STEPS[stepIndex]?.label}...` : "Preencher por voz"}
      </button>
      {unsupported && (
        <span style={{ color: C.textFaint }} className="text-xs">
          Seu navegador não suporta reconhecimento de voz.
        </span>
      )}
    </div>
  );
}
