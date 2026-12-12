import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { ChannelGrid } from './components/ChannelGrid';
import { ChannelList } from './components/ChannelList';
import { ChannelLogo } from './components/ChannelLogo';
import { HlsPlayer } from './components/HlsPlayer';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import type {
  Channel,
  EdgeServerChoice,
  QualityPresetId,
  SpeedProfileId,
  StreamMetrics,
} from './types/channel';
import { parseM3uPlaylist } from './utils/m3uParser';

const DEFAULT_M3U_PATH = '/assets/aistudio/bein_10_0fce1d2f.m3u';
const FAVORITES_KEY = 'bein_live_favorites_v1';
const SPEED_KEY = 'bein_live_speed_v1';
const QUALITY_KEY = 'bein_live_quality_v1';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [playlistLabel, setPlaylistLabel] = useState('bein 10.m3u');

  const [activeChannelId, setActiveChannelId] = useState<string>('bein1');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<
    'all' | 'bein' | 'english' | 'favorites'
  >('all');

  const [speedProfile, setSpeedProfile] = useState<SpeedProfileId>(() => {
    try {
      const saved = localStorage.getItem(SPEED_KEY);
      if (saved === 'turbo' || saved === 'balanced' || saved === 'stable') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'turbo';
  });

  const [selectedQuality, setSelectedQuality] = useState<QualityPresetId>(() => {
    try {
      const saved = localStorage.getItem(QUALITY_KEY);
      if (
        saved === 'auto' ||
        saved === '1080' ||
        saved === '720' ||
        saved === '480' ||
        saved === '360' ||
        saved === '240'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'auto';
  });

  const [edgeChoice, setEdgeChoice] = useState<EdgeServerChoice>('auto');

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : ['bein1', 'bein2'];
    } catch {
      return ['bein1', 'bein2'];
    }
  });

  const [liveMetrics, setLiveMetrics] = useState<StreamMetrics>({
    bandwidthMbps: null,
    latencyMs: null,
    bufferSeconds: 0,
    resolution: null,
    bitrateKbps: null,
    activeEdge: '',
    status: 'idle',
    errorMessage: null,
  });

  useEffect(() => {
    let active = true;
    async function loadDefaultPlaylist() {
      setLoadingChannels(true);
      setLoadError(null);
      try {
        const res = await fetch(DEFAULT_M3U_PATH);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const text = await res.text();
        const parsed = parseM3uPlaylist(text);
        if (!active) return;
        setChannels(parsed);
        const preferred =
          parsed.find((c) => c.id === 'bein1') || parsed[0];
        if (preferred) {
          setActiveChannelId(preferred.id);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'تعذر قراءة ملف القنوات الأساسي.'
        );
      } finally {
        if (active) setLoadingChannels(false);
      }
    }
    loadDefaultPlaylist();
    return () => {
      active = false;
    };
  }, []);

  const handleSpeedChange = (next: SpeedProfileId) => {
    setSpeedProfile(next);
    try {
      localStorage.setItem(SPEED_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleQualityChange = (next: QualityPresetId) => {
    setSelectedQuality(next);
    try {
      localStorage.setItem(QUALITY_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleFavorite = (channelId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleImportM3u = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = parseM3uPlaylist(content);
      if (parsed.length > 0) {
        setChannels(parsed);
        setPlaylistLabel(file.name);
        setActiveChannelId(parsed[0].id);
        setFilterCategory('all');
        setSearchQuery('');
      }
    } catch {
      setLoadError('تعذر تحليل ملف M3U المحدد. تأكد من سلامة صيغة الملف.');
    } finally {
      e.target.value = '';
    }
  };

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (filterCategory === 'bein' && ch.category !== 'bein') return false;
      if (filterCategory === 'english' && ch.category !== 'english') return false;
      if (filterCategory === 'favorites' && !favoriteIds.includes(ch.id)) return false;

      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.arabicName.toLowerCase().includes(q) ||
        (ch.channelNumber && ch.channelNumber.includes(q)) ||
        ch.tvgId.toLowerCase().includes(q)
      );
    });
  }, [channels, filterCategory, favoriteIds, searchQuery]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId]
  );

  const handleSelectChannel = (channel: Channel) => {
    setActiveChannelId(channel.id);
    setEdgeChoice('auto');
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#090B10]/95 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand */}
          <a
            href="#top"
            className="flex items-center gap-3 whitespace-nowrap shrink-0"
          >
            <img
              src="/src/assets/images/sports_broadcast_logo_1797104145714.jpg"
              alt="شعار البث الرياضي"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-white/15"
            />
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              beIN Sports Live
            </span>
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a
              href="#live-player"
              onClick={() => setFilterCategory('all')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              البث المباشر
            </a>
            <a
              href="#live-player"
              onClick={() => setFilterCategory('bein')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              قنوات بي إن
            </a>
            <a
              href="#live-player"
              onClick={() => setFilterCategory('english')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              القنوات الإنجليزية
            </a>
            <a
              href="#channels-directory"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              دليل الشعارات
            </a>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".m3u,.m3u8,audio/x-mpegurl"
              onChange={handleImportM3u}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>استيراد M3U</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Broadcast Workspace */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-10">
        {loadingChannels ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 aspect-video rounded-xl bg-[#11151E] border border-white/10 animate-pulse" />
            <div className="lg:col-span-4 h-[500px] rounded-xl bg-[#11151E] border border-white/10 animate-pulse" />
          </div>
        ) : loadError || !activeChannel ? (
          <div className="bg-[#11151E] border border-white/10 rounded-xl p-10 text-center max-w-xl mx-auto my-12">
            <h1 className="font-display text-xl font-bold text-white mb-2">
              تعذر تحميل قائمة القنوات
            </h1>
            <p className="text-sm text-slate-400 mb-5">
              {loadError || 'لم يتم العثور على أي قنوات صالحة في ملف M3U.'}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              تحميل ملف M3U بديل
            </button>
          </div>
        ) : (
          <>
            {/* Compact Workspace Install Action Bar (auto-hides when installed) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                <span>البث الرياضي المباشر</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono-nums">{channels.length} قناة</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>يدعم الجودات الضعيفة 360p و 240p</span>
              </div>
              <PWAInstallButton />
            </div>

            {/* Primary Player + Channel Sidebar Split */}
            <section
              id="live-player"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Video Broadcast Stage (~68% width) */}
              <div className="lg:col-span-8 space-y-4">
                <HlsPlayer
                  channel={activeChannel}
                  speedProfile={speedProfile}
                  selectedQuality={selectedQuality}
                  edgeChoice={edgeChoice}
                  onChangeSpeedProfile={handleSpeedChange}
                  onChangeQuality={handleQualityChange}
                  onChangeEdgeChoice={setEdgeChoice}
                  onMetricsUpdate={setLiveMetrics}
                />

                {/* Active Channel Summary & Real Stream Telemetry */}
                <div className="bg-[#11151E] border border-white/10 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <ChannelLogo channel={activeChannel} size="lg" />
                    <div className="min-w-0">
                      <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                        {activeChannel.name}
                      </h1>
                      <div className="text-sm text-violet-300 font-medium truncate">
                        {activeChannel.arabicName}
                      </div>
                      <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{activeChannel.subtitle}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">{playlistLabel}</span>
                      </div>
                    </div>
                  </div>

                  {/* Measured Live Metrics (Tabular Numerals, Unboxed Grid) */}
                  <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 sm:border-r border-white/10 sm:pr-6 shrink-0">
                    <div>
                      <div className="text-[11px] text-slate-400">سرعة التحميل</div>
                      <div className="font-mono-nums text-sm sm:text-base font-semibold text-emerald-400 mt-0.5">
                        {liveMetrics.bandwidthMbps !== null
                          ? `${liveMetrics.bandwidthMbps} Mbps`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">زمن الاستجابة</div>
                      <div className="font-mono-nums text-sm sm:text-base font-semibold text-slate-100 mt-0.5">
                        {liveMetrics.latencyMs !== null
                          ? `${liveMetrics.latencyMs} ms`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">مخزن البث</div>
                      <div className="font-mono-nums text-sm sm:text-base font-semibold text-slate-100 mt-0.5">
                        {liveMetrics.bufferSeconds > 0
                          ? `${liveMetrics.bufferSeconds} s`
                          : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Channel Selector Sidebar (~32% width) */}
              <div className="lg:col-span-4">
                <ChannelList
                  channels={filteredChannels}
                  activeChannelId={activeChannel.id}
                  searchQuery={searchQuery}
                  filterCategory={filterCategory}
                  favoriteIds={favoriteIds}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterCategory}
                  onSelectChannel={handleSelectChannel}
                  onToggleFavorite={handleToggleFavorite}
                />
              </div>
            </section>

            {/* All Channels Logo & Name Directory Grid */}
            <ChannelGrid
              channels={channels}
              activeChannelId={activeChannel.id}
              onSelectChannel={handleSelectChannel}
            />
          </>
        )}
      </main>

      <footer className="border-t border-white/10 mt-12 py-6 text-center text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>beIN Sports Live · مشغل بث مباشر للقنوات الرياضية</span>
          <span>يدعم البث التكيفي HLS متعدد الجودات وملفات M3U</span>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
