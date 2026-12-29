import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

const stripe = new Stripe((process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder'), { apiVersion: '2024-06-20' })

// Service role for authoritative server-side reads (campaign/milestone/reward).
const supabase = createClient(
  (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key')
)

// Pledge bounds (dollars). Server-enforced — never trust the client.
const MIN_USD = 5
const MAX_USD = 10000

// Global kill-switch. Patron checkout is OFF unless explicitly enabled; this
// guards the directly-callable route independently of any UI flag.
function checkoutEnabled() {
  const v = (process.env.PATRON_CHECKOUT || '').toLowerCase()
  return v === 'on' || v === 'test' || v === 'live'
}

export async function POST(req: NextRequest) {
  try {
    if (!checkoutEnabled()) {
      return NextResponse.json({ error: 'Patron support is not open yet.' }, { status: 403 })
    }

    const { campaignId, milestoneId, rewardId, amount, userId, email, recognitionName, isAnonymous, message } = await req.json()

    // Account-first: a signed-in user is required so patronage + rewards attach.
    if (!userId || !email) return NextResponse.json({ error: 'Please sign in to become a patron.' }, { status: 401 })
    if (!campaignId || !milestoneId) return NextResponse.json({ error: 'Missing campaign or milestone.' }, { status: 400 })

    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt < MIN_USD) return NextResponse.json({ error: `Minimum pledge is $${MIN_USD}.` }, { status: 400 })
    if (amt > MAX_USD) return NextResponse.json({ error: `Maximum pledge is $${MAX_USD.toLocaleString()}.` }, { status: 400 })

    // Campaign must be published AND funding-enabled.
    const { data: campaign } = await supabase
      .from('patron_campaigns')
      .select('id, slug, title, status, funding_enabled')
      .eq('id', campaignId)
      .maybeSingle()
    if (!campaign || campaign.status !== 'published' || !campaign.funding_enabled) {
      return NextResponse.json({ error: 'This production is not accepting patron support right now.' }, { status: 400 })
    }

    // Milestone must belong to the campaign and be open (active/current).
    const { data: milestone } = await supabase
      .from('patron_milestones')
      .select('id, campaign_id, title, status, is_current')
      .eq('id', milestoneId)
      .maybeSingle()
    if (!milestone || milestone.campaign_id !== campaign.id || !(milestone.status === 'active' || milestone.is_current)) {
      return NextResponse.json({ error: 'That milestone is not open for support.' }, { status: 400 })
    }

    // Reward (optional) must belong to the campaign, be active, and be covered.
    let reward: any = null
    if (rewardId) {
      const { data: r } = await supabase
        .from('patron_rewards')
        .select('id, campaign_id, title, min_minor, capacity, claimed, status')
        .eq('id', rewardId)
        .maybeSingle()
      if (!r || r.campaign_id !== campaign.id || r.status !== 'active') {
        return NextResponse.json({ error: 'That reward is not available.' }, { status: 400 })
      }
      if (Math.round(amt * 100) < r.min_minor) {
        return NextResponse.json({ error: 'Your amount is below this reward tier.' }, { status: 400 })
      }
      if (r.capacity != null && r.claimed >= r.capacity) {
        return NextResponse.json({ error: 'That reward is fully claimed.' }, { status: 400 })
      }
      reward = r
    }

    const amountCents = Math.round(amt * 100)
    const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanechomusic.com').replace(/\/$/, '')

    const metadata: Record<string, string> = {
      kind: 'patron_pledge',
      campaign_id: campaign.id,
      milestone_id: milestone.id,
      reward_id: reward?.id || '',
      supabase_user_id: userId,
      recognition_name: (recognitionName || '').slice(0, 80),
      is_anonymous: isAnonymous ? '1' : '0',
      backer_message: (message || '').slice(0, 300),
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      submit_type: 'pay',
      customer_email: email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: amountCents,
          product_data: {
            name: `Patron support — ${campaign.title}`,
            description: `${milestone.title}${reward ? ` · ${reward.title}` : ''}`,
          },
        },
      }],
      payment_intent_data: { metadata },
      success_url: `${SITE}/patrons/${campaign.slug}/thanks?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE}/patrons/${campaign.slug}`,
      metadata,
    })

    return NextResponse.json({ url: session.url, sessionId: session.id })
  } catch (err) {
    console.error('Patron checkout error:', err)
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
