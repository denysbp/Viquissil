# Viquissil — entrega do código-fonte

Site: https://viquissil.eu
URL de alojamento: https://viquissil-demo.iliana-quissanga08.chatgpt.site
Projeto Sites: appgprj_6ad08a813f088191a2b69f5d2a6624fe
Origem exportada: fc73b4b9e1509608911031bce417eb1f4ab531eb
Data de entrega: 10/11/2026

Este ZIP contém os ficheiros versionados do projeto, imagens incluídas no repositório,
Makefile e configuração de desenvolvimento. As adições de entrega são o Makefile,
.env, wrangler.local.jsonc, scripts/handoff.mjs e este guia. Não alteram o site publicado.

## Início rápido

Requisitos: Node.js 24 LTS (mínimo 22.13), npm/npx, GNU Make e acesso à internet.
Em Windows utilizar WSL2; em macOS/Linux executar num terminal.

    make setup
    make dev

Abrir http://127.0.0.1:5173. A configuração editável está apenas em `.env`.
O Makefile fixa pnpm 11.25.0 e utiliza pnpm-lock.yaml com frozen-lockfile.
`make deps` (ou `make install`) instala as dependências; `make db-init` aplica
as migrações numa base D1 local; `make check` executa as verificações essenciais.

    make build
    make start

`make clean` elimina apenas a compilação. Os dados locais ficam em `.wrangler/state`.
O comando de arranque adapta .env ao formato .dev.vars do emulador Workers.
Não editar os .dev.vars gerados. Nenhum segredo de produção está neste pacote.

## Tecnologia e estrutura

- Vinext/Vite, React e TypeScript; execução Cloudflare Workers.
- `public/app.js`: painéis e grande parte da interface.
- `public/guest-booking.js`: marcações e inscrições públicas.
- `public/style.css`: estilos; `public/assets`: imagens do repositório.
- `app/api/[[...path]]/route.ts`: API; `lib/engine.mjs`: regras e operações.
- `lib/store.mjs`: estado persistido em D1, tabela platform_state (payload JSON,
  revisão otimista). `drizzle/`: migrações; tabela uploads para metadados.
- `worker/index.ts`: entrada Worker; `vite.config.ts`: integração e bindings.
- `DB`: binding D1; `BUCKET`: binding R2 para fotografias e ficheiros enviados.
- `tests/`: testes históricos e atuais. Alguns testes antigos podem ainda exigir
  atualização às regras comerciais atuais; `make check` é uma seleção essencial.

## Variáveis de ambiente

`.env` inclui VQ_OWNER_EMAIL (dona do painel de direção), HOST e PORT locais.
Para testes locais, VQ_OWNER_EMAIL=seedy@sites.test coincide com o utilizador
simulado pelo plugin local. Não é o e-mail nem a credencial da conta real.

As variáveis TWILIO_* são opcionais e ficam vazias: SMS externos desativados.
HOST e PORT controlam apenas o ambiente local. DB e BUCKET são recursos/bindings
Cloudflare, não cadeias de ligação que possam ser substituídas por um .env.

## Autenticação e publicação noutro alojamento

O ambiente publicado depende da identidade verificada pelo alojamento Sites
(cabeçalhos oai-authenticated-user-* e rotas /signin-with-chatgpt,
/signout-with-chatgpt). O servidor local simula esse serviço apenas em localhost.
O pacote não inclui um sistema independente de contas/sessões nem credenciais
para publicar no projeto original.

Para migrar, o programador tem de implementar ou integrar um provedor de identidade,
proteger esses cabeçalhos contra falsificação, rever as autorizações e configurar
D1/R2, domínio e os segredos no novo alojamento. Nunca ativar o login simulado
num servidor público. A integração CONNECTORS também depende do contexto Sites;
rever os endpoints que a utilizem antes da migração.

Para editar/publicar no projeto original, é necessário acesso de edição ao projeto
pela conta proprietária e pelo mecanismo de colaboração suportado no alojamento.
Para mudar DNS, é necessário acesso delegado ao gestor do domínio. Não partilhar
palavras-passe pessoais nem códigos de sessão. Este ZIP permite analisar e trabalhar
no código; não concede acesso à administração ou à produção.

## Dados que não acompanham o código

Não estão incluídos: base de dados de produção, inscrições/clientes, sessões,
ficheiros/fotografias enviados para R2, tokens Git, chaves SMS ou credenciais de
alojamento/domínio. O projeto inicia localmente com o estado inicial versionado.
Uma migração dos dados reais exige exportação separada e autorizada de D1 e R2.
A execução local e `make db-init` não alteram a base de dados de produção.

## Verificação desta entrega

Foram executados com sucesso `make check`, `make db-init` e `make build`.
A compilação foi verificada com as dependências já disponíveis no ambiente;
a instalação limpa em outro computador depende do acesso ao registo npm.

stripe listen --forward-to http://127.0.0.1:5173/api/stripe/webhook --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired
