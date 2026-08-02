# ADR 0042 — Topología de despliegue por dominio y unidad

## Estado

Aceptado — 2026-07-27.

## Contexto

El monolito tenía límites de imports y un release frontend atómico, mientras
las Edge Functions podían desplegarse separadamente. No existía un inventario
ejecutable que relacionara dominios, contratos, equipos lógicos y unidades de
despliegue. Por ello, “despliegue independiente” podía convertirse en una
afirmación sin evidencia o incentivar la separación incorrecta del núcleo
financiero.

## Decisión

- `config/module-catalog.json` declara para cada dominio el equipo responsable,
  modelo de consistencia, estrategia de release, eventos propios y unidades.
- `deployment-topology.json` se genera en cada build y conserva SHA-256 de las
  fuentes de web, base de datos y cada Edge Function con sus dependencias
  compartidas.
- Web y base se marcan explícitamente como unidades atómicas. Las doce Edge
  Functions son unidades independientes.
- Cada evento versionado debe tener exactamente un dominio propietario.
- Cada Edge Function debe tener exactamente un equipo lógico responsable.
- La topología forma parte del manifiesto content-addressed del release; una
  modificación de fuente posterior invalida la verificación.

## Consecuencias

Los equipos pueden desplegar capacidades Edge sin atribuir independencia falsa
a facturas, pagos o crédito. Una extracción futura exige cambiar el catálogo,
la estrategia de consistencia y la unidad verificable dentro del mismo cambio.
La topología no reemplaza CODEOWNERS ni autorizaciones reales del repositorio;
aporta el contrato técnico que esas políticas deben aplicar.
