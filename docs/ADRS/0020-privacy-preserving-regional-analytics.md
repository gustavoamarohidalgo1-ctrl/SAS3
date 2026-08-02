# ADR 0020: analítica regional con supresión y redondeo

**Estado:** aceptado — 2026-07-27

## Contexto

La plataforma necesita comprender tendencias regionales sin convertir la
analítica en una vía lateral para inferir cartera, clientes o comportamiento de
una empresa. Agrupar por país no es suficiente cuando una cohorte es pequeña o
una organización domina el volumen.

## Decisión

- Publicar solamente meses cerrados y no recalculables.
- Separar cada país y moneda.
- Exigir al menos 20 organizaciones activas por cohorte.
- Suprimir cohortes donde una organización supere 20% del importe.
- Redondear conteos, importes y tasas antes de exponerlos.
- Mantener fuente, digest y tablas materializadas en el esquema privado.
- Conceder publicación y lectura solo a la identidad operativa.
- Conservar resultados inmutables durante siete años.

## Consecuencias

Algunas regiones nuevas no tendrán analítica hasta alcanzar una cohorte segura,
y los valores publicados serán aproximados deliberadamente. El mecanismo evita
presentar k-anonimato como privacidad diferencial: cualquier benchmark externo
requerirá un presupuesto de privacidad, ruido calibrado y una nueva revisión.
