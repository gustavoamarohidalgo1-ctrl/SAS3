# Preparación productiva agregada

`evaluate_production_reliability` es la única respuesta autorizada a la
pregunta “¿la evidencia actual permite declarar saludable la arquitectura
productiva?”. No sustituye cada evaluación; las compone sin ocultar detalles.

## Controles obligatorios

La respuesta contiene:

- SLO de una hora;
- SLO de seis horas;
- SLO de 30 días;
- preparación DR productiva en ambas regiones;
- topología multi-zona atestada en ambas regiones;
- credenciales de proveedores obtenidas mediante broker, aisladas por región,
  con identidad de workload, KMS y rotación comprobada para banca y tributación;
- identidad regional inmutable del deployment y cero organizaciones colocadas
  fuera de ella;
- aislamiento multiempresa probado en ambas regiones, sin lecturas, escrituras
  ni mutaciones financieras cruzadas;
- release semanal sin interrupción en ambas regiones.

El estado agregado prioriza `breached`; si no hay brecha pero falta cualquier
evidencia, devuelve `insufficient_evidence`. Solo devuelve `healthy` cuando las
nueve evaluaciones son saludables.

```sql
select public.evaluate_production_reliability(clock_timestamp());
```

`productionReady=true` significa que estos controles de fiabilidad están
demostrados en ese instante. No certifica por sí solo objetivos comerciales,
cumplimiento legal ni capacidad futura.

## Monitor

`scripts/check-production-readiness.sh` devuelve el JSON completo y usa códigos:

- `0`: saludable;
- `1`: brecha;
- `2`: evidencia insuficiente;
- `3`: respuesta desconocida.

El workflow `production-readiness.yml` lo ejecuta cada 15 minutos. Permanece
desactivado hasta configurar:

1. environment `production-control-plane`;
2. secreto `CONTROL_PLANE_DATABASE_URL` con una conexión dedicada capaz de
   asumir únicamente el rol operativo necesario;
3. protecciones y responsables del environment;
4. variable `PRODUCTION_READINESS_MONITOR_ENABLED=true`;
5. notificaciones de workflows fallidos hacia el canal de guardia.

Una ejecución fallida es una señal, no una autorización para borrar datos,
desactivar controles o fabricar mediciones.
