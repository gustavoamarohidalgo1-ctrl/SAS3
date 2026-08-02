# SDK oficial para clientes web y móviles

`@cobraclaro/client-sdk` consume las APIs de lectura y comandos sin depender de
React, React Native, Supabase ni un mecanismo de almacenamiento.

## Composición

```ts
import { CobraClaroClient } from "@cobraclaro/client-sdk";

const client = new CobraClaroClient({
  functionsBaseUrl: "https://<project>.supabase.co/functions/v1",
  getAccessToken: () => secureSessionStore.currentAccessToken(),
});
```

La aplicación es propietaria de la sesión. El SDK solicita el token en cada
operación, no lo conserva y nunca recibe una clave `service_role`.

## Comandos y reintentos

La aplicación debe crear y persistir la identidad del comando antes del primer
intento:

```ts
const pending = {
  idempotencyKey: crypto.randomUUID(),
  input: {
    invoiceId,
    amount: 100,
    currency: "PEN" as const,
    method: "transfer" as const,
  },
};

await client.registerPayment(pending.input, {
  idempotencyKey: pending.idempotencyKey,
});
```

Si la red falla, se reintenta el mismo objeto `pending`. No debe generarse otra
clave para el mismo pago.

## Cola offline segura

El SDK incluye una cola explícita para clientes móviles. No inicia trabajos en
segundo plano ni elige almacenamiento por cuenta propia:

```ts
import { OfflineCommandQueue } from "@cobraclaro/client-sdk";

const queue = new OfflineCommandQueue({
  client,
  store: encryptedAtomicCommandStore,
  partitionKey: authenticatedSessionPartition,
});

await queue.enqueue({
  kind: "registerPayment",
  idempotencyKey: pending.idempotencyKey,
  input: pending.input,
});

const result = await queue.flush();
```

`partitionKey` debe ser un identificador opaco, estable durante la sesión y
derivado criptográficamente del proyecto y usuario autenticado. No debe ser un
correo, `organization_id` ni otro dato personal. Todas las operaciones del
store reciben implícitamente esta partición a través del comando o
explícitamente en sus métodos, por lo que una sesión no puede listar, ejecutar
ni descartar comandos de otra.

La aplicación productiva compone `EncryptedOfflineCommandStore` con dos puertos:
un backend binario `AtomicEncryptedRecordStore` y un `OfflineCommandCipher`.
El primero persiste únicamente ciphertext; el segundo conserva la llave en
Keychain/Keystore y cifra o descifra usando el contexto autenticado que entrega
el SDK. La llave nunca entra al SDK:

```ts
import {
  EncryptedOfflineCommandStore,
} from "@cobraclaro/client-sdk";

const encryptedAtomicCommandStore = new EncryptedOfflineCommandStore(
  nativeAtomicBinaryStore,
  nativeKeychainCipher,
);
```

El contexto liga criptográficamente cada ciphertext a su partición y clave
idempotente. Copiar un registro a otra cuenta o identidad hace fallar la
autenticación. Después de descifrar, el SDK exige el esquema exacto, vuelve a
comprobar ambas identidades y borra el buffer de texto claro antes de devolver
el comando. Un registro manipulado detiene el flush antes de cualquier llamada
HTTP.

`insertIfAbsent` debe ser atómico y `runExclusiveFlush` debe conservar
exclusión durante todo el callback, incluso entre la aplicación principal y
tareas en segundo plano. Un adaptador basado en lease debe renovarlo durante la
operación, aplicar fencing y liberarlo también ante excepciones.
`MemoryEncryptedRecordStore` y `MemoryOfflineCommandStore` sirven únicamente
para pruebas y prototipos; ninguno constituye almacenamiento móvil productivo.

Al cerrar sesión se debe destruir el token y bloquear la partición; solo se
elimina una cola pendiente mediante una decisión explícita del usuario o una
política auditada.

## Ciclo de vida móvil

`MobileSessionController` convierte esa regla en una frontera ejecutable:

