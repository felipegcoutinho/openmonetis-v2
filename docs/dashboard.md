# Painel mensal e Precisa de atenção

O painel principal (`/dashboard`) reúne os indicadores financeiros do mês selecionado, a situação de
contas e pagamentos, widgets configuráveis e o painel **Precisa de atenção**, que destaca pendências
urgentes ordenadas por gravidade.

## Snapshot e widgets configuráveis

- **`GET /dashboard/snapshot?period=YYYY-MM`** agrega os 6 blocos financeiros principais em uma única
  requisição (`metrics`, `accounts`, `paymentStatus`, `expenseDistribution`, `categoryBreakdown` e
  `peopleExpenses`), reaproveitando consultas compartilhadas no mesmo request.
- Os endpoints individuais continuam disponíveis para recargas parciais; **Precisa de atenção**
  (`/dashboard/attention`) e **preferências de widgets** (`/dashboard/preferences`) são carregados à
  parte.
- **Personalização (`dashboard_preferences`):** são **22** widgets conhecidos (`attention`,
  `accounts`, `invoices`, `bills`, `payment-status`, `recurring-expenses`, `installments`, `inbox`,
  `person-settlements`, `budgets`, `budget-rule`, `goals`, `commitments`, `income-expense-balance`,
  `expense-categories`, `category-trends`, `income-categories`, `category-transactions`, `people`,
  `payment-conditions`, `payment-methods`, `notes`).
  - `attention` fica sempre fixo no topo (`order[0]`), mas pode ser ocultado em `hidden`.
  - O identificador legado `external-expenses` é normalizado automaticamente para
    `person-settlements`, e widgets novos adicionados pelo sistema são inseridos automaticamente em
    ordens já salvas.
  - A ordem salva é mantida como foi escolhida, mesmo que coincida com um padrão antigo. Layouts que
    ainda usavam um padrão antigo passaram para o atual uma única vez, na migration
    `0050_dashboard_legacy_layouts`.
  - `DELETE /dashboard/preferences` remove a personalização e restaura o layout padrão.

- **Montagem em duas etapas:** no computador, a primeira fileira de widgets é montada junto com a página;
  os demais ocupam o lugar com um esqueleto e entram logo depois, sem travar a navegação.

## Ações rápidas

No computador, as ações rápidas do topo (Receita, Despesa, Transferir e Anotação) ficam abertas por
padrão. O botão no fim da barra a recolhe num único botão **+**, no mesmo lugar; clicado de novo, ele
gira para **×** e a barra se desenrola dele para a esquerda. A escolha é salva por usuário em
`dashboardQuickActionsExpanded` (`GET`/`PATCH /preferences`, coluna
`dashboard_quick_actions_expanded`, padrão `true`). No celular as ações continuam sempre visíveis,
em cartões.

## Fundo colorido do topo

O topo da Visão geral tem um fundo em faixas onduladas de cor chapada, que se dissolvem uma na outra
por um pontilhado regular, como uma impressão em retícula. No modo claro, a cor do tema fica cheia
atrás da barra de navegação, que fica transparente sobre ela, e as faixas seguintes clareiam até o
fundo da página; no tema OpenMonetis, em tons do próprio coral. No modo escuro, o fundo usa um
azul noturno suave em vez da cor do tema.

O desenho vem de duas máscaras PNG pequenas (cerca de 2 KB somadas), em `apps/web/src/assets/images/`,
e a cor vem do CSS (`.dashboard-atmosphere`), então vale para todos os temas. Para mudar as ondas ou o
pontilhado, edite e rode `node scripts/generate-dashboard-atmosphere.mjs`.

A opção **Fundo colorido na Visão geral**, em Ajustes > Preferências > Aparência, desliga esse
fundo e devolve à barra o material comum. Ela é salva em `dashboardAtmosphere`
(`GET`/`PATCH /preferences`); os detalhes de aplicação estão em [Temas](themes.md).

## Regras contábeis do painel

As regras puras ficam em `packages/domain/src/dashboard.ts`:

- **Pessoa considerada:** `metrics`, `accounts`, `paymentStatus`, `expenseDistribution` e
  `categoryBreakdown` consideram apenas a **pessoa administradora** (incluindo somente sua fatia nos
  lançamentos divididos). `peopleExpenses` inclui todas as pessoas com despesa líquida positiva no
  mês.
- **Competência, caixa e projeção:**
  - `metrics`, `history` (6 meses), `expenseDistribution`, `categoryBreakdown` e `peopleExpenses`
    usam a competência do lançamento, a mesma dos demais relatórios (com vencimento, inclusive
    boleto, pelo mês do vencimento; cartão pelo período da fatura).
  - `metrics.balance` (Resultado do mês) e o resultado de `history` são sempre
    receitas menos despesas brutas, somando de volta estornos e reduções de fatura. Transferências
    nunca entram nessa conta, nem quando uma das pontas é uma conta `excludeFromBalance`: guardar
    dinheiro numa reserva não piora o mês e resgatá-lo não o melhora. Um mês só com transferências
    não conta como dado anterior para o resultado.
  - `accounts` opera em regime de caixa (`accountingBasis: "cash"`, sem pendentes); `totalBalance`
    desconsidera contas marcadas como `excludeFromBalance`.
  - `metrics.projected` parte do saldo atual das contas incluídas no saldo total e soma movimentos
    ainda pendentes da pessoa administradora até o período consultado (incluindo parcelas pendentes
    de acordos de dívidas), descontando alocações já pagas de faturas
    (`invoice_payment_allocations`) para não subtrair uma fatura duas vezes.
    Transferências pendentes de ou para contas `excludeFromBalance` alteram o saldo previsto, já
    que o dinheiro sai ou entra no conjunto de contas consideradas. Por isso a variação do saldo
    previsto entre dois meses pode diferir do Resultado do mês.
  - `paymentStatus` separa receitas e despesas do período entre `confirmed` (no cartão, fatura
    `paid`) e `pending`.
