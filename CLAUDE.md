# Team Onan — sistema de presença (Muay Thai)

Responda e comente em português (Brasil). A dona do projeto é a Karen, que não é desenvolvedora
de front-end: explique em linguagem simples e diga exatamente o que ela precisa fazer fora do código
(console do Firebase, GitHub, Registro.br).

## Stack
React 18 + Vite 5 + Tailwind 3 + lucide-react, papaparse, xlsx. Firebase v10 (Firestore, Auth
e-mail/senha). Projeto Firebase: `teamonan-c9923`. Repositório: `ferramentaskscorse-coder/teamonan`.
Domínio: `teamonan.com.br` (Firebase Hosting; DNS no Registro.br).

## Comandos
- `npm install` · `npm run dev` · `npm run build` (sempre rodar o build antes de entregar)
- `.env` local (não versionar) com as 6 variáveis `VITE_FIREBASE_*` (ver `.env.example`).

## Deploy
Push em `main` → GitHub Actions (`.github/workflows/deploy.yml`) faz build com os secrets
`VITE_FIREBASE_*` e publica no Firebase Hosting (canal live) com o secret `FIREBASE_SERVICE_ACCOUNT`
(conta de serviço `github-deploy`). Também dá para rodar manualmente (workflow_dispatch).
O workflow usa Node 22 (desde 17/12/2026: o firebase-tools 16, baixado como "latest" pela action, exige Node ≥ 22;
com Node 20 o passo de deploy falhava com "Firebase CLI v16.0.0 is incompatible with Node.js v20").
**As regras do Firestore (`firestore.rules`) NÃO sobem no deploy**: a Karen cola no console
(Firestore → Regras → Publicar). Sempre avise quando mudar o arquivo de regras.
Arquivos estáticos (ícones, manifest) ficam em `public/` (na raiz do repositório!).
Cache: `firebase.json` manda `no-cache` no index.html/rotas e cache longo só nos `.js/.css` com hash
(`/assets/`), para celular pegar a versão nova logo após o deploy. Quem ficou com versão velha antes
disso: fechar o app/aba e abrir de novo (ou limpar dados do site no Chrome).

## Modelo de acesso
- `teamonan.com.br` → login de aluno/professor (CPF + senha; e-mail sintético `<cpf>@teamonan.app`
  ou e-mail real de recuperação). `teamonan.com.br/admin` → login do admin (e-mail + senha).
  Esconder a URL é só obscuridade: a proteção real é Auth + regras.
- Admin = usuário do Auth + documento `roles/{uid}` com `role: "admin"` (criado à mão no console).
  `dev: true` no mesmo documento libera a aba Manutenção (só a Karen; é só controle de tela).
- Professor = aluno aprovado com grau Azul escuro ou acima + `roles/{uid}` `{role:"professor"}`
  (criado ao aprovar, ao mudar o grau pelo admin, ou pelo botão "Migrar cadastros antigos").
- Login anônimo NÃO é usado (deve estar desativado no console).

## Dados (Firestore)
- `students/{id}`: campos públicos (nome, unitId, periodo, grau, tipo, status, uid, grauDesde...).
- `studentsPrivate/{id}`: cpf, dataNascimento, responsavelNome/DocTipo/DocNumero/DocFoto,
  autorizacaoResponsavelFoto, docFoto, termosAceitos, termosAceitosEm, uid. Só equipe ou o dono leem.
- `cpfIndex/{cpf}`: get público, list proibido.
- `recusas/{uid}`: motivo da última recusa (motivo, recusadoPorTipo/Nome/Unidade, nomeCadastro, recusadoEm).
- `eventos` (`{nome, data, unitId ("" = outro local), localOutro, criadoPor*}`) e `eventoPresencas`
  (id `<eventoId>_<studentId>`; `{eventoId, studentId, studentUid, photoUrl, fotoOrigem, localizacao}`).
