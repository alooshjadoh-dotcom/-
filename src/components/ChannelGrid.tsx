import { useState } from 'react';
import { Activity, Play } from 'lucide-react';
import type { Channel, ChannelProbeResult } from '../types/channel';
import { ChannelLogo } from './ChannelLogo';

interface ChannelGridProps {
  channels: Channel[];
  activeChannelId: string;
  onSelectChannel: (channel: Channel) => void;
}

export function ChannelGrid({
  channels,
  activeChannelId,
  onSelectChannel,
}: ChannelGridProps) {
  const [probeMap, setProbeMap] = useState<Record<string, ChannelProbeResult | 'loading'>>({});

  const handleProbeChannel = async (ch: Channel) => {
    setProbeMap((prev) => ({ ...prev, [ch.id]: 'loading' }));
    try {
      const res = await fetch(`/api/stream-probe?url=${encodeURIComponent(ch.streamUrl)}`);
      const data = (await res.json()) as ChannelProbeResult;
      setProbeMap((prev) => ({ ...prev, [ch.id]: data }));
    } catch {
      setProbeMap((prev) => ({
        ...prev,
        [ch.id]: { reachable: false, status: 0, latencyMs: 0, error: 'تعذر الفحص' },
      }));
    }
  };

  return (
    <section id="channels-directory" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            دليل القنوات والشعارات المباشرة
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            جميع قنوات ملف البث مع شعار كل قناة واسمها الكامل وفحص سرعة الاستجابة الفعلي
          </p>
        </div>

        <span className="text-xs text-slate-400 font-mono-nums">
          إجمالي القنوات: {channels.length}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {channels.map((ch) => {
          const isActive = ch.id === activeChannelId;
          const probe = probeMap[ch.id];

          return (
            <article
              key={ch.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                isActive
                  ? 'bg-violet-600/10 border-violet-500/60'
                  : 'bg-[#11151E] border-white/10 hover:border-white/20'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <ChannelLogo channel={ch} size="lg" />
                  <span className="font-mono-nums text-xs text-slate-500">
                    #{String(ch.order).padStart(2, '0')}
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold text-white leading-snug">
                    {ch.name}
                  </h3>
                  <p className="text-xs font-medium text-violet-300 mt-0.5">
                    {ch.arabicName}
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                    {ch.subtitle}
                  </p>
                </div>

                <div className="text-xs text-slate-400 font-mono-nums">
                  <span>{ch.edgeHost || 'HLS'}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{ch.groupTitle}</span>
                </div>

                {probe && probe !== 'loading' && (
                  <div className="text-xs font-mono-nums pt-1 border-t border-white/5">
                    {probe.reachable ? (
                      <span className="text-emerald-400">
                        متصل · {probe.latencyMs} ms
                      </span>
                    ) : (
                      <span className="text-rose-400">
                        غير متاح ({probe.error || `HTTP ${probe.status}`})
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-rose-600 text-white'
                      : 'bg-violet-600 hover:bg-violet-500 text-white'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isActive ? 'يعمل الآن' : 'شاهد القناة'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleProbeChannel(ch)}
                  disabled={probe === 'loading'}
                  title="فحص سرعة الخادم"
                  aria-label={`فحص سرعة ${ch.name}`}
                  className="w-9 h-9 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-slate-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Activity className={`w-4 h-4 ${probe === 'loading' ? 'animate-pulse text-violet-400' : ''}`} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
