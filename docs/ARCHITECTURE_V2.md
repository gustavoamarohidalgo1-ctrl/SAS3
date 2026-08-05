# Arquitectura objetivo

> **Estado**: decisión de capas vigente. Define la dirección de dependencias,
> la persistencia dual (local/Supabase) y la modularización de interfaz que
> rigen hoy. El documento vivo canónico del estado general es
> [ARCHITECTURE.md](ARCHITECTURE.md).

Esta estructura prepara CobraClaro para crecer desde un piloto local hasta una
plataforma regional sin acoplar el producto a un proveedor específico.

## Capas

```text
src/
  app/                  Router, navegación y composición global
  application/          Casos de uso, providers y estado de sesión
  domain/               Reglas financieras, entidades y contratos
  features/             Pantallas y componentes agrupados por capacidad
  infrastructure/       Supabase, persistencia local y proveedores externos
  services/             Transformadores de entrada local, como CSV
  shared/               Formato y componentes reutilizables sin negocio
```

## Dirección de dependencias

```text
UI / features
      ↓
application
      ↓
domain contracts ← infrastructure adapters
```

El dominio no importa React, Supabase ni `localStorage`. La aplicación conoce
contratos; la infraestructura los implementa.

Los modelos financieros canónicos viven en `domain/models.ts`. Los tipos de
interfaz tienen propietario separado: por ejemplo, `ViewName` vive en
`app/view.ts`. No existe un catálogo raíz `types.ts` que mezcle ambos mundos.

## Navegación

`app/navigation.tsx` es la única fuente para rutas, etiquetas, títulos e iconos.
Las URL son compartibles y sobreviven una recarga:

- `/resumen`
- `/cartera`
- `/clientes`
- `/operacion`
- `/meta-2031`

Agregar una capacidad ya no exige modificar listas y títulos en varios lugares.

## Persistencia

Existen dos runtimes deliberadamente separados:

- Local: `LocalStorageRepository` y casos de uso puros para el piloto.
- Supabase: `SupabaseIdentityGateway`, `SupabaseCobraClaroGateway` y
  `SupabaseWorkspaceCommandGateway`.

`createCobraClaroRuntime` selecciona Supabase únicamente cuando URL y anon key
están configuradas. En ese modo, Supabase Auth entrega la identidad, las
lecturas protegidas por RLS reemplazan el snapshot local y todas las mutaciones
se ejecutan mediante RPCs de servidor.

El modo local conserva idempotencia y eventos en su snapshot. El modo productivo
usa `create_invoice`, `register_payment`, `register_payment_promise`,
`record_credit_evaluation`, `import_invoices`, `review_tax_document` y
`review_bank_movement`; cada RPC verifica actor,
organización y rol, deduplica la solicitud y escribe auditoría y Outbox dentro
de la misma transacción.

`SupabaseCobraClaroProvider` conserva únicamente sesión, carga concurrente,
estado React y refresco. `createSupabaseWorkspaceActions` coordina permisos y
puertos de comandos fuera de React, con reloj e identificadores inyectados.
Sus pruebas usan adaptadores falsos, por lo que cambiar Supabase no obliga a
montar componentes para verificar facturación, pagos o integraciones.

Las capacidades de interfaz no consumen directamente el contrato completo del
workspace. `CobraClaroCapabilities` proyecta para cada pantalla únicamente las
lecturas y comandos que necesita; solo `WorkspaceApp`, como composition root,
puede acceder al store integral. Esta frontera es comprobable por TypeScript y
permite migrar posteriormente a selectores de contexto sin cambiar las
pantallas.

El puerto de escritura se presenta al composition root como
`WorkspaceCommandGateway`, pero sus consumidores dependen de interfaces
segregadas por capacidad: facturación, pagos, cobranza, crédito, tributación,
banca, clientes, equipo, mensajería, portal y privacidad. Agregar un comando de
privacidad no obliga a modificar un doble de pruebas financieras.

El runtime local aplica la misma frontera. `localWorkspaceState` contiene
semilla y migración compatible de snapshots; `createLocalWorkspaceActions`
coordina los mismos casos de uso con reloj e IDs inyectados. El provider local
solo persiste estado, sesión y read models de demostración. Así, `localStorage`
es un adaptador de piloto y no una segunda implementación del dominio.

## Modularización de interfaz

`features/workspace/WorkspaceApp.tsx` es ahora una raíz de composición: resuelve
la ruta, conecta acciones y abre modales, pero no define vistas. Panel, cartera,
facturación, clientes, mensajes y configuración viven en módulos de capacidad.
Una fitness function limita la raíz a 300 líneas e impide reintroducir allí las
vistas extraídas.

No existe un contenedor genérico de “funciones avanzadas”. Operaciones, portal,
automatización y analítica tienen carpetas propias. El dashboard conserva una
vista de composición y componentes internos acotados; creación de factura,
pago, promesa e importación tienen modales independientes. Utilidades sin
vocabulario de negocio, como persistencia de listas locales, viven en `shared`.

Estas fronteras también existen en el artefacto: `WorkspaceViews` carga 12
pantallas con `React.lazy`, Vite emite un chunk con hash por capacidad y
`test:feature-chunks` protege sus presupuestos. Esto reduce el arranque y
permite caché independiente sin introducir microfrontends. El release continúa
siendo atómico: todos los chunks pertenecen a la misma versión del producto.
Cada ruta se monta dentro de `CapabilityBoundary`: una descarga o render
defectuoso conserva el shell y la sesión, permite visitar otra capacidad y
ofrece una recarga controlada.

Una pestaña que conserva referencias a chunks de una release anterior escucha
`vite:preloadError` desde la composición global. Puede recargar automáticamente
una sola vez por release y sesión; un segundo fallo queda en manos del boundary.
La marca solo contiene el identificador público de release y evita ciclos
infinitos durante una publicación defectuosa.

La PWA conserva únicamente shell y assets públicos allowlisted. El service
worker nunca intercepta APIs, mutaciones ni respuestas cross-origin, por lo que
Cache Storage no se convierte en una segunda persistencia de datos financieros.
Cada caché incorpora el `VITE_RELEASE_ID` y la activación elimina los cachés de
releases anteriores; los assets con hash no se acumulan entre publicaciones.

Conciliación vive como módulo propio: el dominio declara
`BankMovementGateway`, el worker adapta proveedores al contrato canónico, el
caso de uso puro sugiere coincidencias y PostgreSQL confirma el pago. La
pantalla autoritativa y la demo CSV local son componentes separados.

## Reglas

1. Ningún componente llama directamente a Supabase.
2. Los secretos solo existen en Edge Functions.
3. Los cálculos de crédito viven en `domain`.
4. Los adaptadores convierten `snake_case` externo a modelos del dominio.
5. Toda nueva ruta se registra en `app/navigation.tsx`.
6. Toda regla financiera requiere pruebas unitarias.
7. Las operaciones monetarias productivas deben ser transaccionales y auditadas.
8. El aislamiento RLS debe probarse con dos organizaciones, no solo inspeccionarse.
9. Una carpeta de capacidad no acumula pantallas de otros dominios; la
   composición transversal ocurre únicamente en `workspace`.
10. El grafo de imports debe cumplir `config/architecture-boundaries.json`:
    ningún módulo de negocio depende lateralmente de otro y no se aceptan
    ciclos.

La ruta completa, SLO y criterios de extracción están en
`docs/ARCHITECTURE_2031.md`. Los eventos iniciales están en
`docs/DOMAIN_EVENTS.md`.
