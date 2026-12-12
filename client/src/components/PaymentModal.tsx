import React, { useState } from 'react';
import { X, CreditCard, ShieldCheck, CheckCircle2, Loader2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth, PlanDetails } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function PaymentModal({
  plan,
  onClose,
  onSuccess,
}: {
  plan: PlanDetails | null;
  onClose: () => void;
  onSuccess: (invoiceNumber: string) => void;
}) {
  const { user, setUserDirect } = useAuth();
  const { notify } = useToast();

  const [provider, setProvider] = useState<'razorpay' | 'stripe'>('razorpay');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [billingName, setBillingName] = useState(user?.fullName || user?.username || '');
  const [billingEmail, setBillingEmail] = useState(user?.email || '');
  const [billingAddress, setBillingAddress] = useState(user?.location || '');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  if (!plan) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setError('');

    try {
      const order = await apiFetch<{
        mode: string;
        provider: string;
        orderId: string;
        orderToken?: string;
        amountInr: number;
      }>('/api/subscriptions/create-order', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id, provider }),
      });

      const verified = await apiFetch<{
        success: boolean;
        payment: { invoice_number: string };
        user: any;
      }>('/api/subscriptions/verify-payment', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          provider,
          orderId: order.orderId,
          orderToken: order.orderToken,
          billingName,
          billingEmail,
          billingAddress,
        }),
      });

      setUserDirect(verified.user);
      notify(
        `${plan.name} Plan activated! Invoice ${verified.payment.invoice_number} emailed.`,
        'success'
      );
      onSuccess(verified.payment.invoice_number);
    } catch (err: any) {
      setError(err.message || 'Payment failed.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <CreditCard className="w-5 h-5 text-orange-600" />
            <span>Complete Membership Checkout</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePay} className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">{plan.name} Plan</div>
              <div className="text-xs text-slate-600">Monthly recurring developer membership</div>
            </div>
            <div className="text-xl font-extrabold text-orange-700">₹{plan.priceInr}/mo</div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setProvider('razorpay')}
              className={`p-2.5 rounded-xl border text-sm font-semibold transition ${
                provider === 'razorpay'
                  ? 'border-blue-600 bg-blue-50 text-blue-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Razorpay (INR)
            </button>
            <button
              type="button"
              onClick={() => setProvider('stripe')}
              className={`p-2.5 rounded-xl border text-sm font-semibold transition ${
                provider === 'stripe'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Stripe Checkout
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            {(['upi', 'card', 'netbanking'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`py-2 rounded-lg border font-semibold uppercase ${
                  paymentMethod === m
                    ? 'border-orange-500 bg-orange-50 text-orange-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Name</label>
              <input
                type="text"
                required
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Billing Email (Invoice Confirmation)
              </label>
              <input
                type="email"
                required
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Billing Address
              </label>
              <input
                type="text"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="City, State, Country"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Instant activation & PDF invoice
            </span>
            <button
              type="submit"
              disabled={processing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Pay ₹{plan.priceInr}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
