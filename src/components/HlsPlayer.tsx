import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Check,
  Copy,
  Gauge,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  Channel,
  EdgeServerChoice,
  QualityOption,
  QualityPresetId,
  SpeedProfileId,
  StreamMetrics,
} from '../types/channel';
import { buildEdgeStreamUrl, toProxiedStreamUrl } from '../utils/m3uParser';
import { ChannelLogo } from './ChannelLogo';

interface HlsPlayerProps {
  channel: Channel;
  speedProfile: SpeedProfileId;
  selectedQuality: QualityPresetId;
  edgeChoice: EdgeServerChoice;
  onChangeSpeedProfile: (profile: SpeedProfileId) => void;
  onChangeQuality: (quality: QualityPresetId) => void;
  onChangeEdgeChoice: (edge: EdgeServerChoice) => void;
  onMetricsUpdate?: (metrics: StreamMetrics) => void;
}

const QUALITY_PRESETS: Array<{
  id: QualityPresetId;
  label: string;
  hint: string;
  height: number | null;
}> = [
  { id: 'auto', label: 'تلقائي (Auto)', hint: 'الجودة الأصلية', height: null },
  { id: '1080', label: '1080p · FHD', hint: 'جودة عالية جداً', height: 1080 },
  { id: '720', label: '720p · HD', hint: 'جودة متوسطة', height: 720 },
  { id: '480', label: '480p · SD', hint: 'توفير بيانات', height: 480 },
  { id: '360', label: '360p · جودة ضعيفة', hint: 'للإنترنت الضعيف (~480 Kbps)', height: 360 },
  { id: '240', label: '240p · أضعف جودة', hint: 'توفير أقصى (~230 Kbps)', height: 240 },
];

const SPEED_PROFILES: Record<
  SpeedProfileId,
  {
    label: string;
    shortLabel: string;
    description: string;
    hlsConfig: Partial<Hls['config']>;
  }
> = {
  turbo: {
    label: 'السرعة الفائقة · زمن استجابة منخفض',
    shortLabel: 'سرعة فائقة',
    description: 'أقل تأخير ممكن للبث المباشر مع جلب مسبق للأجزاء',
    hlsConfig: {
      lowLatencyMode: true,
      liveSyncDurationCount: 2,
      liveMaxLatencyDurationCount: 5,
      maxBufferLength: 10,
      maxMaxBufferLength: 20,
      startFragPrefetch: true,
      enableWorker: true,
      fragLoadingMaxRetry: 4,
      manifestLoadingMaxRetry: 4,
      manifestLoadingTimeOut: 10000,
      fragLoadingTimeOut: 12000,
    },
  },
  balanced: {
    label: 'توازن ذكي · بث FHD مستقر',
    shortLabel: 'متوازن FHD',
    description: 'توازن مثالي بين سرعة التشغيل وثبات الصورة',
    hlsConfig: {
      lowLatencyMode: false,
      liveSyncDurationCount: 3,
      liveMaxLatencyDurationCount: 8,
      maxBufferLength: 22,
      maxMaxBufferLength: 45,
      startFragPrefetch: true,
      enableWorker: true,
      fragLoadingMaxRetry: 6,
      manifestLoadingMaxRetry: 6,
      manifestLoadingTimeOut: 12000,
      fragLoadingTimeOut: 15000,
    },
  },
  stable: {
    label: 'ثبات عالي · للشبكات المتقلبة',
    shortLabel: 'ثبات عالي',
    description: 'تخزين مؤقت أعمق لمنع التقطيع عند ضعف الاتصال',
    hlsConfig: {
      lowLatencyMode: false,
      liveSyncDurationCount: 4,
      liveMaxLatencyDurationCount: 12,
      maxBufferLength: 40,
      maxMaxBufferLength: 80,
      startFragPrefetch: true,
      enableWorker: true,
      fragLoadingMaxRetry: 10,
      manifestLoadingMaxRetry: 8,
      manifestLoadingTimeOut: 15000,
      fragLoadingTimeOut: 20000,
    },
  },
};

