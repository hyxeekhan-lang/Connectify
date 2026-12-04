"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type InstallChoice = {
  outcome: "accepted" | "dismissed";
  platform: string;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

export default function PwaInstallPrompt({
  placement = "global",
}: {
  placement?: "global" | "sidebar";
}) {
  const pathname = usePathname();
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [appState, setAppState] = useState({ ready: false, installed: false });
  const [showInstructions, setShowInstructions] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (placement === "global" && pathname === "/") return;

    const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Resolve browser install state after hydration.
    setAppState({
      ready: true,
      installed: standaloneQuery.matches || navigatorWithStandalone.standalone === true,
    });

    function handleInstallAvailable(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    }

    function handleInstalled() {
      setAppState((current) => ({ ...current, installed: true }));
      setInstallPrompt(null);
      setShowInstructions(false);
    }

    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("appinstalled", handleInstalled);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((registrationError: unknown) => {
        console.error("Connectify service worker registration failed.", registrationError);
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [pathname, placement]);

  async function installApp() {
    setError("");
    if (!installPrompt) {
      setShowInstructions((visible) => !visible);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setAppState((current) => ({ ...current, installed: true }));
      } else {
        setShowInstructions(true);
      }
    } catch (installError) {
      console.error("Connectify installation prompt failed.", installError);
      setError("The install prompt could not be opened. Try your browser menu instead.");
      setShowInstructions(true);
    }
  }

  if (!appState.ready || appState.installed || (placement === "global" && pathname === "/")) {
    return null;
  }

  return (
    <aside
      className={`pwa-install-prompt pwa-install-prompt--${placement}`}
      aria-label="Install Connectify"
    >
      {showInstructions && (
        <p className="pwa-install-help" role="status">
          <span>{error || "Choose “Install app” or “Add to Home Screen” from your browser menu."}</span>
          <button
            type="button"
            aria-label="Close install instructions"
            onClick={() => setShowInstructions(false)}
          >
            ×
          </button>
        </p>
      )}
      <button
        className="pwa-install-action"
        type="button"
        aria-label="Install Connectify"
        title="Install Connectify"
        onClick={() => void installApp()}
        aria-expanded={showInstructions}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M24 7v22m-9-9 9 9 9-9M9 34v5h30v-5" />
        </svg>
        <span>Install app</span>
      </button>
    </aside>
  );
}
