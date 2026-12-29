import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { ensureStoreOrder, sendStoreDownloadEmail } from '@/lib/storeOrder'

const stripe = new Stripe((process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder'), { apiVersion: '2024-06-20' })

const supabase = createClient(
  (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key')
)

// Patron's Circle: recompute a milestone's raised total + backer count from the
// authoritative ledger (succeeded contributions only). Idempotent, so webhook
// retries, out-of-order delivery and refunds all reconcile to the right number.
async function recomputePatronMilestone(milestoneId: string | null | undefined) {
  if (!milestoneId) return
  const { data: rows } = await supabase
    .from('patron_contributions')
    .select('amount_minor, user_id')
    .eq('milestone_id', milestoneId)
    .eq('status', 'succeeded')
  const raised = (rows || []).reduce((s, r) => s + (r.amount_minor || 0), 0)
  const backers = new Set((rows || []).map(r => r.user_id).filter(Boolean)).size
  await supabase.from('patron_milestones').update({ raised_minor: raised, backer_count: backers }).eq('id', milestoneId)
}

async function recomputePatronReward(rewardId: string | null | undefined) {
  if (!rewardId) return
  const { count } = await supabase
    .from('patron_contributions')
    .select('id', { count: 'exact', head: true })
    .eq('reward_id', rewardId)
    .eq('status', 'succeeded')
  await supabase.from('patron_rewards').update({ claimed: count || 0 }).eq('id', rewardId)
}

export async function POST(req: NextRequest) {
  const body = await req.text()
  const sig  = req.headers.get('stripe-signature')!

  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch (err) {
    console.error('Webhook signature verification failed:', err)
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  try {
    switch (event.type) {

      // ── Subscription created or updated ──────────────────────────────────────
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub0 = event.data.object as Stripe.Subscription
        const userId = sub0.metadata.supabase_user_id
        if (!userId) break

        // Re-fetch the subscription so we act on Stripe's CURRENT status, not a
        // (possibly stale / out-of-order) event payload. This is what prevents an
        // 'incomplete' event from clobbering an already-active member.
        let subscription = sub0
        try { subscription = await stripe.subscriptions.retrieve(sub0.id) } catch {}

        const status  = subscription.status // active, trialing, incomplete, past_due, canceled...
        const priceId = subscription.items.data[0]?.price.id
        const plan    = priceId === process.env.STRIPE_ANNUAL_PRICE_ID ? 'annual' : 'monthly'
        const item    = subscription.items.data[0]
        const periodEndUnix = (item as any)?.current_period_end ?? (subscription as any).current_period_end
        const periodEnd = periodEndUnix ? new Date(periodEndUnix * 1000).toISOString() : null

        const isActive         = status === 'active' || status === 'trialing'
        const terminalInactive = status === 'canceled' || status === 'unpaid' || status === 'incomplete_expired'

        // Writing Room tier from the subscribed price. Creator+ and The Revisionist
        // are higher membership tiers (one price each); base = neither.
        const isRevisionist = !!priceId && (priceId === process.env.STRIPE_REVISIONIST_PRICE_ID || priceId === process.env.STRIPE_REVISIONIST_ANNUAL_PRICE_ID)
        const isCreatorPlus = !!priceId && (priceId === process.env.STRIPE_CREATORPLUS_PRICE_ID || priceId === process.env.STRIPE_CREATORPLUS_ANNUAL_PRICE_ID)
        let membershipTier: string | null = null
        let revisionistAddon = false
        if (isRevisionist) { membershipTier = 'creator_plus'; revisionistAddon = true }
        else if (isCreatorPlus) { membershipTier = 'creator_plus' }

        const updates: any = {
          subscription_status:     status,
          subscription_plan:       plan,
          subscription_id:         subscription.id,
          subscription_period_end: periodEnd,
          updated_at:              new Date().toISOString(),
        }
        // Only flip access on definitive states. Transient states ('incomplete',
        // 'past_due') must NOT downgrade an active member — they resolve via a
        // later event or the invoice.payment_succeeded backstop below.
        if (isActive) { updates.is_subscriber = true; updates.membership_tier = membershipTier; updates.revisionist_addon = revisionistAddon }
        else if (terminalInactive) { updates.is_subscriber = false; updates.membership_tier = null; updates.revisionist_addon = false }

        const { error: updateError } = await supabase.from('profiles').update(updates).eq('id', userId)

        if (updateError) console.error('PROFILE UPDATE FAILED:', updateError)
        else console.log(`Subscription ${event.type} for ${userId}: ${plan} ${status} (is_subscriber=${updates.is_subscriber ?? 'unchanged'})`)
        break
      }

      // ── Subscription cancelled ────────────────────────────────────────────────
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription
        const userId = subscription.metadata.supabase_user_id
        if (!userId) break

        await supabase.from('profiles').update({
          subscription_status:    'canceled',
          subscription_plan:      null,
          is_subscriber:          false,
          membership_tier:        null,
          revisionist_addon:      false,
          subscription_period_end: null,
          updated_at:             new Date().toISOString(),
        }).eq('id', userId)

        console.log(`Subscription cancelled for user ${userId}`)
        break
      }

      // ── Payment succeeded ─────────────────────────────────────────────────────
      case 'invoice.payment_succeeded': {
        const invoice    = event.data.object as Stripe.Invoice
        const customerId = invoice.customer as string

        // Look up user by Stripe customer ID
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('stripe_customer_id', customerId)
          .single()

        if (profile) {
          // Record the payment
          await supabase.from('payments').upsert({
            user_id:        profile.id,
            stripe_invoice_id: invoice.id,
            amount:         (invoice.amount_paid || 0) / 100,
            currency:       invoice.currency,
            status:         'succeeded',
            payment_type:   'subscription',
            created_at:     new Date().toISOString(),
          }, { onConflict: 'stripe_invoice_id', ignoreDuplicates: true })

          // Backstop: a paid subscription invoice means the member IS active,
          // regardless of the order subscription events arrived in.
          if ((invoice as any).subscription) {
            await supabase.from('profiles').update({
              is_subscriber:       true,
              subscription_status: 'active',
              updated_at:          new Date().toISOString(),
            }).eq('id', profile.id)
          }
        }
        break
      }

      // ── Payment failed ────────────────────────────────────────────────────────
      case 'invoice.payment_failed': {
        const invoice    = event.data.object as Stripe.Invoice
        const customerId = invoice.customer as string

        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('stripe_customer_id', customerId)
          .single()

        if (profile) {
          await supabase.from('profiles').update({
            subscription_status: 'past_due',
            updated_at:          new Date().toISOString(),
          }).eq('id', profile.id)
        }
        break
      }

      // ── Checkout completed ────────────────────────────────────────────────────
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        const md = session.metadata || {}

        // One-time track/album purchase (destination charge with 85/15 split).
        // Recorded here so the buyer gains ownership + download access.
        if (session.mode === 'payment' && md.kind === 'purchase') {
          if (!md.supabase_user_id) { console.error('Purchase missing user id'); break }
          const { error: purchaseErr } = await supabase.from('purchases').upsert({
            user_id:           md.supabase_user_id,
            item_type:         md.item_type,
            item_id:           md.item_id,
            artist_id:         md.artist_id,
            amount:            (session.amount_total || 0) / 100,
            stripe_payment_id: session.payment_intent as string,
            status:            'completed',
          }, { onConflict: 'stripe_payment_id', ignoreDuplicates: true })

          if (purchaseErr) console.error('PURCHASE INSERT FAILED:', purchaseErr)
          else console.log(`Purchase recorded: ${md.item_type} ${md.item_id} for user ${md.supabase_user_id}`)
          break
        }

        // Digital product (ebook, etc.) — house content, full amount to Human
        // Echo. Recorded into purchases so the buyer gains download access.
        if (session.mode === 'payment' && md.kind === 'product') {
          if (!md.supabase_user_id) { console.error('Product purchase missing user id'); break }
          const { error: productErr } = await supabase.from('purchases').upsert({
            user_id:           md.supabase_user_id,
            item_type:         'product',
            item_id:           md.item_id,
            artist_id:         null,
            amount:            (session.amount_total || 0) / 100,
            stripe_payment_id: session.payment_intent as string,
            status:            'completed',
          }, { onConflict: 'stripe_payment_id', ignoreDuplicates: true })

          if (productErr) console.error('PRODUCT PURCHASE INSERT FAILED:', productErr)
          else console.log(`Product purchase recorded: ${md.item_id} for user ${md.supabase_user_id}`)
          break
        }

        // Standalone storefront (guest, no account): record the order and email
        // the buyer a token download link. HE is the merchant of record.
        if (session.mode === 'payment' && md.kind === 'store_guest') {
          try {
            const res = await ensureStoreOrder(session)
            const order = res?.order
            if (order && order.email && !order.emailed_at) {
              await sendStoreDownloadEmail(order, res?.productTitle || '')
              await supabase.from('store_orders').update({ emailed_at: new Date().toISOString() }).eq('id', order.id)
            }
          } catch (e) { console.error('Store order/email failed:', e) }
          break
        }

        // Shop product (artist shops, guest checkout): finalise the pre-recorded
        // order — mark it paid and capture the buyer's email + shipping. The email
        // is the funnel entry point (buying = joining). Printify fulfilment is a
        // later pass; the order sits 'unfulfilled' until then.
        if (session.mode === 'payment' && md.kind === 'shop_product') {
          try {
            const email = session.customer_details?.email || session.customer_email || null
            const ship  = (session as any).shipping_details || (session as any).shipping || null
            const { error: shopErr } = await supabase.from('shop_orders').update({
              status:            'paid',
              email,
              shipping:          ship ? (ship.address ? ship : { address: ship }) : null,
              amount:            (session.amount_total || 0) / 100,
              stripe_payment_id: session.payment_intent as string,
              updated_at:        new Date().toISOString(),
            }).eq('stripe_session_id', session.id)
            if (shopErr) console.error('SHOP ORDER UPDATE FAILED:', shopErr)
            else console.log(`Shop order paid: ${md.product_name} (${email})`)
            // TODO (fulfilment pass): if md.printify_* present and PRINTIFY_API_KEY
            // is configured, submit the order to Printify here and store printify_order_id.
          } catch (e) { console.error('Shop order finalise failed:', e) }
          break
        }

        // Tip (free-content support): 100% to the artist, no platform fee.
        // Tips may be anonymous, so user id is optional here.
        if (session.mode === 'payment' && md.kind === 'tip') {
          const { error: tipErr } = await supabase.from('tips').upsert({
            user_id:           md.supabase_user_id || null,
            artist_id:         md.artist_id,
            item_type:         md.item_type || null,
            item_id:           md.item_id || null,
            amount:            (session.amount_total || 0) / 100,
            stripe_payment_id: session.payment_intent as string,
            status:            'completed',
          }, { onConflict: 'stripe_payment_id', ignoreDuplicates: true })

          if (tipErr) console.error('TIP INSERT FAILED:', tipErr)
          else console.log(`Tip recorded: $${(session.amount_total || 0) / 100} to artist ${md.artist_id}`)
          break
        }

        // Patron's Circle pledge (reward-based support to the platform). Account-first,
        // so supabase_user_id is always present. The contribution ledger is authoritative;
        // we derive milestone/reward progress from it (idempotent on retries).
        if (session.mode === 'payment' && md.kind === 'patron_pledge') {
          if (!md.supabase_user_id || !md.campaign_id || !md.milestone_id) { console.error('Patron pledge missing ids'); break }

          // Idempotency log keyed on the Stripe event id.
          await supabase.from('patron_payment_events').upsert(
            { stripe_event_id: event.id, event_type: event.type },
            { onConflict: 'stripe_event_id', ignoreDuplicates: true }
          )

          await supabase.from('patron_contributions').upsert({
            campaign_id:  md.campaign_id,
            milestone_id: md.milestone_id,
            reward_id:    md.reward_id || null,
            user_id:      md.supabase_user_id,
            backer_email: session.customer_details?.email || session.customer_email || null,
            backer_name:  session.customer_details?.name || null,
            amount_minor: session.amount_total || 0,
            currency:     session.currency || 'usd',
            status:       'succeeded',
            stripe_session_id:     session.id,
            stripe_payment_intent: session.payment_intent as string,
            is_anonymous:   md.is_anonymous === '1',
            recognition_name: md.recognition_name || null,
            message:        md.backer_message || null,
          }, { onConflict: 'stripe_session_id', ignoreDuplicates: true })

          const { data: contrib } = await supabase.from('patron_contributions').select('id').eq('stripe_session_id', session.id).maybeSingle()

          // Grant the reward entitlement (idempotent on contribution+reward).
          if (contrib && md.reward_id) {
            await supabase.from('patron_entitlements').upsert(
              { user_id: md.supabase_user_id, contribution_id: contrib.id, reward_id: md.reward_id, state: 'granted' },
              { onConflict: 'contribution_id,reward_id', ignoreDuplicates: true }
            )
          }

          // A patron follows the production.
          await supabase.from('patron_follows').upsert(
            { user_id: md.supabase_user_id, campaign_id: md.campaign_id },
            { onConflict: 'user_id,campaign_id', ignoreDuplicates: true }
          )

          await recomputePatronMilestone(md.milestone_id)
          await recomputePatronReward(md.reward_id)
          console.log(`Patron pledge recorded: $${(session.amount_total || 0) / 100} to campaign ${md.campaign_id}`)
          break
        }

        // Subscription checkout: save the Stripe customer ID for the portal.
        if (md.supabase_user_id && session.customer) {
          await supabase.from('profiles').update({
            stripe_customer_id: session.customer as string,
          }).eq('id', md.supabase_user_id)
        }
        break
      }

      // ── Artist Connect onboarding completed ──────────────────────────────────
      case 'account.updated': {
        const account = event.data.object as Stripe.Account
        const artistId = account.metadata?.artist_id
        if (!artistId) break
        // Stripe considers the account ready when it can accept charges and receive payouts
        const isReady = account.charges_enabled && account.payouts_enabled
        const { error: onboardErr } = await supabase
          .from('artists')
          .update({ stripe_onboarded: isReady })
          .eq('id', artistId)
        if (onboardErr) {
          console.error('Failed to update stripe_onboarded:', onboardErr)
        } else {
          console.log(`Artist ${artistId} onboarding status: ${isReady ? 'COMPLETE' : 'incomplete'}`)
        }
        break
      }

      // ── Refund (Patron's Circle reconciliation) ──────────────────────────────
      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge
        const pi = charge.payment_intent as string
        if (!pi) break
        const { data: contrib } = await supabase
          .from('patron_contributions')
          .select('id, milestone_id, reward_id, status')
          .eq('stripe_payment_intent', pi)
          .maybeSingle()
        if (!contrib) break // not a patron pledge — ignore

        const refundId = charge.refunds?.data?.[0]?.id || `${charge.id}_refund`
        await supabase.from('patron_refunds').upsert(
          { contribution_id: contrib.id, stripe_refund_id: refundId, amount_minor: charge.amount_refunded || 0, status: 'refunded' },
          { onConflict: 'stripe_refund_id', ignoreDuplicates: true }
        )
        await supabase.from('patron_contributions').update({ status: 'refunded' }).eq('id', contrib.id)
        await supabase.from('patron_entitlements').update({ state: 'revoked' }).eq('contribution_id', contrib.id)
        await recomputePatronMilestone(contrib.milestone_id)
        await recomputePatronReward(contrib.reward_id)
        console.log(`Patron pledge refunded: contribution ${contrib.id}`)
        break
      }

      default:
        console.log(`Unhandled event type: ${event.type}`)
    }
  } catch (err) {
    console.error('Webhook handler error:', err)
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
