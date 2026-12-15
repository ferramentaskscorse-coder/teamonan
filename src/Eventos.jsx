import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, addDoc, deleteDoc, doc, setDoc, query, where, serverTimestamp } from "firebase/firestore";
import { Camera, Check, Loader2, MapPin, Image as ImageIcon, Trash2, Ticket, ChevronDown, ChevronUp, AlertTriangle } from "lucide-react";
import { db, auth } from "./firebase";
import { C, fmtDate, todayISO, somarDias, compressPhoto, pegarLocalizacao, carimbarFoto, dataHoraBrasilia, linkMapa, FUSO } from "./theme";
import { Select, FieldLabel, Modal } from "./ui";
import { NOME_MESTRE } from "./data";

// Eventos da equipe (seminário, graduação, aulão...): desde 15/12/2026.
// - eventos/{id}: { nome, data "AAAA-MM-DD", unitId ("" = outro local), localOutro,
//   criadoPorTipo/Nome/Uid, criadoEm }. Admin e professor (equipe) cadastram.
// - eventoPresencas/{eventoId}_{studentId}: { eventoId, studentId, studentUid,
//   photoUrl, fotoOrigem, localizacao, confirmedAt }. O id fixo garante 1 presença
//   por pessoa por evento. O aluno marca do dia do evento até 7 dias depois, com
//   foto e localização (como na aula). NÃO conta para faltas nem frequência.

export const PRAZO_EVENTO_DIAS = 7;

export function eventoAberto(ev, hoje = todayISO()) {
  return !!ev?.data && hoje >= ev.data && hoje <= somarDias(ev.data, PRAZO_EVENTO_DIAS);
}

export function localDoEvento(ev, units) {
  if (!ev) return "—";
  if (ev.unitId) return units.find((u) => u.id === ev.unitId)?.name || "—";
  return ev.localOutro || "Outro local";
}

const ordenarEventos = (lista) => [...lista].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (a.nome || "").localeCompare(b.nome || "", "pt-BR")));

