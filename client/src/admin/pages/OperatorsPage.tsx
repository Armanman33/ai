import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { adminPatch, adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { useRunner } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { PERMISSION_LABELS, ROLE_LABELS, label } from '../labels';
import { Badge, Button, Card, DateTime, ErrorState, Field, Modal, PageHeader, ReasonDialog, Select, Skeleton, TextInput } from '../ui';

interface Op {
  id: string;
  username: string;
  displayName: string;
  role: string;
  extraPermissions: string[];
  permissions: string[];
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  disabledReason: string | null;
}

interface Catalog {
  roles: { id: string; label: string; permissions: string[] }[];
  permissions: string[];
  superOnly: string[];
}

export const OperatorsPage: React.FC = () => {
  const list = useAdminQuery<{ admins: Op[] }>('/operators');
  const catalog = useAdminQuery<Catalog>('/operators/catalog');
  const { admin: me } = useAdminAuth();
  const run = useRunner(list.reload);

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Op | null>(null);
  const [disabling, setDisabling] = useState<Op | null>(null);
  const [resetting, setResetting] = useState<Op | null>(null);

  // فرم ساخت
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('support');
  const [extra, setExtra] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // رمز بازنشانی
  const [newPw, setNewPw] = useState('');

  if (list.error && !list.data) return <ErrorState message={list.error.message} onRetry={list.reload} />;
  const roleDef = (id: string) => catalog.data?.roles.find((r) => r.id === id);
  const extraCandidates = (roleId: string) =>
    (catalog.data?.permissions ?? []).filter((p) => !catalog.data?.superOnly.includes(p) && !(roleDef(roleId)?.permissions ?? []).includes(p));

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const create = async () => {
    setBusy(true);
    const ok = await run(() => adminPost('/operators', { username: username.trim(), displayName: displayName.trim(), password, role, extraPermissions: extra }), 'حساب مدیر ساخته شد.');
    setBusy(false);
    if (ok) {
      setCreateOpen(false);
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('support');
      setExtra([]);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    const ok = await run(() => adminPatch(`/operators/${editing.id}`, { role: editing.role, extraPermissions: editing.extraPermissions, displayName: editing.displayName }), 'تغییرات ذخیره شد.');
    setBusy(false);
    if (ok) setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="مدیران و دسترسی‌ها"
        subtitle="ساخت حساب، تعیین نقش و مجوزها، و لغو دسترسی. همه‌ی تغییرها تأیید مجدد رمز می‌خواهند و ثبت می‌شوند."
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" aria-hidden /> مدیر جدید
          </Button>
        }
      />
      {!list.data ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="grid gap-3">
          {list.data.admins.map((a) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-black text-neutral-900">
                    {a.displayName} <span className="text-xs font-normal text-neutral-500 font-mono">@{a.username}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <Badge tone="brand">{label(ROLE_LABELS, a.role)}</Badge>
                    <Badge tone={a.isActive ? 'success' : 'danger'}>{a.isActive ? 'فعال' : 'غیرفعال'}</Badge>
                    {a.mustChangePassword && <Badge tone="warn">باید رمز را عوض کند</Badge>}
                    {a.id === me?.id && <Badge tone="info">شما</Badge>}
                  </div>
                  <div className="text-xs text-neutral-500 mt-1.5">
                    آخرین ورود: <DateTime value={a.lastLoginAt} />
                  </div>
                  {a.disabledReason && !a.isActive && <div className="text-xs text-red-700 mt-1">دلیل غیرفعال‌سازی: {a.disabledReason}</div>}
                  {a.extraPermissions.length > 0 && <div className="text-xs text-neutral-600 mt-1">مجوز اضافه: {a.extraPermissions.map((p) => label(PERMISSION_LABELS, p)).join('، ')}</div>}
                </div>
                {a.id !== me?.id && (
                  <div className="flex flex-wrap gap-2">
                    <Button small onClick={() => setEditing({ ...a })}>
                      ویرایش نقش
                    </Button>
                    <Button small onClick={() => setResetting(a)}>
                      بازنشانی رمز
                    </Button>
                    {a.isActive ? (
                      <Button small variant="danger" onClick={() => setDisabling(a)}>
                        لغو دسترسی
                      </Button>
                    ) : (
                      <Button small variant="dark" onClick={() => void run(() => adminPatch(`/operators/${a.id}`, { isActive: true }), 'حساب دوباره فعال شد.')}>
                        فعال‌سازی
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {catalog.data && (
        <Card>
          <h2 className="text-sm font-extrabold mb-3">نقش‌ها و مجوزهای پیش‌فرض</h2>
          <div className="grid md:grid-cols-2 gap-3">
            {catalog.data.roles.map((r) => (
              <div key={r.id} className="rounded-xl border border-neutral-200 p-3">
                <div className="font-bold text-sm mb-1.5">{label(ROLE_LABELS, r.id)}</div>
                <div className="flex flex-wrap gap-1">
                  {r.permissions.map((p) => (
                    <Badge key={p} tone="neutral">
                      {label(PERMISSION_LABELS, p)}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => (busy ? undefined : setCreateOpen(false))}
        title="ساخت حساب مدیر"
        wide
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button variant="dark" loading={busy} disabled={!username || !displayName || password.length < 12} onClick={create}>
              ساخت حساب
            </Button>
          </>
        }
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="نام کاربری (انگلیسی)">
            <TextInput value={username} onChange={(e) => setUsername(e.target.value)} dir="ltr" autoCapitalize="none" />
          </Field>
          <Field label="نام نمایشی">
            <TextInput value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
        </div>
        <Field label="رمز عبور موقت" hint="حداقل ۱۲ نویسه با حرف و عدد. مدیر جدید در اولین ورود مجبور به تغییر آن است.">
          <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" dir="ltr" />
        </Field>
        <Field label="نقش">
          <Select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setExtra([]);
            }}
            options={(catalog.data?.roles ?? []).map((r) => ({ value: r.id, label: r.label }))}
          />
        </Field>
        {role !== 'super_admin' && (
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-bold text-neutral-700 mb-1.5">مجوزهای اضافه‌تر از نقش (اختیاری)</legend>
            {extraCandidates(role).map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={extra.includes(p)} onChange={() => setExtra((x) => toggle(x, p))} />
                {label(PERMISSION_LABELS, p)}
              </label>
            ))}
          </fieldset>
        )}
      </Modal>

      <Modal
        open={editing !== null}
        onClose={() => (busy ? undefined : setEditing(null))}
        title={`ویرایش ${editing?.displayName ?? ''}`}
        wide
        footer={
          <>
            <Button onClick={() => setEditing(null)} disabled={busy}>
              انصراف
            </Button>
            <Button variant="dark" loading={busy} onClick={saveEdit}>
              ذخیره
            </Button>
          </>
        }
      >
        {editing && (
          <>
            <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2">با تغییر نقش یا مجوزها، همه‌ی نشست‌های باز این مدیر بسته می‌شود.</p>
            <Field label="نام نمایشی">
              <TextInput value={editing.displayName} onChange={(e) => setEditing({ ...editing, displayName: e.target.value })} />
            </Field>
            <Field label="نقش">
              <Select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value, extraPermissions: [] })} options={(catalog.data?.roles ?? []).map((r) => ({ value: r.id, label: r.label }))} />
            </Field>
            {editing.role !== 'super_admin' && (
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-bold text-neutral-700 mb-1.5">مجوزهای اضافه</legend>
                {extraCandidates(editing.role).map((p) => (
                  <label key={p} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={editing.extraPermissions.includes(p)} onChange={() => setEditing({ ...editing, extraPermissions: toggle(editing.extraPermissions, p) })} />
                    {label(PERMISSION_LABELS, p)}
                  </label>
                ))}
              </fieldset>
            )}
          </>
        )}
      </Modal>

      <ReasonDialog
        open={disabling !== null}
        title={`لغو دسترسی ${disabling?.displayName ?? ''}`}
        danger
        confirmLabel="لغو دسترسی"
        description="حساب غیرفعال می‌شود و همه‌ی نشست‌های بازش فوراً بسته می‌شود. سوابق فعالیت‌های قبلی او حفظ می‌شود."
        onClose={() => setDisabling(null)}
        onSubmit={async (reason) => {
          if (disabling && (await run(() => adminPatch(`/operators/${disabling.id}`, { isActive: false, reason }), 'دسترسی لغو شد.'))) setDisabling(null);
        }}
      />

      <Modal
        open={resetting !== null}
        onClose={() => (busy ? undefined : setResetting(null))}
        title={`بازنشانی رمز ${resetting?.displayName ?? ''}`}
        footer={
          <>
            <Button onClick={() => setResetting(null)} disabled={busy}>
              انصراف
            </Button>
            <Button
              variant="dark"
              loading={busy}
              disabled={newPw.length < 12}
              onClick={async () => {
                if (!resetting) return;
                setBusy(true);
                const ok = await run(() => adminPost(`/operators/${resetting.id}/reset-password`, { newPassword: newPw }), 'رمز بازنشانی شد.');
                setBusy(false);
                if (ok) {
                  setResetting(null);
                  setNewPw('');
                }
              }}
            >
              بازنشانی
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600 leading-7">رمز جدید موقت است؛ مدیر در ورود بعدی باید آن را عوض کند و همه‌ی نشست‌های قبلی‌اش بسته می‌شود.</p>
        <Field label="رمز موقت جدید">
          <TextInput type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" dir="ltr" />
        </Field>
      </Modal>
    </div>
  );
};
