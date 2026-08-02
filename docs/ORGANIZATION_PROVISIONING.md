# Aprovisionamiento regional de organizaciones

La creación de un tenant es una operación del dominio `organizations`, no una
secuencia de `INSERT` ejecutada desde una interfaz o script.

## Contrato

El pipeline interno crea primero al usuario propietario en Supabase Auth y
después invoca, mediante `service_role`:

```sql
select public.provision_organization(
  'provision-pe-2026-0001',
  'Distribuidora Regional',
  'PE',
  '20111111111',
  '<owner-user-uuid>',
  'Propietaria Inicial'
);
```

El comando no recibe región, moneda ni zona horaria. Las deriva de
`country_packs` y comprueba que coincidan con la identidad inmutable del
deployment. Un país deshabilitado o asignado a otra región falla antes de crear
datos.

Dentro de una sola transacción:

1. valida la clave idempotente y los campos mínimos;
2. bloquea la solicitud y el identificador fiscal normalizado;
3. comprueba identidad regional, país habilitado y usuario Auth libre;
4. crea organización y perfil `owner`;
5. conserva un registro privado inmutable;
6. escribe auditoría sin nombre ni identificador fiscal;
7. publica `organization.provisioned.v1` mediante Outbox.

Repetir exactamente la misma solicitud devuelve el mismo `organizationId` con
`duplicate=true`. Reutilizar la clave con otros datos o usar otro formato del
mismo identificador fiscal es rechazado.

## Privacidad y autoridad

El registro idempotente guarda SHA-256 de la solicitud, organización, país y
región; no duplica nombre, tax ID ni nombre del propietario. Solo el RPC posee
permisos de escritura sobre esa tabla.

El payload del evento contiene únicamente `countryCode`, `currency` y
`dataRegion`. Los consumidores obtienen detalles del tenant únicamente a
través de una autorización y contrato separados.

## Router regional

La Edge Function interna `provision-organization` recibe el mismo contrato,
deriva el deployment exclusivamente desde el país y llama al RPC regional.
La solicitud no admite `dataRegion`, `currency`, `timezone` ni campos extra.

Configura:

```text
PROVISIONING_SHARED_SECRET=<secreto dedicado>
PROVISIONING_REGIONAL_PROJECTS={
  "south-america-west": {
    "url": "https://south.example",
    "serviceRoleKey": "<secret>"
  },
  "north-america": {
    "url": "https://north.example",
    "serviceRoleKey": "<secret>"
  }
}
```

Estos valores pertenecen a Edge Function Secrets, nunca a `VITE_*`. El router
exige `application/json`, secreto interno, body máximo de 8 KiB, HTTPS sin
redirects, timeout y respuesta máxima de 64 KiB. No registra nombre, tax ID,
owner, body regional ni credenciales.

El usuario propietario debe existir previamente en Supabase Auth del proyecto
destino. El router no intenta coordinar una creación distribuida de Auth y
PostgreSQL: esa futura saga requerirá compensación e invitación verificable.

Si el router dirige México al proyecto sudamericano por una configuración
defectuosa, el RPC vuelve a rechazar la solicitud. La creación en
`north-america` exige ejecutar el mismo esquema en una base cuya identidad sea
esa región.

La operación no prueba residencia física. Esa prueba sigue dependiendo de la
atestación regional de infraestructura.
