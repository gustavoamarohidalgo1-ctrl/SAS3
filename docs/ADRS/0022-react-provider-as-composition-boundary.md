# ADR 0022: providers React como frontera de composición

**Estado:** aceptado — 2026-07-27

## Contexto

El provider Supabase administraba sesión, concurrencia de lecturas, estado,
autorización, construcción de comandos, importación e integraciones. Aunque las
reglas financieras ya vivían fuera de React, probar la coordinación productiva
seguía requiriendo razonar sobre un componente de más de 400 líneas.

## Decisión

- Mantener en el provider únicamente efectos, estado, identidad y refresco.
- Extraer la coordinación de comandos a
  `createSupabaseWorkspaceActions`.
- Depender de contratos de identidad, comandos y clientes API.
- Inyectar generación de identificadores, fecha y fecha regional.
- Probar las acciones con adaptadores falsos sin renderizar React.
- Ejecutar el refresco después del comando desde la frontera React.

## Consecuencias

El runtime Supabase puede cambiar de adaptador sin modificar los flujos de
aplicación. La factoría no es un nuevo dominio ni duplica las garantías del
servidor: coordina permisos y puertos, mientras PostgreSQL continúa siendo la
autoridad transaccional financiera.
