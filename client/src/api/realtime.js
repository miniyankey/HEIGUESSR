// Single WebSocket connection to the API (wsmini), shared by every screen.
import { WSClient } from 'wsmini'

const API_URL = (import.meta.env.VITE_API_URL ?? '/api/v1').replace(/\/+$/, '')

/**
 * ws:// or wss:// URL of the API's WebSocket. By default it is derived from
 * VITE_API_URL, on the page's origin: the Vite proxy forwards it in development,
 * and Express serves it on Render.
 */
function realtimeUrl() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL
  }
  const url = new URL(`${API_URL}/ws`, window.location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

let client = null
let connecting = null

/**
 * Connects with the user's JWT and resolves with the wsmini client. Calling it
 * again reuses the same connection. Rejects when the token is refused.
 */
export function connectRealtime(token) {
  if (connecting) {
    return connecting
  }
  const wsClient = new WSClient(realtimeUrl())
  client = wsClient
  // Closed by the server or the network: the next call reconnects
  wsClient.on('close', () => forget(wsClient))
  connecting = wsClient.connect(token).then(
    () => wsClient,
    (error) => {
      forget(wsClient)
      throw error
    },
  )
  return connecting
}

/** Closes the connection (on logout). */
export function disconnectRealtime() {
  const wsClient = client
  forget(wsClient)
  wsClient?.close()
}

function forget(wsClient) {
  if (client === wsClient) {
    client = null
    connecting = null
  }
}
