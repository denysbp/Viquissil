# Instalação e publicação · Cloudflare Workers + D1 + R2

A arquitetura original mantém-se: Vinext/Vite + React/TypeScript, **Cloudflare Workers** como
backend, **D1** como base de dados e **R2** para fotografias/ficheiros. Não há Vercel.

## Requisitos

Node.js 22.13+ (recomendado 24 LTS), GNU Make, conta Cloudflare (plano gratuito suficiente para
começar). Em Windows use WSL2.

## Desenvolvimento local

```bash
cp .env.example .env
```

Preencha pelo menos `VQ_OWNER_EMAIL` e `VQ_OWNER_SETUP_TOKEN` (texto aleatório com 16+ caracteres).

```bash
make setup
```

```bash
make dev
```

Abra <http://127.0.0.1:5173>. Para criar a conta da direção: **A minha conta → Criar conta**,
use o e-mail de `VQ_OWNER_EMAIL` e, em "Sou a direção da Viquissil", o `VQ_OWNER_SETUP_TOKEN`.

Verificações: `make check` (testes essenciais), `make build`, `make e2e` (ver GUIA-STRIPE.md).

## Autenticação (`AUTH_MODE`)

O projeto original dependia da identidade injetada pelo ChatGPT Sites (cabeçalhos
`oai-authenticated-user-*`). Fora desse alojamento esses cabeçalhos podem ser falsificados,
por isso foi implementada autenticação própria:

- `AUTH_MODE=local` (por omissão): contas com e-mail e palavra-passe na D1 (PBKDF2-SHA256,
  100 000 iterações), sessão persistente de 90 dias, renovada diariamente quando a conta é utilizada, em cookie `HttpOnly; Secure; SameSite=Lax` (só o hash do token é
  guardado), limite de tentativas, recuperação por e-mail (opcional, Resend). O Worker
  **remove sempre** cabeçalhos de identidade recebidos e injeta os da sessão validada, pelo que
  todas as permissões existentes (direção, gestão, profissionais, clientes) continuam a ser
  decididas no servidor como antes.
- `AUTH_MODE=sites`: comportamento original, apenas se continuar alojado no ChatGPT Sites.

Privilégios associados a e-mail (conta da direção, convites de equipa, convites VIP) exigem
e-mail verificado. A direção é verificada pelo `VQ_OWNER_SETUP_TOKEN`; as restantes contas pela
ligação enviada por e-mail (requer `RESEND_API_KEY` + `EMAIL_FROM`). Sem fornecedor de e-mail,
as clientes podem registar-se, marcar e pagar normalmente, mas convites por e-mail e recuperação
de palavra-passe ficam indisponíveis.

Perfis existentes criados com identidade ChatGPT são preservados: quando a pessoa cria uma conta
local com o **mesmo e-mail verificado**, o perfil antigo (marcações, histórico) é-lhe associado.

## Publicação automática a partir do GitHub (Workers Builds)

Se o Worker está ligado ao repositório no painel Cloudflare (Workers & Pages → o Worker →
Settings → Build):

1. Confirme em `wrangler.local.jsonc` o `database_id` real da sua D1 e o `bucket_name` do R2
   (são lidos pelo build; não são segredos). O nome do Worker é `viquissil` (pode mudar com a
   variável de build `CF_WORKER_NAME`).
2. **Build command:** `pnpm run build`
3. **Deploy command:** `pnpm run cf:release` — aplica as migrações D1 em falta e publica.
   (Com `npx wrangler deploy` a publicação funciona, mas as tabelas novas não são criadas.)
4. O *build token* precisa de permissão **D1 · Edit** para as migrações (Account API Tokens →
   o token do build → Edit). Se faltar, o passo de migração falha com erro de autorização.
5. Defina os segredos do Worker em Settings → Variables and Secrets (ver passo 5 abaixo). O deploy
   mantém as variáveis definidas no painel.

## Entrar como direção (`/admin`)

Abra `https://O-SEU-DOMINIO/admin` e entre com o e-mail de `VQ_OWNER_EMAIL` e o valor de
`VQ_OWNER_SETUP_TOKEN`. Não é preciso conta registada: a sessão fica num cookie assinado
(HttpOnly, Secure, 7 dias), sem nada guardado na base de dados. Tentativas limitadas por IP.
Para terminar todas as sessões da direção, mude o `VQ_OWNER_SETUP_TOKEN` no Cloudflare.
Guarde o token como **Secret** e use um valor longo e aleatório: funciona como palavra-passe.

## Publicação em produção

### 1. Autenticar o Wrangler

```bash
npx wrangler login
```

### 2. Criar a base de dados D1 e o bucket R2

```bash
npx wrangler d1 create viquissil-db
```

```bash
npx wrangler r2 bucket create viquissil-uploads
```

Copie o `database_id` mostrado pelo primeiro comando.

### 3. Configurar os recursos

Coloque o `database_id` (e os nomes, se usou outros) em `wrangler.local.jsonc`. Em alternativa,
use `.env.cloudflare` (a partir de `.env.cloudflare.example`) ou variáveis `CF_*`.

### 4. Aplicar as migrações

```bash
make cf-migrate
```

As migrações são apenas aditivas: `0000` (estado da plataforma e uploads, original) e `0001`
(pagamentos, eventos Stripe e autenticação) `0002` (tipo de pagamento: marcação ou workshop) e `0003` (registo de mensagens WhatsApp).
Nenhum dado existente é alterado.

### 5. Definir segredos

Execute para cada nome (o valor é pedido no terminal e não fica guardado em ficheiros):

```bash
node scripts/cloudflare.mjs secret VQ_OWNER_EMAIL
```

Repita com `VQ_OWNER_SETUP_TOKEN`, `APP_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` e,
opcionalmente, `STRIPE_PUBLISHABLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `TWILIO_*`.
`AUTH_MODE` pode ficar por definir (equivale a `local`).

### 6. Publicar

```bash
make cf-deploy
```

O Worker fica em `https://viquissil.<conta>.workers.dev`. Para usar `viquissil.eu`:
painel Cloudflare → o Worker → Settings → Domains & Routes → *Add Custom Domain* (o domínio tem
de estar na Cloudflare). Atualize então `APP_URL` e o URL do webhook na Stripe.

### 7. Verificar

- `https://O-SEU-DOMINIO/api/health` → `database: connected`, `payments: stripe-test`, `webhook: true`
- Crie a conta da direção (passo descrito acima) e abra o painel → **Pagamentos**.
- Faça uma marcação de teste com o cartão `4242 4242 4242 4242`.
- Registos: `node scripts/cloudflare.mjs tail`.

## Migrar dados do alojamento original (opcional)

Os dados de produção do ChatGPT Sites não acompanham o código. Com acesso autorizado:

```bash
npx wrangler d1 export <BASE_ORIGINAL> --remote --output viquissil.sql
```

Importe para a nova base (antes das migrações `0001`, ou ignorando as tabelas já existentes) e
copie os objetos R2 (ex.: `rclone` com credenciais S3 da R2). Os ficheiros mantêm os mesmos IDs,
pelo que as referências `/api/uploads/<id>` continuam válidas.

## Limitações conhecidas

- O servidor MCP de lembretes (`/mcp`) foi pensado para o ChatGPT Sites; em `AUTH_MODE=local`
  só aceita uma sessão de navegador da direção, não um cliente MCP externo.
- A integração `CONNECTORS` é específica do ChatGPT Sites e fica inativa noutro alojamento.
