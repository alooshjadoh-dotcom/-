import type { Channel, EdgeServerChoice } from '../types/channel';

const CHANNEL_ARABIC_MAP: Record<string, { arabicName: string; subtitle: string }> = {
  premier_sports: {
    arabicName: 'بريمير سبورتس',
    subtitle: 'تغطية إنجليزية مباشرة للمباريات والبطولات الأوروبية',
  },
  bein1: {
    arabicName: 'بي إن سبورت 1',
    subtitle: 'القناة الرئيسية · دوري أبطال أوروبا والبطولات الكبرى',
  },
  bein2: {
    arabicName: 'بي إن سبورت 2',
    subtitle: 'الدوري الإنجليزي الممتاز والمواجهات الحاسمة',
  },
  bein3: {
    arabicName: 'بي إن سبورت 3',
    subtitle: 'الدوري الإسباني وكأس ملك إسبانيا',
  },
  bein4: {
    arabicName: 'بي إن سبورت 4',
    subtitle: 'الدوري الفرنسي والبطولات الأوروبية المباشرة',
  },
  bein5: {
    arabicName: 'بي إن سبورت 5',
    subtitle: 'بث مباشر متعدد للمباريات والبطولات القارية',
  },
  bein6: {
    arabicName: 'بي إن سبورت 6',
    subtitle: 'البطولات الأفريقية والآسيوية لكرة القدم',
  },
  bein7: {
    arabicName: 'بي إن سبورت 7',
    subtitle: 'نقل مباشر لأبرز المباريات والملخصات التحليلية',
  },
  bein8: {
    arabicName: 'بي إن سبورت 8',
    subtitle: 'مباريات الكؤوس والبطولات الرياضية المباشرة',
  },
  bein9: {
    arabicName: 'بي إن سبورت 9',
    subtitle: 'تغطية خاصة للبطولات الإقليمية والدولية',
  },
};

function enrichChannelMeta(
  tvgId: string,
  name: string,
  groupTitle: string,
  logoUrl: string | null,
  streamUrl: string,
  order: number
): Channel {
  const lowerId = tvgId.toLowerCase();
  const lowerName = name.toLowerCase();
  const isBein = lowerId.startsWith('bein') || lowerName.includes('bein');
  const numMatch = name.match(/(\d+)/) || tvgId.match(/(\d+)/);
  const channelNumber = isBein && numMatch ? numMatch[1] : null;

  const known = CHANNEL_ARABIC_MAP[lowerId];
  let arabicName = known?.arabicName || name;
  let subtitle = known?.subtitle || 'بث رياضي مباشر عالي الوضوح';

  if (!known && isBein && channelNumber) {
    arabicName = `بي إن سبورت ${channelNumber}`;
    subtitle = 'بث مباشر لقنوات كرة القدم';
  }

  let edgeHost = '';
  try {
    edgeHost = new URL(streamUrl).hostname;
  } catch {
    edgeHost = '';
  }

  const category: Channel['category'] = isBein
    ? 'bein'
    : lowerName.includes('premier') || streamUrl.includes('/en/')
      ? 'english'
      : 'custom';

  return {
    id: tvgId || `channel-${order}`,
    tvgId,
    name,
    arabicName,
    subtitle,
    groupTitle: groupTitle || 'Sport',
    category,
    channelNumber,
    logoUrl,
    streamUrl,
    edgeHost,
    order,
  };
}

export function parseM3uPlaylist(rawText: string): Channel[] {
  const lines = rawText.split(/\r?\n/);
  const channels: Channel[] = [];

  let pending: {
    tvgId: string;
    name: string;
    groupTitle: string;
    logoUrl: string | null;
  } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === '#EXTM3U') continue;

    if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/i);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/i);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const commaIndex = line.lastIndexOf(',');
      const title = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : '';

      const name = title || tvgNameMatch?.[1]?.trim() || `Channel ${channels.length + 1}`;
      pending = {
        tvgId: tvgIdMatch?.[1]?.trim() || `ch_${channels.length + 1}`,
        name,
        groupTitle: groupMatch?.[1]?.trim() || 'Sport',
        logoUrl: tvgLogoMatch?.[1]?.trim() || null,
      };
      continue;
    }

    if (!line.startsWith('#')) {
      const meta = pending ?? {
        tvgId: `ch_${channels.length + 1}`,
        name: `Channel ${channels.length + 1}`,
        groupTitle: 'Sport',
        logoUrl: null,
      };
      channels.push(
        enrichChannelMeta(
          meta.tvgId,
          meta.name,
          meta.groupTitle,
          meta.logoUrl,
          line,
          channels.length + 1
        )
      );
      pending = null;
    }
  }

  return channels;
}

export function buildEdgeStreamUrl(originalUrl: string, edgeChoice: EdgeServerChoice): string {
  if (edgeChoice === 'auto') return originalUrl;
  try {
    const parsed = new URL(originalUrl);
    if (parsed.hostname.endsWith('.cdn.omxx.net')) {
      parsed.hostname = `${edgeChoice}.cdn.omxx.net`;
      return parsed.toString();
    }
    return originalUrl;
  } catch {
    return originalUrl;
  }
}

export function toProxiedStreamUrl(streamUrl: string): string {
  return `/api/stream-proxy?url=${encodeURIComponent(streamUrl)}`;
}
