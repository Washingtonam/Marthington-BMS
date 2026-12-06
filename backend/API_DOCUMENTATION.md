# Marthington BMS - API Documentation

## Account password recovery

Password reset requests always return the same response for an unknown email address to avoid disclosing registered accounts. For known accounts, a single-use reset link is sent by the configured Resend or SMTP provider; the link expires after 30 minutes. If email delivery fails, the request returns `503` and the reset token is invalidated. Resetting a password invalidates the user's refresh token.

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `POST` | `/api/auth/forgot-password` | Public | Request a password-reset email with `{ "email": "owner@example.com" }` |
| `POST` | `/api/auth/reset-password` | Public | Reset with `{ "token": "<reset-token>", "newPassword": "<new-password>" }` |

## Marthington Remote Jobs

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/remote-jobs/public-config` | Public | Read landing-page settings and optional social proof; Telegram invite links are never included |
| `POST` | `/api/remote-jobs/initialize-payment` | Public | Create a pending access and initialize Paystack with `{ "fullName": "...", "email": "...", "whatsappPhone": "...", "city": "..." }`; city is optional |
| `POST` | `/api/remote-jobs/verify-payment` | Public | Verify a Paystack reference with `{ "reference": "..." }` |
| `GET` | `/api/remote-jobs/access/:reference` | Public | Reveal Telegram channel details for a paid access, subject to the configured reveal limit |
| `GET` | `/api/admin/remote-jobs/config` | BMS super-admin token | Read the remote jobs configuration, including private Telegram settings |
| `PUT` | `/api/admin/remote-jobs/config` | BMS super-admin token | Update supported remote jobs configuration fields |
| `GET` | `/api/admin/remote-jobs/subscribers?search=ada&status=PAID` | BMS super-admin token | Search subscribers and filter by `PENDING`, `PAID`, or `FAILED` status |
| `POST` | `/api/admin/remote-jobs/subscribers/:id/approve` | BMS super-admin token | Manually approve an access and apply the one-time slot/email confirmation actions |
| `POST` | `/api/admin/remote-jobs/reset-slots` | BMS super-admin token | Reset `remainingSlots` to the configured `totalSlots` |

Paystack webhooks are signature-verified before remote jobs payments are confirmed. Confirmation checks the access reference, metadata, currency, and amount; repeated webhook or return verification does not decrement a slot more than once.

Configure a Telegram invite link before enabling checkout. Public configuration exposes only whether delivery is configured; the invite URL itself is returned only by a successful paid-access reveal.

## Automated webinars

Webinar URLs use the frontend hash route `/#/live/:slug`. Sessions are automated video replays rather than live broadcasts. Only a BMS super admin can manage webinars and upload their Cloudinary video; public registration and questions use a per-attendee random token, stored server-side only as a hash.

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `POST` | `/api/super-admin/webinars/upload-video` | BMS super-admin token, multipart field `video` | Stream an `.mp4` or `.webm` file to Cloudinary and return its HTTPS URL and duration |
| `POST` | `/api/super-admin/webinars/upload-cover` | BMS super-admin token, multipart field `image` | Upload a JPG, PNG, or WebP cover image to Cloudinary and return its HTTPS URL |
| `GET` | `/api/super-admin/webinars` | BMS super-admin token | List webinars with attendee, paid-conversion, and question counts |
| `POST` | `/api/super-admin/webinars` | BMS super-admin token | Create a webinar with a Cloudinary video URL, optional Cloudinary cover image and alt text, support WhatsApp number, timed host prompts, and an offer |
| `PUT` | `/api/super-admin/webinars/:id` | BMS super-admin token | Update webinar configuration, cover image/alt text, and support WhatsApp number |
| `DELETE` | `/api/super-admin/webinars/:id` | BMS super-admin token | Delete a webinar and its attendee records |
| `GET` | `/api/super-admin/webinars/:id/attendees` | BMS super-admin token | Read registered attendee details and viewer questions |
| `GET` | `/api/super-admin/webinars/:id/follow-ups` | BMS super-admin token | Read attendee-stage counts, sequence configuration, and delivery status counts |
| `GET` | `/api/super-admin/webinars/:id/follow-ups/:segment/contacts?page=1&limit=25` | BMS super-admin token | Page through attendee contact details and current consent, unsubscribe, payment, stage, and send-eligibility status. Full email addresses are restricted to this protected API. `limit` is capped at 50. |
| `PUT` | `/api/super-admin/webinars/:id/follow-ups/:segment` | BMS super-admin token | Save or disable a segment sequence, ordered steps, per-step delays, and `deliveryMode` (`automatic` or `manual_review`); segments are `registered_not_started`, `started_not_completed`, `completed_unpaid`, `checkout_started_unpaid`, and `paid` |
| `POST` | `/api/super-admin/webinars/:id/follow-ups/:segment/test` | BMS super-admin token | Send a test rendering of the selected saved step to `{ "email": "...", "stepId": "..." }` |
| `GET` | `/api/super-admin/webinars/:id/follow-ups/:segment/review?page=1&limit=25` | BMS super-admin token | Page due sequence messages awaiting approval, including recipient and rendered message details |
| `POST` | `/api/super-admin/webinars/:id/follow-ups/:segment/review/approve` | BMS super-admin token | Approve up to 50 due review deliveries with `{ "deliveryIds": ["..."] }`; eligibility is checked again by the scheduler before sending |
| `POST` | `/api/super-admin/webinars/:id/follow-ups/:segment/manual` | BMS super-admin token and `X-Idempotency-Key` header | Queue a manually composed promotional email to up to 50 selected attendee records using `{ "attendeeIds": ["..."], "subject": "...", "messageTemplate": "..." }`; response includes queued recipients and skipped reasons |
| `GET` | `/api/super-admin/webinar-follow-up-templates` | BMS super-admin token | List reusable webinar email templates |
| `POST` | `/api/super-admin/webinar-follow-up-templates` | BMS super-admin token | Create or update a named template with `{ "name": "...", "purpose": "promotional", "subject": "...", "messageTemplate": "..." }` |
| `PUT` | `/api/super-admin/webinar-follow-up-templates/:templateId` | BMS super-admin token | Update a reusable webinar email template |
| `DELETE` | `/api/super-admin/webinar-follow-up-templates/:templateId` | BMS super-admin token | Delete a reusable webinar email template |
| `GET` | `/api/webinars/public/:slug` | Public | Read active webinar details; Paystack offer destinations are omitted |
| `POST` | `/api/webinars/public/:slug/register` | Public | Register with `{ "fullName": "...", "email": "...", "whatsapp": "...", "promotionalConsent": false }`; consent is optional and defaults to false. Returns `attendeeId` and a private attendee token |
| `POST` | `/api/webinars/public/:slug/activity` | Attendee token header | Record `session_started`, `progress`, `session_completed`, or `offer_viewed` engagement. Playback activity never changes payment status |
| `POST` | `/api/webinars/public/:slug/message` | Attendee token header | Submit `{ "attendeeId": "...", "text": "...", "timestampSec": 0 }` with `x-webinar-attendee-token` |
| `POST` | `/api/webinars/public/:slug/heartbeat` | Attendee token header | Update active viewing presence |
| `GET` | `/api/webinars/public/:slug/presence` | Public | Read the real active viewer count |
| `POST` | `/api/webinars/public/:slug/initialize-payment` | Attendee token header | Initialize the configured Paystack offer; amount is validated server-side |
| `GET` | `/api/webinars/public/:slug/verify-access/:attendeeId?reference=...` | Attendee token header | Check webhook-reconciled payment and return an offer destination only when paid; the optional Paystack reference can distinguish pending, provider-confirmed unsuccessful, and processing checkouts |
| `GET` | `/api/webinars/unsubscribe?token=...` | Signed webinar unsubscribe token | Display a confirmation page; GET does not change subscription state |
| `POST` | `/api/webinars/unsubscribe` | Signed token in URL-encoded `token` form field | Confirm unsubscribe and suppress future webinar promotional email for that address |

