// IPaymentGateway from the UML class diagram: charge() and refund().
//
// This is a SANDBOX gateway for development and class demos: no real money moves.
// It follows the same rules as a real gateway (approve / decline / wrong PIN), so the
// booking logic can be tested. To go live, write a BkashGatewayAdapter (or a card
// processor adapter) with the same two functions using the merchant credentials.

const crypto = require('crypto');
const { normalizePhone } = require('../utils/validation');

const SANDBOX = {
  walletPin: '12345',         // bKash / Nagad: correct PIN
  lowBalancePin: '00000',     // bKash / Nagad: simulates "insufficient balance"
  approvedCard: '4242424242424242',
  declinedCard: '4000000000000002',
};

function luhnOk(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return digits.length >= 12 && sum % 10 === 0;
}

/** Checks the form fields before charging. Returns { fields } with errors, or { clean } details. */
function validatePaymentDetails(method, body = {}) {
  const fields = {};
  if (method === 'bkash' || method === 'nagad') {
    const wallet = normalizePhone(body.walletNumber);
    if (!wallet) fields.walletNumber = 'Enter the wallet number, e.g. 017XXXXXXXX.';
    if (typeof body.pin !== 'string' || !/^\d{5}$/.test(body.pin)) fields.pin = 'Enter the 5-digit PIN.';
    return { fields, clean: { wallet, pin: body.pin } };
  }
  if (method === 'card') {
    const digits = String(body.cardNumber || '').replace(/\D/g, '');
    if (!luhnOk(digits)) fields.cardNumber = 'Enter a valid card number.';
    const m = String(body.expiry || '').match(/^(\d{2})\s*\/\s*(\d{2})$/);
    if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) {
      fields.expiry = 'Use MM/YY.';
    } else {
      const lastDay = new Date(Date.UTC(2000 + Number(m[2]), Number(m[1]), 0, 23, 59));
      if (lastDay < new Date()) fields.expiry = 'This card has expired.';
    }
    if (!/^\d{3,4}$/.test(String(body.cvc || ''))) fields.cvc = 'Enter the 3-digit CVC.';
    return { fields, clean: { digits } };
  }
  return { fields: { method: 'Choose bKash, Nagad, card or cash on delivery.' }, clean: {} };
}

/** Charges the amount. Resolves { ok, transactionId, reason?, cardLast4? }. Never stores PINs or full card numbers. */
async function charge({ method, amount, clean }) {
  const transactionId = `SBX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  if (!(amount > 0)) return { ok: false, transactionId, reason: 'Invalid amount.' };

  if (method === 'bkash' || method === 'nagad') {
    if (clean.pin === SANDBOX.walletPin) return { ok: true, transactionId };
    if (clean.pin === SANDBOX.lowBalancePin) return { ok: false, transactionId, reason: 'Insufficient balance in the wallet.' };
    return { ok: false, transactionId, reason: 'Wrong PIN. Please try again.' };
  }
  const cardLast4 = clean.digits.slice(-4);
  if (clean.digits === SANDBOX.approvedCard) return { ok: true, transactionId, cardLast4 };
  if (clean.digits === SANDBOX.declinedCard) return { ok: false, transactionId, cardLast4, reason: 'Card declined by the bank.' };
  return { ok: false, transactionId, cardLast4, reason: 'Sandbox mode accepts only the test cards (see the hint on the payment screen).' };
}

async function refund(transactionId) {
  return { ok: true, refundId: `RFD-${String(transactionId).slice(4)}` };
}

module.exports = { charge, refund, validatePaymentDetails, SANDBOX };
