# Choosing an email provider

<!-- cspell:ignore Brevo Postmark Mailgun MailChannels SendGrid aws4fetch DMARC DKIM CFBL -->

Research for issue #8. The decision is recorded in [PLAN.md](../../PLAN.md).

Checked 2026-12-12 against each provider's own pricing and docs pages, unless a
note says otherwise. Prices are USD per month.

## Summary

Use **Cloudflare Email Service** (the `send_email` binding). The Workers Paid
plan we already pay for includes 3,000 emails a month, sends to the owner's own
verified address are free, and the binding needs no API key. It has two catches:
it's still in public beta, and its FAQ says it's for transactional email only.
Build the sender behind a small interface so Amazon SES or Resend can replace it
without touching callers. Recheck the policy before opening sign-ups to the
public.

## What we need

- An HTTP API or binding a Worker can call. Workers can't easily speak raw SMTP.
- One-click unsubscribe (RFC 8058): our own `List-Unsubscribe` and
  `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers, pointing to our
  unsubscribe endpoint.
- Bounce and complaint events, and a suppression list, so we stop mailing dead
  or unhappy addresses.
- A policy that allows notifications to opted-in subscribers. These are sent to
  many people at once about the same meeting, so some providers count them as
  bulk or broadcast mail, not transactional.
- Fits the $25 a month budget, alongside D1, R2 and transcription.

## Expected volume

### Meetings per month

Estimates from the bodies in [LOCAL_BODIES.md](../../LOCAL_BODIES.md).

| Body                                     | Meetings / month | Basis                                                                   |
| ---------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| Happy Valley City Council                | 4                | 1st and 3rd Tuesdays, work session plus regular meeting                 |
| Happy Valley Planning Commission         | 2                | about twice a month                                                     |
| Happy Valley Urban Renewal Agency        | 0.5              | occasional                                                              |
| North Clackamas School District Board    | 3                | about 2 board meetings plus executive sessions                          |
| Clackamas BCC business meetings          | 4                | about weekly                                                            |
| Clackamas BCC policy and issues sessions | 8                | one meeting node per topic, often several per Tuesday                   |
| C4 and its Metro Subcommittee            | 2                | monthly each                                                            |
| HACC, WES, NCPRD (joint with the BCC)    | 0                | counted in BCC meetings; NCPRD's own meetings are rare and ignored here |
| **Total**                                | **about 25**     |                                                                         |

### Emails per subscriber

- Each meeting sends about 2 emails to each follower: an upcoming-meeting
  notice, and a notice when documents or minutes are posted.
- A typical subscriber follows 3 bodies. Weighted toward the busy BCC, assume
  about 12 meetings a month: 12 × 2 = **24 emails per subscriber per month**.
- Plus one double opt-in confirmation per new sign-up, and admin failure alerts
  to the owner (assume about 30 a month).

### Monthly totals

| Tier              | Arithmetic                                                      | Emails / month |
| ----------------- | --------------------------------------------------------------- | -------------- |
| Owner only        | follows everything: 25 × 2 = 50, plus 30 alerts                 | about 80       |
| 100 subscribers   | 100 × 24 = 2,400, plus about 20 confirmations and 30 alerts     | about 2,500    |
| 1,000 subscribers | 1,000 × 24 = 24,000, plus about 200 confirmations and 30 alerts | about 24,000   |

Use a range of 20,000 to 30,000 for 1,000 subscribers: how many follow the BCC
moves it most.

**Daily peaks matter more than monthly totals on free tiers.** A Tuesday with a
BCC business meeting and four policy sessions can send 5 or more notices to
every BCC follower in one day. At 100 subscribers, a 100-a-day cap is easy to
hit. Sending one daily digest per subscriber instead of one email per meeting
would cut volume roughly in half and smooth the peaks.

## Comparison

"Workers" means callable from a Worker with `fetch` or a binding. Costs use the
volumes above. "Not checked" means the provider's page didn't say, or wasn't
read for this.

| Provider                 | Free tier                                                                            | Owner only (~80) | 100 subs (~2,500)                        | 1,000 subs (~24,000)                            | Workers                                                     | Unsubscribe headers                                                                | Allows subscriber notifications?                                  |
| ------------------------ | ------------------------------------------------------------------------------------ | ---------------- | ---------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Cloudflare Email Service | Sends to verified addresses free on any plan; 3,000/month included with Workers Paid | $0               | $0 (within 3,000)                        | about $7.35 (21,000 × $0.35 / 1,000)            | Native `send_email` binding; REST API too                   | Both allowlisted; we set them. Not added by Cloudflare                             | FAQ: "transactional email only". Gray area, see below             |
| Amazon SES               | No permanent free tier; new accounts get up to $200 credits for 6 months             | about $0.01      | about $0.25                              | about $2.40                                     | HTTP API with SigV4 signing (e.g. `aws4fetch`); not checked | Can set custom headers (not checked this pass)                                     | Yes: production access form offers "Marketing" or "Transactional" |
| Resend                   | 3,000/month, max 100/day                                                             | $0               | $0 only if no day tops 100; else $20 Pro | $20 (Pro, 50,000/month)                         | REST + official Node SDK; Workers guide exists              | Set via `headers`; docs show RFC 8058 one-click                                    | Yes, with explicit opt-in and unsubscribe within 7 days           |
| Postmark                 | 100/month, no overage                                                                | $0 (just fits)   | $15 (Basic, 10,000)                      | about $35 (Pro: $16.50 + 14 × $1.30)            | REST; not checked for SDK                                   | Broadcast streams add RFC 8058 headers automatically; own headers on transactional | Yes, on a separate Broadcast stream at the same price             |
| Mailgun                  | 3,000/month, max 100/day                                                             | $0               | $0 if no day tops 100; else $15          | $35 (Foundation, 50,000)                        | REST; not checked                                           | Not checked                                                                        | Not checked                                                       |
| MailChannels             | 100/day (about 3,000/month), no overage                                              | $0               | $0 if no day tops 100; else from $10     | price not shown on page                         | REST (the old free Workers path ended 2024-08-31)           | Has an unsubscribe docs page; not read                                             | Not checked                                                       |
| SendGrid                 | None: 60-day trial at 100/day, then paid                                             | $19.95           | $19.95                                   | $19.95 (Essentials, 50,000–100,000)             | REST; not checked                                           | Not checked                                                                        | Not checked                                                       |
| Brevo                    | 300/day, forever                                                                     | $0               | $0 if no day tops 300                    | from $9 (5,000 sends); higher tiers not checked | REST; not checked                                           | Not checked                                                                        | Marketing platform, so likely yes; not checked                    |

Over-budget or weaker fits: SendGrid (no free tier, $19.95 minimum), Postmark at
1,000 subscribers ($35), Mailgun at 1,000 subscribers ($35).

### Deliverability features

| Provider   | SPF / DKIM / DMARC                                                                                                                                               | IPs                                                 | Bounces and complaints                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare | Added automatically when the domain is onboarded: MX, SPF and DKIM on `cf-bounce.<domain>`, and DMARC on `_dmarc` if none exists. **DNS must be on Cloudflare.** | Shared, managed; dedicated IPs not mentioned        | Automatic suppression list (hard bounces, complaints). Delivered, bounced, failed and complained events published to a Queue. |
| Amazon SES | DKIM records to add at any DNS host (not re-checked)                                                                                                             | Shared; dedicated $24.95/IP/month                   | Account-level suppression list; event notifications (not re-checked)                                                          |
| Resend     | DNS records at any host (not re-checked)                                                                                                                         | Shared; dedicated $30/month, Scale plan only        | Bounced and complained webhooks; must stay under 4% bounces and 0.08% complaints                                              |
| Postmark   | DNS records at any host (not re-checked)                                                                                                                         | Shared; dedicated $50/IP, from 300,000 emails/month | Managed unsubscribes on Broadcast streams; webhooks not re-checked                                                            |

## Cloudflare Email Service in detail

- **Status**: public beta since 2026-04-16. On 2026-11-24 it opened to the
  Workers Free plan, but only for verified destination addresses. Sending to
  anyone else needs Workers Paid, which we already have.
- **Pricing**: Workers Paid includes 3,000 emails a month, then $0.35 per 1,000.
  Sends to verified destination addresses are free and don't count. Sends
  blocked by the suppression list don't count either.
- **Limits**: new accounts start with "a conservative daily quota" that grows
  over time; over it, the binding throws `E_DAILY_LIMIT_EXCEEDED`. 50 recipients
  per email. 25 MiB per message.
- **Binding**: add `"send_email": [{ "name": "EMAIL" }]` to the Wrangler config
  and call `env.EMAIL.send({ to, from, subject, text, html, headers })`. No API
  key, so no secret to store.
- **Headers**: `List-Unsubscribe` (HTTPS or `mailto:` only) and
  `List-Unsubscribe-Post` (exactly `List-Unsubscribe=One-Click`) are on the
  allowlist. Cloudflare doesn't add its own. It adds `CFBL-*` complaint feedback
  headers.
- **Events**: delivery, bounce and complaint events can be sent to a Queue,
  which fits the Queues we already plan to use.
- **Policy, the gray area**: the FAQ answers "Can I use Email Service for
  marketing emails?" with "No. Email Service supports transactional email only."
  It doesn't define transactional. The overview lists "alerts" as a use, and the
  deliverability page says to "Send only messages tied to a recipient's
  transaction." Meeting notices are alerts a person asked for, about one body,
  with no promotion, so they fit "alerts" better than "marketing". But they go
  to many people at once, which Postmark, for example, would call broadcast.
  Owner-only use and opt-in confirmations are clearly fine. Before inviting the
  public, ask Cloudflare or recheck the FAQ.

## Recommendation

Cloudflare Email Service, behind an `EmailSender` interface with one Cloudflare
implementation.

| Tier              | Emails / month | Cost on top of Workers Paid |
| ----------------- | -------------- | --------------------------- |
| Owner only        | about 80       | $0                          |
| 100 subscribers   | about 2,500    | $0                          |
| 1,000 subscribers | about 24,000   | about $7.35                 |

Why:

- Free at the first two tiers, and only SES is cheaper at 1,000. No new account
  or vendor.
- No API key to manage: the binding is scoped to the Worker.
- Suppression, DKIM and SPF are set up for us, and events arrive on a Queue.
- Lets us set our own RFC 8058 headers, so unsubscribe stays in our app.

Fallbacks, if Cloudflare's policy or beta status gets in the way:

1. **Amazon SES**: about $2.40 at 1,000 subscribers and explicitly allows
   marketing mail. It costs more setup: an AWS account, a sandbox exit request
   (AWS replies within 96 hours), and SigV4 request signing in the Worker.
2. **Resend**: simplest API and docs for Workers, $20 a month once past 100 a
   day. Allows opted-in bulk mail.

Either fallback needs the domain's DNS records added, but not on Cloudflare DNS,
and an API key stored as a Worker secret named `EMAIL_API_KEY`.

## Setup the owner must do

Depends on choosing a domain first. Cloudflare Email Service needs that domain's
DNS on Cloudflare.

- [ ] Choose a domain and add it to the Cloudflare account as a zone (or move
      its nameservers to Cloudflare).
- [ ] In the dashboard: Compute > Email Service > Email Sending > Onboard
      Domain. Pick the domain and accept the DNS records it adds (MX, SPF and
      DKIM on `cf-bounce.<domain>`, DMARC on `_dmarc.<domain>`). Consider a
      subdomain such as `notify.<domain>`, which the deliverability page
      recommends for keeping reputations apart.
- [ ] Verify the owner's own address as a destination address, so owner-only
      mail is free and works before the domain is warmed up.
- [ ] Pick the from-address, e.g. `meetings@notify.<domain>`, and a reply-to
      that reaches the owner.
- [ ] Confirm the account is on Workers Paid (already planned).
- [ ] No API key is needed. If we fall back to SES or Resend instead, create an
      API key there and store it with `wrangler secret put EMAIL_API_KEY`. For
      SES, also request production access.

## Sources

- Cloudflare:
  [pricing](https://developers.cloudflare.com/email-service/platform/pricing/),
  [limits](https://developers.cloudflare.com/email-service/platform/limits/),
  [changelog](https://developers.cloudflare.com/changelog/product/email-service/),
  [Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/),
  [headers reference](https://developers.cloudflare.com/email-service/reference/headers/),
  [deliverability](https://developers.cloudflare.com/email-service/concepts/deliverability/),
  [send emails setup](https://developers.cloudflare.com/email-service/get-started/send-emails/),
  [FAQ](https://developers.cloudflare.com/email-service/reference/faq/),
  [overview](https://developers.cloudflare.com/email-service/),
  [launch post](https://blog.cloudflare.com/email-service/)
- Amazon SES: [pricing](https://aws.amazon.com/ses/pricing/),
  [production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)
- Resend: [pricing](https://resend.com/pricing),
  [quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits),
  [unsubscribe headers](https://resend.com/docs/dashboard/emails/add-unsubscribe-to-transactional-emails),
  [acceptable use](https://resend.com/legal/acceptable-use),
  [Cloudflare Workers guide](https://resend.com/docs/send-with-cloudflare-workers)
- Postmark: [pricing](https://postmarkapp.com/pricing),
  [message streams](https://postmarkapp.com/message-streams),
  [List-Unsubscribe header](https://postmarkapp.com/support/article/1299-how-to-include-a-list-unsubscribe-header)
- Mailgun: [pricing](https://www.mailgun.com/pricing/)
- MailChannels: [pricing](https://www.mailchannels.com/pricing),
  [Email API billing](https://docs.mailchannels.com/email-api/billing/pricing),
  [Workers end-of-life notice](https://support.mailchannels.com/hc/en-us/articles/26814255454093-End-of-Life-Notice-Cloudflare-Workers)
- SendGrid: [pricing](https://www.twilio.com/en-us/products/email-api/pricing),
  [trial plan](https://support.sendgrid.com/hc/en-us/articles/35270136965403)
- Brevo: [plans](https://help.brevo.com/hc/en-us/articles/208589409). The main
  pricing page wasn't read, so paid tiers above 5,000 sends are unknown.
