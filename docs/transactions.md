# Lançamentos (núcleo)

Lançamentos representam toda movimentação financeira persistida em `transactions` — receitas,
despesas e transferências. Este guia reúne o modelo central (origens, imutabilidade, estornos,
ações em lote, cópias, exportação e importação). Os fluxos especializados têm guias próprios:

- [Baixas efetivas e contas a pagar](settlements.md)
- [Lançamentos recorrentes](recurring-transactions.md)
- [Parcelamentos e antecipações](installments.md)
- [Transferências entre contas](transfers.md)
- [Conciliação de extratos e Caixa de entrada](reconciliation.md)
- [Cartões e faturas](cards-and-invoices.md)

## Tipos, condições e origens

A lógica central fica em `packages/domain/src/transactions.ts`:

- **Tipos (`transaction_type`):** `income` (armazenado positivo), `expense` (armazenado negativo) e
  `transfer` (duas pernas com o mesmo `transferId`: saída negativa na origem, entrada positiva no
  destino). Na listagem `GET /transactions`, as duas pernas aparecem mescladas em um único item
  (`transferLeg: "both"`), exceto quando filtrado no modo `view=accountStatement`.
- **Condições (`transaction_condition`):** `single`, `installment` (`2`–`60` parcelas) e `recurring`
  (frequências `weekly`, `biweekly`, `monthly`, `bimonthly`, `quarterly`, `semiannual` e `annual`).
- **Meios de pagamento (`payment_method`):** `credit_card`, `debit_card`, `pix`, `cash`, `boleto`,
  `benefits` e `bank_transfer`. Apenas lançamentos de `accountBalanceAdjustment` têm
  `paymentMethod: null`.

### Origens (`transaction_origin`) e regras de proteção

| Origem | Uso | Edição / cópia | Exclusão direta | Conta como gasto |
| --- | --- | --- | --- | --- |
| `regular` | Lançamentos comuns, importados e rendimentos | Sim | Sim (sem estornos) | Sim |
| `refund` | Estorno parcial ou total | Não (`GENERATED_TRANSACTION_IMMUTABLE`) | Sim | Reduz despesa (`isExpenseReduction`) |
| `accountBalanceAdjustment` | Ajuste de saldo de conta | Não (`BALANCE_ADJUSTMENT_IMMUTABLE`) | Sim | Não (só ajusta saldo da conta) |
| `invoicePayment` | Pagamento de fatura de cartão | Não | Não (desfazer na fatura) | Não (`settlesCountedSpending`) |
| `invoiceAdjustment` | Ajuste de fatura ou desconto de antecipação | Não | Não (remover na fatura/antecipação) | Reduz ou ajusta despesa |
| `personSettlement` | Acerto/repasse entre pessoas | Não | Não | Não |
| `lateCharge` | Juros e multa gerados na baixa | Não | Não (desfazer a baixa) | Sim |
| `debtPayment` | Pagamento de dívida não registrada como despesa | Não | Não (desfazer na dívida) | Sim |
| `recordedDebtPayment` | Pagamento de dívida já registrada como despesa | Não | Não (desfazer na dívida) | Não (`settlesCountedSpending`) |

Parcelas e entradas pendentes de acordos ativos em [Dívidas](debts.md) também são projetadas na
listagem `GET /transactions` (inclusive com `payables=true`) como lançamentos pendentes
(`isSettled: false`, `recordId: null`, imutáveis no módulo de lançamentos) usando a origem
correspondente (`debtPayment` ou `recordedDebtPayment`). Elas não entram no extrato de conta
(`view=accountStatement`) até serem pagas, quando passam a aparecer apenas pelo lançamento efetivo
criado na baixa da parcela.

Outras proteções na edição/exclusão:

- Alterar campos financeiros de um lançamento já baixado exige desfazer a baixa antes
  (`400 SETTLEMENT_REQUIRES_UNDO`); confirmar ou desfazer baixa em não-transferências deve usar as
  rotas de baixa (`400 SETTLEMENT_USE_ACTION`).
- Alterar a quantidade de parcelas em série já criada responde `400 INSTALLMENT_COUNT_IMMUTABLE`.
- Criar parcelas com menos de um centavo cada, ou para cada pessoa da divisão, responde
  `400 INSTALLMENT_AMOUNT_TOO_SMALL`.
- Excluir um lançamento que possui estornos vinculados responde `400 TRANSACTION_HAS_REFUNDS` (os
  estornos devem ser removidos primeiro).

## Estornos parciais e totais