- `attendance` (com `studentUid`), `classes` (`{unitId, period, teacherId, date}`; a aula só existe
  depois da primeira presença), `units`, `grauHistorico` (só staff), `roles`.
- Fotos são data URLs comprimidas dentro dos documentos (sem Storage).
- Cadastro novo feito pela própria pessoa entra `status:"pendente"`; staff aprova. Cadastro criado
  pela equipe entra `"aprovado"`.

## Regras de negócio já decididas
- Todo mundo (inclusive menor) anexa uma SELFIE (só o rosto, sem documento; desde 15/12/2026, pelo medo de
  vazamento de dados). Texto + desenho de exemplo `IlustracaoSelfie` em `src/ui.jsx`, via `FotoCampo ilustracao`
  (que também abre a câmera frontal). Os campos continuam `docFoto`/`responsavelDocFoto` (cadastros antigos
  ainda têm a foto com documento guardada).
- Menor (<18): ao informar a data de nascimento abrem nome do responsável, tipo (CPF/CNH) e número do
  documento, e selfie do responsável. Foto da autorização assinada é opcional.
- Botões de cadastro ficam desabilitados até tudo obrigatório estar preenchido.
- Tela de aprovação (admin e professor): miniaturas ampliáveis, dados, termo (ler termo) e caixinha
  "Conferi..." que libera o Aprovar; sem foto/termo não dá para aprovar. Mesma conferência no lápis
  do cadastro (Alunos e Professores).
- Grau: o admin muda a qualquer hora (foto de certificado opcional + `grauHistorico`; zera a contagem
  de faltas via `grauDesde`). O aluno só edita o próprio grau na janela de 7 dias liberada por unidade
  (só na tela; a Karen vai confirmar com o mestre se mantém).