```ts
import {
  MobileSessionController,
} from "@cobraclaro/client-sdk";

const mobileSession = new MobileSessionController({
  client,
  store: encryptedAtomicCommandStore,
  deploymentDataRegion: "south-america-west",
});

mobileSession.activate({
  partitionKey: opaquePartitionFromSecureVault,
  dataRegion: "south-america-west",
});

await mobileSession.enqueue(pendingCommand);
await mobileSession.flush();

// Aborta cualquier flush, pierde acceso a la partición y conserva su trabajo.
mobileSession.deactivate();
```

Activar otra cuenta aborta las solicitudes de la anterior y crea una cola
limitada a la nueva partición. Volver a la partición original recupera sus
comandos sin hacer visibles los de la otra cuenta. Una sesión de
`north-america` no puede activarse en un binario configurado para
`south-america-west`.

El controlador no almacena tokens. La aplicación debe invalidar primero su
sesión segura y llamar `deactivate()` desde el listener de Auth. La partición
debe ser un valor opaco generado por el adaptador seguro, nunca un correo o ID
de organización.

La cola:

- conserva la misma clave idempotente en cada intento;
- reintenta red y respuestas temporales con backoff acotado;
- se pausa en `awaiting_authentication` o `awaiting_mfa`;
- conserva rechazos definitivos como `terminal_failure` para revisión;
- procesa secuencialmente para preservar un orden determinista;
- devuelve `blockedBy: "concurrent_flush"` cuando otro proceso sincroniza la
  misma partición.

## Certificación del adaptador móvil

El subpath de conformidad no forma parte del bundle usado por la aplicación:

```ts
import {
  verifyOfflineCommandStoreConformance,
} from "@cobraclaro/client-sdk/conformance";

const report = await verifyOfflineCommandStoreConformance({
  primary: firstDatabaseHandle,
  secondary: backgroundWorkerDatabaseHandle,
  namespace: "certification-build-20260727",
});

if (report.status !== "passed") throw new Error(JSON.stringify(report.failures));
```

Los dos handles deben apuntar al mismo almacenamiento de prueba y el
`namespace` debe reservarse exclusivamente para esta ejecución, porque el kit
crea y elimina sus propios comandos. Sus siete pruebas verifican inserción
atómica, visibilidad compartida, aislamiento entre particiones, copias
defensivas, reemplazo, exclusión entre procesos y liberación tras errores.

El mismo kit puede ejecutar sus siete pruebas contra dos instancias de
`EncryptedOfflineCommandStore` que compartan backend y cipher. Esto certifica
composición, atomicidad y rechazo de registros manipulados, pero no la
implementación física nativa. La pipeline móvil debe acompañarlo con evidencia
de Keychain/Keystore, protección del dispositivo y una inspección que confirme
que ningún payload se almacena en texto claro.

La implementación Apple de referencia está compilada en `mobile/apple`: usa
CryptoKit, Keychain, SQLite WAL y leases con fencing. Su alcance y gate están
documentados en `docs/MOBILE_NATIVE_SECURITY.md`. Aún requiere el bridge del
shell iOS y pruebas en dispositivo físico. Android ya tiene compilación, lint y
pruebas instrumentadas en CI; su validación final en hardware físico permanece
pendiente.

## Errores

- `CobraClaroApiError`: la API respondió; incluye `status`, `code`,
  `requestId` y `retriable`.
- `CobraClaroNetworkError`: no hubo respuesta o la solicitud fue cancelada.
- `CobraClaroProtocolError`: la respuesta no cumple el sobre versionado.
- `EncryptedOfflineStoreError`: falló la autenticación criptográfica o el
  registro descifrado no cumple el contrato estricto.

`retriable=true` solo señala un fallo temporal. La cola cliente decide cuándo
reintentar y conserva siempre la misma clave idempotente.

## Artefacto

Cada release contiene:

- `sdk/cobraclaro-client.js`;
- `sdk/cobraclaro-conformance.js`;
- `sdk/client.d.ts`;
- `sdk/conformance.d.ts`;
- `sdk/encrypted-offline-store.d.ts`;
- `sdk/index.d.ts`;
- `sdk/mobile-session.d.ts`;
- `sdk/offline-queue.d.ts`;
- source maps;
- `sdk/package.json`;
- `sdk/README.md`.

El gate exige cero dependencias runtime, tamaño menor de 30 KiB y ausencia de
acoplamiento a React, Supabase o almacenamiento del dispositivo.
