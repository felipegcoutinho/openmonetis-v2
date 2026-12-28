# Changelog

Todas as mudanças notáveis do OpenMonetis serão documentadas neste arquivo.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto usa
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Unreleased]

## [0.25.0-beta.5] - 2026-12-28

A Visão geral ganha um novo fundo no topo e abre mais rápido, e a navegação continua montada ao trocar de
página. Os títulos principais passam a usar a fonte Instrument Serif.

### Alterado

- Visão geral: o fundo colorido do topo agora tem faixas onduladas com pontilhado em retícula, nas cores
  do tema em uso. O texto sobre ele ficou mais legível nos temas claros, e a pintura, mais leve.
- Visão geral: abre mais rápido. A primeira fileira de widgets aparece logo, e os demais entram em seguida.
- Títulos: o título principal de cada página, a saudação da Visão geral e as telas de entrada e de erro usam a
  fonte Instrument Serif, um pouco maior. O tema Terminal continua todo em fonte mono.
- Navegação: a barra superior e a inferior continuam montadas ao trocar de página, e os dados de uma página já
  visitada ficam guardados por 30 minutos, para reaparecerem na hora enquanto são atualizados.
- Primeiro acesso: o navegador baixa cerca de 20% menos código para abrir a Visão geral.

### Corrigido

- Visão geral: o número de notificações não lidas volta a aparecer no sino em Catppuccin, Flexoki, GitHub e
  Tokyo Night claros, onde tinha a mesma cor do círculo.

## [0.25.0-beta.4] - 2026-12-25

Painel, faturas, orçamentos e relatórios passam a usar as mesmas regras de cálculo, então totais de meses
passados podem mudar. Créditos de estornos abatem as próximas faturas, e boletos parcelados contam uma
parcela por mês. As notificações agora aparecem no topo da tela.

### Alterado

- Notificações: aparecem no topo da tela, sem cobrir os botões de salvar nem as ações em lote, com ícones
  coloridos e botões maiores para fechar e "Desfazer".
- Notificações: erros e avisos ficam 6 segundos na tela, e as que têm "Desfazer" ficam 8. As demais
  continuam com 4.
- Lançamentos: na baixa, Juros e multa fica recolhido e mostra os dias de atraso. Abra para informar o
  valor.

### Corrigido

- API: datas e períodos muito distantes não travam mais o serviço. As entradas aceitam de `1900` a `2100`,
  e fora disso a resposta é `400`.
- Faturas: as datas personalizadas ficam a até 3 meses do mês da fatura
  (`400 invoice_dates_out_of_range`).
- Gastos externos: criar ou editar uma recorrência antiga sincroniza só a partir da primeira conexão
  ativa.
- Orçamentos: o aviso de 80% e o uso de 100% aparecem só quando o valor chega lá. Antes, o
  arredondamento avisava centavos antes e mostrava 100% com o limite ainda não atingido.
- Compromissos: as situações de atenção (60%) e crítica (85%) e o mês de alívio (10%) valem só quando o
  valor chega lá. Antes, o arredondamento mudava a situação centavos antes.
- Lançamentos: parcelar um valor menor que um centavo por parcela, ou por pessoa da divisão, mostra um
  aviso claro em vez de erro interno. Vale também para a simulação de compra parcelada.
- API: erros `400 INSTALLMENT_AMOUNT_TOO_SMALL` ao criar parcelas e
  `400 installment_simulation_amount_too_small` ao simular.
- Cartões: pagar parte da fatura libera o limite para novas compras e importações, como a tela do
  cartão já mostrava, e uma compra no valor exato do limite disponível é aceita.
- Recorrências: a última ocorrência não some mais quando o dia do vencimento é anterior ao dia do
  lançamento. Séries já encerradas nessa situação voltam a mostrar a ocorrência que faltava.
- Faturas: o pagamento vai até o que falta da fatura. Antes, com crédito de outra pessoa, era possível
  pagar a mais e reabrir uma fatura quitada.
- Faturas: um estorno depois do seu pagamento não impede mais que as outras pessoas paguem o restante.
- Faturas: quando um estorno cobre o que faltava, a fatura aparece como paga também no cartão, no
  painel e no relatório de parcelas. O valor previsto do painel deixa de somar esse estorno.
- Transferências: um boleto dividido desconta só a sua parte do saldo disponível, como a tela da conta
  já mostrava.
- Despesas externas: importar e dividir uma compra com parcelas de valores diferentes não é mais recusado
  quando cabe ao menos um centavo por pessoa em cada parcela.
- API: o ajuste de saldo e o rendimento de contas recusam datas com ano abaixo de `1000`, como os demais
  contratos de escrita.
- Caixa de entrada: uma regra cuja condição tem só acentos é recusada. Antes, ela valia para qualquer
  texto.
- Assistente de IA: o nome do aplicativo conectado não fica mais com espaços duplicados quando contém
  caracteres invisíveis.
- API: um token não desfaz mais a baixa de uma transferência ao editar o lançamento. `isSettled: false`
  em `PATCH /transactions/{id}` com token responde `403 api_token_operation_not_allowed`.
- Compromissos futuros: juros, multas e pagamentos avulsos de dívidas entram nas contas avulsas.
- Visão geral: mover Status de pagamento para antes de Faturas não é mais desfeito. Qualquer ordem
  escolhida é mantida. Migration `0050_dashboard_legacy_layouts`.
- Cartões: em fevereiro, uma compra em cartão que fecha no dia 29 e vence no dia 30 entra na fatura do
  próprio mês.
- Contas: receita ou estorno recebido em boleto entra no saldo na data da baixa.
- Contas: o rendimento informado pelo saldo da conta real é calculado contra o saldo registrado até a
  data escolhida, e não mais contra o do fim do mês.
- Metas: o saldo da conta vinculada conta boletos no mês da baixa, como a página da conta.
- Lançamentos: criar um lançamento já pago, sem data da baixa, usa a data da compra em vez de hoje. Em
  compras parceladas, usa a data da primeira parcela acompanhada.
- Lançamentos: parcelas pendentes de uma compra criada como paga podem ser editadas. Antes, elas
  recebiam a data da baixa da primeira. Migration `0051_pending_installment_settlement_dates`.
- Faturas: quando os estornos passam das compras, o crédito que sobra abate as próximas faturas, e a
  página da fatura mostra o crédito usado.
- Cartões: a trava de limite considera que recorrências consomem o crédito de estornos, como a tela do
  cartão.
- API: `carriedCredit` nas faturas e nos cartões, também no MCP.
- Painel: boletos contam no mês do vencimento, como nas outras telas. Um boleto parcelado aparece uma
  parcela por mês, e não inteiro no mês da compra.
- Contas marcadas como Fora do saldo total ficam fora também das categorias e do status de pagamento do
  painel, dos orçamentos e da evolução por categoria.
- Orçamentos: uma recorrência já confirmada, ou já comprada no cartão, passa de previsto para lançado.
  O total usado não muda.
- Regra 50/30/20 e Distribuição financeira: recorrências no cartão entram em Lançados a partir da data
  da compra.
- API: `expensesBeforeCredits` e `expenseCredits` nas categorias do painel. No MCP, `expensesByCategory`
  traz o gasto real, e `expenseCreditsByCategory`, as categorias com mais estornos que gastos.

### Notas de atualização

- API: datas e períodos fora de `1900` a `2100` passam a receber `400`. Revise scripts que usam datas
  extremas, como `9999-12-31`, para indicar "sem fim". Registros antigos continuam legíveis.
- API: scripts que enviam `isSettled: false` em `PATCH /transactions/{id}` com token passam a receber
  `403`. Remova o campo; desfazer uma baixa continua só na interface.
- Banco: a migration `0050_dashboard_legacy_layouts` só atualiza a ordem dos painéis que ainda usavam um
  padrão antigo, e a `0051_pending_installment_settlement_dates` só limpa a data de baixa de parcelas
  pendentes. Faça um backup antes de atualizar e acompanhe `docker compose logs migrator`.
- Contas: se você compensou a falta de um boleto recebido com Ajustar saldo, exclua esse ajuste para não
  contar em dobro.
- Relatórios: totais de meses passados podem mudar, por causa do mês dos boletos e das contas fora do
  saldo total. Nenhum lançamento é alterado.
- Ambiente e Compose: nenhuma mudança.

## [0.25.0-beta.3] - 2026-12-19

Claude, ChatGPT e outros assistentes de IA passam a se conectar ao servidor MCP por OAuth: você entra,
confere quem pede o acesso e permite ou nega, sem copiar token. O acesso é sempre só de leitura e pode
ser revogado em Ajustes. A versão também corrige uma forma de contornar o limite de chamadas do MCP.

### Adicionado

- Integrações: Claude, ChatGPT e outros assistentes de IA se conectam ao servidor MCP por OAuth, sem
  copiar token. Uma tela mostra quem pede o acesso, sempre só de leitura, para você permitir ou negar.
- Integrações: Acesso por API lista os aplicativos conectados, com revogação imediata, e o endereço do
  servidor MCP.
- API: rotas `/mcp-connections`, `/api/auth/oauth2/*` e `/.well-known/oauth-*`, ativas somente com o
  MCP ligado. Migration `0049_mcp_oauth`.

### Alterado

- API: o `401` de `/mcp` passa a indicar no `WWW-Authenticate` onde pedir autorização.
- Dependências: Better Auth atualizado para 1.7.30.

### Segurança

- API: `/mcp` recusa lotes de chamadas JSON-RPC, que permitiam até 100 consultas contadas como uma só
  no limite de requisições.

### Notas de atualização

- Banco: a migration `0049_mcp_oauth` apenas cria sete tabelas novas, e nenhum dado existente muda. Faça
  um backup antes de atualizar e acompanhe `docker compose logs migrator`.
- Ambiente: nenhuma variável nova. `WEB_URL` e `BETTER_AUTH_URL` precisam ser os endereços públicos.
- Proxy: com o MCP ligado atrás de um login no proxy, libere os caminhos listados em `docs/mcp.md`.

## [0.25.0-beta.2] - 2026-12-19

Chega o servidor MCP, opcional e só de leitura, para assistentes de IA consultarem suas finanças com
os tokens de API. A versão também corrige Entradas e Saídas do extrato das contas e faturas sem valor
que apareciam como vencidas.

### Adicionado

- Integrações: servidor MCP opcional, com sete ferramentas de leitura para assistentes de IA como o
  Claude Code consultarem suas finanças. Usa os tokens de API e vem desligado.
- API: rota `/mcp`, no protocolo MCP e fora do OpenAPI, com limite próprio e erro `origin_not_allowed`.

### Corrigido

- Contas: Entradas e Saídas do extrato não se descontam mais quando há receita e despesa com a mesma
  data e forma de pagamento. O saldo e o resultado do mês já estavam certos.
- Cartões: uma fatura sem valor não aparece mais como Vencida depois do vencimento, e sim como
  Fechada.
- Dados demonstrativos: compras recorrentes em fatura não paga saem do filtro Em aberto e vão para
  Pagamento pela fatura. Rode `pnpm db:test-user` para recriar o usuário de teste.

### Notas de atualização

- Ambiente: adicionada a variável opcional `MCP_ENABLED` (padrão `false`). Para ativar o servidor MCP,
  defina `MCP_ENABLED=true` no `.env` e recrie a API com `docker compose up -d api`.
- Compose: o serviço `api` passa a receber `MCP_ENABLED`. Não há serviço, porta, volume ou migration
  adicional.
- API: com o MCP ligado, `/api/v1/mcp` aceita somente tokens de API. As demais rotas não mudam.

## [0.25.0-beta.1] - 2026-12-18

Chega o Acesso por API, com tokens para scripts e agentes de IA, só de leitura ou com escrita, e mais
formas de ordenar os lançamentos, com os próximos separados no topo da lista. A versão também corrige
compras recorrentes que sumiam de faturas com fechamento longo, valores de OFX com separador de milhar
e parceladas que passavam na confirmação em lote.

### Adicionado

