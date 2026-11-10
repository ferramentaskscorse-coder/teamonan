# Team Onan — Presença

Sistema de presença e dashboard para a equipe de Muay Thai. React + Vite no
front-end; Firebase (Firestore + Authentication + Hosting).

## Como o acesso funciona

- **Administração**: login com e-mail + senha de uma conta criada por você no
  console do Firebase. Ser admin = existir o documento `roles/{UID}` com
  `role = "admin"` (criado à mão no console).
- **Professores**: login por CPF + senha, **mais** o documento `roles/{UID}`
  com `role = "professor"`, criado automaticamente quando a administração (ou
  outro professor) aprova o cadastro. Só o campo "grau" não dá poder nenhum.
- **Alunos**: login por CPF + senha. Cada aluno só lê as próprias presenças.
- Dados sensíveis (CPF, nascimento, termo, autorização de menores) ficam na
  coleção `studentsPrivate`, legível só pela equipe e pelo próprio dono.
- O login anônimo do Firebase **deve ficar desativado**.

## Rodar localmente

```bash
npm install
cp .env.example .env   # cole os valores do firebaseConfig
npm run dev
```

## Publicação (Firebase Hosting, deploy automático)

A cada `git push` na branch `main`, o workflow `.github/workflows/deploy.yml`
faz o build e publica no Firebase Hosting (projeto `teamonan-c9923`).

Secrets necessários no GitHub (Settings → Secrets and variables → Actions):
`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
`VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`,
`VITE_FIREBASE_APP_ID` e `FIREBASE_SERVICE_ACCOUNT` (chave JSON da conta de
serviço com os papéis *Firebase Hosting Admin*, *Firebase Authentication Admin*
e *API Keys Viewer*).

As regras do Firestore (`firestore.rules`) são coladas manualmente em
Firestore Database → Regras → Publicar.

## Limites conhecidos

- CPF não prova identidade: quem souber o CPF de alguém ainda sem login pode
  tentar "Concluir cadastro" (a data de nascimento precisa bater com a
  registrada pela equipe).
- A janela de 7 dias para trocar o grau é validada só na interface.
- Professores aprovados enxergam CPF/nascimento/autorizações de todos.
- A chave de API do Firebase no site é pública por desenho; quem protege os
  dados são as regras.
