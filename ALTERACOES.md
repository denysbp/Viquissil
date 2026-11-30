# Alterações · Stripe Checkout, marcações e Cloudflare (novembro 2026)

Trabalho feito sobre o código existente, mantendo a infraestrutura **Cloudflare Workers + D1 + R2**
e o frontend Vinext/Vite. Nenhuma funcionalidade foi removida. As migrações são aditivas.

## Funcionalidades implementadas

### Pagamentos Stripe (backend, Cloudflare Worker)
- `lib/stripe.mjs` — cliente REST da Stripe com `fetch` + WebCrypto (sem SDK Node), formulário
  codificado, `Idempotency-Key`, verificação de assinatura de webhook (HMAC-SHA256, tolerância de
  5 min, comparação em tempo constante).
- `lib/payments.mjs`:
  - `POST /api/payments/checkout` — só aceita `booking_id`; valida dono da marcação, estado,
    data futura e volta a calcular o sinal (10% do serviço) + material a partir do registo da D1.
    Linhas no Checkout: "Sinal de 20% · serviço" e "Material Viquissil".
  - `POST /api/stripe/webhook` — assinatura obrigatória; eventos `checkout.session.completed`,
    `async_payment_succeeded`, `async_payment_failed`, `expired`; deduplicação por id de evento
    (`stripe_events`); valida valor, moeda e marcação antes de confirmar.
  - `GET /api/payments/status` — estado para a página de regresso (só dono ou direção).
  - `GET /api/payments` — lista e totais para a direção (só `admin`).
  - `GET /api/payments/config` — se a Stripe está ativa e em modo de teste/produção.
- `drizzle/0001_stripe_payments_auth.sql` — tabelas `payments` (índice único que impede duas
  sessões abertas/pagas por marcação), `stripe_events`, `auth_*`.
- `lib/engine.mjs` — a confirmação de pagamento existente (`confirm_payment`) aceita uma
  confirmação de sistema identificada por um `Symbol` (impossível de enviar em JSON), reutilizando
  toda a lógica de negócio: atribuição da profissional, registo financeiro (sinal + material),
  notificações. A confirmação manual pela direção mantém-se.
- Pagamentos com valor divergente, duplicados ou para marcações já decididas não são confirmados:
  ficam "Requer atenção" e a direção é notificada.

### Pagamentos em todos os fluxos pagos (atualização)
- **Workshops**: inscrição paga na totalidade (preço guardado na inscrição, 200 €), via Stripe
  Checkout (`POST /api/payments/checkout { workshop_id }`), confirmada só por webhook; registo
  financeiro "Workshop", notificações à aluna e à direção; pagar não salta a decisão da direção
  (a turma continua a ser confirmada por ela). Pagamentos para inscrições recusadas/canceladas
  ficam "Requer atenção". A direção pode confirmar manualmente valores recebidos fora da Stripe
  (`workshops/:id/confirm_payment`, só `admin`).
- Tabela `payments` com coluna `kind` (`booking` | `workshop`) — migração aditiva `0002`.
- Fluxo público de workshop: botão "Inscrever e pagar · 200 €" e redirecionamento para a Stripe;
  páginas de confirmado/cancelado/falhado próprias, com acesso à lista de materiais.
- Painel da aluna ("Os meus workshops"): caixa de pagamento com **Pagar agora** e estado; aviso de
  workshop por pagar nos outros ecrãs. Direção: etiquetas de pagamento na lista de inscrições,
  caixa de pagamento + confirmação manual no detalhe, workshops na página **Pagamentos**.
- Marcações criadas dentro do painel (serviço personalizado, VIP com a Iliana, orçamento aceite,
  marcações rápidas) levam diretamente ao Checkout quando a Stripe está ativa; os textos
  "combinar por Instagram" só aparecem quando a Stripe não está configurada.

