# ADR 0045 — API JWT de comandos para clientes oficiales

## Estado

Aceptado — 2026-07-27.

## Contexto

La aplicación web podía invocar RPC de Supabase, pero la única API HTTP
versionada era de lectura. Una aplicación móvil tendría que conocer nombres de
RPC, parámetros internos y detalles del proveedor, o duplicar reglas
financieras fuera del núcleo.

## Decisión

- `command-api-v1` expone creación de facturas, pagos, promesas y evaluaciones
  de crédito a clientes oficiales.
- Acepta únicamente JWT de usuario; las API keys de integradores siguen siendo
  de lectura hasta contar con consentimiento delegado.
- La organización siempre se deriva de la sesión y no existe como parámetro.
- `Idempotency-Key` es obligatorio y se entrega sin modificación a los RPC.
- La Edge Function valida forma, tamaño y versión del transporte, pero no
  calcula saldos, riesgo, crédito ni decisiones.
- Los RPC existentes continúan como única autoridad para RLS, roles, MFA,
  límites comerciales, auditoría, Outbox e idempotencia transaccional.
- El contrato OpenAPI posee línea base y aviso mínimo de 365 días.

## Consecuencias

Web, PWA y una futura aplicación nativa pueden compartir un contrato estable sin
acoplarse al esquema de PostgreSQL. La capa HTTP no usa service role, por lo que
una vulnerabilidad en el adaptador no elimina el contexto RLS del usuario.
Todavía no es una API de escritura para terceros: OAuth, consentimiento y
scopes de mutación requieren una decisión separada.
