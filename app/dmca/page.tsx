import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Copyright & DMCA · Human Echo',
  description: 'How to report copyright infringement on Human Echo, our takedown and counter-notice process, and our repeat-infringer policy.',
}

const h2: React.CSSProperties = { fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: '36px 0 12px' }
const p: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.75, marginBottom: '14px' }
const li: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: '8px' }
const strong: React.CSSProperties = { color: 'var(--text-primary)', fontWeight: 600 }
const a: React.CSSProperties = { color: 'var(--accent-primary)', textDecoration: 'underline' }

export default function DmcaPage() {
  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '80px 48px 120px', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '10px', fontWeight: 600 }}>Legal</div>
      <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '48px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' }}>Copyright &amp; DMCA</h1>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '28px' }}>Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>

      <p style={p}>
        Human Echo respects the intellectual-property rights of others and expects everyone who uses Human Echo
        to do the same. We respond to clear notices of alleged copyright infringement under the U.S. Digital
        Millennium Copyright Act (&ldquo;DMCA&rdquo;).
      </p>

      <h2 style={h2}>Reporting infringement</h2>
      <p style={p}>
        If you believe material on Human Echo infringes a copyright you own or control, send a written notice to
        our Designated Agent that includes <span style={strong}>all</span> of the following (these are the
        elements the DMCA requires — 17 U.S.C. § 512(c)(3)):
      </p>
      <ol style={{ paddingLeft: '22px', marginBottom: '14px' }}>
        <li style={li}>Your physical or electronic <span style={strong}>signature</span> (your full legal name typed is fine);</li>
        <li style={li}><span style={strong}>Identification of the copyrighted work</span> you say has been infringed (e.g. the title and, if possible, a link to the original);</li>
        <li style={li}><span style={strong}>Identification of the infringing material</span> and enough detail for us to find it — ideally the URL(s) on Human Echo;</li>
        <li style={li}>Your <span style={strong}>contact information</span> — name, mailing address, phone, and email;</li>
        <li style={li}>A statement that you have a <span style={strong}>good-faith belief</span> that the use is not authorized by the copyright owner, its agent, or the law; and</li>
        <li style={li}>A statement, <span style={strong}>under penalty of perjury</span>, that the information in your notice is accurate and that you are the copyright owner or authorized to act on its behalf.</li>
      </ol>

      <div style={{ padding: '20px 24px', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', marginBottom: '20px' }}>
        <div style={{ fontSize: '12px', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: 600 }}>Designated Agent</div>
        <div style={{ fontSize: '15px', color: 'var(--text-primary)', lineHeight: 1.7 }}>
          Human Echo Music — Copyright Agent<br />
          Email: <a style={a} href="mailto:hello@humanechomusic.com">hello@humanechomusic.com</a><br />
          Mailing address available on request.
        </div>
      </div>

      <p style={p}>
        We will remove or disable access to material that is the subject of a complete and valid notice, and
        we&rsquo;ll make a reasonable effort to notify the person who posted it.
      </p>
      <p style={p}>
        <span style={strong}>False claims cut both ways.</span> Under § 512(f), anyone who knowingly
        misrepresents that material is infringing (or was removed by mistake) may be liable for damages. Please
        be sure before you file.
      </p>

      <h2 style={h2}>Counter-notice</h2>
      <p style={p}>
        If your material was removed and you believe that was a mistake or misidentification, you may send our
        Designated Agent a counter-notice that includes (17 U.S.C. § 512(g)(3)):
      </p>
      <ol style={{ paddingLeft: '22px', marginBottom: '14px' }}>
        <li style={li}>Your <span style={strong}>signature</span>;</li>
        <li style={li}><span style={strong}>Identification of the removed material</span> and the location where it appeared before removal;</li>
        <li style={li}>A statement <span style={strong}>under penalty of perjury</span> that you have a good-faith belief the material was removed as a result of mistake or misidentification; and</li>
        <li style={li}>Your name, address, and phone number, a statement that you <span style={strong}>consent to the jurisdiction of the federal district court</span> for your address (or, if outside the U.S., any district in which Human Echo may be found), and that you will <span style={strong}>accept service of process</span> from the party who filed the original notice (or its agent).</li>
      </ol>
      <p style={p}>
        If we receive a valid counter-notice, we may restore the material in 10–14 business days unless the
        original complainant notifies us that they&rsquo;ve filed a court action to keep it down.
      </p>

      <h2 style={h2}>Repeat infringers</h2>
      <p style={p}>
        We will, in appropriate circumstances, suspend or terminate the accounts of users who repeatedly
        infringe or are repeatedly alleged to infringe the rights of others.
      </p>

      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '32px', lineHeight: 1.7 }}>
        See also our <a style={a} href="/guidelines">Creator Guidelines</a> and <a style={a} href="/terms">Terms of Use</a>.
      </p>
    </div>
  )
}
