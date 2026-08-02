# ADR 0058 — Store offline móvil cifrado y autenticado

## Estado

Aceptado — 2026-07-27.

## Contexto

La cola móvil ya aislaba comandos mediante una partición opaca y exigía
operaciones atómicas, pero el contrato permitía que un adaptador devolviera
objetos persistidos sin demostrar cifrado ni validar nuevamente su estructura.
Un registro copiado, manipulado o deserializado de forma permisiva podía llegar
al ejecutor.

## Decisión

El SDK expone `EncryptedOfflineCommandStore`, compuesto por:

- `AtomicEncryptedRecordStore`, backend de registros binarios con inserción
  atómica y exclusión de flush;
- `OfflineCommandCipher`, puerto cuyo adaptador nativo mantiene la llave en
  Keychain/Keystore y recibe texto claro más contexto autenticado.

El contexto incluye versión de contrato, partición y clave idempotente. Todo
registro recuperado debe autenticar ese contexto y superar un parser estricto
que rechaza campos desconocidos, tipos inválidos e identidades divergentes
antes de ser ejecutado. El buffer descifrado se sobrescribe después del parseo.

El SDK no selecciona algoritmo, no genera ni persiste llaves y no contiene una
implementación criptográfica productiva. Esa autoridad pertenece al shell
nativo y puede sustituirse sin cambiar la cola.

## Consecuencias

- mover ciphertext entre sesiones o comandos deja de ser válido;
- un payload manipulado falla cerrado antes de iniciar HTTP;
- la cola conserva idempotencia, aislamiento y exclusión entre procesos;
- cada aplicación nativa debe aportar y certificar sus adaptadores de base de
  datos y Keychain/Keystore;
- `MemoryEncryptedRecordStore` es solo una referencia de contrato, no una base
  cifrada productiva.

## Verificación

Las pruebas del SDK inspeccionan ausencia de texto claro en el backend, cambio
de partición, alteración de bits, campos inyectados y el kit completo de
conformidad ejecutado entre dos handles cifrados.
