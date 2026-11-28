# Dívidas

A tela **Dívidas** (Finanças › Dívidas) acompanha contas vencidas que ainda não foram pagas: o
valor original, os juros e correções que o credor cobra depois, os pagamentos e um eventual acordo
parcelado. Uma dívida não altera o saldo de nenhuma conta até ser paga. Juros cobrados junto com
uma conta paga com atraso ficam na baixa da conta, descrita em
[baixas efetivas](settlements.md#juros-e-multa-na-baixa).

## Cadastro

Uma dívida tem credor ou descrição, valor original, vencimento original (hoje ou antes) e,
opcionalmente, o valor cobrado hoje. A diferença entre o valor cobrado e o original fica no
histórico como juros e correções. O cadastro pergunta se o gasto já está registrado no
OpenMonetis:

- **Ainda não está registrada**: um acordo, multa ou cobrança antiga que nunca virou lançamento.
  Os pagamentos contam como despesa na categoria escolhida e aparecem em orçamentos e relatórios.
- **Já está registrada como despesa**: por exemplo, uma fatura de cartão não paga, com as compras
  já lançadas. Os pagamentos só saem da conta, na categoria de sistema **Pagamentos**, e ficam
  fora de orçamentos e relatórios de gastos, como o pagamento de fatura. Assim o gasto não conta
  duas vezes.

Editar uma dívida muda apenas nome, categoria dos pagamentos e observação. Valores mudam pelo
histórico.

## Histórico

O saldo é o valor original somado aos registros do histórico. Cada registro tem data e efeito
assinado no saldo:

| Registro | Efeito | Movimenta conta |
| --- | --- | --- |
| Atualizar saldo | Diferença para o valor que o credor cobra agora: juros (positivo) ou desconto (negativo). | Não |
| Pagamento | Reduz o saldo; não pode passar do saldo. | Sim, com um lançamento efetivado |
| Acordo | Diferença entre o total acordado e o saldo, quando houver. | Não |
| Parcela paga | Reduz o saldo pelo valor exato da parcela. | Sim, com um lançamento efetivado |

Pagamentos geram uma despesa efetivada na conta escolhida, na data do pagamento, em nome da
pessoa administradora, com origem `debtPayment` (ou `recordedDebtPayment` quando o gasto já estava
registrado). Esses lançamentos só mudam pela dívida: editar ou excluir pela lista de lançamentos
é recusado com `GENERATED_TRANSACTION_IMMUTABLE`.

**Desfazer último registro** remove o registro mais recente e, se for um pagamento, o lançamento e
a saída da conta. Os registros são desfeitos do mais novo para o mais antigo, então o histórico
nunca guarda um pagamento maior que o saldo que ele quitou. Excluir a dívida remove o histórico e
os lançamentos de todos os pagamentos.

## Acordo parcelado

**Renegociar** está disponível para dívidas em aberto sem acordo. O total do acordo vira o novo
saldo e é dividido em parcelas mensais (de 1 a 120) a partir do vencimento da primeira; os
centavos que sobram ficam nas primeiras parcelas e cada uma tem ao menos um centavo. Parcelas que
vencem em dia inexistente no mês usam o último dia dele.

Com um acordo, a dívida aceita apenas pagamento de parcela, cada uma pelo seu valor. Parcelas
vencidas sem pagamento aparecem como atrasadas. O acordo só é desfeito depois das parcelas pagas
dele; desfazê-lo devolve a dívida ao saldo anterior.

As parcelas vivem na própria dívida e não são lançamentos parcelados: aparecem na tela de Dívidas,
não em **Contas a pagar** nem no calendário. Só a parcela paga vira lançamento, para não contar o
mesmo valor duas vezes.

## Contrato HTTP

Todas as rotas exigem sessão, filtram pelo usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /debts` | Lista com `items` e `totals` das dívidas em aberto (saldo, valor original, juros, pago e quantidade). |
| `POST /debts` | Cadastra; `recordedAsExpense` é obrigatório e `currentBalance` é opcional. |
| `GET /debts/{id}` | Dívida com histórico, acordo e parcelas. |
| `PATCH /debts/{id}` | Edita `name`, `paymentCategoryId` e `note`. |
| `DELETE /debts/{id}` | Exclui a dívida, o histórico e os lançamentos dos pagamentos. |
| `POST /debts/{id}/balance-updates` | Registra o saldo cobrado em uma data. |
| `POST /debts/{id}/payments` | Pagamento com `amount`, `date`, `accountId`, `paymentMethod` e `categoryId` opcional. |
| `POST /debts/{id}/agreement` | Acordo com `totalAmount`, `installmentCount` e `firstDueDate`. |
| `POST /debts/{id}/agreement/installments/{number}/payment` | Paga uma parcela. |
| `POST /debts/{id}/undo` | Desfaz o registro mais recente. |

Erros de regra respondem `400` com códigos como `debt_has_agreement`,
`debt_payment_exceeds_balance`, `debt_installment_already_paid`, `debt_nothing_to_undo` e
`debt_payment_category_required`. Dívidas, contas e categorias de outro usuário respondem `404`
(ou `debt_category_invalid`). Cada mudança trava a dívida no banco antes de planejar o registro, de
modo que duas mudanças simultâneas não usam o mesmo saldo.

A migration `0041_debts` cria `debts`, `debt_entries` e `debt_agreements` e adiciona as origens de
lançamento dos pagamentos.

## Verificação

```bash
pnpm test:debts:integration
pnpm test:e2e apps/web/e2e/debts.spec.ts
```

A integração verifica saldo, pagamentos com movimento de conta, a categoria de pagamentos de
dívidas já registradas, acordo e parcelas, desfazer em ordem, exclusão e isolamento entre
usuários. O teste no navegador cadastra, paga, renegocia, paga uma parcela e desfaz o pagamento
conferindo o saldo da conta.
