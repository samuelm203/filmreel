import { Word } from '@/components/Word'

/**
 * The name of the site as on samuelming.ch: one letter below the other, like the pictures on a film. Above narrow pages they
 * stand side by side.
 */
export function NameWord() {
  return (
    <span className="grid h-full auto-cols-fr grid-flow-col gap-[max(0.3rem,0.8vw)] min-[900px]:auto-rows-fr min-[900px]:grid-flow-row">
      {([...'filmreel'] as ('f' | 'i' | 'l' | 'm' | 'r' | 'e')[]).map((letter, index) => (
        // The I would be a bar at full width.
        <Word key={index} word={letter} transform={letter === 'i' ? 'translate(310 0) scale(0.38 1)' : undefined} />
      ))}
    </span>
  )
}
