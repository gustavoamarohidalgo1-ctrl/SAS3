import { Menu } from "lucide-react";
import type { NavigationItem } from "../../../app/navigation";
import type { ViewName } from "../../../app/view";

const defaultPrimaryMobileViews: readonly ViewName[] = [
  "dashboard",
  "portfolio",
  "clients",
  "operations",
];

export function MobileNavigation({
  view,
  items,
  onNavigate,
  onMore,
  preferredViews,
}: {
  view: ViewName;
  items: NavigationItem[];
  onNavigate: (view: ViewName) => void;
  onMore: () => void;
  preferredViews?: ViewName[];
}) {
  const primaryMobileViews = preferredViews?.length ? preferredViews.slice(0, 4) : defaultPrimaryMobileViews;
  const visible = primaryMobileViews
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is NavigationItem => Boolean(item));

  return (
    <nav className="mobile-navigation" aria-label="Navegación móvil">
      {visible.map((item) => (
        <button
          key={item.id}
          className={view === item.id ? "active" : undefined}
          aria-current={view === item.id ? "page" : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <item.icon size={19} />
          <span>{item.label}</span>
        </button>
      ))}
      <button onClick={onMore} aria-label="Abrir más secciones">
        <Menu size={19} />
        <span>Más</span>
      </button>
    </nav>
  );
}