- Limite de faltas (`src/faltas.js`, vigente desde 02/12/2026): Branco até Vermelho (e sem grau):
  regular até 15, análise individual 16–20, acima de 20 ultrapassa. Vermelho ponta azul claro em
  diante: 10 / 11–15 / acima de 15. Falta = dia com aula na unidade+período do aluno sem presença
  dele; hoje não conta. Pop-up para o aluno a cada acesso a partir de 25/50/75/100% do limite.
  Dashboard admin: KPI "Total de alunos" (aprovados, sem professores, filtra só por unidade), KPI "Total de faltas" e rosca por faixa, com lista de quem está a partir de 75%.
  Frequência no Dashboard (tabelas por aluno, por unidade e por professor): dias distintos com aula na
  unidade+período da pessoa (várias turmas no mesmo dia = 1) e quantos desses ela esteve presente.
  Professor conta presente se deu aula ou treinou; Mestre Onan fica sem frequência. Gráfico de linha
  "Presenças por dia" (padrão: dia) e, com professor no filtro, a lista "Onde X deu aula".
  Com unidade no filtro, a tabela por aluno inclui quem treinou nela sendo de outra unidade ("treinou aqui",
  só presenças, sem frequência). Filtro de período: aulas desse período e alunos com esse período no cadastro.
  Todos os gráficos respeitam todos os filtros (exceto faltas, que são acumuladas: não mudam com mês/professor).
  Topo do Painel: tabela "Presenças e faltas por pessoa" (aprovados, alunos e professores; coluna Nome fixa,
  colunas ordenáveis): Presenças = todas, em qualquer unidade/período (professor: aula dada também conta,
  1 por dia+período); Faltas = dias com aula na unidade+período do cadastro desde 02/12/2026 sem presença
  no dia (professor que deu aula = presente; hoje não conta; sem zerar no grau). Respeita data, unidade e
  período (do cadastro), aluno e professor do filtro.
  Tocar no nome abre a janela da pessoa (`pessoaDetalhe`): tipo, unidade/período do cadastro, totais, lista de
  faltas (data, unidade, período, aula que gerou a falta com professor e nº de presenças; avisos "fora da grade"
  e "aula sem nenhuma presença") e lista de presenças (data, unidade, período, professor ou "Deu aula"); cada presença tem miniatura e abre a
  foto do dia. Datas da janela mostram o dia da semana (`fmtDateSemana`/`diaSemana` em `src/theme.js`).
  Com "Selecionar dia": o dia da semana aparece embaixo do campo e nos títulos ("08/12/2026, terça-feira") e
  surge a lista "Presenças do dia" (quem marcou presença no dia, respeitando unidade/período/professor/aluno;
  tocar na linha abre a foto).
  Gráfico de linha "Presenças por dia" é clicável (`GraficoLinha onSelect`): tocar num dia vira o filtro "Selecionar
  dia" (no modo Mês, "Selecionar mês") e o Painel inteiro reflete; com um dia escolhido o gráfico mostra o mês desse dia
  com o ponto em vermelho. Com dia escolhido aparece também "Resumo do dia" (`resumoDia`): 1 linha por unidade+período
  com aula no dia (professores, presenças, faltas = cadastrados na unidade+período sem presença no dia; aviso "fora da
  grade"; hoje mostra "—"), total e "Voltar para todas as datas".
  Aba do admin chama "Painel" (o arquivo continua `Dashboard.jsx`). Filtro de data: "Todas as datas",
  "Selecionar mês" ou "Selecionar dia" (abre o campo de mês/dia logo abaixo).
  "Frequência — <recorte>": rosca única sem legenda (1 fatia por unidade, do tamanho das presenças
  esperadas = soma dos dias com aula dos alunos; mouse/toque mostra "Unidade: X%"; centro = geral).
  Respeita todos os filtros; sem data escolhida é o total geral (não é mais "de hoje"). Mesmos números
  da coluna Frequência de "Por unidade". Na frequência, presença em qualquer aula do dia conta.
  Fica lado a lado com "Limite de faltas para graduação" (empilhado no celular). Tabelas rolam para o lado.
  Tabela por aluno: Presenças = dias com aula dele em que esteve presente; "+N em outra turma" = extras.
  Aluno no filtro: "Total de aulas" = dias com aula na unidade+período dele; lista "Dias com aula" com
  Presente/Falta; histórico com "Ver fotos". Professor no filtro: histórico e fotos das presenças dele.
  Cartão "E-mail de recuperação" no perfil tem "Reenviar link" e mostra o código do erro do Firebase.
- Professor com acesso liberado (`professorEquipe` em AlunoHome) tem 4 abas: "Minha presença" (primeira
  tela: `CheckInCard` para ele marcar a própria presença quando treina, depois perfil/e-mail), "Presença da turma"
  (`TurmaCard`, presença de uma ou mais pessoas), "Cadastros (N pendentes)" (`AprovacoesCard` +
  `CadastrarAlunoCard`) e "Minhas presenças".
- Navegação (`Navegacao` + `MenuCelular` em `src/ui.jsx`, usados no admin e no aluno/professor): no
  computador, abas embaixo do cabeçalho; no celular, menu ☰ no canto superior direito (páginas + Atualizar/
  Sair; bolinha vermelha e número quando há cadastros pendentes) e o nome da página atual embaixo do cabeçalho.
- Aluno/professor tem as abas "Início" e "Minhas presenças" (`src/MinhasPresencas.jsx`): dias em que
  treinou (unidade, período, professor, hora; professor também "Deu aula") e faltas (dias com aula na
  unidade+período do cadastro desde 02/12/2026 sem presença no dia; hoje não conta), com filtro de mês.
- Recusa de cadastro (admin e professor): abre a janela "Motivo da recusa" (campo opcional). O motivo
  fica em `recusas/{uid}` e a pessoa vê ao entrar de novo, com o pedido para procurar quem recusou
  (professor pelo nome/unidade; admin aparece como "mestre Onan", constante `NOME_MESTRE` em
  `src/data.js`). O aviso some quando ela manda um cadastro novo. Sem e-mail (decisão da Karen).
- Aba "Alunos e Professores" (admin) lista aprovados (sem status conta como aprovado) e bloqueados;
  pendentes ficam só na aba Aprovações.
- Bloquear acesso (cadeado na lista de Alunos e Professores, janela `BloqueioModal` em Cadastros.jsx;
  `bloquearStudent`/`desbloquearStudent` em `src/data.js`): `status:"bloqueado"` + `bloqueadoEm` +
  `bloqueadoMotivo` (opcional, só equipe vê). Bloqueado ao entrar vê só "Acesso bloqueado" + Sair; não
  marca presença (regra `approvedSelf` já exige aprovado); some das listas de presença e de professores
  (o filtro do Painel ainda mostra professor bloqueado, para histórico) e das contas do Painel. Professor
  bloqueado perde `roles/{uid}`; desbloquear volta a aprovado e recria o role. Editar pelo lápis não
  recria o role de quem está bloqueado. Sem mudança em `firestore.rules`.
- Cadastro presencial (admin em "Alunos e Professores" e professor no cartão "Cadastrar aluno
  presencialmente"): botão que abre a janela `CadastroPresencialModal` (`src/CadastroPresencial.jsx`)
  com os mesmos campos/validações do autocadastro + "Preencher por voz"; entra aprovado; bloqueia
  CPF que já está no `cpfIndex`. Editar (lápis) abre outra janela com o formulário de edição.
- Sem presença retroativa pelo aluno: no "Marcar minha presença" só vale a data de hoje (Brasília);
  outra data mostra aviso para procurar o mestre Onan ou o professor. As regras também bloqueiam
  (`classes` create e `attendance` selfCheckIn exigem data == `hojeBrasilia()`, UTC-3 fixo). Equipe
  (admin/professor) continua lançando retroativo, mas com data anterior a hoje aparece o campo
  obrigatório "Justificativa" (`JustificativaRetroativa` em `src/ui.jsx`); a presença grava
  `retroativo`, `justificativa`, `lancadoPorTipo/Nome/Uid` e a lista mostra a justificativa.
  Professor com acesso de equipe também lança a PRÓPRIA presença retroativa em "Minha presença"
  (`CheckInCard podeRetroativo`): data anterior abre a justificativa obrigatória, foto vira opcional, grava
  `retroativo`/`justificativa`/`lancadoPor*` sem `selfCheckIn` (regras: staff já pode). Data futura continua bloqueada.
- Foto e localização no "Marcar minha presença" (desde 11/12/2026): dois botões, "Tirar foto agora"
  (`capture="user"`, abre a câmera) e "Usar foto enviada pelo professor" (galeria; a Karen quer permitir porque o
  aluno pode marcar depois com a foto do dia mandada pelo professor). Ao confirmar a presença do dia, o app pega a
  localização (`pegarLocalizacao` em `src/theme.js`); negou ou falhou = não marca (pop-up com instruções).
  Sem trava de distância da unidade (decisão da Karen). A foto recebe carimbo (`carimbarFoto`): data/hora de
  Brasília, unidade, período, origem e lat/lng (±m). Grava `fotoOrigem` ("camera"/"galeria") e
  `localizacao {lat,lng,precisao}`. Retroativa do professor: sem localização. Painel (histórico e fotos)
  mostra a origem e "ver no mapa". Sem mudança em `firestore.rules` (não restringem campos). Termo (`TERMO_TEXTO`) tem a cláusula 8 sobre a localização.
  Autorização da localização: `studentsPrivate.localizacaoAceita`/`localizacaoAceitaEm` (gravados junto com o
  termo em todos os cadastros, inclusive no "assumir cadastro antigo"). Quem não tem vê o pop-up `AutorizacaoLocalizacaoModal` (AlunoHome) a cada acesso
  ("Autorizo" grava e já pede a permissão do celular; "Agora não" fecha) e não marca presença do dia sem
  autorizar. Equipe vê "Localização autorizada em ..." na conferência (`DocumentosConferencia`) e na lista
  de Alunos e Professores. Não bloqueia aprovação.
  Primeiro cadastro (autocadastro, "Concluir cadastro" da tela inicial, assumir cadastro antigo e cadastro
  presencial; desde 15/12/2026): ao enviar, `localizarCadastro` (theme.js) pega a localização (obrigatória;
  erro → `msgErroLocalizacaoCadastro`) e carimba as selfies (pessoa e responsável) com "Cadastro: data hora" +
  lat/lng. Grava `studentsPrivate.termoLocalizacao {lat,lng,precisao}` junto com `termosAceitosEm`; a
  conferência mostra "Local do aceite do termo: ver no mapa". `firestore.rules`: o "assumir cadastro antigo"
  passou a aceitar `localizacaoAceita`, `localizacaoAceitaEm` e `termoLocalizacao`.
- Eventos (`src/Eventos.jsx`, desde 15/12/2026): aba "Eventos" no admin (`EventosAdmin`) e para aluno/professor.
  Admin e professor com acesso de equipe cadastram (nome, data, local = unidade ou "Outro local" com texto) e veem
  quem participou (foto, hora, mapa; admin pode remover presença; evento sem presença pode ser apagado). Aluno e
  professor marcam a própria presença (`EventoCheckInCard`) do dia do evento até 7 dias depois, com foto
  (câmera ou galeria), localização obrigatória e carimbo, 1 por evento. NÃO conta para faltas nem frequência.
  Regras: `eventos` leitura para logados, escrita equipe; `eventoPresencas` create do aluno exige id certo,
  aprovado e prazo (`eventoNoPrazo`).
- Corrigir data de presença (`src/CorrigirData.jsx`, desde 15/12/2026; caso: aluno marcou depois da meia-noite e a
  presença caiu no dia seguinte, gerando falta para a turma toda): cartão `CorrigirDataCard` no fim da tela Presença
  (admin) e na aba "Presença da turma" (professor) — escolhe pessoa e/ou dia, lista as presenças (hora marcada, aviso
  "fora da grade") e "Mudar data" abre `CorrigirDataModal` (data certa, período, motivo obrigatório; sem data futura;
  bloqueia se a pessoa já tem presença no dia+período). No Painel, a janela da pessoa também tem "Mudar data" (admin).
  `moverPresenca`: recria a presença na aula da mesma unidade+professor na data/período certos (cria a aula se não
  existir), grava `dataCorrigida {de, periodoDe, para, periodoPara, motivo, porTipo/Nome/Uid, em}` e apaga a aula
  antiga se ficar vazia. Listas mostram "Data corrigida de ... por ...". `firestore.rules`: `classes` delete passou
  de admin para equipe (isStaff), para o professor apagar a aula que ficou vazia.
- 1 presença por pessoa (aluno ou professor) por dia + período, em qualquer professor/unidade (desde
  08/12/2026; antes era 1 por dia). Manhã e noite no mesmo dia pode. Aluno vê "Presença já confirmada"
  (com período, professor e unidade) em vez do botão; equipe vê pop-up ao tentar marcar outra aula no
  mesmo dia e período. Só na tela (as regras do Firestore não checam isso).
  Manutenção tem "Presenças duplicadas no mesmo dia e período" (desde 06/12/2026): verifica, mostra a
  lista e, ao confirmar, mantém a primeira presença (confirmedAt mais antigo), apaga as outras e as aulas
  que ficarem vazias (aula vazia contaria como dia de aula nas faltas).
- Grade (`src/grade.js`; horários de 10/12/2026 que valem enquanto a unidade não tiver `horarios` salvos): CT F4 (chave
  "f4") seg/qua/sex Noite 20h–21h; Academia Takeda seg/qua Manhã 7h30–8h30, ter/qui Noite 19h30–20h30;
  Matraca ter/qui Manhã 8h–9h, seg/qua Noite 19h–20h; Academia Iron ter/qui Noite 20h–21h.
  "Marcar minha presença" (aluno e professor, data de hoje): se unidade+dia+período estão na grade, só libera
  a partir do horário de TÉRMINO da aula (Brasília, `presencaAindaTravada`/`horaBrasilia`) até o fim do dia;
  unidade da grade em dia/período sem aula (ex.: Matraca manhã na quarta, sábado,
  Tarde) fica bloqueada com "Sem aula nesse dia e período" + horários da unidade (`semAulaNaGrade`,
  `resumoGrade`; vale também para a retroativa do professor); unidade fora da grade (nome sem chave) não trava.
  CTF4 está cadastrada assim no sistema. Só na tela (regras não checam hora). Telas da equipe não têm essa trava. No "Marcar minha presença" o período vem preenchido nesses dias (nas telas da equipe vem vazio), mas
  NÃO fica travado (a pessoa pode treinar em qualquer unidade e período); no "Marcar minha presença" o
  Período fica logo abaixo da Unidade. Manutenção → "Aulas fora da grade" corrige aulas antigas
  (junta com a aula certa do mesmo professor quando existir). Faltas seguem unidade+período do cadastro
  (ex.: Matraca Noite só tem falta seg/qua); presença em qualquer aula do dia conta.
- Telas de presença da equipe (admin `Presenca.jsx` e professor `TurmaCard`; desde 17/12/2026): o "Período da aula"
  vem VAZIO (não preenche pela grade) e só oferece os períodos que a unidade tem nos horários (`periodosDaUnidade`;
  1 período só = já vem marcado). A lista mostra os alunos DA UNIDADE escolhida (menos bloqueados) em todos os
  períodos; filtro "Mostrar alunos do período" (padrão "Todos os períodos"). Buscar pelo nome acha gente de
  qualquer unidade (aluno visitante; de 10/12 a 17/12/2026 a lista mostrava todas as unidades e tinha a caixinha
  "Somente alunos desta unidade"). Etiqueta "(Unidade · período)" para outra unidade ou "(cadastro: noite)" para
  outro período (`listaPresenca`, `FiltroLista`, `TagCadastro` em `src/ui.jsx`). "Selecionar todos" vale para quem está visível. Quem já tem presença na aula sempre aparece. Campo "Observação geral" (`ObservacaoGeral` em `src/ui.jsx`, opcional): fica
  gravado como `observacao` em cada presença marcada enquanto estiver preenchido; aparece na lista, no
  histórico do Painel e em "Minhas presenças". Caixinha "Selecionar todos" (`SelecionarTodos`) marca
  tracejado quem ainda não tem presença e mostra embaixo "Confirmar presença de todos (N)"
  (`ConfirmarTodos`): grava em lote (writeBatch), pula quem já tem presença no mesmo dia+período em
  outra aula (avisa os nomes) e o próprio professor da aula. Uso típico: aula cancelada (chuva etc.).
- Aula = unidade + dia no Dashboard: várias turmas (períodos/professores) na mesma unidade e dia contam 1.
- Professor com acesso de equipe cadastra unidade (desde 16/12/2026): botão `CadastrarUnidadeCard` na aba
  "Cadastros" (fechado, igual ao "Cadastrar aluno presencialmente"; abre uma janela com nome + horários de aula obrigatórios; bloqueia nome repetido ignorando acento/maiúscula; grava
  `criadoPorTipo/Nome/Uid`). Editar nome/horários e excluir unidade continuam só com o admin. `firestore.rules`:
  `units` create = admin ou equipe com só `name`/`horarios`(list)/`criadoPor*`; update/delete = admin.
- Horários da unidade (desde 17/12/2026): `units.horarios = [{dias:[0-6], periodo, inicio:"HH:MM", fim:"HH:MM"}]`
  (0 = domingo). Editor `HorariosEditor` (`src/HorariosUnidade.jsx`; período, botões Seg..Dom, das/às; validação
  `validarHorarios`: período, ≥1 dia, fim > início, sem mesmo dia+período repetido). Admin: "Nova unidade" pede os
  horários e cada unidade tem "Horários" (`HorariosModal`, pré-preenchido com a grade atual) e mostra "Aulas: ...".
  `grade.js` lê os horários salvos via `registrarUnidades(units)` (chamado no onSnapshot de units em AdminApp,
  AlunoHome e AlunoAuth); unidade sem o campo `horarios` usa a grade antiga fixa (GRADE_ANTIGA, pelo nome);
  `horarios: []` = sem trava. Várias aulas no mesmo dia são suportadas (período sugerido = próxima aula do dia).
  No "Marcar minha presença" (aluno e professor) o campo Período só oferece os períodos que a unidade escolhida tem
  nos horários (`periodosDaUnidade` em grade.js; unidade só de manhã não mostra Noite; com 1 período ele já vem
  marcado; unidade sem horários mostra os 3). Telas de presença da equipe também (ver abaixo). Formulários de cadastro continuam com os 3.
- Unidades: lista mostra pessoas e dias com aula; unidade com aulas não pode ser excluída; ao excluir uma
  com pessoas, elas são movidas para a unidade escolhida.
- Mestre Onan = conta de admin (sem cadastro em `students`), grau Preto. Aparece fixo e em primeiro
  nas listas de professor da presença (aluno, admin, filtro do Dashboard) via `professoresComMestre()`
  em `src/data.js`; aulas com ele têm `teacherId = "mestre-onan"` (`MESTRE_ID`). Não vem pré-selecionado.
- E-mail de recuperação: troca direta (`updateEmail`) é bloqueada pela proteção de enumeração do
  Firebase, então usa `verifyBeforeUpdateEmail` (`pedirEmailRecuperacao` em `src/firebase.js`): manda
  link de confirmação e guarda `cpfIndex.emailPendente`. Login tenta `authEmail` e depois
  `emailPendente` e sincroniza o índice; "Esqueci a senha" manda para os dois. Perfil do aluno tem o
  cartão "E-mail de recuperação de senha" para incluir/trocar.
- Esqueceu a senha sem e-mail: admin abre o lápis → "Liberar novo login" (zera `uid` do cadastro e
  `cpfIndex.authEmail`; tira o role de professor). Karen apaga o login antigo no console
  (Authentication → Users) e a pessoa entra com o CPF → "Concluir cadastro". Professor: depois que ele
  concluir, abrir o lápis e salvar recria o acesso de professor.
- Professores aprovados cadastram aluno (único jeito de a equipe cadastrar presencialmente), aprovam
  e marcam presença da turma. Não apagam cadastro aprovado nem mudam grau.

## Armadilhas conhecidas
- Regras do Firestore nunca foram testadas em emulador: teste manual dos fluxos após mudar.
- Upload pelo site do GitHub criou duplicatas (`Arquivo_1.jsx`) e deixou arquivos fora de `public/`.
  Prefira git/Claude Code. Não deixe `_1` nem arquivos soltos.
- Datas no horário de Brasília: `todayISO()`/`dataBrasilia()` em `src/theme.js` usam `America/Sao_Paulo`
  (até 07/12/2026 era UTC, que virava o dia às 21h; aulas lançadas entre 21h e 0h antes disso podem
  estar com a data do dia seguinte). Não usar `toISOString().slice(0,10)` para data do dia.
- Aluno consegue trocar o próprio período/unidade no perfil (afeta a contagem de faltas).
- O CPF não prova identidade; professores veem CPF e documentos de todos; detecção de foto feita por
  IA não é confiável.

## Pendências
- Decidir o tratamento de fotos suspeitas de IA (só câmera e/ou botão "invalidar presença").
- Confirmar com o mestre: faltas só nos dias contratados? falta justificada/abono? aluno pode mudar
  o próprio grau?
- Restringir visibilidade de documentos de menores só ao mestre (opcional).
- Se o Brasil voltar a ter horário de verão, ajustar `hojeBrasilia()` em `firestore.rules` (UTC-3 fixo).
- Limpar `cpfIndex` automaticamente ao apagar cadastro (o login no Auth continua manual).
