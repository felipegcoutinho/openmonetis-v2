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

As respostas de sucesso seguem o formato `{ "data": ..., "error": null }`, e os erros,
`{ "error": true, "message": "...", "code": "..." }`. A lista de lançamentos é paginada por `page` e
`pageSize` (`5`, `10`, `20`, `30`, `40`, `50` ou `100`) e devolve `items`, `total`, `page` e
`pageSize` em `data`. O parâmetro `sort` define a [ordem](transactions.md#ordenação-da-listagem).

Para criar um lançamento, use um token com escrita. Os identificadores vêm de `GET /people`,
`GET /categories` e `GET /accounts`:

```bash
curl -X POST "https://financas.exemplo.com/api/v1/transactions" \
  -H "Authorization: Bearer $OPENMONETIS_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: mercado-2026-12-18-001" \
  -d '{
    "type": "expense",
    "paymentMethod": "pix",
    "name": "Mercado",
    "amount": 123.45,
    "purchaseDate": "2026-12-18",
    "personId": "<id da pessoa>",
    "categoryId": "<id da categoria>",
    "accountId": "<id da conta>"
  }'
```

`Idempotency-Key` é opcional e evita duplicar o lançamento se o script repetir a requisição, conforme
a [idempotência](mobile-auth.md#idempotência-idempotency-key).

`GET /api/v1/openapi.json` descreve todos os campos e rotas. As operações que aceitam o token listam o
security scheme `apiTokenBearer`, e `x-api-token-permission` informa a permissão mínima de cada uma.

### Cuidados

- Guarde o token em uma variável de ambiente ou cofre de segredos, nunca no código ou no repositório.
- Use HTTPS fora da máquina local e um token por programa, para revogar um sem afetar os demais.
- Prefira **Só leitura** quando o programa não precisar gravar, principalmente em agentes de IA. O que
  o agente consulta pode ser enviado ao fornecedor do modelo que ele usa.

### Assistentes de IA por MCP

Com `MCP_ENABLED=true`, os mesmos tokens abrem o [servidor MCP](mcp.md), com ferramentas de leitura
para clientes como o Claude Code. Um token com escrita não ganha ferramentas de gravação ali.
Claude e ChatGPT dispensam o token: conectam-se por [OAuth](mcp.md#conexões-oauth).

## Permissão

| Permissão | Valor na API | O que permite |
| --- | --- | --- |
| Só leitura (padrão) | `read` | Consultas e simulações, que não gravam nada. |
| Leitura e escrita | `readWrite` | As mesmas consultas, além de criar e editar dados financeiros. |

Nenhum token exclui registros, desfaz baixas, reabre faturas, desfaz movimentos de dívidas nem pausa,
pula ou encerra recorrências. A mudança de valor de um orçamento recorrente também fica fechada, porque
descarta os ajustes dos meses seguintes. Essas operações continuam na interface. Por isso, editar um
lançamento com `isSettled: false` é recusado, mesmo que ele já esteja pendente.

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
| Limite de escritas excedido; aguarde os segundos de `Retry-After` | `429` | `rate_limited` |

Quando o cabeçalho traz um token de API, ele prevalece sobre o cookie de sessão.

## Validade e revogação

- A validade é de 30, 90 (padrão) ou 365 dias, contados da criação. O uso não a renova.
- Renovar gera outro token com o mesmo nome, a mesma permissão e a mesma duração, e o anterior para
  de funcionar na hora.
- Revogar encerra o acesso imediatamente. Zerar os dados financeiros também revoga todos os tokens.
- Trocar a senha encerra as outras sessões, mas não revoga os tokens. Se a conta foi exposta, revise
  também esta lista.
- Cada usuário mantém até dez tokens ativos. Tokens expirados ou revogados saem da lista.
- As escritas seguem o [rate limit da API](environment-variables.md#rate-limit-da-api): até 120 por
  minuto por usuário, com tetos menores em alguns recursos, como as ações em lote. A contagem soma
  todos os tokens do usuário e é separada da interface. Consultas não têm esse limite.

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
