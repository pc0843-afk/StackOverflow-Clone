import express from 'express';
import crypto from 'node:crypto';
import { db, withTransaction } from '../db.js';
import { APP_SECRET, PLANS } from '../config.js';
import { sanitizeUser } from '../utils/auth.js';
import { sendEmail } from '../utils/mailer.js';
import { generateInvoicePdfBuffer } from '../utils/invoice.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function isRazorpayLiveConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

router.get('/plans', (_req, res) => {
  res.json({
    plans: Object.values(PLANS),
    razorpayLiveMode: isRazorpayLiveConfigured(),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_devstack_demo',
  });
});

router.get('/me', requireAuth, (req, res) => {
  const payments = db
    .prepare('SELECT * FROM subscriptions_payments WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  res.json({
    currentPlan: PLANS[req.user.subscriptionPlan] || PLANS.free,
    status: req.user.subscriptionStatus,
    renewalDate: req.user.subscriptionRenewalDate,
    payments,
  });
});

router.post('/create-order', requireAuth, async (req, res) => {
  const { planId, provider = 'razorpay' } = req.body || {};
  const plan = PLANS[planId];
  if (!plan || plan.id === 'free') {
    return res.status(400).json({ error: 'Please select a paid membership plan (Bronze, Silver, or Gold).' });
  }

  const amountPaise = plan.priceInr * 100;

  if (provider === 'razorpay' && isRazorpayLiveConfigured()) {
    try {
      const auth = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
      ).toString('base64');
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `rcpt_${req.user.id}_${Date.now()}`,
          notes: { userId: String(req.user.id), planId: plan.id },
        }),
      });
      const rzpOrder = await response.json();
      if (!response.ok) {
        return res.status(502).json({ error: rzpOrder.error?.description || 'Razorpay order creation failed.' });
      }
      return res.json({
        mode: 'live',
        provider: 'razorpay',
        orderId: rzpOrder.id,
        amountPaise,
        amountInr: plan.priceInr,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        plan,
      });
    } catch (err) {
      return res.status(502).json({ error: `Payment gateway unreachable: ${err.message}` });
    }
  }

  // Test / Sandbox Razorpay or Stripe Order
  const orderId = `order_${provider}_${crypto.randomBytes(6).toString('hex')}`;
  const orderToken = crypto
    .createHmac('sha256', APP_SECRET)
    .update(`${req.user.id}:${orderId}:${plan.id}:${plan.priceInr}`)
    .digest('hex');

  res.json({
    mode: 'sandbox',
    provider,
    orderId,
    orderToken,
    amountPaise,
    amountInr: plan.priceInr,
    currency: 'INR',
    keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_devstack_demo',
    plan,
  });
});

router.post('/verify-payment', requireAuth, async (req, res) => {
  const {
    planId,
    provider = 'razorpay',
    orderId,
    paymentId,
    signature,
    orderToken,
    billingName,
    billingEmail,
    billingAddress = '',
  } = req.body || {};

  const plan = PLANS[planId];
  if (!plan || plan.id === 'free') {
    return res.status(400).json({ error: 'Invalid subscription plan.' });
  }
  if (!orderId) {
    return res.status(400).json({ error: 'Order ID is required.' });
  }

  let verified = false;
  if (provider === 'razorpay' && isRazorpayLiveConfigured() && signature && paymentId) {
    const expectedSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    verified = expectedSig === signature;
  } else if (orderToken) {
    const expectedToken = crypto
      .createHmac('sha256', APP_SECRET)
      .update(`${req.user.id}:${orderId}:${plan.id}:${plan.priceInr}`)
      .digest('hex');
    verified = expectedToken === orderToken;
  }

  if (!verified) {
    return res.status(400).json({ error: 'Payment signature verification failed.' });
  }

  const now = new Date();
  const periodStart = now.toISOString();
  const periodEnd = new Date(now.getTime() + 30 * 86_400_000).toISOString();
  const finalPaymentId = paymentId || `pay_${provider}_${crypto.randomBytes(6).toString('hex')}`;

  const year = now.getFullYear();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM subscriptions_payments').get();
  const seq = String(countRow.cnt + 1).padStart(4, '0');
  const invoiceNumber = `INV-${year}-${seq}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const bName = (billingName || req.user.fullName || req.user.username).trim();
  const bEmail = (billingEmail || req.user.email).trim();

  const paymentRow = withTransaction(() => {
    const resInsert = db.prepare(`
      INSERT INTO subscriptions_payments (
        user_id, plan_id, plan_name, amount_inr, currency, provider,
        provider_order_id, provider_payment_id, invoice_number, billing_name,
        billing_email, billing_address, status, period_start, period_end, created_at
      ) VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)
    `).run(
      req.user.id,
      plan.id,
      `${plan.name} Plan`,
      plan.priceInr,
      provider,
      orderId,
      finalPaymentId,
      invoiceNumber,
      bName,
      bEmail,
      billingAddress.trim(),
      periodStart,
      periodEnd,
      periodStart
    );

    db.prepare(`
      UPDATE users SET
        subscription_plan = ?,
        subscription_status = 'active',
        subscription_renewal_date = ?
      WHERE id = ?
    `).run(plan.id, periodEnd, req.user.id);

    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, NULL, 'subscription', ?, ?, '/subscriptions', ?)
    `).run(
      req.user.id,
      `${plan.name} Membership Activated!`,
      `Your ${plan.name} Plan (INR ${plan.priceInr}/month) is now active. Invoice ${invoiceNumber} generated.`,
      periodStart
    );

    return db
      .prepare('SELECT * FROM subscriptions_payments WHERE id = ?')
      .get(resInsert.lastInsertRowid);
  });

  const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  let pdfBuffer = null;
  try {
    pdfBuffer = await generateInvoicePdfBuffer(paymentRow, updatedUser);
  } catch {
    pdfBuffer = null;
  }

  await sendEmail({
    userId: req.user.id,
    to: bEmail,
    subject: `Payment Confirmation & Invoice ${invoiceNumber} — ${plan.name} Plan`,
    body: `Hello ${bName},\n\nThank you for upgrading to the ${plan.name} Plan on StackOverflow Community!\n\nPlan Details:\n- Plan: ${plan.name} Plan\n- Amount Paid: INR ${plan.priceInr}\n- Invoice Number: ${invoiceNumber}\n- Payment ID: ${finalPaymentId}\n- Active Until / Renewal Date: ${new Date(periodEnd).toDateString()}\n- Features Unlocked: ${plan.features.join(', ')}\n\nYou can download your PDF invoice anytime from your Profile & Subscription Dashboard.`,
    attachments: pdfBuffer
      ? [{ filename: `${invoiceNumber}.pdf`, content: pdfBuffer }]
      : [],
  });

  res.status(201).json({
    success: true,
    payment: paymentRow,
    user: sanitizeUser(updatedUser),
  });
});

router.post('/cancel', requireAuth, (req, res) => {
  db.prepare("UPDATE users SET subscription_status = 'cancelled' WHERE id = ?").run(req.user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ success: true, user: sanitizeUser(updated) });
});

router.get('/invoices/:invoiceNumber/download', requireAuth, async (req, res) => {
  const { invoiceNumber } = req.params;
  const payment = db
    .prepare('SELECT * FROM subscriptions_payments WHERE invoice_number = ?')
    .get(invoiceNumber);

  if (!payment) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  if (payment.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Unauthorized to download this invoice.' });
  }

  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(payment.user_id);
  const pdf = await generateInvoicePdfBuffer(payment, owner);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoiceNumber}.pdf"`);
  res.send(pdf);
});

export default router;
