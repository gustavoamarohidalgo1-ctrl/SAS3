# Operación comercial

El centro comercial usa procesos asíncronos para importaciones grandes,
documentos privados y aprobación de plantillas. Todos aceptan únicamente
`service_role`, exigen su secreto propio `WORKER_SECRET_<NOMBRE_DEL_WORKER>`
mediante `x-worker-secret` y producen logs estructurados con `requestId`.

## Programación

La instalación reproducible está en `supabase/cron/commercial-workers.sql`.
Requiere los secretos Vault `project_url`, `publishable_key` y una clave
`worker_secret_<nombre_del_worker>` por worker; registra tres llamadas
`pg_cron`/`pg_net`, una por
minuto. Las funciones tienen `verify_jwt=false` porque el cron no transporta
una sesión de usuario, pero todas rechazan solicitudes sin
`x-worker-secret` comparado en tiempo constante.

- `process-portfolio-imports`: reclama trabajos y procesa hasta 500 filas por
  trabajo y ejecución.
- `process-secure-documents`: genera PDF informativos o exportaciones ARCO
  JSON, calcula SHA-256 y escribe en el bucket privado `secure-documents`.
- `process-template-submissions`: envía borradores y sincroniza revisiones del
  proveedor.

La ruta preferida de credenciales es el broker configurado por
`PROVIDER_CREDENTIAL_BROKER_URL`, `PROVIDER_CREDENTIAL_BROKER_TOKEN` y
`PROVIDER_CREDENTIAL_BROKER_HMAC_SECRET`. Durante la transición se admite
`MESSAGE_TEMPLATE_PROVIDER_CREDENTIALS`, indexado por `organization_id`, con
`baseUrl` HTTPS, `token` y `accountId`/`providerKey`. Rotar estos secretos y
los `WORKER_SECRET_*` mediante el gestor de secretos; nunca se almacenan en
tablas ni en el frontend.

## Alertas y recuperación

Consultar `select public.commercial_worker_health();` con una sesión
administrativa. Alertar cuando:

- haya trabajos fallidos o intentos agotados;
- un documento o plantilla permanezca procesándose más de 10 minutos;
- la cola de importación permanezca por encima de cero durante 15 minutos;
- cualquier ejecución devuelva HTTP 5xx o un contador `failed` mayor que cero.

Los tres workers usan `worker_id`, vencimiento de lease y una generación
monótona. Una ejecución obsoleta no puede confirmar el trabajo de otra. Las
fallas consecutivas de importación se contabilizan por separado de los chunks
exitosos; una importación extensa no agota sus reintentos sólo por avanzar.
Las importaciones registran errores por fila, permiten cancelación y eliminan
el payload privado al finalizar. Las plantillas distinguen rechazo funcional,
reintento técnico y cola muerta.

## Documentos

Las descargas pasan por `secure-document-download`, que vuelve a validar rol,
asignación, organización y, para exportaciones ARCO, AAL2. Registra auditoría y
emite una URL firmada de cinco minutos. El cliente muestra SHA-256 y nunca
recibe la ruta interna del bucket.

Una exportación ARCO sólo se crea para una solicitud de acceso, portabilidad o
exportación abierta/revisándose, con identidad verificada y el mismo titular.
El artefacto JSON versionado incluye cliente, facturas, pagos, consentimientos
y actividad. Expira a los siete días: el worker borra primero el objeto y luego
marca el registro como `expired`; si Storage falla, conserva el artefacto y la
evidencia del error.

Los PDF de factura son resúmenes informativos, no comprobantes tributarios.
Un pedido sólo puede pasar a `fulfilled` con una factura única del mismo tenant,
cliente, moneda e importe (tolerancia de un centavo).

## Android

La base compilable vive en `mobile/android`. Requiere JDK 17, Gradle 9.5 y SDK
37. Desde ese directorio:

```sh
gradle :app:assembleDebug
gradle :app:pixel2api35DebugAndroidTest
```

Las pruebas instrumentadas comprueban cifrado AES-GCM ligado a la cuenta,
aislamiento entre cuentas, migración SQLite, leases recuperables, fencing de
sesión y rechazo de confirmaciones obsoletas. El job `android-mobile` de CI
compila, ejecuta lint y corre esas pruebas sobre un dispositivo administrado.