export function HlsPlayer({
  channel,
  speedProfile,
  selectedQuality,
  edgeChoice,
  onChangeSpeedProfile,
  onChangeQuality,
  onChangeEdgeChoice,
  onMetricsUpdate,
}: HlsPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const transcodeSessionRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [selectedQualityIndex, setSelectedQualityIndex] = useState<number>(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [metrics, setMetrics] = useState<StreamMetrics>({
    bandwidthMbps: null,
    latencyMs: null,
    bufferSeconds: 0,
    resolution: null,
    bitrateKbps: null,
    activeEdge: channel.edgeHost || 'cdn',
    status: 'connecting',
    errorMessage: null,
  });

  const resolvedUpstreamUrl = useMemo(
    () => buildEdgeStreamUrl(channel.streamUrl, edgeChoice),
    [channel.streamUrl, edgeChoice]
  );

  const activeEdgeHost = useMemo(() => {
    try {
      return new URL(resolvedUpstreamUrl).hostname;
    } catch {
      return channel.edgeHost || 'cdn';
    }
  }, [resolvedUpstreamUrl, channel.edgeHost]);

  const updateMetrics = useCallback((patch: Partial<StreamMetrics>) => {
    setMetrics((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    onMetricsUpdate?.(metrics);
  }, [metrics, onMetricsUpdate]);

  // Sync volume & mute to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted;
  }, [volume, isMuted]);

  // Listen to fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Main HLS Lifecycle
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    const abortController = new AbortController();

    setQualities([]);
    setSelectedQualityIndex(-1);
    setQualityMenuOpen(false);
    setIsPlaying(false);

    updateMetrics({
      status: 'connecting',
      errorMessage: null,
      activeEdge: activeEdgeHost,
      bandwidthMbps: null,
      latencyMs: null,
      resolution: null,
      bitrateKbps: null,
      bufferSeconds: 0,
    });

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const stopPreviousSession = (sessionId: string | null) => {
      if (!sessionId) return;
      fetch(`/api/transcode-hls/${sessionId}/stop`, {
        method: 'POST',
        keepalive: true,
      }).catch(() => undefined);
    };

    if (transcodeSessionRef.current) {
      stopPreviousSession(transcodeSessionRef.current);
      transcodeSessionRef.current = null;
    }

    const attachPlaybackSource = (streamSourceUrl: string, targetHeight: number | null) => {
      if (cancelled) return;
      const profileCfg = SPEED_PROFILES[speedProfile].hlsConfig;

      if (Hls.isSupported()) {
        const hls = new Hls({
          ...profileCfg,
          autoStartLoad: true,
          capLevelToPlayerSize: false,
        });
        hlsRef.current = hls;

        let mediaRecoveryAttempts = 0;

        hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
          const parsedLevels: QualityOption[] = data.levels.map((lvl, idx) => {
            const height = lvl.height || 0;
            const label =
              height >= 1080
                ? `${height}p FHD`
                : height >= 720
                  ? `${height}p HD`
                  : height > 0
                    ? `${height}p SD`
                    : `جودة ${idx + 1}`;
            return {
              index: idx,
              label,
              height,
              width: lvl.width || 0,
              bitrateKbps: Math.round((lvl.bitrate || 0) / 1000),
            };
          });
          setQualities(parsedLevels);

          if (targetHeight !== null && parsedLevels.length > 1) {
            const closest = parsedLevels.reduce((best, item) =>
              Math.abs(item.height - targetHeight) < Math.abs(best.height - targetHeight)
                ? item
                : best
            );
            hls.currentLevel = closest.index;
            setSelectedQualityIndex(closest.index);
          }

          video.play().catch(() => {
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => undefined);
          });
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
          const level = hls.levels[data.level];
          if (level) {
            const res =
              level.width && level.height ? `${level.width}×${level.height}` : null;
            updateMetrics({
              resolution: res,
              bitrateKbps: level.bitrate ? Math.round(level.bitrate / 1000) : null,
            });
          }
        });

        hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
          const stats = data.frag.stats;
          const durationMs = Math.max(1, stats.loading.end - stats.loading.start);
          const latencyMs = Math.max(1, Math.round(stats.loading.first - stats.loading.start));
          const mbps = Number(((stats.loaded * 8) / (durationMs * 1000)).toFixed(2));

          let bufferSeconds = 0;
          if (video.buffered.length > 0) {
            const end = video.buffered.end(video.buffered.length - 1);
            bufferSeconds = Math.max(0, Number((end - video.currentTime).toFixed(1)));
          }

          const nativeRes =
            video.videoWidth && video.videoHeight
              ? `${video.videoWidth}×${video.videoHeight}`
              : null;

          updateMetrics({
            bandwidthMbps: mbps,
            latencyMs,
            bufferSeconds,
            ...(nativeRes ? { resolution: nativeRes } : {}),
          });
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;

          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            updateMetrics({
              status: 'error',
              errorMessage:
                'تعذر الاتصال بخادم البث المباشر حالياً أو أن رابط القناة متوقف من المصدر.',
            });
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < 2) {
            mediaRecoveryAttempts += 1;
            hls.recoverMediaError();
          } else {
            updateMetrics({
              status: 'error',
              errorMessage:
                'حدث خطأ أثناء فك تشفير بث الفيديو. يمكنك تبديل السيرفر أو إعادة المحاولة.',
            });
          }
        });

        hls.loadSource(streamSourceUrl);
        hls.attachMedia(video);
        return;
      }

      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = streamSourceUrl;
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => undefined);
        });
        return;
      }

      updateMetrics({
        status: 'error',
        errorMessage: 'متصفحك الحالي لا يدعم تشغيل بث HLS المباشر.',
      });
    };

    const needsServerTranscode =
      selectedQuality === '720' ||
      selectedQuality === '480' ||
      selectedQuality === '360' ||
      selectedQuality === '240';

    if (!needsServerTranscode) {
      const targetHeight = selectedQuality === '1080' ? 1080 : null;
      attachPlaybackSource(toProxiedStreamUrl(resolvedUpstreamUrl), targetHeight);
    } else {
      fetch(
        `/api/transcode-hls/start?url=${encodeURIComponent(resolvedUpstreamUrl)}&quality=${selectedQuality}`,
        { method: 'POST', signal: abortController.signal }
      )
        .then(async (res) => {
          const data = (await res.json()) as {
            sessionId?: string;
            playlistUrl?: string;
            error?: string;
          };
          if (!res.ok || !data.playlistUrl || !data.sessionId) {
            throw new Error(data.error || 'تعذر تجهيز البث بهذه الجودة.');
          }
          if (cancelled) {
            stopPreviousSession(data.sessionId);
            return;
          }
          transcodeSessionRef.current = data.sessionId;
          attachPlaybackSource(data.playlistUrl, null);
        })
        .catch((err) => {
          if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
          updateMetrics({
            status: 'error',
            errorMessage:
              'تعذر تشغيل الجودة المنخفضة بسبب عدم استجابة خادم القناة المصدر حالياً.',
          });
        });
    }

    return () => {
      cancelled = true;
      abortController.abort();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (transcodeSessionRef.current) {
        stopPreviousSession(transcodeSessionRef.current);
        transcodeSessionRef.current = null;
      }
      if (video.src) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [resolvedUpstreamUrl, speedProfile, selectedQuality, reloadNonce, activeEdgeHost, updateMetrics]);

  // Attach native video element events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlaying = () => {
      setIsPlaying(true);
      const res =
        video.videoWidth && video.videoHeight
          ? `${video.videoWidth}×${video.videoHeight}`
          : null;
      updateMetrics({
        status: 'playing',
        errorMessage: null,
        ...(res ? { resolution: res } : {}),
      });
    };

    const handlePause = () => {
      setIsPlaying(false);
    };

    const handleWaiting = () => {
      updateMetrics({ status: 'buffering' });
    };

    const handleLoadedMetadata = () => {
      if (video.videoWidth && video.videoHeight) {
        updateMetrics({ resolution: `${video.videoWidth}×${video.videoHeight}` });
      }
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('pause', handlePause);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);

    return () => {
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [updateMetrics]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };

  const handleJumpLive = () => {
    const hls = hlsRef.current;
    const video = videoRef.current;
    if (!video) return;
    if (hls && typeof hls.liveSyncPosition === 'number' && hls.liveSyncPosition > 0) {
      video.currentTime = hls.liveSyncPosition;
      video.play().catch(() => undefined);
    } else if (video.buffered.length > 0) {
      video.currentTime = video.buffered.end(video.buffered.length - 1);
      video.play().catch(() => undefined);
    }
  };

  const handleSelectQualityPreset = (presetId: QualityPresetId) => {
    setQualityMenuOpen(false);
    if (presetId === selectedQuality) return;

    // If current HLS manifest already contains multiple native levels, switch instantaneously
    const hls = hlsRef.current;
    if (hls && qualities.length > 1 && !transcodeSessionRef.current) {
      if (presetId === 'auto') {
        hls.currentLevel = -1;
        setSelectedQualityIndex(-1);
        onChangeQuality('auto');
        return;
      }
      const targetHeight = Number(presetId);
      const exactMatch = qualities.find((q) => Math.abs(q.height - targetHeight) <= 40);
      if (exactMatch) {
        hls.currentLevel = exactMatch.index;
        setSelectedQualityIndex(exactMatch.index);
        onChangeQuality(presetId);
        return;
      }
    }

    onChangeQuality(presetId);
  };

  const handleToggleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;
    if (!document.fullscreenElement) {
      container.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  };

  const handleTogglePiP = () => {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture?.().catch(() => undefined);
    } else if (document.pictureInPictureEnabled) {
      video.requestPictureInPicture?.().catch(() => undefined);
    }
  };

  const handleCopyStreamUrl = async () => {
    try {
      await navigator.clipboard.writeText(resolvedUpstreamUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSwitchAlternativeEdge = () => {
    const nextEdge: EdgeServerChoice =
      activeEdgeHost.includes('edge02') ? 'edge01' : 'edge02';
    onChangeEdgeChoice(nextEdge);
  };

  const currentQualityLabel = useMemo(() => {
    if (selectedQuality === 'auto') {
      if (metrics.resolution) {
        const height = metrics.resolution.split('×')[1];
        return height ? `تلقائي (${height}p)` : 'تلقائي';
      }
      return 'تلقائي';
    }
    return `${selectedQuality}p`;
  }, [selectedQuality, metrics.resolution]);

  return (
    <div
      ref={containerRef}
      className="relative w-full bg-[#07090E] border border-white/10 rounded-xl overflow-hidden shadow-2xl"
    >
      {/* 16:9 Broadcast Viewport */}
      <div className="relative aspect-video w-full bg-black overflow-hidden">
        <video
          ref={videoRef}
          poster="/src/assets/images/stadium_broadcast_poster_1797104145252.jpg"
          playsInline
          onClick={handleTogglePlay}
          className="w-full h-full object-contain bg-black cursor-pointer"
        />

        {/* Top Broadcast Scrim & Channel Watermark */}
        <div className="pointer-events-none absolute inset-x-0 top-0 p-4 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ChannelLogo channel={channel} size="sm" />
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {channel.name}
              </div>
              <div className="text-xs text-slate-300 truncate">
                {channel.arabicName}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{activeEdgeHost}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium shrink-0">
            {metrics.resolution && (
              <span className="font-mono-nums text-slate-200 bg-black/55 px-2.5 py-1 rounded border border-white/10">
                {metrics.resolution}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-semibold ${
                metrics.status === 'playing'
                  ? 'bg-rose-600 text-white'
                  : metrics.status === 'error'
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-violet-700/90 text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {metrics.status === 'playing'
                  ? 'بث مباشر'
                  : metrics.status === 'connecting'
                    ? 'جاري الاتصال'
                    : metrics.status === 'buffering'
                      ? 'تحديث البث'
                      : 'غير متصل'}
              </span>
            </span>
          </div>
        </div>

        {/* Connecting / Buffering Overlay */}
        {(metrics.status === 'connecting' || metrics.status === 'buffering') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090B10]/70 backdrop-blur-[2px] p-6 text-center pointer-events-none">
            <img
              src="/src/assets/images/stadium_broadcast_poster_1797104145252.jpg"
              alt="خلفية ملعب البث المباشر"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-25 -z-10"
            />
            <div className="w-11 h-11 rounded-full border-2 border-violet-500/30 border-t-violet-400 animate-spin mb-3" />
            <p className="font-display text-base sm:text-lg font-bold text-white">
              {metrics.status === 'connecting'
                ? `جاري الاتصال بقناة ${channel.name}...`
                : 'جاري تسريع التحميل واستعادة البث...'}
            </p>
            <p className="text-xs text-slate-300 mt-1">
              {SPEED_PROFILES[speedProfile].label}
            </p>
          </div>
        )}

        {/* Error Recovery Overlay */}
        {metrics.status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090B10]/90 p-6 text-center z-20">
            <img
              src="/src/assets/images/stadium_broadcast_poster_1797104145252.jpg"
              alt="خلفية ملعب كرة القدم"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-20 -z-10"
            />
            <ChannelLogo channel={channel} size="lg" className="mb-4" />
            <h3 className="font-display text-lg sm:text-xl font-bold text-white mb-1.5">
              {channel.name} — {channel.arabicName}
            </h3>
            <p className="text-sm text-slate-300 max-w-md mb-5 leading-relaxed">
              {metrics.errorMessage || 'تعذر تشغيل البث من هذا الخادم في الوقت الحالي.'}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة المحاولة</span>
              </button>

              <button
                type="button"
                onClick={handleSwitchAlternativeEdge}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Server className="w-4 h-4" />
                <span>
                  تجربة {activeEdgeHost.includes('edge02') ? 'Edge 01' : 'Edge 02'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyStreamUrl}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUrl ? 'تم نسخ الرابط' : 'نسخ رابط M3U8'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Player Control Strip (Directly integrated, zero layout jump) */}
      <div className="bg-[#11151E] border-t border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Playback + Volume + Live Sync */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            className="w-10 h-10 rounded-lg bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
            className="w-10 h-10 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              setIsMuted(v === 0);
            }}
            aria-label="مستوى الصوت"
            className="w-20 sm:w-24 accent-violet-500 cursor-pointer"
          />

          <button
            type="button"
            onClick={handleJumpLive}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-rose-500" />
            <span>العودة للحظة المباشرة</span>
          </button>
        </div>

        {/* Multi-Quality + Speed Profile + Edge Server + PiP + Fullscreen */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Low-Quality Buttons + Full Quality Dropdown */}
          <div className="inline-flex items-center bg-[#171C28] border border-white/10 rounded-lg p-0.5">
            {(
              [
                { id: 'auto', text: 'تلقائي' },
                { id: '360', text: '360p' },
                { id: '240', text: '240p' },
              ] as Array<{ id: QualityPresetId; text: string }>
            ).map((qBtn) => {
              const active = selectedQuality === qBtn.id;
              return (
                <button
                  key={qBtn.id}
                  type="button"
                  onClick={() => handleSelectQualityPreset(qBtn.id)}
                  title={
                    qBtn.id === '360'
                      ? 'جودة ضعيفة للإنترنت البطيء'
                      : qBtn.id === '240'
                        ? 'أضعف جودة لتوفير البيانات'
                        : 'الجودة التلقائية'
                  }
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono-nums font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {qBtn.text}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setQualityMenuOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-400" />
              <span>الجودة: {currentQualityLabel}</span>
            </button>

            {qualityMenuOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#151A26] border border-white/15 rounded-xl shadow-2xl p-1.5 z-30">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-white/10 mb-1">
                  اختر دقة البث (بما فيها الجودات الضعيفة)
                </div>

                {QUALITY_PRESETS.map((preset) => {
                  const isActive = selectedQuality === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectQualityPreset(preset.id)}
                      className={`w-full text-right px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="font-semibold">{preset.label}</span>
                        <span
                          className={`text-[10px] ${
                            isActive ? 'text-violet-100' : 'text-slate-400'
                          }`}
                        >
                          {preset.hint}
                        </span>
                      </div>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}

                {qualities.length > 1 && (
                  <div className="mt-1 pt-1 border-t border-white/10">
                    <div className="px-2.5 py-1 text-[10px] text-slate-400">
                      مسارات المصدر المباشرة
                    </div>
                    {qualities.map((q) => (
                      <button
                        key={q.index}
                        type="button"
                        onClick={() => {
                          if (hlsRef.current) {
                            hlsRef.current.currentLevel = q.index;
                            setSelectedQualityIndex(q.index);
                          }
                          setQualityMenuOpen(false);
                        }}
                        className={`w-full text-right px-3 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          selectedQualityIndex === q.index
                            ? 'bg-violet-600/40 text-white'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <span>{q.label}</span>
                        <span className="font-mono-nums text-[10px] opacity-80">
                          {q.bitrateKbps > 0 ? `${(q.bitrateKbps / 1000).toFixed(1)} Mbps` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Speed Profile Selector */}
          <div className="inline-flex items-center bg-[#171C28] border border-white/10 rounded-lg p-0.5">
            {(['turbo', 'balanced', 'stable'] as SpeedProfileId[]).map((profileKey) => {
              const active = speedProfile === profileKey;
              return (
                <button
                  key={profileKey}
                  type="button"
                  onClick={() => onChangeSpeedProfile(profileKey)}
                  title={SPEED_PROFILES[profileKey].description}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {profileKey === 'turbo' && <Zap className="w-3 h-3" />}
                  {profileKey === 'balanced' && <Gauge className="w-3 h-3" />}
                  <span>{SPEED_PROFILES[profileKey].shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Edge Server Switcher */}
          <select
            value={edgeChoice}
            onChange={(e) => onChangeEdgeChoice(e.target.value as EdgeServerChoice)}
            aria-label="سيرفر البث"
            className="h-9 px-2.5 rounded-lg bg-[#171C28] border border-white/10 text-xs font-medium text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
          >
            <option value="auto">السيرفر الأصلي</option>
            <option value="edge01">خادم سريع 1 (Edge 01)</option>
            <option value="edge02">خادم سريع 2 (Edge 02)</option>
          </select>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="تحديث البث"
            aria-label="تحديث البث"
            className="w-9 h-9 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleTogglePiP}
            title="صورة داخل صورة"
            aria-label="صورة داخل صورة"
            className="hidden sm:flex w-9 h-9 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-slate-200 items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            className="w-9 h-9 rounded-lg bg-[#171C28] hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
