import { describe, expect, it } from 'vitest'
import { wrapText } from './postcard'

describe('postcard caption wrap', () => {
  const measure = (s: string) => s.length

  it('breaks at word boundaries within the width', () => {
    expect(wrapText('On Proxima Centauri b, looking at Proxima Centauri', 20, measure)).toEqual(['On Proxima Centauri', 'b, looking at', 'Proxima Centauri'])
  })

  it('keeps a word longer than the line whole', () => {
    expect(wrapText('a supercalifragilistic b', 5, measure)).toEqual(['a', 'supercalifragilistic', 'b'])
  })

  it('leaves short lines alone', () => {
    expect(wrapText('On Mars', 40, measure)).toEqual(['On Mars'])
  })
})
