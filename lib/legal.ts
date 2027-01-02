// Legal pages (decision 122). The text is a draft for a lawyer to check before the first outside shop
// signs up. Business details marked FILL come from the CEO; until then the pages show a visible blank.

// Change this together with eb_terms_version() in 0010_legal.sql when owners must agree again.
export const TERMS_VERSION = '2027-01-02'
export const TERMS_DATE = '2 January 2027'

export const FILL = '__FILL__'
export const BUSINESS = {
  tradeName: 'Bazaarly Digital Technology',
  legalForm: FILL as string,        // e.g. "a sole proprietorship owned by <name>"
  address: FILL as string,          // registered address
  city: 'Bengaluru, Karnataka',
  supportPhone: FILL as string,
  supportEmail: FILL as string,
  grievanceName: FILL as string,
  grievanceEmail: FILL as string,
  hours: 'Monday to Saturday, 10 am to 7 pm (IST), except public holidays',
}

// Who else handles data for Ease Bill, and why
export const PROCESSORS = [
  { name: 'Supabase', what: 'Database, sign-in and backups: all shop data is stored here' },
  { name: 'Vercel', what: 'Runs the Ease Bill website and app' },
  { name: 'Razorpay', what: 'Takes plan payments (UPI, card, net banking, auto-pay). Ease Bill never sees card numbers or UPI PINs' },
  { name: 'MSG91', what: 'Sends sign-in codes and reminder SMS to the owner\'s and staff mobile numbers' },
  { name: 'Resend', what: 'Sends emails to Bazaarly about shops (for example, a daily summary)' },
]
