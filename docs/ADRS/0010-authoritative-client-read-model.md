# ADR 0010: directorio de clientes y riesgo autoritativos

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El workspace descargaba todos los clientes y React calculaba deuda, crédito
libre y riesgo usando solamente las facturas presentes en la ventana inicial.
Al crecer la cartera, un cliente podía parecer saludable porque sus documentos
no estaban cargados. Limitar la consulta sin resolver las referencias también
habría roto pagos, importación tributaria y creación de facturas.

## Decisión

`search_client_page` devuelve un directorio por cursor
`(lower(legal_name), id)`, con 24 filas por defecto y máximo 100. Para cada fila
PostgreSQL agrega todas sus facturas abiertas y calcula deuda, crédito libre,
cantidad vencida, atraso máximo y riesgo explicable.

`workspace_client_window` reemplaza la descarga completa inicial. Incluye los
primeros 100 clientes y añade, sin duplicar, todos los referenciados por la
ventana de facturas o por documentos tributarios pendientes. Ambos RPCs
resuelven la organización desde la sesión y vuelven a filtrar explícitamente
por ella.

`client_risk_summary` calcula conteos globales saludables, en atención y
críticos para analítica. La creación de facturas busca clientes en el servidor.
`record_credit_evaluation` devuelve al navegador la decisión, riesgo, crédito
disponible y explicación recalculados por PostgreSQL; la UI no presenta su
estimación local como resultado final.

Los mapeos de contratos Supabase viven en
`SupabaseReadModelMappers.ts`, separados de la coordinación de consultas.

## Consecuencias

- La respuesta inicial queda acotada sin perder clientes necesarios para las
  acciones visibles.
- Las tarjetas y analítica no dependen de una muestra de facturas.
- El cursor evita el costo creciente de `OFFSET`.
- El selector de nueva factura puede encontrar clientes fuera de la ventana.
- Los selectores de demostración en dashboard, mensajería y portal continúan
  usando la ventana inicial; sus flujos productivos futuros deberán adoptar
  búsqueda específica o recursos identificados por sesión.
- Riesgo es una proyección de lectura explicable; las decisiones financieras
  siguen confirmándose transaccionalmente en el RPC de crédito.
