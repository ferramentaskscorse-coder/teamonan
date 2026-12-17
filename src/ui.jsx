import { useState } from "react";
import { Camera, Loader2, X, FileText, Menu, Search } from "lucide-react";
import { C, TERMO_TEXTO, compressPhoto, calcularIdade, ehMenorDeIdade, FUSO } from "./theme";

export function NavTab({ active, onClick, icon: Icon, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        color: active ? C.text : C.textFaint,
        borderColor: active ? C.red : "transparent",
      }}
      className="flex items-center gap-1.5 text-xs sm:text-sm px-2.5 sm:px-4 py-3 border-b-2 -mb-px font-medium shrink-0 whitespace-nowrap"
    >
      <Icon size={15} className="hidden sm:block" />
      {children}
    </button>
  );
}

// Navegação entre páginas. Computador: abas embaixo do cabeçalho. Celular: o
// nome da página atual embaixo do cabeçalho e o menu ☰ (MenuCelular) no canto
// superior direito. itens = [{ key, label, icon, badge? }].
export function Navegacao({ itens, ativo, onChange }) {
  const atual = itens.find((i) => i.key === ativo) || itens[0];
  return (
    <>
      <div style={{ borderColor: C.line }} className="border-b hidden sm:flex px-6">
        {itens.map((i) => (
          <NavTab key={i.key} active={ativo === i.key} onClick={() => onChange(i.key)} icon={i.icon}>
            {i.label}
            {i.badge ? ` (${i.badge})` : ""}
          </NavTab>
        ))}
      </div>
      <div style={{ borderColor: C.line, color: C.text }} className="border-b sm:hidden px-4 py-2.5 text-sm font-semibold flex items-center gap-2">
        {atual?.icon && <atual.icon size={15} />}
        {atual?.label}
      </div>
    </>
  );
}

