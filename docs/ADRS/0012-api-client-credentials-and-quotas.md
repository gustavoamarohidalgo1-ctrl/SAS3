# ADR 0012: credenciales de integrador y cuotas atómicas

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

Un JWT humano es adecuado para la aplicación web, pero no para procesos
contables, bancos o integradores que trabajan sin una sesión interactiva. Dar
acceso directo a PostgREST, compartir usuarios humanos o aceptar
`organizationId` trasladaría el aislamiento al consumidor y ampliaría el radio
de una filtración.

También se necesita limitar abuso sin depender de contadores en memoria: una
Edge Function puede tener múltiples instancias y reiniciarse en cualquier
momento.

## Decisión

La API v1 acepta dos credenciales en `Authorization: Bearer`:

- JWT de Supabase para usuarios interactivos;
- API key `cc_live_<prefix>_<secret>` para integradores.

La clave completa se entrega una sola vez. PostgreSQL conserva únicamente
SHA-256 en `private.api_client_secrets`; el catálogo público contiene metadatos,
scopes, cuota, expiración y estado de revocación. Solo `owner` y `admin` pueden
crear, rotar o revocar claves, y cada transición produce auditoría inmutable y
Outbox sin incluir secretos.

La Edge Function calcula el hash y llama, con `service_role`, a dos funciones
`SECURITY DEFINER` de propósito fijo:

1. valida hash, expiración, revocación, actor y organización;
2. traduce el recurso a un scope fijo;
3. `authorize_read_api_request` consume atómicamente una cuota por minuto en 32
   franjas bloqueables y confirma la transacción;
4. `execute_authorized_read_api_request` vuelve a comprobar revocación/scope,
   establece el actor y reutiliza el mismo read model autoritativo que el JWT.

La separación libera el bloqueo de cuota antes de ejecutar agregaciones
financieras. Entre ambos pasos puede ocurrir una revocación; por eso la segunda
función vuelve a autorizar antes de leer.

No recibe un identificador de organización y no construye SQL dinámico. El
contador vive en `private.api_request_buckets`; el worker diario elimina
buckets mayores a dos horas.

`read-api-v1` desactiva la validación JWT del gateway porque debe aceptar API
keys, pero implementa autenticación obligatoria dentro de la función. Una
fitness function verifica que esa excepción de despliegue y la validación
interna permanezcan juntas.

## Consecuencias

- Una clave comprometida puede revocarse o rotarse sin afectar usuarios.
- Los scopes aplican mínimo privilegio por recurso.
- La cuota es correcta entre instancias concurrentes y sobrevive reinicios.
- Las 32 franjas conservan una capacidad total exacta y evitan que todas las
  solicitudes compitan por una sola fila.
- Rotar una clave no reinicia su cuota, porque el contador pertenece al cliente
  lógico y no al secreto.
- Cada solicitud por API key agrega una escritura pequeña al bucket del minuto.
  Antes de particionar o extraer un servicio se medirá contención real.
- `service_role` solo aparece en la rama de API key y nunca llega al navegador.
- SHA-256 es apropiado para claves aleatorias de 256 bits; no se usa para
  contraseñas elegidas por personas.

OAuth con consentimiento, delegación o acceso de terceros a múltiples
organizaciones se evaluará como mecanismo adicional; no se simula con estas
claves.

## Evidencia de capacidad

El diseño inicial con una sola fila por cliente/minuto serializó la carga: con
100,000 facturas y 40 solicitudes concurrentes produjo 354 errores y p95 de
436.71 ms. Dividir el contador sin liberar sus locks hasta terminar la lectura
redujo el problema, pero todavía obtuvo tres errores y p95 de 324.06 ms.

La decisión final usa 32 franjas y confirma autorización/cuota antes de abrir la
lectura. En la validación del esquema definitivo, 800 solicitudes terminaron
con cero errores, 352.64 solicitudes/s, p95 de 227.35 ms y p99 de 260.02 ms.
Una prueba adicional
lanza 20 solicitudes simultáneas contra una cuota de 10 y exige exactamente 10
respuestas exitosas y 10 respuestas `429`.
