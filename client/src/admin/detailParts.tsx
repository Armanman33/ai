import React, { useState } from 'react';
import { useToast } from '../context/ToastContext';
import { AdminApiError, adminPost } from './adminApi';
import { useAdminAuth } from './AdminAuthContext';
import { ACTION_LABELS, label } from './labels';
import { Badge, Button, Card, CardTitle, DateTime, EmptyState, Textarea } from './ui';

export interface NoteDto {
  id: string;
  kind: 'note' | 'issue';
  body: string;
  adminUsername: string;
  createdAt: string;
}

export const NotesPanel: React.FC<{
  endpoint: string; // مثل /items/ID/notes
  notes: NoteDto[];
  canAdd: boolean;
  allowIssue?: boolean;
  onAdded: () => void;
}> = ({ endpoint, notes, canAdd, allowIssue, onAdded }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { showToast } = useToast();
  const add = async (kind: 'note' | 'issue') => {
    setBusy(true);
    try {
      await adminPost(endpoint, { body: text.trim(), kind });
      setText('');
      showToast(kind === 'issue' ? 'مشکل ثبت شد.' : 'یادداشت ثبت شد.', 'success');
      onAdded();
    } catch (e) {
      showToast(e instanceof AdminApiError ? e.message : 'ثبت ناموفق بود.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardTitle>یادداشت‌های داخلی</CardTitle>
      {canAdd && (
        <div className="space-y-2 mb-3">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} placeholder="یادداشت برای هم‌تیمی‌ها (کاربر نمی‌بیند)" aria-label="متن یادداشت" />
          <div className="flex gap-2">
            <Button small variant="dark" disabled={text.trim().length < 3} loading={busy} onClick={() => add('note')}>
              ثبت یادداشت
            </Button>
            {allowIssue && (
              <Button small variant="outline" disabled={text.trim().length < 3} loading={busy} onClick={() => add('issue')}>
                ثبت به‌عنوان مشکل
              </Button>
            )}
          </div>
        </div>
      )}
      {notes.length === 0 ? (
        <p className="text-xs text-neutral-500">یادداشتی ثبت نشده است.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-sm">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 mb-1">
                <span className="font-bold">
                  {n.adminUsername} {n.kind === 'issue' && <Badge tone="danger">مشکل</Badge>}
                </span>
                <DateTime value={n.createdAt} />
              </div>
              <p className="whitespace-pre-wrap break-words">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export interface AdminHistoryEntry {
  id: string;
  adminUsername: string | null;
  action: string;
  result: string;
  details: Record<string, unknown>;
  createdAt: string;
}

/** سوابق اقدام‌های مدیریتی روی همین مورد (از Audit Log) */
export const AdminHistoryPanel: React.FC<{ entries: AdminHistoryEntry[] }> = ({ entries }) => (
  <Card>
    <CardTitle>سوابق اقدام‌های مدیریتی</CardTitle>
    {entries.length === 0 ? (
      <p className="text-xs text-neutral-500">هنوز اقدام مدیریتی ثبت نشده است.</p>
    ) : (
      <ol className="space-y-3">
        {entries.map((h) => (
          <li key={h.id} className="text-sm border-s-2 border-[#FACC15] ps-3">
            <div className="flex items-center justify-between gap-2">
              <b>{label(ACTION_LABELS, h.action)}</b>
              <span className="text-[11px] text-neutral-500">
                <DateTime value={h.createdAt} />
              </span>
            </div>
            <div className="text-xs text-neutral-500">توسط {h.adminUsername ?? 'سیستم'}</div>
            {typeof h.details.reason === 'string' && <div className="text-xs text-neutral-700 mt-1">دلیل: {h.details.reason}</div>}
            {typeof h.details.note === 'string' && <div className="text-xs text-neutral-700 mt-1">توضیح: {h.details.note}</div>}
          </li>
        ))}
      </ol>
    )}
  </Card>
);

export interface StatusHistoryEntry {
  actorRole: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdAt: string;
}

const ACTOR_LABELS: Record<string, string> = {
  finder: 'یابنده',
  loser: 'مدعی',
  system: 'سیستم',
  admin: 'مدیریت',
  safe_point_operator: 'اپراتور نقطه امن',
};

export const StatusHistoryPanel: React.FC<{ entries: StatusHistoryEntry[]; statusLabels: Record<string, string> }> = ({ entries, statusLabels }) => (
  <Card>
    <CardTitle>تاریخچه‌ی وضعیت</CardTitle>
    {entries.length === 0 ? (
      <EmptyState title="تاریخچه‌ای ثبت نشده" />
    ) : (
      <ol className="space-y-2.5">
        {entries.map((h, i) => (
          <li key={i} className="text-sm border-s-2 border-neutral-300 ps-3">
            <div className="flex items-center justify-between gap-2">
              <span>
                {h.fromStatus ? `${label(statusLabels, h.fromStatus)} ← ` : ''}
                <b>{label(statusLabels, h.toStatus)}</b>
              </span>
              <span className="text-[11px] text-neutral-500">
                <DateTime value={h.createdAt} />
              </span>
            </div>
            <div className="text-xs text-neutral-500">
              {label(ACTOR_LABELS, h.actorRole)}
              {h.note ? ` — ${h.note}` : ''}
            </div>
          </li>
        ))}
      </ol>
    )}
  </Card>
);

// ---------------------------------------------------------------------------
// اجرای عملیات مدیریتی با پیام موفقیت/خطا و تأیید مجدد رمز در صورت نیاز سرور
// ---------------------------------------------------------------------------
export function useRunner(onDone: () => void) {
  const { showToast } = useToast();
  const { withReauth } = useAdminAuth();
  return async (fn: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
    try {
      await withReauth(fn);
      showToast(successMessage, 'success');
      onDone();
      return true;
    } catch (e) {
      if (e instanceof AdminApiError && e.code === 'REAUTH_CANCELLED') return false;
      showToast(e instanceof AdminApiError ? e.message : 'عملیات ناموفق بود.', 'error');
      return false;
    }
  };
}
