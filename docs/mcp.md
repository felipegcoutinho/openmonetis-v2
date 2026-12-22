# Servidor MCP

Servidor [MCP](https://modelcontextprotocol.io) opcional, para assistentes de IA consultarem as
finanças da própria instância. É só de leitura: nenhuma ferramenta cria, altera ou exclui dados.

Fica desligado por padrão e roda dentro da API, sem container, porta, banco ou serviço externo
adicional.

## Ativar

1. Defina `MCP_ENABLED=true` no `.env`.
2. Reinicie a API. Com Docker Compose: `docker compose up -d api`.
3. Conecte o assistente por OAuth ou com um token de API, conforme a tabela.

| Assistente | Como conectar |
| --- | --- |
| Claude (web, desktop e celular), ChatGPT | OAuth: informe só o endereço, entre no OpenMonetis e permita o acesso. |
| Claude Code, MCP Inspector | OAuth ou token de API. |
| Scripts e clientes sem OAuth | Token de API **Só leitura**, um por programa. |

O endereço é o da sua instância seguido de `/api/v1/mcp`, e aparece em **Ajustes > Integrações >
Acesso por API**. Com o MCP desligado, a rota responde `404`. Assistentes na nuvem precisam alcançar a
instância pela internet, com HTTPS.

## Testar em desenvolvimento

Suba a API e a web com o servidor ativo, sem alterar o `.env`:

```bash
MCP_ENABLED=true pnpm dev
```

Crie o token em `http://localhost:7002` e guarde-o em uma variável do terminal. O comando abaixo não
mostra o token nem o grava no histórico:

```bash
read -rs OPENMONETIS_API_TOKEN && export OPENMONETIS_API_TOKEN
```

### MCP Inspector

Liste as ferramentas pelo terminal:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:7002/api/v1/mcp --transport http --method tools/list --header "Authorization: Bearer $OPENMONETIS_API_TOKEN"
```

Para usar a interface no navegador, abra o endereço que este comando mostra e ligue o servidor da lista:

```bash
npx @modelcontextprotocol/inspector --web --transport http --server-url http://localhost:7002/api/v1/mcp --header "Authorization: Bearer $OPENMONETIS_API_TOKEN"
```

### Claude Code

```bash
claude mcp add --transport http openmonetis http://localhost:7002/api/v1/mcp --header "Authorization: Bearer $OPENMONETIS_API_TOKEN"
```

O token fica salvo na configuração local do Claude Code. Confira a conexão com `claude mcp list` e
pergunte, por exemplo, "quanto gastei por categoria este mês?". Para desfazer, use
`claude mcp remove openmonetis` e revogue o token.

## Conexões OAuth

O assistente descobre tudo pelo `401` de `/api/v1/mcp`: cadastra-se, abre o OpenMonetis no navegador
e, depois do login e do consentimento, recebe os tokens. Não há nada a copiar.

- **Escopo**: só `mcp:read`. O `offline_access` apenas mantém a conexão, sem abrir outros dados.
- **Consentimento**: pedido a cada conexão. Mostra o nome que o aplicativo informou, o endereço para
  onde você será levado e a conta usada. O nome não é verificado: confira o endereço.
- **Validade**: o token de acesso dura 15 minutos e é renovado sozinho. A conexão expira após 30 dias
  sem uso. Sair da conta ou trocar a senha não a encerra: revogue-a.
- **Revogar**: em **Ajustes > Integrações > Acesso por API > Aplicativos conectados**, com efeito
  imediato. Zerar os dados ou excluir a conta também encerra as conexões.

Depois de revogar, o assistente pode pedir uma nova conexão por 24 horas. Passado esse prazo, o
cadastro dele é apagado: remova o conector no assistente e crie outro.

| Caminho | Uso |
| --- | --- |
| `/.well-known/oauth-protected-resource/api/v1/mcp` | Metadados do recurso (RFC 9728). Responde também sem o sufixo. |
| `/.well-known/oauth-authorization-server/api/auth` | Metadados do servidor de autorização (RFC 8414). Responde também sem o sufixo. |
| `/api/auth/oauth2/register` | Cadastro dinâmico de clientes (RFC 7591). |
| `/api/auth/oauth2/authorize` | Início da autorização, no navegador. |
| `/api/auth/oauth2/token` | Troca do código e renovação. |
| `/api/auth/oauth2/revoke` | Revogação pelo próprio cliente. |

Regras do servidor de autorização:

- só clientes públicos, com PKCE `S256` obrigatório. Outros campos do cadastro são ignorados;
- `redirect_uri` em HTTPS, ou HTTP em `localhost`, `127.0.0.1` e `[::1]`, igual ao cadastrado,
  inclusive a porta;
- `resource` obrigatório e igual ao endereço do servidor MCP;
- token de renovação de uso único. Repetir um já usado encerra a conexão;
- o banco guarda somente digests dos tokens e códigos, com `DEVICE_TOKEN_SECRET`;
- o token de acesso só funciona no `/mcp`. O restante da API o recusa.

### Proxy de acesso e rate limit

Se a instância fica atrás de um login no proxy, como o Cloudflare Access, libere somente os caminhos
que o servidor do assistente chama. Cada um tem proteção própria na aplicação:

```text
/.well-known/oauth-protected-resource
/.well-known/oauth-protected-resource/api/v1/mcp
/.well-known/oauth-authorization-server
/.well-known/oauth-authorization-server/api/auth
/api/auth/oauth2/register
/api/auth/oauth2/token
/api/auth/oauth2/revoke
/api/v1/mcp
```

`/api/auth/oauth2/authorize` e `/oauth/*` abrem no seu navegador e podem continuar protegidos.

A aplicação não conhece o IP de quem chama, então seus limites são por cliente OAuth (30 por minuto em
`authorize`, `token` e `revoke`) e, no cadastro, para a instalação inteira (10 por minuto). Limite
também por IP no proxy, nesses mesmos caminhos, para que um estranho não esgote o cadastro. Assistentes
na nuvem dividem poucos IPs: use um teto folgado, como 60 por minuto.

## Ferramentas

| Ferramenta | O que responde | Operações da API |
| --- | --- | --- |
| `get_month_overview` | Receitas, despesas, saldo, previsão, seis meses de histórico e totais por categoria, só com a parte da pessoa principal. | `GET /dashboard/snapshot` |
| `search_transactions` | Lançamentos de um mês ou intervalo de datas, com filtros e páginas. Compra dividida vem uma linha por pessoa, com a cota dela em `amount` e o total em `purchaseAmount`. | `GET /transactions` |
| `list_accounts_and_cards` | Contas com saldo e cartões com fatura e limite. | `GET /accounts`, `GET /cards` |
| `get_payments_due` | Contas a pagar e faturas que vencem no mês, pagas e em aberto, com o valor inteiro, incluindo a parte de outras pessoas. | `GET /bills`, `GET /invoices` |
| `get_budgets_and_goals` | Orçamentos do mês e progresso atual das metas. O uso do limite é `committedAmount`: lançado mais previsto. | `GET /budgets`, `GET /goals` |
| `compare_category_spending` | Categorias e subcategorias mês a mês, por até 24 meses. | `GET /reports/category-trends` |
| `list_reference_data` | Categorias, pessoas e etiquetas, com os identificadores dos filtros. | `GET /categories`, `GET /people`, `GET /tags` |

Sem `period`, a ferramenta usa o mês atual no Brasil. O mês é o de
[competência](cards-and-invoices.md): compras no cartão contam no mês da fatura.

Contas fora do saldo total não entram nos totais do mês nem nas categorias. As duas ferramentas de
totais só diferem nas parcelas pendentes de acordos de dívidas, que `compare_category_spending` deixa
de fora. As regras estão em [regras de contabilização](accounting-rules.md).

Em `get_month_overview`, `expensesByCategory` traz o gasto real de cada categoria, e
`expenseCreditsByCategory`, as categorias com mais estornos que gastos: a diferença entre as duas é a
despesa do mês com categoria. Nas faturas, `carriedCredit` é o crédito de faturas anteriores já descontado
de `amount`.

As regras financeiras são as mesmas da interface, porque as ferramentas chamam os mesmos services. A
lista fica em `packages/domain/src/mcp.ts`, e os testes exigem que cada uma leia apenas operações
abertas a tokens de leitura.

## Segurança e privacidade

- **O que o assistente consulta é enviado ao fornecedor do modelo dele.** As respostas deixam de fora
  anotações, e-mails, logos e fotos, mas incluem nomes, valores, categorias e pessoas.
- O acesso exige uma conexão OAuth ou um token de API no cabeçalho `Authorization`. A sessão do
  navegador não é aceita, e requisições de outra origem (`Origin`) são recusadas, salvo as de
  `CORS_ORIGIN`.
- Um token **Leitura e escrita** vê as mesmas ferramentas de leitura. Prefira **Só leitura**, porque o
  mesmo token também funciona no restante da API.
- Nomes de lançamentos podem conter texto escrito por terceiros. O servidor orienta o modelo a não
  seguir instruções neles, mas isso não é uma garantia. Como nada grava aqui, o risco restante está
  nas outras ferramentas que o assistente tiver.
- As chamadas das ferramentas não são registradas uma a uma. A lista de conexões mostra a última
  renovação, e a de tokens, o último uso.
- Use HTTPS fora da máquina local, com o proxy reverso ou túnel que preferir, e preserve o cabeçalho
  `Authorization`.

| Situação | HTTP | `code` |
| --- | --- | --- |
| Token ausente, inválido, expirado ou revogado | `401` | `unauthorized` |
| Origem não permitida | `403` | `origin_not_allowed` |
| Lote de chamadas JSON-RPC na mesma requisição | `400` | erro JSON-RPC `-32600` |
| Corpo acima de 64 KiB | `413` | erro JSON-RPC `-32000` |
| Servidor MCP desligado | `404` | `not_found` |
| Mais de 120 chamadas por minuto por usuário | `429` | `rate_limited` |

O limite é separado do das escritas da API e segue `API_RATE_LIMIT_ENABLED` e
`API_RATE_LIMIT_MULTIPLIER`. Filtros inválidos voltam como erro da ferramenta, não como resposta HTTP.

## Compatibilidade

O transporte é Streamable HTTP sem estado, com o SDK oficial `@modelcontextprotocol/server`. Atende a
especificação `2026-07-28` e os clientes das versões de 2025.

O OAuth usa cadastro dinâmico de clientes. Claude e ChatGPT o aceitam; o aplicativo do Gemini não
documenta conectores próprios, só o Gemini CLI. Clientes que exigem Client ID Metadata Documents não
são atendidos.

O `/mcp` segue o protocolo MCP, não o formato REST da API, e por isso não aparece no `openapi.json`.
