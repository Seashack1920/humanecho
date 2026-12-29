'use client'

// Renders the global site chrome (Header + Footer) around page content — except
// on share / smart-link pages, which are deliberately bare: just the content,
// email capture and CTA, with no nav/footer pulling visitors away. Bare pages:
//   /promo/*     single-song smart links
//   /playlist/*  shared personal playlists
//   /radio/*     shared specialty albums / DJ shows
// The floating player and invisible trackers stay mounted site-wide (in the layout).

import { usePathname } from 'next/navigation'
import Header from './Header'
import Footer from './Footer'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const bare = pathname?.startsWith('/promo/') ||
    pathname?.startsWith('/playlist/') ||
    pathname?.startsWith('/radio/')

  if (bare) {
    // No header → no top offset needed; keep bottom clearance for the floating player.
    return <main style={{ paddingBottom: '100px' }}>{children}</main>
  }

  return (
    <>
      <Header />
      <main style={{ paddingTop: '70px', paddingBottom: '100px' }}>{children}</main>
      <Footer />
    </>
  )
}
