import './globals.css'
import { PlayerProvider } from '@/context/PlayerContext'
import { BrowsingMusicProvider } from '@/context/BrowsingMusicContext'
import FloatingPlayer from '@/components/FloatingPlayer'
import AppShell from '@/components/AppShell'
import ReferralTracker from '@/components/ReferralTracker'
import MemberCookieSync from '@/components/MemberCookieSync'

export const metadata = {
  title: 'Human Echo',
  description: 'Music, film, books and stories from independent artists',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PlayerProvider>
          <BrowsingMusicProvider>
            <ReferralTracker />
            <MemberCookieSync />
            <AppShell>{children}</AppShell>
            <FloatingPlayer />
          </BrowsingMusicProvider>
        </PlayerProvider>
      </body>
    </html>
  )
}