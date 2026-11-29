import { z } from 'zod'
import overviewsJson from './overviews.json'

const OverviewSchema = z.object({ text: z.string().min(1), followups: z.array(z.string().min(1)).length(3) })

export const OverviewsSchema = z.object({
  version: z.literal(1),
  note: z.string(),
  entries: z.record(z.string(), z.record(z.string(), OverviewSchema)),
})

export type Overview = z.infer<typeof OverviewSchema>

export const overviews = OverviewsSchema.parse(overviewsJson)

/** Static-first: a planet click shows this instantly and spends zero LLM tokens. */
export const getOverview = (bodyId: string, tierId: string): Overview | undefined => overviews.entries[bodyId]?.[tierId]
