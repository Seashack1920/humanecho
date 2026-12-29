import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Creator Guidelines · Human Echo',
  description: 'How to create and share on Human Echo — including your rights and our originals-only policy.',
}

const h2: React.CSSProperties = { fontFamily: 'Playfair Display, serif', fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', margin: '40px 0 14px' }
const p: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.75, marginBottom: '14px' }
const li: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: '8px' }
const strong: React.CSSProperties = { color: 'var(--text-primary)', fontWeight: 600 }
const a: React.CSSProperties = { color: 'var(--accent-primary)', textDecoration: 'underline' }

export default function GuidelinesPage() {
  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '80px 48px 120px', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '10px', fontWeight: 600 }}>For Creators</div>
      <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '48px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' }}>Creator Guidelines</h1>
      <p style={{ fontSize: '15px', color: 'var(--text-muted)', marginBottom: '8px' }}>Everything you need to know about creating and sharing on Human Echo.</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '40px' }}>Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>

      <h2 style={h2}>Your music, your rights</h2>
      <p style={p}>
        Human Echo is a home for <span style={strong}>original</span> work. When you upload a song (or a
        story, film, or any other work), you&rsquo;re telling us — and the world — that it&rsquo;s yours to share.
      </p>
      <p style={p}>
        <span style={strong}>You may upload a work only if you own or control all the rights in it.</span> For a
        piece of music, that means <span style={strong}>both</span>:
      </p>
      <ul style={{ paddingLeft: '22px', marginBottom: '14px' }}>
        <li style={li}>the <span style={strong}>song itself</span> (the composition — the melody and lyrics), and</li>
        <li style={li}>the <span style={strong}>recording</span> (the master — this specific performance and production).</li>
      </ul>

      <h2 style={h2}>Originals only — for now</h2>
      <p style={p}>
        We don&rsquo;t currently support <span style={strong}>cover songs</span> (your recording of a song
        someone else wrote), because covers require licenses and royalty payments to the original songwriters
        that we aren&rsquo;t set up to handle yet. Please don&rsquo;t upload covers, even of songs you love.
        The same goes for:
      </p>
      <ul style={{ paddingLeft: '22px', marginBottom: '14px' }}>
        <li style={li}><span style={strong}>Samples</span> of other recordings, unless every sample is fully cleared and you can prove it;</li>
        <li style={li}><span style={strong}>Interpolations</span> (re-playing a recognizable part of someone else&rsquo;s song);</li>
        <li style={li}><span style={strong}>Public-domain confusion</span> — &ldquo;it&rsquo;s old&rdquo; is not the same as &ldquo;it&rsquo;s free to use.&rdquo; If you&rsquo;re unsure, ask us at <a style={a} href="mailto:hello@humanechomusic.com">hello@humanechomusic.com</a> before uploading.</li>
      </ul>

      <h2 style={h2}>AI and your work</h2>
      <p style={p}>
        Every release on Human Echo is labeled by how it was made — Human, AI-Assisted, or AI-Generated.
        Choose your label honestly when you upload. Using AI doesn&rsquo;t change the rule above: you still must
        have the rights to everything your work is built from, including any material you fed into an AI tool.
      </p>

      <h2 style={h2}>If a work isn&rsquo;t cleared</h2>
      <p style={p}>
        If we receive a complaint, or we otherwise learn that an upload infringes someone&rsquo;s rights,
        we&rsquo;ll remove it — see our <a style={a} href="/dmca">Copyright &amp; DMCA policy</a>. Accounts that
        repeatedly upload infringing material will be suspended or terminated. Uploading work you don&rsquo;t
        have the rights to can also leave <span style={strong}>you</span> personally liable to the rights-holder —
        so when in doubt, leave it out, or write to us first.
      </p>

      <div style={{ marginTop: '40px', padding: '24px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
        <p style={{ ...p, marginBottom: 0 }}>
          By uploading to Human Echo you agree to these Guidelines and our <a style={a} href="/terms">Terms of Use</a>.
          Questions? Reach us at <a style={a} href="mailto:hello@humanechomusic.com">hello@humanechomusic.com</a>.
        </p>
      </div>

      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '40px', fontStyle: 'italic' }}>
        More guidance — on uploading, Escape Coaches, mood playlists, and profiles — is on the way.
      </p>
    </div>
  )
}
