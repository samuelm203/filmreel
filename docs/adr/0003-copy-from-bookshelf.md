# Copy from Bookshelf instead of sharing

filmreel is a sister of [Bookshelf](https://github.com/samuelm203/bookshelf) and needs the same pond, login, colour schemes and build. These parts are copied, not shared. A shared package would save double upkeep, but versioning and publishing it is too much work for two apps.

Both repositories are under the Apache License 2.0, so code can be copied in either direction.

## Consequences

- A fix in a copied part may have to be made in both repositories.
- The two apps can develop apart, and one can be changed without testing the other.
- Only what filmreel needs is copied. Parts such as the installable app that works offline are left out until filmreel wants them.

## Update, 2027-01-01

The pond is gone. What is copied now is the look described in [ADR-0005](0005-type-on-blocks-of-colour.md).

## Update, 2027-01-02

The installable app that works offline is now copied as well, but only for reading. The queue with which Bookshelf records without a connection is left out. What differs is that the copy on the device is deleted when it gets too old, because TMDB forbids keeping its data for longer than 6 months.
