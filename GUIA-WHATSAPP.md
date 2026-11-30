# Confirmações de pagamento por WhatsApp · Viquissil

Quando a Stripe confirma um pagamento (webhook assinado e validado), a Viquissil envia **uma**
mensagem WhatsApp à cliente, através da **WhatsApp Business Cloud API** oficial da Meta, com um
template aprovado. Sem credenciais configuradas, nada é enviado e os pagamentos funcionam como antes.

> **A funcionalidade só fica operacional** depois de criar a app na Meta, registar o número,
> aprovar o template, definir as variáveis no Cloudflare e configurar o webhook da Meta —
> e de fazer um envio de teste. O código está pronto, mas depende destes passos externos.

## Como funciona

1. Na marcação (passo "Os seus dados") a cliente pode marcar **"Aceito receber por WhatsApp a
   confirmação do pagamento…"**. A caixa **não vem marcada**. Fica guardada a prova: data/hora,
   texto e versão do consentimento, número (E.164), conta e um hash do pedido
   (`whatsapp_consent` na marcação / inscrição).
2. A cliente paga na Stripe. Só o webhook da Stripe **com assinatura válida** e
   `payment_status = paid` (ou `async_payment_succeeded`) confirma o pagamento — o regresso ao
   site não conta. Pendentes, falhados, cancelados ou expirados **não** geram mensagem.
3. Ao confirmar, é criada **uma linha** em `whatsapp_messages` por transação
   (índice único `purpose + kind + item_id`). Webhooks repetidos não criam outra.
4. O envio acontece **depois** de responder à Stripe (o webhook de pagamento não espera pela
   Meta) e, como rede de segurança, a cada 5 minutos (Cron Trigger do Worker).
5. A Meta responde com o identificador da mensagem → estado **sent** (= aceite pela API).
   O webhook da Meta atualiza depois para **delivered** (entregue) e **read** (lida), ou **failed**.

### Estados (`whatsapp_messages.status`)

| Estado | Significado |
|---|---|
| `pending` | Na fila (ou reenvio agendado depois de um erro temporário). |
| `sending` | A ser enviada (bloqueio exclusivo, evita envios em simultâneo). |
| `sent` | **Aceite pela API da Meta** (tem `meta_message_id`). Ainda não significa entregue. |
| `delivered` | Entregue no telemóvel (webhook da Meta). |
| `read` | Lida pela cliente (webhook da Meta; depende das definições de leitura dela). |
| `failed` | Erro definitivo da Meta, limite de tentativas, ou **resultado incerto** (sem resposta da Meta) — nunca reenviado automaticamente. |
| `skipped` | Não foi tentado: `no_consent`, `invalid_phone`, `missing_data` ou `not_configured`. |

Erros temporários (limites de envio, falhas da Meta ou de rede) são repetidos com intervalos de
1, 5, 15 e 60 minutos, até 5 tentativas. A direção pode **reenviar** uma mensagem falhada no painel
**Pagamentos** (botão "Reenviar WhatsApp").

### Mensagem (template)

Parâmetros enviados, sempre com dados reais (se algum faltar, a mensagem não é enviada e fica
`skipped / missing_data`):

| Variável | Conteúdo | Exemplo |
|---|---|---|
| `{{1}}` | Primeiro nome da cliente | Maria |
| `{{2}}` | Referência | VQ-0009 (marcação) / WS-3 (workshop) |
| `{{3}}` | Serviço | Tranças e Twist soltas com postiço / Workshop · Locs |
| `{{4}}` | Valor pago agora (sinal + material, ou valor do workshop) | 16,00 € |

## 1. Criar a app e configurar a WhatsApp Cloud API

1. Conta **Meta Business** (business.facebook.com) da Viquissil.
2. https://developers.facebook.com/apps → **Criar app** → tipo **Business** → associe à conta Meta Business.
3. Na app, adicione o produto **WhatsApp** → **API Setup**.
4. A Meta dá um **número de teste** (pode enviar para até 5 números verificados por si) — use-o
   para os primeiros testes. Para clientes reais, **adicione o número da Viquissil**
   (WhatsApp Manager → Números de telefone): o número não pode estar ativo na app WhatsApp normal
   (ou tem de ser migrado), precisa de nome de apresentação aprovado e, para volumes maiores,
   da verificação da empresa.

### Onde obter cada valor

| Variável | Onde |
|---|---|
| `WHATSAPP_PHONE_NUMBER_ID` | App → WhatsApp → API Setup → *Phone number ID* (não é o número em si). |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | App → WhatsApp → API Setup → *WhatsApp Business Account ID* (informativo; usado para gerir templates). |
| `WHATSAPP_ACCESS_TOKEN` | Token **permanente** de System User (abaixo). O token temporário do API Setup expira em 24 h. |
| `WHATSAPP_APP_SECRET` | App → **Settings → Basic → App Secret**. Valida a assinatura `X-Hub-Signature-256` dos webhooks. |
| `WHATSAPP_VERIFY_TOKEN` | Texto aleatório inventado por si (ex.: 32 caracteres). Repete-o na configuração do webhook. |
| `WHATSAPP_API_VERSION` | Versão da Graph API (ex.: `v23.0`). Use a versão atual indicada na documentação da Meta. |
| `WHATSAPP_TEMPLATE_NAME` | Nome do template aprovado (ex.: `viquissil_payment_confirmation`). |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Código do idioma do template (`pt_PT`). |

