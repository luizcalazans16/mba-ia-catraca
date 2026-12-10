#!/bin/sh
# Gates: typecheck + testes automatizados num Postgres descartável (projeto compose separado do produto).
set -u
# Nome por execução: gates em paralelo (worktrees) não colidem.
F="docker compose -f docker-compose.test.yml -p catraca-gates-$$"
$F up --build --abort-on-container-exit --exit-code-from tests
code=$?
$F down -v --remove-orphans >/dev/null 2>&1
exit $code
