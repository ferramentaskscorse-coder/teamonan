import { useState } from "react";
import { C } from "../theme";
import { loginAdmin, resetAdminPassword } from "../firebase";
import logo from "../assets/logo.jpg";

const inputCls = "border rounded-md px-3 py-2 text-sm outline-none";

export default function Login({ onSuccess, onBack }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setErro("");
    setInfo("");
    setBusy(true);
    try {
      const user = await loginAdmin(email, senha);
      onSuccess(user);
    } catch (err) {
      if (err.code === "app/not-admin") setErro("Esta conta não tem acesso de administrador.");
      else if (err.code === "auth/too-many-requests") setErro("Muitas tentativas. Aguarde alguns minutos.");
      else setErro("E-mail ou senha incorretos.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setErro("");
    setInfo("");
    if (!email.trim()) {
      setErro("Digite seu e-mail acima para receber o link de nova senha.");
      return;
    }
    try {
      await resetAdminPassword(email);
    } catch (e) {
      // não revela se o e-mail existe
    }
    setInfo("Se este e-mail for de uma conta, enviamos um link para criar nova senha.");
  }

  return (
    <div style={{ background: C.bg }} className="w-full min-h-screen flex items-center justify-center p-6">
      <form
        onSubmit={handleLogin}
        style={{ background: C.bgPanel, borderColor: C.line }}
        className="w-full max-w-sm border rounded-md p-8 flex flex-col gap-5"
      >
        <div className="flex flex-col items-center gap-3 mb-2">
          <img src={logo} alt="Team Onan" className="w-16 h-16 rounded-full object-cover" style={{ border: `2px solid ${C.red}` }} />
          <div style={{ color: C.text }} className="font-bold text-lg tracking-tight">
            Team Onan
          </div>
          <div style={{ color: C.textDim }} className="text-xs">
            Acesso da administração
          </div>
        </div>
        <label className="flex flex-col gap-1.5">
          <span style={{ color: C.textDim }} className="text-xs">
            E-mail
          </span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className={inputCls}
            autoFocus
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span style={{ color: C.textDim }} className="text-xs">
            Senha
          </span>
          <input
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            style={{ background: C.bgRaised, borderColor: C.line, color: C.text }}
            className={inputCls}
          />
        </label>
        {erro && (
          <div style={{ color: C.red }} className="text-xs -mt-2">
            {erro}
          </div>
        )}
        {info && (
          <div style={{ color: C.textDim }} className="text-xs -mt-2">
            {info}
          </div>
        )}
        <button type="submit" disabled={busy} style={{ background: C.red, color: C.text, opacity: busy ? 0.6 : 1 }} className="rounded-md py-2 text-sm font-semibold">
          {busy ? "Entrando..." : "Entrar"}
        </button>
        <button type="button" onClick={handleReset} style={{ color: C.textDim }} className="text-xs text-center underline underline-offset-2">
          Esqueci minha senha
        </button>
        {onBack && (
          <button type="button" onClick={onBack} style={{ color: C.textFaint }} className="text-xs text-center underline underline-offset-2">
            Voltar
          </button>
        )}
      </form>
    </div>
  );
}
