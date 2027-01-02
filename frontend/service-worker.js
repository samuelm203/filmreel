/*
 * Lets the installed app open and show what was last loaded without a connection. The page registers it only where the
 * site was put on the home screen, so nothing private is kept in an ordinary browser. The build fills in what is in
 * capitals between underscores; see vite.config.ts.
 */

/** The app itself: everything it needs to start, in the version this worker was built with. */
const APP = 'app-__VERSION__'
const FILES = __FILES__

/** Answers of the API as this device last received them. The page knows the name as well; see device-copy.ts. */
const COPY = 'copy'

/** Header of an answer from the copy, with the time it was received in ms. */
const RECEIVED_AT = 'X-Received-At'

/** How long to wait for a slow connection before showing what is on the device, in ms. */
const PATIENCE = 3000

/**
 * How old an answer may get before it is deleted, in ms. TMDB forbids keeping its data for longer than 6 months, and the
 * server may have fetched it up to a week before this device asked.
 */
const MAX_AGE = 173 * 24 * 60 * 60_000

/** Goes up whenever the copy is deleted, so that an answer that was asked for before is not kept afterwards. */
let era = 0

const wait = (time) => new Promise((resolve) => setTimeout(resolve, time))

self.addEventListener('install', (event) => {
  const keepApp = async () => {
    const app = await caches.open(APP)
    await app.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))
    await self.skipWaiting()
  }
  event.waitUntil(keepApp())
})

self.addEventListener('activate', (event) => {
  const takeOver = async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('app-') && name !== APP).map((name) => caches.delete(name)))
    await self.clients.claim()
  }
  event.waitUntil(takeOver())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== location.origin) return
  if (request.method !== 'GET') {
    if (url.pathname === '/api/login' || url.pathname === '/api/logout') event.respondWith(changeOwner(request))
  } else if (url.pathname.startsWith('/api/')) {
    // What the search finds is of no use later.
    if (!url.pathname.startsWith('/api/search')) event.respondWith(answer(event))
  } else if (request.mode === 'navigate') {
    event.waitUntil(deleteOld())
    event.respondWith(openPage(request))
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(fromApp(url.pathname).then((file) => file ?? fetch(request)))
  }
})

const fromApp = async (path) => (await caches.open(APP)).match(path)

/** Every address loads the same page. */
async function openPage(request) {
  const loading = fetch(request).catch(() => null)
  const page = await Promise.race([loading, wait(PATIENCE)])
  if (page && page.status < 500) return page
  return (await fromApp('/')) ?? (await loading) ?? Response.error()
}

/** Logging in or out: whatever this device kept was for someone else. */
async function changeOwner(request) {
  const isLogin = request.url.endsWith('/login')
  const response = await fetch(request)
  // Logging out is refused if the session has ended already.
  if (response.ok || (response.status === 401 && !isLogin)) await startCopy(isLogin)
  return response
}

/** Deletes the copy and starts one for the Owner or a Visitor. It always says whose it is, so that it is deleted in time. */
async function startCopy(owner) {
  era++
  await caches.delete(COPY)
  const headers = { 'Content-Type': 'application/json', [RECEIVED_AT]: String(Date.now()) }
  await (await caches.open(COPY)).put('/api/session', new Response(JSON.stringify({ owner }), { headers }))
}

/** Asks the server, and falls back to the copy if there is no answer or a slow one. */
async function answer(event) {
  const { request } = event
  const askedIn = era
  const loading = fetch(request).then(
    async (response) => {
      // A copy that cannot be kept, for example for lack of space, must not get in the way.
      if (response.status < 500) await keep(request, response, askedIn).catch(() => {})
      return response
    },
    () => null,
  )
  event.waitUntil(loading)

  const response = await Promise.race([loading, wait(PATIENCE)])
  if (response && response.status < 500) return response
  const kept = await (await caches.open(COPY)).match(request, { ignoreVary: true })
  return (kept && !isOld(request, kept) ? kept : null) ?? (await loading) ?? Response.error()
}

/** Whose the copy is does not come from TMDB, and has to be known for as long as there is a copy. */
const isOld = (request, kept) =>
  new URL(request.url).pathname !== '/api/session' && Date.now() - Number(kept.headers.get(RECEIVED_AT)) > MAX_AGE

/** Deletes what has not been loaded again for too long, with or without a connection. */
async function deleteOld() {
  const copy = await caches.open(COPY)
  for (const request of await copy.keys()) {
    const kept = await copy.match(request, { ignoreVary: true })
    if (kept && isOld(request, kept)) await copy.delete(request, { ignoreVary: true })
  }
}

async function keep(request, response, askedIn) {
  if (response.status === 401) return endSession()
  const { pathname } = new URL(request.url)
  if (pathname === '/api/session' && response.ok) {
    const { owner } = await response.clone().json()
    if (!owner && (await endSession())) askedIn = era
  }
  if (response.status === 404) await (await caches.open(COPY)).delete(request, { ignoreVary: true })
  if (!response.ok) return

  const headers = new Headers(response.headers)
  headers.set(RECEIVED_AT, String(Date.now()))
  const body = await response.clone().blob()
  const copy = await caches.open(COPY)
  if (askedIn === era) await copy.put(request, new Response(body, { headers }))
}

/** The server no longer takes this device for the Owner's. Returns whether there was a copy to delete. */
async function endSession() {
  const session = await (await caches.open(COPY)).match('/api/session')
  // A Visitor's copy holds nothing private and may stay.
  if (session && !(await session.json()).owner) return false
  await startCopy(false)
  // The page may have asked for the reel too early for the new copy.
  const reel = new Request('/api/reel')
  await keep(reel, await fetch(reel), era)
  return true
}
