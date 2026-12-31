import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { adminGet } from '../adminApi';
import { fmtNum } from '../ui';

export interface RahbarApiKeyInfo {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAtJalali: string | null;
  createdAtJalali: string;
}

export interface RahbarLedgerEntry {
  id: string;
  type: 'TOPUP' | 'SHIPMENT_CHARGE' | 'REFUND';
  amountRials: string;
  balanceAfterRials: string;
  note: string;
  createdAtJalali: string;
}

export interface RahbarTenant {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  supportPhone: string | null;
  brandColor?: string;
  smsEnabled?: boolean;
  creditBalanceRials: string;
  pricePerShipmentRials: string;
  createdAtJalali: string;
  counts: { shipments: number; apiKeys: number; smsOutbox: number; driverMagicLinks: number };
  activeApiKeys?: RahbarApiKeyInfo[];
  recentLedger?: RahbarLedgerEntry[];
}

export interface RahbarShipmentRow {
  id: string;
  trackingCode: string;
  externalWaybillCode: string | null;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  originCity: string;
  destinationCity: string;
  currentStatus: string;
  isDelayed: boolean;
  delayReason: string | null;
  packageCount: number;
  receiverPhoneMasked: string;
  driverPhoneMasked: string;
  createdAtJalali: string;
  lastEventAtJalali: string;
}

export interface RahbarSmsRow {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  trackingCode: string | null;
  externalWaybillCode: string | null;
  recipientRole: 'CUSTOMER' | 'DRIVER';
  recipientPhoneMasked: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  provider: string;
  attempts: number;
  lastError: string | null;
  createdAtJalali: string;
  sentAtJalali: string | null;
}

export interface RahbarOverviewData {
  totalTenants: number;
  totalShipments: number;
  smsSummary: Record<string, number>;
  smsByRole?: {
    CUSTOMER?: Record<string, number>;
    DRIVER?: Record<string, number>;
  };
  tenants: RahbarTenant[];
  recentShipments?: RahbarShipmentRow[];
  recentSms?: RahbarSmsRow[];
}

export interface RahbarOverviewResponse {
  ok: boolean;
  available: boolean;
  reason?: string;
  publicUrl?: string;
  data?: RahbarOverviewData;
}

export const SHIPMENT_STATUS_LABELS: Record<string, { label: string; tone: 'neutral' | 'info' | 'warn' | 'success' | 'danger' }> = {
  REGISTERED: { label: 'ثبت اولیه', tone: 'neutral' },
  ACCEPTED: { label: 'تحویل به باربری', tone: 'neutral' },
  ARRIVED_AT_BRANCH: { label: 'ورود به شعبه', tone: 'info' },
  ARRIVED_AT_WAREHOUSE: { label: 'ورود به انبار', tone: 'info' },
  LOADED: { label: 'بارگیری شده', tone: 'info' },
  DEPARTED: { label: 'حرکت به مقصد', tone: 'info' },
  IN_TRANSIT: { label: 'در مسیر', tone: 'info' },
  CHECKPOINT_REACHED: { label: 'عبور از ایستگاه', tone: 'info' },
  TRANSFERRED: { label: 'انتقال میانی', tone: 'info' },
  ARRIVED_AT_DESTINATION: { label: 'رسیده به شهر مقصد', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'در حال توزیع', tone: 'info' },
  READY_FOR_PICKUP: { label: 'آماده تحویل', tone: 'info' },
  DELIVERED: { label: 'تحویل داده شد', tone: 'success' },
  DELAY_REPORTED: { label: 'دارای تأخیر', tone: 'danger' },
  DELAY_RESOLVED: { label: 'رفع تأخیر', tone: 'info' },
  DELIVERY_FAILED: { label: 'تحویل ناموفق', tone: 'danger' },
  RETURN_INITIATED: { label: 'در حال مرجوعی', tone: 'danger' },
  RETURNED: { label: 'مرجوع شده', tone: 'danger' },
  CANCELLED: { label: 'لغو شده', tone: 'danger' },
};

export function formatTomanFromRials(rialsStr: string): string {
  try {
    const toman = BigInt(rialsStr) / 10n;
    return `${fmtNum(Number(toman))} تومان`;
  } catch {
    return '—';
  }
}

const RAHBAR_CHANGED_EVENT = 'rahbar:data-changed';

export function notifyRahbarChanged() {
  window.dispatchEvent(new CustomEvent(RAHBAR_CHANGED_EVENT));
}

export function useRahbarOverview() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [res, setRes] = useState<RahbarOverviewResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const json = await adminGet<RahbarOverviewResponse>('/rahbar/overview');
      setRes(json);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات ره‌بار', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
    const onRefresh = () => {
      void load();
    };
    window.addEventListener(RAHBAR_CHANGED_EVENT, onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener(RAHBAR_CHANGED_EVENT, onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [load]);

  return { loading, res, load };
}
