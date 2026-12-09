#!/bin/sh
# Gates: typecheck + testes automatizados num Postgres descartável (projeto compose separado do produto).
set -u
F="docker compose -f docker-compose.test.yml"
$F up --build --abort-on-container-exit --exit-code-from tests
code=$?
$F down -v --remove-orphans >/dev/null 2>&1
exit $code
