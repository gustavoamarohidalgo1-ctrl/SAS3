export type Theme = "light" | "dark" | "system";
export const themeStorageKey = "cobraclaro:theme";

export function loadTheme(): Theme {
  const saved = localStorage.getItem(themeStorageKey);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function resolveTheme(theme: Theme): Exclude<Theme, "system"> {
  const dark = theme === "dark" ||
    theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
  return dark ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = resolveTheme(theme);
}
