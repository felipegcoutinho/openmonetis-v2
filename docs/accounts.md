# Contas financeiras

Contas financeiras (`financial_accounts`) concentram o saldo em caixa do usuário. Não existem
colunas de saldo inicial nem data de abertura: todo saldo é derivado exclusivamente do razão de
lançamentos e ocorrências recorrentes efetivados.

As regras de verificação de saldo em transferências e a opção **Permitir saldo negativo** estão
detalhadas em [transferências entre contas](transfers.md).

## Tipos, bandeiras e cálculo de saldo

A lógica pura vive em `packages/domain/src/accounts.ts`:

- **Tipos (`account_type`):** `checking`, `savings`, `investment`, `cash`, `benefits` e `other`.
- **Flags da conta:**
  - `excludeFromBalance` (padrão `false`): mantém a conta visível em `/accounts` com seu próprio
    saldo, mas exclui a conta (e os cartões/lançamentos vinculados) do saldo total, do painel,
    dos orçamentos e dos relatórios de receitas e despesas
    ([regra completa](accounting-rules.md#5-conta-marcada-como-fora-do-saldo-total)).
  - `allowNegativeBalance` (padrão `false`): libera transferências de saída mesmo sem saldo
    suficiente (veja [transferências](transfers.md#permitir-saldo-negativo)).
  - `isArchived` (padrão `false`): inativa a conta (impede novos lançamentos, importações,
    rendimentos e ajustes de saldo), preservando o histórico para leitura.
- **Resumo do período (`summary`):** retornado em `GET /accounts` e `GET /accounts/{id}` para o
  `period` informado (padrão = mês atual no Brasil):
  - Considera apenas movimentos **efetivados** (`isSettled = true`) de responsabilidade da pessoa
    **administradora** (ou sua fatia em rateios), excluindo `origin = "personSettlement"`.
  - A data contábil segue `settledDate`, depois `boletoPaymentDate`, depois `dueDate` (boletos) e,
    por fim, `purchaseDate`. Receitas e estornos recebidos em boleto entram na data da baixa.
  - `openingBalance` soma todos os movimentos anteriores ao mês; `balance` soma até o fim do mês;
    `income`, `expenses` e `netAmount` somam apenas os movimentos do mês com
    `includeInSummary !== false` (ajustes de saldo alteram `balance` sem inflar receitas/despesas).

## Rendimentos

`POST /accounts/{id}/yields` registra rendimento em uma conta ativa (`404 account_not_found` se
arquivada ou inexistente), aceitando dois modos:

- `mode: "amount"`: recebe o valor direto do rendimento (`> 0`) e a `date`.
- `mode: "currentBalance"`: recebe o saldo atual informado e a `date`; calcula a diferença contra o
  saldo acumulado **até `date`**, como o ajuste de saldo, e exige resultado positivo
  (`400 positive_yield_required`).

O rendimento cria um lançamento `type: "income"`, `origin: "regular"`, `paymentMethod: "bank_transfer"`,
`isSettled: true`, na categoria de receita **Rendimentos** e em nome da pessoa administradora. Por
ser `regular`, entra como receita normal e pode ser editado ou excluído depois.

## Ajustes de saldo e prévia

Para estabelecer um saldo inicial ou corrigir divergências sem afetar relatórios de receitas e
despesas, a API oferece dois endpoints (`POST` em ambos):

- **`POST /accounts/{id}/balance-adjustments/preview`:** recebe `{ balance, date }` e retorna
  `{ currentBalance, desiredBalance, adjustmentAmount, date }` sem gravar nada.
- **`POST /accounts/{id}/balance-adjustments`:** calcula a diferença em relação ao saldo acumulado
  **até `date`** (`400 balance_adjustment_date_future` para datas futuras). Se a diferença for
  zero, não cria lançamento (`adjustmentCreated: false`). Caso contrário, cria um lançamento
  `origin: "accountBalanceAdjustment"`, `paymentMethod: null`, `isSettled: true`, na categoria de
  sistema **Ajuste de saldo** correspondente ao sinal (`income` ou `expense`).
- Ajustes de saldo alteram o saldo da conta, não entram em `income`/`expenses` do resumo, não podem
  ser editados nem copiados (`BALANCE_ADJUSTMENT_IMMUTABLE`), mas podem ser excluídos diretamente.

## Fluxo de caixa diário e histórico de 12 meses

`GET /accounts/{id}/cash-flow?period=YYYY-MM` devolve apenas movimentos **efetivados** (pendentes
não entram):

- `daily`: um registro para cada dia do mês (`date`, `income`, `expenses` e `balance` acumulado).
  Movimentos cuja competência é `period`, mas com data fora do mês, somam em `outsideMonthAmount`
  e compõem o `openingBalance`.
- `history`: 12 meses encerrados em `historyEndPeriod` (ancorado no mês atual quando `period` está
  nos últimos 12 meses, ou no próprio `period` para consultas mais antigas ou futuras).

## Arquivamento vs exclusão permanente

- **Arquivar (`PATCH /accounts/{id}` com `{ isArchived: true }`):** mantém todo o histórico,
  cartões e transferências intactos; recomendado sempre que quiser preservar o passado.
- **Excluir permanentemente (`DELETE /accounts/{id}`):** exige que a conta já esteja arquivada
  (`409 account_must_be_inactive`) e que não possua [metas](goals.md) vinculadas
  (`409 account_has_linked_goal`). Dentro de uma única transação com trava `FOR UPDATE`, a exclusão
  remove:
  - cartões vinculados à conta e suas faturas/pagamentos;
  - pagamentos de fatura feitos por esta conta em **outros** cartões (reabrindo essas faturas para
    `pending`);
  - todos os lançamentos e transferências (ambas as pernas) e regras/ocorrências recorrentes que
    referenciam a conta ou seus cartões;
  - séries parceladas que ficarem órfãs.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /accounts?period=YYYY-MM` | Lista contas do usuário com resumo do período. |
| `POST /accounts` | Cria conta (`name`, `type`, `excludeFromBalance`, `allowNegativeBalance`, `logo`, `note`). |
| `GET /accounts/{id}?period=YYYY-MM` | Detalhe da conta com resumo do período. |
| `PUT /accounts/{id}`, `PATCH /accounts/{id}` | Atualização completa (mantendo `allowNegativeBalance` se omitido no `PUT`) ou parcial, incluindo arquivamento. |
| `DELETE /accounts/{id}` | Exclui permanentemente uma conta arquivada sem metas vinculadas. |
| `POST /accounts/{id}/yields` | Registra rendimento por valor ou por saldo atual. |
| `POST /accounts/{id}/balance-adjustments/preview` | Calcula a prévia de um ajuste de saldo até `date`. |
| `POST /accounts/{id}/balance-adjustments` | Aplica o ajuste de saldo (`accountBalanceAdjustment`). |
| `GET /accounts/{id}/cash-flow?period=YYYY-MM` | Fluxo de caixa diário do mês e histórico mensal de 12 meses. |

A tabela `financial_accounts` possui índice único `(id, user_id)` usado pelas chaves estrangeiras
compostas de cartões, lançamentos, recorrências, pagamentos de fatura e metas.

## Verificação

```bash
pnpm test
pnpm test:transactions:integration
pnpm test:financial-distribution:integration
pnpm test:ownership:integration
```

Os testes em `packages/domain/src/accounts.test.ts` e `apps/api/src/services/accounts.service.test.ts`
cobrem saldos, rendimentos, ajustes, fluxo de caixa e exclusão; as integrações validam
`allowNegativeBalance`, `excludeFromBalance`, rendimentos e isolamento entre usuários.
