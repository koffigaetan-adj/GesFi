// Le navigateur propose l'installation une seule fois, tôt : on garde la proposition pour les Réglages.
let prompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  prompt = e;
  dispatchEvent(new Event('gesfi-install'));
});
addEventListener('appinstalled', () => {
  prompt = null;
  dispatchEvent(new Event('gesfi-install'));
});

export const canInstall = () => !!prompt;
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function install() {
  await prompt?.prompt();
  prompt = null;
  dispatchEvent(new Event('gesfi-install'));
}
