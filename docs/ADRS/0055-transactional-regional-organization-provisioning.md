# ADR 0055 — Aprovisionamiento regional transaccional de tenants

## Estado

Aceptado.

## Contexto

La tabla `organizations` protegía país y región, pero la creación inicial
dependía de inserts operativos separados. Una interrupción podía dejar una
organización sin propietario, una repetición podía duplicarla y un router
externo podía intentar escoger moneda o región.

## Decisión

`provision_organization` es el único caso de uso soportado para alta de tenants.
Recibe identidad comercial mínima y propietario Auth, pero deriva moneda, zona
horaria y región del catálogo autoritativo.

El RPC exige una identidad regional configurada, serializa clave idempotente y
tax ID normalizado, y crea organización, owner, registro privado, auditoría y
Outbox en una transacción. El evento `organization.provisioned.v1` pertenece al
dominio `organizations`.

El registro de idempotencia almacena un hash, no una copia del payload, y es
inmutable. Solo `service_role` puede ejecutar el caso de uso y tampoco obtiene
`INSERT` directo en el registro privado.

## Consecuencias

- No existen tenants parcialmente aprovisionados.
- Un replay exacto es seguro y un replay contradictorio falla.
- Variaciones de puntuación del mismo tax ID no crean duplicados.
- El caller no puede elegir región, moneda o zona horaria.
- El alta requiere que el usuario Auth exista y todavía no pertenezca a otro
  tenant.
- El router global y la creación del usuario siguen siendo responsabilidades
  externas; un error regional falla cerrado dentro de la base destino.
