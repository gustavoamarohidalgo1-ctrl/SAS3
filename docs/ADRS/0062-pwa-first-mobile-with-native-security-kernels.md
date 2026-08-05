# ADR 0062 — Estrategia móvil: PWA-first con kernels nativos de seguridad

## Estado

Propuesto — 2026-08-02 (pendiente de decisión del equipo).

## Contexto

No existe una aplicación móvil completa. `mobile/apple` (Swift) y
`mobile/android` (Kotlin) implementan únicamente los puertos de seguridad del
SDK: `AtomicEncryptedRecordStore` (SQLite/atómico), `OfflineCommandCipher`
(Keychain/Keystore) y el coordinador de lease de flush. Mientras tanto, la web
ya es una PWA con service worker allowlisted (ADR 0033), cola offline cifrada
y `command-api-v1` como frontera de escritura, por lo que cubre el caso de uso
móvil del piloto sin distribuir binarios nativos.

## Decisión

La PWA es el cliente móvil del piloto. Los kernels nativos de seguridad se
mantienen como implementaciones de referencia certificadas por el kit de
conformidad del SDK (`sdk/conformance.ts`), sin una aplicación nativa completa
encima. El desarrollo de la app nativa queda diferido hasta que el piloto
valide demanda real de capacidades que la PWA no pueda cubrir (notificaciones
push nativas, integraciones de sistema, distribución en tiendas).

## Consecuencias

- el piloto tiene un solo cliente que operar, auditar y publicar;
- los adaptadores nativos no se degradan: su certificación de conformidad
  sigue siendo gate de CI y evidencia de que los puertos son implementables;
- una futura app nativa parte de kernels ya certificados y del mismo
  `command-api-v1`, sin rediseñar la frontera de comandos;
- se acepta la limitación de la PWA en push y segundo plano como riesgo del
  piloto, a revisar con la evidencia de uso.

## Verificación

- El kit de conformidad del SDK (`sdk/conformance.ts`) se ejecuta en CI contra
  los handles de `mobile/apple` y `mobile/android`; una regresión falla el
  build.
- Las pruebas nativas existentes (`mobile/apple/Tests`,
  `mobile/android/src/androidTest`) siguen verdes en cada release.
