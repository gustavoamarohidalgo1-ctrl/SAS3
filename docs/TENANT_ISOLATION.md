# Evidencia de aislamiento multiempresa

## Qué demuestra

`evaluate_tenant_isolation_readiness` exige una evaluación reciente y común en
`south-america-west` y `north-america`. Cada región debe demostrar:

- todas las tablas operativas con `organization_id` cubiertas por RLS y pruebas;
- al menos ocho RPC sensibles probados con dos organizaciones adversarias;
- cero lecturas y escrituras no autorizadas;
- cero mutaciones financieras cruzadas;
- revisión explícita de identidades privilegiadas y tareas con `service_role`;
- rechazo de cualquier selector de organización enviado por un cliente API.

Ambas regiones deben publicar el mismo `policyDigest`. El publicador obtiene
una huella autoritativa mediante `tenant_isolation_policy_snapshot`, que
canonicaliza tablas, políticas RLS y privilegios de funciones directamente
desde PostgreSQL. Luego la combina por SHA-256 con la revisión firmada de
accesos privilegiados. Una fuga o deriva de digest produce `breached`; una
región ausente o evidencia vencida produce `insufficient_evidence`.

## Generación de evidencia

El pipeline productivo usa dos organizaciones canario sin datos personales.
Cada una debe contener al menos una fila canario en las 27 tablas del inventario
versionado. El arnés ejecuta lecturas en ambos sentidos, escrituras reversibles,
al menos ocho RPC sensibles y selectores de tenant contra la API pública con
JWT y API key. Si una escritura canario atraviesa RLS, la revierte con la
identidad propietaria, registra la brecha y hace fallar la ejecución.

`scripts/run-regional-tenant-isolation.ts` contrasta el inventario ejercitado
con el esquema realmente desplegado y publica solo conteos, digest y enlace al
artefacto. Tokens, API keys, cuerpos de respuesta y datos canario nunca forman
parte de la evidencia.

La identidad de registro solo recibe `EXECUTE` como `service_role`. La tabla es
privada, no admite modificaciones y conserva las atestaciones durante siete
años. Nunca se almacenan nombres, identificadores fiscales, tokens, consultas
con valores de clientes ni credenciales.

## Evaluación

```sql
select public.evaluate_tenant_isolation_readiness(
  'production',
  clock_timestamp(),
  interval '31 days'
);
```

CI ejecuta `supabase/tests/rls_isolation.sql` y
`supabase/tests/tenant_isolation_readiness.sql`, además de las pruebas unitarias
del arnés con `npm run test:regional-tenant-isolation`. El workflow
`tenant-isolation-assessment.yml` se ejecuta semanalmente en dos runners
regionales, pero permanece desactivado hasta aprovisionar:

1. organizaciones y filas canario en todas las tablas;
2. dos JWT de menor privilegio y una API key canario por región;
3. manifiestos secretos de escrituras reversibles y ocho RPC;
4. conexión regional limitada a `tenant_isolation_policy_snapshot`;
5. conexión separada al plano central limitada al registro de evidencia;
6. digest vigente de la revisión de bypass privilegiado;
7. environments protegidos y
   `TENANT_ISOLATION_ASSESSMENT_ENABLED=true`.

Activar producción requiere además `ISOLATION_ALLOW_PRODUCTION=true` y un enlace
HTTPS preservado. Hasta recibir ambas ejecuciones reales, el evaluador agregado
mantiene `productionReady=false`.
