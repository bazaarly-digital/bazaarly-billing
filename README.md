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
| S1 | Many shops in one system: shop_id everywhere, shop fence in the database, one login in several shops, shop switcher | **built, on branch `s1-many-shops`** |
| 6 | Importer for the SuprBill backup file | |

## Set up the system (once)
1. In Ease Bill's Supabase SQL editor, run each file in `supabase/migrations/` in number order. They are safe to run again. **`0006_shop_isolation.sql` must always run last**, and again after any new migration.
2. On Vercel, import this repo and set the variables from `.env.example`.

## A new shop
1. The owner signs in (sign-up with mobile OTP comes in S2). A login with no shop sees **Create your shop**; they become its **Owner**.
2. Owner → **Settings**: shop name, GSTIN, state, UPI ID, invoice terms, and the next bill number (to carry on from old software).
3. Owner → **Staff** adds Manager and Cashier logins. An email that already has a login (for example, someone who works in another shop) is linked, and its password stays the same.
4. Someone who works in more than one shop picks the shop from the switcher in the top bar.

## Keeping shops apart
- Every `eb_` table has `shop_id`. `eb_shop_id()` is the shop the signed-in login is working in; `eb_role()` is their role in that shop.
- Screens read tables directly, and row level security only returns rows of that shop.
- All changes go through database functions that run as the role `eb_api`. That role cannot get around row level security, so a function can only read or change rows of the caller's shop, and new rows are stamped with it.
- Nine functions run as the database owner because they must look past one shop: who is signed in (`eb_uid`, `eb_shop_id`, `eb_role`, `eb_staff_name`), `eb_create_shop`, `eb_my_shops`, `eb_set_shop`, the server-only `eb_user_id_by_email`, and the public bill link `eb_public_bill`.
- Numbers count per shop: bill numbers, tag numbers, old gold and scheme numbers. Item names, tag prefixes, purities and customer mobiles are unique inside a shop, not across shops.
- The server's service key is only used to create staff logins; linking a login to a shop uses the owner's own session.

## Who can do what
| | Owner | Manager | Cashier |
|---|---|---|---|
| See today's rates | ✓ | ✓ | ✓ |
| Set today's rates | ✓ | ✓ | |
| Add a purity (e.g. Silver 80%) | ✓ | | |
| Add or turn off staff | ✓ | | |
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