`POST /transactions/{id}/refunds` cria um lançamento `type: "income"`, `origin: "refund"` vinculado
em `transaction_refunds`:

- Válido apenas para despesas `origin: "regular"` (`400 TRANSACTION_NOT_REFUNDABLE`), com
  `receivedAt` não futuro (`400 REFUND_DATE_FUTURE`) e valor em centavos até o saldo ainda
  estornável (`400 INVALID_REFUND_AMOUNT`).
- Em compras no cartão, `invoicePeriod` é obrigatório (`400 REFUND_INVOICE_REQUIRED`) e a fatura
  alvo não pode estar paga (`400 INVOICE_ALREADY_PAID`); fora do cartão, `invoicePeriod` é proibido
  (`400 REFUND_INVOICE_NOT_ALLOWED`).
- Se a despesa original tiver rateio (`transaction_splits`), o estorno é distribuído
  proporcionalmente em centavos entre os participantes (`allocateRefundByResponsibility`),
  herdando etiquetas, categoria e pessoa/conta/cartão.
- Concorrência é protegida com `pg_advisory_xact_lock` e `SELECT ... FOR UPDATE` sobre o lançamento
  original (`409 TRANSACTION_REFUND_CONFLICT` em disputa simultânea).

## Ações em lote

As rotas `/transactions/bulk/*` têm rate limit próprio (**30 requisições/min** por usuário) e
aceitam de `1` a `500` itens, executando de forma atômica:

- `PATCH /transactions/bulk/category`: recategoriza lançamentos `regular` (exceto transferências)
  para uma categoria não-sistema do mesmo tipo (`400 BULK_CATEGORY_INCOMPATIBLE`).
- `PATCH /transactions/bulk/names`: renomeia até 500 lançamentos `regular` (sem IDs repetidos).
- `PATCH /transactions/bulk/tags`: adiciona ou remove até 20 etiquetas por operação, respeitando o
  teto de `20` etiquetas por lançamento (`400 TAG_LIMIT_EXCEEDED`).
- `POST /transactions/bulk/delete`: remove em lote lançamentos `regular`, `refund` e
  `accountBalanceAdjustment` (exceto transferências e despesas com estornos), limpando gastos
  externos pendentes e anexos órfãos.

Ocorrências recorrentes não confirmadas, transferências e lançamentos gerados são rejeitados em
ações em lote não aplicáveis (`400 BULK_ACTION_UNSUPPORTED`).

## Ordenação da listagem

O parâmetro `sort` de `GET /transactions` vale para o período inteiro, antes da paginação:

| `sort` | Ordem |
| --- | --- |
| `recent` (padrão) | Até hoje, do mais recente ao mais antigo; depois os próximos, do mais perto ao mais distante |
| `oldest` | Do mais antigo ao mais recente, inclusive datas futuras |
| `dueDate` | Vencimento mais próximo; lançamentos sem vencimento ficam no fim |
| `amount` e `amountAsc` | Maior ou menor valor, sem considerar o sinal; compras divididas usam o total |
| `name` e `nameDesc` | Descrição de A a Z ou de Z a A, sem diferenciar maiúsculas e acentos; nomes iguais ficam do mais recente ao mais antigo |

Em `recent` e `oldest`, a data é a da compra ou, em `view=accountStatement`, a do movimento. Um
lançamento é **próximo** quando a data é posterior a hoje (no Brasil) e ele ainda não foi baixado,
inclusive cobranças futuras no cartão. Assim, ocorrências de recorrências que ainda não aconteceram
não aparecem antes do último lançamento real.

O filtro opcional `timing` separa os dois grupos: `upcoming` devolve só os próximos e `current`, todos
os demais; `total` e a paginação consideram apenas o grupo pedido. Na ordem padrão, a interface usa
esse filtro para mostrar **Próximos** em um bloco recolhível no topo da lista, fora da paginação, com
a contagem sempre visível e até os 100 mais próximos. Ele começa fechado quando há lançamentos até
hoje. Nas outras ordens, tudo fica em uma lista só.

O seletor **Ordenar por** oferece todas as ordens. No computador, os cabeçalhos **Descrição** e
**Valor** também alternam as ordens dessas colunas. No celular, a lista só é separada por dia em
`recent` e `oldest`; nas outras ordens ela é corrida e cada lançamento mostra a própria data. O
comportamento é o mesmo no extrato da conta, na fatura, na categoria e na pessoa.

## Cópias e exportação

