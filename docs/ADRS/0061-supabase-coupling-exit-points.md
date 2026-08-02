# ADR 0061 — Puntos de salida del acoplamiento a Supabase

## Estado

Aceptado — 2026-07-31.

## Contexto

El backend aprovecha a fondo Supabase: las funciones
`public.current_organization_id()` y `public.current_member_role()`
(definidas en `supabase/migrations/202607270001_initial_schema.sql`) derivan
el tenant de `auth.uid()`, pg_cron invoca edge functions vía pg_net
(`supabase/cron/workers.sql`) y los secretos viven en Vault. Este
acoplamiento es una decisión válida de velocidad, pero sin fronteras
declaradas una migración futura sería una reescritura. El objetivo no es
desacoplar hoy, sino que el acoplamiento quede concentrado en puntos
nombrados y reemplazables.

## Decisión

Se acepta el acoplamiento a Supabase (Auth + RLS + pg_cron + Vault) de forma
consciente y se acotan tres puntos de contacto con reglas obligatorias:

- (a) Autenticación e identidad de tenant: TODA la derivación de
  organización y rol pasa por `public.current_organization_id()` y
  `public.current_member_role()`. Está prohibido derivar tenant desde
  `auth.uid()` directamente en políticas RLS o RPCs nuevos; esas dos
  funciones son el único punto donde Auth se acopla al dominio. La única
  lectura adicional permitida de `auth.uid()` es la captura del actor para
  auditoría (`current_actor_id`), que identifica al usuario autenticado sin
  derivar de él permisos ni pertenencia.
- (b) Scheduling: pg_cron solo emite HTTP hacia edge functions vía pg_net
  (patrón `private.invoke_platform_worker`). Nunca lógica de negocio en el
  SQL del cron; el schedule es un disparador reemplazable, no un contenedor
  de reglas.
- (c) Secretos: solo el broker de credenciales y Vault
  (`vault.decrypted_secrets`). Nunca secretos en variables de entorno
  legibles por SQL ni en tablas públicas.

## Consecuencias

- Migrar Auth exige reescribir dos funciones SQL y reasignar la captura del
  actor, no auditar miles de políticas: ninguna política RLS ni RPC deriva
  tenant de `auth.uid()` fuera de las funciones canónicas.
- Migrar el scheduler (Temporal, SQS, un worker propio) exige reemplazar los
  disparadores de `supabase/cron/`, no extraer lógica de negocio de ellos,
  porque allí no hay ninguna.
- Migrar Vault exige reemplazar el broker de credenciales y las lecturas de
  `vault.decrypted_secrets`; ninguna tabla pública contiene secretos que
  migrar.
- La regla (a) es accionable en revisión: cualquier migración nueva que use
  `auth.uid()` para derivar organización o rol se rechaza.

## Verificación

- (a) Búsqueda en CI de `auth.uid()` sobre `supabase/migrations/`: solo se
  permiten coincidencias en las definiciones de
  `current_organization_id()` y `current_member_role()`, y como captura del
  actor (`current_actor_id`) para auditoría.
- (b) Inspección de `supabase/cron/`: cada job debe invocar
  `private.invoke_platform_worker` o `net.http_post`; un job con SQL de
  negocio falla la revisión.
- (c) Búsqueda de secretos fuera de `vault.decrypted_secrets` y del broker
  de credenciales; las pruebas de aislamiento de tenant
  (`config/tenant-isolation-tables.json`) cubren que ninguna tabla pública
  los exponga.
