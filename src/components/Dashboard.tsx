import React, { useEffect, useState, useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { collection, query, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, getDocs, where, getDoc, writeBatch, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { UserProfile, ParkingSpot, Booking, Notification, Violation } from '../types';
import ParkingMap from './ParkingMap';
import { motion, AnimatePresence } from 'motion/react';
import { Car, MapPin, Clock, CreditCard, ChevronRight, Share2, CheckCircle2, Search, CalendarDays, UserPlus, XCircle, Minus, Plus, Bell, AlertCircle, QrCode } from 'lucide-react';
import { formatCurrency, cn } from '../lib/utils';
import { useLanguage } from '../lib/LanguageContext';
import { CurrencyValue } from './CurrencyValue';

export default function Dashboard({ activeTab, onTabChange }: { activeTab: string, onTabChange?: (tab: any) => void }) {
  const { profile } = useAuth();
  const { t, language, setLanguage, isRtl } = useLanguage();

  // Helper to translate location strings like "Block A - 01"
  const translateLocation = (loc: string) => {
    if (!loc) return '';
    if (language === 'en') return loc;
    return loc
      .replace(/Block/gi, t('block'))
      .replace(/Zone/gi, t('block'))
      .replace(/Spot/gi, t('available'));
  };

  const [spots, setSpots] = useState<ParkingSpot[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [allActiveBookings, setAllActiveBookings] = useState<Booking[]>([]);
  const myBookings = allActiveBookings.filter(b => 
    b.userId === profile?.uid || 
    b.sharedUserId === profile?.uid ||
    (b.shareStatus === 'requested' && b.shareRequestedBy === profile?.uid)
  );

  const [history, setHistory] = useState<Booking[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [violations, setViolations] = useState<Violation[]>([]);

  // Real-time alert for share requests
  useEffect(() => {
    if (profile) {
      const q = query(
        collection(db, 'notifications'), 
        where('userId', '==', profile.uid), 
        where('type', '==', 'share_request'), 
        where('isRead', '==', false)
      );
      const unsub = onSnapshot(q, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data() as Notification;
            showAlert(data.title, data.message);
          }
        });
      });
      return () => unsub();
    }
  }, [profile, language]);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedSpot, setSelectedSpot] = useState<ParkingSpot | null>(null);
  const [showTopUp, setShowTopUp] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedViolation, setSelectedViolation] = useState<Violation | null>(null);
  const [subscriptionType, setSubscriptionType] = useState<'hourly' | 'weekly' | 'monthly'>('hourly');
  const [selectedHours, setSelectedHours] = useState(1);
  const [isOtherAmount, setIsOtherAmount] = useState(false);
  const [customTopUp, setCustomTopUp] = useState('');
  const [colorBlind, setColorBlind] = useState(() => localStorage.getItem('colorBlind') === 'true');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [selectedBookingForQR, setSelectedBookingForQR] = useState<Booking | null>(null);
  const [dialog, setDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'alert' | 'confirm';
    onConfirm?: () => void;
    confirmText?: string;
    cancelText?: string;
  } | null>(null);

  const showAlert = (message: string, title: string = t('appName')) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'alert',
      confirmText: t('ok' as any) || (language === 'ar' ? 'موافق' : 'OK')
    });
  };

  const showConfirm = (message: string, onConfirm: () => void, title: string = t('appName')) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'confirm',
      onConfirm,
      confirmText: t('confirm'),
      cancelText: t('cancel')
    });
  };

  const notifiedBookings = useRef<Set<string>>(new Set());

  // Expiry monitoring
  useEffect(() => {
    if (!profile) return;
    const interval = setInterval(() => {
      const now = new Date();
      myBookings.forEach(booking => {
        if (!booking.startTime) return;
        const start = booking.startTime.toDate ? booking.startTime.toDate() : new Date(booking.startTime);
        let durationMs = 3600000;
        if (booking.subscriptionType === 'hourly') durationMs = (booking as any).hours * 3600000;
        else if (booking.subscriptionType === 'weekly') durationMs = 7 * 24 * 3600000;
        else if (booking.subscriptionType === 'monthly') durationMs = 30 * 24 * 3600000;
        
        const end = new Date(start.getTime() + durationMs);
        const diffMins = Math.floor((end.getTime() - now.getTime()) / 60000);

        const checkAndNotify = async (key: string, titleKey: string, msgKey: string) => {
          if (notifiedBookings.current.has(key)) return;
          notifiedBookings.current.add(key);
          await addDoc(collection(db, 'notifications'), {
            userId: profile.uid,
            title: t(titleKey as any),
            message: t(msgKey as any).replace('{location}', booking.spotLocation),
            type: 'booking',
            timestamp: serverTimestamp(),
            isRead: false,
            relatedId: booking.id
          });
        };

        if (diffMins <= 10 && diffMins > 5) checkAndNotify(`${booking.id}_10`, 'tenMinutesLeft', 'expiryDesc');
        else if (diffMins <= 5 && diffMins > 0) checkAndNotify(`${booking.id}_5`, 'fiveMinutesLeft', 'expiryDesc');
        else if (diffMins <= 0) checkAndNotify(`${booking.id}_ended`, 'bookingEndedNotif', 'endedDesc');
      });
    }, 60000);
    return () => clearInterval(interval);
  }, [myBookings, profile, t]);

  useEffect(() => {
    if (activeTab === 'notifications' && profile) {
      const markAllAsRead = async () => {
        const unread = notifications.filter(n => !n.isRead);
        if (unread.length > 0) {
          const batch = writeBatch(db);
          unread.forEach(n => {
            batch.update(doc(db, 'notifications', n.id), { isRead: true });
          });
          await batch.commit();
        }
      };
      markAllAsRead();
    }
  }, [activeTab, profile, notifications.length]);

  const handleSpotClick = async (spot: ParkingSpot) => {
    if (spot.status === 'available') {
      setAgreedToTerms(false);
      setSelectedSpot(spot);
    } else if (spot.isShared) {
      // Find the active booking for this spot to request sharing
      const q = query(collection(db, 'bookings'), where('spotId', '==', spot.id), where('status', '==', 'active'));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const bookingDoc = snap.docs[0];
        const booking = { ...bookingDoc.data(), id: bookingDoc.id } as Booking;
        
        // Prevent requesting own spot
        if (booking.userId === profile?.uid) {
          showAlert(language === 'ar' ? 'هذا هو موقفك بالفعل!' : 'This is already your spot!');
          return;
        }

        // LIMIT TO 2 PEOPLE: Check if booking already has another user
        if (booking.sharedUserId) {
          showAlert(t('spotFull' as any) || (language === 'ar' ? "هذا الموقف ممتلئ حالياً (بحد أقصى شخصين)" : "This spot is full (max 2 people)"));
          return;
        }

        // Prevent duplicate requests
        if (booking.shareStatus === 'requested' && booking.shareRequestedBy === profile?.uid) {
          showAlert(language === 'ar' ? 'لقد أرسلت طلباً بالفعل!' : 'You already sent a request!');
          return;
        }

        showConfirm(
          language === 'ar' ? `هل ترغب في طلب مشاركة الموقف ${spot.location}؟` : `Request to share spot ${spot.location}?`,
          async () => {
            await updateDoc(doc(db, 'bookings', booking.id), {
              shareStatus: 'requested',
              shareRequestedBy: profile?.uid
            });

            // Notification to owner
            await addDoc(collection(db, 'notifications'), {
              userId: booking.userId,
              title: t('newShareRequest'),
              message: `${t('shareReceivedDesc')} (${spot.location})`,
              type: 'share_request',
              timestamp: serverTimestamp(),
              isRead: false,
              relatedId: booking.id,
              requesterId: profile?.uid
            });

            showAlert(t('shareRequestSent'));
          }
        );
      }
    }
  };

  useEffect(() => {
    localStorage.setItem('colorBlind', colorBlind.toString());
    if (colorBlind) {
      document.body.classList.add('color-blind-mode');
    } else {
      document.body.classList.remove('color-blind-mode');
    }
  }, [colorBlind]);

  const getPrice = (spot: ParkingSpot, type: 'hourly' | 'weekly' | 'monthly', hours: number = 1) => {
    if (type === 'hourly') return spot.pricePerHour * hours;
    if (type === 'weekly') return spot.pricePerHour * 24 * 7 * 0.7; // 30% discount
    if (type === 'monthly') return spot.pricePerHour * 24 * 30 * 0.5; // 50% discount
    return 0;
  };

  const getDurationLabel = (type: 'hourly' | 'weekly' | 'monthly', hours: number = 1) => {
    if (type === 'hourly') return `${hours} ${t('hours')}`;
    if (type === 'weekly') return t('sevenDays');
    if (type === 'monthly') return t('thirtyDays');
    return '';
  };

  useEffect(() => {
    const q = query(collection(db, 'parkingSpots'));
    const unsub = onSnapshot(q, (snapshot) => {
      const spotsData = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as ParkingSpot));
      setSpots(spotsData);
      
      // Auto-init if empty to ensure user sees spots
      if (snapshot.empty && profile) {
        const batch = writeBatch(db);
        
        // Block A: 01 to 10
        for (let i = 1; i <= 10; i++) {
          const ref = doc(collection(db, 'parkingSpots'));
          batch.set(ref, {
            location: `Block A - ${i < 10 ? '0' + i : i}`,
            status: 'available',
            pricePerHour: 5,
            isShared: false,
            type: 'regular',
            currentBookingId: null
          });
        }
        
        // Block B: 01 to 10
        for (let i = 1; i <= 10; i++) {
          const ref = doc(collection(db, 'parkingSpots'));
          batch.set(ref, {
            location: `Block B - ${i < 10 ? '0' + i : i}`,
            status: 'available',
            pricePerHour: 5,
            isShared: false,
            type: 'regular',
            currentBookingId: null
          });
        }

        // Block VIP: 01 to 05
        for (let i = 1; i <= 5; i++) {
          const ref = doc(collection(db, 'parkingSpots'));
          batch.set(ref, {
            location: `Block VIP - ${i < 10 ? '0' + i : i}`,
            status: 'available',
            pricePerHour: 25,
            isShared: false,
            type: 'vip',
            currentBookingId: null
          });
        }

        batch.commit();
      }
    });
    return () => unsub();
  }, [profile]);

  useEffect(() => {
    if (profile) {
      const qHistory = query(collection(db, 'bookings'), where('userId', '==', profile.uid), where('status', 'in', ['completed', 'cancelled', 'violated']));
      const unsubHistory = onSnapshot(qHistory, (snapshot) => {
        setHistory(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Booking)));
      });

      const qNotifications = query(collection(db, 'notifications'), where('userId', '==', profile.uid));
      const unsubNotifications = onSnapshot(qNotifications, (snapshot) => {
        setNotifications(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Notification)).sort((a,b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));
      });

      const qViolations = query(collection(db, 'violations'), where('userId', '==', profile.uid));
      const unsubViolations = onSnapshot(qViolations, (snapshot) => {
        setViolations(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Violation)));
      });

      const qAllBookings = query(collection(db, 'bookings'), where('status', '==', 'active'));
      const unsubAllBookings = onSnapshot(qAllBookings, (snapshot) => {
        setAllActiveBookings(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Booking)));
      });

      return () => {
        unsubHistory();
        unsubNotifications();
        unsubViolations();
        unsubAllBookings();
      };
    }
  }, [profile]);

  const handleCancelBooking = async (booking: Booking) => {
    showConfirm(t('cancelConfirmMsg'), async () => {
      await updateDoc(doc(db, 'bookings', booking.id), { status: 'cancelled' });
      
      const spotRef = doc(db, 'parkingSpots', booking.spotId);
      const spotSnap = await getDoc(spotRef);
      if (spotSnap.exists()) {
        await updateDoc(spotRef, { status: 'available', currentBookingId: null, isShared: false });
      }

      // Create Notification
      await addDoc(collection(db, 'notifications'), {
        userId: profile?.uid,
        title: t('bookingCancelled'),
        message: `${booking.spotLocation || t('spotText')}`,
        type: 'cancellation',
        timestamp: serverTimestamp(),
        isRead: false,
        relatedId: booking.id
      });
    });
  };

  const [isPaying, setIsPaying] = useState(false);

  const handlePayViolation = async (violation: Violation) => {
    if (!profile || isPaying) return;
    if (profile.balance < violation.fineAmount) {
      showAlert(t('insufficientBalance'));
      return;
    }

    setIsPaying(true);
    try {
      const batch = writeBatch(db);
      
      const userRef = doc(db, 'users', profile.uid);
      const violationRef = doc(db, 'violations', violation.id);
      
      const newBalance = profile.balance - violation.fineAmount;
      
      batch.update(userRef, { balance: newBalance });
      batch.update(violationRef, { status: 'paid' });
      
      // Create Notification
      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        userId: profile.uid,
        title: t('finePaidNotification'),
        message: `${violation.description} - ${formatCurrency(violation.fineAmount, language)}`,
        type: 'payment',
        timestamp: serverTimestamp(),
        isRead: false,
        relatedId: violation.id
      });

      await batch.commit();
      
      setSelectedViolation(null);
      showAlert(t('finePaidSuccess'));
    } catch (error: any) {
      console.error("Payment error:", error);
      showAlert(language === 'ar' 
        ? `فشل السداد: ${error.message || 'خطأ غير معروف'}` 
        : `Payment failed: ${error.message || 'Unknown error'}`
      );
    } finally {
      setIsPaying(false);
    }
  };

  let content;
  if (activeTab === 'profile') {
    content = (
      <div className="space-y-6">
        <div className="bg-white/10 border border-white/20 backdrop-blur-2xl rounded-[2.5rem] p-8 shadow-xl">
          <div className="flex items-center gap-6 mb-8">
            <div className="w-20 h-20 bg-emerald-500/20 border border-emerald-500/30 rounded-3xl flex items-center justify-center text-emerald-400 font-black text-3xl shadow-[0_0_30px_rgba(16,185,129,0.1)]">
              {profile?.name.charAt(0)}
            </div>
            <div>
              <h3 className="text-2xl font-black text-white tracking-tight">{profile?.name}</h3>
              <p className="text-sm text-white/40 font-medium">{profile?.email}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="bg-white/5 border border-white/10 rounded-[2rem] p-5 text-center">
              <p className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-1">{t('balance')}</p>
              <h4 className="text-xl font-black text-emerald-400">
                <CurrencyValue amount={profile?.balance || 0} />
              </h4>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-[2rem] p-5 text-center">
              <p className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-1">{t('role')}</p>
              <h4 className="text-xl font-black text-white capitalize">{t(profile?.role as any)}</h4>
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-[11px] text-white/40 font-black uppercase tracking-[0.2em] px-2">Language / اللغة</p>
            <div className="flex gap-3">
              <button 
                onClick={() => setLanguage('ar')}
                className={cn(
                  "flex-1 py-4 rounded-2xl font-black border transition-all",
                  language === 'ar' ? "bg-emerald-500 border-emerald-400 text-white shadow-lg shadow-emerald-500/20" : "bg-white/5 border-white/10 text-white/40"
                )}
              >
                العربية
              </button>
              <button 
                onClick={() => setLanguage('en')}
                className={cn(
                  "flex-1 py-4 rounded-2xl font-black border transition-all",
                  language === 'en' ? "bg-emerald-500 border-emerald-400 text-white shadow-lg shadow-emerald-500/20" : "bg-white/5 border-white/10 text-white/40"
                )}
              >
                English
              </button>
            </div>
          </div>

          {violations.filter(v => v.status === 'pending').length > 0 && (
            <div className="mt-10 space-y-4">
              <p className="text-[11px] text-red-500 font-black uppercase tracking-[0.2em] px-2 flex items-center gap-2">
                <AlertCircle className="w-3 h-3" /> {language === 'ar' ? 'المخالفات المستحقة' : 'Pending Violations'}
              </p>
              <div className="space-y-3">
                {violations.filter(v => v.status === 'pending').map(v => (
                  <div key={v.id} className="bg-red-500/10 border border-red-500/20 rounded-[2rem] p-5 flex items-center justify-between shadow-xl">
                    <div className="text-start">
                      <h5 className="text-white font-black text-sm tracking-tight">{v.description}</h5>
                      <p className="text-red-400 text-xs font-black">
                        <CurrencyValue amount={v.fineAmount} />
                      </p>
                    </div>
                    <button 
                      onClick={() => handlePayViolation(v)}
                      disabled={isPaying}
                      className={cn(
                        "px-5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-red-500/20 transition-all active:scale-95",
                        isPaying ? "bg-red-500/50 cursor-not-allowed" : "bg-red-500 text-white hover:bg-red-400"
                      )}
                    >
                      {isPaying ? (language === 'ar' ? 'جاري السداد...' : 'Paying...') : (language === 'ar' ? 'سداد' : 'Pay Fine')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-4 mt-10">
            <p className="text-[11px] text-white/40 font-black uppercase tracking-[0.2em] px-2">{t('colorBlindMode')}</p>
            <button 
              onClick={() => setColorBlind(!colorBlind)}
              className={cn(
                "w-full py-5 rounded-[2rem] font-black border transition-all flex items-center justify-between px-8",
                colorBlind ? "bg-blue-500 border-blue-400 text-white shadow-lg shadow-blue-500/20" : "bg-white/5 border-white/10 text-white/40 shadow-xl"
              )}
            >
              <div className="flex items-center gap-4">
                <div className={cn("w-3 h-3 rounded-full", colorBlind ? "bg-white" : "bg-white/40")}></div>
                <span className="text-sm">{t('colorBlindMode')}</span>
              </div>
              <div className={cn(
                "w-12 h-6 rounded-full relative transition-all",
                colorBlind ? "bg-blue-400" : "bg-white/10"
              )}>
                <div className={cn(
                  "absolute top-1 w-4 h-4 rounded-full bg-white transition-all",
                  isRtl 
                    ? (colorBlind ? "right-7" : "right-1")
                    : (colorBlind ? "left-7" : "left-1")
                )}></div>
              </div>
            </button>
          </div>

          <div className="space-y-4 mt-10">
            <p className="text-[11px] text-emerald-500 font-black uppercase tracking-[0.2em] px-2">{t('support')}</p>
            <div className="grid grid-cols-2 gap-4">
              <a 
                href="https://wa.me/966509340621"
                target="_blank"
                rel="noreferrer"
                className="bg-[#25D366]/10 border border-[#25D366]/20 rounded-[2rem] p-5 flex flex-col items-center gap-3 hover:bg-[#25D366]/20 transition-all group"
              >
                <div className="w-12 h-12 bg-[#25D366] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-[#25D366]/20 group-hover:scale-110 transition-all">
                   <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6"><path d="M12.031 6.172c-2.32 0-4.591.905-6.328 2.508-4.004 3.7-3.414 10.133.727 13.9a11.166 11.166 0 005.6 2.42c2.32.328 4.414-.492 6.133-1.664a10.662 10.662 0 004.281-8.664c0-4.704-3.852-8.508-8.414-8.508zm.031 15.547c-2.454 0-4.704-.906-6.406-2.508-3.414-3.14-2.828-8.57 1.031-11.445a8.705 8.705 0 0110.742 0c3.86 2.875 4.445 8.305 1.031 11.445a8.71 8.71 0 01-6.4 2.508zm3.64-5.32c-.195-.094-1.156-.57-1.336-.633-.18-.063-.313-.094-.445.094-.133.188-.516.633-.633.766-.117.133-.234.156-.43.063-.195-.094-.82-.305-1.562-.97-.578-.515-.969-1.156-1.086-1.351-.117-.195-.016-.3-.11-.39-.093-.086-.195-.235-.297-.352a.45.45 0 01-.133-.313c0-.188.094-.352.14-.445.047-.094.133-.234.195-.36.063-.125.094-.218.14-.36.047-.14-.047-.265-.094-.36-.047-.093-.445-1.062-.61-1.468-.156-.398-.312-.344-.445-.352-.117-.008-.25-.008-.383-.008s-.36.047-.547.25c-.188.203-.719.703-.719 1.719s.734 1.992.836 2.125c.102.133 1.445 2.21 3.5 3.1 2.055.89 2.055.594 2.43.563.375-.031 1.21-.492 1.382-1c.172-.5.172-.93.117-1.015-.047-.086-.18-.133-.375-.227z"/></svg>
                </div>
                <span className="font-black text-white text-[10px] uppercase tracking-widest leading-none">{t('whatsapp')}</span>
              </a>
              <a 
                href="tel:0509340621"
                className="bg-sky-500/10 border border-sky-500/20 rounded-[2rem] p-5 flex flex-col items-center gap-3 hover:bg-sky-500/20 transition-all group"
              >
                <div className="w-12 h-12 bg-sky-500 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-sky-500/20 group-hover:scale-110 transition-all">
                   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-6 h-6"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                </div>
                <span className="font-black text-white text-[10px] uppercase tracking-widest leading-none">{t('call')}</span>
              </a>
            </div>
          </div>

          <div className="mt-12 pt-8 border-t border-white/5 text-center">
            <p className="text-[10px] text-white/30 font-black uppercase tracking-widest leading-relaxed">
              {t('creditsLine1')}<br/>
              <span className="text-emerald-500/50">{t('creditsLine2')}</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const getRemainingTime = (startTime: any, subType: string, hours: number = 1) => {
    if (!startTime) return "";
    const start = startTime.toDate ? startTime.toDate() : new Date(startTime);
    let durationMs = 60 * 60 * 1000; // default 1 hour
    if (subType === 'hourly') durationMs = hours * 60 * 60 * 1000;
    if (subType === 'weekly') durationMs = 7 * 24 * 60 * 60 * 1000;
    if (subType === 'monthly') durationMs = 30 * 24 * 60 * 60 * 1000;

    const end = new Date(start.getTime() + durationMs);
    const now = new Date();
    const diff = end.getTime() - now.getTime();
    
    if (diff <= 0) return t('expired');
    const minutes = Math.floor(diff / 1000 / 60);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const approveShareLogic = async (booking: Booking) => {
    if (!profile) return;
    
    const bookingRef = doc(db, 'bookings', booking.id);
    const bookingSnap = await getDoc(bookingRef);
    const latestBooking = bookingSnap.data() as Booking;

    if (!latestBooking || latestBooking.sharedUserId) {
      showAlert(language === 'ar' ? "هذا الموقف ممتلئ حالياً" : "This spot is already full");
      return;
    }
    
    const requesterId = latestBooking.shareRequestedBy || booking.shareRequestedBy;
    if (!requesterId) return;

    try {
      await runTransaction(db, async (transaction) => {
        const ownerRef = doc(db, 'users', profile.uid);
        const requesterRef = doc(db, 'users', requesterId);
        
        const ownerSnap = await transaction.get(ownerRef);
        const requesterSnap = await transaction.get(requesterRef);
        
        if (!ownerSnap.exists() || !requesterSnap.exists()) {
          throw new Error("User accounts not found");
        }
        
        const ownerData = ownerSnap.data() as UserProfile;
        const requesterData = requesterSnap.data() as UserProfile;

        const cashback = (booking.totalFee || 0) * 0.2;
        transaction.update(ownerRef, { balance: ownerData.balance + cashback });
        
        const sharePrice = (booking.totalFee || 0) * 0.5;
        if (requesterData.balance < sharePrice) {
          throw new Error(t('insufficientBalance'));
        }
        transaction.update(requesterRef, { balance: requesterData.balance - sharePrice });

        transaction.update(bookingRef, {
          sharedUserId: requesterId,
          shareStatus: 'approved',
          isShared: true
        });

        const requesterNotifRef = doc(collection(db, 'notifications'));
        transaction.set(requesterNotifRef, {
          userId: requesterId,
          title: t('shareApprovedTitle'),
          message: t('shareApprovedDesc'),
          type: 'booking',
          timestamp: serverTimestamp(),
          isRead: false,
          relatedId: booking.id
        });

        const ownerNotifRef = doc(collection(db, 'notifications'));
        transaction.set(ownerNotifRef, {
          userId: profile.uid,
          title: t('cashbackReceived'),
          message: `${t('cashbackDesc')} (${formatCurrency(cashback, language)})`,
          type: 'booking',
          timestamp: serverTimestamp(),
          isRead: false,
          relatedId: booking.id
        });
      });
      showAlert(t('shareApproved'));
    } catch (error: any) {
      console.error("Error approving share:", error);
      showAlert(language === 'ar' ? 'فشل إتمام العملية' : 'Process failed', error.message);
    }
  };

  const handleAcceptShare = async (notif: Notification) => {
    if (!profile || !notif.relatedId) return;
    
    // Fetch the booking
    const bookingDoc = await getDoc(doc(db, 'bookings', notif.relatedId));
    if (!bookingDoc.exists()) return;
    const booking = { ...bookingDoc.data(), id: bookingDoc.id } as Booking;

    await approveShareLogic(booking);

    // Mark notification as read
    await updateDoc(doc(db, 'notifications', notif.id), { isRead: true });

    showAlert(t('shareApproved'));
  };

  const handleRejectShare = async (notif: Notification) => {
    if (!notif.relatedId) return;

    const bookingDoc = await getDoc(doc(db, 'bookings', notif.relatedId));
    if (!bookingDoc.exists()) return;
    const booking = { ...bookingDoc.data(), id: bookingDoc.id } as Booking;

    await updateDoc(doc(db, 'bookings', booking.id), { 
      shareStatus: 'rejected',
      isShared: false 
    });

    if (booking.shareRequestedBy) {
      await addDoc(collection(db, 'notifications'), {
        userId: booking.shareRequestedBy,
        title: t('shareRejectedTitle'),
        message: t('shareRejectedDesc'),
        type: 'cancellation',
        timestamp: serverTimestamp(),
        isRead: false,
        relatedId: booking.id
      });
    }

    await updateDoc(doc(db, 'notifications', notif.id), { isRead: true });

    showAlert(t('shareRejected'));
  };

  if (activeTab === 'notifications') {
    content = (
      <div className="space-y-6">
        <h2 className="text-2xl font-black text-white px-2 tracking-tight">{t('notifications')}</h2>
        {notifications.length === 0 ? (
          <div className="bg-white/5 border border-white/10 backdrop-blur-2xl rounded-[2.5rem] p-16 text-center shadow-xl">
            <Bell className="w-16 h-16 text-white/10 mx-auto mb-6" />
            <p className="text-white/30 font-bold tracking-tight">{t('noRecords')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {notifications.map(notif => (
              <motion.div 
                key={notif.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={async () => {
                  if (notif.type === 'violation') {
                    const v = violations.find(v => v.id === notif.relatedId || (notif.relatedId && v.bookingId === notif.relatedId));
                    if (v) setSelectedViolation(v);
                  }
                  if (!notif.isRead) {
                    await updateDoc(doc(db, 'notifications', notif.id), { isRead: true });
                  }
                }}
                className={cn(
                  "bg-white/5 border border-white/10 backdrop-blur-xl p-5 rounded-[2rem] flex items-center justify-between shadow-xl cursor-pointer hover:bg-white/10 transition-all",
                  !notif.isRead && "border-emerald-500/30 bg-emerald-500/5"
                )}
              >
                <div className="flex flex-col gap-4 w-full">
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-4">
                      <div className={cn(
                        "w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg",
                        notif.type === 'violation' ? "bg-red-500/20 text-red-400" : 
                        notif.type === 'share_request' ? "bg-amber-500/20 text-amber-400" :
                        notif.type === 'payment' ? "bg-blue-500/20 text-blue-400" :
                        "bg-emerald-500/20 text-emerald-400"
                      )}>
                        {notif.type === 'violation' ? <AlertCircle className="w-6 h-6" /> : 
                         notif.type === 'share_request' ? <UserPlus className="w-6 h-6" /> :
                         notif.type === 'payment' ? <CheckCircle2 className="w-6 h-6" /> :
                         <Bell className="w-6 h-6" />}
                      </div>
                      <div className="text-start">
                        <h5 className="font-black text-white text-sm tracking-tight">{notif.title}</h5>
                        <p className="text-[11px] text-white/40 font-medium">{notif.message}</p>
                      </div>
                    </div>
                    <div className="text-[9px] text-white/20 font-bold uppercase tracking-widest min-w-fit">
                      {notif.timestamp?.toDate ? notif.timestamp.toDate().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : ''}
                    </div>
                  </div>

                  {notif.type === 'share_request' && !notif.isRead && (
                    <div className="flex gap-3 mt-2">
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAcceptShare(notif);
                        }}
                        className="flex-1 bg-emerald-500 text-white py-3 rounded-xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4" /> {t('accept')}
                      </button>
                      <button 
                         onClick={(e) => {
                          e.stopPropagation();
                          handleRejectShare(notif);
                        }}
                        className="flex-1 bg-red-500/10 border border-red-500/20 text-red-500 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2"
                      >
                        <XCircle className="w-4 h-4" /> {t('reject')}
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (activeTab === 'bookings') {
    content = (
      <div className="space-y-6">
        <h2 className="text-2xl font-black text-white px-2 tracking-tight">{t('activeBookings')}</h2>
        {myBookings.length === 0 ? (
          <div className="bg-white/5 border border-white/10 backdrop-blur-2xl rounded-[2.5rem] p-16 text-center shadow-xl">
            <Car className="w-16 h-16 text-white/10 mx-auto mb-6" />
            <p className="text-white/30 font-bold tracking-tight">{t('noBookings')}</p>
          </div>
        ) : (
          myBookings.map(booking => (
            <div key={booking.id} className="space-y-4 mb-6">
              <div 
                className={cn(
                  "backdrop-blur-2xl rounded-[2.5rem] p-6 shadow-xl flex items-center justify-between transition-all border",
                  booking.isShared ? "bg-amber-500/10 border-amber-500/30" : "bg-white/10 border-white/20"
                )}
              >
                <div 
                  className="flex items-center gap-5 cursor-pointer flex-1"
                  onClick={() => setSelectedBookingForQR(booking)}
                >
                  <div className={cn(
                    "p-4 rounded-3xl shadow-lg",
                    booking.isShared ? "bg-amber-500 shadow-amber-500/20" : "bg-emerald-500 shadow-emerald-500/20"
                  )}>
                    <QrCode className="w-7 h-7 text-white" />
                  </div>
                  <div className="text-start">
                    <h4 className="font-black text-white text-lg tracking-tight">{booking.spotLocation || `Spot ${booking.spotId.slice(0, 5)}`}</h4>
                    <p className="text-xs text-white/40 font-bold flex items-center gap-1.5 uppercase tracking-wider">
                      <Clock className="w-3.5 h-3.5" />
                      {t('expiresIn')} {getRemainingTime(booking.startTime, booking.subscriptionType, booking.subscriptionType === 'hourly' ? (booking as any).hours || 1 : 1)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {booking.userId === profile?.uid && (
                    <>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCancelBooking(booking);
                        }}
                        className="p-4 rounded-3xl bg-red-500/10 border border-red-500/20 text-red-500 hover:bg-red-500 hover:text-white transition-all shadow-lg shadow-red-500/10"
                        title={t('cancelBooking')}
                      >
                        <XCircle className="w-6 h-6" />
                      </button>
                      {/* Share button only for weekly/monthly */}
                      {(booking.subscriptionType === 'weekly' || booking.subscriptionType === 'monthly') && (
                        <button 
                          onClick={async (e) => {
                            e.stopPropagation();
                            const newSharedState = !booking.isShared;
                            await updateDoc(doc(db, 'bookings', booking.id), { isShared: newSharedState, shareStatus: newSharedState ? 'none' : 'none' });
                            const spotRef = doc(db, 'parkingSpots', booking.spotId);
                            await updateDoc(spotRef, { isShared: newSharedState });
                          }}
                          className={cn(
                            "p-4 rounded-3xl transition-all border",
                            booking.isShared ? "bg-amber-500/20 border-amber-500/30 text-amber-400" : "bg-white/10 border-white/10 text-white/60 hover:text-emerald-400 shadow-xl"
                          )}
                          title={t('shareSpot')}
                        >
                          <Share2 className="w-6 h-6" />
                        </button>
                      )}
                    </>
                  )}
                  {booking.sharedUserId === profile?.uid && (
                    <div className="px-5 py-2 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
                      <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest">{t('shared')}</span>
                    </div>
                  )}
                </div>
              </div>
              {booking.shareStatus === 'requested' && (
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-[2rem] p-5 flex items-center justify-between animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="bg-amber-500/20 p-2 rounded-xl text-amber-500">
                      <UserPlus className="w-5 h-5" />
                    </div>
                    <p className="text-[10px] font-black text-white uppercase tracking-widest leading-tight">
                      {t('shareRequested')}<br/>
                      <span className="text-amber-500">{t('sharedDiscount')} (20%)</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={async () => {
                        await approveShareLogic(booking);
                        showAlert(t('shareApproved'));
                      }}
                      className="p-3 bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-500/20"
                    >
                      <CheckCircle2 className="w-5 h-4" />
                    </button>
                    <button 
                      onClick={async () => {
                         await updateDoc(doc(db, 'bookings', booking.id), { 
                          shareStatus: 'rejected',
                          isShared: false 
                        });
                        showAlert(t('shareRejected'));
                      }}
                      className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl"
                    >
                      <XCircle className="w-5 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
    </div>
  );
  }

  if (!content) {
    content = (
      <div className="space-y-8">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-[3rem] p-8 text-white shadow-2xl relative overflow-hidden group">
        <div className="relative z-10">
          <p className="text-white/60 text-[10px] font-black uppercase tracking-[0.3em] mb-2 opacity-80">{t('balance')}</p>
          <h2 className="text-5xl font-black mb-10 tracking-tighter">
            <CurrencyValue amount={profile?.balance || 0} />
          </h2>
          <div className="flex gap-2">
            <button 
              onClick={() => setShowTopUp(true)}
              className="px-4 bg-emerald-500 text-white rounded-2xl flex items-center justify-center transition-all shadow-lg shadow-emerald-500/20 active:scale-95"
            >
              <Plus className="w-5 h-5" />
            </button>
            <button 
              onClick={() => onTabChange && onTabChange('notifications')}
              className="flex-1 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-2xl py-4 flex items-center justify-center gap-2 font-black text-[10px] transition-all border border-white/10 uppercase tracking-widest relative"
            >
              <Bell className="w-4 h-4" /> {t('notifications')}
              {notifications.filter(n => !n.isRead).length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full text-[9px] flex items-center justify-center border-2 border-[#1e293b] animate-pulse">
                  {notifications.filter(n => !n.isRead).length}
                </span>
              )}
            </button>
            {myBookings.some(b => b.shareStatus === 'requested' && b.userId === profile?.uid) && (
              <button 
                onClick={() => onTabChange && onTabChange('bookings')}
                className="flex-1 bg-amber-500 text-black rounded-2xl py-4 flex items-center justify-center gap-2 font-black text-[10px] shadow-xl transition-all uppercase tracking-widest animate-bounce"
              >
                <UserPlus className="w-4 h-4" /> {t('newShareRequest')}
              </button>
            )}
            <button 
              onClick={() => setShowHistory(true)}
              className="flex-1 bg-white text-[#0f172a] rounded-2xl py-4 flex items-center justify-center gap-2 font-black text-[10px] shadow-xl transition-all uppercase tracking-widest active:scale-95"
            >
              <Car className="w-4 h-4" /> {t('history')}
            </button>
          </div>
        </div>
        <div className="absolute top-[-20%] right-[-10%] w-60 h-60 bg-white/10 rounded-full blur-[80px] group-hover:scale-110 transition-transform duration-700"></div>
      </div>

      <div className="space-y-5">
        <div className="flex items-center justify-between px-3">
          <h3 className="text-2xl font-black text-white tracking-tight">{t('availableSpots')}</h3>
          <div className="flex bg-white/5 rounded-2xl p-1 border border-white/10">
            <button 
              onClick={() => setViewMode('list')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                viewMode === 'list' ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20" : "text-white/40"
              )}
            >
              {t('viewList')}
            </button>
            <button 
              onClick={() => setViewMode('map')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                viewMode === 'map' ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20" : "text-white/40"
              )}
            >
              {t('viewMap')}
            </button>
          </div>
        </div>

        <div className="relative group px-1">
          <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-5 h-5 text-white/30 group-focus-within:text-emerald-400 transition-colors" />
          <input 
            type="text"
            placeholder={t('searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-[2rem] py-5 pl-14 pr-6 text-white text-sm focus:outline-none focus:border-emerald-500/30 transition-all font-bold placeholder:text-white/20 shadow-xl"
          />
        </div>
        
        {spots.length === 0 && (
          <div className="bg-white/5 border border-dashed border-white/20 rounded-[2.5rem] p-10 text-center">
            <p className="text-white/40 mb-4 font-bold">{t('noSpots')}</p>
            <button 
              onClick={async () => {
                const initialSpots = [
                  { location: 'Block A - 01', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' },
                  { location: 'Block A - 02', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' },
                  { location: 'Block B - 05', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' },
                  { location: 'Block VIP - 01', status: 'available', pricePerHour: 25, isShared: false, type: 'vip' },
                  { location: 'Block VIP - 02', status: 'available', pricePerHour: 25, isShared: false, type: 'vip' },
                  { location: 'Block A - 03', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' },
                  { location: 'Block B - 01', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' },
                  { location: 'Block B - 02', status: 'available', pricePerHour: 5, isShared: false, type: 'regular' }
                ];
                for (const spot of initialSpots) {
                  await addDoc(collection(db, 'parkingSpots'), spot);
                }
              }}
              className="bg-emerald-500 hover:bg-emerald-400 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg transition-all"
            >
              🚀 {t('clickToShow')}
            </button>
          </div>
        )}
        
        {viewMode === 'map' ? (
          <ParkingMap spots={spots} activeBookings={allActiveBookings} onSpotClick={handleSpotClick} />
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {spots
              .filter(spot => 
                spot.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
                spot.status.toLowerCase().includes(searchQuery.toLowerCase())
              )
              .map(spot => (
              <motion.div 
                key={spot.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => handleSpotClick(spot)}
                className={cn(
                  "group bg-white/5 border border-white/10 backdrop-blur-xl rounded-[2.5rem] p-6 shadow-xl flex items-center justify-between transition-all hover:bg-white/10 active:border-emerald-500/30 disabled:opacity-50",
                  spot.status !== 'available' && spot.isShared ? "border-amber-500 bg-amber-500/10 shadow-[0_0_20px_rgba(245,158,11,0.1)]" : 
                  spot.status !== 'available' && !spot.isShared && "opacity-40 grayscale pointer-events-none"
                )}
              >
              <div className="flex items-center gap-5">
                <div className={cn(
                  "p-5 rounded-3xl border shadow-sm transition-colors",
                  spot.status === 'available' ? "bg-white/10 border-white/10 text-emerald-400" : 
                  spot.isShared ? "bg-amber-500 border-amber-500/30 text-white shadow-lg shadow-amber-500/20" :
                  "bg-black/20 border-white/5 text-white/20"
                )}>
                  {spot.isShared && spot.status !== 'available' ? <Share2 className="w-7 h-7" /> : <MapPin className="w-7 h-7" />}
                </div>
                <div>
                  <h4 className="font-black text-white text-xl tracking-tight mb-1">{translateLocation(spot.location)}</h4>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-black text-white/30 uppercase tracking-widest">
                      <CurrencyValue amount={spot.pricePerHour} />/{t('time_hour')?.toLowerCase() || 'hr'}
                    </span>
                    {spot.isShared && (
                      <span className="bg-amber-500 text-black text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-widest animate-pulse">{t('shared')}</span>
                    )}
                  </div>
                </div>
              </div>
              
              <div className="flex flex-col items-end">
                {spot.status === 'available' ? (
                  <div className="px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest mb-3 border shadow-sm bg-emerald-500/10 border-emerald-500/30 text-emerald-400">
                    {t('available')}
                  </div>
                ) : spot.isShared ? (
                  <div className="px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest mb-3 border shadow-sm bg-amber-500 text-black border-amber-600 animate-pulse">
                    {t('requestShare')}
                  </div>
                ) : (
                  <div className="px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest mb-3 border shadow-sm bg-white/5 border-white/10 text-white/40">
                    {spot.status}
                  </div>
                )}
                {spot.status === 'available' && <ChevronRight className="w-6 h-6 text-white/20 group-hover:text-emerald-400 transition-all group-hover:translate-x-1" />}
                {spot.isShared && spot.status !== 'available' && <UserPlus className="w-6 h-6 text-amber-500 group-hover:scale-110 transition-all" />}
              </div>
            </motion.div>
          ))}
        </div>
      )}
      </div>
      </div>
    );
  }

  return (
    <div className="relative pb-24 min-h-screen">
      <AnimatePresence mode="wait">
        <motion.div
           key={activeTab}
           initial={{ opacity: 0, y: 10 }}
           animate={{ opacity: 1, y: 0 }}
           exit={{ opacity: 0, y: -10 }}
           transition={{ duration: 0.2 }}
        >
          {content}
        </motion.div>
      </AnimatePresence>

      {/* Booking Modal (Glassmorphism) */}
      <AnimatePresence>
        {selectedSpot && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedSpot(null)}
              className="absolute inset-0 bg-black/90 backdrop-blur-3xl"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 30 }}
              className="w-full max-w-lg bg-[#1e293b]/90 border border-white/20 backdrop-blur-3xl rounded-[3rem] shadow-3xl relative z-10 flex flex-col max-h-[90vh] overflow-hidden"
            >
              <div className="overflow-y-auto p-10 space-y-8">
                <div className="absolute top-0 right-0 w-40 h-40 bg-emerald-500/10 rounded-full blur-[80px]"></div>
                
                <div className="w-16 h-1.5 bg-white/10 rounded-full mx-auto mb-10"></div>
                <h3 className="text-3xl font-black text-white mb-3 tracking-tighter">{t('bookNow')} {translateLocation(selectedSpot.location)}</h3>
                <p className="text-white/40 text-sm mb-8 font-bold uppercase tracking-widest">{t('selectPlan')}</p>
                
                <div className="grid grid-cols-3 gap-3">
                  {(['hourly', 'weekly', 'monthly'] as const).map((type) => (
                    <button
                      key={type}
                      onClick={() => setSubscriptionType(type)}
                      className={cn(
                        "p-4 rounded-3xl border transition-all flex flex-col items-center gap-2",
                        subscriptionType === type 
                          ? "bg-emerald-500 border-emerald-400 text-white shadow-lg shadow-emerald-500/20" 
                          : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10"
                      )}
                    >
                      {type === 'hourly' ? <Clock className="w-5 h-5" /> : <CalendarDays className="w-5 h-5" />}
                      <span className="text-[10px] font-black uppercase tracking-tighter">{t(type)}</span>
                    </button>
                  ))}
                </div>

                {subscriptionType === 'hourly' && (
                  <div className="flex flex-col gap-4 p-6 bg-white/5 rounded-3xl border border-white/10">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <Clock className="w-6 h-6 text-white/30" />
                        <span className="font-bold text-white/60 text-sm uppercase tracking-widest">{t('hours')}</span>
                      </div>
                      <span className="font-black text-white text-xl">{selectedHours}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <button 
                        onClick={() => setSelectedHours(Math.max(1, selectedHours - 1))}
                        className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10 transition-all"
                      >
                        <Minus className="w-5 h-5" />
                      </button>
                      <input 
                        type="range" 
                        min="1" 
                        max="24" 
                        value={selectedHours}
                        onChange={(e) => setSelectedHours(parseInt(e.target.value))}
                        className="flex-1 accent-emerald-500 h-2 bg-white/10 rounded-full appearance-none cursor-pointer"
                      />
                      <button 
                        onClick={() => setSelectedHours(Math.min(24, selectedHours + 1))}
                        className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10 transition-all"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between p-6 bg-white/5 rounded-3xl border border-white/10">
                  <div className="flex items-center gap-4">
                    <Clock className="w-6 h-6 text-white/30" />
                    <span className="font-bold text-white/60 text-sm uppercase tracking-widest">{t('duration')}</span>
                  </div>
                  <span className="font-black text-white text-lg tracking-tight">{getDurationLabel(subscriptionType, selectedHours)}</span>
                </div>

                <div className="bg-white/5 rounded-3xl border border-white/10 p-6 space-y-4 text-start">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="font-black text-white text-[10px] uppercase tracking-widest">{t('termsOfService')}</span>
                  </div>
                  <div className="max-h-32 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                    <p className="text-[11px] text-white/50 leading-relaxed font-bold">• {t('rule1')}</p>
                    <p className="text-[11px] text-white/50 leading-relaxed font-bold">• {t('rule2')}</p>
                    <p className="text-[11px] text-white/50 leading-relaxed font-bold">• {t('rule3')}</p>
                    <p className="text-[11px] text-white/50 leading-relaxed font-bold">• {t('rule4')}</p>
                  </div>
                  <button 
                    onClick={() => setAgreedToTerms(!agreedToTerms)}
                    className="w-full mt-4 flex items-center gap-3 p-4 bg-white/5 rounded-2xl group transition-all"
                  >
                    <div className={cn(
                      "w-6 h-6 rounded-lg border flex items-center justify-center transition-all",
                      agreedToTerms ? "bg-emerald-500 border-emerald-400" : "bg-white/10 border-white/20 group-hover:bg-white/20"
                    )}>
                      {agreedToTerms && <CheckCircle2 className="w-4 h-4 text-white" />}
                    </div>
                    <span className="text-xs font-black text-white uppercase tracking-widest">{t('agreeToTerms')}</span>
                  </button>
                </div>

                <div className="bg-white/5 rounded-3xl border border-white/10 p-6 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <CreditCard className="w-6 h-6 text-white/30" />
                    <span className="font-bold text-white/60 text-sm uppercase tracking-widest">{t('payment')}</span>
                  </div>
                  <div className="text-right">
                    <p className="font-black text-white text-2xl tracking-tighter">
                      <CurrencyValue amount={getPrice(selectedSpot, subscriptionType, selectedHours)} />
                    </p>
                    <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest">{t('wallet')}</p>
                  </div>
                </div>
              </div>

              <div className="p-10 pt-0 mt-auto flex gap-4">
                <button 
                  onClick={() => {
                    setAgreedToTerms(false);
                    setSelectedSpot(null);
                  }}
                  className="flex-1 py-5 rounded-[1.5rem] bg-white/5 text-white/40 font-black text-xs uppercase tracking-widest hover:bg-white/10 transition-all border border-white/5"
                >
                  {t('cancel')}
                </button>
                <button 
                  onClick={async () => {
                    if (!agreedToTerms) return showAlert(t('agreeToTermsFirst' as any) || (language === 'ar' ? "يجب الموافقة على الشروط أولاً" : "Please agree to the terms first"));
                    if (profile && selectedSpot) {
                      try {
                        await runTransaction(db, async (transaction) => {
                          const spotRef = doc(db, 'parkingSpots', selectedSpot.id);
                          const userRef = doc(db, 'users', profile.uid);
                          
                          const spotSnap = await transaction.get(spotRef);
                          const userSnap = await transaction.get(userRef);
                          
                          if (!spotSnap.exists() || spotSnap.data().status !== 'available') {
                            throw new Error(t('spotUnavailable' as any) || (language === 'ar' ? 'عذراً، الموقف لم يعد متاحاً' : 'Spot is no longer available'));
                          }
                          
                          const totalFee = getPrice(selectedSpot, subscriptionType, selectedHours);
                          const userData = userSnap.data() || { balance: 0 };
                          
                          if (userData.balance < totalFee) {
                            throw new Error(t('insufficientBalance'));
                          }
                          
                          const bookingId = doc(collection(db, 'bookings')).id;
                          const bookingRef = doc(db, 'bookings', bookingId);
                          
                          transaction.set(bookingRef, {
                            userId: profile.uid,
                            spotId: selectedSpot.id,
                            spotLocation: selectedSpot.location,
                            startTime: serverTimestamp(),
                            endTime: null,
                            status: 'active',
                            totalFee: totalFee,
                            isShared: false,
                            subscriptionType: subscriptionType,
                            hours: subscriptionType === 'hourly' ? selectedHours : 1
                          });
                          
                          transaction.update(spotRef, {
                            status: 'booked',
                            currentBookingId: bookingId
                          });
                          
                          transaction.update(userRef, {
                            balance: userData.balance - totalFee
                          });
                          
                          const notifRef = doc(collection(db, 'notifications'));
                          transaction.set(notifRef, {
                            userId: profile.uid,
                            title: t('bookingConfirmed'),
                            message: `${selectedSpot.location} - ${getDurationLabel(subscriptionType, selectedHours)}`,
                            type: 'booking',
                            timestamp: serverTimestamp(),
                            isRead: false,
                            relatedId: bookingId
                          });
                        });
                        
                        setSelectedSpot(null);
                        if (onTabChange) onTabChange('bookings');
                      } catch (e: any) {
                        showAlert(e.message);
                      }
                    }
                  }}
                  className="flex-[2] py-5 rounded-[1.5rem] bg-emerald-500 text-white font-black text-xs uppercase tracking-widest shadow-2xl shadow-emerald-500/20 hover:bg-emerald-400 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-5 h-5" /> {t('confirm')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Top Up Modal */}
      <AnimatePresence>
        {showTopUp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTopUp(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm bg-[#1e293b] border border-white/10 rounded-[3rem] p-8 shadow-3xl text-center relative z-10 max-h-[90vh] overflow-y-auto"
            >
              <div className="bg-emerald-500/20 w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-6">
                <CreditCard className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-2xl font-black text-white mb-6 uppercase tracking-tight">{t('topUp')}</h3>
              <div className="grid grid-cols-1 gap-3 mb-8">
                {[50, 100, 200].map((amount) => (
                  <button
                    key={amount}
                    onClick={async () => {
                      if (profile) {
                        const batch = writeBatch(db);
                        const userRef = doc(db, 'users', profile.uid);
                        batch.update(userRef, {
                          balance: (profile.balance || 0) + amount
                        });

                        const notifRef = doc(collection(db, 'notifications'));
                        batch.set(notifRef, {
                          userId: profile.uid,
                          title: t('topUpSuccess'),
                          message: t('topUpSuccess'),
                          type: 'payment',
                          timestamp: serverTimestamp(),
                          isRead: false
                        });

                        await batch.commit();
                        setShowTopUp(false);
                      }
                    }}
                    className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl text-white font-black hover:bg-emerald-500 hover:border-emerald-400 transition-all flex items-center justify-between px-6 group"
                  >
                    <span><CurrencyValue amount={amount} /></span>
                    <ChevronRight className="w-5 h-5 opacity-0 group-hover:opacity-100 transition-all" />
                  </button>
                ))}
                
                {isOtherAmount ? (
                  <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                    <input 
                      type="number"
                      placeholder={t('enterAmount')}
                      value={customTopUp}
                      onChange={(e) => setCustomTopUp(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-center font-black focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                    <button
                    onClick={async () => {
                      const amount = parseFloat(customTopUp);
                      if (profile && !isNaN(amount) && amount > 0) {
                        const batch = writeBatch(db);
                        const userRef = doc(db, 'users', profile.uid);
                        batch.update(userRef, {
                          balance: (profile.balance || 0) + amount
                        });

                        const notifRef = doc(collection(db, 'notifications'));
                        batch.set(notifRef, {
                          userId: profile.uid,
                          title: t('topUpSuccess'),
                          message: t('topUpSuccess'),
                          type: 'payment',
                          timestamp: serverTimestamp(),
                          isRead: false
                        });

                        await batch.commit();
                        setShowTopUp(false);
                        setIsOtherAmount(false);
                        setCustomTopUp('');
                      }
                    }}
                      className="w-full py-4 bg-emerald-500 text-white rounded-2xl font-black shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-all"
                    >
                      {t('confirm')}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setIsOtherAmount(true)}
                    className="w-full py-4 bg-white/5 border border-white/10 border-dashed rounded-2xl text-white/40 font-black hover:bg-white/10 transition-all text-xs uppercase tracking-widest"
                  >
                    + {t('otherAmount')}
                  </button>
                )}
              </div>
              <button 
                onClick={() => setShowTopUp(false)}
                className="text-white/30 text-[10px] font-black uppercase tracking-widest hover:text-white transition-colors"
              >
                {t('cancel')}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* History Modal */}
      <AnimatePresence>
        {showHistory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHistory(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              className="w-full max-w-md bg-[#0f172a] border border-white/10 rounded-[3rem] shadow-3xl overflow-hidden flex flex-col max-h-[80vh] relative z-10"
            >
              <div className="p-8 border-b border-white/10 flex items-center justify-between">
                <h3 className="text-xl font-black text-white uppercase tracking-tight">{t('history')}</h3>
                <button onClick={() => setShowHistory(false)} className="text-white/40 hover:text-white transition-colors">
                  <span className="text-xs font-black uppercase tracking-widest">{t('cancel')}</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {history.length === 0 ? (
                  <div className="py-12 text-center text-white/20">
                    <Car className="w-12 h-12 mx-auto mb-4 opacity-10" />
                    <p className="font-bold uppercase tracking-widest text-[10px]">{t('noRecords')}</p>
                  </div>
                ) : (
                  history.sort((a, b) => (b.startTime?.seconds || 0) - (a.startTime?.seconds || 0)).map((record) => (
                    <div key={record.id} 
                      className="bg-white/5 border border-white/5 rounded-2xl p-4 flex items-center justify-between cursor-pointer hover:bg-white/10"
                      onClick={() => setSelectedBookingForQR(record)}
                    >
                      <div className="flex items-center gap-4">
                        <div className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center",
                          record.status === 'completed' ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"
                        )}>
                          <QrCode className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-bold text-white text-sm">{record.spotLocation || `Spot ${record.spotId.slice(0, 8)}`}</p>
                          <p className="text-[9px] text-white/30 font-black uppercase tracking-widest">{record.status}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-white text-xs">
                          <CurrencyValue amount={record.totalFee} />
                        </p>
                        <p className="text-[8px] text-white/20 font-medium">
                          {record.startTime?.toDate ? record.startTime.toDate().toLocaleDateString() : ''}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Violation Modal */}
      <AnimatePresence>
        {selectedViolation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center px-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm" 
              onClick={() => setSelectedViolation(null)}
            ></motion.div>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-sm bg-white/10 border border-white/20 backdrop-blur-2xl rounded-[3rem] p-8 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="bg-red-500/20 w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-red-500/10">
                <AlertCircle className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-2xl font-black text-white text-center mb-2 tracking-tight uppercase">{t('violationReceived')}</h3>
              <p className="text-white/40 text-center text-xs font-bold uppercase tracking-widest mb-8">{selectedViolation.spotLocation}</p>

              <div className="space-y-4 mb-10">
                <div className="flex flex-col gap-1.5 p-6 bg-white/5 rounded-3xl border border-white/10 text-start">
                  <span className="text-[10px] font-black text-white/30 uppercase tracking-widest leading-none mb-1">{t('reason')}</span>
                  <span className="text-white font-bold">{selectedViolation.description}</span>
                </div>
                <div className="flex justify-between items-center p-6 bg-white/5 rounded-3xl border border-white/10">
                  <div className="flex flex-col gap-1.5 text-start">
                    <span className="text-[10px] font-black text-white/30 uppercase tracking-widest leading-none mb-1">{t('duration')}</span>
                    <span className="text-white font-bold">{selectedViolation.timestamp?.toDate ? selectedViolation.timestamp.toDate().toLocaleString() : ''}</span>
                  </div>
                </div>
                <div className="flex justify-between items-center p-6 bg-white/5 rounded-3xl border border-white/10">
                  <div className="flex flex-col gap-1.5 text-start">
                    <span className="text-[10px] font-black text-white/30 uppercase tracking-widest leading-none mb-1">{t('finePrice')}</span>
                    <span className="text-2xl font-black text-red-500">
                      <CurrencyValue amount={selectedViolation.fineAmount} />
                    </span>
                  </div>
                  {selectedViolation.status === 'paid' ? (
                    <span className="bg-emerald-500/20 text-emerald-400 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-500/20">
                       {t('paid')}
                    </span>
                  ) : (
                    <span className="bg-red-500/20 text-red-400 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-red-500/20">
                       {t('pending')}
                    </span>
                  )}
                </div>
              </div>

              {selectedViolation.status === 'pending' && (
                <button 
                  onClick={() => handlePayViolation(selectedViolation)}
                  disabled={isPaying}
                  className={cn(
                    "w-full shadow-xl py-5 rounded-2xl flex items-center justify-center gap-3 transition-all font-black text-xs uppercase tracking-widest active:scale-[0.98]",
                    isPaying ? "bg-red-500/50 cursor-not-allowed" : "bg-red-500 text-white hover:bg-red-400"
                  )}
                >
                  {isPaying ? null : <CreditCard className="w-5 h-5" />}
                  {isPaying ? (language === 'ar' ? 'جاري السداد...' : 'Paying...') : t('payFine')}
                </button>
              )}
              
              <button 
                onClick={() => setSelectedViolation(null)}
                className="w-full mt-4 bg-white/5 text-white/40 py-4 rounded-2xl flex items-center justify-center gap-3 transition-all font-black text-[10px] uppercase tracking-widest border border-white/5"
              >
                {t('cancel')}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Custom Dialog */}
      <AnimatePresence>
        {dialog?.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center px-6 bg-black/60 backdrop-blur-md">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="w-full max-w-sm bg-[#1e293b]/95 border border-white/20 backdrop-blur-3xl rounded-[2.5rem] p-8 shadow-3xl text-center relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl"></div>
              
              <div className={cn(
                "w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg",
                dialog.type === 'alert' ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"
              )}>
                {dialog.type === 'alert' ? <AlertCircle className="w-8 h-8" /> : <XCircle className="w-8 h-8" />}
              </div>
              
              <h3 className="text-xl font-black text-white mb-2 tracking-tight uppercase">{dialog.title}</h3>
              <p className="text-white/60 text-sm font-bold mb-8 leading-relaxed px-4">{dialog.message}</p>
              
              <div className="flex gap-3">
                {dialog.type === 'confirm' && (
                  <button 
                    onClick={() => setDialog(null)}
                    className="flex-1 py-4 bg-white/5 text-white/40 rounded-2xl font-black text-[10px] uppercase tracking-widest border border-white/5 hover:bg-white/10 transition-all"
                  >
                    {dialog.cancelText}
                  </button>
                )}
                <button 
                  onClick={() => {
                    if (dialog.onConfirm) dialog.onConfirm();
                    setDialog(null);
                  }}
                  className="flex-1 py-4 bg-emerald-500 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 transition-all active:scale-95"
                >
                  {dialog.confirmText}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* QR Code Modal */}
      <AnimatePresence>
        {selectedBookingForQR && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedBookingForQR(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="w-full max-w-sm bg-white rounded-[3.5rem] overflow-hidden shadow-3xl relative z-10 flex flex-col max-h-[90vh]"
            >
              <div className="overflow-y-auto p-8 md:p-10 text-center flex flex-col items-center">
                <div className="mb-6">
                  <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight">{t('bookingDetails')}</h3>
                  <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest">{translateLocation(selectedBookingForQR.spotLocation)}</p>
                </div>
                
                <a 
                  href={window.location.origin + "/#booking=" + selectedBookingForQR.id}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-white p-6 rounded-[2rem] shadow-[0_20px_50px_rgba(0,0,0,0.1)] mb-8 border border-slate-100 hover:scale-105 transition-transform"
                >
                  <QRCodeCanvas 
                    value={window.location.origin + "/#booking=" + selectedBookingForQR.id}
                    size={200}
                    level="H"
                    includeMargin={true}
                  />
                </a>

                <div className="w-full space-y-4 mb-8 text-start">
                  <div className="flex justify-between items-center py-3 border-b border-slate-100">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('bookingId')}</span>
                    <span className="text-xs font-black text-slate-900 uppercase">#{selectedBookingForQR.id.slice(-6).toUpperCase()}</span>
                  </div>
                  <div className="flex justify-between items-center py-3 border-b border-slate-100">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('status')}</span>
                    <span className="text-xs font-black text-emerald-500 uppercase">{selectedBookingForQR.status}</span>
                  </div>
                </div>

                <p className="text-slate-400 text-[10px] font-medium mb-4 leading-relaxed">
                  {t('scanQRDesc')}
                </p>
              </div>

              <div className="p-8 md:p-10 pt-0 mt-auto">
                <button 
                  onClick={() => setSelectedBookingForQR(null)}
                  className="w-full py-5 bg-slate-900 text-white rounded-[2rem] font-black text-xs uppercase tracking-[0.2em] shadow-xl shadow-slate-900/20 active:scale-95 transition-all"
                >
                  {t('close')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
