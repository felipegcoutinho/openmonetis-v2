# Parcelamentos e antecipações

Compras parceladas (de `2` a `60` parcelas) são agrupadas em uma série (`installment_series`), que
preserva o valor original e a parcela inicial acompanhada, alimenta o relatório de horizonte de 12
meses, permite simulações sem gravação e suporta antecipação de parcelas futuras no cartão de
crédito com desconto proporcional.

## Redistribuição de centavos e acompanhamento parcial

As regras puras vivem em `packages/domain/src/installments.ts` e `packages/domain/src/transactions.ts`:

- **Prévia de parcelas:** `GET /transactions/installments/preview?amount=X` devolve todas as opções
  de `2` a `60` parcelas com `minimumAmount` e `maximumAmount`. Os centavos restantes da divisão
  (`cents % count`) são somados (`+0,01`) às primeiras parcelas.
- **Acompanhamento a partir de uma parcela posterior:** ao registrar uma compra já em andamento
  (`trackedFromInstallment > 1`), o total original continua sendo dividido pelo número completo de
  parcelas antes de recortar a partir da parcela inicial, evitando redistribuir centavos das parcelas
  anteriores.
- **Situação de cada parcela:** no cartão de crédito, uma parcela é considerada `paid` quando a
  fatura correspondente está `paid`; nos demais meios de pagamento, quando `isSettled === true`.
- **Situação da série:** `incomplete` quando faltam parcelas esperadas no intervalo acompanhado
  (`missingInstallmentCount > 0`), `completed` quando todas as acompanhadas estão pagas e `open` nos
  demais casos. O relatório exibe todas as séries em aberto ou incompletas e as concluídas cuja
  última parcela termina no mês de referência ou depois. Quando a antecipação traz o término real da
  série (`endPeriod`) para um mês anterior ao cronograma original, o grupo informa também
  `originalEndPeriod` e cada parcela antecipada preserva `originalPeriod`.

## Simulações (sem persistência)

- **Simulação de nova compra (`POST /reports/installments/simulations`):** projeta uma compra
  hipotética (`2` a `60` parcelas) em um cartão ativo sobre a janela de 12 meses a partir do mês
  atual. Se `invoicePeriod` for omitido, usa a regra de fechamento do cartão para hoje; informar um
  período anterior ao mês atual responde `400 installment_simulation_invoice_before_current_month`,
  e um valor menor que um centavo por parcela, `400 installment_simulation_amount_too_small`.
- **Simulação de quitação (`POST /reports/installments/payoff-simulations`):** avalia o alívio
  mensal ao antecipar até 500 parcelas futuras pendentes (`period > mês atual`) no mês atual,
  aceitando um desconto opcional por série em valor (`amount`), percentual (`percentage`) ou valor
  final a pagar (`payoffAmount`). Se um desconto informado ficar fora da faixa da série, a simulação
  sinaliza `discountOutOfRange: true` e considera desconto zero em vez de falhar o cálculo inteiro.

## Antecipação de parcelas no cartão

- **Elegibilidade:** somente despesas parceladas (`condition === "installment"`) pendentes em
  `credit_card`, pertencentes à mesma série (`seriesId`) e ao mesmo cartão (`cardId`), com
  `period > targetPeriod` e que ainda não estejam em outra antecipação (garantido por índice único em
  `installment_anticipation_items.transaction_id`). A fatura de destino (`targetPeriod`) não pode
  estar paga (`409 installment_target_invoice_paid`).
- **Desconto proporcional:** aceita `discount` ou `finalAmount` (valor final informado pelo banco,
  mutuamente exclusivos; `0 <= discount <= totalAmount` e `0 <= finalAmount <= totalAmount`). Quando
  o desconto resultante é maior que zero, a API cria uma receita de ajuste na fatura de destino
  (`origin: "invoiceAdjustment"`, `paymentMethod: "credit_card"`, nome
  `"Desconto por antecipação · <nome>"`). Se as parcelas antecipadas forem rateadas entre pessoas, o
  desconto é rateado proporcionalmente em centavos em `transaction_splits`.
- **Desfazer parcial ou total:** `PATCH /reports/installments/{seriesId}/anticipations/{anticipationId}`
  restaura as parcelas selecionadas ao `original_period` gravado e reduz proporcionalmente (ou
  remove, se nenhuma parcela restar) o lançamento de desconto e seus rateios. A operação usa
  `pg_advisory_xact_lock` por `(userId, seriesId)` e é bloqueada caso a fatura de destino já tenha
  algum pagamento registrado.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /transactions/installments/preview?amount=X` | Prévia das 59 opções de parcelamento (`2` a `60`x) sem persistir dados. |
| `GET /reports/installments/dashboard?period=YYYY-MM` | Parcelas da pessoa administradora com vencimento no mês do painel. |
| `GET /reports/installments?q=...` | Relatório completo com resumo, projeção de 12 meses e séries agrupadas. |
| `POST /reports/installments/quote` | Soma de uma seleção de até 500 parcelas pendentes. |
| `POST /reports/installments/simulations` | Simula uma nova compra parcelada em cartão ativo. |
| `POST /reports/installments/payoff-simulations` | Simula quitação antecipada de parcelas futuras com descontos opcionais por série. |
| `POST /reports/installments/{seriesId}/anticipations` | Antecipa parcelas futuras para `targetPeriod` com `discount` ou `finalAmount` opcional. |
| `GET /reports/installments/{seriesId}/anticipations/{anticipationId}` | Detalhes de uma antecipação e suas parcelas. |
| `PATCH /reports/installments/{seriesId}/anticipations/{anticipationId}` | Desfaz parcial ou totalmente uma antecipação. |

Erros de regra respondem `400` (`invalid_installment_selection`, `installment_already_paid`,
`installment_not_anticipatable`, `mixed_installment_cards`, `invalid_anticipation_discount`,
`INSTALLMENT_ANTICIPATION_NOT_CANCELLABLE`), `404` (`INSTALLMENT_ANTICIPATION_NOT_FOUND`) ou `409`
(`installment_target_invoice_paid`, `installment_anticipation_conflict`).

As tabelas principais são `installment_series`, `installment_anticipations` e
`installment_anticipation_items`.

## Verificação

```bash
pnpm test
pnpm test:financial-integrity:integration
```

Os testes unitários (`packages/domain/src/installments.test.ts`,
`packages/domain/src/transactions.test.ts` e `apps/api/src/services/installments.service.test.ts`)
cobrem redistribuição de centavos, acompanhamento parcial, simulações, antecipação e desfazimento
parcial/total. A integração de integridade financeira valida conservação de totais e cópia de séries.
