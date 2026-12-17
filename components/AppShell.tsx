'use client'

// Renders the global site chrome (Header + Footer) around page content — except
// on promo smart-link pages (/promo/*), which are deliberately bare: just the
// song, email capture and CTA, with no nav/footer pulling visitors away. The
// floating player and invisible trackers stay mounted site-wide (in the layout).

import { usePathname } from 'next/navigation'
import Header from './Header'
import Footer from './Footer'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const bare = pathname?.startsWith('/promo/')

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
