# Conciliação com lançamentos existentes

A conciliação liga algo observado fora do sistema, como uma captura do Companion ou uma linha de
extrato importada, a um lançamento que o usuário já registrou, para que a mesma movimentação não
seja lançada duas vezes. A correspondência nunca decide sozinha: ela ordena candidatos e indica se
um deles se destaca; a escolha é sempre do usuário.

## Regra de correspondência

A regra é pura e fica em `packages/domain/src/reconciliation.ts`.

- **Valor:** igual em centavos, sem sinal. Diferenças de ponto flutuante não impedem a
  correspondência; um centavo de diferença impede.
- **Data:** dentro de uma tolerância de 3 dias, sem passar de 15.
- **Efetivo × previsto:** um lançamento pendente é reconhecido pelo valor e pela data previstos.
  Um baixado também é reconhecido pelos efetivos: o valor pode ser o previsto, o pago ou o total
  debitado com juros e multa separados (`valor efetivo + lateChargeAmount`), e conta a data, entre
  compra e baixa, mais próxima. Assim um boleto pago com juros e uma compra antiga registrada como
  paga hoje continuam reconhecidos. Veja [baixas efetivas](settlements.md).
- **Ordenação:** proximidade da data e semelhança da descrição, sem diferenciar acentos,
  maiúsculas ou pontuação.
- **Situação:** `none` (sem candidatos), `single` (um candidato se destaca com folga) ou
  `multiple` (o usuário escolhe). Em empate, a situação é sempre `multiple`.
- **Lotes:** `assignReconciliationMatches` reserva cada lançamento para no máximo uma linha,
  melhores pares primeiro, para que duas linhas iguais nunca apontem para o mesmo lançamento.

## Caixa de entrada

Ao revisar uma captura pendente, a web consulta as candidatas. Se houver alguma, mostra
**Já existe um lançamento parecido**, com a opção de conciliar ou de criar um novo lançamento.
Sem candidatas, segue direto para o formulário.

| Método e rota | Responsabilidade |
| --- | --- |
| `GET /inbox/{id}/matches` | Candidatas de uma captura pendente, a melhor primeiro. Captura sem valor retorna `none`. |
| `POST /inbox/{id}/process` | Concilia: vincula a captura a um lançamento do usuário, sem alterá-lo. |
| `POST /inbox/{id}/unlink` | Desfaz a conciliação: a captura volta para as pendentes e o lançamento é mantido. |
| `GET /inbox/matches?ids=a,b` | Situação de até 100 capturas pendentes de uma vez, para a lista. |

Na lista de pendentes, cada captura com candidata mostra o selo **Possível correspondência** (ou
**N correspondências possíveis**) antes mesmo de ser aberta. A situação de uma página inteira vem
de `GET /inbox/matches`, que procura as candidatas de cada captura na janela dela, com o mesmo
limite da revisão individual: uma leitura única para a página precisaria de um teto, e o teto
esconderia as candidatas de algumas capturas. IDs de outro usuário ou já resolvidos são
ignorados, e capturas sem valor não aparecem na resposta.

- A busca usa o dia da notificação no fuso do Brasil e considera lançamentos comuns, pagamentos
  de fatura e pagamentos de dívida (`debtPayment` e `recordedDebtPayment`); de uma transferência
  entre contas, só o lado de saída.
- Conciliar aceita só o que a busca poderia oferecer, mesmo quando o cliente envia outro ID do
  usuário: ajustes de saldo, acertos entre pessoas, estornos e o lado de entrada de uma
  transferência respondem `400 inbox_transaction_not_reconcilable`.
- Lançamentos já vinculados a outra captura não aparecem. O índice único
  `inbox_items_user_id_transaction_id_unique` garante essa regra também sob concorrência, e a API
  responde `409 inbox_transaction_already_linked`.
- `resolution` registra como a captura foi resolvida: `created` (criou o lançamento) ou
  `reconciled` (vinculada a um existente). Só capturas `reconciled` podem ser desvinculadas;
  desfazer uma `created` deixaria o lançamento para trás e convidaria a duplicar
  (`409 inbox_item_not_reconciled`).
