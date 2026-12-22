# Regras de contabilização

Referência única do que cada tipo de lançamento faz em cada leitura (saldo, fatura, painel,
orçamento e relatórios). `apps/api/src/reconciliation.integration.test.ts` confere os totais com SQL
próprio.

## Leituras

| Leitura | Onde aparece | Regra em |
| --- | --- | --- |
| Saldo | Contas, extrato da conta, saldo total do painel | `accounts.repository.ts`, `accounts.ts` |
| Fatura | Cartões, Faturas | `cards.ts`, `invoices.ts` |
| Painel | Receitas, despesas, resultado, histórico, categorias, distribuição de despesas e pessoas | `dashboard.ts` |
| Previsto | Saldo previsto do painel | `dashboard.ts` |
| Status | Status de pagamento do painel | `dashboard.ts` |
| Orçamento | Orçamentos | `budgets.ts` |
| 50/30/20 e Distribuição | Regra 50/30/20 e Distribuição financeira, em **Lançados** (`actual`) ou **Com previsões** (`forecast`) | `budget-rule.ts`, `financial-distribution.ts` |
| Evolução | Evolução por categoria | `category-trends.ts` |
| Compromissos | Compromissos futuros | `commitments.ts` |
| Acertos | Saldo a receber de pessoas externas | `person-settlements.ts` |

## 1. Em que mês conta

| Lançamento | Saldo | Painel, Status, Orçamento, 50/30/20, Distribuição, Evolução, Compromissos e lista |
| --- | --- | --- |
| Fora do cartão, sem vencimento | Data da baixa | Compra |
| Boleto, Pix, débito ou dinheiro com vencimento | Data da baixa | Vencimento |
| Boleto parcelado | Data da baixa | Uma parcela por vencimento |
| Cartão | Data do pagamento da fatura | Fatura |
| Recorrente fora do cartão | Data da baixa da ocorrência | Ocorrência |
| Estorno fora do cartão | Data do recebimento | Data do recebimento |
| Estorno no cartão | Não movimenta | Fatura escolhida |
| Pagamento de dívida, juros e multa | Data do pagamento | Data do pagamento |
| Parcela de acordo pendente | Não movimenta | Vencimento |

- **Acordo:** paga, a parcela passa para o mês do pagamento no painel, mas continua no vencimento em
  Compromissos.
- **Previsto:** item pago conta na data da baixa; pendente, no vencimento ou na fatura.
- **Criado já pago, sem data da baixa:** recebe a data da compra, ou a de hoje se a compra for futura.
  Confirmar depois, sem data, usa a de hoje.
- **Fatura:** primeira cujo fechamento é igual ou posterior à compra.

## 2. O que cada tipo faz

`R` receita · `D` despesa · `−D` reduz despesa · `+` entra · `−` sai · `·` não conta.

| Tipo (`origin`) | Saldo | Fatura | Painel | Previsto | Status | Orçamento | 50/30/20 e Distribuição | Evolução | Compromissos |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Receita (`regular`) | + | · | R | + | R | · | R | R | R ¹ |
| Receita no cartão | · | − | R | + | R | · | R | R | R |
| Rendimento (`regular`) | + | · | R | + | R | · | R | R | R |
| Despesa fora do cartão | − | · | D | − | D | D | D | D | D |
| Despesa no cartão | · | + | D | − | D | D | D | D | D |
| Pagamento de fatura (`invoicePayment`) | − | abate | · | troca pendente por pago | · | · | · | · | · |
| Estorno fora do cartão (`refund`) | + | · | −D | + | −D | −D | −D | −D | −D |
| Estorno no cartão (`refund`) | · | − | −D | + | −D | −D | −D | −D | −D |
| Ajuste de fatura (`invoiceAdjustment`) | · | ± | D ou −D | ± | D ou −D | só na categoria **Ajustes de fatura** | D ou −D | D ou −D | D ou −D |
| Ajuste de saldo (`accountBalanceAdjustment`) | ± ² | · | · | ± | · | · | · | · | · |
| Transferência | − origem, + destino | · | · | só entre conta incluída e conta fora do saldo | · | · | 50/30/20: D, se classificada | · | · |
| Dívida ainda não registrada (`debtPayment`) | − | · | D | − | D | D | D | D | D |
| Dívida já registrada como despesa (`recordedDebtPayment`) | − | · | · | − | · | · | · | · | · |
| Juros e multa (`lateCharge`) | − | · | D | − | D | D | D | D | D |
| Parcela de acordo pendente, dívida não registrada | · | · | D ³ | − | D | previsto | só Com previsões | · | D |
| Parcela de acordo pendente, dívida já registrada | · | · | · | − | · | · | · | · | D |

