# Ease Bill

Jewellery billing and stock app by Bazaarly Digital Technology.

**One Ease Bill system serves every shop** (decision 107): one Supabase project and one Vercel project on Bazaarly's own accounts, at easebill.in. Shops do not share anything: every record carries its `shop_id`, and the database itself keeps each login inside the shop it works in (see *Keeping shops apart*). Every Ease Bill table name starts with `eb_`.

## Build status
| Step | What | Status |
|---|---|---|
| 1 | Login, Owner / Manager / Cashier roles, Today's rates, own purities, Staff, Activity log | **built, on branch `step-1-rates-staff`** |
| 2 | Item names and pieces (tag, weights, VA, making, HUID), barcode tags, stock list | **built, on branch `step-2-stock`** |
| 3 | Billing, payments, bill numbers, thermal receipt, A4 invoice, estimate, held bills, Settings, delete a bill with a reason | **built, on branch `step-3-billing`** |
| 4 | Customers, loyalty points and tiers, dues (khata), old gold vouchers, gold savings schemes | **built, on branch `step-4-customers`** |
| 5 | Day close with cash count and cash out, reports (day, month, GST, items, stock) with Excel download, customer bill link | **built, on branch `step-5-dayclose`** |
| S1 | Many shops in one system (shop fence in the database), one login = one shop, branches with their own stock, bill numbers and day close, stock transfers, branch rate | **merged into main** |
| S2 | Sign-up with mobile OTP (MSG91), 7-day trial with everything in Pro, read-only after the trial, staff sign in with mobile + password | **merged into main** |
| S3 | Plans by logins and branches, monthly or yearly, Razorpay pay now and auto-pay, upgrade credit, lower plan at renewal, receipts, reminder SMS | **merged into main** |
| S4 | Bazaarly control centre (in the website admin panel), "Let Bazaarly help", pause, manual payments, daily email | **merged into main** |
| S6 | Terms, Privacy, Refunds, Contact pages; agreement at sign-up and once for existing shops; 6-month keeping, warning SMS, deletion from the control centre | **built, on branch `s6-legal`** |
| 6 | Importer for the SuprBill backup file | |

