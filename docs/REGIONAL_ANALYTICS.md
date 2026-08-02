# Analítica regional con privacidad

## Alcance

`regional_portfolio_analytics` ofrece tendencias internas por mes, país y
moneda sin publicar filas ni identificadores de organizaciones, clientes,
facturas o usuarios. El modelo no alimenta las decisiones financieras del
producto y permanece separado del panel operativo de cada empresa.

La política `regional-k20-v1` aplica conjuntamente:

- meses cerrados con al menos siete días de gracia;
- cohortes de al menos 20 organizaciones con actividad;
- supresión si una organización supera 20% del importe de la cohorte;
- cantidad de organizaciones redondeada hacia abajo en bloques de cinco;
- facturas y vencimientos redondeados en bloques de cien;
- importes PEN, COP, USD y MXN redondeados en bloques de 10,000;
- importes CLP redondeados en bloques de 1,000,000;
- tasas derivadas únicamente de importes ya redondeados;
- separación estricta por país y moneda;
- publicación privada, inmutable e idempotente.

El digest exacto de la fuente permanece en `private.regional_analytics_runs` y
solo sirve para trazabilidad. No forma parte del contrato de lectura.

## Publicación

El worker `process-regional-analytics` ejecuta, a partir del día ocho:

```sql
select public.refresh_regional_portfolio_analytics(date '2026-06-01');
```

Una reejecución devuelve `duplicate=true` y nunca recalcula el mes. Esto evita
ataques de diferencia agregando o retirando una organización después de la
primera publicación. Un cambio de política requiere una nueva versión, una
decisión arquitectónica y aplicación prospectiva; no puede republicar ni
sobrescribir meses anteriores.

La lectura operativa usa un rango mensual acotado:

```sql
select *
from public.regional_portfolio_analytics(
  date '2026-01-01',
  date '2026-06-01'
);
```

Solo `service_role` puede publicar, leer o purgar. Las tablas viven en el
esquema `private`, sus triggers impiden modificaciones y la retención elimina
ejecuciones completas después de siete años.

## Límite de la garantía

La supresión, el control de dominancia y el redondeo reducen el riesgo de
reidentificación, pero no constituyen privacidad diferencial. Esta versión es
apta para analítica operativa interna con acceso restringido, no para vender o
publicar benchmarks externos. Antes de cualquier exposición pública se requiere
una evaluación de impacto, presupuesto formal de privacidad, ruido calibrado y
protección contra consultas por diferencia.
