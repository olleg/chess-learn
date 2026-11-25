// Home-screen app plumbing, called once by every page.

export function registerApp() {
  // Ask the browser not to evict localStorage (all progress lives there) under
  // storage pressure.
  navigator.storage?.persist?.().catch(() => {});

  // Offline support. Production only: a worker in dev would cache Vite's
  // modules and fight hot reload. Its scope is the whole app folder, so it
  // does not matter which page registers it first.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }
}