### Confirmações de pagamento por WhatsApp (Meta Cloud API)
- `lib/whatsapp.mjs`: cliente da WhatsApp Business Cloud API (`/messages`, templates com parâmetros),
  fila idempotente `whatsapp_messages` (uma mensagem por transação), envio em segundo plano
  (`ctx.waitUntil` após o webhook Stripe + Cron a cada 5 min), reenvio controlado de erros
  temporários, resultado incerto nunca reenviado automaticamente, webhook da Meta
  (`/api/whatsapp/webhook`, verificação GET + assinatura `X-Hub-Signature-256`) para
  entregue/lida/falhada. Integrado no webhook Stripe existente (`lib/payments.mjs`).
- Consentimento WhatsApp explícito e não pré-selecionado no checkout, com prova guardada.
- Painel **Pagamentos**: estado do WhatsApp por transação e "Reenviar WhatsApp" (direção).
- Migração aditiva `0003_whatsapp_messages`. Guia: [`GUIA-WHATSAPP.md`](GUIA-WHATSAPP.md).
- Testes: `tests/whatsapp.test.mjs` (9 testes, Meta simulada) e `tests/e2e/whatsapp.e2e.mjs`.

### Autenticação para Cloudflare
- `lib/auth.mjs`, `lib/auth-page.mjs`, `worker/index.ts` — contas próprias (e-mail +
  palavra-passe PBKDF2), sessões em D1 com cookie seguro, página `/entrar` (entrar, criar conta,
  recuperar), `/sair`, limitação de tentativas, verificação de e-mail e recuperação via Resend
  (opcional). O Worker remove cabeçalhos de identidade forjados e injeta os da sessão.
- E-mail da direção reservado (`VQ_OWNER_SETUP_TOKEN`); convites/VIP exigem e-mail verificado.
- Perfis antigos (identidade ChatGPT) associados à conta local com o mesmo e-mail verificado.
- `AUTH_MODE=sites` preserva o comportamento original no ChatGPT Sites.

### Experiência de marcação (`public/guest-booking.js`)
- Indicador de progresso em 7 etapas: Serviço → Personalizar → Data e hora → Os seus dados →
  Revisão → Pagamento → Confirmação.
- Resumo ao vivo (lateral no computador, abaixo do formulário no telemóvel): linhas do serviço,
  duração, data/local, serviço, material, total, sinal 20%, a pagar agora e restante.
- Página de revisão com "Alterar" por secção, bloco de pagamento Stripe e botão
  "Continuar para pagamento · valor".
- Páginas de pagamento: a preparar (redirecionamento), aguardar confirmação (consulta o
  estado a cada 2,5 s durante 60 s), confirmado, em processamento, falhado, expirado e cancelado,
  com "Tentar novamente".
- Sem Stripe configurada, mantém-se o fluxo anterior (IBAN/Instagram), identificado como tal.

### Painéis (`public/app.js`)
- Cliente: aviso "marcação a aguardar pagamento", caixa de pagamento detalhada em cada marcação
  com **Pagar agora**, etiquetas de estado de pagamento nas listas.
- Direção: nova página **Pagamentos** (totais pagos/pendentes, filtros por estado, cliente,
  serviço, marcação, total, sinal + material, restante, estado, referência Stripe, alertas),
  etiquetas "Pago · Stripe" / "Pagamento pendente" nas marcações, detalhe com referência Stripe.
- Textos de entrada deixaram de referir a conta ChatGPT; a confirmação manual indica que é só
  para valores recebidos fora da Stripe. A equipa técnica (`staff`) continua sem ver valores.

### Design (`public/style.css`, camada "design v2")
Mantida a identidade (preto/ameixa, DM Sans + Manrope, logótipo serifado). Sistema de botões
consistente, campos com foco visível, cartões com raio/sombra uniformes, indicador de etapas,
resumo de preços com hierarquia, cartões de estado, etiquetas de pagamento, animações discretas
(respeitam `prefers-reduced-motion`), estados de carregamento e erros destacados, página de
entrada, adaptação a telemóvel (≤640 px) e tablet (≤900 px).

### Infraestrutura
- `scripts/cloudflare.mjs` + `make cf-migrate` / `make cf-deploy` — migrações remotas, segredos e
  publicação; `vite.config.ts` lê os IDs reais de D1/R2 de `.env.cloudflare` e mantém variáveis do
  painel (`keep_vars`).
