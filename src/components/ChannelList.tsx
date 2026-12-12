import { Search, Star } from 'lucide-react';
import type { Channel } from '../types/channel';
import { ChannelLogo } from './ChannelLogo';

interface ChannelListProps {
  channels: Channel[];
  activeChannelId: string;
  searchQuery: string;
  filterCategory: 'all' | 'bein' | 'english' | 'favorites';
  favoriteIds: string[];
  onSearchChange: (q: string) => void;
  onFilterChange: (cat: 'all' | 'bein' | 'english' | 'favorites') => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
}

export function ChannelList({
  channels,
  activeChannelId,
  searchQuery,
  filterCategory,
  favoriteIds,
  onSearchChange,
  onFilterChange,
  onSelectChannel,
  onToggleFavorite,
}: ChannelListProps) {
  return (
    <aside className="bg-[#11151E] border border-white/10 rounded-xl flex flex-col h-full lg:max-h-[640px] overflow-hidden">
      {/* Header + Search */}
      <div className="p-4 border-b border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-white">قائمة القنوات المباشرة</h2>
          <span className="font-mono-nums text-xs text-slate-400">
            {channels.length} قناة
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ابحث باسم القناة أو الرقم..."
            className="w-full h-10 pr-9 pl-3 rounded-lg bg-[#090B10] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#090B10] rounded-lg border border-white/5 overflow-x-auto">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'bein', label: 'beIN' },
            { id: 'english', label: 'إنجليزية' },
            { id: 'favorites', label: 'المفضلة' },
          ].map((tab) => {
            const active = filterCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  onFilterChange(tab.id as 'all' | 'bein' | 'english' | 'favorites')
                }
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Channel List */}
      <div className="flex-1 overflow-y-auto channel-scroll divide-y divide-white/[0.06]">
        {channels.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-300">لا توجد قنوات مطابقة للبحث</p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
              }}
              className="mt-3 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              عرض جميع القنوات
            </button>
          </div>
        ) : (
          channels.map((ch) => {
            const isActive = ch.id === activeChannelId;
            const isFav = favoriteIds.includes(ch.id);

            return (
              <div
                key={ch.id}
                className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                  isActive
                    ? 'bg-violet-600/15'
                    : 'hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-right cursor-pointer"
                >
                  <ChannelLogo channel={ch} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-bold truncate ${
                          isActive ? 'text-white' : 'text-slate-100'
                        }`}
                      >
                        {ch.name}
                      </span>
                      {isActive && (
                        <span className="text-[11px] font-semibold text-rose-400 shrink-0">
                          قيد التشغيل
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      <span>{ch.arabicName}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>FHD مباشر</span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(ch.id)}
                  aria-label={isFav ? `إزالة ${ch.name} من المفضلة` : `إضافة ${ch.name} للمفضلة`}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-400 hover:bg-white/5 transition-colors shrink-0 cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`}
                  />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
