const listeners = new Set();

/** Tell every open documents list to reload from the server. */
export function emitDocumentsChanged() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* a listener failure should not block the others */
    }
  });
}

export function subscribeDocumentsChanged(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