- `.env.example`, `.env.cloudflare.example`, tipos em `cloudflare-env.d.ts`.

## Testes realizados

| Área | Como | Resultado |
|---|---|---|
| Cálculo de preços, sinal 20%, material, exemplo 50 € + 5 € → 15 € / 40 € | `tests/stripe-payments.test.mjs` (motor real + SQLite) | ✅ |
| Criação de marcação → sessão Checkout (parâmetros, valores, idempotência, reutilização) | idem, Stripe simulada por gravador de pedidos | ✅ |
| Valores enviados pelo cliente ignorados; outra conta não pode pagar/ver | idem | ✅ |
| Webhook: assinatura inválida/expirada rejeitada; confirmação; duplicados; expirado; falhado; processamento diferido; valor divergente | idem | ✅ |
| Cliente não consegue alterar o estado de pagamento (`confirm_payment`, `pay`) | idem | ✅ |
| Lista de pagamentos só para a direção | idem | ✅ |
| Sem chaves: sem pagamento simulado (`stripe_not_configured`) | idem | ✅ |
| Autenticação: hash, sessão, cookie seguro, logout, cabeçalhos forjados, CSRF, limite de tentativas, e-mail da direção reservado, recuperação com token de uso único, migração de perfis antigos | `tests/auth.test.mjs` | ✅ 9/9 |
| Fluxo público (etapas, horários, telefone, revisão, conta, fallback manual) | `tests/guest-ui.test.mjs` (atualizado) | ✅ |
| Fluxo completo no runtime real do Worker (dev **e** build de produção): marcação → registo → Checkout → regresso pendente → webhook forjado (400) → webhook válido → duplicado → "Pagamento confirmado" → painel "Pago · Stripe" → página cancelado | `tests/e2e/stripe-checkout.e2e.mjs` (Playwright, Stripe simulada local) | ✅ desktop e iPhone 13 |
| Painel da direção → Pagamentos (desktop e mobile), detalhe da marcação | Playwright | ✅ sem erros na consola |
| Workshops: valor total, checkout, metadados, outra conta bloqueada, webhook, financeiro, duplicados, inscrição recusada paga → "Requer atenção", confirmação manual só da direção | `tests/stripe-payments.test.mjs` | ✅ 10/10 no total |
| Workshop no browser: conta → inscrição → "Inscrever e pagar" → Stripe → webhook → confirmado → painel "Pago · Stripe"; caso cancelado → "Pagar agora" no painel (reutiliza a sessão); direção vê caixa de pagamento e confirmação manual | `tests/e2e/workshop-checkout.e2e.mjs` | ✅ desktop e iPhone 13 |
| TypeScript, build de produção, `make check` | `tsc --noEmit`, `make build`, `make check` (21 testes) | ✅ |

Os 12 ficheiros de testes antigos que **já falhavam antes** destas alterações (ex.:
`booking-refinements`, `workshops`, `operations` — regras comerciais anteriores, como o próprio
README-PROGRAMADOR avisava) continuam no mesmo estado; nenhum teste que passava deixou de passar.

## Limitações e pontos por concluir (identificados)

- **Não testado contra a API real da Stripe nem numa conta Cloudflare real** (não havia chaves
  nem conta). A Stripe foi simulada respeitando o formato da API e o esquema real de assinatura.
  Primeiro teste real recomendado: GUIA-STRIPE.md, secção 4, com chaves de teste.
- **Reembolsos** fazem-se no painel da Stripe; a aplicação apenas sinaliza os casos.
- Envio de e-mails (verificação e recuperação de palavra-passe) requer `RESEND_API_KEY`; sem ele,
  convites por e-mail e recuperação ficam indisponíveis (as clientes podem marcar e pagar).
- O servidor MCP `/mcp` e a integração `CONNECTORS` são específicos do ChatGPT Sites.
- A página de pagamentos mostra os 500 pagamentos mais recentes (sem paginação).
