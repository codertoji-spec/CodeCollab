const origin = 'https://code-collab-woad.vercel.app'
const pages = new Map([
  ['/', {
    title: 'CodeCollab — Real-time Collaborative Code Editor',
    description: 'Pair program online with live cursors and room chat. Write and run code together in 37 languages, including Python, JavaScript and C++, and restore saved versions.',
  }],
  ['/how-it-works', {
    title: 'How it works | CodeCollab',
    description: 'Try an interactive guide to signing in, creating or joining a room, inviting a teammate and running your first Python program in CodeCollab.',
  }],
  ['/help', {
    title: 'Coding Rooms and Pair Programming Help | CodeCollab',
    description: 'Learn how to create a CodeCollab room, invite editors and viewers, run code with a teammate, restore a snapshot or recover your account.',
  }],
  ['/login', {
    title: 'Sign In | CodeCollab',
    description: 'Sign in or create a CodeCollab account to join a coding room, invite teammates and reopen your saved workspaces.',
  }],
  ['/privacy', {
    title: 'Privacy Policy | CodeCollab',
    description: 'Learn how CodeCollab handles account information, shared code, chat messages, cookies and optional analytics.',
  }],
])

// Only these public routes can contribute URLs or text to share previews.
// Never interpolate a request query, room name or callback token.
export function pageHead(pathname, noindex = false) {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  const page = pages.get(path)
  if (!page || noindex) return {
    title: 'CodeCollab',
    tags: [['meta', { name: 'robots', content: 'noindex, nofollow, noarchive, nosnippet' }]],
  }

  const url = origin + path
  const tags = [
    ['link', { rel: 'canonical', href: url }],
    ['meta', { name: 'description', content: page.description }],
  ]
  for (const [key, content] of Object.entries({ url, ...page })) {
    tags.push(['meta', { property: 'og:' + key, content }])
    tags.push(['meta', { name: 'twitter:' + key, content }])
  }
  if (path === '/') {
    const site = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'CodeCollab', url }
    tags.push(['script', { type: 'application/ld+json' }, JSON.stringify(site)])
  }
  return { title: page.title, tags }
}
