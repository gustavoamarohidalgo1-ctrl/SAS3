# ADR 0014: evidencia auditable de recuperación por región

## Estado

Aceptado.

## Contexto

La meta 2031 exige recuperar el servicio en menos de una hora y perder menos de
cinco minutos de datos. El simulacro local de `pg_dump`/`pg_restore` demuestra
que el esquema y sus invariantes pueden reconstruirse, pero un tiempo local de
un segundo y RPO sintético cero no demuestran PITR, failover, cifrado,
capacidad ni operación productiva.

Era posible conservar el JSON de CI sin una fuente autoritativa, mezclar
resultados de regiones distintas o presentar una prueba antigua como estado
actual. También faltaba distinguir explícitamente un dump lógico de un
simulacro productivo.

## Decisión

Los resultados de recuperación se almacenan en
`private.dr_drill_evidence`. Cada evidencia contiene únicamente:

- entorno y región de datos;
- modo `logical_dump`, `pitr` o `regional_failover`;
- instante de incidente, último punto recuperable, inicio y validación;
- RTO y RPO calculados por PostgreSQL a partir de esos instantes;
- confirmaciones de integridad, aislamiento y smoke test;
- cifrado del backup y tamaño agregado del conjunto restaurado;
- referencia HTTPS o CI a la evidencia externa.

No se almacenan organización, usuario, cliente, identificadores fiscales,
credenciales, filas recuperadas ni cuerpos de solicitudes. Las evidencias son
inmutables e idempotentes y solo `service_role` puede registrarlas, evaluarlas o
aplicar su retención de siete años.

`evaluate_dr_readiness` exige evidencia vigente en `south-america-west` y
`north-america`. Selecciona el simulacro más reciente de cada región: un fallo
nuevo no puede quedar oculto por un éxito anterior.

Una evaluación `production` solo es saludable si ambas regiones cumplen:

- RTO menor a 3,600 segundos;
- RPO menor a 300 segundos;
- backup cifrado;
- modo PITR o failover regional;
- integridad, RLS/aislamiento y smoke test verificados;
- conjunto restaurado no vacío.

La vigencia operativa predeterminada es 100 días, compatible con un simulacro
trimestral y un pequeño margen de programación. Sin dos regiones recientes el
estado es `insufficient_evidence`; con cobertura completa y algún incumplimiento
es `breached`.

El restaurador local registra automáticamente evidencia `ci` de modo
`logical_dump`. El script rechaza `DR_ENVIRONMENT=production`, de modo que un
ensayo local nunca puede satisfacer por accidente la preparación productiva.

## Consecuencias

- RTO/RPO dejan de depender de una cifra copiada manualmente.
- La evidencia restaurada, sus permisos y su inmutabilidad forman parte del
  gate de backup.
- CI demuestra el mecanismo de medición, no la resiliencia de producción.
- El proveedor de infraestructura debe aportar PITR, cifrado, proyectos
  aislados y failover; estos controles no se pueden simular desde la aplicación.
- Una brecha reciente bloquea la afirmación de preparación aunque exista un
  simulacro anterior aprobado.
