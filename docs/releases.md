# Versionamento e publicação

O OpenMonetis usa versões estáveis no formato `MAJOR.MINOR.PATCH` na `main` e pré-releases beta no
formato `MAJOR.MINOR.PATCH-beta.N` na branch `beta`. A versão raiz é a referência da release e deve
permanecer igual em todos os `package.json` do workspace, no badge do `README.md` (escapando `-`
como `--` no shields.io em pré-releases), em `OPENMONETIS_VERSION` no `.env.example` e na entrada
correspondente do `CHANGELOG.md`.

## Concluir cada mudança

1. Revise uma mudança por vez e atualize seus testes e documentação.
2. Registre mudanças notáveis em `Unreleased` no changelog, incluindo as notas de atualização
   aplicáveis. Preserve as entradas das outras mudanças e mantenha a versão atual dos pacotes e
   do badge do README.
3. Execute as [validações e suítes afetadas](../CONTRIBUTING.md#antes-de-enviar).
4. Crie commits coesos com a implementação, testes e documentação da mudança. Essa etapa pode ser
   repetida para cada feature, sem push e sem preparar uma versão a cada commit.

## Escrever no changelog

As entradas aparecem para quem usa o app na página **Novidades**, que exibe o texto como está, e
nas notas da GitHub Release. Por isso:

- **Curta:** uma frase, no máximo duas linhas (cerca de 200 caracteres), dizendo o que muda para
  quem usa. Fluxos, regras e casos de borda ficam em `docs/`, não no changelog.
- **Área primeiro:** comece pela área afetada, como `Dívidas:`, `Transferências:` ou
  `Caixa de entrada:`.
- **Texto puro:** sem negrito nem links em Markdown. Use crases só para nomes técnicos (rotas,
  campos, códigos de erro, migrations).
- **API em uma linha:** uma mudança de contrato ganha uma entrada `API:` própria e curta, só com
  rotas, campos e erros novos. As ações do operador ficam em `### Notas de atualização`.
- **Issue e autor:** uma mudança pedida ou relatada numa issue termina com `(#N, @autor)`, em que
  `@autor` é quem abriu a issue (`gh issue view N --json author`). Várias issues:
  `(#4, #5, @autor)`; autores diferentes: `(#4, @autor1; #9, @autor2)`. Não cite issue sem relação
  direta com a entrada. Na GitHub Release, `#N` e `@autor` viram links e a pessoa é notificada.
- **Só o notável:** mudanças exclusivamente internas, como testes e refactors, não entram.

```markdown
### Adicionado

- Dívidas: nova tela para acompanhar contas vencidas, com juros, pagamentos parciais e acordo
  parcelado (#7, @asventura96).
- API: rotas `/debts` e origens `debtPayment` e `recordedDebtPayment`. Migration `0041_debts`.
```

## Preparar uma versão com as mudanças commitadas

Comece com as mudanças de produto e seus registros em `Unreleased` já commitados. Resolva
alterações pendentes antes de preparar a release; não as misture ao commit de versionamento.

1. Revise o conjunto de commits desde a última versão e escolha o incremento pelo maior impacto
   conforme o Versionamento Semântico.
2. Atualize todos os `package.json` do workspace.
3. No `CHANGELOG.md`:
   - Em **versão beta** (branch `beta`): mova `Unreleased` para `## [X.Y.Z-beta.N] - YYYY-MM-DD` com
     resumo curto de duas a três frases, preservando referências `(#N, @autor)`.
   - Em **versão estável** (branch `main`): mova `Unreleased` e consolide eventuais seções
     `X.Y.Z-beta.N` trazidas da `beta` em uma única entrada `## [X.Y.Z] - YYYY-MM-DD`, removendo as
     seções beta intermediárias e correções de bugs que existiram somente durante o ciclo beta.
4. Atualize o badge de versão do README (usando `--` no lugar de `-` na URL do badge em betas) e
   `OPENMONETIS_VERSION` no `.env.example`.
5. Valide o conjunto final com `pnpm release:check`, `pnpm check`, `pnpm test:coverage`,
   `pnpm build`, `pnpm test:integration` e `pnpm test:e2e`. `test:coverage` executa a suíte de
   `pnpm test` e verifica os limites de cobertura. Prepare os ambientes isolados conforme
   [o guia de testes](testing.md); falhas ou verificações obrigatórias sem execução impedem a
   publicação. O workflow de publicação reaproveita a CI do mesmo commit e só a repete se ela não
   tiver passado.
6. Crie o commit de preparação da versão, incluindo somente os metadados e o changelog consolidado.
7. Envie os commits para a branch correspondente (`main` para estável, `beta` para pré-release) e
   aguarde a CI do mesmo SHA passar antes de criar e enviar a tag.

## Versões beta

Pré-releases beta seguem o formato `X.Y.Z-beta.N` (com `N >= 1`) e são publicadas exclusivamente a
partir da branch `beta`, mantendo a `main` estável para produção e hotfixes.

- **Migrations em beta são imutáveis depois de publicadas:** uma migration incluída em uma tag
  `vX.Y.Z-beta.N` não deve ser editada in-place; ajustes posteriores entram como novas migrations
  incrementais para garantir a transição direta `beta.1 -> beta.2 -> X.Y.Z`.
- **Promoção para estável:** ao encerrar o ciclo beta, faça merge da `beta` na `main`, consolide o
  changelog na entrada `## [X.Y.Z] - YYYY-MM-DD`, publique `vX.Y.Z` a partir da `main` e realinhe a
  branch `beta` com a `main` para o próximo ciclo.
- **Hotfix durante o beta:** correções urgentes podem ser publicadas normalmente na `main` (ex.:
  `v0.21.1`) e depois integradas na `beta`. Evite migrations em hotfixes na `main` enquanto houver
  migrations novas na `beta`; se for inevitável e houver colisão de numeração ao fazer merge,
  renumere a migration ainda não promovida na `beta` tornando-a idempotente (`IF NOT EXISTS`) ou
  documente a necessidade de restaurar backup/recriar o banco de testes nas notas da próxima beta.

## Notas de atualização

Toda versão com migration, mudança de contrato, variável de ambiente ou alteração no Compose deve
incluir `### Notas de atualização`. Registre as notas primeiro em `Unreleased` e mantenha-as ao
preparar a versão. Use um item por assunto, com passos executáveis e valores padrão explícitos:

```markdown
### Notas de atualização

- Banco: identifique as migrations e seus efeitos nos dados. Informe o backup necessário e
  acompanhe `docker compose logs migrator` após iniciar a nova versão.
- API: descreva rotas/campos adicionados, alterados ou removidos e a adaptação exigida dos clientes.
- Ambiente: indique variáveis novas/removidas, valores padrão e quais serviços devem ser recriados.
- Compose: identifique serviços, volumes, portas ou dependências alteradas e os comandos necessários.
```

Mencione somente os assuntos afetados e substitua as instruções do modelo por ações específicas da
versão. Não apresente reverter a imagem como forma de desfazer uma migration: documente as condições
de recuperação, incluindo restauração de backup quando necessária. As notas são distribuídas nas
imagens, apresentadas em `GET /releases` como `upgradeNotes` e exibidas separadamente na web.

Antes de publicar, confira os quatro assuntos mesmo que só parte deles exija ações. Versões antigas
sem essa seção continuam sendo aceitas; o leitor retorna uma lista vazia de notas.

Os instaladores clonam a tag publicada da versão instalada e gravam a mesma versão em
`OPENMONETIS_VERSION`. Por padrão, eles escolhem sempre a última versão estável `vX.Y.Z`; para
instalar pré-releases, use `OPENMONETIS_VERSION=X.Y.Z-beta.N` ou `OPENMONETIS_CHANNEL=beta`. Por
isso, uma versão só fica disponível para novas instalações depois que a tag é publicada, e o
`.env.example` de cada tag precisa apontar para a própria versão; `pnpm release:check` recusa a
divergência.

## Publicar

A publicação só é iniciada por uma tag anotada `vX.Y.Z` (na `main`) ou `vX.Y.Z-beta.N` (na `beta`)
que aponte para o commit validado na respectiva branch. O workflow verifica que a referência é uma
tag anotada, confirma que o commit pertence à história da branch esperada e confere os metadados
novamente. Se a CI (`ci.yml`) de um push já passou nesse mesmo commit, o workflow a reaproveita; caso
contrário, executa a CI completa antes dos builds. Cada imagem é compilada separadamente em runners
nativos `ubuntu-24.04` (AMD64) e `ubuntu-24.04-arm` (ARM64), sem QEMU. O cache de build fica no GHCR
(`openmonetis-buildcache`), com uma entrada por imagem e arquitetura, para que uma release reaproveite
o que a anterior compilou; o cache do GitHub Actions não serve aqui porque fica isolado em cada tag.

Os oito builds (API, web, migrator e `ai`, em duas arquiteturas) enviam imagens ao GHCR somente por
digest. Depois que todos concluem com sucesso, o workflow reúne os dois digests de cada imagem em
um manifesto e verifica as duas arquiteturas:

- **Versão estável (`vX.Y.Z`):** publica as tags `X.Y.Z`, `X.Y`, `X`, `sha-<commit>` e `latest`, e
  cria uma GitHub Release oficial.
- **Versão beta (`vX.Y.Z-beta.N`):** publica apenas as tags `X.Y.Z-beta.N`, `beta` e `sha-<commit>`
  (sem alterar `latest`, `X.Y` ou `X`), e cria a GitHub Release marcada como pré-release
  (`--prerelease`).

Uma falha de build impede a atualização das tags de todas as imagens. A publicação dos quatro
manifestos não é uma operação atômica do registry; falhas nessa etapa precisam ser verificadas antes
de atualizar uma instalação. A GitHub Release só é criada após os quatro manifestos serem publicados
e verificados, com as notas extraídas do changelog.

```bash
git tag -a v0.22.0 -m "OpenMonetis 0.22.0"
git push origin v0.22.0
```

Criar ou enviar uma tag publica artefatos externos. Essa ação exige autorização explícita do
mantenedor e não faz parte da preparação normal de uma versão.

## Comportamento da aplicação

A API lê a versão do próprio pacote e o changelog distribuído com a imagem. O cliente web consulta
`GET /releases`; ele não lê `package.json`, não analisa Markdown e não consulta o GitHub diretamente.
O estado de leitura do aviso da versão atual é salvo por usuário pela API.

Instâncias em versão estável consultam apenas a última release estável no GitHub (`/releases/latest`)
e nunca recebem aviso para atualizar para uma pré-release. Instâncias rodando uma versão beta
consultam as pré-releases publicadas no canal beta para avisar apenas sobre versões beta posteriores
(`0.22.0-beta.2`, `0.23.0-beta.1`), ignorando versões estáveis. Todas as consultas possuem timeout,
cache e fallback seguro, por isso uma instalação sem acesso à internet continua funcional.
