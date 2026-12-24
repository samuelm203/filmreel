# Hosting

filmreel runs at `filmreel.samuelming.ch`, on the free Oracle Cloud server of Bookshelf and behind its Caddy. `deploy/README.md` describes the setup and daily use, `docs/adr/0004-share-the-server-of-bookshelf.md` the reasons.

- Agents have no access to the server. Whatever must be done there, the user does; give exact commands.
- Merging to `main` deploys: GitHub publishes the image on ghcr.io and the server starts it the following night. Merge only what may go live.
- Database migrations run at start and are not undone when an update falls back to the previous version.
- Never commit the password hash or keys; they belong in `/etc/filmreel.env` on the server.
