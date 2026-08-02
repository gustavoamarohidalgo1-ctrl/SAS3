# ADR 0047 — Cola offline de comandos particionada por sesión

## Estado

Aceptado — 2026-07-27.

## Contexto

Los clientes móviles deben registrar pagos, promesas, facturas y evaluaciones
cuando la red es inestable. Crear una nueva identidad al reintentar puede
duplicar una mutación financiera. Persistir una cola global en un dispositivo
compartido también puede exponer o ejecutar comandos de un usuario bajo la
sesión de otro.

## Decisión

El SDK ofrece una cola offline explícita y neutral al almacenamiento:

- cada comando recibe su clave idempotente antes de persistirse y la conserva;
- cada instancia exige una `partitionKey` opaca ligada a la sesión;
- el contrato del store lista, obtiene y elimina dentro de esa partición;
- el payload se reconstruye mediante allowlists y nunca acepta un selector de
  organización;
- autenticación y MFA pausan la cola sin consumir intentos;
- fallos temporales usan backoff exponencial acotado;
- rechazos definitivos se conservan para revisión y descarte explícito;
- un `flush` procesa secuencialmente;
- `insertIfAbsent` resuelve atómicamente carreras al encolar;
- `runExclusiveFlush` excluye sincronizaciones de la misma partición entre
  procesos, no solamente entre llamadas de una instancia.

El SDK no genera identidades, conserva tokens, selecciona almacenamiento ni
ejecuta tareas implícitas. El adaptador móvil productivo debe cifrar en reposo,
escribir atómicamente y coordinar múltiples procesos. Si implementa exclusión
mediante lease, debe renovarlo, aplicar fencing contra propietarios vencidos y
liberarlo en éxito o error.

## Consecuencias

Una reconexión no duplica operaciones financieras y un cambio de sesión no
mezcla colas. La aplicación conserva control sobre Keychain/Keystore y su
ciclo de vida. El contrato exige exclusión entre procesos; su cumplimiento
concreto depende del adaptador productivo y debe probarse en cada plataforma
antes de habilitar sincronización automática.