- **Cópias (`POST /transactions/{id}/copy` e `POST /transactions/recurring-rules/{id}/copy`):**
  duplicam lançamentos `regular` ou regras recorrentes acrescentando `" (cópia)"` ao nome e
  preservando rateios, etiquetas, observações e anexos finalizados. Ao copiar uma parcela, a nova
  série usa `installment_series.original_amount` (sem multiplicar o valor arredondado de uma única
  parcela) e reaplica o rateio proporcionalmente.
- **Exportação (`GET /transactions/export?format=csv|xlsx`):** aplica todos os filtros e a ordem de
  `GET /transactions` sem paginação (período padrão = mês atual no Brasil), devolvendo
  `{ fileName, contentType, contentBase64, rowCount }` com 18 colunas em PT-BR e pernas de
  transferência separadas (`mergeTransfers: false`). O CSV usa UTF-8 BOM, delimitador `;` e
  proteção contra injeção de fórmulas (`=`, `+`, `-`, `@`).

## Importação de extratos (OFX/QFX e XLSX)

Além da [conciliação com lançamentos existentes](reconciliation.md#importação-de-extratos), o fluxo
de importação cobre:

- **Modelo XLSX (`GET /transactions/imports/template`):** gera planilha pronta com colunas `Data`,
  `Descrição`, `Valor`, `Tipo` (`despesa,receita`) e `Categoria`.
- **Prévia (`POST /transactions/imports/preview`):** aceita `.ofx`, `.qfx` (Windows-1252) e `.xlsx`
  até **5 MiB** (`400 IMPORT_FILE_TOO_LARGE`) e até **1.000 linhas** (`400 IMPORT_TOO_MANY_ROWS`).
  Valores de OFX aceitam ponto ou vírgula decimal, com ou sem separador de milhar.
  Calcula `sourceFingerprint` (SHA-256), sinaliza duplicatas já importadas ou conciliadas e sugere
  categorias aprendidas em `import_category_mappings` por descrição normalizada.
- **Confirmação (`POST /transactions/imports`):** exige coerência com o destino (cartão requer
  `credit_card` + `invoicePeriod`, validando fatura paga `400 INVOICE_ALREADY_PAID` e limite
  `400 CARD_LIMIT_EXCEEDED`; conta proíbe `credit_card` e aceita linhas `type: "transfer"`).
  Lançamentos importados em conta entram já efetivados (`isSettled: true`). Apenas linhas novas
  comuns atualizam `import_category_mappings`.
- **Desfazer lote (`DELETE /transactions/imports/{batchId}`):** apaga lançamentos criados pelo lote
  e desfaz conciliações/baixas feitas por ele (preservando baixas editadas depois pelo usuário).

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /transactions` | Lista paginada (`pageSize` 5–100) com filtros de período, busca, tipo, condição, meio, baixa, `payables`, `view=accountStatement`, pessoas, categorias, etiquetas, anexos e divisão. |
| `POST /transactions` | Cria lançamento avulso, parcelado, recorrente ou transferência. |
| `GET /transactions/{id}`, `PATCH /transactions/{id}`, `DELETE /transactions/{id}` | Consulta, edição e exclusão (`scope: single\|future\|series` em parcelas). |
| `POST /transactions/{id}/copy`, `POST /transactions/recurring-rules/{id}/copy` | Duplica lançamento regular ou regra recorrente. |
| `POST /transactions/{id}/refunds` | Registra estorno parcial ou total. |
| `GET /transactions/export?format=csv\|xlsx` | Exporta lançamentos filtrados em CSV ou XLSX. |
| `GET /transactions/establishments/recent` | Até 100 nomes recentes de estabelecimentos (últimos 2 meses). |
| `PATCH /transactions/bulk/{category,names,tags}`, `POST /transactions/bulk/delete` | Operações em lote (até 500 registros). |
| `GET /transactions/imports/template`, `POST /transactions/imports/{preview,matches}`, `POST /transactions/imports`, `DELETE /transactions/imports/{batchId}` | Fluxo completo de importação e desfazimento de lotes. |

*(Rotas de prévia de parcelas, prazo final/ações de recorrência e baixas estão detalhadas nos guias
vinculados no topo.)*

Tabelas principais: `transactions`, `transaction_splits`, `transaction_tags`,
`transaction_refunds`, `installment_series`, `import_category_mappings`,
`transaction_import_reconciliations` e `transaction_attachments`.

## Verificação

```bash
pnpm test
pnpm test:transactions:integration
pnpm test:imports:integration
pnpm test:financial-integrity:integration
```

As integrações verificam estornos parciais/concorrentes, isolamento entre usuários, lotes atômicos,
cópias de parcelas e recorrências, importação OFX/XLSX e desfazimento de lotes.
