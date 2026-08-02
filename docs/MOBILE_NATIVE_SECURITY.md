# Seguridad nativa móvil

La base Apple de CobraClaro vive en `mobile/apple` como un paquete Swift sin
dependencias externas. No es todavía una aplicación distribuible: proporciona
los adaptadores de seguridad que el shell iOS debe componer con sesión, red y
UI.

Android incluye ahora una pantalla operativa inicial con resumen de cartera,
foco diario y una acción local preparada para sincronización. Esto elimina el
shell vacío y permite validar identidad visual y jerarquía sin debilitar el
almacenamiento cifrado.

La experiencia continúa deliberadamente acotada: no se considera un cliente
móvil productivo hasta conectar autenticación, API de comandos, sincronización
observable, resolución de conflictos y pruebas de interfaz. Los adaptadores de
cifrado y cola no convierten por sí solos el proyecto nativo en un producto
terminado.

## Componentes implementados

`AESGCMOfflineCipher` usa AES-256-GCM de CryptoKit. El contexto autenticado debe
ser exactamente el producido por el SDK:

```text
cobraclaro.offline-command.v1:<longitud>:<partición>:<clave-idempotente>
```

La llave se crea una vez y se conserva mediante
`AppleKeychainKeyMaterialStore` con estas propiedades:

- solo este dispositivo (`ThisDeviceOnly`);
- disponible después del primer desbloqueo para sincronización en background;
- no sincronizable por iCloud;
- inserción `add-if-absent` para resolver carreras de inicialización.

`AtomicSQLiteRecordStore` persiste únicamente blobs cifrados en SQLite WAL con
`synchronous=FULL`. La clave primaria `(partition_key, record_key)` hace
atómica la deduplicación. Dos conexiones ven el mismo estado y ninguna
operación acepta identificadores con espacios, correos u otros caracteres
fuera del contrato opaco.

La exclusión de flush usa leases por partición. Cada sucesor incrementa
`fencing_token`; un propietario vencido no puede renovar ni liberar el lease
actual. El bridge del shell debe renovar el lease durante un flush y cancelar
la operación si pierde ownership.

## Gate reproducible

En macOS:

```bash
npm run test:mobile:apple
npm run test:mobile:android
```

El ejecutable de verificación compila el mismo paquete de producción y prueba
AES-GCM, ausencia de texto claro, autenticación de contexto, bit-flips,
inserción concurrente, visibilidad entre handles, aislamiento, reemplazo,
leases, expiración y fencing.

CI ejecuta este gate en `macos-latest`; el job tiene únicamente permiso de
lectura del repositorio. El Keychain real se compila pero no se modifica en CI:
las pruebas criptográficas usan el mismo cipher con un key store efímero. La
certificación de Keychain y protección de archivos en dispositivo físico sigue
siendo requisito previo para distribuir el binario.

## Frontera Android

La base Android usa Android Keystore con AES-GCM, vincula el cifrado a la
cuenta mediante AAD, deshabilita respaldo y tráfico claro, y conserva una cola
SQLite transaccional particionada por cuenta y región. La cola usa leases,
generaciones monótonas y fencing de sesión: sólo el propietario vigente puede
confirmar o reprogramar y una sesión nueva depura comandos obsoletos. La
migración v1→v2 conserva los comandos existentes. El gate rápido verifica las
invariantes de fuente y el job Android de CI compila, ejecuta lint y corre
pruebas instrumentadas en un dispositivo administrado. La certificación final
en hardware físico sigue siendo requisito previo para distribución.
