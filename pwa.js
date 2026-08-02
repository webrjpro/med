/* MedDoc Smart — ciclo de instalação e conectividade da PWA. */

'use strict';

(() => {
  const installButton = document.querySelector('#installAppButton');
  const offlineBanner = document.querySelector('#offlineBanner');
  let installPrompt = null;

  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function updateConnectionState() {
    const offline = !navigator.onLine;
    document.documentElement.classList.toggle('is-offline', offline);
    if (offlineBanner) offlineBanner.hidden = !offline;
  }

  function updateInstallButton() {
    if (!installButton) return;
    installButton.hidden = !installPrompt || isStandalone();
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    updateInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    updateInstallButton();
  });

  installButton?.addEventListener('click', async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    updateInstallButton();
  });

  window.addEventListener('online', updateConnectionState);
  window.addEventListener('offline', updateConnectionState);
  updateConnectionState();
  updateInstallButton();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker
          .register('./sw.js', {
            scope: './',
            updateViaCache: 'none',
          })
          .catch(() => {
            // A aplicação continua funcional mesmo se o navegador bloquear a PWA.
          });
      },
      { once: true },
    );
  }
})();
