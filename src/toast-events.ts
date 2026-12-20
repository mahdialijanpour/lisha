export type ToastTone = 'success' | 'error' | 'warning';
export type ToastMessage = { message: string; tone: ToastTone };

export const toastEvent = 'lisha:toast';
export const catalogEvent = 'lisha:catalog-changed';
export const catalogStorageKey = 'lisha:catalog-revision';

export function showToast(message: string, tone: ToastTone = 'success') {
  if (typeof window !== 'undefined' && message)
    window.dispatchEvent(new CustomEvent<ToastMessage>(toastEvent, { detail: { message, tone } }));
}

export function announceCatalogChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(catalogEvent));
  try {
    window.localStorage.setItem(catalogStorageKey, crypto.randomUUID());
  } catch {
    // The current tab still refreshes when browser storage is unavailable.
  }
}
