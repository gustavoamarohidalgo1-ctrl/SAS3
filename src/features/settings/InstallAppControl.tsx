import { useEffect, useState } from "react";
import { Download, Smartphone } from "lucide-react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppControl() {
  const [prompt, setPrompt] = useState<InstallPromptEvent>();
  const [installed, setInstalled] = useState(() =>
    window.matchMedia("(display-mode: standalone)").matches,
  );
  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault(); setPrompt(event as InstallPromptEvent);
    };
    const complete = () => { setInstalled(true); setPrompt(undefined); };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);
  return <article className="install-app-control"><Smartphone size={20} /><div>
    <strong>{installed ? "Aplicación instalada" : "Instalar CobraClaro"}</strong>
    <small>Acceso rápido, shell offline y navegación en pantalla completa.</small></div>
    <button className="secondary-button" disabled={installed || !prompt}
      onClick={async () => {
        if (!prompt) return;
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === "accepted") setInstalled(true);
        setPrompt(undefined);
      }}><Download size={15} /> {installed ? "Instalada" : prompt ? "Instalar" : "Disponible desde el navegador"}</button></article>;
}
