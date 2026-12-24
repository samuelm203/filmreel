const KEY = 'logged-out'

/** Tells the other tabs that the Owner has logged out. */
export function announceLogout() {
  try {
    localStorage.setItem(KEY, String(Date.now()))
    localStorage.removeItem(KEY)
  } catch {
    // Without storage, other tabs notice only once they ask the server.
  }
}

/** Calls back when the Owner logs out in another tab. A session that ends by itself is not announced. */
export function whenLoggedOutElsewhere(callback: () => void) {
  addEventListener('storage', ({ key, newValue }) => {
    if (key === KEY && newValue) callback()
  })
}