Webinar payment webhooks reuse the signed Paystack webhook. The callback URL is generated from `FRONTEND_URL` (default `https://bms.marthington.com.ng`) and returns to `/#/live/:slug?attendeeId=...`; Paystack may append its transaction reference. The browser restores the attendee's private session from local storage and sends its token only in `x-webinar-attendee-token`. Reconciliation checks the webhook signature, webinar, attendee, configured NGN amount, currency, and reference. A browser return or server-side transaction lookup is not proof of payment: only the signed webhook can mark the attendee paid. The return page retries transient verification errors and must not expose the configured destination until the access endpoint reports webhook-reconciled `paid` status. Configure Paystack's webhook URL to the API's signed webhook endpoint and set `PAYSTACK_SECRET_KEY` and the public `FRONTEND_URL` correctly in production.

Each webinar's optional support WhatsApp number is configured by a super admin in international digits. The public room only offers a prefilled WhatsApp draft after Paystack reports a confirmed failed or abandoned checkout; it does not send the message. A connection error is not treated as a failed payment. Optional cover images must be uploaded through the protected cover-upload route, are stored as HTTPS Cloudinary image URLs, and require alt text when configured.

Webinar follow-up sequences are separate from BMS user campaigns because webinar attendees are not necessarily `User` records. Each segment can have ordered, enabled/disabled steps with individual delay, subject, and editable body; legacy single-message configurations remain the first `legacy` step with delivery history retained. Per-step delivery records prevent a successful message from being resent. In `automatic` mode, the scheduler sends eligible due messages. In `manual_review` mode it queues them for a super admin to preview and approve; the scheduler still rechecks eligibility immediately before the send. Manual Communications messages target webinar attendee records through dedicated webinar APIs and are never passed to business-only messaging endpoints.

Registration records explicit optional promotional consent; a lead-specific suppression record protects unsubscribe choices, and BMS `EmailPreference` opt-outs are checked before promotional sends. Paid-stage sequences are operational only; a signed-webhook-confirmed payment stops promotional follow-ups. The minute scheduler processes a bounded batch, retries failures up to three times with backoff, caps promotional frequency at one message per email per 24 hours, and checks current attendee segment, payment, consent, unsubscribe, webinar status, and BMS preference immediately before sending. Manual promotional sends are also limited to 50 recipients per request, require an idempotency key, and recheck eligibility during queueing and delivery. Contact details and full email addresses are available only in the super-admin-protected follow-up APIs and UI. Counts distinguish all attendees from those eligible for promotional email. Playback progress is engagement data only and never grants payment access. Templates support `{{attendeeName}}`, `{{webinarTitle}}`, `{{presenterName}}`, `{{shareLink}}`, and `{{resumeLink}}`. Configure `PUBLIC_API_URL` (or `BACKEND_URL`) to the public API origin so unsubscribe links resolve correctly.

## Marthington Storefront

### Browse marketplace products
```http
GET /api/shop?page=1&limit=24&search=notebook&category=Stationery
```

