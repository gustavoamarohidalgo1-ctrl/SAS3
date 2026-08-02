# Portal de integraciones

El panel **Configuración → Integraciones API** es la superficie administrativa
del ciclo de vida descrito en ADR 0012. Solo aparece para `owner` y `admin`; el
backend vuelve a aplicar el mismo permiso y RLS.

## Flujo

1. Inventariar nombre, contacto responsable y sistema externo.
2. Elegir únicamente los scopes necesarios.
3. Definir cuota y vigencia de hasta 366 días.
4. Crear y copiar la clave desde el diálogo de revelación única.
5. Verificar una solicitud con una clave `sandbox`; siempre devuelve el dataset
   sintético y nunca la cartera de la organización.
6. Registrar el contacto operativo fuera del secreto.
7. Rotar antes de vencer o revocar inmediatamente ante compromiso.

El navegador recibe el secreto solo como resultado de creación/rotación y lo
mantiene en estado de React hasta cerrar el diálogo. No se guarda en
`localStorage`, `sessionStorage`, URL, telemetría ni caché. El inventario
posterior muestra solamente `keyPrefix`.

## Capas

- `ApiClientPanel`: presentación y confirmaciones humanas.
- `manageApiClients`: reglas de nombre, scopes, cuota, vigencia y estado.
- `ApiClientGateway`: puerto estable del dominio.
- `SupabaseApiClientGateway`: adaptador de tabla/RPC.
- PostgreSQL: permiso definitivo, secreto privado, auditoría y Outbox.

El runtime local muestra la capacidad deshabilitada y nunca genera claves de
demostración que puedan confundirse con credenciales reales.

El enlace **Documentación para desarrolladores** abre `/developers/`. El build
genera esa guía y su `openapi.json` desde el contrato versionado; no contiene
scripts externos, claves reales ni selectores de organización.

`environment` es una frontera ejecutable y no una etiqueta. La autorización
devuelve entorno y moneda solo después de validar el secreto. El Edge enruta
`sandbox` hacia un adaptador puro y `production` hacia los RPC financieros.
Además, PostgreSQL impide que una credencial sandbox ejecute directamente el
read model autoritativo.

## Pendientes antes de disponibilidad general

- flujo de aprobación contractual para dar de alta un integrador;
- despliegue público del artefacto de documentación y endpoint regional;
- métricas desplegadas por recurso/cliente/región;
- pruebas sintéticas desde los cinco países;
- OAuth para consentimiento y acceso delegado cuando un caso real lo requiera.
