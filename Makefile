.DEFAULT_GOAL := help
SHELL := /bin/sh
PNPM := npx --yes pnpm@11.25.0

.PHONY: help deps install setup db-init dev build start check clean e2e e2e-whatsapp cf-migrate cf-deploy
help:
	@echo 'make setup  Instalar dependências e preparar base de dados local'
	@echo 'make dev    Executar desenvolvimento em http://127.0.0.1:5173'
	@echo 'make build  Compilar aplicação'
	@echo 'make start  Executar compilação local (após make build)'
	@echo 'make check  Verificar sintaxe e testes essenciais'
	@echo 'make e2e    Teste E2E Stripe (com make dev a correr; ver GUIA-STRIPE.md)'
	@echo 'make cf-migrate / make cf-deploy  Produção Cloudflare (ver DEPLOY-CLOUDFLARE.md)'
deps install:
	$(PNPM) install --frozen-lockfile
setup: deps db-init
db-init:
	node scripts/handoff.mjs db-init
dev:
	node scripts/handoff.mjs dev
build:
	node scripts/handoff.mjs build
start:
	node scripts/handoff.mjs start
check:
	node --check public/app.js
	node --check public/guest-booking.js
	node --check public/app.js
	node --test tests/guest-ui.test.mjs tests/phone-country.test.mjs tests/self-booking-panel.test.mjs tests/stripe-payments.test.mjs tests/whatsapp.test.mjs tests/auth.test.mjs tests/database.test.mjs
e2e:
	node tests/e2e/stripe-checkout.e2e.mjs
	node tests/e2e/stripe-checkout.e2e.mjs mobile
	node tests/e2e/workshop-checkout.e2e.mjs
	node tests/e2e/workshop-checkout.e2e.mjs mobile
e2e-whatsapp:
	node tests/e2e/whatsapp.e2e.mjs
cf-migrate:
	node scripts/cloudflare.mjs migrate
cf-deploy:
	node scripts/cloudflare.mjs deploy
clean:
	rm -rf dist .next .vinext
