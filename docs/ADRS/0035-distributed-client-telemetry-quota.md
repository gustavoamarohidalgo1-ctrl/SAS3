# ADR 0035: cuota distribuida de telemetría cliente

## Estado

Aceptado — 2026-07-27.

## Contexto

La cuota en memoria de `ingest-client-telemetry` limita ráfagas dentro de una
instancia, pero cada réplica mantiene una ventana independiente. Al escalar
horizontalmente, una misma identidad podría superar 20 eventos por minuto y
trasladar ruido o abuso hacia el plano de logs.

El navegador no debe recibir una credencial privilegiada ni elegir la clave de
cuota. La función tampoco debe incorporar `SUPABASE_SERVICE_ROLE_KEY`.

## Decisión

Se aplican dos barreras:

1. cada instancia conserva el limitador local acotado, cuya clave es un SHA-256
   efímero del bearer;
2. después de revalidar el JWT, la misma sesión invoca
   `consume_client_telemetry_quota()`.

El RPC deriva la identidad exclusivamente de `auth.uid()`. Un `UPSERT` atómico
sobre `private.client_telemetry_rate_limits` comparte la decisión entre
instancias. La tabla conserva una sola fila por actor, reemplaza la ventana al
cambiar de minuto y satura el contador en 21; por tanto, su tamaño depende del
número de usuarios y no del número de eventos.

`anon` no puede ejecutar el RPC y `authenticated` no puede inspeccionar el
esquema privado. Si PostgreSQL no puede confirmar la cuota, la telemetría falla
cerrada sin bloquear las funciones financieras.

## Consecuencias

- Varias instancias, pestañas y tokens del mismo usuario comparten 20 eventos
  por minuto dentro de su proyecto regional.
- Cada evento que supera la barrera local requiere una operación SQL pequeña y
  serializada únicamente por actor.
- La función Edge continúa sin usar `service_role` y los logs no incorporan
  usuario, organización, bearer ni contenido del error.
- El borrado de un usuario elimina su única fila mediante la clave foránea.
- El gate concurrente abre 50 conexiones y exige exactamente 20 aceptaciones,
  30 rechazos, una fila y un contador saturado.
