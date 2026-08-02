# ADR 0032: política ejecutable de dependencias runtime

## Estado

Aceptado — 2026-07-27.

## Contexto

Un SBOM puede enumerar una dependencia problemática sin impedir su
publicación. CobraClaro necesita detectar antes del release licencias no
revisadas, componentes sin hash y atribuciones faltantes.

## Decisión

`config/dependency-policy.json` establece:

- licencias runtime permitidas: 0BSD, Apache-2.0, BSD-2-Clause,
  BSD-3-Clause, ISC y MIT;
- hash SHA-512 obligatorio por componente;
- máximo 100 componentes runtime antes de revisión arquitectónica.

El build genera `THIRD_PARTY_NOTICES.txt` con nombre, versión, SPDX, PURL y
texto de licencia tomado del paquete instalado. El gate
`test:dependency-policy` rechaza licencias fuera de lista, expresiones
ambiguas, hashes ausentes, atribuciones incompletas, rutas locales o material
sensible.

El SBOM y los avisos forman parte del manifiesto content-addressed y, por
extensión, de la procedencia atestiguada.

## Consecuencias

- Una dependencia nueva no entra silenciosamente al runtime.
- Una licencia fuera de la lista requiere revisión y cambio explícito de
  política.
- El límite de componentes controla superficie de ataque y costo de
  mantenimiento; no es una afirmación de que menos paquetes sean seguros.
- La política técnica apoya, pero no reemplaza, una revisión legal cuando el
  modelo comercial o la licencia lo exijan.
