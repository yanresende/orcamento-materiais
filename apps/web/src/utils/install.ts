import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

let installEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setInstallEvent(next: InstallPromptEvent | null): void {
  installEvent = next;
  listeners.forEach((listener) => listener());
}

// Registrado ao carregar o módulo porque o navegador dispara o evento uma única vez
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  setInstallEvent(event as InstallPromptEvent);
});
window.addEventListener('appinstalled', () => setInstallEvent(null));

/** Função que abre a instalação do aplicativo, ou null se não disponível (ex: iPhone, já instalado). */
export function useInstallApp(): (() => void) | null {
  const event = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => installEvent,
  );
  if (!event) return null;
  return () => {
    void event.prompt();
    setInstallEvent(null);
  };
}
