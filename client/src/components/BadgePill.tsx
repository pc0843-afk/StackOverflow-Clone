import { Award, ShieldCheck, Crown } from 'lucide-react';

export function PlanBadge({ plan }: { plan?: string | null }) {
  if (!plan || plan === 'free') return null;
  if (plan === 'gold') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
        <Crown className="w-3 h-3 text-amber-600" />
        Gold
      </span>
    );
  }
  if (plan === 'silver') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-200 text-slate-800 border border-slate-300">
        <Award className="w-3 h-3 text-slate-600" />
        Silver
      </span>
    );
  }
  if (plan === 'bronze') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 border border-orange-300">
        <Award className="w-3 h-3 text-orange-600" />
        Bronze
      </span>
    );
  }
  return null;
}

export function RoleBadge({ role }: { role?: string }) {
  if (role !== 'admin') return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
      <ShieldCheck className="w-3 h-3 text-indigo-600" />
      Admin
    </span>
  );
}

export function ReputationPill({ reputation }: { reputation?: number }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200">
      ★ {reputation ?? 0}
    </span>
  );
}
