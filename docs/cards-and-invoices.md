# Cartões e faturas

Os cartões de crédito agrupam compras por ciclo de fechamento e vencimento, calculam o limite
comprometido a partir de todas as faturas ainda em aberto e oferecem pagamentos parciais por pessoa,
ajustes de valor, reabertura e datas personalizadas.

## Regras de fechamento e competência

A lógica de datas e ciclos fica em `packages/domain/src/cards.ts` e `packages/domain/src/transactions.ts`:

- **Bandeiras (`brand`):** `visa`, `mastercard`, `elo`, `amex`, `hipercard` e `other`.
- **Situação do cartão (`status`):** `active` ou `inactive`. A exclusão definitiva
  (`DELETE /cards/{id}`) só é permitida para cartões inativos (`409 card_must_be_inactive`) e remove
  o cartão junto com pagamentos, lançamentos, recorrências de cartão e séries parceladas órfãs.
- **Regra de fechamento (`closingRuleType`):**
  - `fixedDay`: dia fixo (`closingDay` de 1 a 31, limitado ao último dia do mês). Quando
    `dueDay <= closingDay`, o fechamento cai no mês anterior ao da fatura. Quando o vencimento é
    depois, o fechamento fica no mesmo mês, no máximo um dia antes do vencimento (em fevereiro, um
    cartão que fecha dia 29 e vence dia 30 fecha um dia antes).
  - `daysBeforeDue`: parte do vencimento nominal ajustado para o próximo dia útil quando cai em fim
    de semana (`moveToNextWeekday`) e subtrai `closingOffsetDays` (1 a 31) em dias corridos
    (`calendarDays`) ou dias úteis (`weekdays`).
  - `closingDayPurchasesNextInvoice`: quando ativo, recua o fechamento efetivo em 1 dia corrido para
    que compras feitas no dia do fechamento entrem na fatura seguinte.
- **Período da compra:** `deriveTransactionPeriod` avalia faturas nos deslocamentos de `-1` a `+3`
  a partir do mês da compra e escolhe a primeira com `purchaseDate <= closingDate`. Compras
  recorrentes no cartão são projetadas de `period-3` a `period` (`listInvoicePurchasePeriods`) e
  contabilizadas na fatura correspondente.
- **Vencimento efetivo:** o vencimento nominal passa pelas [regras de vencimento](due-date-rules.md).
  Datas personalizadas (`PATCH /invoices/{cardId}/{period}/dates`), faturas pagas ou faturas com
  pagamentos preservam as datas gravadas (`datesCustomized`, `paymentStatus === "paid"` ou
  `hasPayments`).

## Limite, situação e ritmo do ciclo

- **Situação da fatura (`status`):** `paid` quando quitada; senão `overdue` se `today > dueDate` e há
  valor na fatura; `closed` se `today > closingDate`; caso contrário `open`. Uma fatura sem valor
  nunca vence: depois da data, continua `closed`.
- **Limite usado:** soma o saldo restante de todas as faturas não pagas (`paidPeriods` excluídas).
  `availableLimit = max(0, limit - usedLimit)`. A trava `CARD_LIMIT_EXCEEDED` (lançamento e
  importação) usa a mesma soma, em centavos: pagamentos parciais liberam limite. Recorrências
  previstas entram no limite exibido, mas não na trava; nas duas contas, elas consomem o crédito de
  estornos antes das faturas seguintes.
- **Ritmo do ciclo (`cycleSpending`):** acompanha o gasto diário acumulado entre
  `previousClosingDate + 1 dia` e `closingDate`, somando movimentos fora dessa janela em
  `openingAmount`. Compara o ciclo atual com o anterior dia a dia (ou total final quando fechado),
  inclusive dividido por pessoa em compras rateadas (`compareCardCycleSpendingByPerson`). Cada item
  de `peopleComparisons` traz a própria curva da pessoa (`openingAmount`, `totalAmount`, `peakDay`,
  `comparison` e `daily`, com o acumulado do ciclo anterior), calculada só com a parte dela em cada
  movimento. No gráfico **Gastos do cartão**, o seletor de pessoa aparece quando o ciclo tem mais de
  uma pessoa e troca a curva diária, o total, o maior gasto e os acumulados pelos dessa pessoa.

## Pagamentos, reabertura e ajustes

As regras de pagamento e ajuste ficam em `packages/domain/src/invoices.ts`:

- **Pagamento parcial e por pessoa:** `POST /invoices/{cardId}/{period}/payments` recebe `paidAt`
  (sem datas futuras) e `allocations` (`[{ personId, amount }]`), validando saldo restante de cada
  pessoa e rejeitando pessoas duplicadas ou excesso de valor.
- **Crédito entre pessoas:** a soma de `people[].remainingAmount` nunca passa do que falta na fatura.
  Um estorno que sobra para alguém abate primeiro a parte da pessoa administradora e depois a das
  demais (`limitInvoicePersonRemaining`). Pagamentos contam pelo valor inteiro, mesmo quando um
  estorno posterior deixa a parte de quem pagou menor.