## Set up the system (once)
1. In Ease Bill's Supabase SQL editor, run each file in `supabase/migrations/` in number order. They are safe to run again. **`0099_shop_isolation.sql` must always run last**, and again after any new migration.
2. On Vercel, import this repo and set the variables from `.env.example`.
3. OTP SMS (decision 112):
   - Bazaarly completes DLT registration and gets an OTP template approved, for example "Your Ease Bill code is ##otp##. Do not share it. - Bazaarly", then sets it up in MSG91.
   - Supabase → Authentication → Sign In / Providers → **Phone**: turn it on (any provider can be picked there; the hook below does the sending), code length 6.
   - Supabase → Authentication → **Hooks** → *Send SMS hook* → HTTPS → `https://<domain>/api/hooks/send-sms`. Copy the secret it makes into Vercel as `SEND_SMS_HOOK_SECRET`.
   - In Vercel, set `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` (and `MSG91_OTP_VAR` if the template's variable is not called `otp`). The CEO types these in; they are never sent in chat.

## A new shop
1. The owner opens `/signup` (the website's *Start free trial* button) or `/login`, enters their mobile number and the 6-digit SMS code, then the shop name, their name and state. They become the **Owner** and get a **7-day free trial with everything in Pro** (2 branches). A mobile number gets one trial only.
2. Owner → **Settings**: shop name, GSTIN, state, UPI ID, invoice terms, and the next bill number (to carry on from old software).
3. Owner → **Staff** adds Manager and Cashier logins by **mobile number and password** (no SMS is sent, so no cost each time staff sign in), and picks the branch each one works in. Staff sign in at `/login` → *Sign in with password*. If they forget it, the owner presses **Set password**. Older email logins still work there. A login belongs to one shop only: an email already working in another shop is refused.
4. Owner → **Settings → Branches** adds a branch (Pro plan: 2 included, more as an add-on; Starter and Standard: 1).

## Trial and plans (decision 112)
- The owner sees *Free trial: N days left* in the top bar.
- When the trial (or a paid plan) ends, the shop becomes **read-only**. Everyone can still sign in, open bills and download reports. New bills, rates, stock, customers and settings are refused **by the database**, with a message saying the trial has ended. The owner can still switch staff off. Nothing is deleted; data is kept for 90 days (reminders come with S3/S4).
- Bazaarly can still turn a plan on by hand with the server-only `eb_admin_set_plan(shop, plan, paid_until, extra_branches)`.

## Plans and payment (decision 115)
| Plan | Monthly | Yearly (10 months) | Logins | Branches |
|---|---|---|---|---|
| Starter | ₹499 | ₹4,990 | Owner + 2 staff | 1 |
| Standard | ₹699 | ₹6,990 | Owner + 5 staff | 1 |
| Pro | ₹1,499 | ₹14,990 | Unlimited | 2, then ₹499 a month (₹4,990 a year) each |

- Every plan has every feature. The staff and branch limits are checked in the database. No GST is added while Bazaarly is not GST registered, and each payment gets a plain **receipt** (`BZR/2627/00001`), not a tax invoice.
- **Pay now** (Plan tab): the database works out the amount, Razorpay checkout takes UPI, card or net banking, and the server checks Razorpay's signature before the plan switches on.
  - Same plan: adds a period after the paid time.
  - Higher plan: starts now, and the unused part of the current period is taken off.
  - Lower plan: starts when the current period ends (the daily job switches it), and only if the shop's staff and branches fit.
- **Auto-pay** (UPI AutoPay or card, Razorpay Subscriptions): if the shop has paid time left, the first charge is when it ends. For a higher plan, pay the difference with Pay now first. Paying for a different plan turns an old auto-pay off. The owner can turn auto-pay off any time; the paid time stays.
- **Webhook** `/api/hooks/razorpay` records renewals and payments where the browser closed. Each Razorpay payment counts once.
- **Daily job** `/api/cron/daily` (Vercel cron, 9 am IST, needs `CRON_SECRET`): switches lower plans on, and sends the reminder SMS 3 days before and on the last day of a trial or plan, to shops without auto-pay. The owner also sees a banner from 7 days before.
- Set up: Razorpay keys and webhook, the reminder SMS template, and `CRON_SECRET` (see `.env.example`). The CEO types the keys into Vercel; they are never sent in chat.

## Branches (decision 109)
- **Shared by all branches:** customers, points and tiers, dues, schemes, old gold vouchers, item names, purities, settings.
- **Each branch has its own:** stock, bills, bill numbers (e.g. `GST/2627/00001` at Main and `TPT/2627/00001` at Tirupati), day close and cash out. A branch can have its own address, phone, GSTIN and state; empty fields use the shop's.
- **Rates:** one rate for the shop. On the Rates page a branch can tick *Only for this branch* for the day, and go back with *Use the shop's rate*.
- **Stock transfers** (Stock → Transfers): owner or manager sends pieces by tag; they are *in transit* and cannot be billed until someone at the other branch presses *Receive*. The sending branch can cancel with a reason before that.
- **Who sees what:** cashiers and managers work in their own branch. The owner, and managers given *all branches*, switch branch in the top bar or pick *All branches* to look at everything; billing, adding stock, old gold and day close need one branch chosen.
- A branch with stock cannot be closed, the first branch cannot be closed, and a branch's bill prefix cannot change once it has bills.

## Keeping shops apart
- Every `eb_` table has `shop_id`. `eb_shop_id()` is the signed-in login's shop; `eb_role()` is their role; `eb_branch_id()` is the branch they are working in (null in *All branches*).
- Stock, bills, bill lines, bill payments, bill numbers, day closes and cash out also have `branch_id`, and functions only see the current branch's rows. Shared records that happen at a counter (old gold, payouts, scheme and dues payments, the activity log) record the branch without being fenced by it.
- Screens read tables directly, and row level security only returns rows of that shop.
- All changes go through database functions that run as the role `eb_api`. That role cannot get around row level security, so a function can only read or change rows of the caller's shop, and new rows are stamped with it.
- 19 functions run as the database owner because they must look past one shop or one branch, and each names the shop in every query: who is signed in and where (`eb_uid`, `eb_shop_id`, `eb_role`, `eb_staff_name`, `eb_all_branches`, `eb_branch_id`, `eb_need_branch`), `eb_create_shop`, `eb_my_branches`, `eb_set_branch`, `eb_save_branch`, `eb_link_staff`, the server-only `eb_user_id_by_email`, the public bill link `eb_public_bill`, dues across branches `eb_dues_balance`, tag numbers across branches `eb_tag_taken`, and the three stock transfer functions. The list is in `0099_shop_isolation.sql`.
- Numbers count per shop: tag numbers, old gold, scheme and transfer numbers. Bill numbers count per branch. Item names, tag prefixes, purities and customer mobiles are unique inside a shop, not across shops.
- The server's service key is only used to create staff logins; linking a login to a shop uses the owner's own session.

## Who can do what
| | Owner | Manager | Cashier |
|---|---|---|---|
| See today's rates | ✓ | ✓ | ✓ |
| Set today's rates | ✓ | ✓ | |
| Add a purity (e.g. Silver 80%) | ✓ | | |
| Add or turn off staff | ✓ | | |
| Add or change branches | ✓ | | |
| Switch branch / see All branches | ✓ | if given *all branches* | |
| Send stock to another branch, cancel a transfer | ✓ | ✓ | |
| Receive a transfer at their branch | ✓ | ✓ | ✓ |
| Set a rate only for their branch | ✓ | ✓ | |
| See the activity log | ✓ | ✓ | |
| See stock | ✓ | ✓ | ✓ |
| Add item names and pieces, change or remove pieces, print tags | ✓ | ✓ | |
| Make bills, take payment, print receipt / invoice / estimate | ✓ | ✓ | ✓ |
| Change VA or making on a bill (logged) | ✓ | ✓ | |
| Give a discount | any | any | up to the limit in Settings |
| Delete a bill (number kept, marked Deleted, pieces back in stock) | ✓ | ✓ | |
| Settings, next bill number | ✓ | | |
| Customers: add, edit, collect dues | ✓ | ✓ | ✓ |
| Leave part of a bill as dues | ✓ | ✓ | |
| Adjust points by hand | ✓ | | |
| Take old gold (agree a value above the worked-out value) | ✓ (✓) | ✓ (✓) | ✓ (no) |
| Pay out or cancel an old gold voucher | ✓ | ✓ | |
| Scheme plans | ✓ | | |
| Join a scheme, take instalments | ✓ | ✓ | ✓ |
| Close a scheme early (no bonus) | ✓ | ✓ | |
| Note cash out, count the drawer and close the day | ✓ | ✓ | ✓ |
| Reopen a closed day, cancel a cash-out entry | ✓ | ✓ | |
| Reports and Excel downloads | ✓ | ✓ | |
| Turn a bill's customer link off or on | ✓ | ✓ | |

These rules are enforced in the database, not only on screen. Nobody can change or delete the activity log, not even the server key.

## Billing rules (enforced in the database)
- The server works out every price. The screen only shows it; if the total the till sends does not match, the bill is refused.
- Gold price: net weight × today's rate. VA grams = net × VA %, VA ₹ = VA grams × rate. Making per gram, fixed, or % of gold value. Plus stones. GST 3% (CGST 1.5% + SGST 1.5%, or IGST 3% for another state), rounded to the rupee. Fixed-price (MRP) items include GST.
- A gold piece cannot be billed until today's rate for its purity is set.
- A piece is marked Sold when billed and cannot be billed twice, even from two tills at once.
- Bill numbers run PREFIX/2627/00001 with no gaps, starting again each April. The owner can move the next number forward, never back.
- Bills are never removed. Deleting marks a bill Deleted with a reason; its number stays.
- Payments must add up to the bill. Cash of ₹2,00,000 or more on one bill is refused (Income Tax s.269ST). Bills above ₹2,00,000 need the customer's name and PAN (rule 114B).
- Held bills are kept on that computer only.

## Customers, old gold and schemes (step 4)
- A customer is saved by mobile number from a bill, an old gold voucher or a scheme.
- **Old gold:** net = gross − stone − less; fine = net × touch %; value = fine × today's pure (24K / silver 999) rate, less deduction % and less ₹, rounded down. Voucher numbers run OG/2627/0001 per financial year. A voucher is used on a bill for the same customer, or paid out by the owner or a manager.
- **Schemes:** the owner sets plans (monthly amount, months, bonus as extra instalments or a fixed ₹). Running schemes keep the terms they joined on. When every instalment is paid the bonus is added and the balance can be used on a bill. Numbers run GS-0001.
- **Points:** off until Settings has "points per ₹100" above 0. Earned on the bill total less points used; used as payment on a later bill. Tiers are by spend in the last 12 months.
- **Dues:** part of a bill can be left as dues by the owner or a manager (name and mobile needed). Any staff can take a dues payment.
- Deleting a bill gives back old gold, scheme money and points, and cancels its dues. A bill whose dues were partly paid cannot be deleted until that money is returned.
- Money records (payments, points, old gold, schemes, dues) can never be deleted, not even with the server key.

## Day close, reports and bill links (step 5)
- **Should be in the drawer** = cash left in the drawer at the last close + cash from bills + cash dues and scheme instalments − old gold paid out in cash − cash out.
- Count by notes (₹500 … ₹10) and coins. A shortage or excess needs a note and goes to the activity log. Choose how much stays in the drawer for tomorrow; the rest goes to the locker or bank.
- Once a day is closed nobody can add cash out for it. The owner or a manager can reopen it and close again; the first close stays on record.
- Reports: day-wise, month-wise, GST summary (HSN, B2B bills, documents issued), item-wise sales, stock in hand. Each has quick dates, Download for Excel (CSV) and Print.
- **Customer bill link:** each bill has a secret 64-character link (QR on the receipt and invoice). It shows only that invoice; the mobile is partly hidden and PAN and address are never sent. The owner can switch links off for the whole shop in Settings, and the owner or a manager can switch off one bill's link.

## Barcode tags
Tags print at 95 × 15 mm (jewellery tail tags, TSC printer). The first ~60 mm holds a Code 128 barcode of the tag number, the item name, purity, gross and net weight and HUID; the rest is the tail. Check the layout on the shop's own label roll before the first big print.

## Local development
```
npm install
cp .env.example .env.local   # fill in
npm run dev                  # http://localhost:3200
```

## Bazaarly control centre (decisions 118, 119)
The screens live in the **website admin panel** (`/admin/easebill`, owner only). They never get this project's service key.
- The admin panel calls `POST /api/bazaarly` here, signed with `EASEBILL_CC_SECRET` (HMAC over time, one-time id and body).
  - A request must be under 5 minutes old, and each id works once.
  - Only these actions exist: list shops, one shop, extend trial, record payment, pause, continue, note, help link. Each runs a server-only `eb_cc_` function.
- Everything Bazaarly does is written to the shop's activity log as "Bazaarly". Notes stay private to Bazaarly.
- **Pause**: the shop becomes read-only and shows Bazaarly's message. Nothing is deleted, and paying does not un-pause it.
- **Manual payment** (cash, bank or UPI to Bazaarly): you choose the plan and period, and whether it starts today or when the paid time ends. The amount is prefilled from the price list. The shop must fit the plan's staff and branch limits. It gets the same BZR receipt.
- **Let Bazaarly help**: the owner turns it on in Settings for 24 hours, view only or with changes.
  - The control centre then makes a one-time link, valid for 2 minutes, to `/help/enter`. It signs the browser in as that shop's own "Bazaarly support" login, at manager level with all branches.
  - This login has a random password each time, is not counted as staff, and works only while the permission lasts.
  - The shop sees a banner, and the owner can stop it at once.
- **Daily email**: the daily job sends the CEO one summary (sign-ups, payments, failed auto-pays, trials and plans ending in 3 days) through Resend.
- Set up: `EASEBILL_CC_SECRET` (the same value in both projects), `NEXT_PUBLIC_SITE_URL`, `RESEND_API_KEY`, `RESEND_FROM`, `BAZAARLY_ALERT_EMAIL`. The CEO types these in; they are never sent in chat.

## Legal pages and keeping data (decision 122)
- Public pages: `/terms`, `/privacy`, `/refunds`, `/contact`. The text is a **draft for a lawyer to check** before the first outside shop signs up. Business details live in `lib/legal.ts` (`BUSINESS`); any not yet given shows on the page as a yellow "[to be filled: …]".
- **Agreeing:** new shops tick "I agree" at sign-up; the database refuses a shop without it. The owner of an existing shop sees a one-time screen (`/agree`); staff are never blocked. Every agreement is kept in `eb_terms_agreed` (who, version, when).
  - To publish a changed version: update the text, `TERMS_VERSION` in `lib/legal.ts` and `eb_terms_version()` in `0010_legal.sql`. Every owner then agrees again.
- **Keeping data:** when a trial or plan ends without renewal, the shop is read-only.
  - At 5 months the daily job sends the owner an SMS (template `MSG91_DELETION_TEMPLATE_ID`, variables shop and date). The shop counts as warned only if the SMS was sent. Renewing clears the warning.
  - After 6 months, and at least 30 days after the warning, the shop shows in the control centre under **Due for deletion**. It is deleted only when Bazaarly types the shop name and presses Delete; nothing is automatic.
  - Deletion removes all shop records and its logins. It keeps the payment receipts and the shop name (8 years, accounts law), the used-trial mobile number, and a one-line record in `eb_cc_deletions`.
  - Records that can never be deleted (bills, payments, the activity log…) stay that way. The one exception is this whole-shop deletion, marked for its own database step only.
