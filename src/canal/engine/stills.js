import { live } from './words.js'

const RAISED = ['closed', 'closing', 'opening']
export const raised = (id) => RAISED.includes(live(id)?.status)
export function stillOf(b) {
  const narrow = innerWidth < 821, key = `${raised(b.id) ? 'up' : 'down'}-${document.body.dataset.light}-${narrow ? 'tall' : 'wide'}`
  return { key, set: (narrow ? [780, 1170, 1290] : [1512, 2268, 3024, 3840]).map((x) => `/stills/${b.slug}-${key}-${x}-2.avif ${x}w`).join(', ') }
}
