import { useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { Plus, Trash2 } from "lucide-react";
import { db } from "./firebase";
import { C, PERIODS } from "./theme";
import { DIAS_CURTOS, horariosDaUnidade, validarHorarios, horariosParaSalvar } from "./grade";
import { Select, Modal } from "./ui";

export const HORARIO_VAZIO = { dias: [], periodo: "", inicio: "", fim: "" };

// Lista de horários de aula de uma unidade: período, dias da semana e das __ às __.
export function HorariosEditor({ value, onChange }) {
  const lista = value || [];
  const mudar = (i, campo, v) => onChange(lista.map((h, j) => (j === i ? { ...h, [campo]: v } : h)));
  const alternarDia = (i, d) => {
    const dias = lista[i].dias.includes(d) ? lista[i].dias.filter((x) => x !== d) : [...lista[i].dias, d];
    mudar(i, "dias", dias);
  };
  const campoHora = { background: C.bgRaised, borderColor: C.line, color: C.text, colorScheme: "dark", height: "38px" };

  return (
    <div className="flex flex-col gap-2">
      {lista.map((h, i) => (
        <div key={i} style={{ background: C.bgRaised, borderColor: C.line }} className="border rounded-md p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div style={{ color: C.textDim }} className="text-xs font-semibold">
              Horário {i + 1}
            </div>
            <button
              type="button"
              onClick={() => onChange(lista.filter((_, j) => j !== i))}
              style={{ color: C.textFaint }}
              className="text-xs flex items-center gap-1"
              aria-label={`Remover horário ${i + 1}`}
            >
              <Trash2 size={13} /> Remover
            </button>
          </div>
          <Select value={h.periodo} onChange={(v) => mudar(i, "periodo", v)} placeholder="Período" options={PERIODS.map((p) => ({ value: p, label: p }))} />
          <div className="flex flex-wrap gap-1">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = h.dias.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => alternarDia(i, d)}
                  style={{ background: on ? C.olive : C.bgPanel, borderColor: on ? C.olive : C.line, color: on ? C.text : C.textDim }}
                  className="border rounded-md px-2 py-1 text-xs font-medium"
                >
                  {DIAS_CURTOS[d]}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 text-xs" style={{ color: C.textDim }}>
            das
            <input type="time" value={h.inicio} onChange={(e) => mudar(i, "inicio", e.target.value)} style={campoHora} className="border rounded-md px-2 text-sm outline-none flex-1 min-w-0" />
            às
            <input type="time" value={h.fim} onChange={(e) => mudar(i, "fim", e.target.value)} style={campoHora} className="border rounded-md px-2 text-sm outline-none flex-1 min-w-0" />
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...lista, { ...HORARIO_VAZIO }])}
        style={{ borderColor: C.line, color: C.textDim }}
        className="border border-dashed rounded-md py-2 text-xs font-medium flex items-center justify-center gap-1"
      >
        <Plus size={13} /> {lista.length ? "Adicionar outro horário" : "Adicionar horário de aula"}
      </button>
    </div>
  );
}

// Janela do admin para trocar os horários de uma unidade já cadastrada.
export function HorariosModal({ unidade, onClose }) {
  const [horarios, setHorarios] = useState(() => horariosDaUnidade(unidade.name).map((h) => ({ ...h, dias: [...h.dias] })));
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const problema = validarHorarios(horarios);

  async function salvar() {
    if (problema || busy) return;
    setBusy(true);
    setErro("");
    try {
      await updateDoc(doc(db, "units", unidade.id), { horarios: horariosParaSalvar(horarios) });
      onClose();
    } catch (e) {
      console.error(e);
      setErro("Não consegui salvar. (" + (e.code || e.message || e) + ")");
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="flex flex-col gap-3 max-h-[80vh] overflow-y-auto">
        <div style={{ color: C.text }} className="font-semibold">
          Horários de aula — {unidade.name}
        </div>
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          O aluno só marca a própria presença depois do horário de término; em dia ou período sem aula aqui, a presença dele fica
          bloqueada.
        </div>
        <HorariosEditor value={horarios} onChange={setHorarios} />
        {problema && horarios.length > 0 && (
          <div style={{ color: C.brass }} className="text-xs">
            {problema}
          </div>
        )}
        {erro && (
          <div style={{ color: C.red }} className="text-xs">
            {erro}
          </div>
        )}
        <button onClick={salvar} disabled={!!problema || busy} style={{ background: C.olive, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? "Salvando..." : "Salvar horários"}
        </button>
        <button onClick={onClose} style={{ color: C.textFaint }} className="text-xs underline underline-offset-2">
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
