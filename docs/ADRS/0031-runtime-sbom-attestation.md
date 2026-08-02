# ADR 0031: SBOM del runtime enlazado a la release

## Estado

Aceptado — 2026-07-27.

## Contexto

La procedencia SLSA demuestra qué workflow produjo el manifiesto, pero no
enumera las bibliotecas incluidas. Además, Vite, TypeScript y el plugin de React
estaban declarados como dependencias productivas aunque solo construyen el
frontend.

## Decisión

- Vite, TypeScript y `@vitejs/plugin-react` pasan a `devDependencies`.
- Cada build ejecuta `npm sbom --omit dev --package-lock-only`.
- El resultado se normaliza como CycloneDX 1.5 en
  `dist/cobraclaro.cdx.json`, con serial UUID derivado de release y lockfile.
- El gate exige React, React DOM, Lucide y Supabase; rechaza toolchain,
  referencias rotas, rutas locales y material sensible.
- El SBOM forma parte del manifiesto SHA-256.
- `actions/attest@v4` genera una segunda atestación que vincula ese SBOM al
  mismo `release-manifest.json`.

## Consecuencias

- Una release identifica código, procedencia y dependencias runtime.
- El SBOM puede alimentar gestión de vulnerabilidades y licencias sin escanear
  el navegador en producción.
- Las herramientas de build no inflan el inventario productivo.
- La atestación real depende de ejecutar el workflow en GitHub; el SBOM local
  solo demuestra estructura y contenido.
