import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Terms of Use · Human Echo',
  description: 'The terms that govern uploading to and using Human Echo, including creator rights, warranties, and our repeat-infringer policy.',
}

const h2: React.CSSProperties = { fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: '36px 0 12px' }
const p: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.75, marginBottom: '14px' }
const li: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: '8px' }
const strong: React.CSSProperties = { color: 'var(--text-primary)', fontWeight: 600 }
const a: React.CSSProperties = { color: 'var(--accent-primary)', textDecoration: 'underline' }

export default function TermsPage() {
  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '80px 48px 120px', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '10px', fontWeight: 600 }}>Legal</div>
      <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '48px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' }}>Terms of Use</h1>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '28px' }}>Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>

      <p style={p}>
        These terms govern your use of Human Echo. The sections below cover the content you upload and the
        rights involved; additional terms (accounts, payments, acceptable use) are being finalized and will be
        added here before public launch. By uploading to or using Human Echo, you agree to these terms.
      </p>

      <h2 style={h2}>Your content and the rights you grant</h2>

      <p style={p}><span style={strong}>You keep ownership.</span> You retain all ownership of the music,
        writing, artwork, video, and other material you upload (&ldquo;Your Content&rdquo;). We don&rsquo;t claim
        ownership of Your Content.</p>

      <p style={p}><span style={strong}>License to Human Echo.</span> So that we can run the service, you grant
        Human Echo a worldwide, non-exclusive, royalty-free license to host, store, reproduce, stream, publicly
        perform and display, excerpt (for previews and promotion), distribute, and — where you&rsquo;ve enabled
        sales — sell Your Content on and through the Human Echo platform and our marketing of it. This license
        lasts while Your Content is on the service and for a reasonable wind-down period after you remove it or
        we take it down. It does not let us license Your Content to unrelated third parties for their own use
        without your permission.</p>

      <p style={p}><span style={strong}>Your promises about Your Content.</span> Each time you upload, you
        represent and warrant that:</p>
      <ul style={{ paddingLeft: '22px', marginBottom: '14px' }}>
        <li style={li}>You <span style={strong}>own or control all rights</span> necessary to upload Your Content and to grant the license above — including, for music, both the composition and the sound recording;</li>
        <li style={li}>Your Content is <span style={strong}>original to you</span> and is <span style={strong}>not a cover, sample, interpolation, or other use of anyone else&rsquo;s copyrighted work</span>, except to the extent Human Echo expressly permits it and you have obtained and can document all required licenses;</li>
        <li style={li}>Your Content does not infringe or violate any third party&rsquo;s copyright, trademark, publicity, privacy, or other rights;</li>
        <li style={li}>Any collaborators, featured performers, writers, or other contributors have been paid and credited as required and have authorized this upload;</li>
        <li style={li}>All information you give us about Your Content (including its creation method / AI disclosure and any songwriter or rights credits) is accurate; and</li>
        <li style={li}>Your Content complies with these Terms and our <a style={a} href="/guidelines">Creator Guidelines</a>.</li>
      </ul>

      <p style={p}><span style={strong}>Indemnification.</span> You will defend, indemnify, and hold harmless
        Human Echo and its owners, employees, and agents from and against any claims, damages, liabilities,
        costs, and expenses (including reasonable attorneys&rsquo; fees) arising out of or related to (i) Your
        Content, (ii) your breach of the promises above, or (iii) your violation of any law or third-party right.
        We may control the defense of any such claim at your expense, and you won&rsquo;t settle any claim in a
        way that affects us without our written consent.</p>

      <p style={p}><span style={strong}>Our right to remove and to curate.</span> We may remove, restrict, or
        decline to feature any content at our discretion — including content we believe may infringe someone&rsquo;s
        rights or breach these Terms — with or without notice. Featuring or promoting content on Human Echo&rsquo;s
        own pages is our editorial choice and is not an endorsement or verification of the uploader&rsquo;s rights.</p>

      <p style={p}><span style={strong}>Repeat infringers.</span> We maintain and enforce a policy of suspending
        or terminating, in appropriate circumstances, the accounts of users who repeatedly infringe or are
        repeatedly alleged to infringe the copyrights or other intellectual-property rights of others. See our
        <a style={a} href="/dmca"> Copyright &amp; DMCA policy</a>.</p>

      <p style={p}><span style={strong}>No legal advice.</span> Nothing on Human Echo is legal advice. You are
        responsible for understanding and complying with the laws that apply to your work, including music
        licensing.</p>

      <div style={{ marginTop: '40px', padding: '24px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
        <p style={{ ...p, marginBottom: 0 }}>
          Questions about these terms? Reach us at <a style={a} href="mailto:hello@humanechomusic.com">hello@humanechomusic.com</a>.
        </p>
      </div>
    </div>
  )
}
