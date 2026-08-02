# ADR 0059 — Adaptadores de seguridad nativos Apple

## Estado

Aceptado — 2026-07-27.

## Contexto

El SDK 0.6.0 definió puertos para cifrado y almacenamiento binario, pero todavía
no existía una implementación nativa compilada. Una política que solo menciona
Keychain, AES-GCM y SQLite no demuestra que esos componentes puedan componerse
ni que preserven atomicidad entre procesos.

## Decisión

Se incorpora un paquete Swift independiente bajo `mobile/apple`:

- CryptoKit implementa AES-256-GCM con el contexto versionado como AAD;
- Keychain conserva 32 bytes no sincronizables y ligados al dispositivo;
- SQLite WAL persiste ciphertext con inserción `OR IGNORE`;
- leases transaccionales por partición usan expiración y fencing monotónico;
- un ejecutable sin dobles de SQLite certifica dos conexiones físicas sobre el
  mismo archivo.

La API móvil permanece separada del dominio financiero y de Supabase. El
paquete solo conoce bytes, identidades opacas, cifrado y coordinación local.

## Consecuencias

- iOS tiene una base de seguridad compilable y reemplazable;
- la topología de release la registra como unidad independiente con digest de
  todos sus fuentes, excluyendo únicamente artefactos locales de SwiftPM;
- mover ciphertext entre contextos o alterar un bit falla autenticación;
- una tarea vencida no puede actuar con un lease obsoleto;
- el shell debe aportar sesión, bridge, renovación periódica y UI;
- Android dispone de una base Keystore/SQLite y un gate de invariantes de
  fuente; el toolchain SDK y las pruebas instrumentadas siguen siendo
  obligatorios antes de certificar el binario.

## Verificación

`npm run test:mobile:apple` ejecuta veinte comprobaciones. CI lo repite en un
runner macOS aislado y sin permisos de escritura sobre el repositorio.
