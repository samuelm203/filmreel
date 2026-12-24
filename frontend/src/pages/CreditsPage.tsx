import { Page, PageHeading } from '@/components/Page'

export function CreditsPage() {
  return (
    <Page>
      <PageHeading>Credits</PageHeading>
      <section data-pond="calm" className="surface-pale mt-10 grid max-w-2xl gap-5 p-5 sm:p-7">
        <h2 className="text-5xl">Series and films</h2>
        <p>Names, posters and all other details of the series and films come from TMDB.</p>
        <a href="https://www.themoviedb.org/" className="w-fit underline decoration-2 underline-offset-4 hover:decoration-4">
          {/* The approved logo from https://www.themoviedb.org/about/logos-attribution, which must not be changed. */}
          <img src="/tmdb.svg" alt="" className="mb-3 h-12 w-auto" />
          The Movie Database (TMDB)
        </a>
        {/* TMDB prescribes this sentence, so it keeps its case. */}
        <p className="normal-case">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </section>
    </Page>
  )
}
