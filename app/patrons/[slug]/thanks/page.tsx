import Link from 'next/link'

export const metadata = { title: 'Thank you · The Patron\u2019s Circle' }

export default async function PatronThanks({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return (
    <div style={{ maxWidth: '560px', margin: '0 auto', padding: '120px 48px', textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ fontSize: '40px', marginBottom: '16px' }}>✨</div>
      <div style={{ fontSize: '12px', letterSpacing: '0.2em', textTransform: 'uppercase', color: '#c19a4b', fontWeight: 600, marginBottom: '12px' }}>The Patron&rsquo;s Circle</div>
      <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '34px', color: 'var(--text-primary)', marginBottom: '14px' }}>Thank you for your support</h1>
      <p style={{ color: 'var(--text-secondary)', fontSize: '15px', lineHeight: 1.75, marginBottom: '8px' }}>
        We&rsquo;re confirming your payment with our processor. Once it&rsquo;s verified, your patronage and any rewards will appear in your studio — this usually takes a moment.
      </p>
      <p style={{ color: 'var(--text-muted)', fontSize: '13px', lineHeight: 1.7, marginBottom: '28px' }}>
        A receipt will be sent to your email. The Patron&rsquo;s Circle is reward-based support for original works — not an investment.
      </p>
      <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link href="/patrons/studio" style={{ padding: '12px 24px', borderRadius: '999px', background: '#c19a4b', color: '#1a1205', fontSize: '14px', fontWeight: 700, textDecoration: 'none' }}>Go to my studio</Link>
        <Link href={`/patrons/${slug}`} style={{ padding: '12px 24px', borderRadius: '999px', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}>Back to the production</Link>
      </div>
    </div>
  )
}