This public endpoint automatically lists products from every active BMS business unless a Marthington super admin has hidden the business or an individual product. New BMS businesses and products appear automatically by default. Featured products and products with images are prioritized, while the remaining catalogue is randomized on refresh. Results include product names, storefront-normalized categories, regular and sale prices, stock availability, images, and the source business name. Cost prices, exact stock quantities, and supplier contact information are never returned.

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/shop/categories` | Public | Return the available normalized storefront categories |
| `GET` | `/api/shop/settings` | Public | Return public storefront appearance settings and Marthington's shopper WhatsApp contact |
| `GET` | `/api/shop/products/:id` | Public | Read a product, up to eight other visible products from the same active business, and up to eight visible products representing different active storefront businesses |

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | number | 1 | Results page |
| `limit` | number | 24 | Results per page (maximum 48) |
| `search` | string | — | Match product name or category |
| `category` | string | — | Exact category filter |

New products are listed automatically. Marthington super admins can hide a business or an individual product, create storefront categories, and map source BMS category labels to those canonical names. Case and repeated-whitespace variants are mapped together. These mappings only affect the storefront display and do not change category values in business BMS accounts. Businesses do not receive marketplace orders directly.

### Shopper account and address endpoints

Shopper registration collects a WhatsApp contact number and an initial delivery address. Country defaults to Nigeria; country and state/province/region are selected from a shared location dataset, and Nigerian addresses require a state-specific LGA selection. City/town, street address, optional nearest bus stop/landmark, and delivery instructions are stored with the address. These fields are available in checkout and order details. Other countries use the available region list; if the location dataset has no subdivisions for a country, state/province is entered as text. Business-owner registration uses the same country/state/LGA selector and saves structured business-location fields alongside the formatted address.

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `POST` | `/api/shop/customers/register` | Public | Create a separate shopper account |
| `POST` | `/api/shop/customers/login` | Public | Sign in to the shop |
| `GET` | `/api/shop/customers/me` | Shop customer token | Read account and saved addresses |
| `PATCH` | `/api/shop/customers/me` | Shop customer token | Update name, email, phone, Cloudinary profile picture, or password (password change requires the current password); profile image uploads use multipart field `profilePicture` |
| `POST` | `/api/shop/customers/addresses` | Shop customer token | Save a delivery address |
| `PATCH` | `/api/shop/customers/addresses/:addressId` | Shop customer token | Edit a saved delivery address |
| `DELETE` | `/api/shop/customers/addresses/:addressId` | Shop customer token | Remove a saved delivery address |

### Marketplace checkout and orders

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `POST` | `/api/shop/orders` | Shop customer token | Create a multi-supplier order and initialize a Paystack payment to Marthington |
| `POST` | `/api/shop/orders/verify-payment` | Shop customer token | Verify product payment after redirect |
| `GET` | `/api/shop/orders` | Shop customer token | Read own order history |
| `POST` | `/api/shop/orders/:id/delivery-fee/initialize` | Shop customer token | Pay a delivery fee confirmed later by Marthington |
| `POST` | `/api/shop/orders/verify-delivery-payment` | Shop customer token | Verify delivery-fee payment |

Orders retain price, supplier and delivery-address snapshots (including country, state, LGA where applicable, city, WhatsApp phone, and nearby landmark) and reserve stock while product payment is pending. Unpaid reservations expire after 30 minutes and are released. Product payment goes to the Marthington Paystack account; Marthington receives the single order, contacts suppliers and coordinates delivery. The delivery fee is confirmed after checkout and paid separately.

After product payment is confirmed, the customer receives an email receipt with the order number, customer and delivery details, itemized products, and each source business/supplier. When a super admin marks a paid order delivered, the customer receives a delivery-confirmation email. Email failures are recorded on the order and can be retried by a super admin. Supplier/business contact phone numbers are available in storefront operations with WhatsApp and call links.

Paid orders cannot be marked cancelled through the shop admin API; refund processing must be completed in Paystack first. Product stock for unpaid checkouts is reserved for 30 minutes and released by the shop expiry job if checkout is abandoned.

### Shop administration

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/shop/admin/products` | BMS super-admin token | Search all BMS products; add `imageStatus=missing|present` to filter by storefront image status or `businessId` to filter by source business |
| `GET` | `/api/shop/admin/settings` | BMS super-admin token | Read storefront WhatsApp contact, accent color, and color mode |
| `PATCH` | `/api/shop/admin/settings` | BMS super-admin token | Update the shared storefront presentation (`whatsappNumber`, `accentColor`, and `theme` set to `light` or `dark`) |
| `PATCH` | `/api/shop/admin/products/:id` | BMS super-admin token | Upload an image to Cloudinary, set a Cloudinary image URL, feature/hide a listing, or set a fixed whole-naira storefront price |
| `GET` | `/api/shop/admin/categories` | BMS super-admin token | List shop categories and distinct BMS categories with product counts |
| `POST` | `/api/shop/admin/categories` | BMS super-admin token | Create a canonical shop category (`{ "name": "Perfumes" }`) |
| `PATCH` | `/api/shop/admin/categories/:id` | BMS super-admin token | Rename a canonical shop category |
| `PATCH` | `/api/shop/admin/category-mappings` | BMS super-admin token | Map a BMS category label to a shop category (`{ "sourceCategory": "giftset", "categoryId": "..." }`); send an empty `categoryId` to unmap |
| `GET` | `/api/shop/admin/businesses` | BMS super-admin token | List BMS businesses and shop visibility |
| `PATCH` | `/api/shop/admin/businesses/:id` | BMS super-admin token | Show or hide a business in the shop (`{ "shopVisible": false }`) |
| `GET` | `/api/shop/admin/delivery-areas` | BMS super-admin token | List configured delivery-area fee presets |
| `POST` | `/api/shop/admin/delivery-areas` | BMS super-admin token | Add a state/city fee preset (`{ "state": "Lagos", "city": "Ikeja", "fee": 2500 }`) |
| `PATCH` | `/api/shop/admin/delivery-areas/:id` | BMS super-admin token | Edit, activate or deactivate a delivery-area fee preset |
| `DELETE` | `/api/shop/admin/delivery-areas/:id` | BMS super-admin token | Remove a delivery-area fee preset |
| `GET` | `/api/shop/admin/orders` | BMS super-admin token | Review all customer orders and supplier contact details |
| `POST` | `/api/shop/admin/orders/:id/emails/:type/retry` | BMS super-admin token | Retry a failed `receipt` or `delivery` customer email |
| `POST` | `/api/shop/admin/orders/:id/refunds` | BMS super-admin token | Request a full or partial Paystack refund (`{ "source": "products", "amount": 2500, "reason": "Item unavailable" }`); amounts are whole naira |
| `POST` | `/api/shop/admin/orders/:id/refunds/:requestKey/refresh` | BMS super-admin token | Refresh an in-progress refund from Paystack |
| `PATCH` | `/api/shop/admin/orders/:id` | BMS super-admin token | Set delivery fee, status and internal note; cancellation is only allowed after refunds cover all money paid |

### Business owner storefront content

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/shop/storefront/products` | BMS business-owner token | List the business's products for storefront image, description, and price management; accepts `imageStatus=missing|present` |
| `PATCH` | `/api/shop/storefront/products/:id` | BMS business-owner token | Upload a product image or set a Cloudinary URL, edit the storefront description, and set the storefront price and display mode |

### User guide content

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/user-guide` | Authenticated BMS account | Read the platform-wide user guide; `guide` is `null` until a super admin publishes custom content |
| `PUT` | `/api/user-guide` | BMS super-admin token | Publish guide content for all users and agent tutorials using `{ "guide": { "title": "...", "description": "...", "agentTutorials": [], "workflows": [], "directory": [], "checklist": [], "quickFlow": [], "faqs": [] } }` |

