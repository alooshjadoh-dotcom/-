export interface Channel {
  id: string;
  tvgId: string;
  name: string;
  arabicName: string;
  subtitle: string;
  groupTitle: string;
  category: 'bein' | 'english' | 'custom';
  channelNumber: string | null;
  logoUrl: string | null;
  streamUrl: string;
  edgeHost: string;
  order: number;
}

export type SpeedProfileId = 'turbo' | 'balanced' | 'stable';

export type QualityPresetId = 'auto' | '1080' | '720' | '480' | '360' | '240';

export type EdgeServerChoice = 'auto' | 'edge01' | 'edge02';

export interface QualityOption {
  index: number;
  label: string;
  height: number;
  width: number;
  bitrateKbps: number;
}

export type StreamStatus = 'idle' | 'connecting' | 'playing' | 'buffering' | 'error';

export interface StreamMetrics {
  bandwidthMbps: number | null;
  latencyMs: number | null;
  bufferSeconds: number;
  resolution: string | null;
  bitrateKbps: number | null;
  activeEdge: string;
  status: StreamStatus;
  errorMessage: string | null;
}

export interface ChannelProbeResult {
  reachable: boolean;
  status: number;
  latencyMs: number;
  isMasterPlaylist?: boolean;
  error?: string;
}