// Botão ☰ (só no celular) que abre a lista de páginas e as ações (Atualizar, Sair).
export function MenuCelular({ itens, ativo, onChange, acoes = [] }) {
  const [aberto, setAberto] = useState(false);
  const temBadge = itens.some((i) => i.badge);
  return (
    <div className="sm:hidden">
      <button
        onClick={() => setAberto((v) => !v)}
        aria-label="Abrir menu"
        aria-expanded={aberto}
        style={{ color: C.text, borderColor: C.line }}
        className="relative border rounded-md w-10 h-10 flex items-center justify-center"
      >
        {aberto ? <X size={20} /> : <Menu size={20} />}
        {temBadge && !aberto && <span style={{ background: C.red }} className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full" />}
      </button>
      {aberto && (
        <>
          <div onClick={() => setAberto(false)} style={{ background: "rgba(0,0,0,0.5)" }} className="fixed inset-0 z-40" />
          <div
            style={{ background: C.bgPanel, borderColor: C.line }}
            className="fixed right-3 top-16 z-50 border rounded-md shadow-lg w-60 py-1 flex flex-col"
          >
            {itens.map((i) => (
              <button
                key={i.key}
                onClick={() => {
                  onChange(i.key);
                  setAberto(false);
                }}
                style={{ color: ativo === i.key ? C.text : C.textDim, background: ativo === i.key ? C.bgRaised : "transparent", borderColor: ativo === i.key ? C.red : "transparent" }}
                className="flex items-center gap-2.5 px-4 py-3 text-sm text-left border-l-2 font-medium"
              >
                {i.icon && <i.icon size={16} />}
                <span className="flex-1">{i.label}</span>
                {i.badge ? (
                  <span style={{ background: C.red, color: C.text }} className="text-xs font-semibold rounded-full px-2 py-0.5">
                    {i.badge}
                  </span>
                ) : null}
              </button>
            ))}
            {acoes.length > 0 && <div style={{ borderColor: C.lineSoft }} className="border-t my-1" />}
            {acoes.map((a) => (
              <button
                key={a.label}
                onClick={() => {
                  setAberto(false);
                  a.onClick();
                }}
                style={{ color: C.textDim }}
                className="flex items-center gap-2.5 px-4 py-3 text-sm text-left border-l-2 border-transparent"
              >
                {a.icon && <a.icon size={16} />}
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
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
      <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
        Ao enviar, o app registra a data, a hora e a localização do aceite (o celular vai pedir para permitir a localização) e
        carimba essas informações na selfie.
      </div>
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


// Desenho de exemplo (só contorno): pessoa tirando uma selfie, com o celular
// na mão à frente do rosto. Usado junto dos campos de selfie do cadastro
// (desde 15/12/2026 não se pede mais foto com documento).
export function IlustracaoSelfie({ size = 92 }) {
  const traco = C.textDim;
  return (
    <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} role="img" aria-label="Exemplo: pessoa tirando uma selfie com o celular" className="shrink-0">
      <g fill="none" stroke={traco} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* cabeça e ombros */}
        <circle cx="42" cy="36" r="16" />
        <path d="M10 99 C10 74 24 62 42 62 C54 62 62 67 67 74" />
        {/* rosto sorrindo */}
        <path d="M36 34 v1 M48 34 v1" />
        <path d="M36 42 q6 5 12 0" />
        {/* braço esticado até o celular */}
        <path d="M67 74 Q80 66 88 54" />
      </g>
      {/* celular */}
      <g transform="rotate(10 95 38)">
        <rect x="84" y="16" width="22" height="38" rx="4" fill={C.bgRaised} stroke={C.brass} strokeWidth="2" />
        <circle cx="95" cy="21" r="1.6" fill={C.brass} />
        <path d="M91 49 h8" stroke={C.brass} strokeWidth="1.5" strokeLinecap="round" />
      </g>
      {/* mão segurando o celular */}
      <rect x="82" y="48" width="12" height="11" rx="4.5" fill={C.bgPanel} stroke={traco} strokeWidth="2" />
      {/* "flash" da câmera */}
      <g stroke={C.brass} strokeWidth="1.5" strokeLinecap="round">
        <path d="M72 18 l-5 -4 M74 10 l-2 -6 M80 8 v-6" />
      </g>
    </svg>
  );
}

// Campo de foto reutilizável (câmera/galeria -> imagem comprimida em data URL).
// Com "ilustracao" (selfie), mostra o desenho de exemplo ao lado da explicação
// e o botão abre direto a câmera frontal no celular.
export function FotoCampo({ value, onChange, label, trocarLabel, hint, ilustracao }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  async function handle(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErro("");
    try {
      onChange(await compressPhoto(file, 720, 0.7));
    } catch (err) {
      setErro("Não consegui processar a foto. Tente de novo.");
    }
    setBusy(false);
  }
  return (
    <div className="flex flex-col gap-1.5">
      {(hint || ilustracao) && (
        <div className="flex items-center gap-3">
          {ilustracao && <IlustracaoSelfie />}
          {hint && (
            <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
              {hint}
            </div>
          )}
        </div>
      )}
      <label
        style={{ background: C.bgPanel, borderColor: C.line, color: C.textDim }}
        className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
        {busy ? "Processando..." : value ? trocarLabel || "Trocar foto" : label}
        <input type="file" accept="image/*" {...(ilustracao ? { capture: "user" } : {})} onChange={handle} className="hidden" disabled={busy} />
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
        O responsável informa o <b>nome completo</b> e o <b>número do documento</b> (CPF ou CNH) e tira uma <b>selfie</b> (foto do
        rosto dele, sem documento). Esses três itens são obrigatórios. A autorização assinada em papel é opcional, só para quem já tem.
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
      <FotoCampo
        value={docFoto}
        onChange={setDocFoto}
        label="Tirar selfie do responsável"
        trocarLabel="Tirar outra selfie do responsável"
        ilustracao
        hint="O responsável tira uma selfie: só o rosto, de frente e bem iluminado. Não precisa mostrar documento."
      />
      <FotoCampo value={autorizacaoFoto} onChange={setAutorizacaoFoto} label="Foto da autorização assinada (opcional)" trocarLabel="Trocar foto da autorização" />
    </div>
  );
}

export function validarResponsavel(form, docFoto, autorizacaoFoto) {
  if (!form.responsavelNome.trim() || !form.responsavelDocTipo || !form.responsavelDocNumero.trim() || !docFoto) {
    return "Para menor de idade, preencha o nome do responsável, o tipo e número do documento e a selfie dele.";
  }
  return "";
}


// ---------------------------------------------------------------------------
// Conferência de documentos (usada na aprovação e depois, no cadastro)
// ---------------------------------------------------------------------------

// Mostra uma imagem em tamanho grande; clicar fora ou no X fecha.
export function ImagemModal({ src, titulo, onClose }) {
  return (
    <div
      onClick={onClose}
      style={{ background: "rgba(0,0,0,0.88)" }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-3 gap-3"
    >
      <div className="w-full max-w-3xl flex items-center justify-between">
        <div style={{ color: C.text }} className="text-sm font-medium">
          {titulo}
        </div>
        <button onClick={onClose} style={{ color: C.text }} aria-label="Fechar">
          <X size={22} />
        </button>
      </div>
      <img
        src={src}
        alt={titulo}
        onClick={(e) => e.stopPropagation()}
        style={{ maxHeight: "82vh" }}
        className="max-w-full max-w-3xl object-contain rounded-md"
      />
    </div>
  );
}

function TermoModal({ onClose }) {
  return (
    <div onClick={onClose} style={{ background: "rgba(0,0,0,0.7)" }} className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: C.bgPanel, borderColor: C.line, maxHeight: "85vh" }}
        className="border rounded-md max-w-lg w-full p-5 flex flex-col gap-3"
      >
        <div className="flex items-center justify-between">
          <div style={{ color: C.text }} className="text-sm font-semibold">
            Termo aceito
          </div>
          <button onClick={onClose} style={{ color: C.textDim }} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div style={{ color: C.textDim }} className="text-xs leading-relaxed whitespace-pre-wrap overflow-y-auto">
          {TERMO_TEXTO}
        </div>
      </div>
    </div>
  );
}

function dataHoraTermo(s, campo = "termosAceitosEm") {
  const d = s?.[campo]?.toDate ? s[campo].toDate() : null;
  return d ? d.toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

// O que falta para o cadastro poder ser aprovado com segurança.
export function faltandoParaAprovar(s) {
  const faltas = [];
  const menor = ehMenorDeIdade(s.dataNascimento) || !!s.responsavelNome;
  if (!s.docFoto) faltas.push("selfie da pessoa");
  if (menor) {
    if (!s.responsavelNome || !s.responsavelDocNumero) faltas.push("nome e documento do responsável");
    if (!s.responsavelDocFoto) faltas.push("selfie do responsável");
  }
  if (!s.termosAceitos) faltas.push("aceite do termo");
  return faltas;
}

function Miniatura({ src, titulo, onAbrir }) {
  return (
    <div className="flex flex-col gap-1" style={{ width: 112 }}>
      {src ? (
        <button
          type="button"
          onClick={() => onAbrir({ src, titulo })}
          style={{ borderColor: C.line }}
          className="border rounded-md overflow-hidden"
          aria-label={`Ver ${titulo} em tamanho grande`}
        >
          <img src={src} alt={titulo} style={{ width: 112, height: 112 }} className="object-cover block" />
        </button>
      ) : (
        <div
          style={{ borderColor: C.red, color: C.red, width: 112, height: 112 }}
          className="border border-dashed rounded-md flex items-center justify-center text-xs text-center p-2"
        >
          Sem foto
        </div>
      )}
      <div style={{ color: C.textFaint }} className="text-xs leading-tight">
        {titulo}
        {src && <div style={{ color: C.brass }}>toque para ampliar</div>}
      </div>
    </div>
  );
}

// Fotos, dados do responsável e termo de uma pessoa, para quem aprova (ou
// depois, para conferir de novo). Se `onConferido` vier, mostra a caixinha
// "conferi tudo" que libera o botão de aprovar.
export function DocumentosConferencia({ s, conferido, onConferido }) {
  const [imagem, setImagem] = useState(null);
  const [verTermo, setVerTermo] = useState(false);
  const menor = ehMenorDeIdade(s.dataNascimento) || !!s.responsavelNome;
  const faltando = faltandoParaAprovar(s);
  const quando = dataHoraTermo(s);

  return (
    <div style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Miniatura src={s.docFoto} titulo={menor ? "Selfie do menor" : "Selfie"} onAbrir={setImagem} />
        {menor && <Miniatura src={s.responsavelDocFoto} titulo="Selfie do responsável" onAbrir={setImagem} />}
        {menor && s.autorizacaoResponsavelFoto && <Miniatura src={s.autorizacaoResponsavelFoto} titulo="Autorização assinada" onAbrir={setImagem} />}
      </div>

      <div style={{ color: C.textDim }} className="text-xs leading-relaxed flex flex-col gap-0.5">
        {s.cpf && <div>CPF: {s.cpf}</div>}
        {s.dataNascimento && (
          <div>
            Nascimento: {s.dataNascimento.split("-").reverse().join("/")} ({calcularIdade(s.dataNascimento)} anos)
          </div>
        )}
        {menor && (
          <div style={{ color: C.brass }}>
            Responsável: {s.responsavelNome || "—"}
            {s.responsavelDocTipo ? ` · ${s.responsavelDocTipo}` : ""}
            {s.responsavelDocNumero ? ` ${s.responsavelDocNumero}` : ""}
          </div>
        )}
        <div style={{ color: s.termosAceitos ? C.oliveBright : C.red }} className="flex items-center gap-2 flex-wrap">
          {s.termosAceitos ? `Termo aceito${quando ? ` em ${quando}` : ""}` : "Termo NÃO aceito"}
          <button type="button" onClick={() => setVerTermo(true)} style={{ color: C.brass }} className="underline underline-offset-2 flex items-center gap-1">
            <FileText size={12} />
            ler termo
          </button>
        </div>
        {s.termoLocalizacao && (
          <div>
            Local do aceite do termo:{" "}
            <a href={`https://www.google.com/maps?q=${s.termoLocalizacao.lat},${s.termoLocalizacao.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: C.oliveBright }} className="underline underline-offset-2">
              ver no mapa (±{s.termoLocalizacao.precisao} m)
            </a>
          </div>
        )}
        <div style={{ color: s.localizacaoAceita ? C.oliveBright : C.brass }}>
          {s.localizacaoAceita
            ? `Localização autorizada${dataHoraTermo(s, "localizacaoAceitaEm") ? ` em ${dataHoraTermo(s, "localizacaoAceitaEm")}` : ""}`
            : "Localização ainda NÃO autorizada (o pop-up aparece no próximo acesso)"}
        </div>
      </div>

      {faltando.length > 0 && (
        <div style={{ color: C.red }} className="text-xs">
          Faltando: {faltando.join("; ")}.
        </div>
      )}

      {onConferido && (
        <label style={{ color: C.text }} className="flex items-start gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={!!conferido}
            onChange={(e) => onConferido(e.target.checked)}
            disabled={faltando.length > 0}
            className="mt-0.5"
          />
          <span>
            Conferi a foto, o documento{menor ? " do responsável" : ""} e o termo aceito
          </span>
        </label>
      )}

      {imagem && <ImagemModal src={imagem.src} titulo={imagem.titulo} onClose={() => setImagem(null)} />}
      {verTermo && <TermoModal onClose={() => setVerTermo(false)} />}
    </div>
  );
}

// Janela "Motivo da recusa": o motivo é opcional; a pessoa recusada vê esse
// texto na próxima vez que entrar no site.
export function RecusaModal({ nome, onConfirm, onClose }) {
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  async function confirmar() {
    setBusy(true);
    try {
      await onConfirm(motivo);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal onClose={busy ? undefined : onClose}>
      <div className="flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-bold text-base">
          Recusar cadastro
        </div>
        <div style={{ color: C.textDim }} className="text-sm">
          {nome || "(sem nome)"}
        </div>
        <label className="flex flex-col gap-1.5">
          <span style={{ color: C.textDim }} className="text-xs">
            Motivo da recusa (opcional)
          </span>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={4}
            maxLength={500}
            autoFocus
            placeholder="Ex.: a foto do documento está ilegível."
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm resize-none outline-none"
          />
        </label>
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          A pessoa vai ver esse motivo quando entrar no site, com o pedido para procurar quem recusou.
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} disabled={busy} style={{ color: C.textFaint }} className="text-sm px-3">
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={busy}
            style={{ background: C.red, color: C.text }}
            className="rounded-md px-4 py-2 text-sm font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
            Recusar
          </button>
        </div>
      </div>
    </Modal>
  );
}

// Campo que aparece quando a equipe lança presença em data anterior a hoje.
export function JustificativaRetroativa({ value, onChange }) {
  return (
    <label style={{ background: C.bgRaised, borderColor: C.brass }} className="border rounded-md p-3 flex flex-col gap-1.5">
      <span style={{ color: C.brass }} className="text-xs font-semibold">
        Presença retroativa: escreva a justificativa
      </span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        maxLength={300}
        placeholder="Ex.: o aluno treinou, mas esqueceu de marcar presença no dia."
        style={{ background: C.bgPanel, borderColor: C.line, color: C.text }}
        className="border rounded-md px-3 py-2 text-sm resize-none outline-none"
      />
      <span style={{ color: C.textFaint }} className="text-xs">
        Obrigatória para marcar presença em data anterior a hoje. Fica gravada junto com a presença.
      </span>
    </label>
  );
}

// Linha pequena embaixo do nome quando a presença foi lançada como retroativa
// e/ou tem observação geral.
export function MarcaRetroativa({ registro }) {
  if (!registro?.retroativo && !registro?.observacao) return null;
  return (
    <>
      {registro.retroativo && (
        <div style={{ color: C.textFaint }} className="text-xs mt-0.5 break-words">
          Retroativa{registro.lancadoPorNome ? ` (por ${registro.lancadoPorNome})` : ""}: {registro.justificativa}
        </div>
      )}
      {registro.observacao && (
        <div style={{ color: C.brass }} className="text-xs mt-0.5 break-words">
          Obs.: {registro.observacao}
        </div>
      )}
    </>
  );
}

// Campo "Observação geral" da tela de presença da equipe: vai gravada em cada
// presença marcada enquanto estiver preenchida (ex.: "aula cancelada pela chuva").
export function ObservacaoGeral({ value, onChange }) {
  return (
    <label className="flex flex-col gap-1">
      <span style={{ color: C.textFaint }} className="text-xs font-medium">
        Observação geral (opcional)
      </span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        maxLength={300}
        placeholder="Ex.: aula cancelada por causa da chuva; presença dada para todos."
        style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
        className="border rounded-md px-3 py-2 text-sm resize-none outline-none"
      />
      <span style={{ color: C.textFaint }} className="text-xs">
        Fica gravada em cada presença marcada a partir de agora.
      </span>
    </label>
  );
}

// Caixinha "Selecionar todos" (fica acima da lista) e o botão "Confirmar presença
// de todos" (fica embaixo da lista, só aparece com a caixinha marcada).
// ---------- lista das telas de presença da equipe ----------
// Todos podem treinar em qualquer unidade/período: a lista mostra todo mundo
// (menos bloqueados), com quem é da unidade escolhida primeiro. "Somente alunos
// desta unidade" restringe à unidade (qualquer período); a busca filtra pelo nome.
// Quem já tem presença na aula aparece sempre (menos se a busca não bater).
const semAcento = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function listaPresenca({ students, unitId, presentesIds, periodoLista, busca }) {
  const termo = semAcento(busca).trim();
  return students
    .filter((s) => {
      const presente = presentesIds.has(s.id);
      if (presente) return !termo || semAcento(s.name).includes(termo);
      if (s.status === "bloqueado") return false;
      // sem busca: só quem é desta unidade; com busca: qualquer unidade (aluno visitante)
      if (!termo && s.unitId !== unitId) return false;
      if (termo && !semAcento(s.name).includes(termo)) return false;
      if (periodoLista && s.periodo !== periodoLista) return false;
      return true;
    })
    .sort((a, b) => {
      const da = a.unitId === unitId ? 0 : 1;
      const dbb = b.unitId === unitId ? 0 : 1;
      return da - dbb || (a.name || "").localeCompare(b.name || "", "pt-BR");
    });
}

export function FiltroLista({ periodoLista, onPeriodoLista, periodos, busca, onBusca }) {
  return (
    <>
      <div>
        <FieldLabel>Mostrar alunos do período</FieldLabel>
        <Select value={periodoLista} onChange={onPeriodoLista} placeholder="Todos os períodos" options={periodos.map((p) => ({ value: p, label: p }))} />
      </div>
      <div style={{ borderColor: C.line, background: C.bg }} className="flex items-center gap-2 border rounded-md px-3 py-2">
        <Search size={15} color={C.textFaint} />
        <input
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          placeholder="Buscar pelo nome"
          style={{ color: C.text, background: "transparent" }}
          className="flex-1 text-sm outline-none min-w-0"
        />
        {busca && (
          <button onClick={() => onBusca("")} aria-label="Limpar busca">
            <X size={15} color={C.textFaint} />
          </button>
        )}
      </div>
      <div style={{ color: C.textFaint }} className="text-xs -mt-1">
        A lista mostra os alunos desta unidade. Aluno de outra unidade que veio treinar: busque pelo nome.
      </div>
    </>
  );
}

// etiqueta ao lado do nome: outra unidade → "(Unidade · período)"; mesma unidade
// e outro período → "(cadastro: noite)"
export function TagCadastro({ pessoa, unitId, periodo, units }) {
  let texto = "";
  if (pessoa.unitId !== unitId) {
    const nome = units.find((u) => u.id === pessoa.unitId)?.name || "sem unidade";
    texto = pessoa.periodo ? `${nome} · ${pessoa.periodo.toLowerCase()}` : nome;
  } else if (pessoa.periodo && pessoa.periodo !== periodo) {
    texto = `cadastro: ${pessoa.periodo.toLowerCase()}`;
  }
  if (!texto) return null;
  return (
    <span style={{ color: C.textFaint }} className="text-xs ml-2">
      ({texto})
    </span>
  );
}

export function SelecionarTodos({ marcado, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm cursor-pointer select-none" style={{ color: C.text }}>
      <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4" style={{ accentColor: C.olive }} />
      Selecionar todos
    </label>
  );
}

export function ConfirmarTodos({ mostrarBotao = true, faltam, onConfirmar, busy, bloqueado, motivoBloqueio, resultado }) {
  return (
    <div className="flex flex-col gap-2 mt-3">
      {mostrarBotao && (
      <button
        onClick={onConfirmar}
        disabled={busy || bloqueado || faltam === 0}
        style={{ background: C.olive, color: C.text }}
        className="rounded-md py-3 text-sm font-semibold disabled:opacity-50 w-full"
      >
        {busy ? "Confirmando..." : faltam === 0 ? "Todos já estão com presença" : `Confirmar presença de todos (${faltam})`}
      </button>
      )}
      {mostrarBotao && bloqueado && motivoBloqueio && (
        <div style={{ color: C.brass }} className="text-xs">
          {motivoBloqueio}
        </div>
      )}
      {resultado && (
        <div style={{ color: C.oliveBright }} className="text-xs leading-relaxed">
          {resultado}
        </div>
      )}
    </div>
  );
}