Workflow entries contain `id`, `title`, `category`, `tag`, `route`, `routeLabel`, `description`, and `steps`. Directory entries contain `title`, `path`, `summary`, and `action`; guide links must stay within `/app`. Checklist entries contain `id` and `label`; quick-start entries are strings; FAQ entries contain `question` and `answer`. The super-admin User Guide page also supports previewing content, restoring the built-in defaults, and publishing edits.

Agent tutorial entries contain `id`, `title`, `category`, `summary`, and a list of `steps`. The Agent Guides & Tutorials page reads these from the same MongoDB-backed guide document, so super-admin guide edits are reflected without a frontend redeploy.

### Partner lifecycle, resources, and payouts

New public applications and invitation acceptances remain `pending_approval` until a Super Admin approves them. Pending, rejected, and suspended accounts cannot access active partner features; approval creates a unique referral code once. Existing records with an affiliate code and no lifecycle status are treated as legacy active partners, preserving historical attribution and earnings. Only active partner codes may be used for new referral attribution or earn new commissions.

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `POST` | `/api/affiliate-auth/register` | Public | Create an application with `{ "name": "...", "email": "...", "password": "..." }`; returns an authenticated pending account without an affiliate code |
| `GET` | `/api/affiliates/status` | Authenticated | Read partner application status, review note, and the code only when active |
| `POST` | `/api/affiliates/activate` | Authenticated | Submit an application from an existing BMS account; returns pending status and does not activate a code |
| `POST` | `/api/super-admin/partners/invitations` | Super Admin | Create a single-use invitation with `{ "email": "...", "name": "..." }`; the acceptance token expires after seven days |
| `GET` | `/api/affiliate-auth/invitations/:token` | Public invitation token | Validate an invitation and return its target email/name without returning the token hash |
| `POST` | `/api/affiliate-auth/invitations/:token/accept` | Public invitation token | Create or attach the invited account; acceptance remains pending until Super Admin review |
| `GET` | `/api/super-admin/partners/applications` | Super Admin | List pending and reviewed partners, including status notes and review timestamps/actors |
| `PATCH` | `/api/super-admin/partners/:userId/status` | Super Admin | Apply `{ "action": "approve\|reject\|suspend\|reactivate", "note": "..." }`; rejection and suspension require a reason, and every admin status change records its actor, time, action, and reason in partner history. Status updates are concurrency-guarded and notification/email delivery is reported |
| `GET` | `/api/super-admin/partners/invitations` | Super Admin | Review invitation status and expiration; token secrets are never listed |
| `DELETE` | `/api/super-admin/partners/invitations/:id` | Super Admin | Revoke a pending, unexpired invitation |
| `GET` | `/api/partners/click-history?page=1&limit=25` | Active partner | Read own referral click timestamps and source labels; visitor IP addresses, browser details, and referrer URLs are not returned |
| `GET` | `/api/partners/resources?kind=training_video\|flyer_template\|resource` | Active partner | Read published training videos, personalized flyer templates, and approved product/outreach guides |
| `GET` | `/api/super-admin/partners/resources` | Super Admin | List draft, published, and archived partner resources |
| `POST` | `/api/super-admin/partners/resources` | Super Admin | Create a partner resource; video links must resolve to supported YouTube/youtu.be IDs |
| `PUT` | `/api/super-admin/partners/resources/:id` | Super Admin | Update resource content, publication state, and ordering |
| `DELETE` | `/api/super-admin/partners/resources/:id` | Super Admin | Archive a resource so it is no longer visible to partners |
| `GET` | `/api/affiliates/dashboard` | Active partner | Return partner KPIs, privacy-limited referred business summaries, payment-level commission entries (amount/rate snapshot/reference), and payout totals |
| `POST` | `/api/affiliates/payouts` | Active partner | Request `{ "amount": 1000, "requestKey": "client-generated-key" }`; reserves funds atomically and returns an existing request for a repeated key |
| `GET` | `/api/affiliates/payouts` | Active partner | Read own payout requests and settlement history |
| `GET` | `/api/admin/payout-requests?status=pending,processing` | Super Admin | List open payout requests and bank snapshots |
| `PUT` | `/api/admin/payout-requests/:id/approve` | Super Admin | Mark a pending request as `processing`; this does not assert a bank transfer occurred |
| `POST` | `/api/admin/payouts/:id/settle` | Super Admin | Record a manually completed bank transfer using `{ "transferReference": "...", "note": "..." }`; only then is the request marked `paid` and funds deducted |
| `PUT` | `/api/admin/payout-requests/:id/reject` | Super Admin | Reject with a required `{ "note": "..." }` and release the reserved amount |
| `POST` | `/api/admin/affiliates/:id/payout` or `/api/admin/settle-payout` | Super Admin | Record a manual payout outside a partner-request flow; requires a transfer reference and cannot spend reserved funds |

Manual payouts do not call a bank-transfer provider. A transfer is considered paid only when a Super Admin supplies its reference after the manual bank transfer. Request reservation, payment, rejection, and release are transaction-safe; a rejected request leaves earned wallet funds available. Older `Approved` withdrawal records and paid request records without a transfer reference are not counted as confirmed paid totals.

Training embeds use only the validated YouTube video ID on `youtube-nocookie.com`, with a direct YouTube link as an alternative. Flyer templates are personalized in the partner portal; the displayed referral URL and generated QR code use the same configured public app URL and active partner code.

