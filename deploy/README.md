# The server

filmreel runs at <https://filmreel.samuelming.ch> on the free Oracle Cloud server of
[Bookshelf](https://github.com/samuelm203/bookshelf/tree/main/deploy), see
[ADR 0004](../docs/adr/0004-share-the-server-of-bookshelf.md). The scripts also work on a server of its own, and
`setup.sh` finds out by itself which it is:

- **Beside Bookshelf:** only one program can have ports 80 and 443, so the Caddy of Bookshelf also passes on the
  requests for filmreel. Everything else is separate, so either can fail or be updated without the other.
- **On its own:** filmreel brings its own Caddy, which serves HTTPS and fetches the certificate by itself.

Every night at 04:17 (server time, UTC), an hour after Bookshelf, the server saves a copy of the database and sends it
away, then downloads and starts the newest `main`. GitHub builds that image after every merge, once the checks have
passed, and every Saturday night, for the patches of Java and the system. Caddy is updated as well. A version that does not start is replaced by the one before it. Changes to the database are not undone by that;
restore a copy if needed.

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
| Send the copies elsewhere | `sudo /opt/filmreel/deploy/set-copies.sh` |
| Restore a copy | `sudo /opt/filmreel/deploy/restore.sh /var/backups/filmreel/<copy>` |
| See last night's run | `journalctl -u filmreel-nightly` |
| See the app's log | `sudo docker logs filmreel-filmreel-1` |

Settings are in `/etc/filmreel.env`, readable by root only. If memory is short, add the line `JAVA_OPTS=-Xmx192m` there and
run `sudo /opt/filmreel/deploy/set-password.sh`, which restarts the app and logs out every device.

## The copies

They are kept for two weeks in `/var/backups/filmreel` on the server, for a mistake or a damaged database.

Restoring first saves the database that is there. If that one is too damaged to be saved, its files stay in
`/var/lib/filmreel` as `filmreel-before-restore-<date>.db`, until you delete them.

### Copies outside the server

Every night the new copy is also encrypted and sent to Backblaze B2, for the case that the server is lost. Until this is
set up, the copies stay on the server only. If a copy cannot be saved or sent, there is no update that night, and
Healthchecks.io raises the alarm. It does the same when a night does not happen, its update fails or the image is more than
15 days old: GitHub stops the weekly builds after 60 days without a change. Turn them on again under Actions, `CI`.

bookshelf and filmreel share the bucket and the pair of keys, but each has its own key of Backblaze and its own check.
Names in the console of Backblaze may differ slightly from the ones here.

1. **Pair of keys.** On your own computer, install [age](https://github.com/FiloSottile/age#installation) and run
   `age-keygen`. Save all of its output in your password manager. The line with `AGE-SECRET-KEY-` is the private key:
   without it, no copy can ever be opened, and it must never be on the server.
2. **Bucket.** At [Backblaze](https://www.backblaze.com), choose EU Central as the region when signing up, because it cannot be
   changed later. Create a private bucket. In its lifecycle settings, make a rule for all files that hides them after 60
   days and deletes them 30 days after that. Whoever takes over the server could hide the copies early, and then you still
   have 30 days to get them back.
3. **Key of Backblaze.** Create an application key that is limited to this bucket and to the file name prefix
   `filmreel/`, and may only write. The script refuses a key that can read or delete. Should the console not offer such a
   key, the [`b2` tool](https://github.com/Backblaze/B2_Command_Line_Tool) does:
   `b2 key create --bucket <bucket> --name-prefix filmreel/ filmreel-server listBuckets,writeFiles`
4. **Check.** At Healthchecks.io, create the check `filmreel-nightly` with a period of 1 day and a grace time of 2 hours.
5. **Server.** Run the script from the table above. It asks for the public key, the key of Backblaze and the ping URL of
   the check, and sends the first copy at once.

To open such a copy, download it in the console of Backblaze to your own computer and run:

```bash
age -d -i <file-with-private-key> -o filmreel.db <copy>.db.age
```

Then bring `filmreel.db` to the server with `scp` and restore it like any other copy. On a new server, run `setup.sh`
first. The settings in `/etc/filmreel.env` are not part of the copies, so set the password and other keys again.
