import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { C, TERMO_TEXTO, compressPhoto, calcularIdade } from "./theme";

export function NavTab({ active, onClick, icon: Icon, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        color: active ? C.text : C.textFaint,
        borderColor: active ? C.red : "transparent",
      }}
      className="flex items-center gap-1.5 text-xs sm:text-sm px-3 sm:px-4 py-3 border-b-2 -mb-px font-medium"
    >
      <Icon size={15} />
      {children}
    </button>
  );
}

export function Select({ value, onChange, options, placeholder, disabled }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      style={{
        background: C.bgRaised,
        borderColor: C.line,
        color: value ? C.text : C.textFaint,
        opacity: disabled ? 0.5 : 1,
        height: "42px",
        boxSizing: "border-box",
      }}
      className="border rounded-md px-3 py-2 text-sm outline-none w-full"
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function FieldLabel({ children }) {
  return (
    <div style={{ color: C.textDim }} className="text-xs mb-1.5">
      {children}
    </div>
  );
}

export function EmptyState({ text }) {
  return (
    <div
      style={{ background: C.bgPanel, borderColor: C.line, color: C.textFaint }}
      className="border border-dashed rounded-md p-8 text-center text-sm"
    >
      {text}
    </div>
  );
}

export function Modal({ children, onClose }) {
  return (
    <div
      onClick={onClose}
      style={{ background: "rgba(0,0,0,0.6)" }}
      className="fixed inset-0 flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: C.bgPanel, borderColor: C.line }}
        className="border rounded-md max-w-sm w-full p-5"
      >
        {children}
      </div>
    </div>
  );
}

export function StatCard({ label, value }) {
  return (
    <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4">
      <div style={{ color: C.textFaint }} className="text-xs mb-1">
        {label}
      </div>
      <div style={{ color: C.text }} className="text-2xl font-bold tabular-nums">
        {value}
      </div>
    </div>
  );
}

export function SectionTitle({ children }) {
  return (
    <div style={{ color: C.text }} className="text-sm font-semibold mb-2">
      {children}
    </div>
  );
}

export function TermoAceite({ checked, onChange }) {
  return (
    <div className="flex flex-col gap-2">
      <div
        style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim, maxHeight: 160 }}
        className="border rounded-md p-3 text-xs leading-relaxed whitespace-pre-wrap overflow-y-auto"
      >
        {TERMO_TEXTO}
      </div>
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 shrink-0"
        />
        <span style={{ color: C.textDim }} className="text-xs">
          Li e aceito o termo de responsabilidade e autorização de uso de imagem acima.
        </span>
      </label>
    </div>
  );
}

export function TaxaBar({ taxa }) {
  const color = taxa >= 70 ? C.oliveBright : taxa >= 40 ? C.brass : C.red;
  return (
    <div className="flex items-center justify-end gap-2">
      <div style={{ background: C.bgRaised }} className="w-16 h-1.5 rounded-full overflow-hidden">
        <div style={{ background: color, width: `${taxa}%` }} className="h-full" />
      </div>
      <span style={{ color }} className="font-semibold text-xs w-9 text-right">
        {taxa}%
      </span>
    </div>
  );
}


// Campo de foto reutilizável (câmera/galeria -> imagem comprimida em data URL).
export function FotoCampo({ value, onChange, label, trocarLabel, hint }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  async function handle(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErro("");
    try {
      onChange(await compressPhoto(file, 900, 0.7)); // documento precisa ficar legível
    } catch (err) {
      setErro("Não consegui processar a foto. Tente de novo.");
    }
    setBusy(false);
  }
  return (
    <div className="flex flex-col gap-1.5">
      {hint && (
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          {hint}
        </div>
      )}
      <label
        style={{ background: C.bgPanel, borderColor: C.line, color: C.textDim }}
        className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
        {busy ? "Processando..." : value ? trocarLabel || "Trocar foto" : label}
        <input type="file" accept="image/*" onChange={handle} className="hidden" disabled={busy} />
      </label>
      {erro && (
        <div style={{ color: C.red }} className="text-xs">
          {erro}
        </div>
      )}
      {value && <img src={value} alt={label} className="rounded-md w-full max-h-48 object-cover" />}
    </div>
  );
}

// Bloco exibido quando a pessoa é menor de 18 anos: avisa o que é preciso
// e coleta os dados do responsável.
export function BlocoResponsavel({ form, setField, dataNascimento, autorizacaoFoto, setAutorizacaoFoto, docFoto, setDocFoto }) {
  return (
    <div style={{ background: C.bgRaised, borderColor: C.brass }} className="border rounded-md p-3 flex flex-col gap-2">
      <div style={{ color: C.brass }} className="text-xs font-semibold">
        Menor de 18 anos{dataNascimento ? ` (${calcularIdade(dataNascimento)} anos)` : ""} — precisa do responsável
      </div>
      <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
        O responsável informa o <b>nome completo</b> e o <b>número do documento</b> (CPF ou CNH) e tira uma <b>foto dele mesmo segurando o
        documento</b>. Esses três itens são obrigatórios. A autorização assinada em papel é opcional, só para quem já tem.
      </div>
      <input
        value={form.responsavelNome}
        onChange={(e) => setField("responsavelNome", e.target.value)}
        placeholder="Nome completo do responsável"
        style={{ background: C.bgPanel, borderColor: C.line, color: C.text }}
        className="border rounded-md px-3 py-2 text-sm outline-none"
      />
      <div className="grid grid-cols-2 gap-2">
        <Select
          value={form.responsavelDocTipo}
          onChange={(v) => setField("responsavelDocTipo", v)}
          placeholder="Documento"
          options={[
            { value: "CPF", label: "CPF" },
            { value: "CNH", label: "CNH (habilitação)" },
          ]}
        />
        <input
          value={form.responsavelDocNumero}
          onChange={(e) => setField("responsavelDocNumero", e.target.value)}
          placeholder="Número do documento"
          inputMode="numeric"
          style={{ background: C.bgPanel, borderColor: C.line, color: C.text, minWidth: 0 }}
          className="border rounded-md px-3 py-2 text-sm outline-none"
        />
      </div>
      <FotoCampo value={docFoto} onChange={setDocFoto} label="Foto do responsável segurando o documento" trocarLabel="Trocar foto do responsável" />
      <FotoCampo value={autorizacaoFoto} onChange={setAutorizacaoFoto} label="Foto da autorização assinada (opcional)" trocarLabel="Trocar foto da autorização" />
    </div>
  );
}

export function validarResponsavel(form, docFoto, autorizacaoFoto) {
  if (!form.responsavelNome.trim() || !form.responsavelDocTipo || !form.responsavelDocNumero.trim() || !docFoto) {
    return "Para menor de idade, preencha o nome do responsável, o tipo e número do documento e a foto dele segurando o documento.";
  }
  return "";
}
