let installEvent;
let installedHere = false;

globalThis.addEventListener?.('beforeinstallprompt', event => {
  event.preventDefault();
  installEvent = event;
});
globalThis.addEventListener?.('appinstalled', () => {
  installedHere = true;
  installEvent = undefined;
});

export const INSTALL_COPY = {
  'ios-safari': 'Tap Share, then Add to Home Screen.',
  'ios-other': 'Open this page in Safari to install.',
  installFirst: 'Install first, then connect Google Drive.',
  android: 'Install',
  'desktop-chromium': 'Install',
  other: 'Install',
};

export function getInstallState(ua = globalThis.navigator?.userAgent || '', nav = globalThis.navigator) {
  const ios = /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && nav?.maxTouchPoints > 1);
  const installed = Boolean(installedHere || nav?.standalone ||
    globalThis.matchMedia?.('(display-mode: standalone)').matches);
  let platform = 'other';
  if (ios) {
    const safari = /Version\/.*Safari\//i.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\/|FBAN|Instagram/i.test(ua);
    platform = installed ? 'ios-standalone' : safari ? 'ios-safari' : 'ios-other';
  } else if (/Android/i.test(ua)) {
    platform = 'android';
  } else if (/Chrome\/|Chromium\/|Edg\//i.test(ua)) {
    platform = 'desktop-chromium';
  }
  return { platform, installed, canPrompt: Boolean(installEvent && !installed && !ios) };
}

export async function promptInstall() {
  const event = installEvent;
  if (!event) return null;
  installEvent = undefined;
  await event.prompt();
  return (await event.userChoice).outcome;
}
