import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import {
  applyTheme,
  loadTheme,
  resolveTheme,
  themeStorageKey,
  type Theme,
} from "../../shared/lib/theme";

export function ThemePanel() {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(theme));
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(themeStorageKey, theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      applyTheme("system");
      setResolvedTheme(resolveTheme("system"));
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme]);
  return (
    <article className="setting-card">
      <div className="setting-icon">
        {resolvedTheme === "dark"
          ? <Moon size={22} /> : <Sun size={22} />}
      </div>
      <div>
        <h3>Apariencia</h3>
        <p>Respeta el sistema o conserva una preferencia en este dispositivo.</p>
      </div>
      <select aria-label="Tema visual" value={theme}
        onChange={(event) => {
          const selected = event.target.value as Theme;
          setTheme(selected);
          setResolvedTheme(resolveTheme(selected));
        }}>
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Oscuro</option>
      </select>
    </article>
  );
}
