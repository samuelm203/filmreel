# Share the server of Bookshelf

filmreel runs on the free Oracle Cloud server of [Bookshelf](https://github.com/samuelm203/bookshelf/blob/main/docs/adr/0003-host-on-an-oracle-free-server.md), which has 1 GB of memory. A second free server would have kept the two apart, but it is one more machine to set up and keep up to date, and the memory is enough for both.

Before filmreel was installed, a second copy of Bookshelf stood in for it, because both are built the same way. Measured on 2026-12-24:

| | Bookshelf alone | With the copy | Limit |
|---|---|---|---|
| Memory available | 513 MB | 434 MB | at least 150 MB |
| Swap in use | 160 MB | 226 MB | none |
| Swapping while in use | not measured | close to 0, except for one interval of 5 seconds | close to 0 |
| Ran out of memory | not checked | no | no |

The copy took 152 MB. The limit of 150 MB is a rule of thumb.

The copy had only just been started, and that day's update found nothing new to download. How the memory looks after a night with both apps, and during the update to a new version, was not known when this was decided.

## Consequences

- Only the Caddy of Bookshelf has ports 80 and 443, so the address of filmreel is in the `Caddyfile` of that repository. While that Caddy is down, neither site can be reached.
- Data, settings, containers, scripts and the nightly job are separate. filmreel can stop or fail without harm to Bookshelf.
- The nightly job of filmreel runs an hour after that of Bookshelf, so the two do not need memory at the same time.
- Should memory run short, `JAVA_OPTS=-Xmx192m` in `/etc/filmreel.env` limits filmreel. If that is not enough, it moves to a server of its own, which the scripts in `deploy/` can set up as well.
- Losing the server loses the data of both apps, because the nightly copies are on it too.
