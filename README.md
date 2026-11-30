# Viquissil — base de dados partilhada

Aplicação HTML/CSS/JavaScript preservada em `public/`, servida por Vinext em Cloudflare Workers. Dados de negócio persistidos no Cloudflare D1 (`DB`); fotografias em R2 (`BUCKET`).

> **Atualização (novembro 2026)** — pagamentos online com **Stripe Checkout** (sinal de 20% + material), webhooks assinados, painel de pagamentos da direção, fluxo de marcação em 7 etapas e **autenticação própria** para publicação no Cloudflare (`AUTH_MODE=local`). Ver:
> - [`ALTERACOES.md`](ALTERACOES.md) — funcionalidades implementadas, testes realizados e limitações
> - [`DEPLOY-CLOUDFLARE.md`](DEPLOY-CLOUDFLARE.md) — instalação local e publicação (Workers + D1 + R2)
> - [`GUIA-STRIPE.md`](GUIA-STRIPE.md) — configurar a Stripe (modo de testes e produção)
> - [`GUIA-WHATSAPP.md`](GUIA-WHATSAPP.md) — confirmações de pagamento por WhatsApp (Meta Cloud API)
> - [`.env.example`](.env.example) — variáveis de ambiente
>
> As secções abaixo descrevem o projeto original; onde diferem, prevalecem os documentos acima (em particular: a identidade ChatGPT só é usada com `AUTH_MODE=sites`, e os pagamentos deixaram de ser apenas manuais quando a Stripe está configurada).

## Identidade e permissões

`VQ_OWNER_EMAIL` é um segredo de configuração no alojamento, associado à conta proprietária confirmada em Sites. O primeiro acesso da direção associa o perfil reservado #1 ao ID estável da identidade autenticada. O email serve apenas para esse primeiro vínculo; os registos pertencem ao ID autenticado. Nenhum ID, email ou papel enviado no corpo do pedido substitui a identidade do alojamento. Registos novos só podem criar perfil cliente ou profissional; os profissionais aguardam aprovação. A equipa técnica não recebe acesso ao financeiro. Toda a autorização é executada no servidor.

Pedidos de alteração validam a origem. Fotografias aceitam JPEG, PNG e WebP até 3 MB, com assinatura verificada e identificadores aleatórios. Só o titular, a direção ou a cliente da marcação confirmada (fotografia de perfil da profissional) podem ler o ficheiro. Não são servidos fixtures, passwords ou dados internos como assets públicos.

## Persistência e concorrência

`platform_state` guarda o agregado transacional versionado dos registos de clientes, profissionais, candidaturas, reservas, workshops, avaliações, relatórios, mensagens e notificações. Atualizações usam compare-and-swap por revisão, com repetição limitada para evitar perdas e duplas atribuições concorrentes. `uploads` guarda os metadados e a propriedade dos ficheiros. O agregado tem um limite defensivo de 1,8 MB; a separação em tabelas por domínio e paginação é uma evolução prevista antes de uso em grande escala. Não anunciar escala ilimitada.

A migração SQL e os metadados Drizzle são schema-only, versionados em `drizzle/`; o alojamento aplica-os na publicação. Catálogo/configuração inicial vêm de `lib/initial-state.mjs`. A primeira utilização inicia o registo; nenhum conjunto de pessoas ou reservas fictícias é importado. Os dados da antiga demonstração local ficam no navegador e não são automaticamente enviados ou apagados. Fixtures de testes ficam fora de `public/`.

Pagamentos continuam simulados e são identificados como tal no financeiro e na interface. Não existe cobrança real, email, SMS, atribuição automática de instalações ou push. Mensagens e notificações dentro da aplicação são persistidas e lidas ao atualizar o painel/conversa.

## Aplicação e formação

PWA com ícones, manifesto e navegação móvel. O service worker só guarda uma página genérica sem ligação, nunca dados de utilizadores. Registos de serviços, regras por região, preços e workshops de 250 € / 10 horas mantidos. Turmas confirmam apenas com quatro alunas ao sábado ou domingo; um grupo por dia. Alunas acompanham candidaturas através da mesma identidade noutro dispositivo.

## Desenvolvimento

- `node tests/database.test.mjs`: SQLite real, isolamento de identidade, persistência entre ligações, decisões, mensagens, concorrência e ausência de passwords.
- `node tests/demo.test.mjs` e `node tests/workshops.test.mjs`: regras de negócio antigas com fixtures locais.
- `node --check public/app.js`
- `node <plugin-root>/scripts/build-site.mjs`: build de produção.
- `npm run db:generate`: novas migrações apenas quando o schema mudar.

QA visual da entrada protegida efetuada na pré-visualização. A autenticação real e o acesso em dois dispositivos dependem da sessão do utilizador no site publicado.

## Testes públicos (22/10/2026)

Entrada anónima, três percursos, serviços e preços públicos. Descoberta de sessão (`GET /api/identity`) devolve apenas authenticated/registered false sem identidade quando não há sessão; não grava dados. Contas, pedidos, candidaturas, mensagens e uploads continuam a exigir identidade e autorização de servidor. A entrada por ChatGPT é declarada antes do registo. Retorno de autenticação preserva apenas o percurso escolhido, nunca dados pessoais. O painel da direção continua reservado à conta proprietária. Pagamentos continuam simulados e os pedidos são explicitamente pedidos de teste.
# Viquissil
