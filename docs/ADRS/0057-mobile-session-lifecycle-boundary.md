# ADR 0057 — Frontera de ciclo de vida para sesiones móviles

## Estado

Aceptado.

## Contexto

La cola offline ya aislaba datos por `partitionKey` y admitía cancelación, pero
cada aplicación tenía que coordinar login, cambio de cuenta y logout. Olvidar
abortar un flush podía mantener tráfico de la sesión anterior; conservar una
referencia a la cola podía exponer comandos de otra partición.

## Decisión

El SDK exporta `MobileSessionController`. La aplicación activa una sesión con
una partición opaca y la región fija del binario/deployment. El controlador:

- rechaza una sesión de otra región;
- crea una cola únicamente para la partición activa;
- hace inaccesible la cola anterior al cambiar de cuenta;
- aborta todos los flush en curso al cambiar o cerrar sesión;
- no elimina comandos pendientes durante logout;
- no recibe, almacena ni deriva access tokens o IDs de organización.

El token continúa siendo propiedad del `getAccessToken` inyectado. El store
continúa siendo un puerto que la aplicación nativa implementa sobre
Keychain/Keystore y una base cifrada.

## Consecuencias

- Logout y cambio de cuenta tienen semántica común y comprobable.
- Una solicitud abortada conserva el comando y su clave idempotente.
- React Native, Flutter mediante bridge u otra UI pueden compartir el kernel
  sin adoptar React, Supabase o un almacenamiento concreto.
- La partición no se destruye automáticamente; purgar trabajo pendiente exige
  consentimiento o política auditada.
- El controlador no convierte la PWA en aplicación nativa. Aún faltan shell,
  navegación, notificaciones, biometría y adaptadores de almacenamiento de cada
  plataforma.
