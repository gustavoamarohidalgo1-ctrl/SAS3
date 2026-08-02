# ADR 0015: medir la escala objetivo antes de particionar

## Estado

Aceptado.

## Contexto

La meta 2031 exige 2,000 organizaciones, 10 millones de facturas anuales y al
menos S/1,000 millones gestionados. Los perfiles anteriores protegían una
organización extraordinaria con 100,000 facturas y un conjunto distribuido de
100,000, pero no probaban el volumen anual completo ni los cinco países.

Particionar `invoices` o extraer servicios sin evidencia agregaría routing,
migraciones, claves únicas globales y recuperación más compleja. Al mismo
tiempo, extrapolar desde 100,000 filas podía ocultar crecimiento de índices,
I/O o pérdida de aislamiento.

## Decisión

Se mantiene PostgreSQL transaccional sin particionado para el volumen actual y
se añade un perfil objetivo reproducible:

- 2,000 organizaciones, exactamente 400 en PE, CO, EC, CL y MX;
- 25 clientes y 5,000 facturas por organización;
- 50,000 clientes, 10 millones de facturas, 2 millones de pagos y un millón de
  promesas;
- moneda, zona horaria y región tomadas del paquete de cada país;
- al menos S/1,000 millones en documentos PEN, sin sumar nominalmente otras
  monedas;
- comprobación RLS de que el actor objetivo solo observa sus 5,000 facturas;
- percentiles SQL y carga HTTP autenticada con cuota concurrente.

`npm run test:target-scale` solo acepta una base `cobraclaro_scale_*`. Es un gate
manual para un runner dedicado; no bloquea cada commit. Los perfiles rápidos y
sesgados continúan en CI para detectar regresiones frecuentes.

## Evidencia del 27 de julio de 2026

En PostgreSQL 15 local, con el esquema completo y todos los índices,
restricciones y triggers activos:

- 2,000 organizaciones y 400 por país;
- 10,000 clientes y 2 millones de facturas por país;
- 10 millones de facturas totales;
- 2 millones de pagos y un millón de promesas;
- S/1,059.2 millones en documentos PEN;
- 9.95 GB decimales de base (9.27 GiB), de los cuales `invoices` ocupó
  8.44 GB decimales;
- peor p95 SQL de 3.864 ms (`invoice_page`);
- 800 solicitudes HTTP, concurrencia 40, cero errores;
- p95 HTTP 66.68 ms, p99 77.70 ms y 955.16 solicitudes/segundo;
- cuota de 10 con 20 solicitudes simultáneas: 10 aceptadas y 10 respuestas 429.

La carga inicial fue I/O-bound y tardó más de una hora efectiva, con una
suspensión del equipo durante la ejecución. Esa duración mide construcción de
fixture, no tráfico anual ni latencia online.

## Umbrales para reconsiderar

No se particiona por alcanzar una cifra redonda. Se abre un nuevo ADR si ocurre
alguna de estas condiciones con planes y telemetría conservados:

- p95 de una ruta común supera 300 ms en dos ejecuciones objetivo después de
  revisar índices y estadísticas;
- autovacuum, creación de índices o backup impiden el SLO/RTO;
- el conjunto supera 50 millones de facturas y el working set de índices causa
  I/O sostenido demostrado;
- una organización supera un millón de facturas activas y el perfil sesgado
  incumple su presupuesto;
- una región necesita aislamiento físico o ciclo de despliegue propio.

Si se activa un umbral, se comparan primero particionado temporal,
particionado por región y proyecciones de lectura. El núcleo de pagos y saldos
no se extrae sin un plan de consistencia, migración y reversión.

## Consecuencias

- La decisión de conservar el monolito modular se apoya en volumen objetivo
  medido, no en intuición.
- El perfil completo requiere runner con al menos 20 GB libres y ventana larga.
- La evidencia es local y con caché caliente; no demuestra red regional,
  multi-zona, RTO ni SLO productivo.
- La carga masiva debe optimizarse separadamente si se convierte en un flujo de
  importación real; no se desactivan constraints del producto para acelerar CI.
