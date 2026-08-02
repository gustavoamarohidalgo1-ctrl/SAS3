# ADR 0011: API de lectura versionada y presupuesto HTTP

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

Los benchmarks SQL demostraban planes e índices, pero no incluían espera por
pool, transacción de sesión, RLS, serialización JSON ni transporte HTTP. Tampoco
existía una frontera documentada para integradores; exponer PostgREST
directamente habría acoplado consumidores a tablas y cursores internos.

## Decisión

`read-api-v1` es una Edge Function autenticada que expone cuatro recursos de
solo lectura: resumen de cartera, resumen de riesgo, facturas y clientes. La
organización se deriva de la credencial autenticada y nunca de un parámetro. La
ruta JWT delega en los RPCs autoritativos; la ruta para integradores sigue el
control descrito en ADR 0012. Ambas usan un sobre versionado y cursores opacos.

El contrato fuente es OpenAPI 3.1 y posee un gate que exige autenticación,
recursos/200, cursor compartido y ausencia de parámetros de organización.
Los cambios incompatibles requieren otra versión.

Un harness local levanta la misma forma HTTP sobre PostgreSQL:

- pool máximo configurable, 20 por defecto;
- una transacción `READ ONLY` para JWT o una transacción acotada para consumir
  la cuota de una API key;
- rol autenticado/claim local para JWT y función privilegiada fija para API key;
- `statement_timeout` de 250 ms;
- sobre, versión, cursor y cabeceras iguales a la Edge Function.

El generador mezcla seis rutas, calienta conexiones, valida cada respuesta y
mide promedio, p50, p95, p99, máximo, throughput y errores. CI exige cero
errores, p95 menor o igual a 300 ms y p99 menor o igual a 600 ms.

## Consecuencias

- Los integradores dependen de recursos, no de tablas o nombres de columnas.
- La API puede cambiar de Supabase a otro adaptador sin alterar el contrato v1.
- El test normal usa 20 solicitudes concurrentes; el semanal sesgado usa 40.
- Con 10,000 clientes y 100,000 facturas, 40 concurrentes obtuvo p95
  203.58 ms y p99 232.63 ms. A 80 concurrentes el p95 fue 305.58 ms: ese punto
  excede el SLO local y define una señal de capacidad, no una razón automática
  para crear microservicios.
- El harness conserva una comprobación JWT con token fijo y ejecuta la carga
  principal con una API key real, incluyendo scopes y contador PostgreSQL. No
  mide verificación criptográfica JWT, cold starts, red regional, TLS, gateway
  de Supabase ni límites reales de conexiones.
- El SLO de producción solo se afirma con telemetría desplegada y pruebas desde
  las cinco regiones objetivo.
