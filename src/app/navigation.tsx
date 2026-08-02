import {
  CreditCard,
  Gauge,
  LayoutDashboard,
  MessageCircle,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  WalletCards,
  ShoppingCart,
  type LucideIcon,
} from "lucide-react";
import type { ViewName } from "./view";
import { buildEnvironment } from "../config/env";

export interface NavigationItem {
  id: ViewName;
  path: string;
  label: string;
  title: string;
  description: string;
  icon: LucideIcon;
  group: "principal" | "operation" | "management";
  showInSidebar?: boolean;
}

export const navigation: NavigationItem[] = [
  {
    id: "dashboard",
    path: "/resumen",
    label: "Resumen",
    title: "Resumen de cartera",
    description: "Así se mueve tu dinero hoy.",
    icon: LayoutDashboard,
    group: "principal",
  },
  {
    id: "portfolio",
    path: "/cartera",
    label: "Cartera",
    title: "Cartera de clientes",
    description: "Controla cada factura y fecha de pago.",
    icon: WalletCards,
    group: "principal",
  },
  {
    id: "clients",
    path: "/clientes",
    label: "Clientes",
    title: "Tus clientes",
    description: "Crédito, deuda y riesgo en un solo lugar.",
    icon: Users,
    group: "principal",
  },
  {
    id: "commercial",
    path: "/comercial",
    label: "Comercial",
    title: "Pedidos y gestión comercial",
    description: "Aprueba pedidos, asigna responsables y encuentra operaciones.",
    icon: ShoppingCart,
    group: "operation",
  },
  {
    id: "messages",
    path: "/mensajes",
    label: "Mensajes",
    title: "Centro de mensajes",
    description: "Convierte conversaciones en compromisos.",
    icon: MessageCircle,
    group: "operation",
  },
  {
    id: "operations",
    path: "/operacion",
    label: "Operación",
    title: "Centro operativo",
    description: "Prioriza acciones, conciliaciones y disputas.",
    icon: Gauge,
    group: "operation",
  },
  {
    id: "portal",
    path: "/portal",
    label: "Portal de pago",
    title: "Portal del cliente",
    description: "Facilita pagos y autoservicio de tus compradores.",
    icon: CreditCard,
    group: "operation",
  },
  {
    id: "automation",
    path: "/estrategias",
    label: "Estrategias",
    title: "Estrategias de cobranza",
    description: "Diseña seguimientos responsables y consistentes.",
    icon: Sparkles,
    group: "operation",
  },
  {
    id: "analytics",
    path: "/resultados",
    label: "Resultados",
    title: "Resultados",
    description: "Demuestra el retorno económico de tu gestión.",
    icon: TrendingUp,
    group: "operation",
  },
  {
    id: "vision",
    path: "/meta-2031",
    label: "Meta 2031",
    title: "Meta 2031",
    description:
      "Nuestro norte estratégico y progreso hacia una plataforma regional.",
    icon: Target,
    group: "management",
    showInSidebar: false,
  },
  {
    id: "settings",
    path: "/configuracion",
    label: "Configuración",
    title: "Configuración",
    description: "Conecta CobraClaro con tu operación.",
    icon: Settings,
    group: "management",
  },
];

export function selectEnabledNavigation(
  items: NavigationItem[],
  configuredCapabilities?: string,
) {
  const configured = configuredCapabilities
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!configured?.length) return items;
  const known = new Set(items.map((item) => item.id));
  const unknown = configured.filter((capability) => !known.has(
    capability as ViewName,
  ));
  if (unknown.length) {
    throw new Error(
      `VITE_PILOT_CAPABILITIES contiene capacidades desconocidas: ` +
        unknown.join(", "),
    );
  }
  const enabled = new Set(configured);
  return items.filter(
    (item) => item.id === "settings" || enabled.has(item.id),
  );
}

export const enabledNavigation = selectEnabledNavigation(
  navigation,
  buildEnvironment.pilotCapabilities,
);

export function navigationGroupsFor(items: NavigationItem[]) {
  return [
  {
    id: "principal",
    label: "PRINCIPAL",
    items: items.filter(
      (item) => item.group === "principal" && item.showInSidebar !== false,
    ),
  },
  {
    id: "operation",
    label: "OPERACIÓN",
    items: items.filter(
      (item) => item.group === "operation" && item.showInSidebar !== false,
    ),
  },
  {
    id: "management",
    label: "ADMINISTRACIÓN",
    items: items.filter(
      (item) => item.group === "management" && item.showInSidebar !== false,
    ),
  },
] as const;
}

export function navigationForCapabilities(capabilities: readonly string[]) {
  const allowed = new Set(capabilities);
  const selected = enabledNavigation.filter(
    (item) => item.id === "settings" || allowed.has(item.id),
  );
  return selected.length ? selected : [navigation.at(-1)!];
}

export const sidebarNavigationGroups = navigationGroupsFor(enabledNavigation);

export function navigationForPath(
  pathname: string,
  items: NavigationItem[] = enabledNavigation,
) {
  return (
    items.find((item) => item.path === pathname) ??
    items[0] ??
    navigation[0]
  );
}

export function navigationForView(
  view: ViewName,
  items: NavigationItem[] = enabledNavigation,
) {
  return (
    items.find((item) => item.id === view) ??
    items[0] ??
    navigation[0]
  );
}