| `GET` | `/api/admin/affiliate-settings` | BMS super-admin token | Read the global affiliate rate and commission schedule |
| `PUT` | `/api/admin/affiliate-settings` | BMS super-admin token | Update with `{ "globalAffiliateRate": 20, "commissionSchedule": { "directReferralBonus": null, "cpaActions": [], "payoutMilestones": [] } }` |
| `GET` | `/api/affiliates/commission-claims` | Authenticated affiliate | List the agent's own supplemental claims and outcomes |
| `POST` | `/api/affiliates/commission-claims` | Authenticated affiliate | Submit an active CPA action for an attributed business using `{ "businessId": "...", "action": "verified-signup", "evidence": "..." }`; one claim per action/business |
| `GET` | `/api/admin/commission-claims?status=pending&page=1&limit=50` | BMS super-admin token | List pending or processed supplemental claims |
| `POST` | `/api/admin/commission-claims/:id/approve` | BMS super-admin token | Approve a pending claim and atomically credit agent wallet and lifetime earnings |
| `POST` | `/api/admin/commission-claims/:id/reject` | BMS super-admin token | Reject a pending claim with optional `{ "note": "..." }` |

`commissionSchedule.directReferralBonus` is `null` or `{ "amount": 0, "description": "..." }`. CPA actions contain `name`, `flatFee`, optional stable `id`, `description`, and `active`. Payout milestones contain `name`, `thresholdAmount`, `rewardAmount`, and optional stable `id` and `description`. Values are NGN. Set stable IDs before publishing terms so renaming an action or milestone does not create a new earning identity. CPA claims require a referred business and agent-provided evidence; duplicate action/business claims are rejected. A direct-referral bonus claim is created once after the referred business's first credited subscription payment. A milestone claim is created once when confirmed earnings reach its configured threshold. CPA, direct-bonus, and milestone claims remain pending until a super admin approves or rejects them; approval credits the agent's wallet and lifetime earnings transactionally. Automatic percentage commissions continue to credit directly on qualifying subscription payments.

### Business assistant and support chat

| Method | Endpoint | Authorization | Description |
|--------|----------|---------------|-------------|
| `GET` | `/api/support-chat/access` | Authenticated business account | Check whether the current business can use chat under Free & Pro mode settings |
| `GET` | `/api/support-chat/threads/:mode` | Authenticated business account | Read the current business conversation for `assistant` or `support` mode |
| `POST` | `/api/support-chat/threads/:mode/messages` | Authenticated business account | Send a message; assistant mode returns a data-backed answer, support mode queues it for superadmin |
| `GET` | `/api/support-chat/admin/threads?mode=assistant\|support` | Superadmin | List recent business conversations; omit `mode` to include both modes |
| `GET` | `/api/support-chat/admin/threads/:id` | Superadmin | Read a conversation and clear its admin unread indicator |
| `POST` | `/api/support-chat/admin/threads/:id/messages` | Superadmin | Reply to a support conversation; automated assistant threads are read-only |

User messages are sent as `{ "body": "..." }` and are limited to 2,000 characters. Business conversations are scoped by authenticated workspace and kept separately for each chat mode. Assistant answers are generated from that business's product stock, customer totals, and unpaid invoices, subject to the sender's view permissions and branch scope; common how-to questions receive dashboard guides. The feature is enabled for Pro by default and can be toggled for each plan in Free & Pro Modes. Superadmins can use the assistant in a business workspace and can read both modes from Communications.

Shop administration uses the existing protected BMS `super_admin` account. Shopper account registration cannot grant platform administrator access. In either the owner or super-admin product PATCH endpoint, send `shopSalePrice` as a positive whole-naira storefront price or `0` to use the current BMS price, and `shopPriceMode` as `discount` or `override`. Discount prices must be lower than the BMS selling price and are displayed with the BMS price crossed out; override prices replace the BMS price without a discount strike-through. Owners can change price, image, and storefront description only for products in their own business; featured status and listing visibility remain controlled by Marthington Super Admin. Public product data, cart validation, order snapshots, and Paystack checkout all use the same server-calculated storefront price. Both owner and super-admin product listings accept `imageStatus=missing|present` to filter storefront image status; super-admin listings also accept `businessId` to filter by source business. For image URLs, send `shopImageUrl` as an HTTPS `res.cloudinary.com` URL; uploads continue to be stored in Cloudinary. Hiding a business or product only affects the marketplace storefront and checkout; it does not alter or remove the source BMS business or product. Featured products are prioritized in public listings, and products without images retain a text fallback. A configured delivery-area rate is only a suggestion for the admin: delivery fees remain confirmed after product checkout and are paid separately. Successful product-payment verification creates one in-app `shop_order_received` notification for each active super admin, visible from the BMS admin header. Refunds are recorded per Paystack transaction, support partial amounts, and remain pending until Paystack reports them processed. An unresolved refund blocks another refund request to prevent duplicate payouts. A delivery fee marked paid manually can be recorded as externally refunded only after the admin confirms completion and supplies the external reference; this action does not move money. Cancellation is enabled only when recorded refunds cover the total amount paid.

## Expense Module - Phase 3 Endpoints

Complete reference for advanced expense management features implemented in Phase 3.

---

