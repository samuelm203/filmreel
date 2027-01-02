import { useSyncExternalStore } from 'react'

/** Set by the service worker on answers it kept on the device: when they were received, in ms. */
export const RECEIVED_AT = 'X-Received-At'

let isOffline = false
const listeners = new Set<() => void>()

/** Calls the listener whenever the connection is lost or back. Returns how to stop. */
export function onConnectionChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const isConnectionLost = () => isOffline

export function setOffline(next: boolean) {
  if (next === isOffline) return
  isOffline = next
  for (const listener of listeners) listener()
}

/** Whether the installed app shows what it kept on the device. An ordinary browser keeps nothing and is never offline. */
export const useIsOffline = () => useSyncExternalStore(onConnectionChange, isConnectionLost)

/** When an answer was received that now comes from the device, or null if the server has just given it. */
export function receivedAt(response: Response): number | null {
  const time = response.headers.get(RECEIVED_AT)
  return time === null ? null : Number(time)
}
