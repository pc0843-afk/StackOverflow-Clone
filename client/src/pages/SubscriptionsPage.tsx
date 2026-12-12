import { useState, useEffect } from 'react';
import { Crown, Check, Download, Receipt, Calendar } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth, PlanDetails } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PaymentModal } from '../components/PaymentModal';

export function SubscriptionsPage() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [plans, setPlans] = useState<PlanDetails[]>([]);
  const [mySub, setMySub] = useState<any>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanDetails | null>(null);

  const load = async () => {
    const planRes = await apiFetch<{ plans: PlanDetails[] }>('/api/subscriptions/plans');
    setPlans(planRes.plans);
    if (user) {
      const subRes = await apiFetch('/api/subscriptions/me');
      setMySub(subRes);
    }
  };

  useEffect(() => {
    load();
  }, [user]);

  const handleCancel = async () => {
    try {
      await apiFetch('/api/subscriptions/cancel', { method: 'POST' });
      await refreshUser();
      await load();
      notify('Subscription auto-renewal cancelled.', 'info');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t('membershipPlans')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          Powered by Razorpay & Stripe checkout with instant activation, unique PDF invoices, and confirmation emails.
        </p>
      </div>

      {/* Active Subscription Card */}
      {user && mySub && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('currentPlan')}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-extrabold text-slate-900">
                {mySub.currentPlan.name} Plan
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                  mySub.status === 'active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {mySub.status}
              </span>
            </div>
            {mySub.renewalDate && (
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {t('renewalDate')}: {new Date(mySub.renewalDate).toLocaleDateString()}
              </div>
            )}
          </div>
          {user.subscriptionPlan !== 'free' && mySub.status === 'active' && (
            <button
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
            >
              Cancel Renewal
            </button>
          )}
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {plans.map((plan) => {
          const isCurrent = user?.subscriptionPlan === plan.id;
          const isGold = plan.id === 'gold';
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between space-y-5 shadow-xs ${
                isGold
                  ? 'bg-gradient-to-b from-amber-50 to-white border-amber-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-lg text-slate-900 flex items-center gap-1.5">
                    {isGold && <Crown className="w-4 h-4 text-amber-500" />}
                    {plan.name}
                  </h3>
                  {isCurrent && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      Active
                    </span>
                  )}
                </div>

                <div className="text-2xl font-extrabold text-slate-900">
                  ₹{plan.priceInr}
                  <span className="text-xs font-medium text-slate-500">/month</span>
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.id === 'free' ? (
                <div className="py-2 text-center text-xs font-semibold text-slate-400 border border-slate-200 rounded-xl">
                  Default Tier
                </div>
              ) : (
                <button
                  onClick={() =>
                    user
                      ? setSelectedPlan(plan)
                      : notify('Please sign in first to subscribe.', 'info')
                  }
                  disabled={isCurrent}
                  className={`w-full py-2.5 rounded-xl text-xs font-bold transition ${
                    isCurrent
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : isGold
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                        : 'bg-orange-600 hover:bg-orange-700 text-white'
                  }`}
                >
                  {isCurrent ? t('currentPlan') : t('upgradeNow')}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Payment History & Downloadable Invoices */}
      {user && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-orange-600" />
            {t('paymentHistory')}
          </h2>
          {!mySub?.payments?.length ? (
            <p className="text-xs text-slate-500 py-4">No membership payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-4">Invoice #</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Gateway</th>
                    <th className="py-2 pr-4">Billing Email</th>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mySub.payments.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">
                        {p.invoice_number}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">{p.plan_name}</td>
                      <td className="py-2.5 pr-4">₹{p.amount_inr}</td>
                      <td className="py-2.5 pr-4 uppercase">{p.provider}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{p.billing_email}</td>
                      <td className="py-2.5 pr-4 text-slate-500">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <a
                          href={`/api/subscriptions/invoices/${encodeURIComponent(p.invoice_number)}/download`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <PaymentModal
        plan={selectedPlan}
        onClose={() => setSelectedPlan(null)}
        onSuccess={() => {
          setSelectedPlan(null);
          load();
        }}
      />
    </div>
  );
}
