# A year in review on cards

The maintainer wanted to look back on a year (2027-01-02). He chose cards to tap through over one long page.

- **Only the Owner sees it**, because Visitors are not told ratings or when something was finished.
- **The server works it out**, so that the rules of the statistics stand in one place. Nothing is stored, so correcting a
  Viewing also changes the reviews of past years.
- **The current year gets one in December**, when it is called "so far". It is compared with the year before only once it is
  over.
- **The shelf or reel points to it in December and January.** For the rest of the year it is opened from the statistics.
- **Nothing moves on by itself.** Cards change by tapping, with the arrow keys or with the buttons below.
- **A card with nothing to say is left out.** What stood out needs something to stand out from, and a favourite has at least
  four stars.
- **New Seasons** stand in the month they were finished and count towards the hours, but not as a series again, as in the
  statistics.

Consequences:

- `Cards.tsx` and `LookBack.tsx` are the same in Bookshelf and Filmreel but for the room of the Timer, so a fix may have to
  be made in both.
- The installed app keeps every review on the device, see `device-copy.ts`.
