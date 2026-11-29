# Transferências entre contas

Uma transferência move dinheiro entre duas contas do usuário. Ela é gravada como duas pernas com o
mesmo `transferId`: a saída, negativa, na conta de origem, e a entrada, positiva, na de destino.
Editar ou excluir uma perna altera ou remove as duas. Transferências podem ser avulsas ou
[recorrentes](recurring-transactions.md#transferências-recorrentes).

## Saldo da conta de origem

Por padrão, uma transferência efetivada não pode levar mais do que a conta de origem tem. A API
responde `400 INSUFFICIENT_TRANSFER_BALANCE` e nada é gravado. A verificação trava a conta de
origem dentro da transação do banco, de modo que duas transferências simultâneas não gastam o mesmo
saldo. Ela vale ao:

- criar uma transferência já efetivada;
- efetivar uma transferência pendente;
- editar uma transferência efetivada para levar mais ou para sair de outra conta;
- confirmar uma ocorrência de transferência recorrente.

Editar sem aumentar o valor nem trocar a conta de origem, por exemplo só a descrição ou a data,
não verifica o saldo de novo. Assim uma conta que ficou negativa por outros lançamentos não impede
de corrigir transferências já registradas.

Despesas não passam por essa verificação: uma compra pode deixar a conta negativa. Transferências
importadas de extrato também não, porque registram o que o banco já fez (veja
[conciliação](reconciliation.md#linhas-de-transferência)).

## Permitir saldo negativo

Contas com limite no banco, como o cheque especial, podem concluir uma transferência que deixa o
saldo negativo. Para registrar essa movimentação no OpenMonetis, ative **Permitir saldo negativo**
na conta (`allowNegativeBalance` em `POST /accounts`, `PUT /accounts/{id}` e `PATCH /accounts/{id}`). A opção é desligada por
padrão e vale para a conta de origem da transferência.

- Com a opção ligada, a transferência é gravada mesmo sem saldo e a conta mostra o saldo negativo
  normalmente. Entradas posteriores atualizam o saldo sem exigir a edição da transferência.
- O formulário de transferência mostra o saldo atual de cada conta nas listas de origem e destino,
  como a API o informa, e avisa quando a conta de origem permite saldo negativo. O cálculo do saldo
  continua só na API.
- Desligar a opção não altera transferências já registradas. Novas transferências e edições que
  levam mais voltam a ser verificadas.
- A opção não registra o limite do banco nem calcula juros do cheque especial.

Em `PUT /accounts/{id}`, omitir `allowNegativeBalance` mantém o valor atual. A migration
`0039_account_negative_balance` adiciona a coluna `allow_negative_balance`, falsa para as contas
existentes.

## Verificação

Execute `pnpm test`, `pnpm test:transactions:integration` e `pnpm test:e2e`, que percorre o fluxo
abaixo no navegador. Na interface, com uma conta de origem
zerada, tente transferir e confira o bloqueio; ative **Permitir saldo negativo** na conta, transfira
de novo e confira o saldo negativo na origem e o crédito no destino.
