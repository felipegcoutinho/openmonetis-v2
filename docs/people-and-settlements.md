# Pessoas, divisões e acertos

Todo lançamento no OpenMonetis pertence a uma pessoa (`people`), podendo ser atribuído inteiramente a
uma pessoa ou dividido entre várias por valor ou percentual (`transaction_splits`). Para pessoas
externas, o módulo de **acertos** (`person-settlements`) calcula quanto há a receber ou de crédito em
cada mês. Para o envio do extrato mensal por PDF e e-mail, consulte
[extrato da pessoa](person-reports.md).

## Pessoa administradora e pessoas externas

As regras de cadastro e resumo vivem em `packages/domain/src/people.ts`:

- **Papéis (`role`):** `admin` (exatamente uma por conta de usuário, garantida pelo índice único
  parcial `people_user_id_admin_unique` e criada automaticamente no primeiro acesso) e `external`.
- **Invariantes da pessoa `admin`:**
  - não pode ser inativada (`400 admin_person_must_be_active`);
  - exige e-mail não vazio (`400 admin_email_required`);
  - não pode ser excluída (`DELETE /people/{id}` remove somente pessoas externas sem vínculos);
  - atualizar `name`, `email` ou `avatarUrl` da pessoa `admin` sincroniza a tabela `user` do Better
    Auth dentro da mesma transação.
- **Resumo financeiro (`GET /people/{id}/summary?period=YYYY-MM`):** calcula o total de despesas da
  pessoa no mês (respeitando rateios), o histórico dos últimos 6 meses com a divisão por meio de
  pagamento em cada mês e a distribuição nos 7 meios de pagamento no período selecionado, excluindo
  `accountBalanceAdjustment` e origens que apenas quitam gastos já contabilizados (`invoicePayment`,
  `recordedDebtPayment`).

## Acertos e cálculo de saldo por período

As regras de saldo ficam em `packages/domain/src/person-settlements.ts`:

- **Fórmula em centavos:** para cada pessoa externa em um `period`:
  - `assignedAmount`: despesas atribuídas à pessoa (lançamentos regulares de despesa, parcelas,
    ajustes de fatura que aumentam a despesa e ocorrências projetadas de despesas recorrentes ativas);
  - `refundedAmount`: estornos e reduções de fatura atribuídos à pessoa;
  - `settledAmount`: acertos registrados no período (`manual` pela data `receivedAt` no mês, ou
    vinculados a `invoice_payment_allocation_id` na fatura do mês);
  - `dueAmount = max(0, assignedAmount - refundedAmount)`;
  - `balanceAmount = assignedAmount - refundedAmount - settledAmount`;
  - `coveredAmount = min(settledAmount, dueAmount)`, `receivableAmount = max(0, balanceAmount)` e
    `creditAmount = max(0, -balanceAmount)`.
- **Situação (`status`):** `receivable` (`balanceAmount > 0`), `credit` (`balanceAmount < 0`) ou
  `settled` (`balanceAmount === 0`). O resumo mensal lista somente pessoas externas com atividade no
  período (`assignedAmount > 0 || refundedAmount > 0 || settledAmount > 0`), ordenadas por
  `receivable → credit → settled` e maior saldo absoluto.
- **Regras de registro e exclusão:**
  - acertos só podem ser criados para pessoas **externas ativas**
    (`400 PERSON_SETTLEMENT_ADMIN_NOT_ALLOWED`, `400 PERSON_INACTIVE`);
  - `receivedAt` não pode ser data futura no fuso do Brasil (`400 SETTLEMENT_DATE_IN_FUTURE`);
  - `DELETE /person-settlements/{id}` remove somente acertos manuais
    (`invoice_payment_allocation_id IS NULL`).

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /people` | Lista todas as pessoas do usuário. |
| `GET /people/admin` | Retorna a pessoa administradora da conta. |
| `POST /people` | Cadastra uma pessoa externa (`name`, `email`, `avatarUrl`, `note`, `status`). |
| `GET /people/{id}` | Detalhe de uma pessoa. |
| `GET /people/{id}/summary?period=YYYY-MM` | Total de despesas, histórico de 6 meses e divisão por meio de pagamento. |
| `PUT` / `PATCH /people/{id}` | Substitui ou atualiza parcialmente os dados da pessoa. |
| `DELETE /people/{id}` | Exclui uma pessoa externa sem vínculos financeiros. |
| `GET /person-settlements?period=YYYY-MM` | Resumo mensal de saldos a receber e créditos das pessoas externas com atividade. |
| `GET /person-settlements/people/{personId}?period=YYYY-MM` | Saldo detalhado e lista de acertos de uma pessoa no mês. |
| `POST /person-settlements` | Registra um acerto manual recebido (`personId`, `amount`, `receivedAt`, `note?`). |
| `DELETE /person-settlements/{id}` | Remove um acerto manual. |

As tabelas principais são `people`, `transaction_splits`, `recurring_transaction_splits` e
`person_settlements`.

## Verificação

```bash
pnpm test
pnpm test:settlements:integration
pnpm test:ownership:integration
```

Os testes unitários (`packages/domain/src/people.test.ts`,
`packages/domain/src/person-settlements.test.ts`, `apps/api/src/services/people.service.test.ts` e
`apps/api/src/services/person-settlements.service.test.ts`) cobrem invariantes da pessoa admin,
resumo financeiro e cálculo de saldo/crédito. As integrações verificam projeção de recorrências no
saldo da pessoa e isolamento entre usuários.