- **Origens excluídas e reduções:**
  - Pagamentos que quitam gastos já contados (`invoicePayment`, `recordedDebtPayment`) e
    `accountBalanceAdjustment` não entram nos totais de receita e despesa.
  - `personSettlement` não entra em `metrics`, `projected` nem `peopleExpenses`.
  - Estornos e ajustes positivos de fatura (`isExpenseReduction`) reduzem `expenses` em vez de
    somar em `income`.
  - Contas com `excludeFromBalance`, e os cartões ligados a elas, ficam fora de todas as leituras do
    painel, exceto do próprio saldo na lista de contas.
  - `categoryBreakdown` agrupa subcategorias na categoria pai. Em `expenses`, o crédito de uma
    categoria com mais estornos que gastos é descontado das demais; `expensesBeforeCredits` traz o
    valor real de cada uma e `expenseCredits`, os créditos.

## Painel Precisa de atenção

`GET /dashboard/attention?period=YYYY-MM` reúne cinco fontes independentes. A janela de alerta é a
preferência `notificationDueSoonDays` do usuário (1, 3, 5 ou 7 dias; padrão 5), a mesma da central
de notificações, usando a data atual no Brasil. Se a preferência não puder ser lida, vale o padrão.

| Fonte (`kind`) | O que entra | Gravidade (`severity`) |
| --- | --- | --- |
| `invoice` | Faturas do período ainda não pagas com saldo restante > 0 e vencimento dentro da janela ou vencidas. | `critical` (vencida) · `warning` (dentro da janela) |
| `bill` | Contas a pagar do período ainda pendentes com vencimento dentro da janela ou vencidas. | `critical` (vencida) · `warning` (dentro da janela) |
| `task` | Tarefas ativas (`notes` com `kind = "task"`) não concluídas com prazo até `hoje + janela`, incluindo atrasadas de qualquer mês. | `critical` (atrasada) · `warning` (dentro da janela) |
| `budget` | Orçamentos do período fora de `onTrack`. `amount` é só o valor acima do limite, quando estourado. | `warning` (`exceeded`) · `info` (`warning` e `reached`) |
| `inbox` | Um item consolidado quando há capturas pendentes na Caixa de entrada (`pendingCount > 0`). | `info` |

- **Regras compartilhadas:** janela, gravidade, valor destacado do orçamento e ordenação vêm de
  `packages/domain/src/attention.ts`, usado também pela central de notificações. As duas telas
  sempre concordam sobre o que é urgente; a central ainda olha meses vizinhos e inclui lançamentos
  compartilhados por outras pessoas, enquanto o painel fica no mês navegado.
- **Ordenação:** gravidade (`critical` → `warning` → `info`), depois vencimento mais antigo (itens
  sem vencimento por último) e, em empate, maior `amount`.
- **Resiliência:** as 5 fontes rodam com `Promise.allSettled`. Se alguma fonte falhar, a resposta
  mantém as demais e informa os tipos indisponíveis em `unavailableSources`; só retorna `500` se
  todas falharem.
- **Apresentação:** a API retorna todos os itens encontrados; o widget web inicia recolhido em 4
  itens com botão para expandir.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /dashboard/snapshot?period=YYYY-MM` | Agrega os 6 blocos financeiros principais do mês. |
| `GET /dashboard?period=YYYY-MM` | Métricas do mês (`income`, `expenses`, `balance`, `projected`) e histórico de 6 meses. |
| `GET /dashboard/accounts?period=YYYY-MM` | Saldo em caixa das contas ativas e `totalBalance`. |
| `GET /dashboard/payment-status?period=YYYY-MM` | Receitas e despesas confirmadas × pendentes. |
| `GET /dashboard/expense-distribution?period=YYYY-MM` | Distribuição de despesas por condição e meio de pagamento. |
| `GET /dashboard/category-breakdown?period=YYYY-MM` | Totais de receitas e despesas agrupados por categoria pai. |
| `GET /dashboard/people-expenses?period=YYYY-MM` | Despesas do mês por pessoa (incluindo rateios). |
| `GET /dashboard/attention?period=YYYY-MM` | Itens urgentes e `unavailableSources`. |
| `GET /dashboard/preferences` | Ordem e visibilidade dos 22 widgets. |
| `PUT /dashboard/preferences` | Salva `order` e `hidden` (sem duplicatas, schema estrito). |
| `DELETE /dashboard/preferences` | Restaura a configuração padrão dos widgets. |

A tabela `dashboard_preferences` (`user_id` PK) foi criada na migration `0000_initial_schema`.

## Verificação

```bash
pnpm test
```

Os testes em `packages/domain/src/dashboard.test.ts`,
`apps/api/src/services/dashboard.service.test.ts` e
`apps/web/src/features/dashboard/dashboard.presentation.test.ts` verificam regras contábeis,
projeção com pagamento de faturas, normalização de widgets e priorização/resiliência do painel
**Precisa de atenção**.
