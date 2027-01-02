# filmreel

A personal website for tracking the series and films you watch. One Owner keeps the reel, everyone else sees the posters and names on it. It is a sister of [Bookshelf](https://github.com/samuelm203/bookshelf).

The Owner searches TMDB and adds Titles, one by one or many in a row, tracks and rates Viewings of them, and goes on with a series when it has a New Season. Statistics show the series, films and estimated hours of each year, and a Yearly Goal can be set for series and for films. Each year can be looked back on in cards. Visitors see posters and names, and nothing else.

The app refreshes every Title from TMDB once a week, and deletes what it could not refresh for 180 days, because TMDB forbids keeping its data for longer than 6 months. Hours are worked out from the current runtimes each time, so they are an estimate and may change with a refresh.

Terms are defined in [`CONTEXT.md`](CONTEXT.md), decisions in [`docs/adr`](docs/adr).

## Run it with Docker

Build the image and create a hash of your password:

```bash
docker build -t filmreel .
```

```bash
docker run --rm -it filmreel hash-password
```

Start it with the printed hash. Keep the single quotes, because the hash contains `$`:

```bash
docker run --rm -p 8080:8080 -v filmreel-data:/data -e FILMREEL_SECURE_COOKIE=false -e FILMREEL_PASSWORD_HASH='<hash>' filmreel
```

Open <http://localhost:8080>. The login is at `/login` and is not linked anywhere.

## Put it on an iPhone

Open the site in Safari, tap Share and then "Add to Home Screen". Log in once in the app. It then keeps a copy of the reel on the phone, with all Titles, their posters and Viewings, the statistics, the Years in Review and the Yearly Goals, so everything can be read without a connection. Searching, adding and changing need one.

Only the installed app keeps this copy, not an ordinary browser. Logging out deletes it, and so does the app once it learns from the server that the session has ended. What could not be loaded again for 173 days is deleted the next time the app is opened. That keeps to the 6 months of TMDB, because the server may have fetched it up to a week before the phone did.

## Develop

You need Java 25 and Node.js 26.

Create a password hash once:

```bash
cd backend && ./gradlew -q installDist && build/install/filmreel/bin/filmreel hash-password
```

Start the API on port 8080:

```bash
cd backend && FILMREEL_SECURE_COOKIE=false FILMREEL_PASSWORD_HASH='<hash>' ./gradlew run
```

Start the frontend, which forwards `/api` to it:

```bash
cd frontend && npm install && npm run dev
```

Run the checks:

```bash
cd backend && ./gradlew build
```

```bash
cd frontend && npm run lint && npm run build
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `FILMREEL_PASSWORD_HASH` | required | Argon2id hash printed by `hash-password` |
| `FILMREEL_DATABASE` | `data/filmreel.db`, in the container `/data/filmreel.db` | SQLite file, created if missing |
| `FILMREEL_SECURE_COOKIE` | `true` | Set to `false` only for local use without HTTPS |
| `FILMREEL_CLIENT_IP_HEADER` | none | Header in which your proxy passes on the client's address, used to limit login attempts |
| `FILMREEL_FRONTEND` | none, in the container `/app/frontend` | Directory of the built frontend |
| `FILMREEL_TMDB_TOKEN` | none | API Read Access Token of [TMDB](https://www.themoviedb.org/settings/api), free for non-commercial use; without it, no series and films can be searched, added or refreshed |
| `PORT` | `8080` | Port to listen on |

Behind a proxy, set `FILMREEL_CLIENT_IP_HEADER`. Otherwise all visitors share the proxy's address, and anyone's failed logins can lock you out for 15 minutes. Only name a header that the proxy always sets itself.

[`deploy`](deploy/README.md) holds scripts which run it on a server, with HTTPS, nightly updates and backups.

The app tells the browser to load and run only what belongs to it, see `SecurityHeaders.kt`. Whatever the frontend loads from another address has to be allowed there. `/health` answers `ok`, or with the status 503 if the database cannot be used.

Run exactly one instance, see [ADR 0001](docs/adr/0001-sqlite-on-a-single-instance.md).
