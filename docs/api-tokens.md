# Acesso por API

Tokens pessoais para scripts, automações e agentes de IA usarem a API do OpenMonetis sem a senha nem
uma sessão completa da conta. Cada token tem permissão, validade e revogação próprias.

## Criar e usar

Em **Ajustes > Integrações > Acesso por API**, escolha o nome, a permissão e a validade. O token
aparece uma única vez, ao ser criado ou renovado.

Envie o token em cada requisição, no prefixo público `/api/v1`:

```bash
curl "https://financas.exemplo.com/api/v1/transactions?period=2026-12" \
  -H "Authorization: Bearer $OPENMONETIS_API_TOKEN"
```

`GET /api/v1/openapi.json` descreve a API. As operações que aceitam o token listam o security scheme
`apiTokenBearer`, e `x-api-token-permission` informa a permissão mínima de cada uma.

Para repetir uma criação com segurança, envie `Idempotency-Key` em `POST /transactions`, conforme a
[idempotência](mobile-auth.md#idempotência-idempotency-key).

## Permissão

| Permissão | Valor na API | O que permite |
| --- | --- | --- |
| Só leitura (padrão) | `read` | Consultas e simulações, que não gravam nada. |
| Leitura e escrita | `readWrite` | As mesmas consultas, além de criar e editar dados financeiros. |

Nenhum token exclui registros, desfaz baixas, reabre faturas, desfaz movimentos de dívidas nem pausa,
pula ou encerra recorrências. A mudança de valor de um orçamento recorrente também fica fechada, porque
descarta os ajustes dos meses seguintes. Essas operações continuam na interface.

Editar substitui os valores atuais, inclusive etiquetas e divisões, e pode arquivar ou inativar
cadastros e mudar o prazo final de uma recorrência. Lançamentos divididos com uma pessoa conectada continuam sincronizados com a conta dela.

## Operações abertas

A lista fica em `packages/domain/src/api-tokens.ts`, por método e caminho. O que não está na
lista fica fechado, e `pnpm test:api-tokens:integration` falha se uma rota nova coincidir com uma
operação aberta.

Estão abertas as operações de contas, cartões, faturas, lançamentos, importação, recorrências, contas
a pagar, orçamentos, regra 50/30/20, metas, dívidas, categorias, etiquetas, acertos, calendário,
visão geral e relatórios. Pessoas podem ser consultadas, mas não alteradas, porque o e-mail delas
define o destino dos extratos automáticos.

Ficam fechados conta e segurança, pareamento, tokens, conexões entre pessoas e gastos externos,
extratos por e-mail, assistente de IA, preferências, anotações, anexos, notificações e Caixa de
entrada. O calendário e a visão geral ainda mostram as tarefas com prazo e a quantidade de capturas
pendentes.

| Situação | HTTP | `code` |
| --- | --- | --- |
| Token inválido, expirado ou revogado | `401` | `unauthorized` |
| Escrita com token de leitura | `403` | `api_token_read_only` |
| Operação fechada para tokens, ou desfazer uma baixa | `403` | `api_token_operation_not_allowed` |

Quando o cabeçalho traz um token de API, ele prevalece sobre o cookie de sessão.

## Validade e revogação

- A validade é de 30, 90 (padrão) ou 365 dias, contados da criação. O uso não a renova.
- Renovar gera outro token com o mesmo nome, a mesma permissão e a mesma duração, e o anterior para
  de funcionar na hora.
- Revogar encerra o acesso imediatamente. Zerar os dados financeiros também revoga todos os tokens.
- Cada usuário mantém até dez tokens ativos. Tokens expirados ou revogados saem da lista.
- As mutações seguem o [rate limit da API](environment-variables.md).

## Armazenamento

O token usa o prefixo `opma_` e 256 bits de aleatoriedade. O servidor guarda apenas o digest
HMAC-SHA-256, derivado de [`DEVICE_TOKEN_SECRET`](device-token-secret.md); trocar esse segredo
invalida os tokens existentes.

## Gestão

Estas rotas exigem uma sessão e não aceitam tokens de API:

- `GET /api-tokens` lista os tokens ativos, com `permission`, `lifetimeInDays`, `lastUsedAt`,
  `expiresAt` e `expiresSoon` (até 7 dias para expirar);
- `POST /api-tokens` recebe `name`, `permission` e `lifetimeInDays` e devolve o token;
- `POST /api-tokens/{id}/rotate` renova o token;
- `DELETE /api-tokens/{id}` revoga o token.
