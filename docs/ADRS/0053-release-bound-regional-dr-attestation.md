# ADR 0053 — Atestación DR regional ligada a topología y release

## Estado

Aceptado.

## Contexto

PostgreSQL ya derivaba RTO/RPO y conservaba resultados inmutables, pero el
handoff productivo desde el proveedor no tenía un artefacto verificable. Una
identidad operativa podía recibir timestamps, regiones y controles separados
sin probar que correspondían a la misma topología o versión de aplicación.

## Decisión

El pipeline de recuperación produce una observación sin PII ni secretos.
`dr-recovery-contract.json` fija dos regiones, modos PITR/failover, RTO menor a
3,600 segundos, RPO menor a 300 segundos y los cuatro controles obligatorios.

El preparador:

- exige exactamente ambas regiones en producción;
- liga la observación al contrato de infraestructura, release y manifiesto;
- calcula RTO/RPO desde timestamps canónicos;
- calcula un digest común de topología de recuperación;
- deriva la identidad persistida desde pipeline, atestación y topología;
- rechaza datos sensibles, evidencia ambigua y secuencias imposibles;
- conserva fallos válidos con `objectivesMet=false`.

El registrador revalida todo el artefacto y exige autorización productiva
explícita antes de invocar el RPC existente. La base sigue siendo la autoridad
para calcular objetivos y seleccionar el simulacro más reciente.

## Consecuencias

- Dos regiones no pueden presentar releases o contratos distintos como un solo
  simulacro.
- El pipeline no puede introducir RTO/RPO calculados manualmente.
- Los fallos se registran y abren una brecha en lugar de desaparecer.
- El contrato forma parte del manifiesto content-addressed de la release.
- La atestación no aprovisiona PITR, backups ni failover; esos controles aún
  dependen de infraestructura real y evidencia externa inmutable.
