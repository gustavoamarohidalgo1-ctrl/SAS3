# Evolución visual 2026

La evolución visual se implementa como un sistema coherente y no como una
colección de demos. Mantiene las autoridades remotas, los permisos y la
semántica financiera existentes.

## Capacidades aplicadas

1. Las capas estructurales históricas permanecen activas y la capa final para
   mejoras interactivas es `feature-polish.css`.
2. La biblioteca `ProductUI` unifica encabezados, estados, segmentos y badges.
3. El sidebar se contrae en escritorio y conserva navegación por teclado.
4. El dashboard admite orden por arrastre y controles alternativos con botones.
5. Los gráficos muestran antigüedad, monto, cantidad y tendencias compactas.
6. Existen presets de dashboard ejecutivo y operativo.
7. Las tablas ofrecen columnas, orden, vistas guardadas, densidad, agrupación,
   selección, encabezado fijo y exportación.
8. Los estados reutilizables cubren vacío, error, advertencia y éxito.
9. Las microinteracciones respetan `prefers-reduced-motion`.
10. Las transiciones de entrada no bloquean la interacción.
11. Las alertas se priorizan por severidad y fecha.
12. La paleta conserva comandos recientes y clasifica su propósito.
13. Los KPI incluyen sparklines y comparación de periodos.
14. La recuperación y facturación comparan 30 días contra el periodo anterior.
15. Cliente 360° incorpora una siguiente mejor acción explicable.
16. El portal tiene identidad configurable y progreso de conversión.
17. La navegación móvil usa panel inferior y acciones rápidas.
18. La bandeja de prioridades está disponible con una sola mano.
19. Las tablas se convierten en tarjetas en resoluciones pequeñas.
20. Las acciones móviles incluyen facturación, importación, prioridades y búsqueda.
21. El centro de experiencia comunica sincronización y operación offline.
22. Hay presets clásico, ejecutivo y alto contraste.
23. Marca, logo, color, geometría, dominio y textos del portal son configurables.
24. El dashboard dispone de modo presentación sin chrome operativo.
25. Los reportes de cartera conservan salida PDF mediante estilos de impresión.
26. El catálogo de componentes documenta primitives y variantes.
27. Playwright protege referencias visuales en desktop y móvil.
28. Axe, zoom 200%, teclado, contraste y presupuesto CSS forman gates automáticos.
29. Iconos Lucide, estados semánticos y terminología se comparten entre módulos.
30. La jerarquía final reduce mayúsculas decorativas y eleva textos secundarios.
31. La navegación móvil permite elegir cuatro destinos y el sidebar hasta cuatro favoritos.
32. El modo de baja transparencia reemplaza superficies translúcidas por fondos opacos.
33. El encabezado operativo reduce su altura al avanzar por una página extensa.
34. El dashboard elige un punto de partida ejecutivo u operativo según el rol.
35. Las comparaciones del dashboard admiten ventanas de 7, 30 y 90 días.
36. La meta mensual muestra avance, brecha y una explicación accionable.
37. El resumen ejecutivo se exporta mediante la salida PDF del navegador.
38. Los módulos muestran controles de redimensionamiento mientras se personaliza el dashboard.
39. Las vistas guardadas conservan riesgo y saldo mínimo junto con columnas y orden.
40. El directorio compara hasta tres clientes con riesgo, exposición y probabilidad explicable.
41. LCP, INP y CLS observados en la sesión aparecen en el centro de confiabilidad.
42. Todas las rutas principales tienen referencia visual desktop y móvil.
43. CI verifica orden de capas, contratos visuales, desbordamiento, accesibilidad y presupuestos.

## Reglas de calidad

- Ningún estado depende únicamente del color.
- Un control táctil principal mide al menos 44 × 44 px en móvil.
- Todo movimiento tiene una alternativa reducida.
- Los cálculos comparativos usan ventanas deterministas y etiquetas explícitas.
- El modo presentación no oculta su control de salida.
- La personalización nunca cambia permisos ni evidencia autoritativa.