### Token permanente

Meta Business → **Definições da empresa → Utilizadores do sistema** → Adicionar (função
*Admin*) → **Atribuir ativos**: a app e a conta WhatsApp (controlo total) → **Gerar token** →
escolha a app, validade **Nunca**, permissões `whatsapp_business_messaging` e
`whatsapp_business_management` → copie o token para `WHATSAPP_ACCESS_TOKEN` (segredo no Cloudflare).

## 2. Criar e aprovar o template

WhatsApp Manager → **Modelos de mensagem → Criar modelo**:

- **Categoria:** Utilidade (*Utility*) — notificação transacional. Não usar para publicidade.
- **Nome:** `viquissil_payment_confirmation` (minúsculas e `_`).
- **Idioma:** Português (Portugal) — `pt_PT`.
- **Corpo:**

  ```
  Olá, {{1}}! 👋
  O teu pagamento foi confirmado com sucesso!
  Detalhes da tua compra:
  Referência: {{2}}
  Serviço: {{3}}
  Valor: {{4}}
  Obrigado por escolheres a Viquissil! 💚
  ```

- **Exemplos das variáveis** (obrigatórios para aprovação): `Maria`, `VQ-0009`,
  `Tranças e Twist soltas com postiço`, `16,00 €`.
- Sem cabeçalho nem botões (o código envia apenas o corpo com 4 parâmetros de texto; se mudar o
  número de variáveis, o código tem de ser ajustado).

A aprovação demora normalmente de minutos a algumas horas. Só depois de **Aprovado** o envio funciona
(senão a Meta devolve o erro 132001 e a mensagem fica `failed`). As mensagens de *Utility* têm
custo por mensagem, segundo a tabela de preços da Meta.

## 3. Variáveis no Cloudflare

Workers & Pages → **viquissil** → Settings → **Variables and Secrets** → como **Secret**:
`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`; como texto:
`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_API_VERSION`,
`WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE`.
(ou `node scripts/cloudflare.mjs secret NOME`). **Nunca** defina `WHATSAPP_API_BASE` em produção.

Aplique a migração da base de dados (cria `whatsapp_messages`):

```bash
node scripts/cloudflare.mjs migrate
```

O Cron Trigger (a cada 5 minutos) é publicado com o Worker (`vite.config.ts → triggers`).
Confirme em `https://viquissil.eu/api/health` → `"whatsapp": true`.

## 4. Webhook da Meta (estados entregue / lida / falhada)

App → WhatsApp → **Configuration → Webhook → Edit**:

- **Callback URL:** `https://viquissil.eu/api/whatsapp/webhook`
- **Verify token:** o mesmo valor de `WHATSAPP_VERIFY_TOKEN`
- **Verify and save** (a Meta faz um GET e o site responde com o *challenge*).
- Em **Webhook fields**, subscreva **`messages`**.

Este webhook é independente do webhook da Stripe (`/api/stripe/webhook`). Os POST da Meta só são
aceites com a assinatura `X-Hub-Signature-256` válida (HMAC-SHA256 com o App Secret).

## 5. Testar em ambiente controlado

1. **Número de teste da Meta**: em API Setup, adicione o seu telemóvel como destinatário
   verificado. Defina `WHATSAPP_PHONE_NUMBER_ID` do número de teste e o token.
2. Com o template aprovado, faça uma marcação em `https://viquissil.eu` com o **seu** telemóvel,
   marque o consentimento WhatsApp e pague (com Stripe em modo de testes: cartão
   `4242 4242 4242 4242`; em live, um valor baixo e reembolse depois).
3. Deve receber a mensagem em segundos. No painel **Pagamentos** a linha mostra
   "WhatsApp enviado" → "entregue" → "lido".
4. Se não chegar: veja o motivo no painel (ex.: `sem consentimento`, `número inválido`, erro da Meta)
   e os registos do Worker (`node scripts/cloudflare.mjs tail`, procure "WhatsApp").

Testes automáticos (sem enviar mensagens reais): `make check` (inclui `tests/whatsapp.test.mjs`).
Teste de ponta a ponta local com Stripe e Meta simuladas: `tests/e2e/whatsapp.e2e.mjs`
(instruções no topo do ficheiro).

## Privacidade

- Só mensagens transacionais desta compra, para quem deu consentimento explícito; nada de campanhas.
- Para retirar o consentimento, a cliente contacta a Viquissil; as confirmações seguintes não são enviadas.
- Os registos guardam o número apenas como parte do envio; o painel mostra-o parcialmente oculto
  na lista de mensagens. Tokens e segredos nunca são registados.
