import { useState, useEffect } from "react";
import { collection, onSnapshot, serverTimestamp } from "firebase/firestore";
import { signUpAluno, loginAluno, setCpfIndex, requestPasswordReset, cpfToEmail, getCpfIndexEntry, claimExistingStudent, pedirEmailRecuperacao, db } from "../firebase";
import { registrarUnidades } from "../grade";
import { createStudent } from "../data";
import { C, PERIODS, GRAUS, tipoFromGrau, ehMenorDeIdade, localizarCadastro, msgErroLocalizacaoCadastro } from "../theme";
import { Select, FieldLabel, TermoAceite, FotoCampo, BlocoResponsavel, validarResponsavel } from "../ui";
import logo from "../assets/logo.jpg";

function normalizeCpf(cpf) {
  return (cpf || "").replace(/\D/g, "");
}

export default function AlunoAuth({ onBack }) {
  const [mode, setMode] = useState("login"); // "login" | "signup" | "forgot"
  const [units, setUnits] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  // unidades são públicas para leitura, então já carregam mesmo sem login
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "units"), (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      registrarUnidades(lista);
      setUnits(lista);
    });
    return unsub;
  }, []);

  function switchMode(m) {
    setMode(m);
    setError("");
    setInfo("");
  }

  // -------- login --------
  const [loginCpf, setLoginCpf] = useState("");
  const [loginSenha, setLoginSenha] = useState("");

  async function handleLogin(e) {
    e.preventDefault();
    if (!loginCpf.trim()) return;
    setBusy(true);
    setError("");
    try {
      const entry = await getCpfIndexEntry(loginCpf);
      if (entry && !entry.authEmail) {
        // tem cadastro (feito pela equipe), mas ninguém criou login ainda —
        // isso vale mesmo que a pessoa não tenha digitado nada em "senha"
        // (ela não teria mesmo, já que ainda não existe uma).
        setClaimStudentId(entry.studentId);
        setClaimCpf(loginCpf);
        setMode("concluir");
        setBusy(false);
        return;
      }
      if (!loginSenha) {
        if (!entry) {
          // sem índice E sem senha digitada — provavelmente alguém que
          // nunca se cadastrou mesmo (índice antigo/incompleto é raro
          // o bastante pra não valer a pena arriscar aqui).
          setError('Cadastro não encontrado para esse CPF. Use a aba "Criar cadastro".');
        } else {
          setError("Digite sua senha.");
        }
        setBusy(false);
        return;
      }
      // com senha digitada, sempre tenta de verdade — loginAluno cai pro
      // e-mail sintético mesmo sem índice, cobrindo contas antigas/legadas.
      await loginAluno(loginCpf, loginSenha);
    } catch (err) {
      setError("CPF ou senha incorretos.");
    }
    setBusy(false);
  }

  // -------- concluir cadastro (cpf já existe, sem login ainda) --------
  const [claimStudentId, setClaimStudentId] = useState(null);
  const [claimCpf, setClaimCpf] = useState("");
  const [claimDataNascimento, setClaimDataNascimento] = useState("");
  const [claimSenha, setClaimSenha] = useState("");
  const [claimConfirmSenha, setClaimConfirmSenha] = useState("");
  const [claimEmail, setClaimEmail] = useState("");
  const [claimAceite, setClaimAceite] = useState(false);
  const [claimDocFoto, setClaimDocFoto] = useState(null);
  const claimMenor = ehMenorDeIdade(claimDataNascimento);

  const claimCompleto =
    !!claimDataNascimento && !!claimDocFoto && claimSenha.length >= 6 && claimSenha === claimConfirmSenha && claimAceite;

  async function handleClaim(e) {
    e.preventDefault();
    setError("");
    if (!claimDataNascimento) {
      setError("Preencha a data de nascimento.");
      return;
    }
    // Diferente do autocadastro do zero: aqui o cadastro já existe, feito
    // por um professor/admin — se for menor, a autorização do responsável
    // (com foto) já foi coletada na hora desse cadastro. Por isso não
    // bloqueia por idade aqui, só no "Criar cadastro" (onde ninguém colheu
    // autorização nenhuma).
    if (!claimDocFoto) {
      setError("Tire uma selfie (foto do seu rosto).");
      return;
    }
    if (claimSenha.length < 6) {
      setError("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (claimSenha !== claimConfirmSenha) {
      setError("As senhas não conferem.");
      return;
    }
    if (!claimAceite) {
      setError("Você precisa aceitar o termo para continuar.");
      return;
    }
    setBusy(true);
    let localCadastro;
    try {
      localCadastro = await localizarCadastro([claimDocFoto]);
    } catch (err) {
      setError(msgErroLocalizacaoCadastro(err));
      setBusy(false);
      return;
    }
    try {
      await claimExistingStudent(claimStudentId, claimCpf, claimSenha, claimEmail.trim() || null, claimDataNascimento, localCadastro.fotos[0], localCadastro.loc);
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        setError('Esse CPF ainda tem um login antigo. Tente "Entrar" com a sua senha; se não lembrar, peça para a equipe apagar o login antigo e tente de novo.');
      } else if (err.code === "permission-denied" || /permission/i.test(err.message || "")) {
        setError("Não foi possível concluir: confira se a data de nascimento é a mesma informada no seu pré-cadastro.");
      } else {
        setError("Não consegui concluir o cadastro. Tente de novo.");
      }
    }
    setBusy(false);
  }

  // -------- esqueci minha senha --------
  const [forgotCpf, setForgotCpf] = useState("");

  async function handleForgot(e) {
    e.preventDefault();
    if (!forgotCpf.trim()) return;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const entry = await getCpfIndexEntry(forgotCpf);
      if (entry && !entry.authEmail) {
        setClaimStudentId(entry.studentId);
        setClaimCpf(forgotCpf);
        setMode("concluir");
        setBusy(false);
        return;
      }
      const result = await requestPasswordReset(forgotCpf);
      if (!result.hasRealEmail) {
        setError("Esse cadastro não tem e-mail de recuperação salvo. Peça para a equipe te ajudar a trocar a senha.");
      } else if (result.pendente) {
        setInfo(
          "Se você já confirmou o seu e-mail de recuperação (pelo link que enviamos no cadastro), o link para trocar a senha chega nele. Se não confirmou, peça ajuda à equipe."
        );
      } else {
        setInfo("Enviamos um link de recuperação para o e-mail cadastrado.");
      }
    } catch (err) {
      setError("Não consegui processar agora. Tente de novo.");
    }
    setBusy(false);
  }

  // -------- cadastro --------
  const [name, setName] = useState("");
  const [signupCpf, setSignupCpf] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [grau, setGrau] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmSenha, setConfirmSenha] = useState("");
  const [unitId, setUnitId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [signupAceite, setSignupAceite] = useState(false);
  const [docFoto, setDocFoto] = useState(null);
  const [respForm, setRespForm] = useState({ responsavelNome: "", responsavelDocTipo: "", responsavelDocNumero: "" });
  const [respDocFoto, setRespDocFoto] = useState(null);
  const [autorizacaoFoto, setAutorizacaoFoto] = useState(null);
  const isProfessor = tipoFromGrau(grau) === "professor";
  const menorDeIdade = ehMenorDeIdade(dataNascimento);

  const signupCompleto =
    !!name.trim() &&
    !!signupCpf.trim() &&
    !!dataNascimento &&
    (isProfessor || (!!unitId && !!periodo)) &&
    senha.length >= 6 &&
    senha === confirmSenha &&
    !!docFoto &&
    (!menorDeIdade || !validarResponsavel(respForm, respDocFoto, autorizacaoFoto)) &&
    signupAceite;

  async function handleSignup(e) {
    e.preventDefault();
    setError("");
    if (!name.trim() || !signupCpf.trim()) {
      setError("Preencha nome e CPF.");
      return;
    }
    if (!dataNascimento) {
      setError("Preencha a data de nascimento.");
      return;
    }
    if (!isProfessor && (!unitId || !periodo)) {
      setError("Para aluno, unidade e período são obrigatórios.");
      return;
    }
    if (senha.length < 6) {
      setError("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (senha !== confirmSenha) {
      setError("As senhas não conferem.");
      return;
    }
    if (menorDeIdade) {
      const msg = validarResponsavel(respForm, respDocFoto, autorizacaoFoto);
      if (msg) {
        setError(msg);
        return;
      }
    }
    if (!docFoto) {
      setError("Tire uma selfie (foto do seu rosto).");
      return;
    }
    if (!signupAceite) {
      setError("Você precisa aceitar o termo para continuar.");
      return;
    }

    setBusy(true);
    // data, hora e localização do aceite do termo (localização obrigatória)
    let localCadastro;
    try {
      localCadastro = await localizarCadastro([docFoto, menorDeIdade ? respDocFoto : null]);
    } catch (err) {
      setError(msgErroLocalizacaoCadastro(err));
      setBusy(false);
      return;
    }
    try {
      // Antes de criar qualquer conta: esse CPF já existe no sistema?
      const entry = await getCpfIndexEntry(signupCpf);
      if (entry?.authEmail) {
        setError('Esse CPF já tem cadastro. Use a opção "Entrar".');
        setBusy(false);
        return;
      }
      if (entry?.studentId) {
        // pré-cadastro feito pela equipe: o caminho certo é "Concluir cadastro"
        setClaimStudentId(entry.studentId);
        setClaimCpf(signupCpf);
        setClaimDataNascimento(dataNascimento);
        setMode("concluir");
        setInfo("Esse CPF já tem um pré-cadastro feito pela equipe. Conclua por aqui.");
        setBusy(false);
        return;
      }

      const cred = await signUpAluno(signupCpf, senha);
      const uid = cred.user.uid;

      // o e-mail de recuperação só passa a valer depois que a pessoa clica no
      // link de confirmação (pedido logo depois de salvar o índice, abaixo)
      const authEmail = cpfToEmail(signupCpf);

      // Autocadastro novo: fica pendente até um professor ou administrador aprovar.
      await createStudent({
        name: name.trim(),
        cpf: signupCpf.trim(),
        dataNascimento,
        tipo: tipoFromGrau(grau),
        unitId: unitId || "",
        periodo: periodo || "",
        grau: grau || "",
        uid,
        status: "pendente",
        docFoto: localCadastro.fotos[0],
        ...(menorDeIdade
          ? {
              responsavelNome: respForm.responsavelNome.trim(),
              responsavelDocTipo: respForm.responsavelDocTipo,
              responsavelDocNumero: respForm.responsavelDocNumero.trim(),
              responsavelDocFoto: localCadastro.fotos[1],
              autorizacaoResponsavelFoto: autorizacaoFoto || null,
            }
          : {}),
        termosAceitos: true,
        termosAceitosEm: serverTimestamp(),
        // o termo inclui a cláusula 8 (localização na marcação de presença)
        localizacaoAceita: true,
        localizacaoAceitaEm: serverTimestamp(),
        termoLocalizacao: localCadastro.loc,
      });

      // Índice CPF -> e-mail (usado só para login/recuperação de senha). Se
      // isso falhar por algum motivo, não pode derrubar o cadastro que já
      // foi criado com sucesso acima — por isso fica isolado num try próprio.
      try {
        await setCpfIndex(signupCpf, authEmail, uid);
        if (recoveryEmail.trim()) await pedirEmailRecuperacao(cred.user, recoveryEmail, signupCpf);
      } catch (e) {
        console.error("Falha ao salvar cpfIndex ou pedir confirmação do e-mail:", e);
      }
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        setError('Esse CPF já tem cadastro. Use a opção "Entrar".');
      } else if (err.code === "auth/invalid-email") {
        setError("CPF inválido.");
      } else {
        setError("Não consegui criar o cadastro. Tente de novo.");
      }
    }
    setBusy(false);
  }

  return (
    <div style={{ background: C.bg }} className="w-full min-h-screen flex items-center justify-center p-6">
      <div style={{ background: C.bgPanel, borderColor: C.line }} className="w-full max-w-sm border rounded-md p-8 flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3 mb-1">
          <img src={logo} alt="Team Onan" className="w-14 h-14 rounded-full object-cover" style={{ border: `2px solid ${C.red}` }} />
          <div style={{ color: C.text }} className="font-bold text-lg tracking-tight">
            Team Onan
          </div>
        </div>

        {mode !== "forgot" && mode !== "concluir" && (
          <div style={{ borderColor: C.line }} className="border-b flex gap-1">
            {[
              ["login", "Entrar"],
              ["signup", "Criar cadastro"],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => switchMode(key)}
                style={{ color: mode === key ? C.text : C.textFaint, borderColor: mode === key ? C.red : "transparent" }}
                className="text-sm px-3 py-2 border-b-2 -mb-px font-medium"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} className="flex flex-col gap-3">
            <div>
              <FieldLabel>CPF</FieldLabel>
              <input
                value={loginCpf}
                onChange={(e) => setLoginCpf(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                maxLength={11}
                placeholder="Só números"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            <div>
              <FieldLabel>Senha</FieldLabel>
              <input
                type="password"
                value={loginSenha}
                onChange={(e) => setLoginSenha(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            {error && (
              <div style={{ color: C.red }} className="text-xs">
                {error}
              </div>
            )}
            <button type="submit" disabled={busy} style={{ background: C.red, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-60">
              Entrar
            </button>
            <button type="button" onClick={() => switchMode("forgot")} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
              Esqueci minha senha
            </button>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleForgot} className="flex flex-col gap-3">
            <div style={{ color: C.textDim }} className="text-xs leading-relaxed">
              Informe o CPF do seu cadastro. Se você salvou um e-mail de recuperação, enviamos um link para trocar a senha.
            </div>
            <div>
              <FieldLabel>CPF</FieldLabel>
              <input
                value={forgotCpf}
                onChange={(e) => setForgotCpf(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                maxLength={11}
                placeholder="Só números"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            {error && (
              <div style={{ color: C.red }} className="text-xs">
                {error}
              </div>
            )}
            {info && (
              <div style={{ color: C.oliveBright }} className="text-xs">
                {info}
              </div>
            )}
            <button type="submit" disabled={busy} style={{ background: C.red, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-60">
              Enviar link de recuperação
            </button>
            <button type="button" onClick={() => switchMode("login")} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
              Voltar para o login
            </button>
          </form>
        )}

        {mode === "concluir" && (
          <form onSubmit={handleClaim} className="flex flex-col gap-3">
            <div style={{ color: C.text }} className="text-sm font-semibold text-center">
              Encontramos seu cadastro!
            </div>
            <div style={{ color: C.textDim }} className="text-xs leading-relaxed text-center">
              Seus dados já estão no sistema — só falta criar uma senha de acesso.
            </div>
            <div>
              <FieldLabel>Data de nascimento</FieldLabel>
              <input
                type="date"
                value={claimDataNascimento}
                onChange={(e) => setClaimDataNascimento(e.target.value)}
                autoFocus
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text, width: "100%", maxWidth: "100%", minWidth: 0 }}
                className="border rounded-md px-3 py-2 text-sm outline-none"
              />
            </div>

            <div>
              <FieldLabel>Senha (mínimo 6 caracteres)</FieldLabel>
              <input
                type="password"
                value={claimSenha}
                onChange={(e) => setClaimSenha(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            <div>
              <FieldLabel>Confirmar senha</FieldLabel>
              <input
                type="password"
                value={claimConfirmSenha}
                onChange={(e) => setClaimConfirmSenha(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            <div>
              <FieldLabel>E-mail de recuperação (opcional)</FieldLabel>
              <input
                type="email"
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
                placeholder="Só é usado se você esquecer a senha"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
              <div style={{ color: C.textFaint }} className="text-xs mt-1">
                Vamos mandar um link de confirmação para esse e-mail. Clique nele para poder recuperar a senha depois.
              </div>
            </div>
            {claimDataNascimento && (
              <FotoCampo value={claimDocFoto} onChange={setClaimDocFoto} label="Tirar selfie" trocarLabel="Tirar outra selfie" hint="Tire uma selfie: só o seu rosto, de frente, bem iluminado, sem óculos escuros ou boné. Não precisa mostrar documento." ilustracao />
            )}
            {claimMenor && (
              <div style={{ color: C.textFaint }} className="text-xs leading-relaxed">
                Os documentos do seu responsável já foram registrados pela equipe no seu cadastro.
              </div>
            )}
            <TermoAceite checked={claimAceite} onChange={setClaimAceite} />
            {error && (
              <div style={{ color: C.red }} className="text-xs">
                {error}
              </div>
            )}
            <button type="submit" disabled={busy || !claimCompleto} style={{ background: C.red, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
              Concluir cadastro
            </button>
            <button type="button" onClick={() => switchMode("login")} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
              Voltar para o login
            </button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignup} className="flex flex-col gap-3">
            <div>
              <FieldLabel>Nome</FieldLabel>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            <div>
              <FieldLabel>CPF</FieldLabel>
              <input
                value={signupCpf}
                onChange={(e) => setSignupCpf(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                maxLength={11}
                placeholder="Só números"
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                className="border rounded-md px-3 py-2 text-sm outline-none w-full"
              />
            </div>
            <div>
              <FieldLabel>Data de nascimento</FieldLabel>
              <input
                type="date"
                value={dataNascimento}
                onChange={(e) => setDataNascimento(e.target.value)}
                style={{ background: C.bgRaised, borderColor: C.line, color: C.text, width: "100%", maxWidth: "100%", minWidth: 0 }}
                className="border rounded-md px-3 py-2 text-sm outline-none"
              />
            </div>

            {menorDeIdade && (
              <BlocoResponsavel
                form={respForm}
                setField={(k, v) => setRespForm((f) => ({ ...f, [k]: v }))}
                dataNascimento={dataNascimento}
                autorizacaoFoto={autorizacaoFoto}
                setAutorizacaoFoto={setAutorizacaoFoto}
                docFoto={respDocFoto}
                setDocFoto={setRespDocFoto}
              />
            )}
            {(
              <>
                <div>
                  <FieldLabel>Grau</FieldLabel>
                  <Select value={grau} onChange={setGrau} placeholder="Grau (ainda não definido)" options={GRAUS.map((g) => ({ value: g, label: g }))} />
                  <div style={{ color: C.textFaint }} className="text-xs mt-1">
                    {grau ? `→ cadastro como ${isProfessor ? "Professor" : "Aluno"}.` : "Sem grau → cadastro como Aluno."}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={unitId}
                    onChange={setUnitId}
                    placeholder={isProfessor ? "Unidade (opcional)" : "Unidade"}
                    options={units.map((u) => ({ value: u.id, label: u.name }))}
                  />
                  <Select
                    value={periodo}
                    onChange={setPeriodo}
                    placeholder={isProfessor ? "Período (opcional)" : "Período"}
                    options={PERIODS.map((p) => ({ value: p, label: p }))}
                  />
                </div>
                <div>
                  <FieldLabel>Senha (mínimo 6 caracteres)</FieldLabel>
                  <input
                    type="password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-3 py-2 text-sm outline-none w-full"
                  />
                </div>
                <div>
                  <FieldLabel>Confirmar senha</FieldLabel>
                  <input
                    type="password"
                    value={confirmSenha}
                    onChange={(e) => setConfirmSenha(e.target.value)}
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-3 py-2 text-sm outline-none w-full"
                  />
                </div>
                <div>
                  <FieldLabel>E-mail de recuperação (opcional)</FieldLabel>
                  <input
                    type="email"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="Só é usado se você esquecer a senha"
                    style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
                    className="border rounded-md px-3 py-2 text-sm outline-none w-full"
                  />
                  <div style={{ color: C.textFaint }} className="text-xs mt-1">
                    Vamos mandar um link de confirmação para esse e-mail. Clique nele para poder recuperar a senha depois.
                  </div>
                </div>
                <FotoCampo value={docFoto} onChange={setDocFoto} label="Tirar selfie" trocarLabel="Tirar outra selfie" hint="Tire uma selfie: só o seu rosto, de frente, bem iluminado, sem óculos escuros ou boné. Não precisa mostrar documento." ilustracao />
                <TermoAceite checked={signupAceite} onChange={setSignupAceite} />
                {error && (
                  <div style={{ color: C.red }} className="text-xs">
                    {error}
                  </div>
                )}
                <button type="submit" disabled={busy || !signupCompleto} style={{ background: C.red, color: C.text }} className="rounded-md py-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
                  Criar cadastro
                </button>
              </>
            )}
          </form>
        )}

        {onBack && (
          <button onClick={onBack} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
            Voltar
          </button>
        )}
      </div>
    </div>
  );
}
