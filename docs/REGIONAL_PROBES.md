# Sondas regionales de producción

## Cobertura

El workflow `regional-slo-probes.yml` ejecuta cada 15 minutos una matriz de
cinco runners externos:

| País | Etiqueta del runner | Región de despliegue | Series |
|---|---|---|---:|
| PE | `probe-pe` | `south-america-west` | 8 |
| CO | `probe-co` | `south-america-west` | 8 |
| EC | `probe-ec` | `south-america-west` | 8 |
| CL | `probe-cl` | `south-america-west` | 8 |
| MX | `probe-mx` | `north-america` | 8 |

Cada runner consulta `portfolio`, `client-risks`, `invoices` y `clients` con
JWT y API key. En total produce las 40 series exigidas por
`evaluate_api_slo`.

La ubicación no se deduce de una variable declarada por el proceso: cada job
requiere simultáneamente las etiquetas `self-hosted`, `cobraclaro-probe` y la
etiqueta física del país. El operador debe conservar evidencia de dónde vive
cada runner y auditarla trimestralmente.

## Activación segura

El workflow permanece desactivado hasta que la variable de repositorio
`REGIONAL_PROBES_ENABLED` sea exactamente `true`. Antes de activarla:

1. registrar un runner efímero o dedicado en cada país;
2. crear los environments `production-probe-PE`, `-CO`, `-EC`, `-CL` y `-MX`;
3. almacenar en cada environment los secretos `API_BASE_URL`,
   `SLO_INGEST_URL`, `SLO_PROBE_JWT`, `SLO_PROBE_API_KEY` y
   `SLO_INGEST_SHARED_SECRET`;
4. limitar JWT y API key a una organización sintética sin PII y solo scopes de
   lectura;
5. proteger environments y restringir quién puede modificar runners, secrets y
   workflow;
6. ejecutar manualmente una ronda y confirmar ocho ingestas por país;
7. activar la variable y comprobar una hora completa antes de usar el SLO.

Los runners no deben alojarse dentro de la misma red o proveedor que la API:
deben observar DNS, TLS, routing e Internet como un cliente real. Se recomienda
que sean efímeros, sin acceso SSH entrante, actualizados y exclusivos para esta
sonda.

## Seguridad y privacidad

El colector exige HTTPS, rechaza URLs con credenciales o query strings y nunca
incluye tokens en salida ni en el payload SLI. Solo registra país, región,
recurso, tipo de autenticación, conteos, percentiles, ventana y URL de
evidencia.

Los errores se clasifican así:

- `success`: respuesta 2xx con sobre `read-api-v1` válido;
- `rejected`: 4xx, visible por separado y sin consumir disponibilidad;
- `serverError`: 5xx, error de red o un 2xx con contrato inválido;
- `timeout`: vencimiento del límite configurado.

Los cinco secretos son diferentes por environment. La clave de ingesta no se
comparte con workers y las credenciales de lectura no pueden ejecutar
mutaciones.

## Operación

Una ronda verde demuestra únicamente que el colector funciona. Para declarar
el SLO productivo se necesitan 30 días continuos, las 40 series frescas y:

```sql
select public.evaluate_api_slo(
  clock_timestamp(),
  interval '30 days'
);
```

con `status = healthy`. `insufficient_evidence` por más de dos horas abre una
alerta de telemetría; no se rellena ni inventa evidencia faltante.

El evaluador exige al menos 99% de los intervalos de 15 minutos de cada serie.
Una ronda aislada, aunque sea verde, no puede representar una ventana histórica
completa.
