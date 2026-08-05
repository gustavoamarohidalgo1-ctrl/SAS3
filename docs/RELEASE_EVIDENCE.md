# Evidencia de releases sin interrupción

## Propósito

Este control convierte el objetivo “despliegues semanales sin interrumpir el
servicio” en una condición evaluable. Distingue explícitamente una simulación
de CI de una release productiva.

```text
sonda continua ──> versión anterior ──> candidata ──> rollback comprobado
       │                   router blue/green o canary
       └── métricas agregadas ──> private.release_evidence
                                      │
                                      v
                            evaluate_release_readiness
```

La tabla es privada, inmutable e idempotente por fuente, entorno, región y
`releaseId`. No almacena organizaciones, usuarios, cuerpos, URLs consultadas ni
credenciales. La retención predeterminada es de 400 días.

## Criterios

Toda evidencia debe demostrar:

- disponibilidad mínima de 99.95%;
- p95 igual o menor a 300 ms;
- cero segundos de interrupción;
- menos de tres fallos consecutivos;
- smoke test de la candidata;
- compatibilidad con la versión anterior;
- rollback ejecutado y validado;
- tráfico que comenzó antes del cambio y terminó después.

En `production` se exigen al menos 15 minutos y 1,000 solicitudes en la misma
release para `south-america-west` y `north-america`. Ambos registros deben
referirse a los mismos digests anterior y candidato. En `ci` y `staging`, el
umbral reducido es cinco segundos y 20 solicitudes, y solo se exige la región
sur; esos resultados nunca prueban producción.

La meta semanal está cumplida únicamente cuando:

```sql
select public.evaluate_release_readiness(
  'production',
  clock_timestamp(),
  interval '8 days'
);
```

devuelve `status = healthy` y `weeklyTargetMet = true`.

## Gate reproducible de CI

`npm run test:zero-downtime` levanta dos procesos reales de la API de lectura,
mantiene tráfico a través de un router, cambia a la candidata y vuelve a la
versión anterior. El header interno de prueba `X-Release-Instance` comprueba
qué proceso atendió cada solicitud. El gate falla ante cualquier error, p95
mayor a 300 ms, interrupción, falta de tráfico en una versión o rollback no
verificado.

El resultado se registra como `environment=ci`. No debe copiarse ni promoverse
a producción.

Cada candidato incluye `deployment-topology.json` dentro del manifiesto
content-addressed. La topología declara qué dominio y equipo lógico posee cada
evento y Edge Function, y distingue las veintinueve unidades independientes del
frontend y la base de datos atómicos. `npm run test:deployment-topology`
recalcula hashes desde las fuentes para impedir promover un inventario obsoleto.

## Ingesta productiva

El orquestador de release debe calcular métricas agregadas y ejecutar
`scripts/sql/record-release-evidence.sql` con `service_role`. Los digests deben
corresponder a artefactos inmutables realmente desplegados, y `evidenceUrl`
debe apuntar al run preservado del proveedor de CI/CD o de observabilidad.

Antes de ingerir:

1. aplicar solo la expansión compatible;
2. iniciar una sonda externa antes de mover tráfico;
3. desplegar la candidata y validar `/health` y una lectura autenticada;
4. ampliar tráfico gradualmente mientras se vigilan SLO y Outbox;
5. ejecutar un rollback controlado o ensayo equivalente sobre el mismo
   artefacto anterior;
6. restaurar la candidata si continúa saludable;
7. cerrar la sonda después de al menos 15 minutos y registrar cada región.

Una release con evidencia ausente o `breached` no puede ampliarse. Se revierte
el router o la feature flag sin deshacer datos ni ejecutar rollback SQL
destructivo.
