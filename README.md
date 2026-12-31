# Ease Bill

Jewellery billing and stock app by Bazaarly Digital Technology.

Each shop runs its own copy on the shop's own Supabase and Vercel accounts. It uses the **same Supabase project as the shop's online store** (bazaarly-store), so the shop has one stock list. Every Ease Bill table name starts with `eb_`.

## Build status
| Step | What | Status |
|---|---|---|
| 1 | Login, Owner / Manager / Cashier roles, Today's rates, own purities, Staff, Activity log | **built, on branch `step-1-rates-staff`** |
| 2 | Item names and pieces (tag, weights, VA, making, HUID), barcode tags, stock list | **built, on branch `step-2-stock`** |
| 3 | Billing, payments, bill numbers, thermal receipt, A4 invoice, estimate, held bills, Settings, delete a bill with a reason | **built, on branch `step-3-billing`** |
| 4 | Old gold, gold schemes, customers and dues | |
| 5 | Day close, reports | |
| 6 | Importer for the SuprBill backup file | |

## Set up for a shop
1. In the shop's Supabase SQL editor, run each file in `supabase/migrations/` in number order. They are safe to run again.
2. On Vercel, import this repo and set the variables from `.env.example`. Use the same project URL and keys as the shop's store.
3. Open the app and sign in with the store's admin login. The first time, it asks for your name and makes you the **Owner**.
4. Owner → **Settings**: shop name, GSTIN, state, UPI ID, invoice terms, and the next bill number (to carry on from old software).
5. Owner → **Staff** adds Manager and Cashier logins.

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

## Barcode tags
Tags print at 95 × 15 mm (jewellery tail tags, TSC printer). The first ~60 mm holds a Code 128 barcode of the tag number, the item name, purity, gross and net weight and HUID; the rest is the tail. Check the layout on the shop's own label roll before the first big print.

## Local development
```
npm install
cp .env.example .env.local   # fill in
npm run dev                  # http://localhost:3200
```
