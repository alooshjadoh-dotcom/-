import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#171C28] hover:bg-violet-600/20 border border-violet-500/40 text-xs font-semibold text-violet-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 text-violet-400" />
        <span>
          {isInstallable
            ? 'تثبيت التطبيق على الجهاز'
            : isIOS
              ? 'تثبيت على آيفون / آيباد'
              : 'تثبيت التطبيق'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-[#11151E] border border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="أيقونة تطبيق beIN Live"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl border border-white/15 object-cover"
                />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    تثبيت beIN Live على جهازك
                  </h3>
                  <p className="text-xs text-slate-400">
                    تشغيل مستقل بملء الشاشة مع أيقونة على الشاشة الرئيسية
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">1.</span>
                  <span>
                    افتح رابط التطبيق في متصفح <strong>Safari</strong> مباشرة.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">2.</span>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    اضغط على زر المشاركة <Share className="w-4 h-4 inline text-violet-400" /> في شريط Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">3.</span>
                  <span>
                    مرّر للأسفل واختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">1.</span>
                  <span>
                    افتح رابط التطبيق المنشور في نافذة متصفح مستقلة (Chrome أو Edge) وليس داخل إطار المعاينة.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">2.</span>
                  <span>
                    اضغط على أيقونة التثبيت في شريط العنوان أو قائمة المتصفح واختر{' '}
                    <strong>«تثبيت التطبيق» (Install App)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-nums text-violet-400 font-bold">3.</span>
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="w-4 h-4 text-violet-400 shrink-0" />
                    <span>سيظهر التطبيق فوراً بأيقونة مستقلة على هاتفك أو جهاز الكمبيوتر.</span>
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 border border-amber-400/40 px-3.5 py-2 text-xs font-semibold text-white shadow-xl">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>أنت غير متصل بالإنترنت — يتم عرض البيانات المخزنة مؤقتاً</span>
    </div>
  );
}
