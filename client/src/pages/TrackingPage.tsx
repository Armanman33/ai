import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, RefreshCw, Truck } from 'lucide-react';
import { usePageSeo } from '../lib/seo';

interface TrackingConfigResponse {
  ok: boolean;
  available: boolean;
  embedUrl: string;
  origin: string;
}

/**
 * Extracts a tracking code from URL hash (#code=...) or query (?code=...)
 * and immediately strips it from the browser address bar for privacy & SMS deep links.
 */
function extractAndCleanInitialCode(): string | null {
  try {
    const hash = window.location.hash.replace(/^#/, '');
    const hashParams = new URLSearchParams(hash);
    let code = hashParams.get('code');

    if (!code) {
      const searchParams = new URLSearchParams(window.location.search);
      code = searchParams.get('code');
    }

    if (code && code.trim()) {
      window.history.replaceState(null, '', '/tracking');
      return code.trim();
    }
  } catch {
    // Ignore malformed hash/query
  }
  return null;
}

export const TrackingPage: React.FC = () => {
  const navigate = useNavigate();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingCodeRef = useRef<string | null>(null);

  const [config, setConfig] = useState<TrackingConfigResponse | null>(null);
  const [status, setStatus] = useState<'checking' | 'loading_frame' | 'ready' | 'unavailable'>('checking');
  const [frameHeight, setFrameHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(window.innerHeight, 760) : 820
  );
  const [attempt, setAttempt] = useState(0);

  usePageSeo({
    title: 'بارم کجاست؟ | رهگیری آنلاین بار با کد رهگیری — چی‌کجا',
    description:
      'رهگیری آنلاین محموله‌های باربری با کد رهگیری ۱۲ رقمی بدون نیاز به ثبت‌نام؛ مشاهده وضعیت لحظه‌ای، مسیر محموله و تاریخچه تأییدشده در چی‌کجا.',
    canonicalPath: '/tracking',
    robots: 'index, follow',
  });

  // Read #code=... once on mount and immediately remove it from the address bar
  useEffect(() => {
    const code = extractAndCleanInitialCode();
    if (code) {
      pendingCodeRef.current = code;
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    setStatus('checking');
    try {
      const res = await fetch('/api/tracking/config', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as TrackingConfigResponse | null;
      if (!res.ok || !data || !data.ok || !data.available || !data.embedUrl) {
        setConfig(data);
        setStatus('unavailable');
        return;
      }
      setConfig(data);
      setStatus('loading_frame');
    } catch {
      setStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig, attempt]);

  // Safety timeout: if the Rahbar 2 iframe fails to signal readiness, show graceful fallback
  useEffect(() => {
    if (status !== 'loading_frame') return;
    const timer = window.setTimeout(() => {
      setStatus((prev) => (prev === 'loading_frame' ? 'unavailable' : prev));
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Handle postMessage bridge from Rahbar 2 hosted embed
  useEffect(() => {
    const expectedOrigin = config?.origin || '';

    const handleMessage = (event: MessageEvent) => {
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      const data = event.data as { type?: string; height?: number } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'rahbar:ready') {
        setStatus('ready');
        if (pendingCodeRef.current && iframeRef.current?.contentWindow) {
          iframeRef.current.contentWindow.postMessage(
            { type: 'rahbar:lookup', code: pendingCodeRef.current },
            expectedOrigin || '*'
          );
          pendingCodeRef.current = null;
        }
      } else if (data.type === 'rahbar:resize' && typeof data.height === 'number' && data.height > 200) {
        const minH = typeof window !== 'undefined' ? window.innerHeight : 760;
        setFrameHeight(Math.max(Math.ceil(data.height), minH));
      } else if (data.type === 'rahbar:navigate-home') {
        navigate('/');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [config?.origin, navigate]);

  const handleRetry = () => {
    setAttempt((n) => n + 1);
  };

  if (status === 'unavailable') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-[#102A43]" dir="rtl">
        <header className="sticky top-0 z-20 border-b border-[#DCE4EB] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#00776B] text-white flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
              <span className="text-base font-extrabold text-[#102A43]">بارم کجاست؟ | رهگیری محموله</span>
            </div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-[12px] border border-[#DCE4EB] bg-white text-sm font-medium text-[#102A43] hover:border-[#00776B]/50 hover:bg-[#F4F7FA] transition-colors"
            >
              <ArrowRight className="w-4 h-4 text-[#00776B]" />
              <span>بازگشت به چی‌کجا</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE4EB] bg-white p-6 sm:p-8 shadow-sm text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FEF3C7] text-[#92400E] flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-extrabold text-[#102A43]">
                سرویس رهگیری بار موقتاً در دسترس نیست
              </h1>
              <p className="text-sm text-[#465D70] leading-7">
                در حال حاضر امکان برقراری ارتباط با سامانه رهگیری محموله‌ها وجود ندارد. سایر بخش‌های چی‌کجا به‌طور عادی فعال هستند.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRetry}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00776B] hover:bg-[#005F56] text-white text-sm font-bold transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تلاش مجدد</span>
              </button>
              <Link
                to="/"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#DCE4EB] bg-white hover:bg-[#F4F7FA] text-[#102A43] text-sm font-bold transition-colors"
              >
                <ArrowRight className="w-4 h-4" />
                <span>بازگشت به صفحه اصلی</span>
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#F4F7FA] overflow-x-clip relative">
      {status !== 'ready' && (
        <div
          className="fixed inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#F4F7FA] text-[#102A43]"
          role="status"
          aria-live="polite"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#00776B]/10 text-[#00776B] flex items-center justify-center">
            <RefreshCw className="w-6 h-6 animate-spin" />
          </div>
          <p className="text-sm font-bold">در حال بارگذاری سامانه رهگیری محموله…</p>
          <Link
            to="/"
            className="text-xs font-medium text-[#465D70] hover:text-[#00776B] underline underline-offset-4"
          >
            بازگشت به چی‌کجا
          </Link>
        </div>
      )}

      {config?.embedUrl && (
        <iframe
          key={`${config.embedUrl}-${attempt}`}
          ref={iframeRef}
          src={config.embedUrl}
          title="سامانه رهگیری عمومی محموله — ره‌بار"
          scrolling="no"
          allow="clipboard-read; clipboard-write"
          style={{
            width: '100%',
            height: `${frameHeight}px`,
            border: 'none',
            display: 'block',
            overflow: 'hidden',
            backgroundColor: '#F4F7FA',
          }}
          onError={() => setStatus('unavailable')}
        />
      )}
    </div>
  );
};

export default TrackingPage;
