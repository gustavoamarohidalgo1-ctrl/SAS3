# Evidencia de infraestructura multi-zona

## Qué demuestra

`evaluate_infrastructure_readiness` exige una atestación reciente de la misma
topología en `south-america-west` y `north-america`. Cada región debe demostrar:

- al menos dos zonas atendiendo la API;
- base de datos redundante en al menos dos zonas;
- balanceador y health checks verificados;
- alta disponibilidad de base de datos;
- PITR habilitado;
- backups cifrados;
- red privada entre componentes internos;
- secretos limitados a su región;
- residencia de datos verificada.

Las dos regiones deben presentar el mismo `topologyDigest`. Una diferencia se
clasifica como `breached`, porque significa que la infraestructura desplegada
no corresponde a una única declaración revisada.

## Evidencia aceptable

La atestación no se completa manualmente basándose en intención. El pipeline de
infraestructura calcula SHA-256 sobre su manifest o plan inmutable y adjunta
una URL preservada con:

- inventario de zonas y réplicas;
- health checks del balanceador;
- configuración HA y PITR del proveedor;
- estado de cifrado y red privada;
- mapeo de secretos sin incluir sus valores;
- prueba de colocación y residencia.

El pipeline genera primero el contrato descrito en
`docs/INFRASTRUCTURE_ATTESTATION.md`. El preparador rechaza regiones faltantes,
zonas duplicadas, evidencia vencida, campos sensibles o una release diferente.
Solo el registrador validado ejecuta
`scripts/sql/record-infrastructure-topology-evidence.sql` mediante una identidad
operativa. El payload nunca contiene nombres de clientes, credenciales,
endpoints privados ni datos financieros.

## Evaluación

```sql
select public.evaluate_infrastructure_readiness(
  'production',
  clock_timestamp(),
  interval '31 days'
);
```

Estados:

- `healthy`: ambas regiones, misma topología y todos los controles;
- `breached`: evidencia completa pero una región incumple o presenta deriva;
- `insufficient_evidence`: falta una región o la evidencia venció.

Las atestaciones son privadas, idempotentes, inmutables y se conservan siete
años. Una atestación saludable prueba configuración, no reemplaza los
simulacros DR ni las métricas SLO bajo tráfico.
