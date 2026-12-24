# Baixas efetivas e contas a pagar

A baixa de uma receita ou despesa registra valor, data efetiva e conta, preservando o valor previsto.
O rateio efetivo é distribuído no domínio em centavos e armazenado separadamente. Em recorrências,
esses dados pertencem à ocorrência; a confirmação não modifica o valor das próximas.

Extratos e saldos usam a data e o valor efetivos. A lista de lançamentos mantém o período previsto;
quando filtrada por `payables=true`, acompanha o mês do vencimento ajustado. Os detalhes mostram os
valores previsto e efetivo, e a lista indica “Valor ajustado” quando são diferentes.

## Contrato HTTP e persistência

| Campo público | Significado |
| --- | --- |
| `amount` | Valor previsto do lançamento. |
| `isSettled` | Confirma ou desfaz a baixa. |
| `settledAmount` | Valor efetivo opcional, positivo e decimal, com até duas casas; quando omitido na confirmação, usa o previsto. |
| `settledDate` | Data efetiva opcional, sem datas futuras; quando omitida na confirmação, usa o dia atual no Brasil; ao criar um lançamento já pago, usa a data da compra ou, em compras parceladas, a da primeira parcela acompanhada (`dueDate` ou, sem ele, o mês dela contado da compra), sempre limitada a hoje. |
| `accountId` | Conta da baixa, opcional; quando informada, precisa pertencer ao usuário e estar disponível. |

`PATCH /transactions/settlement` recebe `ids` e os campos de baixa. Para uma ocorrência recorrente,
`PATCH /transactions/recurring-occurrences/settlement` recebe `recurringRuleId`, `purchaseDate`
(referência nominal da ocorrência) e os campos de baixa. `isSettled: false` desfaz a confirmação.
O OpenAPI é a referência dos schemas completos; as rotas exigem autenticação e validam ownership.

Para registrar R$ 123,45, envie `settledAmount: 123.45`, não `12345`. O contrato usa a unidade
monetária; a distribuição do rateio em centavos é um detalhe do cálculo no domínio.

No banco, os campos usam snake_case, como `settled_amount` e `settled_date`. Confirmações e
desfazimentos geram eventos em `settlement_events`. Desfazer remove os dados efetivos ativos e
restaura a conta anterior, mantendo os eventos. Mudanças financeiras em registros confirmados
exigem desfazer a baixa.

A migration `0014_glossy_prowler.sql` adiciona campos opcionais e a tabela de eventos. Não há backfill
que invente datas efetivas para baixas anteriores. Registros legados preservam campos efetivos
nulos; a interface identifica a ausência da data e os cálculos mantêm o comportamento anterior
como fallback.

## Contas a pagar e faturas

O widget “Contas a pagar” acompanha despesas regulares com vencimento, por boleto, Pix, débito,
dinheiro, transferência bancária ou benefícios. Inclui parcelas e recorrências com vencimento
explícito. Despesas sem vencimento continuam na lista de lançamentos; compras no cartão continuam
nas faturas.

A lista prioriza contas pendentes por vencimento e mantém as pagas ao final. Avisos de vencimento
usam a mesma fonte. O filtro `payables=true` de `/transactions` reproduz esse recorte e pode ser
combinado com `settlement=unpaid`.

Cada lançamento aceita uma baixa integral, mesmo quando o valor efetivo difere do previsto; não há
saldo parcial desse lançamento. Cartão de crédito usa o fluxo separado de pagamento de fatura,
que já admite pagamentos parciais. Os snapshots de vencimento de contas a pagar e faturas seguem
as [regras de vencimento](due-date-rules.md). O ciclo de uma série está descrito em
[lançamentos recorrentes](recurring-transactions.md).

## Juros e multa na baixa

Ao dar baixa em uma despesa paga com atraso, a seção **Juros e multa** do diálogo mostra há quantos
dias ela venceu (“Pago com 17 dias de atraso”). Ela começa recolhida; abra-a para informar,
opcionalmente, o valor. Recolhida de novo, ela mantém o valor informado à vista. A mesma seção aparece
no pagamento pelo widget **Contas a pagar**. O valor fica num lançamento separado, sem alterar o valor
nem a categoria da conta original:

- a despesa se chama “Juros e multa · nome da conta”, na categoria escolhida (por padrão
  **Juros e multas**, criada para todos os usuários), em nome da pessoa administradora, com as
  etiquetas da conta original;
- ela é efetivada na mesma conta e na data do pagamento, e por isso conta no mês do pagamento,
  que pode ser diferente do mês da conta;
- o diálogo mostra o **Total debitado** (conta mais encargos) e a lista indica
  “+ R$ X de juros e multa” na conta original;
- desfazer a baixa remove o lançamento de encargos; ele não pode ser editado nem excluído sozinho
  (`GENERATED_TRANSACTION_IMMUTABLE`). Para corrigir o valor, desfaça e refaça a baixa;
- a conciliação de extratos e da Caixa de entrada compara o total debitado.

Encargos valem para uma despesa regular por vez, fora de cartão de crédito, inclusive ocorrências
recorrentes. Uma baixa em lote com encargos responde `400 LATE_CHARGE_REQUIRES_SINGLE`. O campo é
`lateCharge: { amount, categoryId }` em `PATCH /transactions/settlement`,
`PATCH /transactions/recurring-occurrences/settlement` e `POST /bills/{period}/payments`; a categoria
precisa ser uma despesa do usuário que não seja de sistema. Os lançamentos informam
`lateChargeAmount` e, no lançamento de encargos, `lateChargeSource`. A migration
`0040_late_charges` adiciona o vínculo com a conta ou ocorrência original e a categoria.

Juros de uma conta que continua sem pagamento são acompanhados em [dívidas](debts.md).

## Verificação

1. Registre uma baixa com outro valor, conta e data efetiva; confira os detalhes e o extrato no mês da baixa.
2. Confirme uma ocorrência recorrente e confira que as próximas mantêm o valor previsto.
3. Desfaça a baixa e confira a restauração dos dados anteriores e do vencimento aplicável.
4. Cadastre uma despesa por Pix ou débito com vencimento e confira widget, filtro e avisos.
5. Confira que registros legados sem data efetiva continuam identificados e contabilizados.
6. Dê baixa em uma conta vencida com juros e multa; confira o total debitado, o lançamento de
   encargos no mês do pagamento e sua remoção ao desfazer.

Execute `pnpm test`, `pnpm test:settlements:integration`, `pnpm test:late-charges:integration` e, para recorrências,
`pnpm test:recurring:integration`, além de `pnpm check`, `pnpm build` e `pnpm release:check`.
Os requisitos de banco estão em [CONTRIBUTING.md](../CONTRIBUTING.md#testes-de-integração).
