.DEFAULT_GOAL := help
SHELL := /bin/sh
PNPM := npx --yes pnpm@11.25.0

.PHONY: help deps install setup db-init dev build start check clean
help:
	@echo 'make setup  Instalar dependências e preparar base de dados local'
	@echo 'make dev    Executar desenvolvimento em http://127.0.0.1:5173'
	@echo 'make build  Compilar aplicação'
	@echo 'make start  Executar compilação local (após make build)'
	@echo 'make check  Verificar sintaxe e testes essenciais'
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
	node --test tests/guest-ui.test.mjs tests/phone-country.test.mjs tests/self-booking-panel.test.mjs
clean:
	rm -rf dist .next .vinext
