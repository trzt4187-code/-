import React from 'react';
import { ParkingSpot, Booking } from '../types';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { MapPin, User, Share2 } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';

interface ParkingMapProps {
  spots: ParkingSpot[];
  activeBookings: Booking[];
  onSpotClick?: (spot: ParkingSpot) => void;
}

export default function ParkingMap({ spots, activeBookings, onSpotClick }: ParkingMapProps) {
  const { t, language } = useLanguage();

  // Helper to translate location strings like "Block A - 01" or "Zone A"
  const translateLocation = (loc: string) => {
    if (!loc) return '';
    if (language === 'en') return loc;
    return loc
      .replace(/Block/gi, t('block'))
      .replace(/Zone/gi, t('block'))
      .replace(/Spot/gi, t('available'));
  };

  // Group spots by Zone/Block
  const groupedSpots = spots.reduce((acc, spot) => {
    const loc = spot.location || '';
    const zone = loc.split(' - ')[0] || t('other');
    if (!acc[zone]) acc[zone] = [];
    acc[zone].push(spot);
    return acc;
  }, {} as Record<string, ParkingSpot[]>);

  const totalSpots = spots.length;
  const occupiedSpots = spots.filter(s => s.status !== 'available').length;
  const occupancyRate = totalSpots > 0 ? Math.round((occupiedSpots / totalSpots) * 100) : 0;

  return (
    <div className="bg-white/5 border border-white/10 backdrop-blur-2xl rounded-[2.5rem] p-8 shadow-xl overflow-hidden">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
        <div>
          <h3 className="text-2xl font-black text-white tracking-tight leading-none mb-2">{t('systemOverview')}</h3>
          <div className="flex items-center gap-3">
            <p className="text-white/40 text-[10px] font-black uppercase tracking-[0.2em]">{t('realtimeSpatialMonitoring')}</p>
            {totalSpots > 0 && (
              <span className={cn(
                "text-[10px] font-black px-3 py-1 rounded-full border uppercase tracking-widest",
                occupancyRate > 90 ? "bg-red-500/10 text-red-400 border-red-500/20" :
                occupancyRate > 70 ? "bg-amber-500/10 text-amber-400 border-amber-500/20" :
                "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              )}>
                {language === 'ar' ? `نسبة الإنشغال: ${occupancyRate}%` : `Occupancy: ${occupancyRate}%`}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.8)] animate-pulse" />
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('unavailableRed')}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.8)]" />
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('sharedOrange')}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_15_rgba(16,185,129,0.8)]" />
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('openGreen')}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {Object.entries(groupedSpots).map(([zone, zoneSpots]) => {
          const zoneTotal = zoneSpots.length;
          const zoneOccupied = zoneSpots.filter(s => s.status !== 'available').length;
          const zoneOccupancy = zoneTotal > 0 ? Math.round((zoneOccupied / zoneTotal) * 100) : 0;

          return (
            <div key={zone} className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2">
                  <h4 className="text-[11px] font-black text-white uppercase tracking-[0.3em]">{translateLocation(zone)}</h4>
                  <span className="bg-white/5 text-[9px] font-black text-white/40 px-2 py-0.5 rounded-lg border border-white/5">
                    {zoneOccupancy}%
                  </span>
                </div>
                <span className="text-[9px] font-bold text-white/20">{zoneSpots.length} {t('units')}</span>
              </div>
              
              <div className="grid grid-cols-4 gap-3">
              {zoneSpots.sort((a, b) => a.location.localeCompare(b.location)).map((spot) => {
                const booking = activeBookings.find(b => b.spotId === spot.id && b.status === 'active');
                const isOccupied = spot.status === 'booked' || spot.status === 'occupied';
                const isShared = spot.isShared;

                return (
                  <motion.div
                    key={spot.id}
                    whileHover={{ y: -2, scale: 1.05 }}
                    onClick={() => onSpotClick?.(spot)}
                    className={cn(
                      "aspect-square rounded-xl border relative group cursor-pointer transition-all flex flex-col items-center justify-center gap-1",
                      !isOccupied ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-500 hover:bg-emerald-500/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]" :
                      isShared ? "bg-amber-500/10 border-amber-500/30 text-amber-500 hover:bg-amber-500/20 shadow-[0_0_15px_rgba(245,158,11,0.1)]" :
                      "bg-red-500 border-red-400 text-white shadow-[0_0_20px_rgba(239,68,68,0.3)] animate-pulse"
                    )}
                  >
                    <div className={cn(
                       "absolute -top-1 -right-1 w-2 h-2 rounded-full border border-black/50",
                       !isOccupied ? "bg-emerald-500" :
                       isShared ? "bg-amber-500" :
                       "bg-red-500"
                    )} />
                    
                    {isOccupied ? (isShared ? <Share2 className="w-4 h-4" /> : <User className="w-4 h-4" />) : <MapPin className="w-4 h-4 opacity-40" />}
                    <span className="text-[8px] font-black uppercase opacity-60">
                      {spot.location.split(' - ').slice(-1)[0]}
                    </span>

                    {/* Hover Info Panel */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 bg-black/90 backdrop-blur-xl border border-white/10 p-3 rounded-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 pointer-events-none shadow-2xl">
                      <div className="flex items-center gap-2 mb-2">
                        <div className={cn("w-2 h-2 rounded-full", !isOccupied ? "bg-emerald-500" : "bg-red-500")} />
                        <span className="text-[10px] font-black text-white uppercase tracking-widest">{translateLocation(spot.location)}</span>
                      </div>
                      {booking && (
                        <div className="space-y-1">
                          <p className="text-[9px] text-white/40 font-bold uppercase">{t('activeGuest')}</p>
                          <p className="text-[11px] text-white font-medium truncate">{booking.userId.slice(0, 8)}... (UID)</p>
                          {isShared && (
                            <div className="mt-2 text-[8px] font-black text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full inline-block uppercase tracking-widest">
                              {t('sharedChannelActive')}
                            </div>
                          )}
                        </div>
                      )}
                      {!isOccupied && (
                        <p className="text-[9px] text-emerald-500/60 font-black uppercase tracking-widest">{t('readyForCheckin')}</p>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