1. Receita parcelada não entra em Compromissos (limitação documentada).
2. Muda o saldo, mas fica fora de entradas e saídas do resumo da conta.
3. Fica fora do widget de pessoas.

`personSettlement` continua no enum, mas o código atual não cria lançamentos com essa origem.

## 3. Situação do lançamento

| Situação | Saldo | Painel | Previsto | Status | Orçamento | Lançados | Com previsões | Evolução | Compromissos |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Avulso ou parcela pendente | não | sim | sim | pendente | lançado | sim | sim | sim | sim |
| Avulso ou parcela pago | sim | sim | sim | confirmado | lançado | sim | sim | sim | sim |
| Recorrente prevista | não | sim | sim | pendente | previsto | não | sim | sim | sim |
| Recorrente confirmada, fora do cartão | sim | sim | sim | confirmado | lançado | sim | sim | sim | sim |
| Recorrente no cartão, data da compra já chegou | pela fatura | sim | sim | conforme a fatura | lançado | sim | sim | sim | sim |
| Recorrente no cartão, data da compra futura | não | sim | sim | conforme a fatura | previsto | não | sim | sim | sim |
| Compra no cartão, fatura paga em parte | parte paga | sim | sim | tudo pendente | lançado | sim | sim | sim | sim |

## 4. Pessoas

| Leitura | Parte considerada |
| --- | --- |
| Saldo, trava de transferência, Painel, Previsto, Status, Orçamento, 50/30/20, Compromissos | Só a da pessoa administradora |
| Distribuição e Evolução | Administradora por padrão; aceita outra pessoa ou todas |
| Widget de pessoas | Cada pessoa com a sua parte |
| Fatura, lista de lançamentos, Contas a pagar | Valor inteiro, de todas as pessoas |
| Acertos | Só pessoas externas: despesas − estornos − acertos do mês; receitas não entram |

- Na fatura, crédito que sobra de alguém abate primeiro a parte da administradora e depois a das
  demais; o pagamento vai até o que falta da fatura.
- Despesa paga pela conta em nome de pessoa externa **não baixa o saldo**; só aparece em Acertos.
- Acerto recebido também não movimenta conta.
- Pagamento da fatura por pessoa externa quita a parte dela na fatura, mas não o que ela deve em
  Acertos: o acerto é manual e independente, por decisão da versão 0.3.0.

## 5. Conta marcada como Fora do saldo total

Os lançamentos da conta, e os dos cartões ligados a ela, contam só no saldo da própria conta, na
fatura, em Contas a pagar e nas listas. Ficam fora do saldo total e de todas as leituras de receita e
despesa: Painel, Previsto, Status, widget de pessoas, Orçamento, 50/30/20, Distribuição, Evolução e
Compromissos.

- Numa ocorrência recorrente confirmada, vale a conta da baixa, mesmo que a série use outra.
- Transferência entre conta incluída e conta fora do saldo muda o Previsto, não o resultado.

## 6. Totais negativos

| Leitura | Mês com só um estorno de 40 |
| --- | --- |
| Painel | Receitas 0, despesas 0, **resultado +40** |
| 50/30/20 e Distribuição | Despesa −40 |
| Evolução | Despesa do mês 0; a categoria e o resultado mantêm o sinal |
| Orçamento | 0 |
| Compromissos | Comprometido 0 |
| Fatura | 0, e o crédito abate a seguinte |
| Categorias do painel | Oculta a categoria negativa e desconta o crédito das demais |
| Categorias no MCP | Valor real de cada categoria, com o crédito informado à parte |

**Crédito entre faturas:** é calculado, nunca gravado.

- Fatura sem pagamento em que os estornos passam das compras leva a sobra para a seguinte, e assim
  por diante até acabar. O crédito é de cada pessoa.
- Fatura já marcada como paga não recebe crédito. Com pagamento parcial, recebe até o que falta, e a
  sobra não segue adiante.
- Fatura coberta inteira pelo crédito aparece como confirmada no Status. O Previsto mantém a compra e o
  estorno até a quitação, porque um anula o outro.
- A despesa do mês continua inteira nos relatórios; o crédito muda só o valor da fatura e o limite.
