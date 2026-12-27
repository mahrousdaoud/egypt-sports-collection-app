import { createContext, useContext, useEffect, useState } from "react";

const AppSettingsContext = createContext(null);

export function AppSettingsProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem("rabita_lang") || "ar");
  const [theme, setTheme] = useState(() => localStorage.getItem("rabita_theme") || "light");

  useEffect(() => {
    localStorage.setItem("rabita_lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("rabita_theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggleLang = () => setLang((l) => (l === "ar" ? "en" : "ar"));
  const toggleTheme = () => setTheme((th) => (th === "light" ? "dark" : "light"));
  const t = (ar, en) => (lang === "ar" ? ar : en);

  return (
    <AppSettingsContext.Provider value={{ lang, setLang, toggleLang, theme, setTheme, toggleTheme, isDark: theme === "dark", isAr: lang === "ar", t }}>
      {children}
    </AppSettingsContext.Provider>
  );
}

export const useSettings = () => useContext(AppSettingsContext);