- **Movimento em conta:** somente a parcela alocada à **pessoa administradora** exige `accountId` e
  cria uma despesa efetivada na conta (`origin: "invoicePayment"`, `paymentMethod: "bank_transfer"`,
  categoria de sistema **Pagamentos**, competência no mês de `paidAt`). Pagamentos alocados apenas a
  pessoas externas não exigem conta nem criam lançamento de conta.
- **Quitação e concorrência:** o pagamento usa `pg_advisory_xact_lock` por `(userId, cardId, period)`
  e confere o total pago esperado (`409 invoice_payment_conflict`). Quando o saldo restante chega a
  zero, a fatura é marcada como `paid` e congela suas datas efetivas.
- **Quitação por estorno:** uma fatura com pagamentos que cobrem o valor atual é lida como paga no
  cartão, no painel e no relatório de parcelas, mesmo gravada como `pending` (`isInvoiceCovered` e
  `cardsService.listCoveredInvoices`, com as recorrências). Nada é gravado: excluir o estorno ou
  lançar outra compra devolve a fatura ao estado anterior, e ela continua aceitando estornos.
- **Crédito entre faturas:** quando os estornos passam das compras de uma fatura sem pagamento, a sobra
  abate as seguintes até acabar, por pessoa (`carryInvoiceCredits`). O crédito é calculado a cada
  leitura, com as recorrências, e nunca gravado: `amount` já vem reduzido e `carriedCredit` informa
  quanto. Uma fatura marcada como paga não recebe crédito; uma com pagamento parcial recebe até o que
  falta, sem repassar a sobra. Quando a fatura que usou o crédito é quitada, a de origem também é lida
  como paga, para o saldo previsto não contar o crédito de novo. A fatura que o crédito cobre inteira
  não deve nada: conta como paga no status de pagamento do painel e no relatório de parcelas, mesmo
  antes disso (`isCreditOpen`).
- **Desfazer e reabrir:** `DELETE /invoices/{cardId}/{period}/payments/{paymentId}` desfaz um
  pagamento individual e seu lançamento de conta, voltando a fatura para `pending`.
  `POST /invoices/{cardId}/{period}/reopen` estorna todos os pagamentos da fatura de uma vez.
- **Ajustes de fatura:** exigem fatura sem pagamentos (`409 invoice_requires_reopen`), data não
  futura dentro do próprio `period` e pessoa válida. Geram um lançamento `origin: "invoiceAdjustment"`
  na categoria de sistema **Ajustes de fatura** pela diferença entre o valor desejado e o atual (uma
  redução não pode exceder a parcela da pessoa escolhida).
- **Datas personalizadas:** `PATCH /invoices/{cardId}/{period}/dates` exige `closingDate < dueDate`
  (`400 invalid_invoice_dates`), as duas datas a até 3 meses do mês da fatura
  (`400 invoice_dates_out_of_range`) e bloqueia faturas já pagas ou com pagamentos. O gasto diário do
  ciclo (`cycleSpending.daily`) cobre no máximo 366 dias; compras anteriores entram em
  `openingAmount`.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /cards?period=YYYY-MM` | Lista cartões com `invoiceSummary` e `cycleSpending` do mês (padrão: mês atual). |
| `POST /cards` | Cria cartão vinculado a uma conta do usuário. |
| `GET /cards/{id}?period=YYYY-MM` | Detalhe do cartão no período. |
| `GET /cards/{id}/invoice-period?purchaseDate=YYYY-MM-DD` | Calcula a fatura de destino de uma data de compra. |
| `GET /cards/{id}/invoice-history?period=YYYY-MM` | Histórico dos últimos 12 meses de fatura até `period`. |
| `PUT` / `PATCH /cards/{id}` | Substitui ou atualiza parcialmente os dados do cartão. |
| `DELETE /cards/{id}` | Exclui permanentemente um cartão `inactive` e seus registros vinculados. |
| `GET /invoices?period=YYYY-MM` | Resumo do painel de faturas do mês (apenas cartões com `amount > 0`). |
| `POST /invoices/{cardId}/{period}/payments` | Registra pagamento total ou parcial com alocações por pessoa. |
| `DELETE /invoices/{cardId}/{period}/payments/{paymentId}` | Desfaz um pagamento individual. |
| `POST /invoices/{cardId}/{period}/reopen` | Estorna todos os pagamentos e reabre a fatura. |
| `POST /invoices/{cardId}/{period}/adjustments` | Cria lançamento de ajuste para igualar o total desejado. |
| `DELETE /invoices/{cardId}/{period}/adjustments/{adjustmentId}` | Remove um ajuste (exige fatura sem pagamentos). |
| `PATCH /invoices/{cardId}/{period}/dates` | Define `closingDate` e `dueDate` personalizados para a fatura. |

As tabelas principais são `cards`, `invoices`, `invoice_payments` e `invoice_payment_allocations`.

## Verificação

```bash
pnpm test
pnpm test:financial-integrity:integration
pnpm test:ownership:integration
```

Os testes unitários (`packages/domain/src/cards.test.ts`, `packages/domain/src/invoices.test.ts`,
`apps/api/src/services/cards.service.test.ts` e `apps/api/src/services/invoices.service.test.ts`)
cobrem regras de fechamento, limite, ciclo, pagamentos parciais, ajustes e datas. As integrações
verificam permissões, isolamento entre usuários e bloqueios em faturas pagas.
