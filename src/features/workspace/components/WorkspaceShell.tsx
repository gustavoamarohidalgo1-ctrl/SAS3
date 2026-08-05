import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  navigationGroupsFor,
  enabledNavigation,
  type NavigationItem,
} from "../../../app/navigation";
import type { ViewName } from "../../../app/view";

export { Topbar } from "./WorkspaceTopbar";

export function Sidebar({
  view,
  setView,
  open,
  close,
  planName,
  organizationName,
  userName,
  userRole,
  brandName = "CobraClaro",
  brandLogo,
  navigationItems = enabledNavigation,
  collapsed = false,
  onToggleCollapsed,
  favoriteViews = [],
}: {
  view: ViewName;
  setView: (view: ViewName) => void;
  open: boolean;
  close: () => void;
  planName: string;
  organizationName: string;
  userName: string;
  userRole: string;
  brandName?: string;
  brandLogo?: string;
  navigationItems?: NavigationItem[];
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  favoriteViews?: ViewName[];
}) {
  const favoriteItems = favoriteViews.map((id) => navigationItems.find((item) => item.id === id))
    .filter((item): item is NavigationItem => Boolean(item && item.showInSidebar !== false));
  const favoriteIds = new Set(favoriteItems.map((item) => item.id));
  const sidebarNavigationGroups = [
    ...(favoriteItems.length ? [{ id: "favorites", label: "FAVORITOS", items: favoriteItems }] : []),
    ...navigationGroupsFor(navigationItems.filter((item) => !favoriteIds.has(item.id))),
  ];
  return (
    <>
      {open && <button className="mobile-overlay" onClick={close} />}
      <aside className={`sidebar ${open ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`}>
        <div className="brand">
          {brandLogo ? <img className="brand-logo" src={brandLogo} alt="" /> :
            <div className="brand-mark"><span /><span /><span /></div>}
          <span className="brand-copy">
            {brandName}
            <small>Inteligencia de cobranza</small>
          </span>
          {onToggleCollapsed && <button className="sidebar-collapse" type="button"
            aria-label={collapsed ? "Expandir navegación" : "Contraer navegación"}
            aria-pressed={collapsed} onClick={onToggleCollapsed}>
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>}
        </div>

        <div className="company-switcher">
          <div className="company-avatar">
            {organizationName
              .split(/\s+/u)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toLocaleUpperCase()}
          </div>
          <div className="company-copy">
            <strong>{organizationName}</strong>
            <small>Plan {planName}</small>
          </div>
          <ChevronDown size={16} />
        </div>

        <nav className="main-nav" aria-label="Navegación principal">
          {sidebarNavigationGroups.map((group) => (
            <div className="nav-group" key={group.id}>
              <span className="nav-label">{group.label}</span>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  className={view === item.id ? "active" : ""}
                  onClick={() => {
                    setView(item.id);
                    close();
                  }}
                >
                  <item.icon size={19} strokeWidth={1.8} />
                  <span className="nav-item-label">{item.label}</span>
                  {item.id === "messages" && <span className="nav-badge">4</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-insight">
          <div className="insight-icon">
            <Sparkles size={17} />
          </div>
          <strong>Revisa tus resultados</strong>
          <p>Consulta indicadores calculados desde tu cartera y pagos.</p>
          <button onClick={() => setView("analytics")}>Ver resultados</button>
        </div>

        <div className="sidebar-user">
          <div className="user-avatar sidebar-user-avatar">
            {userName
              .split(/\s+/u)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toLocaleUpperCase()}
            <span className="user-presence" aria-hidden="true" />
          </div>
          <div className="sidebar-user-copy">
            <strong>{userName}</strong>
            <small>{userRole}</small>
          </div>
          <MoreHorizontal size={18} />
        </div>
      </aside>
    </>
  );
}

export function LoginScreen({
  onLogin,
  runtime,
  initialError,
}: {
  onLogin: (email: string, password: string) => Promise<void>;
  runtime: "local" | "supabase";
  initialError?: string;
}) {
  const [email, setEmail] = useState("administrador@distribuidorasur.pe");
  const [password, setPassword] = useState(
    runtime === "local" ? "piloto123" : "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  return (
    <main className="login-page">
      <section className="login-showcase">
        <div className="login-showcase-brand">
          <div className="brand-mark">
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>CobraClaro</strong>
            <small>Cobranza inteligente</small>
          </div>
        </div>

        <div className="login-showcase-copy">
          <span className="login-kicker">
            <Sparkles size={15} />
            Finanzas que avanzan
          </span>
          <h2>Cobra mejor.<br />Decide antes.</h2>
          <p>
            Convierte tu cartera pendiente en flujo de caja con una operación
            clara, automatizada y siempre bajo control.
          </p>
          <div className="login-proof">
            <div>
              <strong>18%</strong>
              <span>más rápido en cobrar</span>
            </div>
            <div>
              <strong>360°</strong>
              <span>visión de tu cartera</span>
            </div>
            <div>
              <strong>24/7</strong>
              <span>seguimiento activo</span>
            </div>
          </div>
        </div>

        <div className="login-floating-card">
          <div className="floating-icon">
            <BarChart3 size={19} />
          </div>
          <div>
            <small>Recuperado este mes</small>
            <strong>S/ 84,240</strong>
          </div>
          <span className="floating-trend">
            <ArrowUpRight size={13} /> 12.4%
          </span>
        </div>

        <div className="login-trust-row">
          <span><ShieldCheck size={15} /> Datos protegidos</span>
          <span><Zap size={15} /> Puesta en marcha rápida</span>
        </div>
      </section>

      <section className="login-card">
        <div className="brand login-brand">
          <div className="brand-mark">
            <span />
            <span />
            <span />
          </div>
          <span>CobraClaro</span>
        </div>
        <span className="eyebrow">ACCESO SEGURO</span>
        <h1>Tu cartera, bajo control.</h1>
        <p>
          {runtime === "supabase"
            ? "Ingresa con tu cuenta corporativa protegida por Supabase Auth."
            : "Ingresa al entorno piloto local de Distribuidora Sur."}
        </p>
        <div className="login-secure-note">
          <CheckCircle2 size={15} />
          Sesión privada y protegida
        </div>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setSubmitting(true);
            setError(undefined);
            try {
              await onLogin(email, password);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo iniciar sesión.",
              );
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <label>
            Correo corporativo
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            <span>Contraseña</span>
            <div className="password-input">
              <input
                required
                aria-label="Contraseña"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>
          {(error ?? initialError) && (
            <div className="import-result warning">
              {error ?? initialError}
            </div>
          )}
          <button
            className="primary-button full-button"
            type="submit"
            disabled={submitting}
          >
            {submitting ? "Verificando..." : "Ingresar"}{" "}
            <ArrowUpRight size={17} />
          </button>
        </form>
        <small>
          {runtime === "supabase"
            ? "La sesión se renueva de forma segura en este dispositivo."
            : "Los datos del piloto se guardan localmente."}
        </small>
      </section>
    </main>
  );
}
