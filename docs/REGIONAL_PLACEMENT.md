# Colocación regional autoritativa

Cada base de datos regional recibe una única identidad física antes de
aprovisionar organizaciones. La identidad contiene entorno, región y un
identificador del deployment; no contiene tenants, endpoints ni secretos.

## Configuración única

El pipeline autorizado ejecuta una sola vez:

```sql
set role service_role;
select public.configure_deployment_identity(
  'production',
  'south-america-west',
  'south-production-v1'
);
```

La función usa un lock transaccional y:

- acepta únicamente `south-america-west` o `north-america`;
- comprueba que ninguna organización existente pertenezca a otra región;
- crea la identidad de manera idempotente;
- rechaza cualquier segundo valor distinto.

La fila es privada e inmutable. `service_role` no recibe `INSERT` directo:
solo puede usar el RPC que realiza las comprobaciones.

Después de configurarla, un trigger rechaza cualquier alta o actualización de
`organizations` cuya `data_region` no coincida. La restricción compuesta
país/moneda/zona/región continúa comprobando además que la configuración
corresponda al paquete del país.

## Runtime web

Cada deployment conectado configura:

```bash
VITE_DATA_REGION=south-america-west
```

Aunque esta variable es pública y no constituye autoridad, actúa como segunda
defensa: el runtime Supabase no inicia sin ella y rechaza un contexto de
organización que declare otra región. La autoridad sigue siendo PostgreSQL y
su identidad inmutable.

## Evaluación

```sql
set role service_role;
select public.evaluate_deployment_placement('production');
```

- `insufficient_evidence`: la base aún no fue identificada;
- `breached`: el entorno no coincide o existe alguna organización fuera de la
  región;
- `healthy`: la identidad coincide y no hay colocación cruzada.

El resultado forma parte de `evaluate_production_reliability`. Configurar una
columna lógica o una variable del navegador no demuestra residencia física;
esa afirmación requiere además la atestación del proveedor descrita en
`docs/INFRASTRUCTURE_ATTESTATION.md`.

## Cambio de región

La identidad no se actualiza. Una migración regional crea un deployment nuevo,
restaura una copia aislada, comprueba residencia, RLS, RPO/RTO y routing,
cambia el tráfico de forma controlada y conserva la evidencia. Modificar la
fila o desactivar el trigger convertiría un traslado auditable en una mutación
silenciosa y está prohibido.