// Eventos + presenças em eventos (equipe vê todas; aluno só as próprias).
export function useEventos(uid, isStaff) {
  const [eventos, setEventos] = useState([]);
  const [presencas, setPresencas] = useState([]);
  useEffect(() => {
    if (!uid) return;
    const map = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const onErr = (n) => (e) => console.error(`Falha ao sincronizar ${n}`, e);
    const q = isStaff ? collection(db, "eventoPresencas") : query(collection(db, "eventoPresencas"), where("studentUid", "==", uid));
    const unsubs = [
      onSnapshot(collection(db, "eventos"), (s) => setEventos(ordenarEventos(map(s))), onErr("eventos")),
      onSnapshot(q, (s) => setPresencas(map(s)), onErr("eventoPresencas")),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid, isStaff]);
  return { eventos, presencas };
}

// ---------------------------------------------------------------------------
// Aluno/professor: marcar a própria presença num evento
// ---------------------------------------------------------------------------
export function EventoCheckInCard({ me, units, eventos, presencas, precisaAutorizarLocal = false, onPedirAutorizacao }) {
  const hoje = todayISO();
  const abertos = eventos.filter((ev) => eventoAberto(ev, hoje));
  const [eventoId, setEventoId] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [fotoOrigem, setFotoOrigem] = useState("");
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [popup, setPopup] = useState(null);
  const [done, setDone] = useState(false);

  // um só evento aberto: já vem escolhido
  useEffect(() => {
    if (!eventoId && abertos.length === 1) setEventoId(abertos[0].id);
  }, [abertos.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const evento = eventos.find((e) => e.id === eventoId) || null;
  const jaMarcada = presencas.find((p) => p.eventoId === eventoId && p.studentId === me.id) || null;
  const ready = evento && eventoAberto(evento, hoje) && photoDataUrl && !jaMarcada;

  async function handlePhoto(e, origem) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDone(false);
    setCompressing(true);
    try {
      setPhotoDataUrl(await compressPhoto(file));
      setFotoOrigem(origem);
    } catch (err) {
      setPopup({ erro: true });
    }
    setCompressing(false);
  }

  async function confirmar() {
    if (!ready || busy) return;
    if (precisaAutorizarLocal) {
      onPedirAutorizacao?.();
      return;
    }
    setBusy(true);
    setEtapa("Pegando sua localização...");
    let localizacao;
    try {
      localizacao = await pegarLocalizacao();
    } catch (err) {
      setEtapa("");
      setBusy(false);
      setPopup({ semLocalizacao: err?.code === 1 ? "negada" : "falhou" });
      return;
    }
    setEtapa("Preparando a foto...");
    let foto = photoDataUrl;
    try {
      foto = await carimbarFoto(photoDataUrl, [
        `${dataHoraBrasilia()} · Evento: ${evento.nome}`,
        `${fmtDate(evento.data)} · ${localDoEvento(evento, units)} · ${fotoOrigem === "galeria" ? "foto da galeria" : "foto tirada na hora"}`,
        `Local: ${localizacao.lat}, ${localizacao.lng} (±${localizacao.precisao} m)`,
      ]);
    } catch (err) {
      foto = photoDataUrl;
    }
    setEtapa("Enviando...");
    try {
      await setDoc(doc(db, "eventoPresencas", `${evento.id}_${me.id}`), {
        eventoId: evento.id,
        studentId: me.id,
        studentUid: me.uid || auth.currentUser.uid,
        photoUrl: foto,
        fotoOrigem: fotoOrigem || "galeria",
        localizacao,
        confirmedAt: serverTimestamp(),
      });
      setDone(true);
      setPhotoDataUrl(null);
      setFotoOrigem("");
    } catch (err) {
      setPopup({ erro: true });
    }
    setEtapa("");
    setBusy(false);
  }

  const minhas = presencas
    .filter((p) => p.studentId === me.id)
    .map((p) => ({ ...p, evento: eventos.find((e) => e.id === p.eventoId) }))
    .filter((p) => p.evento)
    .sort((a, b) => (a.evento.data < b.evento.data ? 1 : -1));

  return (
    <>
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm flex items-center gap-2">
          <Ticket size={16} color={C.red} />
          Marcar presença em evento
        </div>
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          Participou de um evento da equipe (seminário, graduação, aulão...)? Escolha o evento e marque sua presença. Dá para marcar do
          dia do evento até {PRAZO_EVENTO_DIAS} dias depois. Presença em evento não conta como aula (não muda suas faltas).
        </div>

        {abertos.length === 0 ? (
          <div style={{ background: C.bgRaised, color: C.textDim }} className="rounded-md p-3 text-sm">
            Nenhum evento aberto para marcar presença agora.
          </div>
        ) : (
          <>
            <div>
              <FieldLabel>Evento</FieldLabel>
              <Select
                value={eventoId}
                onChange={(v) => {
                  setEventoId(v);
                  setDone(false);
                }}
                placeholder="Escolha o evento"
                options={abertos.map((ev) => ({ value: ev.id, label: `${ev.nome} · ${fmtDate(ev.data)} · ${localDoEvento(ev, units)}` }))}
              />
            </div>
            {evento && (
              <div style={{ color: C.textDim }} className="text-xs">
                Local: <b>{localDoEvento(evento, units)}</b> · Data: <b>{fmtDate(evento.data)}</b>
              </div>
            )}

            {jaMarcada ? (
              <div style={{ background: C.bgRaised, color: C.oliveBright }} className="rounded-md p-3 text-sm flex items-center gap-2">
                <Check size={16} />
                <span>
                  <b>Presença no evento já confirmada.</b>
                </span>
              </div>
            ) : (
              evento && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label
                      style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
                      className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {compressing ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                      {compressing ? "Preparando foto..." : photoDataUrl && fotoOrigem === "camera" ? "Tirar outra foto" : "Tirar foto agora"}
                      <input type="file" accept="image/*" capture="user" onChange={(e) => handlePhoto(e, "camera")} className="hidden" disabled={compressing} />
                    </label>
                    <label
                      style={{ background: C.bgRaised, borderColor: C.line, color: C.textDim }}
                      className="border rounded-md px-3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ImageIcon size={16} />
                      {photoDataUrl && fotoOrigem === "galeria" ? "Escolher outra foto" : "Usar foto do evento"}
                      <input type="file" accept="image/*" onChange={(e) => handlePhoto(e, "galeria")} className="hidden" disabled={compressing} />
                    </label>
                  </div>
                  <div style={{ color: C.textFaint }} className="text-xs -mt-1 flex items-start gap-1.5">
                    <MapPin size={12} className="shrink-0 mt-0.5" />
                    <span>Ao confirmar, o app pega sua localização (permita quando o celular perguntar). Data, hora e local ficam carimbados na foto.</span>
                  </div>
                  {photoDataUrl && <img src={photoDataUrl} alt="Prévia da foto" className="rounded-md w-full max-h-48 object-cover" />}
                  <button
                    onClick={confirmar}
                    disabled={!ready || busy}
                    style={{ background: C.red, color: C.text }}
                    className="rounded-md py-2.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                    {busy && etapa ? etapa : "Confirmar presença no evento"}
                  </button>
                </>
              )
            )}
            {done && (
              <div style={{ color: C.oliveBright }} className="text-sm flex items-center gap-2">
                <Check size={16} />
                Presença no evento confirmada!
              </div>
            )}
          </>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-2">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Meus eventos ({minhas.length})
        </div>
        {minhas.length === 0 ? (
          <div style={{ color: C.textFaint }} className="text-xs">
            Você ainda não marcou presença em nenhum evento.
          </div>
        ) : (
          minhas.map((p) => (
            <div key={p.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 py-2 text-sm">
              <div style={{ color: C.text }}>{p.evento.nome}</div>
              <div style={{ color: C.textFaint }} className="text-xs">
                {fmtDate(p.evento.data)} · {localDoEvento(p.evento, units)}
              </div>
            </div>
          ))
        )}
      </div>

      {popup && (
        <Modal onClose={() => setPopup(null)}>
          <div className="flex flex-col items-center text-center gap-3 p-2">
            <AlertTriangle size={22} color={C.red} />
            {popup.semLocalizacao ? (
              <>
                <div style={{ color: C.text }} className="font-semibold">
                  {popup.semLocalizacao === "negada" ? "Ative a localização para marcar presença" : "Não consegui pegar sua localização"}
                </div>
                <div style={{ color: C.textDim }} className="text-sm leading-relaxed text-left">
                  {popup.semLocalizacao === "negada" ? (
                    <>
                      A presença só é marcada com a localização. Para liberar:
                      <br />• <b>Android (Chrome):</b> toque no cadeado ao lado do endereço do site → Permissões → Localização → Permitir.
                      <br />• <b>iPhone:</b> Ajustes → Privacidade → Serviços de Localização (ligado) → Safari (ou Chrome) → "Ao Usar o App".
                    </>
                  ) : (
                    <>Confira se a localização (GPS) do celular está ligada e tente de novo.</>
                  )}
                </div>
              </>
            ) : (
              <div style={{ color: C.textDim }} className="text-sm">
                Não consegui enviar sua presença agora. Tente de novo.
              </div>
            )}
            <button onClick={() => setPopup(null)} style={{ background: C.red, color: C.text }} className="mt-1 rounded-md px-4 py-2 text-sm font-semibold w-full">
              Entendi
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Equipe (admin e professor): cadastrar eventos e ver quem participou
// ---------------------------------------------------------------------------
export function EventosEquipe({ units, students, eventos, presencas, criadoPorTipo, criadoPorNome, podeApagarPresenca = false }) {
  const [nome, setNome] = useState("");
  const [data, setData] = useState(todayISO());
  const [local, setLocal] = useState("");
  const [localOutro, setLocalOutro] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [aberto, setAberto] = useState(null);
  const [fotoAberta, setFotoAberta] = useState(null);

  const pronto = nome.trim() && data && local && (local !== "outro" || localOutro.trim());

  async function criar() {
    if (!pronto || busy) return;
    setBusy(true);
    setMsg("");
    try {
      await addDoc(collection(db, "eventos"), {
        nome: nome.trim(),
        data,
        unitId: local === "outro" ? "" : local,
        localOutro: local === "outro" ? localOutro.trim() : "",
        criadoPorTipo,
        criadoPorNome: criadoPorNome || "",
        criadoPorUid: auth.currentUser?.uid || null,
        criadoEm: serverTimestamp(),
      });
      setMsg(`Evento "${nome.trim()}" cadastrado.`);
      setNome("");
      setLocal("");
      setLocalOutro("");
    } catch (err) {
      setMsg("Não consegui cadastrar o evento. Tente de novo.");
    }
    setBusy(false);
  }

  const porEvento = useMemo(() => {
    const m = {};
    for (const p of presencas) (m[p.eventoId] = m[p.eventoId] || []).push(p);
    return m;
  }, [presencas]);

  async function apagarEvento(ev) {
    if ((porEvento[ev.id] || []).length > 0) return;
    if (!window.confirm(`Apagar o evento "${ev.nome}"?`)) return;
    await deleteDoc(doc(db, "eventos", ev.id)).catch(() => alert("Não consegui apagar o evento."));
  }

  async function apagarPresenca(p, nomePessoa) {
    if (!window.confirm(`Remover a presença de ${nomePessoa} neste evento?`)) return;
    await deleteDoc(doc(db, "eventoPresencas", p.id)).catch(() => alert("Não consegui remover a presença."));
  }

  const nomeDe = (id) => students.find((s) => s.id === id)?.name || "(cadastro removido)";
  const hora = (p) =>
    p.confirmedAt?.toDate ? p.confirmedAt.toDate().toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <>
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-3">
        <div style={{ color: C.text }} className="font-semibold text-sm flex items-center gap-2">
          <Ticket size={16} color={C.red} />
          Cadastrar evento
        </div>
        <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
          Depois de cadastrado, os alunos marcam presença na aba Eventos do dia do evento até {PRAZO_EVENTO_DIAS} dias depois.
        </div>
        <div>
          <FieldLabel>Nome do evento</FieldLabel>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Seminário de fim de ano"
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div style={{ minWidth: 0 }}>
            <FieldLabel>Data</FieldLabel>
            <input
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              style={{ background: C.bgRaised, borderColor: C.line, color: C.text, height: "42px", width: "100%", minWidth: 0, boxSizing: "border-box" }}
              className="border rounded-md px-3 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <FieldLabel>Local</FieldLabel>
            <Select
              value={local}
              onChange={setLocal}
              placeholder="Escolha o local"
              options={[...units.map((u) => ({ value: u.id, label: u.name })), { value: "outro", label: "Outro local" }]}
            />
          </div>
        </div>
        {local === "outro" && (
          <input
            value={localOutro}
            onChange={(e) => setLocalOutro(e.target.value)}
            placeholder="Qual local? Ex.: Ginásio Municipal"
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className="border rounded-md px-3 py-2 text-sm outline-none w-full"
          />
        )}
        <button
          onClick={criar}
          disabled={!pronto || busy}
          style={{ background: C.red, color: C.text }}
          className="rounded-md py-2.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Cadastrar evento
        </button>
        {msg && (
          <div style={{ color: C.oliveBright }} className="text-xs">
            {msg}
          </div>
        )}
      </div>

      <div style={{ background: C.bgPanel, borderColor: C.line }} className="border rounded-md p-4 flex flex-col gap-2">
        <div style={{ color: C.text }} className="font-semibold text-sm">
          Eventos cadastrados ({eventos.length})
        </div>
        {eventos.length === 0 && (
          <div style={{ color: C.textFaint }} className="text-xs">
            Nenhum evento cadastrado ainda.
          </div>
        )}
        {eventos.map((ev) => {
          const lista = (porEvento[ev.id] || []).slice().sort((a, b) => nomeDe(a.studentId).localeCompare(nomeDe(b.studentId), "pt-BR"));
          const expandido = aberto === ev.id;
          return (
            <div key={ev.id} style={{ borderColor: C.lineSoft }} className="border-b last:border-0 py-2">
              <div className="flex items-start justify-between gap-2">
                <button onClick={() => setAberto(expandido ? null : ev.id)} className="text-left flex-1 min-w-0">
                  <div style={{ color: C.text }} className="text-sm font-medium flex items-center gap-1.5">
                    {expandido ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    {ev.nome}
                  </div>
                  <div style={{ color: C.textFaint }} className="text-xs">
                    {fmtDate(ev.data)} · {localDoEvento(ev, units)} · {lista.length} presença(s)
                    {eventoAberto(ev) ? " · aberto para marcar" : ""}
                    {ev.criadoPorNome ? ` · criado por ${ev.criadoPorNome}` : ""}
                  </div>
                </button>
                {lista.length === 0 && (
                  <button onClick={() => apagarEvento(ev)} aria-label={`Apagar evento ${ev.nome}`} style={{ color: C.textFaint }} className="p-1">
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
              {expandido && (
                <div className="mt-2 flex flex-col gap-1.5 pl-5">
                  {lista.length === 0 && (
                    <div style={{ color: C.textFaint }} className="text-xs">
                      Ninguém marcou presença ainda.
                    </div>
                  )}
                  {lista.map((p) => (
                    <div key={p.id} className="flex items-center gap-2 text-xs">
                      {p.photoUrl ? (
                        <button onClick={() => setFotoAberta(p)} className="shrink-0">
                          <img src={p.photoUrl} alt="" className="w-10 h-10 rounded object-cover" />
                        </button>
                      ) : (
                        <div style={{ background: C.bgRaised }} className="w-10 h-10 rounded shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div style={{ color: C.text }} className="truncate">
                          {nomeDe(p.studentId)}
                        </div>
                        <div style={{ color: C.textFaint }}>
                          {hora(p)}
                          {p.fotoOrigem === "galeria" ? " · foto da galeria" : p.fotoOrigem === "camera" ? " · foto na hora" : ""}
                          {p.localizacao && (
                            <>
                              {" · "}
                              <a href={linkMapa(p.localizacao)} target="_blank" rel="noopener noreferrer" style={{ color: C.oliveBright }} className="underline underline-offset-2">
                                ver no mapa (±{p.localizacao.precisao} m)
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                      {podeApagarPresenca && (
                        <button onClick={() => apagarPresenca(p, nomeDe(p.studentId))} aria-label="Remover presença" style={{ color: C.textFaint }} className="p-1 shrink-0">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {fotoAberta && (
        <div onClick={() => setFotoAberta(null)} style={{ background: "rgba(0,0,0,0.9)" }} className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-4 gap-2">
          <img src={fotoAberta.photoUrl} alt="Foto ampliada" className="max-w-full max-h-[85vh] rounded-md object-contain" />
          <div style={{ color: C.text }} className="text-sm">
            {nomeDe(fotoAberta.studentId)}
          </div>
          <div style={{ color: C.textFaint }} className="text-xs">
            Toque para fechar
          </div>
        </div>
      )}
    </>
  );
}

// Página "Eventos" do admin
export function EventosAdmin({ units, students }) {
  const { eventos, presencas } = useEventos(auth.currentUser?.uid, true);
  return (
    <div className="flex flex-col gap-4 max-w-2xl">
      <EventosEquipe
        units={units}
        students={students}
        eventos={eventos}
        presencas={presencas}
        criadoPorTipo="admin"
        criadoPorNome={NOME_MESTRE}
        podeApagarPresenca
      />
    </div>
  );
}