## Table of Contents
1. [Expense Trends Analysis](#expense-trends-analysis)
2. [Expense Reconciliation Report](#expense-reconciliation-report)
3. [Budget vs. Actual Analysis](#budget-vs-actual-analysis)
4. [Link Invoice to Expense](#link-invoice-to-expense)
5. [Expense Approval Workflow](#expense-approval-workflow)
6. [Error Codes & Troubleshooting](#error-codes--troubleshooting)

---

## Expense Trends Analysis

### Endpoint
```
GET /api/expenses/trends/analysis
```

### Description
Retrieves monthly expense trends and category breakdown for the specified period. Useful for identifying spending patterns, seasonal variations, and which categories consume the most budget.

### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `months` | number | 6 | Number of months to analyze (3, 6, 12) |
| `category` | string | all | Filter by expense category (optional) |

### Authorization
- **Required Permission**: `canViewExpenses`
- **Required Role**: Staff, Admin, Manager
- **Access**: Business-scoped (users only see their business data)

### Request Example
```bash
curl -X GET "http://localhost:5000/api/expenses/trends/analysis?months=6&category=inventory" \
  -H "Authorization: Bearer <token>"
```

### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "trend": [
      {
        "month": "Feb 2026",
        "total": 125000,
        "count": 12
      },
      {
        "month": "Mar 2026",
        "total": 145000,
        "count": 15
      },
      {
        "month": "Apr 2026",
        "total": 98000,
        "count": 8
      }
    ],
    "categoryBreakdown": [
      {
        "category": "inventory",
        "total": 450000,
        "count": 45,
        "percentage": 52.3
      },
      {
        "category": "utilities",
        "total": 85000,
        "count": 12,
        "percentage": 9.8
      },
      {
        "category": "maintenance",
        "total": 65000,
        "count": 8,
        "percentage": 7.5
      }
    ],
    "totalExpenses": 862000,
    "averageMonthly": 143667,
    "highestMonth": {
      "month": "Mar 2026",
      "total": 145000
    },
    "lowestMonth": {
      "month": "Apr 2026",
      "total": 98000
    }
  }
}
```

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `trend[].month` | string | Month in "MMM YYYY" format |
| `trend[].total` | number | Total expenses for that month (₦) |
| `trend[].count` | number | Number of expenses recorded |
| `categoryBreakdown[].category` | string | Category name (inventory, utilities, etc.) |
| `categoryBreakdown[].total` | number | Total spent in category (₦) |
| `categoryBreakdown[].count` | number | Number of expenses in category |
| `categoryBreakdown[].percentage` | number | % of total spend (0-100) |
| `totalExpenses` | number | Sum of all expenses in period (₦) |
| `averageMonthly` | number | Average monthly spend (₦) |
| `highestMonth` | object | Peak spending month data |
| `lowestMonth` | object | Lowest spending month data |

### Use Cases
- **Forecasting**: Use average monthly spend to project cash needs
- **Budgeting**: Identify seasonal peaks for better planning
- **Performance Tracking**: Compare month-to-month spending trends
- **Category Analysis**: Drill down into which categories drive costs

### Error Responses

**400 Bad Request** - Invalid months parameter
```json
{
  "success": false,
  "error": "Months must be 3, 6, or 12"
}
```

**401 Unauthorized** - Missing/invalid token
```json
{
  "success": false,
  "error": "No token provided"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "success": false,
  "error": "You do not have permission to view expenses"
}
```

---

## Expense Reconciliation Report

### Endpoint
```
GET /api/expenses/reconciliation/report
```

### Description
Shows which expenses are matched with supplier invoices and which are pending invoice linkage. Critical for accounting accuracy and identifying unmatched supplier bills.

### Query Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `category` | string | No | Filter by category (optional) |
| `branch` | string | No | Filter by branch/location (optional) |
| `status` | string | No | "matched", "unmatched", or "all" (default: all) |

### Authorization
- **Required Permission**: `canViewExpenses`
- **Required Role**: Staff, Admin, Manager, Accountant
- **Access**: Business-scoped

### Request Example
```bash
# Get all unmatched expenses
curl -X GET "http://localhost:5000/api/expenses/reconciliation/report?status=unmatched" \
  -H "Authorization: Bearer <token>"

# Get inventory expenses matched to invoices at Lagos branch
curl -X GET "http://localhost:5000/api/expenses/reconciliation/report?category=inventory&branch=<branchId>&status=matched" \
  -H "Authorization: Bearer <token>"
```

### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "matched": [
      {
        "_id": "expense123",
        "description": "Raw materials purchase",
        "amount": 85000,
        "category": "inventory",
        "date": "2026-03-15",
        "linkedInvoice": "INV-2026-001",
        "invoiceAmount": 85000,
        "status": "approved"
      }
    ],
    "unmatched": [
      {
        "_id": "expense456",
        "description": "Monthly electricity bill",
        "amount": 12500,
        "category": "utilities",
        "date": "2026-03-20",
        "linkedInvoice": null,
        "status": "pending"
      }
    ],
    "matchedTotal": 850000,
    "unmatchedTotal": 125000,
    "totalExpenses": 975000,
    "matchRate": 87.2,
    "summary": {
      "matched_count": 48,
      "unmatched_count": 7,
      "pending_approval": 3
    }
  }
}
```

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `matched[]._id` | ObjectId | Expense document ID |
| `matched[].linkedInvoice` | string | Supplier invoice reference number |
| `matched[].invoiceAmount` | number | Amount on the linked supplier invoice (₦) |
| `unmatched[]._id` | ObjectId | Expense document ID |
| `unmatched[].linkedInvoice` | null | Always null for unmatched |
| `matchedTotal` | number | Sum of all matched expenses (₦) |
| `unmatchedTotal` | number | Sum of expenses awaiting invoice link (₦) |
| `totalExpenses` | number | Sum of matched + unmatched (₦) |
| `matchRate` | number | % of expenses with linked invoices (0-100) |
| `summary.matched_count` | number | Total matched expense records |
| `summary.unmatched_count` | number | Total unmatched expense records |
| `summary.pending_approval` | number | Expenses still awaiting approval |

### Use Cases
- **Accounts Payable**: Identify supplier invoices not yet matched
- **Period Closing**: Ensure all expenses reconciled before financial reporting
- **Audit Trail**: Verify expense documentation completeness
- **Cash Flow**: Forecast payments for unmatched invoices

### Common Reconciliation Workflows

**Weekly reconciliation check:**
```bash
curl -X GET "http://localhost:5000/api/expenses/reconciliation/report" \
  -H "Authorization: Bearer <token>"
# Review matchRate - target should be > 95%
# Review unmatched[] - follow up on missing invoices
```

**By category (e.g., find all unmatched purchases):**
```bash
curl -X GET "http://localhost:5000/api/expenses/reconciliation/report?category=purchases&status=unmatched" \
  -H "Authorization: Bearer <token>"
```

### Error Responses

**401 Unauthorized**
```json
{
  "success": false,
  "error": "Invalid or expired token"
}
```

**404 Not Found** - No expenses for specified filters
```json
{
  "success": true,
  "data": {
    "matched": [],
    "unmatched": [],
    "matchRate": 0
  }
}
```

---

## Budget vs. Actual Analysis

### Endpoint
```
GET /api/expenses/budget/analysis
```

### Description
Compares budgeted expense amounts against actual spending by category. Helps identify over-budget categories and variances from planned spending.

### Query Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `month` | number | Yes | Month (1-12) |
| `year` | number | Yes | Year (e.g., 2026) |
| `category` | string | No | Filter by specific category (optional) |

### Authorization
- **Required Permission**: `canViewExpenses`
- **Required Role**: Finance, Admin, Manager
- **Access**: Business-scoped

### Request Example
```bash
# Get full budget analysis for March 2026
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026" \
  -H "Authorization: Bearer <token>"

# Get inventory category budget vs actual for March 2026
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026&category=inventory" \
  -H "Authorization: Bearer <token>"
```

### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "month": 3,
    "year": 2026,
    "totals": {
      "budget": 500000,
      "actual": 485000,
      "variance": 15000,
      "variancePercent": 3.0
    },
    "byCategory": {
      "inventory": {
        "budget": 250000,
        "actual": 280000,
        "variance": -30000,
        "variancePercent": -12.0,
        "status": "over_budget"
      },
      "utilities": {
        "budget": 85000,
        "actual": 75000,
        "variance": 10000,
        "variancePercent": 11.8,
        "status": "under_budget"
      },
      "maintenance": {
        "budget": 100000,
        "actual": 95000,
        "variance": 5000,
        "variancePercent": 5.0,
        "status": "under_budget"
      },
      "staffing": {
        "budget": 65000,
        "actual": 35000,
        "variance": 30000,
        "variancePercent": 46.2,
        "status": "under_budget"
      }
    },
    "overBudgetCategories": [
      "inventory"
    ],
    "overBudgetCount": 1,
    "totalVariance": 15000
  }
}
```

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `totals.budget` | number | Total budget for all categories (₦) |
| `totals.actual` | number | Total actual spending (₦) |
| `totals.variance` | number | Budget - Actual (positive = under budget) (₦) |
| `totals.variancePercent` | number | Variance as % of budget |
| `byCategory[].budget` | number | Budgeted amount for category (₦) |
| `byCategory[].actual` | number | Actual spending for category (₦) |
| `byCategory[].variance` | number | Budget - Actual (positive = under) (₦) |
| `byCategory[].variancePercent` | number | Variance % (negative = over budget) |
| `byCategory[].status` | string | "under_budget" or "over_budget" |
| `overBudgetCategories` | array | List of categories that exceeded budget |
| `overBudgetCount` | number | Number of categories over budget |
| `totalVariance` | number | Overall budget variance (₦) |

### Interpretation Guide

| Scenario | Variance | Meaning |
|----------|----------|---------|
| `variance: 15000, variancePercent: 3.0` | Positive | Category is **3% UNDER budget** - Good spending control |
| `variance: -30000, variancePercent: -12.0` | Negative | Category is **12% OVER budget** - Action needed |
| `variance: 0, variancePercent: 0` | Zero | Category is **on budget** - Perfect |

### Use Cases
- **Budget Monitoring**: Track spending against approved budgets
- **Cost Control**: Alert managers when categories exceed limits
- **Variance Analysis**: Understand why actual != budgeted
- **Financial Planning**: Use variance data for next period budgets
- **Performance Review**: Assess department spending discipline

### Common Budget Queries

**Monthly CFO check:**
```bash
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026" \
  -H "Authorization: Bearer <token>"
# Check overBudgetCount - alert if > 0
# Review overBudgetCategories for corrective action
```

**Track specific category performance:**
```bash
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026&category=inventory" \
  -H "Authorization: Bearer <token>"
# If variancePercent < -5%, investigate overages
```

### Error Responses

**400 Bad Request** - Missing required parameters
```json
{
  "success": false,
  "error": "Month and year are required"
}
```

**400 Bad Request** - Invalid month
```json
{
  "success": false,
  "error": "Month must be between 1 and 12"
}
```

---

## Link Invoice to Expense

### Endpoint
```
POST /api/expenses/:id/link-invoice
```

### Description
Associates a supplier invoice with an expense record for reconciliation. This links the expense document to the corresponding invoice from your supplier, ensuring proper accounting trail and reconciliation.

### URL Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | ObjectId | Expense document ID |

### Request Body

```json
{
  "invoiceId": "INV-2026-001"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `invoiceId` | string | Yes | Supplier invoice reference number or ID |

### Authorization
- **Required Permission**: `canManageExpenses`
- **Required Role**: Admin, Finance Manager
- **Access**: Business-scoped (can only modify own business expenses)

### Request Example
```bash
curl -X POST "http://localhost:5000/api/expenses/expense123/link-invoice" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "invoiceId": "INV-2026-001"
  }'
```

### Response (200 OK)
```json
{
  "success": true,
  "message": "Invoice linked successfully",
  "data": {
    "_id": "expense123",
    "description": "Raw materials purchase",
    "amount": 85000,
    "linkedInvoice": "INV-2026-001",
    "status": "approved",
    "linkedAt": "2026-03-20T10:15:00.000Z"
  }
}
```

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `linkedInvoice` | string | The invoice ID that was linked |
| `linkedAt` | ISO string | Timestamp when invoice was linked |
| `status` | string | Current expense status (pending/approved/rejected) |

### Use Cases
- **Reconciliation**: Link expenses to supplier invoices after receipt
- **Payment Tracking**: Verify expenses before processing AP payments
- **Audit Trail**: Create documented link between expense and invoice
- **Duplicate Prevention**: Avoid paying same invoice twice

### Workflow Example

**Typical monthly reconciliation process:**
```
1. Supplier sends Invoice INV-2026-001 for ₦85,000
2. Finance logs expense: "Raw materials - ₦85,000"
3. Finance links: POST /expenses/exp123/link-invoice (invoiceId: INV-2026-001)
4. System confirms match
5. Finance approves expense: POST /expenses/exp123/approve
6. Expense ready for payment
```

### Error Responses

**404 Not Found** - Expense doesn't exist
```json
{
  "success": false,
  "error": "Expense not found"
}
```

**400 Bad Request** - Invalid request body
```json
{
  "success": false,
  "error": "invoiceId is required"
}
```

**403 Forbidden** - User lacks permission
```json
{
  "success": false,
  "error": "You do not have permission to modify expenses"
}
```

**409 Conflict** - Expense already linked to different invoice
```json
{
  "success": false,
  "error": "This expense is already linked to a different invoice"
}
```

---

## Expense Approval Workflow

### Approve Expense

#### Endpoint
```
POST /api/expenses/:id/approve
```

#### Description
Marks a pending expense as approved by an administrator. Approved expenses are typically counted in profit calculations and reports.

#### Request Example
```bash
curl -X POST "http://localhost:5000/api/expenses/expense123/approve" \
  -H "Authorization: Bearer <token>"
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Expense approved",
  "data": {
    "_id": "expense123",
    "description": "Office supplies",
    "amount": 5000,
    "status": "approved",
    "approvedBy": "user456",
    "approvedAt": "2026-03-20T10:15:00.000Z"
  }
}
```

#### Authorization
- **Required Permission**: `canManageExpenses`
- **Required Role**: Admin, Finance Manager
- **Access**: Business-scoped

---

### Reject Expense

#### Endpoint
```
POST /api/expenses/:id/reject
```

#### Description
Marks a pending expense as rejected by an administrator. Rejected expenses are excluded from reports and profit calculations.

#### Request Example
```bash
curl -X POST "http://localhost:5000/api/expenses/expense123/reject" \
  -H "Authorization: Bearer <token>"
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Expense rejected",
  "data": {
    "_id": "expense123",
    "description": "Unauthorized purchase",
    "amount": 15000,
    "status": "rejected",
    "rejectedBy": "user456",
    "rejectedAt": "2026-03-20T10:15:00.000Z"
  }
}
```

#### Use Cases
- **Approval workflow**: Admin reviews pending expenses before counting them
- **Expense control**: Reject unauthorized or policy-violating expenses
- **Audit trail**: Track who approved/rejected each expense

---

## Error Codes & Troubleshooting

### Common HTTP Status Codes

| Status | Code | Meaning | Example |
|--------|------|---------|---------|
| 200 | OK | Request succeeded | Expense data returned |
| 400 | Bad Request | Invalid parameters | Missing required fields |
| 401 | Unauthorized | Missing/invalid token | No authorization header |
| 403 | Forbidden | Insufficient permissions | User lacks canViewExpenses |
| 404 | Not Found | Resource doesn't exist | Expense ID not found |
| 409 | Conflict | Operation conflict | Invoice already linked |
| 500 | Server Error | Internal error | Database connection failed |

### Authentication Troubleshooting

**Problem**: "No token provided"
```json
{
  "success": false,
  "error": "No token provided"
}
```
**Solution**: Include Authorization header:
```bash
curl -H "Authorization: Bearer <your_jwt_token>"
```

**Problem**: "Invalid or expired token"
```json
{
  "success": false,
  "error": "Invalid or expired token"
}
```
**Solution**: 
- Generate new token via login endpoint
- Token expires after 7 days (check backend config)
- Verify token was not modified

### Permission Troubleshooting

**Problem**: "You do not have permission"
```json
{
  "success": false,
  "error": "You do not have permission to view expenses"
}
```
**Solution**:
- Verify user role has `canViewExpenses` permission
- Check user is assigned to correct role (Staff, Admin, Manager)
- Confirm business assignment (users only see their business data)

**Typical permissions by role:**
- **Admin**: All expense operations
- **Finance Manager**: Can approve, create, view all
- **Manager**: Can create, view their branch
- **Staff**: Can create their own, view (read-only)

### Data Validation Errors

**Problem**: "Month must be between 1 and 12"
```bash
# WRONG
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=13&year=2026"

# CORRECT
curl -X GET "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026"
```

**Problem**: "Months must be 3, 6, or 12"
```bash
# WRONG
curl -X GET "http://localhost:5000/api/expenses/trends/analysis?months=5"

# CORRECT
curl -X GET "http://localhost:5000/api/expenses/trends/analysis?months=6"
```

### Performance Tips

**For large businesses with many expenses:**
- Use `category` filter to narrow results
- Use `branch` filter for multi-location queries
- Avoid fetching full year trends (limit to 6 months)
- Cache reconciliation reports (changes only when expenses linked)

**Example - Fast budget check:**
```bash
# Slow: All expenses for all categories
curl "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026"

# Fast: Just inventory category
curl "http://localhost:5000/api/expenses/budget/analysis?month=3&year=2026&category=inventory"
```

---

## Integration Examples

### JavaScript/Node.js

```javascript
const axios = require('axios');

const API_BASE = 'http://localhost:5000/api';
const token = 'your_jwt_token';

const headers = { Authorization: `Bearer ${token}` };

// Get expense trends
async function getTrends() {
  const res = await axios.get(`${API_BASE}/expenses/trends/analysis?months=6`, { headers });
  console.log(res.data.data.trend);
}

// Link invoice to expense
async function linkInvoice(expenseId, invoiceId) {
  const res = await axios.post(
    `${API_BASE}/expenses/${expenseId}/link-invoice`,
    { invoiceId },
    { headers }
  );
  console.log('Linked:', res.data.data);
}

// Get budget analysis
async function getBudgetAnalysis() {
  const res = await axios.get(
    `${API_BASE}/expenses/budget/analysis?month=3&year=2026`,
    { headers }
  );
  console.log(res.data.data.byCategory);
}
```

### React/Frontend

```javascript
import { useState, useEffect } from 'react';

export function ExpenseAnalytics() {
  const [trends, setTrends] = useState(null);
  const [budget, setBudget] = useState(null);
  const [reconciliation, setReconciliation] = useState(null);

  useEffect(() => {
    // Fetch all analytics in parallel
    Promise.all([
      fetch('/api/expenses/trends/analysis?months=6').then(r => r.json()),
      fetch('/api/expenses/budget/analysis?month=3&year=2026').then(r => r.json()),
      fetch('/api/expenses/reconciliation/report').then(r => r.json())
    ]).then(([trendsRes, budgetRes, reconcRes]) => {
      setTrends(trendsRes.data);
      setBudget(budgetRes.data);
      setReconciliation(reconcRes.data);
    });
  }, []);

  return (
    <div>
      <h2>Trends: {trends?.totalExpenses}</h2>
      <h2>Match Rate: {reconciliation?.matchRate}%</h2>
      <h2>Over Budget: {budget?.overBudgetCount}</h2>
    </div>
  );
}
```

---

## Support & Questions

For issues or questions:
1. Check error codes section above
2. Verify authentication/permissions
3. Check parameter validation
4. Review business/branch scope
5. Contact: support@marthingtonbms.com
