# Hosting

filmreel does not run on a server yet. It will run at `filmreel.samuelming.ch` on a free Oracle Cloud server. Issue 2 decides which one, issue 12 sets it up. The scripts in `deploy/` are ready for either, see `deploy/README.md`.

- Agents have no access to the server. Whatever must be done there, the user does; give exact commands.
- Merging to `main` publishes the image publicly on ghcr.io. Once issue 12 is done, the server starts it the following night. Merge only what may go live.
- Database migrations run at start and are not undone when an update falls back to the previous version.
- Never commit the password hash or keys; they belong in `/etc/filmreel.env` on the server.
