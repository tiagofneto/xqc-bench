import clips from '../../data/clips.json'
import features from '../../data/features.json'

// Start the one visible poster while the rest of the app initializes.
// Never fetch footage, other covers or a filename supplied in a URL.
const path = location.hash.replace(/^#\/?/, '').split('?')[0]
const id = path.startsWith('clips/') ? path.slice(6) : ''
const poster = !path
  ? './featured/' + features[0].id + '.webp'
  : clips.some((c) => c.id === id)
    ? './covers/' + id + '.webp'
    : null
if (poster && location.protocol !== 'file:') {
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'image'
  link.fetchPriority = 'high'
  link.href = poster
  document.head.append(link)
}