- Conciliar não efetiva nem altera o lançamento. A baixa continua no fluxo próprio.
- Ocorrências recorrentes ainda não confirmadas não existem como lançamento e não são candidatas.
- Na [confirmação em lote de capturas sugeridas](inbox-rules.md#confirmação-em-lote-de-capturas-sugeridas),
  qualquer captura com candidata existente — ou com outra captura pendente de mesmo valor na janela
  de 3 dias — é mantida automaticamente na fila normal.

A migration `0036_inbox_reconciliation` marca as capturas já processadas como `created` e, se
duas capturas apontavam para o mesmo lançamento, mantém o vínculo só na mais antiga.

## Importação de extratos

Ao escolher o destino, a revisão consulta as candidatas de todas as linhas de uma vez.

| Método e rota | Responsabilidade |
| --- | --- |
| `POST /transactions/imports/matches` | Candidatas de cada linha no destino escolhido, com uma sugestão reservada por linha. |
| `POST /transactions/imports` | Linhas `create` criam lançamentos; linhas `reconcile` vinculam o lançamento indicado. |
| `DELETE /transactions/imports/{batchId}` | Remove o que o lote criou e desfaz as conciliações dele. |

- Só entram lançamentos do mesmo destino e do mesmo sentido (despesa ou receita): comuns,
  pagamentos de fatura, estornos e pagamentos de dívida (`debtPayment` e `recordedDebtPayment`).
  Lançamentos já conciliados por outra importação não aparecem.
- Com um candidato que se destaca, a linha vem marcada **Já registrado** e selecionada para
  conciliar. Com vários, vem **Possível duplicata**, desmarcada, e o usuário escolhe.
- Conciliar um lançamento **pendente em conta** o efetiva com o valor e a data do extrato, pelo
  fluxo de [baixas](settlements.md), sem mudar o valor previsto. Lançamentos já efetivados,
  transferências e lançamentos de cartão só são vinculados.
- A tabela `transaction_import_reconciliations` guarda cada vínculo com o identificador da linha do
  extrato, de modo que reenviar o arquivo mostra a linha como já importada. Índices únicos impedem
  que dois lotes concorrentes conciliem o mesmo lançamento; o segundo recebe
  `409 IMPORT_MATCH_STALE` e a revisão deve ser recarregada.
- Desfazer um lote apaga os lançamentos criados por ele e remove os vínculos. A baixa feita pela
  importação só é desfeita se o lançamento continua com o valor e a data que ela gravou; se o
  usuário mudou a baixa depois, ela é mantida.

### Linhas de transferência

Em conta, o tipo de cada linha pode ser trocado na revisão, inclusive para **Transferência**. A
linha passa a pedir a outra conta: **Para** num débito do extrato e **De** num crédito. A
importação cria as duas pernas com o mesmo `transferId`, a forma de pagamento transferência
bancária e a categoria interna de transferência; só a perna da conta do extrato guarda o
identificador da linha, de modo que reenviar o arquivo a mostra como já importada. Desfazer o lote
apaga as duas pernas.

No contrato, a linha envia `type: "transfer"`, `transferDirection` (`outgoing` ou `incoming`) e
`transferAccountId`, sempre com `resolution: "create"` e sem categoria. Cartões não aceitam
transferência, e a outra conta precisa ser do usuário, estar ativa e ser diferente do destino.
Linhas de transferência não são conciliadas nem ensinam categoria para importações futuras.

Diferente da transferência registrada à mão, a importada **não verifica o saldo** da conta de
origem. O extrato descreve uma movimentação que o banco já fez: recusá-la por falta de saldo no
OpenMonetis impediria registrar o que aconteceu, e a diferença costuma vir de lançamentos que ainda
não foram registrados. Por isso uma linha **De** outra conta pode deixar essa conta negativa até o
usuário completar os lançamentos dela.

### Limitações conhecidas

- Parcelas de cartão e ocorrências recorrentes ainda não confirmadas não existem como lançamento
  e não são candidatas; a linha correspondente é importada como nova se o usuário não a desmarcar.

## Verificação

Execute `pnpm test`, `pnpm test:inbox:integration` e `pnpm test:imports:integration`. Na interface, registre uma despesa, envie ou
crie uma captura com o mesmo valor perto da data, concilie em **Revisar**, confira o selo
**Conciliado** em Confirmados e desfaça o vínculo.
