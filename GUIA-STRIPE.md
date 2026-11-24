# Guia Stripe · Viquissil

A integração usa **Stripe Checkout** (página de pagamento alojada pela Stripe) chamada
diretamente a partir do Cloudflare Worker. Não é preciso alterar código para ativar: basta
definir os segredos no Cloudflare.

## Como funciona

Os pagamentos online cobrem **marcações** (sinal de 10% do serviço + material; VIP e marcações
personalizadas na totalidade) e **inscrições em workshops** (valor total da inscrição). O fluxo
abaixo é igual para ambos; nos workshops o browser envia `{ workshop_id }`.

1. A cliente escolhe e personaliza o serviço, a data e os dados e revê o pedido.
2. Ao carregar em **Continuar para pagamento**, o browser envia apenas o número da marcação
   (`POST /api/payments/checkout { booking_id }`).
3. O Worker lê a marcação na D1 e volta a validar os valores contra as regras do negócio
   (10% do serviço + material na totalidade; marcações VIP/personalizadas pagas na totalidade).
   Valores enviados pelo browser são ignorados.
4. O Worker cria a sessão Checkout com a `STRIPE_SECRET_KEY` e devolve só o URL da Stripe.
5. A cliente paga na Stripe e regressa a `/?pagamento=sucesso&session_id=…`.
   **Regressar não confirma nada**: a página só lê o estado guardado na D1.
6. A Stripe envia o webhook `checkout.session.completed` para `/api/stripe/webhook`.
   O Worker valida a assinatura, ignora eventos repetidos, confirma o valor/moeda/marcação e
   marca a marcação como paga (mesma lógica da confirmação manual: registo financeiro,
   atribuição da profissional escolhida, notificações).

Estados de pagamento (tabela `payments` na D1): `pending`, `processing` (métodos diferidos,
ex.: Multibanco), `confirmed`, `failed`, `expired`. A sessão expira ao fim de 30 minutos;
a cliente pode tentar novamente a partir do painel (**Pagar agora**).

Proteções: uma única sessão aberta/paga por marcação (índice único na D1), reutilização da
sessão aberta em cliques repetidos, `Idempotency-Key` na Stripe, deduplicação por id de evento,
pagamentos com valor divergente ou duplicados ficam **Requer atenção** (a direção é notificada e
decide o reembolso na Stripe) em vez de serem confirmados.

## 1. Criar a conta e obter as chaves de teste

1. Crie a conta em <https://dashboard.stripe.com/register>.
2. Ative o **Modo de teste** (interruptor "Test mode").
3. Em **Developers → API keys** copie:
   - `Secret key` → `sk_test_…` → **STRIPE_SECRET_KEY**
   - `Publishable key` → `pk_test_…` → **STRIPE_PUBLISHABLE_KEY** (opcional)

## 2. Criar o webhook

1. **Developers → Webhooks → Add endpoint**.
2. URL: `https://O-SEU-DOMINIO/api/stripe/webhook` (ex.: `https://viquissil.eu/api/stripe/webhook`).
3. Eventos:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
4. Copie o **Signing secret** (`whsec_…`) → **STRIPE_WEBHOOK_SECRET**.

## 3. Definir os segredos no Cloudflare

Com o terminal na pasta do projeto (e `.env.cloudflare` preenchido, ver DEPLOY-CLOUDFLARE.md):

```bash
node scripts/cloudflare.mjs secret STRIPE_SECRET_KEY
```

```bash
node scripts/cloudflare.mjs secret STRIPE_WEBHOOK_SECRET
```

```bash
node scripts/cloudflare.mjs secret APP_URL
```

(`APP_URL` = `https://viquissil.eu`, sem barra final.) Em alternativa: painel Cloudflare →
Workers & Pages → o Worker → Settings → Variables and Secrets → *Add* (tipo **Secret**).

Confirme em `https://O-SEU-DOMINIO/api/health`: deve indicar `"payments":"stripe-test"` e
`"webhook":true`. O painel da direção → **Pagamentos** mostra "Modo de testes".

## 4. Testar

Cartões de teste: `4242 4242 4242 4242`, qualquer data futura, qualquer CVC.
Pagamento recusado: `4000 0000 0000 0002`. Autenticação 3DS: `4000 0025 0000 3155`.

Teste local com a Stripe CLI (webhooks reais de teste enviados para o seu computador):

```bash
stripe listen --forward-to http://127.0.0.1:5173/api/stripe/webhook
```

Use o `whsec_…` que o comando mostra como `STRIPE_WEBHOOK_SECRET` no `.env` local e as chaves
`sk_test_…` em `STRIPE_SECRET_KEY`; depois `make dev`.

### Teste E2E local sem conta Stripe

O projeto inclui um servidor Stripe simulado **apenas para testes** (`tests/e2e/mock-stripe.mjs`)
e um teste de ponta a ponta com o browser. No `.env` local:

```
STRIPE_SECRET_KEY=sk_test_localmock123
STRIPE_WEBHOOK_SECRET=whsec_localmock123
STRIPE_API_BASE=http://127.0.0.1:4242/v1
APP_URL=http://127.0.0.1:5173
```

```bash
make db-init && make dev
```

Noutro terminal:

```bash
make e2e
```

(`make e2e` corre os testes de marcação e de workshop, em desktop e mobile.)

`STRIPE_API_BASE` só aceita `http://127.0.0.1`/`localhost`; qualquer outro valor é ignorado e a
chave secreta só é enviada para `api.stripe.com`. **Não defina `STRIPE_API_BASE` em produção.**

## 5. Métodos de pagamento

O Checkout usa os métodos ativos na sua conta (Settings → Payment methods): cartão, Apple Pay,
Google Pay, MB WAY, Multibanco, etc. Métodos diferidos (Multibanco) ficam "Em processamento"
até ao evento `async_payment_succeeded`.

## 6. Passar para produção (pagamentos reais)

1. Complete a ativação da conta na Stripe (dados da empresa e IBAN).
2. Desative o modo de teste e copie `sk_live_…`.
3. Crie o webhook também no modo live (o segredo é diferente).
4. Substitua `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` no Cloudflare. Sem alterações de código.

## Reembolsos e casos especiais

Os reembolsos são feitos no painel da Stripe (Payments → o pagamento → Refund); a aplicação não
reembolsa automaticamente. A política de cancelamento (24 horas) mantém-se. A confirmação manual
pela direção continua disponível para valores recebidos fora da Stripe (ex.: transferência).

Sem chaves configuradas, o site não simula pagamentos: o pedido fica registado como
"Aguarda pagamento do sinal" e mantém-se o processo manual anterior (IBAN/Instagram).
