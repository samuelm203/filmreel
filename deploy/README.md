# The server

filmreel runs at <https://filmreel.samuelming.ch> on the free Oracle Cloud server of
[Bookshelf](https://github.com/samuelm203/bookshelf/tree/main/deploy), see
[ADR 0004](../docs/adr/0004-share-the-server-of-bookshelf.md). The scripts also work on a server of its own, and
`setup.sh` finds out by itself which it is:

- **Beside Bookshelf:** only one program can have ports 80 and 443, so the Caddy of Bookshelf also passes on the
  requests for filmreel. Everything else is separate, so either can fail or be updated without the other.
- **On its own:** filmreel brings its own Caddy, which serves HTTPS and fetches the certificate by itself.

Every night at 04:17 (server time, UTC), an hour after Bookshelf, the server saves a copy of the database, then downloads
and starts the newest `main`. GitHub builds that image after every merge, once the checks have passed. A version that does
not start is replaced by the one before it. Changes to the database are not undone by that; restore a copy if needed.

## Set it up

1. **Server.** For a server of its own, follow steps 1 to 3 of the
   [instructions of Bookshelf](https://github.com/samuelm203/bookshelf/blob/main/deploy/README.md#set-it-up). Otherwise
   log in to that of Bookshelf, and make sure that nothing else uses port 8081, such as the copy for measuring the memory.
2. **Address.** At Infomaniak, add an `A` record for `filmreel.samuelming.ch` with the public IP of the server.
3. **Token.** Have the API Read Access Token from <https://www.themoviedb.org/settings/api> ready, the long one.
4. **Install.** The second command takes a few minutes and asks for your password for filmreel and for the token:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/samuelm203/filmreel/main/deploy/setup.sh -o setup-filmreel.sh
   ```

   ```bash
   sudo bash setup-filmreel.sh filmreel.samuelming.ch
   ```

5. **Beside Bookshelf only.** Its Caddy has to pass on requests for filmreel to `filmreel:8080`. This is in the
   `Caddyfile` in the repository of Bookshelf, because its nightly update would overwrite a change on the server. Caddy
   reads that file only when it starts: `sudo docker restart bookshelf-caddy-1`.

Then open the site and log in at `/login`.

## Run it

All commands run on the server.

| Task | Command |
|---|---|
| Change the password, which logs out every device | `sudo /opt/filmreel/deploy/set-password.sh` |
| Change the token of TMDB | `sudo /opt/filmreel/deploy/set-tmdb-token.sh` |
| Update now | `sudo /opt/filmreel/deploy/nightly.sh` |
| Save a copy now | `sudo /opt/filmreel/deploy/backup.sh` |
| Restore a copy | `sudo /opt/filmreel/deploy/restore.sh /var/backups/filmreel/<copy>` |
| See last night's run | `journalctl -u filmreel-nightly` |
| See the app's log | `sudo docker logs filmreel-filmreel-1` |

Settings are in `/etc/filmreel.env`, readable by root only. If memory is short, add the line `JAVA_OPTS=-Xmx192m` there and
run `sudo /opt/filmreel/deploy/set-password.sh`, which restarts the app and logs out every device.

## What the copies do not cover

The copies are kept for two weeks in `/var/backups/filmreel`, on the server itself. They help after a mistake or a damaged
database, not when the server is lost. Oracle may reclaim free servers that stay idle. To keep a copy elsewhere, download
one from time to time.

Restoring first saves the database that is there. If that one is too damaged to be saved, its files stay in
`/var/lib/filmreel` as `filmreel-before-restore-<date>.db`, until you delete them.