- Integrações: Acesso por API em Ajustes, com tokens para scripts e agentes de IA, só de leitura ou
  com escrita, validade de 30 dias a 1 ano, renovação e revogação (#16, @vtnorton).
- API: rotas `/api-tokens`, autenticação `apiTokenBearer` nas operações financeiras e erros
  `api_token_read_only` e `api_token_operation_not_allowed`. Migration `0048_api_tokens`
  (#16, @vtnorton).
- API: as escritas feitas com token têm contagem própria no rate limit e não bloqueiam o uso da
  interface (#16, @vtnorton).
- Lançamentos: no computador, clicar em Descrição ou Valor no cabeçalho da tabela ordena a lista, e
  um segundo clique inverte a ordem. Vale também em contas, faturas, categorias e pessoas
  (#17, @vtnorton).
- Lançamentos: o seletor Ordenar por ganhou Menor valor, Descrição A–Z e Descrição Z–A, também no
  celular (#17, @vtnorton).
- API: filtro `timing` (`current` ou `upcoming`) em `GET /transactions` e `GET /transactions/export`.
- API: valores `name`, `nameDesc` e `amountAsc` no campo `sort` de `GET /transactions` e
  `GET /transactions/export` (#17, @vtnorton).

### Alterado

- Lançamentos: em Mais recentes, o que ainda não aconteceu fica em Próximos, um bloco recolhível no
  topo da lista, que passa a começar pelo último lançamento até hoje.
- API: sem o filtro `timing`, `sort=recent` (padrão) devolve os lançamentos até hoje e, depois deles,
  os próximos, também na exportação.
- Lançamentos: no celular, as ordens por valor, descrição e vencimento mostram uma lista corrida, com
  a data em cada lançamento, em vez de separar por dia (#17, @vtnorton).
- Ajustes: o aplicativo Android e o Companion ficam em um único card, com passo a passo para baixar,
  entrar por QR Code e ativar a captura de notificações.

### Corrigido

- Recorrências: compras no cartão com fechamento longo, como 21 dias úteis antes do vencimento, não
  somem mais das faturas, do limite, dos lançamentos, das despesas recorrentes e do saldo por pessoa.
- Visão geral: a comparação com o mês anterior, por categoria e por pessoa, inclui as compras
  recorrentes no cartão que entram na fatura dois ou três meses depois.
- Calendário: o fechamento da fatura aparece também quando cai dois meses antes do mês de referência.
- Caixa de entrada: capturas como `3x R$ 40,00` ou `12x sem juros` ficam fora da confirmação em lote.
- Importação: valores de OFX com separador de milhar, como `-1.234,56`, são lidos por inteiro.
- Textos: nomes de juros e multa e iniciais de avatar não cortam mais um emoji ao meio.

### Notas de atualização

- Banco: a migration `0048_api_tokens` cria a tabela `api_tokens` e o enum `api_token_permission`, sem
  alterar registros existentes. Faça backup do PostgreSQL antes de atualizar e acompanhe
  `docker compose logs migrator`; desfazer a migration exige restaurar o backup anterior.
- API: adicionadas as rotas `/api-tokens`. As sessões e os tokens do Companion funcionam como antes.
- Ambiente: nenhuma variável nova. Os tokens de API usam `DEVICE_TOKEN_SECRET`; trocar esse segredo
  também os invalida.
- API: `sort` aceita valores novos e opcionais. Em `GET /transactions` e na exportação, a ordem padrão
  `recent` agora põe os lançamentos futuros não baixados depois dos demais; integrações que dependem da
  ordem por data podem usar `oldest` ou separar os grupos com `timing`. Sem migration, variável de
  ambiente ou alteração no Compose.

## [0.24.0] - 2026-12-16

Chega a base para o aplicativo Android, com pareamento por QR Code, API versionada e sessões
próprias, além da confirmação em lote de capturas sugeridas na Caixa de entrada. A versão também
traz o modo Preto AMOLED, o fundo colorido opcional e ações rápidas recolhíveis na Visão geral,
baixa por deslize no celular, regras unificadas entre Notificações e Precisa de atenção e corrige o
Resultado do mês, que deixa de contar transferências.

### Adicionado

- Integrações: pareamento do aplicativo Android em Ajustes, por QR Code ou pelo botão Abrir no app
  neste celular, com gestão e encerramento das sessões pareadas.
- Caixa de entrada: confirmação em lote de capturas sugeridas por regras com revisão prévia
  selecionável e proteção contra duplicatas, faturas pagas e limite do cartão (#15, @adayanecoutinho).
- Caixa de entrada: tratar a última captura pendente mostra Tudo em dia, com um brilho curto.
- Preferências > Aparência: opção Preto AMOLED no modo escuro, com fundo preto puro e cartões quase
  pretos em qualquer tema escuro.
- Preferências > Aparência: opção Fundo colorido na Visão geral, que liga ou desliga a cor do tema
  no topo da página inicial.
- Visão geral: no computador, as ações rápidas do topo podem ser recolhidas num único botão + e o
  estado é lembrado na conta.
- Visão geral: um mês passado com resultado positivo mostra Mês fechado no azul, com uma faixa de
  luz na primeira visita.
- Lançamentos: no celular, deslizar um lançamento em aberto para a direita abre a baixa, com
  vibração ao passar do ponto.
- Metas: o aporte que conclui uma meta comemora com confete nas cores do tema.
- API: prefixo `/api/v1/*`, sessões Bearer assinadas (`sessionBearer`), rotas `/mobile-pairing` e
  `/api/auth/mobile/pair/exchange` e header `Idempotency-Key`. Migration `0044_mobile_auth_and_idempotency`.
- API: rotas `GET /inbox/suggested-confirmations` e `POST /inbox/confirm-suggested` com suporte a
  `Idempotency-Key` (#15, @adayanecoutinho).
- API: variáveis de ambiente `API_RATE_LIMIT_ENABLED` e `API_RATE_LIMIT_MULTIPLIER` para ajustar ou
  desativar o rate limit de mutações em automações, mantendo os limites de autenticação ativos
  (#12, @andrericos).
- API: campos `dashboardAtmosphere`, `amoledDark` e `dashboardQuickActionsExpanded` em `/preferences`.
  Migrations `0045_dashboard_atmosphere`, `0046_amoled_dark` e `0047_dashboard_quick_actions`.
- API: campo `exceededAmount` nas notificações de orçamento de `GET /notifications`.

### Alterado

- Cartões: o seletor de pessoa no gráfico Gastos do cartão agora filtra a curva diária, o total, o
  maior gasto e os valores acumulados pela pessoa selecionada.
- API: cada item de `cycleSpending.peopleComparisons` em `/cards` passa a incluir `openingAmount`,
  `peakDay` e `daily`.
- Regra 50/30/20: layout da página, seletor de pilares, lista de lançamentos e gráfico ajustados
  para telas menores.
- Visão geral: o topo ganhou a cor do tema, com barra de navegação transparente ao abrir e, no modo
  claro, cabeçalho mais escuro e contorno suave nos cartões do tema OpenMonetis.
- Visão geral: ao trocar de mês, os números dos indicadores rolam até o novo valor, sem piscar o
  carregamento.
- Notificações e Precisa de atenção: mesmas regras de prazo, gravidade, ordem e valor acima do
  limite em orçamentos estourados; na central, a seção de vencidos passa a se chamar Urgente.
- Ajustes > Dados da conta: excluir o acesso e apagar os dados financeiros exigem segurar o botão;
  apagar os dados usa o tom de atenção, para não se confundir com a exclusão.
- Interface: botões de ação principais ganharam acabamento em relevo, com brilho no topo e sombra
  leve; os ícones dos widgets da Visão geral ficaram escuros como os títulos.
- Interface: barra de progresso com ponta sólida, seletor de mês arredondado no computador, vidro
  fosco com realce do tema nos menus e pontilhado suave no topo da Visão geral.
- Interface: botões de copiar confirmam com um ✓ no próprio botão, e o olho do modo privacidade
  troca de ícone com transição.
- Gráficos: barras verticais com cantos arredondados e brilho suave, e as pilhas lidas como uma
  barra só.
- Aparência: trocar o modo pelo botão de tema espalha o novo tema em círculo a partir dele.
- Pagamentos: o confete ao pagar uma fatura ou conta passa a usar as cores do tema.
- Pessoas: nova arte para o avatar padrão, também usado como ícone de origem na Caixa de entrada.
- Novidades: aviso do canal beta redesenhado, com a versão instalada.

### Corrigido

- Visão geral: o Resultado do mês volta a ser receitas menos despesas; transferências para contas
  fora do saldo, como uma reserva, passam a afetar só o Saldo previsto.
- Interface: o botão de ação principal voltou a mostrar o anel de foco na navegação por teclado.

### Notas de atualização

- Banco: as migrations `0044_mobile_auth_and_idempotency`, `0045_dashboard_atmosphere`,
  `0046_amoled_dark` e `0047_dashboard_quick_actions` criam as tabelas `mobile_pairing_codes` e
  `idempotency_keys` e adicionam em `user_preferences` as colunas booleanas `dashboard_atmosphere`
  (padrão `true`), `amoled_dark` (padrão `false`) e `dashboard_quick_actions_expanded` (padrão
  `true`), sem alterar registros existentes. Faça backup do PostgreSQL antes de atualizar e
  acompanhe `docker compose logs migrator`; desfazer as migrations exige restaurar o backup anterior.
- Ambiente: adicionadas as variáveis opcionais `API_RATE_LIMIT_ENABLED` (padrão `true`) e
  `API_RATE_LIMIT_MULTIPLIER` (padrão `1`). Os limites de autenticação (`/api/auth/*` e
  `/api/auth/mobile/*`) permanecem sempre ativos. Para aplicar alterações feitas no `.env`, recrie o
  serviço `api` (`docker compose up -d --no-deps --force-recreate api`).
- Compose: `compose.yml` passa a repassar `API_RATE_LIMIT_ENABLED` e `API_RATE_LIMIT_MULTIPLIER`
  para o serviço `api` com os padrões `true` e `1`, sem exigir alterações em instalações existentes.
- API: adicionados o prefixo `/api/v1/*`, a autenticação `sessionBearer` para clientes nativos e as
  rotas `/mobile-pairing`, `/api/auth/mobile/pair/exchange`, `GET /inbox/suggested-confirmations` e
  `POST /inbox/confirm-suggested`. O header opcional `Idempotency-Key` é aceito em
  `POST /transactions`, `POST /inbox/{id}/confirm` e `POST /inbox/confirm-suggested`, retornando
  `409` em caso de reuso com payload diferente. `/preferences` inclui os campos opcionais
  `dashboardAtmosphere`, `amoledDark` e `dashboardQuickActionsExpanded`; `/cards` inclui
  `openingAmount`, `peakDay` e `daily` em `cycleSpending.peopleComparisons`; e `GET /notifications`
  inclui `exceededAmount` em notificações de orçamento. Mudanças retrocompatíveis; clientes
  existentes não exigem adaptação.

## [0.23.0] - 2026-12-06

Chega a Regra 50/30/20 com página dedicada, classificação em Lançamentos e widget no Painel mensal,
além de acordos parcelados mais completos em Dívidas com entrada opcional, edição individual de
parcelas e integração ao fluxo de caixa. A versão também aprimora Despesas parceladas e a evolução
por forma de pagamento em Pessoas, refina o painel e a barra de navegação e corrige casos de borda
em Orçamentos, domínio e contratos da API.

### Adicionado

- Regra 50/30/20: nova tela em Finanças para acompanhar Essenciais, Desejos e Poupança, com metas
  personalizáveis, triagem rápida, evolução de 6 meses e widget no Painel mensal.
- Lançamentos: classificação opcional na regra 50/30/20 em despesas, parcelas, recorrências e
  transferências, com sugestões, filtro dedicado e classificação em lote.
- Dívidas: acordos parcelados aceitam entrada opcional e edição individual de valor e vencimento
  das parcelas em aberto (#11, @asventura96).
- Dívidas: parcelas pendentes de acordos passam a integrar Lançamentos, Contas a pagar, Calendário,
  Visão geral, Compromissos, Orçamentos e Distribuição (#11, @asventura96).
- Despesas parceladas: a antecipação de parcelas no cartão passa a aceitar o valor final informado
  pelo banco, calculando automaticamente o desconto como ajuste na fatura.
- Despesas parceladas: nova opção Ocultar quitadas na lista de compras parceladas.
- API: rotas `/budget-rule`, `/budget-rule/settings`, `/budget-rule/classify`,
  `PATCH /transactions/bulk/budget-bucket` e filtro `budgetBucket` em `/transactions`. Migration
  `0043_budget_rule`.
- API: `PATCH /debts/{id}/agreement/installments`, entrada e parcelas em `POST /debts/{id}/agreement`,
  `isDownPayment` e campos de dívida em `/bills`. Migration `0042_debt_agreement_installments`.
- API: `finalAmount` alternativo a `discount` em
  `POST /reports/installments/{seriesId}/anticipations`, e `originalEndPeriod` e `originalPeriod`
  em `GET /reports/installments`.

### Alterado

- Pessoas: o gráfico Evolução (últimos 6 meses) agora subdivide cada barra por forma de pagamento,
  com legenda e detalhamento no tooltip.
- API: cada item de `history` em `GET /people/{id}/summary` passa a incluir `paymentMethods` com o
  valor por forma de pagamento no mês.
- Visão geral: grade de widgets agora se adapta sem deixar espaços vazios, o card Precisa de
  atenção recebeu acabamento neutro mais limpo e Contas a pagar e Faturas exibem datas relativas
  de pagamento e o status Tudo certo.
- Visão geral: os cartões de métricas ganharam comparação com o mês anterior alinhada nas pontas e
  área de clique ampliada no atalho de lançamentos.
- Navegação: itens inativos da barra superior usam tom mais discreto e a seção ativa ganha maior
  contraste em todos os temas.
- Interface: barras de progresso padronizadas na mesma altura em todo o aplicativo e percentual de
  orçamentos movido para o lado da categoria no widget do painel.
- Despesas parceladas: compras antecipadas exibem o término real com o prazo original riscado e
  sinalizam cada parcela antecipada nos detalhes.
- Despesas parceladas: a simulação de quitação considera apenas parcelas futuras e o selo Quitada
  ganha destaque visual.

### Corrigido

- Orçamentos: limites em categorias principais passam a somar gastos das subcategorias, tirá-las
  de Categorias sem limite e deduplicar sublimites no resumo (#10, @polkorny).
- Financeiro: corrigidos casos de borda em arredondamentos, faturas com estorno entre pessoas,
  datas de fechamento, séries recorrentes e exibição de valores.
- API: validação reforçada para datas reais, valores com até duas casas decimais, caminhos de logos
  e avatares, `PATCH` sem campos e calendários sem dias úteis (`CALENDAR_NO_BUSINESS_DAY`).
- Novidades: instalações no canal beta passam a avisar apenas sobre pré-releases beta posteriores,
  ignorando versões estáveis.
- Novidades: botão Ver notas completas no aviso de atualização agora fica alinhado à direita do
  card.

### Notas de atualização

- Banco: as migrations `0042_debt_agreement_installments` (cria `debt_agreement_installments` e
  preenche automaticamente as parcelas dos acordos já cadastrados) e `0043_budget_rule` (cria o
  enum `budget_bucket`, a tabela `budget_rule_settings` e a coluna opcional `budget_bucket` em
  `transactions` e `recurring_transaction_rules`) são aplicadas na inicialização. Faça backup do
  PostgreSQL antes de atualizar e acompanhe `docker compose logs migrator`; desfazer as migrations
  exige restaurar o backup anterior.
- API: adicionadas `/budget-rule`, `/budget-rule/settings`, `/budget-rule/classify`,
  `PATCH /transactions/bulk/budget-bucket` e `PATCH /debts/{id}/agreement/installments`; incluídos
  `budgetBucket` em lançamentos e filtros de `GET /transactions` e `GET /transactions/export`,
  `paymentMethods` em `GET /people/{id}/summary`, `originalEndPeriod` e `originalPeriod` em
  `GET /reports/installments`, `finalAmount` em `POST /reports/installments/{seriesId}/anticipations`,
  `downPaymentAmount`, `downPaymentDueDate`, `installments` e `isDownPayment` em acordos de dívidas
  e campos opcionais de dívida em `/bills`. Contratos de escrita passaram a recusar parcelas
  vencidas ou do mês atual em `POST /reports/installments/payoff-simulations`
  (`400 installment_payoff_invalid_selection`), datas impossíveis ou com ano abaixo de `1000`,
  valores com mais de duas casas decimais, logos/avatares fora de `/logos/`, `/avatars/` ou
  HTTP(S), `PATCH` sem campos e calendários sem dias úteis (`400 CALENDAR_NO_BUSINESS_DAY`).
  Clientes com validação estrita devem aceitar os novos campos e respeitar essas restrições.

## [0.22.0] - 2026-11-29

Chega o suporte a pré-releases beta com canal isolado no Docker, GitHub Pre-release e instaladores,
além do aviso de atualizações na tela Novidades. O card Precisa de atenção na Visão geral também
recebe um refinamento visual para destacar itens urgentes de forma mais sutil.

### Adicionado

- Releases: suporte a versões beta `X.Y.Z-beta.N` com canal isolado no Docker, GitHub Pre-release,
  instaladores (`OPENMONETIS_CHANNEL=beta`) e aviso de atualizações na tela Novidades.
- API: campo `isPrerelease` em `GET /releases` e suporte a versões `-beta.N` no contrato `SemanticVersion`.

### Alterado

- Visão geral: o card Precisa de atenção ganhou borda e destaque mais sutis nos itens urgentes,
  sem repetir o rótulo Urgente em cada cartão.

### Notas de atualização

- API: `GET /releases` passa a incluir `isPrerelease` em cada item e `SemanticVersion` passa a
  aceitar versões `X.Y.Z-beta.N`. Clientes com validação estrita devem aceitar o novo campo e o
  formato de pré-release.

## [0.21.0] - 2026-11-28

Chega a tela de Dívidas, com juros e multa na baixa de contas vencidas, pagamentos parciais e
acordo parcelado. Transferências passam a se repetir e podem deixar a conta negativa quando
permitido, e a Caixa de entrada e a importação de extratos conciliam lançamentos já registrados
em vez de duplicá-los.

### Adicionado

- Dívidas: nova tela em Finanças › Dívidas para acompanhar contas vencidas, com juros, pagamentos
  parciais e acordo parcelado (#7, @asventura96).
- Baixas: ao pagar uma conta vencida, juros e multa opcionais viram um lançamento separado na
  categoria Juros e multas (#7, @asventura96).
- Transferências: podem se repetir de semanal a anual, com prazo final opcional e confirmação de
  cada ocorrência (#5, @Welington98).
- Lançamentos recorrentes: nova frequência Quinzenal, a cada 14 dias (#5, @Welington98).
- Contas: nova opção Permitir saldo negativo, que aceita transferências mesmo sem saldo na origem
  (#9, @agdc04).
- Transferências: as listas de origem e destino mostram o saldo atual de cada conta (#9, @agdc04).
- Caixa de entrada: capturas podem ser conciliadas com lançamentos já registrados, sem duplicar, e
  a lista sinaliza as que têm correspondência (#6, @Welington98).
- Importação de lançamentos: linhas que já existem na conta ou no cartão são conciliadas em vez de
  duplicadas (#4, @Welington98).
- Importação de lançamentos: cada linha pode ter a própria forma de pagamento e virar
  transferência com outra conta (#4, @Welington98).
- Menu do usuário: novo item Apoiar o projeto, que abre o GitHub Sponsors do OpenMonetis.
- API: rotas `/debts` e campo `lateCharge` nas baixas e no pagamento de contas. Migrations
  `0040_late_charges` e `0041_debts`.
- API: transferências recorrentes em `POST /transactions` e frequência `biweekly`. Migration
  `0038_recurrence_biweekly`.
- API: campo `allowNegativeBalance` nas contas. Migration `0039_account_negative_balance`.
- API: `GET /inbox/{id}/matches`, `GET /inbox/matches`, `POST /inbox/{id}/unlink` e campo
  `resolution` nas capturas. Migration `0036_inbox_reconciliation`.
- API: `POST /transactions/imports/matches` e, por linha da importação, `paymentMethod`,
  `resolution` e `type: "transfer"`. Migration `0037_import_reconciliations`.

### Alterado

- Orçamentos, painel e relatórios deixam de contar como despesa os pagamentos de dívidas já
  registradas (#7, @asventura96).
- Conciliação: encontra contas pagas com juros e multa pelo total debitado e também concilia
  pagamentos de dívidas (#7, @asventura96).
- Transferências: o formulário mostra origem e destino em dois cartões com a cor de cada conta, e
  o aviso de saldo insuficiente indica a opção Permitir saldo negativo (#9, @agdc04).
- Contas: a confirmação de exclusão avisa que as transferências avulsas e recorrentes com outras
  contas também são removidas (#5, @Welington98).
- Estabelecimentos: a busca de logo aceita o site da marca e mostra até 16 logos.
- Lançamentos recorrentes: a lista de frequências mostra a cadência de cada opção.
- Ajustes: no celular, a página abre numa lista de seções, cada uma em página própria.
- Ajustes: ações de Perfil, Segurança e Dados da conta reorganizadas e alinhadas no celular.
- API: `GET /establishments/logo/search` devolve até 16 resultados, antes 12.

### Corrigido

- Transferências: editar só a descrição ou a data de uma transferência de conta negativa deixa de
  ser recusado por saldo insuficiente (#9, @agdc04).
- Importação de lançamentos: reenviar a mesma planilha XLSX marca como Já importado as linhas que
  entraram antes.
- Importação de lançamentos em cartão: linhas já importadas deixam de contar no limite do cartão.
- Importação de lançamentos: o selo Já importado e o texto de categoria vazia na revisão voltam a
  aparecer no lugar certo.
- Caixa de entrada: a revisão de uma captura deixa de oferecer a opção Recorrente, que terminava
  em erro.
- Ajustes: as listas de conta e cartão padrão e os ícones das seções ficam alinhados.
- Celular: listas com busca em folha de seleção, como a de categorias, voltam a rolar.
- API: corpo JSON malformado ou vazio responde `400 invalid_request` em vez de `500`.

### Notas de atualização

- Banco: seis migrations, de `0036` a `0041`. A `0036_inbox_reconciliation` desvincula capturas
  duplicadas ligadas ao mesmo lançamento, mantendo-as como processadas; as demais só acrescentam
  tabelas, colunas, valores de enum e a categoria Juros e multas para cada usuário. Faça backup
  antes de atualizar e acompanhe `docker compose logs migrator`.
- API: lançamentos aceitam as origens `lateCharge`, `debtPayment` e `recordedDebtPayment` e trazem
  `lateChargeAmount` e `lateChargeSource`; capturas trazem `resolution` e contas
  `allowNegativeBalance`. Clientes com validação estrita devem aceitar os novos valores e campos.
- Ambiente e Compose: sem mudanças.

## [0.20.1] - 2026-11-23

O aplicativo instalado pelo Firefox para Android volta a abrir como aplicativo, com o manifesto
estático e os atalhos no ícone, e a barra de status passa a usar a cor principal do tema. O tema
salvo é aplicado antes da primeira pintura mesmo em conexões lentas, e a Caixa de entrada e a
Distribuição financeira recebem ajustes visuais.

### Alterado

- Caixa de entrada: em **Por origem**, cartões e contas ficam direto no card, alinhados ao
  cabeçalho, em vez de numa caixa interna, com o logo ou o ícone num círculo e textos em cinza
  neutro.

### Corrigido

- Distribuição financeira: o valor de **Taxa de poupança** tem o mesmo tamanho dos demais
  indicadores, em vez do tamanho de legenda.
- Aparência: ao abrir ou recarregar uma página, o tema salvo é aplicado antes de qualquer parte da
  tela aparecer. Em conexões lentas, o primeiro quadro podia surgir sem o tema e piscar o padrão
  antes de trocar.
- Celular: o aplicativo instalado volta a abrir sozinho, como um aplicativo, e não como atalho do
  navegador. O manifesto voltou a ser o arquivo estático da 0.19.0, com os atalhos no ícone, agora
  com a cor laranja do OpenMonetis, e o link é enviado com as credenciais de login. Quem instalou o
  aplicativo pela 0.20.0 precisa remover o atalho e instalar de novo.
- Celular: a barra de status passa a usar a cor principal do tema escolhido no Chrome, no
  navegador e no aplicativo instalado. O Firefox para Android e o aplicativo instalado no iPhone
  não seguem o tema: no aplicativo instalado pelo Firefox, a barra fica na cor laranja do
  OpenMonetis.

## [0.20.0] - 2026-11-22

O tema claro padrão fica branco sobre o fundo areia e todos os campos de formulário passam a ter o
mesmo visual. No celular, a barra inferior vira só ícones com o botão **Novo** no centro, que
também cria anotações, e as barras do sistema acompanham o tema do aplicativo. A calculadora ganha
histórico, **Precisa de atenção** passa a mostrar tarefas com prazo e a comparação de faturas por
pessoa conta a parte de cada um nas compras divididas.

### Adicionado

- Desenvolvimento: `pnpm db:test-user` cria ou recria o usuário de teste local, Pumita Rodriguez
  (`teste@openmonetis.local`, senha `openmonetis-teste`) com seis meses de dados demonstrativos até o
  mês atual e um avatar do catálogo do app. O comando só roda fora de produção e contra o banco
  local; ver `docs/testing.md`.
  Nos dados demonstrativos (`pnpm db:seed`), Marina Oliveira e Eduardo Lima deixam de aparecer com
  o avatar um do outro.
- Calculadora: o botão **Histórico** no visor mostra as 20 últimas contas, da mais recente para a
  mais antiga. Tocar em uma conta traz o resultado de volta ao visor, de onde é possível continuar
  calculando ou usar o valor no formulário. O histórico fica salvo só neste navegador, aparece
  desfocado no modo de privacidade e é apagado em **Limpar histórico** ou ao sair da conta.
- Visão geral: **Precisa de atenção** passa a listar as tarefas pendentes das Anotações com prazo
  vencido (urgente, como **Tarefa atrasada**) ou nos próximos sete dias, com atalho para as
  anotações. O cartão ganha um selo com a contagem e um brilho discreto na cor do item mais
  urgente, e o vermelho fica reservado ao que já venceu.

### Alterado

- Tema padrão (OpenMonetis claro): cards, janelas, painéis laterais e folhas passam a ser brancos
  sobre o fundo areia, e os campos de formulário, seletores, botões de contorno, a aba ativa, o
  botão dos interruptores, a barra de navegação por mês e os submenus do cabeçalho acompanham o
  branco; a barra do cabeçalho continua translúcida sobre o fundo areia. As bordas de cards e
  campos ficam mais suaves, as áreas secundárias passam de bege para um cinza quente discreto e os
  destaques de seleção usam o coral sobre branco. Os demais temas não mudam.
- Formulários: todos os campos (texto, valor, datas, listas, seletores de categoria, etiquetas,
  ícone e logo, caixas de seleção, anexos) e as linhas com interruptor têm o mesmo fundo, a mesma
  borda e os mesmos cantos, e escurecem a borda da mesma forma ao passar o ponteiro, sem cobrir o
  vermelho de um campo com erro. As opções escolhidas em listas de cartões (escopo de edição,
  parcelas, períodos, orçamentos a copiar) usam a borda coral sobre o mesmo destaque, e os quadros
  informativos dentro dos formulários usam um único tom neutro.
- Lançamentos: **Exportar** fica branco como os demais botões da barra de ações, e **Filtros**
  ganha um leve tom coral para se destacar.
- Cabeçalho: a sombra dos submenus deixa de ser cortada em um retângulo acinzentado ao redor do
  painel.
- Celular: a barra inferior mostra só os ícones, em cinco colunas iguais, e o botão **Novo** fica
  exatamente no centro da tela; leitores de tela continuam anunciando o nome de cada destino. Os
  ícones passam de 20 para 24 px, e o destaque da aba ativa e o botão **Novo**, de 48 × 28 para
  60 × 36 px.
- Celular: o zoom com dois dedos e com toque duplo fica desativado no aplicativo.
- Celular: o botão **Novo** da barra inferior também cria anotações. **Nova anotação** aparece
  abaixo de despesa, receita e transferência, separada por um divisor, e a folha passa a se chamar
  **Novo**.
- O atalho da barra inferior para a Caixa de entrada passa a se chamar **Caixa de entrada**, como
  no menu e na página, em vez de **Capturas**.
- Celular: na Caixa de entrada, **Descartar** e **Revisar** ficam lado a lado, com a mesma largura,
  ocupando toda a largura do card e 44 px de altura (**Restaurar** e o ícone de excluir em
  vermelho, nas descartadas; nas confirmadas, **Excluir** em vermelho na largura toda). Os
  detalhes abrem com um toque na parte de cima do card (nome, hora e texto da notificação),
  indicada por uma seta ao lado do nome; o ícone de olho, que se confundia com o de ocultar
  valores, sai do celular.
- Celular: os cards de Orçamentos seguem o padrão de Contas e Cartões, com **Editar**,
  **Lançamentos** e o menu de mais ações na mesma linha, todos com 44 px de altura. O botão
  **Detalhes**, que abre o lançado e o previsto, passa para a linha do saldo restante.
- Celular: Metas, Anotações e Pessoas adotam o mesmo rodapé de ações dos demais cards, e as ações
  do rodapé de todos os cards passam a usar um único estilo.

### Corrigido

- Celular: trocar de página não pisca mais. A página nova aparecia, sumia e voltava a surgir logo
  depois da transição, e na troca entre abas o fundo aparecia por um instante entre as duas telas.
- Celular: as barras do sistema acompanham o modo e o tema do aplicativo, mesmo quando o navegador
  ou o celular estão em outro modo. A página guardava uma segunda cor, clara e fixa, que podia
  prevalecer na barra de status. O manifesto do aplicativo instalado, de onde o Firefox tira a cor
  das barras e o Chrome a da barra de navegação, passa a trazer a cor do tema em uso, em vez de um
  claro fixo; o navegador aplica a mudança ao reabrir o aplicativo.
- Celular: no menu de navegação, **Ajustes** fica alinhado aos demais itens, com o divisor reto, e
  a barra inferior se recolhe enquanto o menu está aberto, em vez de aparecer através dele.
- Cartões: o card **Gastos do cartão** não passa mais da borda no celular. O gráfico, os valores e a
  legenda ficavam mais largos que o card e eram cortados à direita. A comparação com a fatura
  anterior vira uma frase só. O maior gasto e as parcelas de outras datas ficam em linhas de rótulo
  e valor no celular e, em telas largas, em pares compactos ao lado do total, sem o espaço vazio que
  separava rótulo e valor. A legenda fica centralizada, quebrando em duas linhas quando falta
  espaço.
  O marcador de **Fatura anterior** passa a ser tracejado como a linha que representa.
- Cartões: a comparação com a fatura anterior por pessoa passa a contar compras e recorrências
  divididas pela parte de cada um. Antes, uma assinatura dividida, como uma Netflix repartida entre
  duas pessoas, contava inteira para quem a cadastrou, e o seletor de pessoa nem aparecia quando
  essa era a única forma de outra pessoa ter gastos no cartão. O total da fatura não muda.
- Compromissos futuros: em **Parcelamentos que terminam**, cada compra ocupa duas linhas (nome e
  valor; data de término), e o card não corta mais a data nem o valor em telas estreitas.

### Notas de atualização

- API: em `GET /dashboard/attention` (`DashboardAttention`), `kind` de cada item e
  `unavailableSources` aceitam o novo valor `task`, para tarefas pendentes das Anotações com prazo
  vencido ou nos próximos sete dias. Clientes com validação estrita da resposta devem aceitar o
  novo valor. Não há migrations nem mudanças de ambiente ou Compose.

## [0.19.0] - 2026-11-20

Experiência de aplicativo no celular com PWA instalável, temas próprios para o modo claro e para o
escuro, anexos em anotações e imagens coladas direto nos formulários. Transferências entre contas
aparecem como um único lançamento, e a interface ganha uma rodada de acessibilidade: campos com
nome para leitores de tela, região principal e títulos corretos, contraste nos controles marcados e
cards de indicadores com o mesmo visual em todo o app.

### Adicionado

- Celular: bottom sheets (novo lançamento, filtros, listas de opções, seletores de data e de
  registro, atalho da barra inferior) fecham ao arrastar para baixo, e o menu de navegação fecha
  ao arrastar para a direita. Uma alça no topo indica o gesto; o botão de fechar continua lá, e
  alterações não salvas ainda pedem confirmação antes de descartar.
- Celular: em Contas, Cartões, Categorias, Pessoas, Metas, Orçamentos, Etiquetas, Anotações e
  Lançamentos recorrentes, a ação de criar vira um botão flutuante acima da barra inferior, ao
  alcance do polegar, e desce junto com a barra quando ela se esconde na rolagem.
- Celular: a revisão da importação de extrato mostra cada lançamento num cartão com descrição,
  pessoa e categoria editáveis, em vez de uma tabela com rolagem lateral.
- Aplicativo instalado: atalhos para Lançamentos, Caixa de entrada e Contas no ícone, com idioma e
  descrição no manifesto.
- Aplicativo instalado: abre mais rápido e, sem internet, mostra uma tela própria que volta sozinha
  quando a conexão retorna. Só os arquivos do aplicativo ficam salvos no aparelho; páginas e dados
  financeiros sempre vêm do servidor. Uma nova versão aparece num aviso com **Atualizar**, sem
  recarregar no meio de um formulário.
- Aplicativo instalado: puxar a tela para baixo no topo atualiza os dados exibidos, e no iPhone
  arrastar a partir da borda esquerda volta para a tela anterior.
- Aplicativo instalado no iPhone: tela de abertura com o símbolo do OpenMonetis no tema claro e
  no escuro, no lugar da tela branca.
- Aplicativo instalado: o número de notificações não lidas aparece no ícone.
- Celular: o menu ganha **Instalar o app**, com o ícone do OpenMonetis, que instala com um toque
  no Android e mostra o passo a passo no iPhone; a opção some quando o app já está instalado.
- Celular: transições entre telas como num aplicativo. A tela de detalhe entra pela lateral, voltar
  a faz sair e as abas da barra inferior trocam com um esmaecimento curto; topo e barra inferior
  ficam parados. Mudar filtros, mês ou busca não anima.
- Celular: ao rolar, o título da página passa para a barra superior; tocar nele, ou na aba já
  aberta da barra inferior, volta ao topo.
- Celular: uma faixa avisa quando a conexão cai, e um aviso confirma quando ela volta.
- Celular: vibração curta ao armar o puxar para atualizar, fechar um painel arrastando e abrir a
  escolha do atalho (Android).
- Anotações: notas, listas e tarefas aceitam anexos em PDF, JPEG, PNG ou WebP. Ao criar, os
  arquivos são enviados junto com a anotação; ao editar ou nos detalhes, são enviados e removidos
  na hora, numa grade com miniaturas e pré-visualização. O cartão mostra quantos anexos a anotação
  tem, anotações arquivadas ficam só para consulta, e ao excluir uma anotação os arquivos que não
  estão em nenhum lançamento são apagados. Com o formulário ou os detalhes abertos, uma imagem
  copiada (como um print) pode ser colada com Ctrl+V em qualquer ponto, e colar texto nos campos
  continua funcionando normalmente.
- Lançamentos: no formulário de nova receita, despesa ou edição, uma imagem copiada (como um print)
  pode ser colada com Ctrl+V em qualquer campo para virar anexo. A seção "Etiquetas, anotações e
  anexos" abre sozinha para mostrar o arquivo adicionado.
- Ajustes > Preferências: temas inspirados em temas de terminal, escolhidos à parte para o modo
  claro e para o escuro. No claro: OpenMonetis, Absolutely (fundo creme e laranja no estilo do
  Claude), Catppuccin Latte, Everforest Light, Flexoki Light, GitHub (Light, Light High Contrast,
  Light Colorblind e Light Legacy), Rosé Pine Dawn e Tokyo Night Day; no escuro: OpenMonetis,
  Absolutely (grafite quente e laranja no estilo do Claude), Catppuccin Mocha, Everforest Dark,
  Flexoki Dark, GitHub (Dark, Dark Dimmed, Dark High Contrast, Dark Colorblind e Dark Legacy),
  Gotham, Gruvbox Dark, Jellybeans, Monokai Classic, Moonfly, Nord, Posterpole (padrão e Gray),
  Rosé Pine Moon, Terminal (preto, âmbar e verde-fósforo, com cantos retos e todo o texto em fonte
  monoespaçada), Tokyo Night (Night, Storm e Moon) e Vesper.
  Claro e escuro aparecem lado a lado, cada um num card com uma miniatura do tema nas cores, fonte
  e cantos reais e o seletor logo abaixo, e um selo indica o modo em uso; clicar na miniatura
  também abre a lista, cada opção mostra uma amostra do tema e, ao navegar pela lista com o mouse
  ou as setas, a miniatura mostra o tema destacado antes da escolha; famílias com várias
  variantes, como GitHub e Tokyo Night, aparecem agrupadas sob o próprio nome. Receitas continuam
  verdes e despesas vermelhas, exceto nos temas GitHub Colorblind, que usam azul e laranja como o
  próprio GitHub faz para daltonismo; os textos mantêm contraste mínimo de 4,5:1 e as séries dos
  gráficos 3:1, verificados em todos os temas a cada execução dos testes, e fora do tema
  OpenMonetis o símbolo do logo fica monocromático. O guia `docs/themes.md` descreve como adicionar
  um tema e as regras de contraste.
- Aparência ao alcance: o botão de tema do cabeçalho virou um menu com Sistema, Claro e Escuro,
  mostra o tema em uso e leva a Preferências para trocá-lo; a busca (Ctrl K ou ⌘K) encontra modos
  e temas pelo nome, e escolher um tema do outro modo já muda para ele. Em Preferências, o modo
  virou um seletor compacto de uma linha e modo e temas passam a ser salvos na hora, como no
  cabeçalho e na busca, enquanto as demais preferências continuam valendo ao salvar; ao escolher
  um tema, a página sugere usar o par dele no outro modo (Catppuccin Latte com Mocha, por
  exemplo). Trocar de modo ou tema faz uma transição curta, desligada para quem pede menos
  movimento no sistema. Quando o dispositivo pede mais contraste, Preferências sugere o GitHub
  High Contrast nos dois modos, com opção de dispensar a sugestão.

### Alterado

- Os cards de indicadores dos relatórios (Calendário, Distribuição financeira, Parcelamentos,
  Metas, Tendências e outros) seguem o mesmo visual dos indicadores da visão geral: rótulo discreto
  com ícone, valor em destaque e contexto logo abaixo.
- Telas com seletor de mês: a barra de mês fixa ocupa toda a largura, com fundo translúcido, em vez
  de uma pílula que deixava os cards aparecerem pelas laterais ao rolar. Navegando pelo teclado, o
  campo em foco não fica mais escondido atrás do topo e da barra de mês.
- Interruptores e opções marcadas ganham um contorno mais escuro, que se destaca também nos temas
  claros.
- Textos de carregamento e de busca usam reticências (…), e o tamanho dos anexos aparece no
  formato brasileiro (1,5 MB).
- Celular: no menu, o botão de privacidade diz **Ocultar valores** ou **Mostrar valores**.
- Visão geral: **Restaurar organização padrão** usa o mesmo nome no botão, na dica e na
  confirmação.
- Lançamentos: uma transferência entre contas aparece como um único lançamento, com os logos das
  duas contas lado a lado e a indicação de origem → destino, em vez de duas linhas de saída e
  entrada. Filtrando por uma das contas, ou no extrato da conta, continua aparecendo só o lado
  daquela conta, com o sinal de saída ou entrada.
- Celular: todos os botões, abas, itens de menu, listas e campos têm área de toque de pelo menos
  44 px; botões de ícone e caixas de seleção ganham uma área invisível ao redor, sem mudar o
  layout.
- Celular: linhas de lançamentos, itens de menu, dias do calendário e destinos da barra inferior
  respondem ao toque com um estado pressionado. A aba ativa da barra inferior ganha um destaque
  atrás do ícone, e **Novo** aparece como a ação principal.
- Celular: o topo das páginas fica mais compacto. Páginas principais não repetem o link para a
  visão geral, a descrição se limita a duas linhas e o conteúdo começa mais acima.
- Explicações antes só disponíveis ao passar o mouse (saldo de conta, fechamento variável do
  cartão, categorias automáticas, como ler os gráficos, média e variação em Tendências, ordem das
  regras da Caixa de entrada) abrem também com um toque. Os valores por pessoa das contas a pagar
  e das faturas no painel ganham um botão próprio no celular.
- A barra do sistema acompanha a cor de fundo do app no tema claro e no escuro.
- Avisos aparecem acima da barra inferior no celular, e os textos em caixa alta de cabeçalhos
  de data e de tabelas sobem para 12 px.
- Login e cadastro sugerem **Próximo** e **Entrar** no teclado do celular, e nomes de pessoa
  começam com maiúscula.
- Aplicativo instalado: textos da interface não são mais selecionados por toque longo, nem abrem
  prévia de link; campos, anotações e respostas da IA continuam copiáveis.

### Corrigido

- Leitores de tela encontram o conteúdo de cada página na região principal, separado do topo e da
  navegação, e navegam pela visão geral pelos títulos de cada widget.
- O gráfico de receitas, despesas e resultado da visão geral ganha uma tabela com os valores dos
  seis meses para leitores de tela; no modo privacidade os valores continuam ocultos.
- Leitores de tela anunciam o nome de cada campo do formulário de lançamento (data, forma de
  pagamento, cartão, conta, pessoa, repetição) e leem a mensagem de erro junto do campo.
- Visão geral: os logos das contas a pagar e das faturas deixam de ser links sem nome para teclado
  e leitores de tela; o nome ao lado continua levando ao mesmo lugar.
- A área de avisos é anunciada como "Notificações", em português.
- No widget de anotações da visão geral, uma falha ao salvar não mostra mais "Anotação criada".
- O zoom com dois dedos voltou a funcionar no celular.
- Os links de voltar e as trilhas de navegação no topo das páginas não recarregam mais o
  aplicativo inteiro.
- Cabeçalho, barra inferior e páginas respeitam o recorte da tela e o indicador inicial em
  aparelhos com entalhe, também com o celular deitado.
- Em Ajustes, um e-mail longo não empurra mais o conteúdo para fora da tela no celular.
- Celular: o formulário de anotação não espalha mais os campos pela altura da tela.
- Cabeçalho: os quatro menus de navegação abrem com o mesmo fundo translúcido; Lançamentos e
  Relatórios apareciam opacos, diferentes de Finanças e Organização. O fundo dos itens e botões ao
  passar o mouse, com o menu aberto ou na seção atual também é igual em todas as paletas, e um
  menu fechado não deixa mais o item marcado.

### Notas de atualização

- Banco: a migration `0035_user_palettes.sql` adiciona as colunas de texto `light_palette` e
  `dark_palette` a `user_preferences`, com padrão `openmonetis`; preferências existentes continuam
  com a aparência atual. A lista de temas válidos fica no domínio, então novos temas não exigem
  migration, e um tema retirado que ainda esteja salvo volta ao padrão na leitura.
- API: `UserPreferencesOutput` e `UpdateUserPreferencesInput` ganham `lightPalette` (11 valores,
  de `openmonetis` a `tokyoNight`) e `darkPalette` (24 valores, incluindo `absolutely`,
  `monokai`, `nord`, `terminal`, `vesper`, `tokyoNightStorm` e as variantes `github*`); a lista
  completa está no contrato OpenAPI. Clientes com validação estrita da resposta devem aceitar os dois campos.
- Banco: a migration `0034_note_attachments.sql` cria a tabela `note_attachments`, que liga cada
  anotação a anexos do mesmo usuário; nenhum dado existente é alterado. Faça backup antes de
  atualizar e acompanhe `docker compose logs migrator`.
- API: em `GET /transactions`, os dois lados de uma transferência passam a vir como uma única
  entrada, com valor sem sinal e `transferLeg` igual a `both`. Filtrando por uma conta, cada lado
  continua separado e com sinal (`source` ou `destination`). `TransactionOutput` ganha
  `transferLeg`, nulo fora de transferências. Clientes que somavam os dois lados da listagem
  precisam tratar a entrada mesclada; a exportação continua com os dois lançamentos.
- API: rotas novas `GET /attachments/note/{noteId}`, `POST /attachments/note/{noteId}/prepare`,
  `POST /attachments/note/{noteId}/confirm` e `DELETE /attachments/note/{noteId}/{attachmentId}`;
  `NoteOutput` ganha `attachmentCount`. Anotações arquivadas recusam envio e remoção de anexos.

## [0.18.0] - 2026-11-17

Novo calendário do mês com vencimentos, faturas e tarefas, busca global com Ctrl K, orçamentos que
se repetem todo mês e metas com histórico de aportes. A fatura do cartão compara os gastos por
pessoa, os filtros de lançamentos e os formulários ganham um visual padronizado e as dependências
foram atualizadas.

### Adicionado

- Fatura do cartão: a comparação com a fatura anterior em **Gastos do cartão** pode ser vista por
  pessoa. Quando mais de uma pessoa tem lançamentos na fatura ou na anterior, um seletor discreto
  ao lado do aviso troca entre **Todas as pessoas** e a parte de cada uma.
- API: `cycleSpending.peopleComparisons` em `GET /cards` e `GET /cards/{id}` traz, por pessoa, o
  total do ciclo e a mesma comparação da fatura inteira (`null` sem gastos na fatura anterior).
- Busca global: o botão de lupa no cabeçalho, ou **Ctrl K** (**⌘K** no Mac), abre uma paleta para
  ir a qualquer página, abrir contas, cartões, categorias e pessoas, criar despesa, receita,
  transferência ou anotação e buscar lançamentos dos últimos 12 meses pelo nome. Um lançamento
  encontrado abre direto para edição, e **Ver todos os lançamentos** leva à lista filtrada pelo
  termo. Contas e cartões aparecem com seus logos, pessoas com o avatar, categorias com o próprio
  ícone e lançamentos com o logo do estabelecimento e o avatar da pessoa. Num lançamento
  dividido, cada pessoa aparece com a própria parte, e as linhas da mesma compra ficam ligadas
  como na lista de lançamentos. A paleta abre sem animação e mostra os atalhos
  de teclado no rodapé.
- Metas: **Aportar** registra aportes e retiradas datados em metas manuais ativas ou pausadas, e
  **Ver histórico** mostra o saldo da meta ao fim de cada um dos últimos 12 meses e a lista de
  movimentos, que podem ser removidos. Metas com prazo mostram quanto guardar por mês para chegar
  ao objetivo, e o aporte oferece usar esse valor com um clique. Editar o saldo de uma meta manual
  passa a entrar no histórico como ajuste de saldo.
- Calendário (**Finanças → Calendário**): grade do mês com contas a pagar, fechamentos e
  vencimentos de faturas de cartão e tarefas com prazo, além de feriados e dias não úteis do
  calendário de vencimentos. O resumo mostra quanto falta pagar, quanto já foi pago e o que está
  em atraso, dizendo quantas contas, faturas e tarefas compõem cada número. A agenda do dia separa
  os itens em **Contas a pagar**, **Faturas que vencem**, **Faturas que fecham** e **Tarefas com
  prazo**; uma conta pode ser paga direto do dia, e faturas e tarefas abrem suas telas. Na grade,
  cada item mostra o logo do estabelecimento ou do cartão (**Fatura** e **Fecha** antes do nome do
  cartão) com um ícone de situação no canto (alerta para em atraso, relógio para a vencer, check
  para pago ou concluída e cadeado para fechamento), e a legenda explica os ícones e o valor no
  topo de cada dia. A agenda do dia usa os mesmos ícones. As setas do teclado mudam o dia selecionado. No celular, o mês vira uma lista dos dias
  com compromissos. Veja `docs/calendar.md`.
- Orçamentos recorrentes: **Repetir todo mês** (ligado por padrão ao criar) faz o limite valer do
  mês escolhido em diante, sem copiar mês a mês. Editar um orçamento recorrente pergunta se a
  mudança vale **só naquele mês** (um ajuste, que pode **voltar ao valor recorrente**) ou **daquele
  mês em diante**, sem alterar os meses anteriores; **Encerrar a partir de** um mês mantém o
  histórico. Um limite avulso pode passar a se repetir pelo menu do card. Cada card diz se o limite
  vale só no mês, todo mês ou se foi ajustado. Veja `docs/budgets.md`.
- API: `GET /calendar?period=YYYY-MM`; `GET`/`POST /goals/{id}/contributions` e
  `DELETE /goals/{id}/contributions/{contributionId}`; `requiredMonthlyAmount` nas metas;
  `repeatMonthly` em `POST /budgets` e `POST /budgets/copy-previous`,
  `POST /budgets/{id}/repeat`, `PUT /budgets/recurring-rules/{ruleId}` e
  `POST /budgets/recurring-rules/{ruleId}/stop`.

### Alterado

- Formulários: **Cancelar** e a ação principal (**Salvar …** ou **Atualizar**) ficam iguais em todos
  os formulários, com um spinner durante o salvamento. Nas anotações, os erros dos campos só
  aparecem depois de tentar salvar e somem assim que são corrigidos.
- Orçamentos: o resumo do mês usa a mesma superfície dos resumos de categoria, com cada indicador em
  um bloco com ícone.
- Orçamentos: o botão fixo **Copiar limites do mês anterior** dá lugar a um aviso que só aparece
  quando o mês anterior tem limites avulsos que ainda não existem no mês, com a opção de trazê-los
  já repetindo todo mês.
- Filtros de lançamentos: todos os campos do painel passam a ter o mesmo fundo e a mesma borda, as
  seções ficam separadas por divisórias, as opções de **Outros** aparecem em lista e a faixa de
  valor usa o formato em reais, sem as setas de incremento.
- Dependências atualizadas: `better-auth`, `@better-auth/passkey` e `@better-auth/drizzle-adapter`
  1.7.25, `hono` 4.13.19, `@hono/node-server` 2.1.8, AWS SDK 3.1169.0, `@tanstack/react-start`
  1.169.5, TanStack Query 5.107.1, `vite` 8.3.8, Tailwind 4.3.5, `@vitejs/plugin-react` 6.3.0,
  `lucide-react` 1.73.0, `oxlint` 1.94.0 e Playwright 1.65.1. `dotenv` passa para a 18 e `c8`
  para a 12, sem mudanças de uso. O Biome continua na linha 2.5 (2.5.15).

### Notas de atualização

- Banco: a migration `0032_goal_contributions.sql` cria a tabela `goal_contributions` e registra o
  valor já economizado de cada meta manual como o primeiro movimento do histórico (ajuste de
  saldo na data de criação da meta), sem alterar o saldo das metas. Faça backup antes de atualizar
  e acompanhe `docker compose logs migrator`.
- Banco: a migration `0033_budget_rules.sql` cria a tabela `budget_rules`. Os orçamentos existentes
  não são convertidos e continuam valendo só para o mês deles.
- API: rotas novas; `GoalOutput` ganha `requiredMonthlyAmount`. Em
  `BudgetOutput`, `id` passa a ser texto (`ruleId:período` quando o mês é coberto só por um
  orçamento recorrente) e surgem `budgetId` e `recurrence`; para alterar ou excluir o limite do
  mês, use `budgetId`.

## [0.17.1] - 2026-11-11

O desfoque translúcido do cabeçalho, dos menus e dos painéis volta a aparecer em Chrome, Edge e
Firefox.

### Corrigido

- O desfoque translúcido do cabeçalho, dos menus, listas suspensas, painéis laterais, avisos e
  navegação de período voltou a aparecer na versão publicada em Chrome, Edge e Firefox; antes ele
  só funcionava no Safari.

## [0.17.0] - 2026-11-11

Despesas parceladas e Lançamentos recorrentes passam a projetar os próximos 12 meses, e as
parcelas ganham simulação de compra no cartão e de quitação antecipada com desconto, sem gravar
nada. A interface unifica cards de indicador, buscas, filtros e cores de gráfico, melhora a
acessibilidade e o uso no celular, e o Diagnóstico com IA abre mais rápido. Os relatórios de
parcelas e recorrentes mudam de contrato na API; veja as notas de atualização.

### Adicionado

- Botão **Pular para o conteúdo** no cabeçalho: é o primeiro item ao navegar com Tab e leva o
  foco direto ao título da página.
- Teste e2e que abre as telas principais em 390px e falha se alguma rolar na horizontal.
- Lançamentos: nova coluna **Situação** com ícone e texto (Pago, Recebido, Em aberto, Na fatura),
  que continua dando baixa com um clique. A lista do celular passa a mostrar a situação abaixo do
  valor.
- No celular, a trilha de navegação vira um link de voltar para a página anterior da hierarquia.
- Caixa de entrada: o aviso de captura descartada oferece **Desfazer**, que devolve o item aos
  pendentes.
- Categorias mostram o gasto (ou recebimento) do mês atual de cada categoria e, quando há
  orçamento, quanto do limite já foi usado, com barra de progresso.
- Pessoas: nove novos avatares ilustrados para escolher, no mesmo estilo dos atuais.
- Despesas parceladas: **Simular compra** mostra como uma compra no cartão ocuparia os próximos
  12 meses. Informe valor, parcelas, cartão e, se quiser, um nome e a fatura da primeira parcela;
  sem fatura escolhida, ela segue o fechamento do cartão. A simulação aparece no gráfico em azul,
  empilhada sobre as parcelas reais, e como uma linha tracejada no topo da lista, com quando
  começa e termina. Nada é salvo e nenhum outro valor do sistema muda; dá para editar ou remover
  a simulação a qualquer momento.
- Despesas parceladas: **Simular quitação** calcula quanto pagar neste mês para antecipar as
  parcelas marcadas. Em cada compra dá para informar o **valor a pagar** que o app do banco mostra,
  ou o desconto em R$ ou %; a simulação calcula os outros dois e mostra a economia. Tudo o que
  pertence à simulação usa o mesmo verde-azulado, separado do coral da marca e do azul da compra
  simulada. O gráfico mostra a quitação nessa cor no mês atual e, em tracejado, o que deixa de ser cobrado nos meses
  seguintes; cada compra mostra o novo saldo, o novo término e o valor a pagar. O painel resume
  o total selecionado, o desconto, o alívio no próximo mês e a nova última parcela. Um valor fora
  do selecionado da compra é apontado nela e a compra é calculada sem desconto. A caixa de
  seleção da compra fica parcialmente marcada quando só algumas parcelas foram escolhidas.
- O balão dos gráficos dos próximos 12 meses mostra o **Total do mês** quando há mais de uma
  série empilhada.
- API: `POST /reports/installments/simulations` calcula o cronograma de uma compra hipotética no
  cartão, com nome e fatura opcionais, e `POST /reports/installments/payoff-simulations` calcula
  uma quitação antecipada com desconto por compra (`discounts[]` por `seriesId`, com `type`
  `amount`, `percentage` ou `payoffAmount`). Nenhuma das
  duas grava nada.

### Alterado

- **Diagnóstico com IA** abre mais rápido: a situação da conexão com cada assistente de IA é
  reaproveitada por alguns minutos em vez de consultada nas ferramentas a cada visita, e um
  diagnóstico já salvo aparece sem esperar essa verificação. O histórico e o relatório do mês
  começam a carregar assim que o ponteiro passa pelo link da página.
- Os resumos dos relatórios (Evolução por categoria, Compromissos futuros, Despesas parceladas,
  Lançamentos recorrentes e Distribuição financeira), da Caixa de entrada e de Metas usam o mesmo
  card de indicador: ícone e rótulo, valor e uma linha de contexto. Na Distribuição financeira, o
  bloco destacado do resultado do mês vira quatro cards: saldo, receitas, despesas e taxa de
  poupança. Na Caixa de entrada, a lista **Por origem** fica num card próprio abaixo dos
  indicadores.
- Na página da pessoa, os indicadores de **Acertos** e do extrato mensal seguem o mesmo card, com
  ícone por situação do saldo (a receber, acertado ou crédito). Os valores de **Acertos** passam a
  respeitar o modo privacidade.
- Página da pessoa: o cartão ganha um degradê suave na cor predominante do avatar, e e-mail, data
  de cadastro e observação ficam visíveis logo abaixo do nome, sem o popover **Detalhes**. O botão
  de editar ganha uma área de toque maior. A navegação de mês passa para logo abaixo da trilha,
  como no extrato da conta e na fatura do cartão, deixando o cartão junto das abas.
- O cabeçalho colorido do extrato da conta, da fatura do cartão, da página da categoria e dos
  orçamentos mantém a cor em destaque, mas os indicadores secundários viram cards translúcidos com
  o mesmo ícone, rótulo e tamanho de valor dos resumos dos relatórios, no lugar das colunas
  separadas por linhas com rótulo em caixa alta.
- Evolução por categoria: a tabela abre já mostrando o mês mais recente ao lado das colunas
  fixas **Média** e **Total**, e a linha **Total mensal** passa a exibir média e total.
- A média mensal do resumo de Evolução por categoria considera só os meses com movimento, a
  mesma regra da média de cada categoria.
- Extrato da conta, fatura do cartão e página da categoria passam a ter o nome como título
  principal da página (`h1`), o que melhora a navegação por leitores de tela.
- Botão **Novo lançamento** passa a ser dividido: o lado principal abre **Nova despesa** direto e
  a seta lista os demais tipos. O menu não abre mais ao passar o mouse.
- Mais contraste nas abas inativas, nas células sem movimento e nos textos sobre a cor do banco em
  contas e cartões.
- Os centavos dos indicadores do dashboard usam a mesma cor do restante do valor.
- Dividir lançamento: as pessoas vêm logo depois da forma de divisão, numa lista única, e o
  resumo do que falta distribuir fica fixo acima dos botões, sempre à vista. O cartão da divisão
  mostra quantas pessoas participam e a parte de quem lançou. Se o valor do lançamento mudar
  depois de dividir, o cartão avisa que a divisão precisa ser revista.
- Cartões: **Gastos do cartão** mostra o total do ciclo em destaque, quando a fatura fecha e o
  dia de maior gasto. O acumulado sobe em degraus, para no dia de hoje e tem escala própria, então
  os gastos pequenos do dia continuam visíveis. As abas viram **Por dia** e **Por fatura** e
  ficam ao lado do título.
- Cartões: **Gastos do cartão** compara a fatura com a anterior no mesmo dia do ciclo, por
  exemplo "R$ 300,00 acima da fatura anterior no mesmo dia", e desenha a fatura anterior como uma
  linha tracejada no gráfico. Faturas já fechadas comparam os totais finais.
- Orçamentos: o resumo responde primeiro quanto dos limites do mês já foi usado, com barra e
  percentual, e separa **Lançado**, **Previsto**, **Disponível** e **Acima do limite**. Os cards
  de categoria mostram selo só quando pedem atenção, aparecem em ordem de uso e dizem quanto resta
  ou passou. As despesas em categorias sem limite vão para o fim da página.
- Quando um modal abre por cima de outro, o modal de baixo também fica escurecido, como já
  acontecia no celular.
- Observações de cartões e pessoas abrem num popover, que funciona com toque e teclado, e o ícone
  ganha uma área de toque maior.
- Ajustes: no celular, a aba ativa fica sempre visível na faixa de abas.
- A barra inferior do celular dá mais espaço a **Lançamentos**, que não é mais cortado.
- Gráficos usam as mesmas cores para receita (verde), despesa (vermelho) e saldo (azul) em todas
  as telas. O fluxo de caixa da conta deixa de pintar as saídas de laranja.
- Fatura vencida aparece como um selo vermelho no cabeçalho do cartão.
- Todas as buscas de lista usam o mesmo campo, com ícone, botão de limpar e textos curtos. A
  busca de Categorias ganha o ícone que faltava.
- Painel de filtros de lançamentos agrupado em **Tipo e pagamento**, **Pessoas e contas**,
  **Datas e valores** e **Outros**. Todos os seletores mostram a seta, o checkbox fica ao lado do
  texto, o botão **Filtros** mostra quantos estão ativos e o rodapé passa a ter **Fechar**, já que
  os filtros se aplicam sozinhos.
- Visão geral: **Restaurar organização padrão** sai de perto das ações rápidas e vai para o fim
  dos widgets. O aviso de novidades aparece só na Visão geral; nas demais páginas fica no menu do
  usuário.
- Caixa de entrada: **Descartar** passa a ter texto visível e fica afastado de **Revisar**.
- Lançamentos no celular: uma lista contínua, com o cabeçalho de cada dia fixo logo abaixo do
  seletor de mês e linhas mais baixas.
- Orçamentos no celular: cards mais compactos, com o detalhamento atrás de **Detalhes**.
- Chaves de acesso e tokens de dispositivo usam a fonte padrão nos subtítulos, como o resto da
  página.
- Animações revisadas: as abas ganham um indicador que desliza até a aba escolhida; páginas e
  grids de contas, cartões, pessoas, metas, orçamentos e anotações entram com um fade em cascata;
  no celular, os formulários em tela cheia deslizam ao abrir e fechar; checkbox, switch, tooltip,
  accordion e blocos recolhíveis têm transições mais curtas e consistentes. Tudo respeita a
  preferência de movimento reduzido.
- Despesas parceladas e Lançamentos recorrentes passam a mostrar todas as compras e séries de
  uma vez, sem recorte por mês. Os dois relatórios começam no mês atual e projetam os próximos
  12 meses num gráfico em que o mês atual aparece destacado.
- Despesas parceladas: o resumo mostra **Saldo a pagar**, o valor a pagar no mês atual, as compras
  em andamento e o mês da **Última parcela**. Cada compra mostra quanto falta, a próxima parcela
  com valor e quando termina. A simulação de quitação abre em **Simular quitação**, e só então as
  caixas de seleção aparecem. O filtro de cartão e a busca ficam no endereço da página.
- Despesas parceladas: as abas **Em andamento**, **Concluídas** e **Todas** saem. A lista mostra
  tudo o que ainda está em aberto, incluindo compras atrasadas e compras que só começam no mês
  seguinte, e as quitadas cuja última parcela cai no mês atual ou depois, marcadas como
  **Quitada**. Quando o mês vira, as quitadas no mês anterior saem da lista.
- Lançamentos recorrentes: o resumo mostra o custo (ou recebimento) médio por mês, o previsto no
  mês atual e o total dos próximos 12 meses. A situação vira abas com a contagem de cada uma, e
  o valor de cada série mostra a frequência (por exemplo, **/mês** ou **/ano**).
- API: `GET /reports/installments` e `GET /recurring-transactions/report` deixam de aceitar
  `period` e passam a usar o mês atual. `GET /reports/installments` também deixa de aceitar
  `status` e devolve as compras em aberto mais as quitadas a partir do mês atual. O relatório de parcelas troca `monthlyHistory` por
  `upcomingMonths` e ganha `summary.lastInstallmentPeriod`, `summary.overdueAmount` e
  `overdueInstallmentCount` em cada compra; o de recorrentes ganha
  `summary.projectionTotal` e `summary.monthlyAverage`. `GET /reports/installments/dashboard`
  continua exigindo `period`.
- Despesas parceladas: compras com parcelas vencidas e não pagas mostram **Em atraso desde** no
  lugar da próxima parcela, e o resumo informa quanto do saldo está atrasado.
- Ícones padronizados com a tabela de lançamentos: parcelas usam o calendário com relógio e
  recorrências usam as setas circulares no menu, nos títulos, nos widgets e no formulário.
  **Compromissos futuros** passa a usar o medidor, o mesmo do widget da Visão geral.

### Removido

- Atalhos de teclado da caixa de entrada (J/K, Enter, D e X), o ⌘ Enter para salvar anotações
  e as dicas de atalhos exibidas na caixa de entrada, nas anotações e na calculadora.

### Corrigido

- Rolagem horizontal no celular em Evolução por categoria, Despesas parceladas, Novidades e nos
  extratos de contas, cartões e categorias com nome longo.
- Erros no console ao abrir Distribuição financeira, causados por alturas negativas no primeiro
  desenho do gráfico.
- Login e cadastro deixam de repetir o erro num aviso flutuante; a mensagem aparece só no
  formulário.
- Rótulos sobrepostos no gráfico de Distribuição financeira quando há várias categorias com
  valores pequenos.
- Faixas largas do gráfico de Distribuição financeira, como o saldo do período, deixam de se
  dobrar e invadir as faixas vizinhas.
- As setas de rolagem dos seletores deixam de cobrir as opções com uma faixa de outra cor; agora
  só esmaecem a borda da lista.

### Notas de atualização

- Banco: nenhuma migration nesta versão.
- API: `GET /reports/installments` passa a ignorar `period` e `status` e sempre responde a partir
  do mês atual; `monthlyHistory` foi substituído por `upcomingMonths`, e entram
  `summary.lastInstallmentPeriod`, `summary.overdueAmount` e `overdueInstallmentCount` em cada
  compra. `GET /recurring-transactions/report` passa a ignorar `period` e ganha
  `summary.projectionTotal` e `summary.monthlyAverage`. Clientes que liam `monthlyHistory` precisam
  usar `upcomingMonths`. Novas rotas `POST /reports/installments/simulations` e
  `POST /reports/installments/payoff-simulations`, que não gravam dados. Campos novos:
  `usagePercentage` no resumo de orçamentos e `totalAmount`, `peakDay`, `comparison` e
  `previousCumulativeAmount` nos gastos do cartão. `GET /reports/installments/dashboard` continua
  exigindo `period`.
- Ambiente: nenhuma variável nova ou removida.
- Compose: sem mudanças; basta atualizar as imagens com `docker compose pull` e
  `docker compose up -d`.

## [0.16.0] - 2026-11-07

Adiciona o extrato mensal de cada pessoa externa, com envio por e-mail pelo Resend, envio
automático agendado pela própria API e opção de salvar em PDF. O dashboard passa a manter os
widgets em colunas fixas, sem esticar um widget sozinho na última linha.

### Adicionado

- Extrato da pessoa: a página de cada pessoa ganha a aba **Extrato**, com o total do mês, os
  repasses recebidos e o saldo, as despesas agrupadas por cartão ou forma de pagamento (com
  parcela, recorrência e estornos). Considera só a parte da pessoa nas
  despesas divididas e não mostra contas nem observações. Novo endpoint
  `GET /person-reports/{personId}?period=`, disponível apenas para pessoas externas.
- Envio do extrato por e-mail pelo Resend: o botão **Enviar por e-mail** abre um diálogo com
  mensagem opcional e planilha `.xlsx` opcional, e o card **Envios por e-mail** mostra o histórico
  com status. O e-mail tem como `Reply-To` o e-mail do dono da conta. Só envia para pessoas ativas,
  com e-mail e com despesas no mês, com limite de 10 envios a cada 10 minutos. Novas rotas
  `GET` e `POST /person-reports/{personId}/deliveries` e variáveis opcionais `RESEND_API_KEY` e
  `EMAIL_FROM`. O e-mail segue as cores do app e tem formato de extrato: logo do OpenMonetis,
  dados do extrato, saldo com o cálculo dos repasses e os lançamentos de cada cartão ou forma de
  pagamento com o logo correspondente, embutidos no próprio e-mail.
- Envio automático do extrato por pessoa, desligado por padrão: semanal, quinzenal, mensal ou em
  dias específicos do mês, sempre às 8h (horário de Brasília), com o mês anterior fechado ou o mês
  atual parcial e planilha opcional. Cada pessoa recebe no máximo um envio automático por dia, com
  novas tentativas em caso de falha; a própria API faz os envios, sem serviço extra. O e-mail de um
  mês em aberto sai como **Extrato parcial**. Novas rotas `GET` e `PUT
  /person-reports/{personId}/schedule`.
- O extrato compara o total do mês com o mês anterior, mostra o vencimento da fatura de cada
  cartão e lista os **próximos meses** com o que já está lançado para a pessoa (parcelas,
  recorrências e outras despesas), na aba e no e-mail.
- Botão **Salvar PDF** na aba **Extrato**: abre a impressão do navegador com o mesmo extrato do
  e-mail, pronto para **Salvar como PDF**, sem enviar nada nem exigir o Resend. Nova rota `GET
  /person-reports/{personId}/document`.
- A aba **Extrato** foi reorganizada no padrão das demais abas: resumo do mês com os botões
  **Envio automático** e **Enviar por e-mail** lado a lado, a regra ativa e o próximo envio no
  resumo, histórico de envios em linha do tempo e lançamentos com o logo de cada cartão.

### Alterado

- Os widgets do dashboard ficam em colunas fixas (três em telas largas, duas em telas médias) e
  mantêm sempre a mesma largura. Um widget sozinho na última linha não se estica mais pela linha
  inteira; o gráfico **Receitas, despesas e resultado** continua ocupando duas colunas.

### Notas de atualização

- Banco: as migrations `0030_person_report_deliveries.sql` e `0031_person_report_schedules.sql`
  criam as tabelas `person_report_deliveries` e `person_report_schedules`, sem alterar dados
  existentes. Faça backup antes de atualizar e acompanhe `docker compose logs migrator`.
- API: novas rotas `GET /person-reports/{personId}`, `GET /person-reports/{personId}/document`,
  `GET`/`POST /person-reports/{personId}/deliveries` e `GET`/`PUT
  /person-reports/{personId}/schedule`, disponíveis apenas para pessoas externas. Nenhuma rota
  existente mudou.
- Ambiente: variáveis opcionais `RESEND_API_KEY` e `EMAIL_FROM` (vazias por padrão). Para enviar
  extratos, configure as duas com um domínio verificado no Resend; com `RESEND_API_KEY`
  preenchida, a API não inicia sem um `EMAIL_FROM` válido. Sem elas, o envio por e-mail fica
  desativado e o **Salvar PDF** continua disponível.
- Compose: o serviço `api` passa a receber `RESEND_API_KEY` e `EMAIL_FROM`; depois de configurá-las,
  recrie a API com `docker compose up -d api`.

## [0.15.0] - 2026-11-06

Adiciona o diagnóstico financeiro e o chat com assistentes de IA usando a assinatura de cada
pessoa no Claude, no ChatGPT (Codex) ou no Google (Antigravity), com permissões de dados,
retenção do histórico e um serviço opcional no Compose. Padroniza títulos e rótulos da
interface, redesenha as regras da Caixa de entrada e os ajustes do Companion, corrige seletores,
totais da pessoa e a exportação de tendências e atualiza dependências com vulnerabilidades.

### Alterado

- Documentação do assistente de IA: o guia de produção ganha a seção **Assistente de IA
  (opcional)**, com `COMPOSE_PROFILES=ai`, volumes, segredos e checklist; README, arquitetura,
  variáveis de ambiente, releases (quatro imagens), testes e contribuição passam a descrever o
  diagnóstico, o chat, o serviço `apps/ai` e a atualização das CLIs pela interface.
- Cada item de **Precisa de atenção** mostra, antes do nome, o logo do cartão nas faturas e o
  ícone da categoria em contas a pagar e orçamentos; `GET /dashboard/attention` passa a devolver
  `logo` e `categoryIcon` em cada item.
- Regras da Caixa de entrada mais fáceis de ler: cada condição aparece em uma linha, com o valor
  procurado em destaque e o conector **e**/**ou** entre elas; categoria e pessoa sugeridas viram
  etiquetas com ícone, regras pausadas ficam esmaecidas com o selo **Pausada** e o topo da lista
  mostra quantas regras existem e quantas estão ativas.
- Formulário de regra da Caixa de entrada mais compacto: cada condição ocupa uma linha com
  campo, operador e valor, o modo **Todas precisam coincidir**/**Basta uma coincidir** fica junto
  das condições com o conector **e**/**ou** entre elas, e **Adicionar condição** passa para o fim
  da lista.
- Cada assistente de IA conectado em Ajustes mostra o e-mail da conta usada no Claude e no
  Codex, lido ao vivo da CLI do provedor e sem ser guardado pelo OpenMonetis; o Antigravity
  continua exibindo apenas o status, pois a CLI não informa a conta.
- Tela inicial do chat com IA sem barra de rolagem horizontal: as sugestões viram cartões com
  ícone em grade de duas colunas, o período consultado ganha destaque e o título fica mais
  evidente.
- Ajustes do Companion reunidos em uma única seção, **Companion para Android**: a lista de
  aparelhos autorizados fica no topo, os passos de conexão ficam em **Como conectar**, recolhível
  e aberto automaticamente enquanto nenhum aparelho estiver conectado, e os atalhos de ajuda e da
  Caixa de entrada continuam sempre visíveis.
- Cada aparelho autorizado mostra se já está conectado ou aguardando conexão, separa último uso,
  capturas recentes e validade com ícones, destaca o vencimento próximo como alerta e explica as
  ações de renovar e revogar com dicas ao passar o cursor.
- Janela de conexão do assistente de IA reorganizada em etapas numeradas: o logo do provedor no
  título, o tempo restante do login em destaque, o botão de login abaixo da instrução, o campo do
  código dentro da segunda etapa com botão **Colar**, e as ações **Cancelar** e
  **Conectar** com o nome do provedor.
- Resumo dos compromissos com títulos curtos, mês abaixo do valor e status ao lado do percentual
  para manter os indicadores alinhados.
- Títulos dos cards de Distribuição financeira e Compromissos futuros seguem o padrão do
  dashboard, com fonte, tamanho e peso uniformes e ícones alinhados ao título.
- Títulos dos cards do dashboard padronizados, com a mesma tipografia, tamanho, peso e ícones.
- Títulos dos cards do diagnóstico com IA padronizados com a mesma tipografia e ícone à esquerda,
  incluindo saúde financeira, indicadores, análise, gráficos e próximos passos.
- Título do progresso do diagnóstico padronizado com os demais cards, com fonte maior e ícone.
- Fonte mono aplicada a rótulos de campos, cabeçalhos de tabelas, status e metadados da
  interface, incluindo Companion, Ajustes e dashboard; valores e conteúdo principal mantêm
  a tipografia existente.
- Ajustes do assistente de IA reorganizados em seções próprias: conexões (com status visível,
  rótulo do modelo padrão e botão **Desconectar** com texto), ferramentas, permissões de dados
  (em duas colunas, detalhes de privacidade sempre visíveis num card discreto, alerta ao liberar
  todos os dados e opção de descartar alterações) e histórico de IA no mesmo formato de linhas das demais configurações.
- Diagnóstico com IA mais claro: o progresso mostra o logo do provedor, os dados realmente
  enviados conforme as permissões e o tempo esperado de cada provedor (até 4 minutos no
  Antigravity); seções da análise com ícone e tom escritos, sem depender só da cor; botão
  **Gerar diagnóstico** também no estado vazio; **Parar análise** só no card de progresso; e
  **Gerar novo** avisa que o diagnóstico anterior fica no histórico. No celular, os controles do
  cabeçalho ficam em duas colunas.
- Chat com IA: conversa aberta mostra o mês dos dados em qualquer tela e esconde a navegação de
  mês, que vale para novas conversas; atalho de permissões e menu de cada conversa com área de
  toque maior; erros ao carregar diagnóstico ou conversa oferecem **Tentar novamente**.
- Títulos longos na lista de conversas truncados com reticências, mantendo o botão de ações visível.
- Cards de saúde financeira, indicadores e progresso do diagnóstico com IA com espaçamento
  vertical mais compacto.
- Seletor de frequência dos lançamentos explica os intervalos bimestral, trimestral, semestral
  e anual com o texto breve “A cada 2/3/6/12 meses”.
- Node das imagens Docker e do CI atualizado para 22.23.4; TypeScript 7 e `@types/node` 26
  passam a valer em todos os pacotes do workspace; dependências atualizadas para as versões
  menores mais recentes (React 19.3.1, TanStack Query, AWS SDK, Drizzle, Tailwind, Playwright,
  oxlint, lucide-react, Base UI e outras). O Biome fica na linha 2.5 (2.5.15) até a adoção da
  formatação de Markdown/YAML e das novas regras da 2.6.

### Adicionado

- Estilo de escrita no diagnóstico com IA: **Equilibrado** (padrão), **Direto**, **Motivador**,
  **Sarcástico** e **Bronca**, escolhido ao lado do modelo. O estilo muda só o texto; números,
  gravidade das seções e botões de ação continuam iguais. O estilo vale em qualquer mês e no texto
  inteiro (título, resumo, todas as seções e motivos das ações), sempre com o fato e o próximo
  passo explícitos nos pontos críticos. A tela lembra o último estilo usado. `POST /ai-diagnoses` aceita `voice` opcional e cada diagnóstico guarda
  o estilo em `voice`.
- Os mesmos estilos no chat do assistente de IA, escolhidos no compositor ao lado do modelo; as
  mensagens e "Responder de novo" aceitam `voice` opcional.
- Atualização das ferramentas do assistente de IA pela interface, em **Ajustes › Integrações ›
  Assistente de IA**, só para quem administra a instalação (a primeira conta criada): a versão
  em uso aparece abaixo da conta de cada assistente, com as ações de atualizar e voltar.
  Versões estáveis do Claude Code, do Codex e do Antigravity vêm das origens oficiais, com pelo
  menos 3 dias de publicação, assinatura do npm conferida com chave fixada, SHA-512 verificado,
  teste das opções usadas e, se você quiser, um teste curto com a sua conta antes de ativar.
  As versões ficam somente leitura no volume `OMv2_ai_tools`; dá para voltar para a anterior ou
  para a da imagem, nenhuma versão em uso é apagada e cada mudança fica no histórico, aberto pelo
  botão **Histórico de mudanças** em uma janela com todas as mudanças e o motivo das que falharam.
- Privacidade do assistente de IA: prévia **Ver dados enviados** com o objeto exato que vai ao
  provedor, prazo de retenção de conversas e diagnósticos (30 dias, 90 dias, 1 ano ou até apagar;
  90 dias por padrão) com limpeza automática, botão para apagar todo o histórico de IA e telemetria
  das CLIs do Claude e do Codex desligada.
- Antigravity (Google) como terceiro assistente de IA, com a própria conta Google de cada pessoa
  pela CLI oficial `agy`: login com contador de 1 minuto, escolha de modelo, diagnósticos e chat.
  As respostas vêm de um agente sem ferramentas, e a imagem Docker fixa a versão da CLI por
  checksum.
- Diagnóstico com IA em **Relatórios › Diagnóstico com IA**: pontuação de saúde financeira,
  indicadores (poupança, reserva, tendência das despesas, concentração por categoria e alertas),
  texto explicativo, gráficos escolhidos pela IA e atalhos para orçamentos, categorias, faturas,
  contas a pagar, recorrentes e metas. Os números são calculados pelo OpenMonetis; a IA só escreve a
  análise e nenhuma sugestão altera dados sozinha. Durante a geração, a página mostra as etapas, o
  tempo decorrido e o botão **Parar análise**, que encerra a CLI na hora; diagnósticos do
  histórico podem ser apagados.
- Permissões de dados da IA em **Ajustes › Integrações › Assistente de IA**. Por padrão o
  diagnóstico envia só totais, indicadores e valores por categoria, com os nomes das categorias
  trocados por “Categoria 1”, “Categoria 2”… e restaurados no relatório. Cada caixa libera mais
  dados (nomes das categorias, lançamentos do mês, pessoas, anotações, contas e cartões,
  orçamentos e metas), e **Liberar todos os dados** envia tudo, com aviso de privacidade. Cada
  relatório informa quais dados foram enviados.
- Aba **Conversar** em **Relatórios › Diagnóstico com IA**: chat com o assistente e o modelo
  escolhidos sobre os dados do mês, com respostas em streaming e Markdown, raciocínio do modelo
  recolhível, sugestões de perguntas, parar resposta, copiar, responder de novo e histórico de
  conversas (renomear e apagar). Segue as mesmas permissões de dados do diagnóstico e foi montado
  com os componentes AI Elements do shadcn.
- Relatório do diagnóstico com IA sempre em grade 2×2: novo gráfico **Saldo do mês** (receitas
  menos despesas, também para diagnósticos antigos) e selo nos gráficos citados pela análise.
  **Próximos passos** ganhou ícone e destino de cada sugestão, numeração e contagem; seletores de
  assistente e modelo mostram o logo do provedor, e números, modelos e rótulos usam a fonte mono.
- Conexão da própria assinatura de Claude (Pro ou Max) ou ChatGPT (Codex) em **Ajustes ›
  Integrações › Assistente de IA**, com consentimento explícito e login no fluxo oficial de cada
  fornecedor, sem chave de API. Cada assistente mostra o logo e permite escolher o modelo padrão
  entre os liberados pela assinatura; o modelo também pode ser trocado a cada diagnóstico, e o
  relatório e o histórico exibem o assistente e o modelo usados.
- Serviço opcional `openmonetis-ai` (imagem `ghcr.io/felipegcoutinho/openmonetis-ai`, profile
  `ai` do Compose), que hospeda as CLIs oficiais com versão fixa e guarda os logins em um volume
  próprio, em uma pasta por pessoa.
- Respostas do assistente de IA sempre sem ferramentas: o Codex roda sem terminal, leitura de
  imagens, navegador, web search e plugins, e qualquer tentativa de ler arquivos, rodar comandos
  ou chamar ferramentas interrompe a resposta como falha; o chat também avisa ao modelo que ele
  não tem ferramentas, para recusar esses pedidos em vez de inventar uma saída.

### Notas de atualização

- Migration `0021_ai_diagnoses` cria as tabelas `ai_provider_connections` e `ai_diagnoses`;
  `0022_ai_models` adiciona o modelo preferido da conexão e o modelo pedido e usado em cada
  diagnóstico; `0023_ai_diagnosis_cancel` adiciona o motivo de falha `canceled`;
  `0024_ai_data_sharing` cria a tabela `ai_data_sharing` e guarda as permissões usadas em cada
  diagnóstico; `0025_ai_chats` cria `ai_chats` e `ai_chat_messages`; `0026_ai_antigravity`
  adiciona o provedor `antigravity`; `0027_ai_data_retention` adiciona o prazo de retenção
  (90 dias por padrão); `0028_ai_tool_events` cria o histórico `ai_tool_events` das ferramentas;
  `0029_ai_diagnosis_voice` adiciona o estilo `voice` de cada diagnóstico.
- Novas variáveis `AI_ENABLED`, `AI_SERVICE_URL`, `AI_SERVICE_SECRET` e `AI_HOME_SECRET`; o recurso
  fica desligado até `AI_ENABLED=true` e `docker compose --profile ai up -d`. Instalações existentes
  devem gerar os dois segredos manualmente (veja `docs/ai-diagnoses.md`).
- Novos contratos `GET /ai-providers`, `POST /ai-providers/{provider}/logins`,
  `GET /ai-providers/{provider}/logins/{loginId}`,
  `POST /ai-providers/{provider}/logins/{loginId}/code`, `PATCH /ai-providers/{provider}`,
  `DELETE /ai-providers/{provider}`,
  `GET /ai-diagnoses`, `POST /ai-diagnoses`, `GET /ai-diagnoses/{id}`,
  `POST /ai-diagnoses/{id}/cancel`, `DELETE /ai-diagnoses/{id}`, `GET /ai-data-sharing`,
  `PUT /ai-data-sharing`, `GET`/`POST /ai-chats`, `GET`/`PATCH`/`DELETE /ai-chats/{id}` e
  `POST /ai-chats/{id}/messages` e `/regenerate` (respostas em server-sent events).
- O serviço de IA ganhou `POST /homes/{homeId}/providers/{provider}/chats` (NDJSON); o Codex
  responde pelo `codex app-server` para transmitir o texto enquanto é escrito.

### Corrigido

- Formulários de lançamento e de recorrência não criam mais rolagem horizontal ao informar um
  vencimento: o botão de remover a data passa a caber ao lado do campo.
- CSV de **Tendências por categoria** protegido contra fórmulas: nomes de categoria que começam
  com `=`, `+`, `-` ou `@` são exportados como texto, como já acontecia na distribuição
  financeira, e valores negativos continuam numéricos.
- Pessoas nos seletores de ajuste de fatura, regras da Caixa de entrada e lançamentos exibem o
  mesmo avatar e as mesmas iniciais.
- Totais do mês da pessoa deixam de contar pagamentos de fatura e ajustes de saldo como
  despesas, evitando duplicar as compras do cartão em **Transf. bancária** e outras formas.
- Seletor de conta da baixa exibe nome e logo da conta selecionada em vez do UUID,
  incluindo a identificação visual nas opções.
- Assistente de IA lê todos os lançamentos do mês até o limite de 300, em vez de só os 100
  primeiros, e entende que compras no cartão contam no mês da fatura.

### Segurança

- Dependências atualizadas para corrigir vulnerabilidades conhecidas: `better-auth`,
  `@better-auth/passkey` e `@better-auth/drizzle-adapter` 1.7.16 (login como outro usuário via
  state do OAuth e OAuth Proxy), `@tanstack/react-start` 1.169.4 e `@tanstack/react-router`
  1.170.46 (XSS refletido em respostas de server functions e falhas do `seroval`), `zod` 4.6.7,
  `hono` 4.13.16 e `@hono/node-server` 2.1.6 (bypass de middleware no `serveStatic`),
  `better-call` 1.4.5, `vite` 8.3.5 e `shadcn` 4.23.0.
- Dependências transitivas vulneráveis atualizadas no lockfile (`undici`, `fast-uri`,
  `brace-expansion`, `ip-address`, `launch-editor`, `shell-quote`, `browserslist`,
  `source-map-js`, `systeminformation`) e `js-yaml` fixado em 4.3.2 via override.

## [0.14.0] - 2026-10-31

Suaviza o tema escuro, padroniza as listas suspensas nos dois temas e redesenha a calculadora, além
de confirmar a cópia do ID do usuário no menu da conta.

### Alterado

- Tema escuro mais confortável: fundo grafite com menos tom marrom, cartões e menus mais
  distinguíveis do fundo, bordas e campos mais visíveis, texto principal menos ofuscante e cores de
  destaque menos saturadas, mantendo contraste AA em textos e valores. Formulários, diálogos, menus
  e listas de seleção usam uma superfície mais escura, e as listas abertas pelos campos ficam
  ainda mais escuras para se destacarem dentro dos formulários.
- O brilho colorido no topo da visão geral ficou mais sutil no tema claro, sem manchar o fundo nem
  competir com o item ativo da navegação.
- No tema claro, listas de busca, calendários e cartões flutuantes dos formulários passam a usar o
  mesmo visual escuro dos seletores e menus, padronizando todas as listas suspensas.
- Calculadora redesenhada: visor mais limpo, com o histórico da conta ao lado do botão de copiar,
  teclas mais leves com resposta ao toque e os atalhos de teclado (Enter, Esc e ⌘C) exibidos abaixo
  do teclado no desktop.
- O botão de copiar o ID do usuário no menu da conta mostra uma confirmação por alguns segundos
  depois da cópia.

## [0.13.1] - 2026-10-30

Corrige os seletores que fechavam sozinhos ou ficavam presos ao trocar entre celular e desktop,
falha que interrompeu a publicação da `0.13.0`. Esta é a primeira versão publicada com as novidades
da `0.13.0`.

### Corrigido

- Seletores com lista aberta ao trocar entre celular e desktop podiam fechar sozinhos ou continuar
  visíveis depois de fechados com Esc. A lista trazida da outra visualização aparece abaixo do campo
  até a próxima abertura.

### Notas de atualização

- Publicação: a `0.13.0` não teve imagens nem GitHub Release publicadas; use a `0.13.1`. Configure
  `OPENMONETIS_VERSION=0.13.1`, faça checkout da tag `v0.13.1` e atualize API, web e migrator juntos
  com `docker compose pull` e `docker compose up -d`.
- Banco: ao atualizar a partir da `0.12.0` ou anterior, faça backup do PostgreSQL e siga também as
  notas da `0.13.0` abaixo. As migrations `0018`–`0020` continuam necessárias; acompanhe
  `docker compose logs migrator`. Esta correção não adiciona migrations.

## [0.13.0] - 2026-10-30

Reorganiza a Visão geral em grupos de widgets personalizáveis e adiciona o Comprometimento do mês,
etiquetas com cor e status, página inicial nas Preferências, renovação de token do Companion e prazo
de recorrência por quantidade, além de nova tipografia e instaladores com versão fixa.

### Adicionado

- Widget Comprometimento do mês no dashboard, na seção Planejamento: um velocímetro mostra
  quanto da receita prevista do mês já está comprometido, nas mesmas faixas de Compromissos
  futuros (saudável abaixo de 60%, atenção até 85% e crítico a partir daí), com os valores
  comprometidos, a folga e a variação em pontos percentuais em relação ao mês anterior. Sem
  receita prevista, o widget avisa em vez de posicionar o ponteiro. Layouts personalizados recebem
  o widget no fim da ordem e ele pode ser ocultado em Personalizar dashboard.
- Etiquetas podem ser inativadas e reativadas. A página de Etiquetas ganhou as abas Ativas e
  Inativas com a contagem de cada uma, e o botão de inativar desfaz a ação pelo aviso. Etiquetas
  inativas continuam nos lançamentos e nos filtros, mas deixam de ser oferecidas ao etiquetar
  lançamentos, exceto as que já estão selecionadas. A API expõe o campo `status` em `TagOutput`
  e aceita `status` em `PATCH /tags/{id}`; a migration `0018_tag_status` adiciona a coluna com
  `active` como padrão.
- Cor nas etiquetas, escolhida entre uma paleta fixa (neutra, laranja, azul, verde, roxa, amarela
  e vermelha) ao criar ou editar. A cor aparece no ícone da etiqueta na página de Etiquetas, nos
  seletores e nos chips dos lançamentos. A API expõe `color` em `TagOutput` e aceita o campo na
  criação e em `PATCH /tags/{id}`; a migration `0019_tag_color` adiciona a coluna com `neutral` como
  padrão.
- Quantidade de lançamentos do mês abaixo do nome de cada etiqueta. O relatório
  `GET /tags/report` passa a devolver `transactionCount`, contando cada transferência uma vez.
- Botão Registrar pagamento no topo da fatura do cartão sempre que houver saldo em aberto,
  abrindo o mesmo fluxo de pagamento do painel.
- Faixa Precisa de atenção na Visão geral, logo abaixo dos indicadores, com faturas e contas
  vencidas ou que vencem em até 7 dias, orçamentos perto do limite, no limite ou estourados e
  capturas pendentes, ordenados por urgência e com atalho para a ação. No celular, substitui o
  resumo anterior de pendências. A API expõe a lista em `GET /dashboard/attention`, informando as
  fontes que não puderam ser lidas sem perder as demais. A faixa pode ser ocultada ou exibida em
  Personalizar dashboard.
- Seleção de várias capturas na Caixa de entrada para descartá-las de uma vez, com validação de
  todas antes de alterar qualquer uma (`POST /inbox/discard`), e atalhos de teclado J/K para
  navegar, Enter para revisar, D para descartar e X para selecionar.
- Medidor de faixas no índice de comprometimento de Compromissos futuros, com a situação do mês
  (saudável, atenção ou crítico) ao lado do valor.
- Barra de ações em lote nos Lançamentos: ao selecionar lançamentos, uma barra escura e compacta
  fixa no rodapé mostra a quantidade, o saldo, as entradas e as despesas da seleção e permite
  marcar como pago ou em aberto, trocar a categoria, adicionar ou remover uma etiqueta, atualizar a
  descrição (uma única para todos ou ajustada lançamento a lançamento) e excluir. Cada ação mostra
  no tooltip quantos lançamentos alcança ou por que não se aplica, exibe carregamento no próprio
  ícone enquanto roda, e a seleção pode ser limpa com Esc ou estendida com Shift+clique. Recorrências, lançamentos gerados pelo
  sistema e itens incompatíveis com a ação são ignorados e informados no aviso final. A API expõe
  `PATCH /transactions/bulk/category`, `PATCH /transactions/bulk/names`,
  `PATCH /transactions/bulk/tags` e
  `POST /transactions/bulk/delete`, que validam posse e elegibilidade de todos os lançamentos antes
  de alterar qualquer um.
- Página inicial nas Preferências: escolha entre Visão geral, Lançamentos, Contas, Cartões,
  Orçamentos e Caixa de entrada como a página aberta ao entrar, inclusive pelo Google e por chave
  de acesso. A API expõe `startPage` em `UserPreferencesOutput`; a migration
  `0020_user_start_page` adiciona a coluna com `dashboard` como padrão.
- Feriados que se repetem todo ano nas Regras de vencimento, para incluir feriados estaduais e
  municipais uma única vez. O calendário aceita `recurringHolidays` (dias no formato `MM-DD`), e
  versões salvas antes continuam válidas sem esse campo.
- Renovação do token de um aparelho do Companion em Integrações, que revoga o token atual e mostra
  o novo QR Code (`POST /device-tokens/{id}/rotate`). Cada aparelho mostra quantas capturas enviou
  nos últimos 7 dias e um aviso quando o token expira em até 30 dias; a API expõe
  `recentCaptureCount` e `expiresSoon` em `DeviceToken`.
- Aba Perfil em Ajustes, aberta por padrão e pelo item Meu perfil do menu do usuário: mostra
  avatar, nome e e-mail de acesso da pessoa principal, com edição pelo mesmo formulário de Pessoas,
  um resumo das formas de entrar com atalho para Segurança, a data de criação da conta e o atalho
  para os próprios lançamentos. O menu do usuário também ganhou o item Ajustes.
- Atalho Gerenciar regras de vencimento no detalhe de vencimentos ajustados, e link direto para as
  regras da Caixa de entrada em Integrações (`/inbox?rules=open`).
- Prazo de recorrências por quantidade de ocorrências: em Repetir até, a opção Definir por
  quantidade mostra a data em que a série termina (por exemplo, 12 ocorrências mensais a partir de
  15/11/2026 terminam em 15/10/2027) e a aplica como data final. A data é calculada pela API
  (`GET /transactions/recurrence-end-date`), considerando a âncora da série e o vencimento, e só
  `recurrenceEndDate` é gravado; pular uma ocorrência depois não estende o prazo.

### Alterado

- Instaladores fixam a versão: `install.sh` e `install.ps1` clonam a tag da versão publicada mais
  recente, em vez da branch padrão, e gravam a mesma versão em `OPENMONETIS_VERSION`, mantendo
  `compose.yml`, `.env.example` e imagens alinhados. `OPENMONETIS_VERSION` definido antes da
  execução escolhe outra versão publicada. O `.env.example` passa a trazer a versão da release em
  vez de `latest`, e `pnpm release:check` recusa a divergência.

- Tipografia mais legível: valores em reais usam a fonte principal com algarismos tabulares em
  vez da fonte monoespaçada, nenhum texto fica abaixo de 12px, títulos de página e de seção seguem
  uma escala única e as fontes passam a ser servidas pelo próprio app, sem depender do Google
  Fonts e com arquivos menores. Títulos de cards e diálogos e os valores de destaque ficam em
  peso maior, o texto secundário ganha mais contraste no tema claro e códigos e atalhos exibem o
  zero cortado para não confundir com a letra O. A escala de pesos fica restrita a regular, médio
  e seminegrito, sem subtítulos mais pesados que o título da seção; rótulos de sobrelinha, o
  texto original das capturas da Caixa de entrada, os contadores de parcela e os atalhos de
  teclado passam a usar a fonte monoespaçada.
- Aviso de novidades da versão ocupa uma única linha, com o resumo visível apenas em telas
  largas.
- Breadcrumbs terminam sempre na página atual e seguem as seções do menu; a aba do relatório de
  parcelamentos passa a se chamar Despesas parceladas.
- Lançamentos no celular reúne Selecionar, Importar extrato e Exportar em um menu de ações, mostra
  a quantidade de lançamentos e deixa a criação para o botão Novo da navegação inferior.
- Ações de inativar, excluir e remover de contas, cartões, orçamentos, pessoas, anotações e
  categorias ficam em um menu de mais ações; editar e adicionar subcategoria de categorias também.
- Filtros de status de contas, cartões, pessoas, anotações e metas usam o mesmo controle
  segmentado.
- Textos auxiliares, selos e rótulos da navegação inferior têm no mínimo 12 px.
- Painéis laterais (filtros e detalhes de lançamentos, personalização e listas da Visão geral,
  Central de atenção e navegação) têm a mesma largura e a mesma estrutura de cabeçalho, conteúdo
  rolável e rodapé fixo com ações lado a lado; deslizam a partir da borda e respeitam a preferência
  por menos movimento. No celular, Central de atenção e Personalizar dashboard abrem em tela cheia,
  e os filtros mostram a quantidade ativa no título com o botão Limpar filtros no rodapé.
- Resumo dos detalhes do lançamento mostra tipo e condição acima do valor, com a parcela atual ou
  a frequência da recorrência, e a situação com a data de baixa ou de vencimento logo abaixo.
- Visão geral informa que receitas, despesas e resultado incluem previstas, e Distribuição
  financeira identifica se o resultado é só lançado ou com previsões.
- Widgets de metas, anotações, caixa de entrada, parcelas e acertos ficam ocultos na Visão geral
  enquanto não têm dados.
- Etiquetas sem cadastro e anexos sem arquivos no mês deixam de mostrar busca e filtros, e os
  acertos de uma pessoa mostram uma mensagem quando não há repasses no período.
- Extrato da conta, fatura do cartão e demais resumos financeiros usam fundo neutro, com a cor
  do banco ou do cartão apenas em uma faixa lateral; o status da fatura aparece em cor de alerta
  quando vencida.
- Caixa de entrada e Lançamentos recorrentes trocam o bloco de destaque por uma faixa de resumo
  compacta, deixando a lista mais acima.
- Gráfico de Despesas parceladas passa a usar um único eixo, com a quantidade de compras no
  detalhe de cada mês.
- Evolução por categoria abre no gráfico em telas pequenas.
- Barra de navegação por mês fixa é totalmente opaca.
- Indicadores da Visão geral têm descrições mais curtas.
- Ajuda dos indicadores da Visão geral abre com toque ou clique, linhas e atalhos dos indicadores
  têm área de toque maior, pendências urgentes mostram o rótulo Urgente e a saudação ficou mais
  compacta.
- Widgets da Visão geral ficam agrupados em Contas e compromissos, Planejamento e Análises do
  período, e cada grupo preenche suas linhas sem deixar espaço vazio; o gráfico de receitas,
  despesas e resultado ocupa duas colunas. O painel Personalizar deixa de existir: cada grupo tem
  um botão Adicionar com os widgets disponíveis daquele grupo, e cada widget tem um menu para
  mover ou remover, salvos na hora. Restaurar padrão fica no topo da página, com confirmação.
- Sem nenhuma conta cadastrada, a Visão geral mostra só o convite para cadastrar a primeira, sem
  indicadores zerados; com tudo em dia, a faixa Precisa de atenção vira uma única linha.
- Ações rápidas da Visão geral podem ser usadas durante o carregamento, abrem o formulário assim
  que ele estiver pronto e avisam no mesmo clique quando ele não pode ser carregado.
- Animações de entrada em todo o app: barras de progresso e o medidor do índice de
  comprometimento se preenchem ao aparecer, linhas dos widgets e capturas da Caixa de entrada
  entram em sequência, status Pago/Paga surgem com um destaque, estados vazios aparecem
  suavemente, a barra de ações em lote dos lançamentos sobe da base da tela e capturas sendo
  descartadas esmaecem antes de sair. Tudo é desativado quando o sistema pede movimento reduzido.
- Fatura do cartão: o topo mostra o limite disponível com a barra de uso, quanto já foi pago e
  quanto resta, e indica cartão inativo. Ajustar fatura, Ajustar datas, Desfazer pagamento e
  Reabrir fatura passam para o menu Mais ações, que explica por que uma ação está indisponível.
  O resumo da fatura na API (`invoiceSummary`) passa a trazer `paidAmount`, `remainingAmount` e
  `payments`.
- Extrato da conta: o topo mostra o saldo anterior e o resultado do mês, rotula o saldo como
  "Saldo em" último dia do mês e indica conta arquivada. Em poupança e investimento, Adicionar
  rendimento vira a ação principal. O resumo da conta na API passa a trazer `openingBalance` e
  `netAmount`.
- Históricos de 12 meses do cartão e da conta destacam o mês aberto da mesma forma e permitem
  abrir qualquer mês pelo teclado. O nome do cartão ou da conta aparece no título da aba, e o
  carregamento inicial mostra a estrutura da página em vez de só um texto.
- Ajustes reorganizado: Companion passa a se chamar Integrações e Ações perigosas passa a se chamar
  Dados da conta. Links antigos com `?tab=companion`
  e `?tab=danger-zone` continuam abrindo a seção certa.
- Preferências mostram o tema escolhido como prévia antes de salvar, e descartar volta ao tema
  salvo. Conta e cartão padrão indicam o modo automático com clareza e oferecem atalho para
  cadastrar quando não há opção ativa.
- Regras de vencimento ficam recolhidas em uma lista com resumo e marcam regras em conflito ou
  incompletas antes de revisar. A barra de salvar fica fixa enquanto há alterações.
- O diálogo de conexão do Companion confirma em tempo real quando o aparelho se conecta, e as
  instruções de conexão ficam reunidas em uma única seção.

### Corrigido

- Trocar o mês na fatura do cartão ou no extrato da conta fazia a página inteira piscar e perder a
  rolagem enquanto os dados carregavam.
- Desfazer um pagamento de fatura com vários pagamentos mantinha o diálogo aberto e aceitava
  clique duplo; Reabrir fatura sumia sem animação e não mostrava o carregamento.
- Editar a conta pelo extrato exibia a confirmação duas vezes.
- Botão Importar extrato aparecia duplicado na lista de lançamentos no celular.
- Barra fixa de navegação por mês deixava o conteúdo aparecer por trás do texto ao rolar.
- Textos de destaque e de aviso no tema claro passam a atender o contraste mínimo de leitura.
- Visão geral deixava de exibir o conteúdo abaixo dos indicadores até concluir o carregamento,
  deslocando a página quando ele aparecia.
- Comparação com o mês anterior mostrava -0% em quedas pequenas e porcentagens enganosas quando o
  valor anterior era zero ou negativo, como +100% de -R$ 223,35 para R$ 0,00; nesses casos, passa a
  mostrar a diferença em reais.
- Trocar de seção ou de página em Regras de vencimento com alterações não salvas agora pede
  confirmação em vez de descartá-las sem aviso.
- A confirmação de apagar dados financeiros ou excluir a conta de acesso volta a aparecer após o
  recarregamento da página.
- A descrição do atalho da barra inferior nas Preferências não cita mais um botão que só existe no
  celular quando vista no desktop.

### Notas de atualização

- Banco: três migrations novas, aplicadas pelo `migrator` na atualização: `0018_tag_status`
  (coluna `status` em `tags`, padrão `active`), `0019_tag_color` (coluna `color` em `tags`, padrão
  `neutral`) e `0020_user_start_page` (coluna `start_page` em `user_preferences`, padrão
  `dashboard`). Dados existentes recebem os valores padrão e nada é removido. Faça backup do
  PostgreSQL antes de atualizar e acompanhe `docker compose logs migrator`; para desfazer, restaure
  o backup, pois reverter a imagem não desfaz as migrations.
- API: nova rota autenticada `GET /transactions/recurrence-end-date`, com `startDate`, `frequency`,
  `occurrenceCount` (2 a 360) e, opcionalmente, `anchorDate` e `dueDate`. Retorna `endDate` ou
  `null` quando nenhuma data mantém exatamente a quantidade pedida.
- API: nova rota autenticada `POST /device-tokens/{id}/rotate`, que revoga o token atual do aparelho
  e entrega o novo uma única vez. Campos novos nas respostas: `status` e `color` em `TagOutput`
  (aceitos também na criação e em `PATCH /tags/{id}`), `transactionCount` em `GET /tags/report`,
  `startPage` em `UserPreferencesOutput`, `recentCaptureCount` e `expiresSoon` em `DeviceToken`,
  `paidAmount`, `remainingAmount` e `payments` em `invoiceSummary`, `openingBalance` e `netAmount`
  no resumo da conta, e `recurringHolidays` (opcional) no calendário das regras de vencimento.
  Clientes com validação estrita das respostas devem aceitar os campos adicionais.
- Instalação: novas instalações passam a usar a versão publicada mais recente, não mais `latest`.
  Instalações existentes com `OPENMONETIS_VERSION=latest` continuam funcionando, mas recomenda-se
  fixar a versão: faça checkout da tag `vX.Y.Z` desejada e defina a mesma versão no `.env`.

## [0.12.0] - 2026-10-28

Amplia os relatórios com Compromissos futuros e Distribuição financeira, adiciona transferências ao
relatório de etiquetas, unifica o seletor de faixa de período e renova o tema escuro e os gráficos.

### Adicionado

- Relatório Compromissos futuros, com o quanto da renda prevista já está comprometido em parcelas,
  recorrências e contas avulsas em uma faixa de até 24 meses escolhida pelo seletor de período,
  índice de comprometimento e situação por mês, próximo alívio e parcelamentos que terminam no
  período.
  Despesas avulsas de qualquer forma de pagamento entram no mês, estornos e descontos de
  antecipação são abatidos, contas fora do saldo total são ignoradas também nas parcelas e o
  próximo alívio considera só parcelas e recorrentes.

- Relatório Distribuição financeira com fluxo entre receitas e categorias de despesa, saldo e
  déficit do mês, filtros por pessoa e previsões, subcategorias e exportação CSV.
  Inclui comparação com o mês anterior, taxa de poupança calculada pela API, destaques em largura
  total, categorias menores agrupadas em "Outras categorias", versão em listas para telas
  pequenas, destaque ao passar o mouse no gráfico e exportação do gráfico como imagem PNG.
  Contas fora do saldo total são excluídas automaticamente, incluindo rendimentos, despesas
  de cartão e recorrências, respeitando a conta efetiva das baixas.

- Coluna Transferências no relatório mensal de etiquetas, em desktop e celular, contando cada
  movimentação entre contas uma vez, sem alterar receitas, despesas ou resultado.

### Alterado

- Compromissos futuros e Evolução por categoria usam um seletor de período em uma única linha.
  Ao clicar, é possível escolher o mês inicial e final em uma grade de meses ou por atalhos e
  aplicar a seleção, com limite de 24 meses.

- Evolução por categoria exibe totais de despesas e receitas e a maior alta do último mês, reúne
  filtros e exportação em uma linha, ordena a tabela por média ou total com essas colunas fixas
  e desenha o gráfico com linhas retas.

- Tema escuro com tons quentes e maior contraste, fonte Geist na interface e marcadores de legenda
  padronizados nos gráficos. Receitas, despesas e balanço do Dashboard aparecem em barras
  empilhadas e os destaques da Distribuição financeira usam cartões compactos.

- Fluxo de contribuição e release separa commits por mudança, com registros em `Unreleased`,
  do fechamento da versão, que consolida o changelog e valida o conjunto antes da publicação.

### Corrigido

- Seletores responsivos mantêm o estado de abertura ao alternar entre desktop e celular, sem
  avisos de mudança entre estado controlado e não controlado.

### Notas de atualização

- API: nova rota autenticada `GET /reports/commitments`, com filtros `startPeriod` e `endPeriod`
  (faixa inclusiva de até 24 meses). Não há migration ou nova configuração de ambiente.
- API: nova rota autenticada `GET /reports/financial-distribution`, com filtros `period`,
  `personScope` (padrão `admin`) e `mode` (padrão `actual`). Clientes podem consumir o relatório
  pelo contrato OpenAPI; não há migration ou nova configuração de ambiente.
- API: `GET /tags/report` inclui `transfers` em cada item, com zero quando não há transferências.
  Clientes com validação estrita da resposta devem aceitar esse novo campo numérico, que não
  compõe `income`, `expenses` nem `balance`.
- Atualização: não há migrations, variáveis de ambiente ou mudanças no Compose. Configure
  `OPENMONETIS_VERSION=0.12.0` e atualize API, web e migrator juntos com `docker compose pull` e
  `docker compose up -d`.

## [0.11.1] - 2026-10-21

Corrige o timeout da publicação ARM64 com builds nativos por arquitetura e impede que falhas de
compilação atualizem somente parte das imagens da versão.

### Corrigido

- Imagens Docker são compiladas em runners nativos AMD64 e ARM64, evitando o timeout do Vite sob
  emulação. As tags de versão e `latest` só são atualizadas depois que os seis builds terminam
  com sucesso; falhas de compilação deixam as tags existentes preservadas.

### Notas de atualização

- Publicação: esta versão substitui a publicação parcial da `0.11.0`. Configure
  `OPENMONETIS_VERSION=0.11.1` e atualize API, web e migrator juntos com `docker compose pull` e
  `docker compose up -d`.
- Banco: ao atualizar a partir da `0.10.2` ou anterior, faça backup do PostgreSQL, do storage e da
  configuração e siga também as notas da `0.11.0` abaixo. As migrations acumuladas `0011`–`0017`
  continuam necessárias; acompanhe `docker compose logs migrator`. Esta correção não adiciona
  migrations.

## [0.11.0] - 2026-10-21

Amplia a organização e o acompanhamento financeiro com etiquetas, subcategorias, baixas por
valor efetivo e regras de vencimento, aprimora a gestão de recorrências e adiciona exportação
de lançamentos, com novas validações de integração e navegador.

### Adicionado

- Testes de services de notificações, releases, estabelecimentos e conexões, além de novos cenários de notas e inbox; limites de cobertura de domínio/services elevados para 91% de linhas, 82% de ramificações e 89% de funções.
- Ampliação dos testes de transações, parcelas e faturas para importação, estornos, transferências, baixas, ownership, estados inválidos e falhas de persistência; 622 testes sem banco, com cobertura de 94,32% das linhas de transações e 100% das linhas de parcelas e faturas.
- Testes Chromium de passkeys com WebAuthn e autenticador virtual, rejeição de callbacks OAuth inválidos e suíte optativa para storage real.

- Testes de consulta e desfazimento parcial/total de antecipações, desfazimento de pagamentos, remoção de ajustes e datas de faturas; cópias de lançamentos e recorrências com testes de ownership, falhas de persistência e isolamento do histórico.

- Testes de conservação de centavos em parcelas e baixas, orçamentos, contas a pagar e relatórios recorrentes; integração da API verifica atomicidade, concorrência, exportações e permissões em operações financeiras.

- Cobertura automatizada de anexos e protocolo S3, convites e conexões, importação OFX/Excel, reset/exclusão, ownership e upgrade com dados; testes Chromium para fluxos financeiros e relatórios de cobertura com limites mínimos na CI.

- Testes da API montada com sessões reais e PostgreSQL para acesso anônimo, isolamento entre usuários, transferências, estornos e conflitos concorrentes; nova integração executada pela CI e guia de testes com as lacunas restantes.
- Exportação de lançamentos em CSV e Excel (`.xlsx`), com todos os resultados do período, busca e filtros atuais, preservando a ordenação e os valores por pessoa nos lançamentos divididos.
- Configuração `DISABLE_SIGNUP` para bloquear novos usuários por senha e Google, mantendo login existente; a web consulta a disponibilidade de cadastro pela API. O guia de produção descreve o primeiro usuário e o fechamento do cadastro.
- Ajustes ganha personalizações e exceções de vencimento para boletos e faturas, com seleção de itens/cartões, calendário compartilhado, prévia e histórico de configurações.
- Vencimentos ajustados recebem destaque com explicação dos dias não úteis e feriados, além de ações para manter a data original ou reativar o ajuste automático somente no lançamento, ocorrência ou mês da fatura.

- Baixa de receitas e despesas com valor efetivo, data e conta, preservando os valores previstos, rateio proporcional em centavos, histórico de confirmações e desfazimentos e dados antigos sem data efetiva inventada.

- Relatório de lançamentos recorrentes com abas de despesas e receitas, filtros de situação, meio e busca preservados na URL, projeções mensais e criação contextualizada.
- Gestão de receitas recorrentes permite editar pelo formulário completo, pular a próxima ocorrência, pausar, retomar e encerrar, mantendo as séries encerradas disponíveis para consulta.
- Data final opcional e inclusiva em receitas e despesas recorrentes, com edição do prazo para as próximas ocorrências ou toda a série e indicação nos detalhes.
- Ação de pular ocorrência de receita ou despesa na lista de lançamentos e nos detalhes em telas pequenas.
- Subcategorias em dois níveis, com criação dentro do grupo, edição da categoria principal e seleção com o caminho completo nos lançamentos e recorrências.
- Filtros por categoria principal incluem suas filhas; relatórios e dashboard agrupam os totais sem duplicar lançamentos, com detalhamento por subcategoria e valores diretos no grupo.

- Etiquetas por usuário, com cadastro, edição e exclusão, seleção múltipla em lançamentos e recorrências, filtros e relatório mensal de receitas, despesas e saldo por etiqueta.
- Etiquetas acompanham parcelas, cópias e reembolsos; edições de recorrências preservam os escopos por ocorrência, futuras e série completa.

### Alterado

- Subcategorias em Categorias e Evolução por categoria usam o ícone da categoria principal com cores de fundo e ícone invertidas, sem linha vertical de hierarquia.
- Tela de login simplificada com remoção do aviso de cadastro desabilitado e da seção "Não consegue acessar?".
- Removidas as suítes que chamavam o Google real e suas configurações; a segurança OAuth continua verificada com provedor controlado, sem conta externa de teste.

- Interface web usa DM Sans nos textos e títulos, com remoção dos arquivos e declarações da GT America e preservação da Aeonik Fono nos detalhes monoespaçados.
- Logo em texto redesenhado com DM Sans Medium em vetor, mantendo nitidez em qualquer escala e adaptação aos temas claro e escuro.
- O widget "Acertos por pessoas" mostra, em um único bloco por pessoa, o progresso dos repasses recebidos sobre o valor atribuído líquido de estornos, com o valor que falta e créditos quando houver. Pessoas já acertadas permanecem no fim da lista e o saldo por pessoa na API passa a incluir `dueAmount` e `coveredAmount`, e o resumo, `pendingCount`.
- Indicador da aba ativa usa o mesmo azul do foco dos campos de formulário em todas as tabs com sublinhado.
- Barras de progresso, incluindo o uso de limite dos cartões, usam segmentos verticais com pontas arredondadas, espaçamento definido e trilho suave, preservando as cores de status e a leitura dos percentuais em todo o sistema.
- Suíte sem banco descobre automaticamente novos arquivos de teste nos workspaces, sem manter uma lista manual no `package.json`.
- Widgets Condições de pagamento e Formas de pagamento permitem alternar entre lista e gráfico de pizza, seguindo o visual e o modo de privacidade dos gráficos por categoria.
- Identificação de regras aplicadas na Caixa de entrada exibe o avatar da pessoa associada ao lado do nome da regra, com iniciais quando não há foto.
- Barra de lançamentos agrupa exportação com importação de extrato e posiciona os filtros após a pesquisa.
- Tabela de evolução por categoria uniformiza o alinhamento e o visual dos grupos, mostra a quantidade de subcategorias junto à expansão e usa recuo nos detalhes. Valores mensais e variações mantêm alinhamento consistente, com média e total identificados também nas telas menores.
- Evolução por categoria usa peso normal nos valores e médio nos nomes, mantém categoria e meses visíveis durante a rolagem da tabela, reduz o destaque dos meses sem movimento e identifica o mês mais recente. O gráfico inicia com cinco categorias e permite ampliar para dez séries distintas.
- Ações dos cards da Caixa de entrada usam botões consistentes no desktop e alvos de toque maiores no mobile; valor e botões permanecem alinhados quando há espaço.
- A alteração da senha de acesso abre um formulário em modal a partir do botão abaixo do status da senha cadastrada.
- Introdução das regras de vencimento integrada ao painel de Ajustes, seguindo a estrutura das demais seções.
- Card de feriados nacionais em Ajustes apresenta navegação compacta por ano e lista de datas mais legível.
- Subcategorias mantêm o padrão de lista do sistema, com recuo hierárquico, área de navegação ampliada, destaque discreto ao interagir e formulário de criação compacto.

- Aba Companion padronizada com as demais configurações, com lista de aparelhos consistente com Segurança, instruções breves sempre visíveis e atalhos de instalação e Caixa de entrada.
- Notas operacionais do changelog são preservadas em `upgradeNotes` na API e exibidas separadamente na web; contribuições e releases passam a revisar impactos no banco, contratos, ambiente e Compose.
- Ajuste automático de vencimento passa a abranger todas as contas a pagar com data informada, incluindo Pix, débito, dinheiro, transferência e benefícios; personalizações, exceções e proteção de pagamentos usam o mesmo fluxo.
- Hover de vencimentos mostra só a mudança de data e a direção do ajuste; o painel de clique resume o motivo e mantém a ação por item.
- Boletos e faturas avançam automaticamente para o próximo dia útil, sem cadastro de regras. Ajustes reúne personalizações, exceções e feriados adicionais; remover uma personalização restaura o padrão automático. Datas e motivos são preservados após pagamentos, inclusive parciais.
- Regras de vencimento usam vigência automática, revisão antes de salvar, busca de alvos e consulta dos feriados nacionais por nome e data; formulário adapta a inclusão de feriados ao espaço disponível e exibe os seletores em português.

- Calendários individuais e agendamento por enésimo dia útil foram removidos das recorrências. Vencimentos ajustados preservam a data original e as baixas confirmadas; fechamento e composição de faturas mantêm o ciclo nominal.

- Widget “Boletos” passa a ser “Contas a pagar”, com despesas por Pix, débito e outros meios que tenham vencimento, incluindo parcelas e recorrências. Formulários permitem informar ou remover o vencimento; avisos e links usam o filtro de contas a pagar e pagamentos exibem a data efetiva em todos os meios.
- Extratos e saldos consideram a data e o valor efetivos da baixa; confirmações em uma ocorrência não alteram o valor das próximas recorrências. Mudanças financeiras em registros confirmados exigem desfazer a baixa.
- Pagamento de contas usa o mesmo fluxo de baixa e permite registrar diferenças de valor; a lista inclui despesas com vencimento em outros meios de pagamento além de boleto.

- A página de despesas recorrentes passa a ser “Lançamentos recorrentes”; cada série aparece uma única vez, com valor por ocorrência, frequência, próxima data e prazo final. O endereço antigo redireciona preservando os filtros.
- Remoção da data final da recorrência usa um ícone discreto ao lado do campo, com dica de ação e texto de ajuda compacto.
- Gestão de categorias com grupos expansíveis, contador de subcategorias e abertura automática durante a busca ou criação; seletor identifica categorias principais e seleciona novos cadastros sem perder os dados do lançamento.
- Relatórios destacam o total de cada grupo e suavizam as subcategorias, com identificação explícita dos lançamentos registrados diretamente na categoria principal.
- Campo de etiquetas integrado ao accordion do lançamento, antes da observação, com criação dentro do seletor e ícone de etiqueta padronizado.
- Gerenciamento de etiquetas usa a barra de navegação mensal do sistema, com setas e seleção de mês, e exibe o ícone de etiqueta ao lado de cada nome.
- Etiquetas selecionadas aparecem como chips removíveis; buscas vazias oferecem limpar a busca, e a gestão usa cartões em telas pequenas.
- Relatório de etiquetas apresenta “Resultado” com explicação e os lançamentos podem ser filtrados por “Sem etiquetas”, inclusive recorrências.

### Corrigido

- Tabelas de evolução por categoria acompanham a altura do conteúdo, sem rolagem vertical interna limitada à altura da tela.
- Cópia de compras parceladas usa o valor original da série e redistribui o rateio proporcionalmente, evitando acréscimo ou perda de centavos ao copiar parcelas arredondadas.

- Baixas com valor insuficiente para o rateio retornam erro de validação identificado, sem gravar dados, em vez de erro interno.

- Gatilho decorativo de descrições recentes declara sua semântica não nativa, eliminando o aviso de botão inválido encontrado pelos testes no navegador.

- Reset remove também metas, etiquetas, séries de recorrência e histórico de baixas do titular, preservando os dados de outros usuários.

- Edição de transferências preserva o identificador que une débito e crédito, mantendo a atualização e a exclusão dos dois lançamentos após alterações de valor.
- Contrato OpenAPI de `GET /auth-config` declara acesso público, sem herdar a exigência de sessão.
- Documentação corrige a unidade decimal de `settledAmount`, separa backup e restauração de PostgreSQL local e externo e detalha variáveis opcionais e a opção de desconsiderar feriados nacionais.
- Documentação alinhada aos contratos de recorrências, baixas e vencimentos, com requisitos de Node.js, CORS do storage e testes de integração explícitos.
- Prévia de parcelas calculada pela API e pelo domínio, preservando os valores e a distribuição de centavos exibidos no formulário sem cálculo financeiro no navegador.
- Publicação valida tags anotadas e a CI executa também as integrações financeiras com PostgreSQL.
- Logos dos lançamentos permanecem abaixo da barra fixa de seleção de mês durante a rolagem.
- Acertos de pessoas contabilizam recorrências de cartão no mês da fatura, respeitando o fechamento e o rateio, sem antecipar cobranças do mês seguinte.
- Removida a referência ao arquivo `SECURITY.md` inexistente no README.
- Lançamentos usam o ícone da categoria como fallback do logo em listas, widgets, relatórios, detalhes, despesas externas e notificações; categorias sem ícone usam o símbolo genérico de categoria.
- Edição da data ou frequência de recorrências com alterações anteriores permite aplicar a mudança desta ocorrência em diante, preservando o histórico e protegendo baixas confirmadas; o formulário oferece o alcance compatível com a API.
- Pausar ou encerrar uma recorrência mantém as ocorrências anteriores e suas baixas; versões futuras deixam de ser projetadas a partir da data escolhida, respeitando o prazo da série.
- Seletor de etiquetas segue a altura e a tipografia dos demais campos em formulários mobile.
- Edição de etiquetas e outros dados descritivos preserva o período de parcelas quando o agendamento não é alterado.

### Notas de atualização

- Desenvolvimento: Node.js 22.12 ou superior é necessário para o TanStack Start usado pelo workspace. As treze suítes PostgreSQL aceitam `TEST_DATABASE_URL` e são executadas pela CI; localmente, consulte os requisitos em `CONTRIBUTING.md`.
- Storage: configure o CORS do bucket para a origem HTTPS da web, permitindo o upload direto por `PUT` com `Content-Type`. `CORS_ORIGIN` configura apenas a API; o guia de produção inclui um exemplo para o bucket privado.
- API: `GET /transactions/installments/preview?amount=3` fornece opções de 2 a 60 parcelas, com valores mínimo e máximo calculados no domínio. A rota exige sessão; atualize API e web para manter a prévia no formulário. As baixas aceitam `settledAmount`, `settledDate` e `accountId`, preservando `amount`; o filtro `payables=true` inclui todos os meios elegíveis com vencimento.
- Banco e API: a migration `0012` adiciona `parent_id`, unicidade por grupo e proteção da hierarquia de categorias. Categorias existentes continuam como principais. Os contratos adicionam `parentId` e `parentName`; filtros de categoria principal incluem suas filhas e os relatórios expõem subcategorias e valores diretos do grupo. Categorias com filhas ou referências financeiras não podem ser excluídas.
- Ambiente: `DISABLE_SIGNUP` é opcional e assume `false`. Para fechar novos cadastros, configure `true` no `.env` e execute `docker compose up -d --no-deps --force-recreate api`. Crie a primeira conta em acesso restrito antes de fechar o cadastro; contas existentes continuam entrando por senha, Google e passkey. Valores diferentes de `true`/`false` impedem a inicialização.
- Compose: o serviço `api` recebe `DISABLE_SIGNUP`; atualize o arquivo Compose junto com a aplicação. Não é necessário recompilar a web. Os instaladores continuam usando a branch padrão e `latest`: A seleção de versões nos instaladores permanece pendente; versões fixas exigem alinhar manualmente checkout e `OPENMONETIS_VERSION`.
- API: `GET /auth-config` é público e retorna apenas `signupEnabled` e `googleEnabled`, sem credenciais e sem cache; o OpenAPI declara `security: []` nessa operação. `GET /releases` adiciona `upgradeNotes` por versão; versões sem notas retornam uma lista vazia. Clientes devem tratar as notas como um campo adicional.
- Banco: faça backup do PostgreSQL, do storage e da configuração antes de atualizar esta versão com as migrations acumuladas `0011`–`0017`. A `0014` adiciona dados de baixa e auditoria sem inventar datas antigas; a `0015` substitui os calendários por recorrência pelas regras gerais e remove `recurrence_schedule`, sem converter as configurações anteriores; a `0017` amplia o alvo das regras existentes de boleto para contas a pagar. Acompanhe `docker compose logs migrator` antes de validar a API. Reverter somente as imagens não desfaz as migrations; uma restauração exige o backup e a versão compatível com ele.
- A migration `0016` adiciona a exceção por fatura e snapshots dos motivos de ajuste; exceções em recorrências podem herdar a série ou valer somente para a ocorrência. O contrato inclui `dueDateAdjustment` e `dueDateExceptionEditable`, e `PATCH /due-date-rules/exception` permite alternar o ajuste por item com validação de ownership e proteção de pagamentos.

- O novo `GET /recurring-transactions/report` recebe `period` e `type` (`income` ou `expense`); os totais consideram a participação do titular pela data da ocorrência, enquanto a lista apresenta a situação atual de cada série. A consulta autenticada `GET /transactions/recurring-rules/{id}/occurrence` fornece os dados completos para edição.
- A migration `0013` adiciona o prazo opcional das recorrências. Regras existentes continuam sem data final; saldos, faturas, contas a pagar, etiquetas e relatórios respeitam o prazo das novas regras.
- O contrato de lançamentos aceita e retorna `recurrenceEndDate`. As ações datadas usam `POST /transactions/recurring-rules/{id}/actions`; a rota de status continua disponível e preserva o histórico anterior à data informada ou ao dia atual.
- Execute as migrations antes de iniciar a nova API: foram adicionadas as tabelas de etiquetas e seus vínculos. Os lançamentos existentes permanecem sem etiquetas.
- O contrato financeiro passa a aceitar e retornar `tagIds`, de forma aditiva; os endpoints `/tags` e `/tags/report` exigem sessão autenticada.

## [0.10.2] - 2026-10-04

Corrige o vazamento de layout dos breadcrumbs e padroniza o fundo dos modais mobile,
com atualização da imagem do dashboard e das cores de seleção de texto.

### Alterado

- Seleção de texto usa fundo na cor primária e texto na cor de carvão.
- Imagem do dashboard usada na apresentação do projeto atualizada.

### Corrigido

- Breadcrumbs longos em telas pequenas mantêm a rolagem dentro do cabeçalho, sem ampliar ou deslocar o layout das páginas de detalhes.
- Modais mobile mantêm o fundo escurecido também ao abrir seletores, calendários e outros painéis dentro de um formulário.

## [0.10.1] - 2026-10-03

Corrige o posicionamento dos modais de formulários no mobile após o build de produção.

### Corrigido

- Modais de formulários no mobile mantêm o conteúdo dentro da tela após o build de produção, tanto em páginas completas quanto em painéis inferiores.

## [0.10.0] - 2026-10-03

Amplia os extratos com fluxo diário e histórico de saldo, permite configurar compras no dia do
fechamento dos cartões e aprimora os formulários e a navegação da interface web em telas pequenas.

### Adicionado

- Cartões permitem enviar compras feitas no dia do fechamento para a próxima fatura, com encerramento do ciclo na véspera e preservação dos lançamentos já registrados.
- Extratos de contas exibem entradas, saídas e evolução diária do saldo, com histórico navegável dos últimos 12 meses.
- Atalho da navegação mobile pode ser alterado por pressão longa ou pelo indicador no botão, com a escolha salva nas preferências do usuário.

### Alterado

- Divisões com duas pessoas ajustam automaticamente a participação restante ao editar o valor ou o percentual de uma delas, preservando o total do lançamento.
- Componentes extensos da interface divididos em seções menores, com formulários compartilhando a mesma instância de estado e ações de lançamentos reutilizadas entre tabela e detalhes.
- Formulários em telas menores que 768 px usam páginas ou painéis inferiores, com ações acessíveis, campos maiores e ajuste ao teclado; a apresentação desktop permanece preservada.
- Seleção mobile de contas, cartões, pessoas e categorias nos lançamentos oferece busca, avatares e logos; datas têm calendário ampliado e atalhos para hoje e ontem.
- Ação “Novo” na navegação inferior permite iniciar despesas, receitas e transferências sem sair da tela atual.
- Catálogos de instituições e ícones abrem em painéis mobile; voltar fecha a superfície aberta e preserva a confirmação de descarte dos lançamentos.
- Zoom por gesto volta a ficar disponível para acessibilidade.
- Seletores, filtros e detalhes usam painéis adaptados ao celular, com ações de toque maiores e preservação dos avatares e logos.
- Formulários mobile confirmam o descarte de alterações e protegem o envio em andamento; lançamentos começam pelo valor e a busca por descrições fica disponível em um painel próprio.
- Cabeçalhos, indicadores, cartões de contas e cartões de crédito têm espaçamento compacto no celular; listas de cadastros exibem esqueletos durante o carregamento.
- Aplicativo instalado tem identidade e escopo definidos no manifesto, com suporte à abertura independente no iOS.

### Corrigido

- Botão “Novo lançamento” da página de lançamentos usa altura de 48 px no mobile, com área ampliada para abrir as opções de criação.
- Menu mobile inclui acesso a Ajustes, disponível também em telas onde o ícone do cabeçalho fica oculto.
- Navegação inferior mobile usa fundo desfocado, recolhe ao avançar pelo conteúdo e reaparece ao voltar a rolagem ou ao topo; navegadores compatíveis podem desenhar o fundo até a área de gestos do Android.
- Categorias do indicador "Onde você mais gastou" abrem o respectivo histórico no mês selecionado.
- Extratos de contas mostram boletos quitados no mês do pagamento, inclusive recorrências pagas antecipadamente; a lista geral preserva o mês do vencimento e informa a data de pagamento.

## [0.9.0] - 2026-09-29

Adiciona edição de recorrências por ocorrência, ocorrências futuras ou série inteira e aprimora
a apresentação da interface web em telas pequenas e do relatório de recorrências.

### Adicionado

- Edição de recorrências permite aplicar alterações apenas à ocorrência selecionada, a partir dela ou a toda a série.

### Alterado

- Interface mobile com textos mais legíveis, zoom por gesto bloqueado, caixa de entrada contida na tela, lançamentos simplificados e boletos entre os indicadores.
- Card da caixa de entrada ajustado para telas pequenas, preservando a apresentação anterior no desktop; seus três filtros ficam lado a lado no mobile. Resumo de categorias, filtros de período e páginas de pessoas e categorias também adaptados para mobile.
- Filtros ativos de lançamentos organizados em linhas legíveis no celular.
- Cabeçalho mobile com marca maior e espaçamento equilibrado entre ícones, contador e avatar.
- Indicador "Onde você mais gastou" com cinco categorias e a mesma densidade de linhas dos demais cards do resumo mobile.
- Tipografia dos lançamentos mobile alinhada à hierarquia dos outros cards.
- Lista de regras recorrentes alinhada à de compras parceladas, com filtros, métricas por regra e detalhes para ações.

### Corrigido

- Páginas de categorias, tendências e Caixa de entrada voltam a respeitar a largura máxima no desktop, mantendo o conteúdo contido em telas pequenas.
- Editar uma recorrência não altera o pagamento das demais ocorrências; o pagamento de cada uma permanece na tabela de lançamentos.

## [0.8.1] - 2026-09-27

Corrige a instalação do aplicativo web em sites com autenticação no proxy e aprimora a hierarquia tipográfica da navegação e do painel.

### Alterado

- Navegação e indicadores do painel destacam melhor os rótulos, os valores e a saudação.

### Corrigido

- Instalação do app web em sites protegidos por autenticação no proxy, permitindo carregar o manifesto com credenciais.

## [0.8.0] - 2026-09-27

Adiciona metas de economia com acompanhamento por conta, histórico de faturas e filtros por regra na Caixa de entrada.

### Adicionado

- Filtro por regras ativas na Caixa de entrada, aplicado antes da paginação das capturas.
- Metas de economia com acompanhamento manual ou pelo saldo persistido de uma conta, data alvo, progresso e estados de pausa, conclusão e arquivamento.
- Metas aparecem na visão geral após Orçamentos; seleção de acompanhamento e conta exibe rótulos claros e logos, com ações organizadas em menu.
- Faturas dos cartões exibem o fluxo diário de gastos do ciclo; parcelas e ajustes de outras datas compõem o valor inicial, preservando o total da fatura sem atribuir uma data fictícia à compra.
- A página da fatura permite alternar entre o fluxo diário e o histórico das últimas 12 faturas, com navegação pelo mês selecionado.

### Alterado

- Cards de metas reservam espaço para o ritmo e usam o mesmo estilo de ações dos rodapés de contas e cartões.
- Condições de pagamento na visão geral reutilizam os ícones da tabela de lançamentos.
- Data da saudação da Visão Geral mantém o espaçamento tipográfico padrão em telas maiores.
- Cabeçalhos dos extratos de contas e faturas de cartões oferecem edição discreta ao lado do nome.

## [0.7.0] - 2026-09-27

Permite ignorar e restaurar despesas compartilhadas, detalha despesas sem orçamento e simplifica
a navegação e os filtros de lançamentos.

### Alterado

- Antecipação de parcelas informa quando a fatura de destino já está paga e orienta escolher
  uma fatura em aberto.

- Navegação do header com item ativo em cápsula, dimensões compactas e divisória sutil.

- Seleção nos filtros de pessoas, categorias e contas/cartões funciona ao clicar em toda a opção,
  incluindo nome, avatar e logo.

- Ícones dos filtros de lançamentos padronizados com a tabela, com mapeamento compartilhado
  para condição e forma de pagamento.

- Filtros ativos exibem avatares de pessoas, logos de contas e cartões e ícones por tipo de filtro.

- Barra de filtros ativos dos lançamentos com fundo sutil, identificação e chips com maior
  contraste, tipo e valor hierarquizados e botão de remoção separado da etiqueta.
- Orçamentos distinguem consumo, sobras e excessos dos limites, com detalhamento das despesas
  sem orçamento por categoria e atalho para definir limites.

- Favicon com cantos levemente arredondados nas versões SVG, PNG e ICO.

- Atualizações automáticas de lançamentos, detalhes e anexos ficam silenciosas ao retornar à aba;
  as listas mantêm o indicador ao exibir resultados anteriores durante mudanças de filtros, período ou página.

### Adicionado

- Despesas compartilhadas permitem ignorar pendências, desfazer e restaurar pela lista de ignorados,
  preservando o lançamento de origem. Compras parceladas são ignoradas por inteiro; recorrências por ocorrência.

- Logo Nubank Chroma disponível no seletor de logos de contas e cartões.
- Despesas divididas exibem o ícone de divisão com tooltip na tabela de despesas compartilhadas.
- A tabela de despesas compartilhadas permite buscar lançamentos e ordená-los por data, valor ou estabelecimento.

## [0.6.0] - 2026-09-25

Amplia a experiência mobile e os relatórios financeiros, preserva o calendário e os pagamentos
das recorrências versionadas e melhora a apresentação dos lançamentos e do dashboard.

### Alterado

- Formatação de valores e contagem de lançamentos reutilizam os helpers compartilhados; formulários
  usam um único cálculo do último dia do mês e o total em aberto das contas a pagar é calculado no domain.

- O modo escuro remove a linha colorida acima do cabeçalho; avatares deixam de usar bordas e
  anéis, com seleção indicada por check e foco de teclado por contorno externo.

- A tabela desktop de lançamentos usa o ícone da categoria quando não há logo do estabelecimento.
- Despesas compartilhadas em Lançamentos externos são ordenadas pela data do lançamento,
  da mais recente à mais antiga, antes da paginação.

- O saldo previsto no celular destaca o valor sobre um fundo suave da marca, com comparação
  discreta e indicadores em uma base neutra.

- Os detalhes de lançamentos no celular destacam nome, valor e status em um resumo centralizado,
  com informações em linhas simples e menos bordas.

- A personalização do dashboard ocupa a largura do celular e adapta os controles dos indicadores
  para evitar cortes; o seletor mensal mantém o mesmo estilo das demais páginas.

- O cabeçalho mobile ganha controles com áreas de toque maiores e aparência mais discreta; a
  Visão Geral simplifica a saudação, reúne atalhos em uma linha e dá mais espaço aos valores.

- A Visão Geral usa também no celular a navegação mensal compartilhada com as demais páginas,
  com setas para trocar de mês e retorno ao mês atual.
- Valores monetários usam Aeonik Fono pelo componente compartilhado; a tabela de lançamentos
  alinha valores à direita.
- Rótulos de campos e legendas dos formulários usam GT America e tamanho consistente, inclusive
  em lançamentos.
- O resumo mensal de cada pessoa exibe todos os meios de pagamento, ordenados pela maior despesa.
- O relatório de despesas parceladas reúne saldo em aberto, parcelas pendentes do mês e compras em
  andamento em um resumo compacto; filtros e simulação acompanham a lista de compras.
- A lista de compras parceladas usa linhas compactas com saldo, próxima parcela e progresso, e
  distingue ausência de dados de filtros sem resultados.
- A experiência mobile ganhou navegação inferior, uma Visão Geral com hierarquia própria e uma
  listagem de lançamentos agrupada por data. A saudação da Visão Geral ocupa a largura da tela;
  em Lançamentos, o cabeçalho segue o padrão das demais páginas e as ações da lista ficam juntas,
  preservando o dashboard e a tabela no desktop.
- O menu mobile reúne calculadora, visibilidade dos valores e tema em três cards compactos.
- A navegação mensal centraliza o mês no celular e usa um ícone para retornar ao mês atual.
- Cards de despesas parceladas no celular dão espaço ao nome, situação e próxima parcela sem
  comprimir a ação de detalhes. O filtro de cartões ocupa toda a largura apenas no celular e
  identifica cada opção pelo logo tanto no celular quanto no desktop.
- A lista mobile de lançamentos mostra os logos de estabelecimentos e contas antes de recorrer ao
  ícone da categoria; os detalhes ocupam a largura da tela no celular e exibem ações lado a lado
  em toda a largura do rodapé.
- Recorrências versionadas preservam o dia original do calendário, mantêm pagamentos associados à
  série e reconciliam todos os períodos externos afetados por alterações retroativas.
- Boletos recorrentes atribuídos a uma Pessoa recém-conectada passam a ser entregues enquanto ainda
  não estiverem vencidos, mesmo quando a conexão acontece depois do primeiro dia do mês.
- Os atalhos dos indicadores calculados para a Pessoa administradora preservam o filtro "Você" ao
  abrir a lista de lançamentos.

### Adicionado

- A Visão Geral mobile reúne alertas, contas e cartões, lançamentos recentes e um resumo mensal.
- Gráfico da janela de 12 meses até o mês seguinte com a soma das parcelas registradas e a
  quantidade de compras com parcelas em cada mês, com dados acessíveis a leitores de tela.
- A tabela de lançamentos permite selecionar linhas para conferir entradas, despesas e saldo;
  transferências, ajustes de saldo e pagamentos de fatura ficam com seleção desabilitada.
- `@shadcn/lint` via Oxlint no frontend, integrado a `pnpm lint` e `pnpm check`, com configuração
  preparada para ativação explícita de regras visuais.

## [0.5.0] - 2026-09-19

Amplia a criação e consulta de lançamentos, melhora a confirmação de ajustes e pagamentos e
refina a navegação e a apresentação das informações financeiras na interface web.

### Alterado

- A interface web adota GT America para textos e títulos, preservando Aeonik Fono para conteúdo
  numérico e monoespaçado.
- Tabelas destacam a linha em foco com um trilho discreto na cor da marca.
- A listagem de lançamentos permite ordenar ao lado da busca e filtrar pagamentos pela fatura,
  mantendo a apresentação anterior da tabela.
- A caixa de lançamentos externos prioriza o nome do estabelecimento sobre a data e remove a
  coluna redundante de tipo da transação; a origem omite o prefixo "Fatura" e alinha o tamanho do
  logo ao avatar da pessoa.
- Textos e ícones das páginas web explicam melhor recebimentos, pagamentos, recorrências,
  compartilhamento, limites e exclusões, com orientação para o primeiro uso e estados vazios.
- Formulários apresentam erros visíveis e permitem cadastrar opções relacionadas sem abandonar
  o lançamento, com a ação de criar no final dos seletores; a importação exige a escolha explícita
  da conta ou cartão de destino.
- O painel de filtros de lançamentos oferece mais espaço para a grade e exibe integralmente as
  opções dos seletores, com cabeçalho, conteúdo rolável e ações visualmente separados.
- O formulário de lançamentos alinha parcelamento ou frequência à condição selecionada, identifica
  a opção única com um ícone de confirmação e amplia o menu de parcelas para exibir valores inteiros.
- O seletor de tipo de anotação usa cards mais compactos, com ícones discretos junto aos títulos.
- O cabeçalho web está mais compacto, usa fundo translúcido com blur e adapta à identidade do sistema
  o sublinhado animado e a transição de painéis da Hiro, reservando a cor primária para a URL ativa e
  mantendo menus compactos, descrições em uma linha e previews de cartões, contas e pessoas.
- A navegação mensal e seus seletores usam o mesmo tratamento translúcido com blur do cabeçalho.
- Títulos clicáveis nos widgets do dashboard revelam a seta com deslocamento suave no hover ou foco;
  os atalhos de receitas e despesas acompanham o mesmo movimento.
- As ações rápidas do dashboard distinguem cada operação com feedback semântico e microanimações.
- O dashboard ganhou um fundo atmosférico sutil com as cores da marca e adaptação ao tema escuro.
- O painel mantém contas, faturas e boletos na ordem inicial, preservando ordens personalizadas;
  os widgets de faturas e boletos usam a mesma apresentação de valores e registro de pagamento.
- As páginas possuem títulos próprios nas abas do navegador.

### Adicionado

- Prévia do ajuste de saldo calculada pela API, sem alterar dados antes da confirmação.
- Busca na biblioteca de anexos e nas categorias, busca de compras parceladas e acesso direto
  ao cadastro de recorrências, com filtros de cartão e situação nos parcelamentos.
- Lançamentos compartilhados exibem o logo de estabelecimento escolhido na conta de origem e o
  adotam na conta de destino após a importação, sem substituir uma escolha já existente.

### Corrigido

- Dependências de validação, OpenAPI e autenticação usam versões compatíveis; cálculos de vencimento
  recorrente e fim de período compartilham uma única regra no domínio.
- Contas de autenticação aceitam o campo legado de emissor vazio, mantendo o schema compatível
  com os inserts do Better Auth.
- Botões de ação no tema escuro não exibem sombra externa.
- Participações de uma mesma compra permanecem juntas na paginação e são contadas como um
  lançamento.
- Páginas de detalhes distinguem falhas temporárias de registros inexistentes e oferecem nova
  tentativa; despesas compartilhadas preservam o contexto quando ainda não há conexão.
- A confirmação de reabertura de fatura explica os registros removidos e usa uma ação curta,
  sem vazamento do texto dos botões.
- A evolução por categoria distribui melhor os valores, resume estados longos e adapta os períodos
  sem depender de rolagem horizontal; o botão de continuar editando comporta o texto no modal de
  descarte.
- Exclusão de categorias em uso retorna uma orientação específica, evitando falha genérica ou
  remoção de vínculos financeiros.

## [0.4.0] - 2026-09-12

Adiciona tarefas com vencimento e alertas, amplia as ações da caixa de entrada e corrige os ajustes
de fatura e saldo, com melhorias de apresentação e consulta das informações financeiras.

### Alterado

- Botões de ação primária mantêm a cor da marca com gradiente, brilho e relevo sutis.
- O seletor de tipo de anotação apresenta opções mais legíveis, responsivas e acessíveis por
  teclado.
- Itens de listas e tarefas concluídos usam a cor semântica de sucesso no checkbox.

### Adicionado

- A configuração de tipografia web permite alternar entre fontes locais e Google Fonts.
- A caixa de entrada permite excluir, mediante confirmação, todo o histórico das abas processada e
  descartada sem remover os lançamentos confirmados.
- Faturas discriminam os valores por pessoa em um hover card, e o relatório de parcelamentos
  sinaliza anotações ao lado do nome do lançamento.
- Anotações agora aceitam tarefas com data, conclusão e alerta de vencimento na Central de atenção.

### Corrigido

- O atalho da calculadora permanece centralizado nos campos monetários durante o clique.
- O changelog exibe integralmente itens que ocupam mais de uma linha no arquivo de origem.
- Formulários longos de anotações mantêm o cabeçalho e as ações fixos enquanto o conteúdo rola.
- PDFs anexados podem ser visualizados dentro do modal sem ampliar a política de frames para origens
  não configuradas.
- Reduções de fatura deixam de ser contabilizadas como receitas e passam a reduzir despesas de
  forma consistente no dashboard, categorias, tendências, pessoas e acertos; itens longos de
  listas quebram linha durante a edição e a visualização de anotações.
- Ajustes de fatura usam uma categoria de despesa própria e pertencem integralmente a uma pessoa.
  Faturas com pagamentos precisam ser reabertas antes de ajustar ou remover o ajuste; a reabertura
  desfaz todos os pagamentos e devolve cada movimentação à conta de origem.
- Ajustes de saldo consideram somente os lançamentos existentes até a data escolhida, não aceitam
  datas futuras e alteram o saldo sem inflar as métricas de entradas e saídas do extrato.
- Itens concluídos de listas de anotações aparecem depois dos itens pendentes.
- Reduções de despesas não tornam negativo o total de gastos sem orçamento.

## [0.3.2] - 2026-09-07

Corrige a contabilização de boletos divididos e mantém compatibilidade temporal com versões antigas
do Companion, além de equilibrar a densidade dos widgets financeiros.

### Alterado

- Os widgets de boletos, tendências, faturas e recorrências exibem até cinco itens, enquanto o de
  contas exibe até quatro cards.

### Corrigido

- Boletos pagos, inclusive recorrentes e divididos, mantêm saldos e previsões limitados à
  participação da pessoa administradora.
- Notificações do Companion até a versão `1.5.2` preservam a interpretação do horário local de
  Brasília, enquanto clientes corrigidos podem declarar timestamps UTC com o formato versão 2.

## [0.3.1] - 2026-09-07

Restaura a compatibilidade do migrator com bancos existentes sem alterar o fluxo de instalações
novas.

### Corrigido

- O migrator preserva a baseline publicada e atualiza bancos legados sem tentar recriar tipos e
  tabelas existentes.

## [0.3.0] - 2026-09-07

Amplia a análise por pessoa e torna ações recorrentes e informações contextuais mais claras em
toda a interface financeira.

### Adicionado

- Itens pendentes da caixa de entrada exibem as regras aplicadas ao lado da identificação da conta ou cartão.
- Seletor “Você / Todas as pessoas” no histórico da categoria, com resumo e lançamentos
  sincronizados pela URL e visão pessoal mantida como padrão nos widgets.
- Filtro individual por pessoa com avatar no header da categoria, incluindo a opção “Você”.

### Alterado

- A tela de pessoas prioriza a pessoa administradora, mantém a conexão dentro da aba Painel e
  exibe todos os totais mensais por forma de pagamento com espaçamento revisado.
- Logos de estabelecimentos agora podem ser alterados também em widgets, relatórios e diálogos.

### Corrigido

- A central de atenção exibe os logos dos estabelecimentos em boletos e dos cartões em faturas.
- Pagar uma fatura não registra mais repasses automáticos de outras pessoas; os acertos são
  registrados manualmente, de forma independente do pagamento da fatura.
- Ações para pausar ou encerrar recorrências na tabela de lançamentos agora exigem confirmação.
- Contas fora do saldo consolidado usam uma indicação discreta que não altera a altura dos cards.
- O seletor de ícones de categoria não exibe mais uma borda extra ao redor do ícone atual.

## [0.2.0] - 2026-09-06

Simplifica a configuração do banco de dados para desenvolvimento e Docker Compose, com uma única
fonte de credenciais e documentação direta para cada variável de ambiente.

### Adicionado

- Manual das variáveis de ambiente para desenvolvimento local e implantação com Docker Compose.

### Alterado

- O Docker Compose usa diretamente as imagens oficiais do OpenMonetis e compartilha as mesmas
  credenciais PostgreSQL entre processos locais e containers, com uma única URL opcional para banco
  externo.

### Corrigido

- O worker de recorrências não herda mais o healthcheck HTTP exclusivo do servidor da API.

## [0.1.0] - 2026-09-05

Primeira versão pública do OpenMonetis V2: um gerenciador de finanças pessoais self-hosted,
API-first, com cliente web em PT-BR, domínio financeiro isolado e implantação por Docker Compose.

### Adicionado

- Dashboard mensal configurável com receitas, despesas, balanço, evolução do período, contas,
  faturas, boletos, recorrências, status de pagamento e acertos por pessoa.
- Gestão de contas com saldos, extratos, transferências, ajustes e rendimentos.
- Gestão de cartões e faturas com limites, fechamento, vencimento, pagamentos, ajustes e estornos.
- Receitas, despesas e transferências com categorias, estabelecimentos, observações, anexos e
  importação por planilha.
- Compras parceladas, antecipação de parcelas e recorrências semanais, mensais, bimestrais,
  trimestrais, semestrais e anuais.
- Orçamentos, contas a pagar, agenda de vencimentos e central de atenção.
- Pessoas ativas e inativas, divisão de lançamentos, créditos, reembolsos e acertos parciais, com
  saldos, pagamentos e previsões calculados conforme a participação financeira de cada pessoa.
- Conexões entre contas para envio e importação independente de lançamentos compartilhados,
  incluindo parcelas e ocorrências recorrentes.
- Caixa de entrada para notificações capturadas pelo Companion Android, com tokens revogáveis e
  regras configuráveis de sugestão de categoria e pessoa.
- Notas de texto e checklists, além de preferências persistidas de aparência, privacidade,
  dashboard e criação de lançamentos.
- Autenticação por e-mail e senha, Google opcional e passkeys, com confirmação de senha no cadastro
  e encerramento das demais sessões após sua alteração.
- API Hono documentada com OpenAPI e validação Zod, organizada em routes, services, domínio puro e
  repositories com persistência PostgreSQL via Drizzle.
- Cliente web construído com TanStack Start, Router, Query e Form, com interface responsiva e
  acessível em PT-BR.
- Identidade visual em SVG, com favicons e ícones PWA dedicados para exibição comum e maskable.
- Imagens Docker separadas para web, API e migrator, worker de recorrências compartilhadas, scripts
  de instalação para Unix e Windows e documentação de implantação em produção.
- Changelog integrado à aplicação, aviso de versão e consulta de atualizações com fallback local.
- Suíte automatizada para domínio, services, contratos HTTP, segurança e apresentação web,
  executada na integração contínua.

### Segurança

- Isolamento obrigatório dos dados financeiros por usuário, com ownership validado nos casos de
  uso e reforçado por chaves compostas no banco.
- Validação de entradas externas, autenticação dos endpoints privados, rate limiting de login,
  cadastro e mutations, CORS explícito e respostas privadas sem cache.
- Proxy web same-origin com headers de defesa em profundidade e política de conteúdo restritiva.
- Tokens do Companion armazenados como digest, segredos independentes por finalidade e anexos em
  storage privado compatível com S3.
- Troca de senha protegida pela senha atual, invalidação das demais sessões e fluxo específico para
  contas autenticadas exclusivamente pelo Google.
- Backup e restauração definidos como operações de infraestrutura, cobrindo PostgreSQL, objetos do
  storage e segredos da implantação.

[Unreleased]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.24.0...HEAD
[0.24.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.17.1...v0.18.0
[0.17.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.17.0...v0.17.1
[0.17.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.10.2...v0.11.0
[0.10.2]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.10.1...v0.10.2
[0.10.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/felipegcoutinho/openmonetis-v2/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/felipegcoutinho/openmonetis-v2/releases/tag/v0.1.0
