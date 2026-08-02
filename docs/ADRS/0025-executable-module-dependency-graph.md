# ADR 0025: grafo ejecutable de dependencias modulares

## Estado

Aceptado — 2026-07-27.

## Contexto

Separar vistas, casos de uso y chunks no impide por sí solo que una importación
nueva vuelva a acoplar capacidades. Las revisiones visuales tampoco detectan
con fiabilidad ciclos o una inversión de capas.

## Decisión

`config/architecture-boundaries.json` declara las dependencias permitidas entre
capas, las raíces de composición de interfaz y las excepciones explícitas entre
capacidades. `test:module-boundaries` analiza imports estáticos y dinámicos de
todos los archivos TypeScript de `src` y falla cuando:

- una capa apunta hacia otra no autorizada;
- una capacidad cruza a otra sin una arista declarada;
- dos módulos de negocio se importan directamente;
- aparece cualquier ciclo de imports.

`workspace` es una raíz de composición y puede ensamblar capacidades.
`dashboard → invoicing` es la única arista transversal actual porque reutiliza
la tabla de cartera. Los módulos de negocio se coordinan desde `application`,
no mediante dependencias laterales.

Como parte de la adopción, el parseo CSV bancario dejó el directorio legado
`services` y pasó a `modules/reconciliation/application`.

## Consecuencias

- El grafo real se verifica en cada cambio y queda visible en la salida de CI.
- Toda arista nueva exige una decisión explícita y revisable en configuración.
- Extraer un módulo será más sencillo porque no acumula dependencias ocultas.
- El gate no reemplaza las pruebas de contrato o de comportamiento; protege
  únicamente dirección, acoplamiento y ausencia de ciclos.
