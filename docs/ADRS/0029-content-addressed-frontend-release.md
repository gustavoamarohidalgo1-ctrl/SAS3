# ADR 0029: release frontend direccionada por contenido

## Estado

Aceptado — 2026-07-27.

## Contexto

El frontend produce numerosos chunks con hash. Publicar solo parte de ellos,
mezclar dos builds o alterar un archivo después del build puede romper rutas
lazy incluso si `index.html` responde correctamente.

## Decisión

Cada `npm run build` genera:

- `release-manifest.json`, con release ID, ruta, bytes, SHA-256 y política de
  caché de cada archivo;
- `release-manifest.sha256`, cuyo digest se conserva como evidencia de CI.

`test:release-artifact` exige coincidencia exacta entre el inventario y `dist`,
recalcula tamaños y hashes, valida los archivos del shell, verifica los 12
entrypoints dinámicos y comprueba la política de caché. Las pruebas negativas
alteran tanto un chunk como el manifiesto y deben ser rechazadas.

El manifiesto y su sidecar no sustituyen una firma. El orquestador compara el
digest desplegado con la evidencia confiable de CI; una futura cadena SLSA o
firma OIDC puede elevar esa procedencia.

## Consecuencias

- Una release se promociona como unidad completa aunque sus módulos se
  descarguen por separado.
- El HTML no se publica hasta que todos los artefactos declarados estén
  disponibles y verificados.
- El rollback utiliza el manifiesto completo de la versión anterior.
- Los assets con hash son inmutables; shell, manifiestos y service worker deben
  revalidarse.
