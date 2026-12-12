import { useEffect, useState } from 'react';
import { X, Mail, Smartphone, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface CommItem {
  id: number;
  channel: 'email' | 'sms';
  recipient: string;
  subject: string;
  body: string;
  otp_preview: string;
  created_at: string;
}

export function InboxDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CommItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ communications: CommItem[] }>('/api/users/me/communications');
      setItems(res.communications);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && user) load();
  }, [open, user]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
      <div className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col border-l border-slate-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="font-bold text-slate-900">Email & SMS Sandbox Inbox</h3>
            <p className="text-xs text-slate-500">OTPs, login alerts, and invoice confirmations</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!user ? (
            <p className="text-sm text-slate-500 text-center py-8">
              Log in to view your account’s dispatched emails and SMS logs.
            </p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              No emails or SMS dispatched yet in this session.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-orange-700">
                    {item.channel === 'email' ? (
                      <Mail className="w-3.5 h-3.5" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5" />
                    )}
                    {item.channel}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900">{item.subject}</div>
                <div className="text-xs text-slate-500">To: {item.recipient}</div>
                {item.otp_preview && (
                  <div className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-xs font-bold">
                    OTP: {item.otp_preview}
                  </div>
                )}
                <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans bg-white p-2.5 rounded-lg border border-slate-200 mt-1">
                  {item.body}
                </pre>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
