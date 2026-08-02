# ADR 0009: lecturas acotadas y resumen financiero autoritativo

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El runtime Supabase descargaba todas las facturas, pagos, promesas y
evaluaciones al abrir el workspace. El costo de una solicitud crecía con toda
la historia de la empresa y los indicadores se calculaban en React. Ese diseño
no puede sostener 10 millones de facturas anuales ni demostrar latencia
predecible.

## Decisión

`portfolio_summary()` calcula en PostgreSQL los indicadores exactos para la
organización autenticada. La función `security definer` obtiene la organización
desde la sesión y todas sus consultas vuelven a filtrar explícitamente por esa
clave.

El navegador recibe una ventana inicial máxima de 500 facturas abiertas, 100
pagadas recientes, 200 pagos, 200 promesas activas y 100 evaluaciones. La vista
de cartera usa adicionalmente `search_invoice_page`: filtros y búsqueda se
resuelven dentro de PostgreSQL, cada respuesta contiene 50 filas (máximo 100) y
la navegación usa cursor `(due_at, id)` en lugar de `OFFSET`. El RPC devuelve
solo los clientes necesarios para esa página.

El contrato no exige un conteo total en producción: calcularlo en cada cambio
de filtro convertiría la navegación en una operación lineal para empresas muy
grandes. La UI muestra posición y disponibilidad de la página siguiente; el
runtime local puede incluir el total cuando ya posee el conjunto completo.

La interfaz distingue la página del resumen completo. Índices parciales cubren
las rutas de cartera abierta, página estable, pagos recientes, agregación y
promesas activas. Índices trigram permiten evolucionar la búsqueda textual sin
cambiar el contrato.

Las mutaciones continúan usando comandos autoritativos; ninguna decisión
financiera depende de que un registro esté presente en la ventana del
navegador.

## Consecuencias

- El tamaño de la respuesta inicial queda acotado.
- Los indicadores conservan exactitud aunque la historia exceda la ventana.
- La búsqueda y paginación de facturas son autoritativas y no dependen de la
  ventana inicial.
- Clientes, mensajería y analítica aún necesitan contratos paginados propios
  antes de admitir organizaciones con directorios masivos.
- El benchmark SQL mide ejecución de base de datos, no red, API ni renderizado.
- Una caché o proyección solo se justificará si este resumen incumple el SLO con
  volumen objetivo; no se introduce consistencia eventual anticipadamente.
