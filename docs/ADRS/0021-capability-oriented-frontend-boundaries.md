# ADR 0021: fronteras de interfaz orientadas a capacidades

**Estado:** aceptado — 2026-07-27

## Contexto

Una raíz de composición pequeña no basta si varias capacidades terminan
reunidas en archivos genéricos. `AdvancedViews` mezclaba operaciones, disputas,
portal, automatización, analítica y onboarding; `InvoiceModals` mezclaba cuatro
flujos con ciclos de cambio distintos.

## Decisión

- Mantener una carpeta por capacidad visible del producto.
- Reservar `workspace` para composición, navegación y coordinación.
- Mantener componentes internos del dashboard bajo `dashboard/components`.
- Separar creación de factura, pago, promesa e importación en modales propios.
- Mover utilidades sin lenguaje de negocio a `shared`.
- Aplicar presupuestos de líneas mediante fitness functions.
- Prohibir el regreso de contenedores genéricos para vistas extraídas.

## Consecuencias

Los cambios de portal, automatización, analítica u operación pueden revisarse
sin editar un archivo compartido de gran tamaño. Hay más archivos, pero cada
uno tiene una responsabilidad y propietario potencial claros. Esta separación
no convierte las capacidades en microfrontends ni autoriza duplicar reglas
financieras en la UI.
