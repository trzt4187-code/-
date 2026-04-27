import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, updateDoc, serverTimestamp, getDocs, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ParkingSpot, Booking } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Trash2, AlertTriangle, BarChart3, Settings, Database, Activity, ShieldCheck, Lock, XCircle, AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatCurrency, cn } from '../lib/utils';
import { CurrencyValue } from './CurrencyValue';

import { useLanguage } from '../lib/LanguageContext';
import { useAuth } from '../lib/AuthContext';
import ParkingMap from './ParkingMap';

export default function AdminDashboard() {
  const { t, language, isRtl } = useLanguage();
  const { profile } = useAuth();

  // Helper to translate location strings like "Block A - 01"
  const translateLocation = (loc: string) => {
    if (!loc) return '';
    if (language === 'en') return loc;
    return loc
      .replace(/Block/gi, t('block'))
      .replace(/Zone/gi, t('block'))
      .replace(/Spot/gi, t('available'));
  };

  const initData = async () => {
    const initialSpots: any[] = [];
    
    // Block A: 01 to 10
    for (let i = 1; i <= 10; i++) {
      initialSpots.push({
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
        initialSpots.push({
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
      initialSpots.push({
        location: `Block VIP - ${i < 10 ? '0' + i : i}`,
        status: 'available',
        pricePerHour: 25,
        isShared: false,
        type: 'vip',
        currentBookingId: null
      });
    }

    for (const spot of initialSpots) {
      await addDoc(collection(db, 'parkingSpots'), spot);
    }
    showAlert(language === 'ar' ? "تم إنشاء قائمة المواقف بنجاح!" : "Parking spots initialized successfully!");
  };
  const [spots, setSpots] = useState<ParkingSpot[]>([]);
  const [activeBookings, setActiveBookings] = useState<Booking[]>([]);
  const [isVerified, setIsVerified] = useState(false);
  const [empId, setEmpId] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [dialog, setDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'alert' | 'confirm' | 'prompt';
    onConfirm?: (value?: string) => void;
    confirmText?: string;
    cancelText?: string;
    promptValue?: string;
  } | null>(null);

  const showAlert = (message: string, title: string = t('appName')) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'alert',
      confirmText: language === 'ar' ? 'موافق' : 'OK'
    });
  };

  const showConfirm = (message: string, onConfirm: () => void, title: string = t('appName')) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'confirm',
      onConfirm,
      confirmText: language === 'ar' ? 'تأكيد' : 'Confirm',
      cancelText: language === 'ar' ? 'إلغاء' : 'Cancel'
    });
  };

  const showPrompt = (message: string, onConfirm: (val: string) => void, defaultValue: string = '', title: string = t('appName')) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'prompt',
      onConfirm: (val) => onConfirm(val || ''),
      confirmText: language === 'ar' ? 'تأكيد' : 'Confirm',
      cancelText: language === 'ar' ? 'إلغاء' : 'Cancel',
      promptValue: defaultValue
    });
  };

  useEffect(() => {
    if (!isVerified) return;

    const qSpots = query(collection(db, 'parkingSpots'));
    const unsubSpots = onSnapshot(qSpots, (snapshot) => {
      const spotsData = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as ParkingSpot));
      setSpots(spotsData);
      
      // Auto-initialize if database is empty
      if (snapshot.empty) {
        initData();
      }
    });

    const qBookings = query(collection(db, 'bookings'));
    const unsubBookings = onSnapshot(qBookings, (snapshot) => {
      setActiveBookings(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Booking)));
    });

    return () => {
      unsubSpots();
      unsubBookings();
    };
  }, [isVerified]);

  const [violationBookingId, setViolationBookingId] = useState('');
  const [violationReason, setViolationReason] = useState('');
  const [violationPrice, setViolationPrice] = useState('50');

  const issueViolation = async () => {
    if (!violationBookingId || !violationReason || !violationPrice) {
      showAlert("Please fill all fields");
      return;
    }

    const booking = activeBookings.find(b => b.id === violationBookingId);
    if (!booking) {
      showAlert("Booking not found");
      return;
    }

    const fineAmount = parseFloat(violationPrice);

    try {
      // 1. Update booking status to violated
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'violated'
      });

      // 2. Release the spot
      await updateDoc(doc(db, 'parkingSpots', booking.spotId), {
        status: 'available',
        currentBookingId: null,
        isShared: false
      });

      // 3. Add Violation with 'pending' status
      await addDoc(collection(db, 'violations'), {
        userId: booking.userId,
        bookingId: booking.id,
        spotLocation: booking.spotLocation || 'Unknown',
        description: violationReason,
        fineAmount: fineAmount,
        timestamp: serverTimestamp(),
        status: 'pending'
      });

      // 4. Notify user
      await addDoc(collection(db, 'notifications'), {
        userId: booking.userId,
        title: t('violationReceived'),
        message: `${violationReason} - ${formatCurrency(fineAmount, language)}`,
        type: 'violation',
        timestamp: serverTimestamp(),
        isRead: false,
        relatedId: booking.id
      });

      showAlert(t('violationIssued'));
    } catch (error) {
      console.error("Error issuing violation:", error);
      showAlert("Error processing violation");
    }

    setViolationBookingId('');
    setViolationReason('');
  };

  return (
    <div className="space-y-6 relative z-10">
      {!isVerified ? (
        <div className="min-h-[70vh] flex items-center justify-center px-4">
          <motion.div 
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-sm bg-white/10 border border-white/20 backdrop-blur-2xl rounded-[3rem] p-8 shadow-2xl"
          >
            <div className="bg-emerald-500/20 w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-4">
              <ShieldCheck className="w-8 h-8 text-emerald-400" />
            </div>
            <h2 className="text-2xl font-black text-white text-center mb-2 tracking-tight uppercase">{t('adminLogin')}</h2>
            <p className="text-white/40 text-[10px] text-center font-black uppercase tracking-widest mb-8 px-4 leading-relaxed">
              Verify TO Unlock <span className="text-amber-500">Real-time Map</span> & Monitoring
            </p>
            
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-4">{t('employeeId')}</label>
                <div className="relative group">
                  <ShieldCheck className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-emerald-400 transition-colors" />
                  <input 
                    type="text"
                    value={empId}
                    onChange={(e) => setEmpId(e.target.value)}
                    placeholder="451..."
                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-white text-sm focus:outline-none focus:border-emerald-500/30 transition-all font-bold placeholder:text-white/10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-4">{t('adminCode')}</label>
                <div className="relative group">
                  <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-emerald-400 transition-colors" />
                  <input 
                    type="password"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    placeholder="••••"
                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-white text-sm focus:outline-none focus:border-emerald-500/30 transition-all font-bold placeholder:text-white/10"
                  />
                </div>
              </div>

              <button 
                onClick={async () => {
                  const isValid = 
                    (empId === '451008433' && accessCode === '1131673475') ||
                    (empId === '451008273' && accessCode === '1129630354');
                  
                  if (isValid && profile) {
                    try {
                      // Force update to admin in Firestore first
                      await updateDoc(doc(db, 'users', profile.uid), { role: 'admin' });
                      // Wait a tiny bit to ensure Firestore rules propagation
                      setTimeout(() => setIsVerified(true), 500);
                    } catch (error) {
                      console.error("Verification error:", error);
                      showAlert("Error updating role. Please try again.");
                    }
                  } else {
                    showAlert(t('invalidAdmin'));
                  }
                }}
                className="w-full bg-emerald-500 text-white shadow-xl py-5 rounded-2xl flex items-center justify-center gap-3 transition-all font-black text-xs uppercase tracking-widest hover:bg-emerald-400 active:scale-[0.98] mt-4"
              >
                <ShieldCheck className="w-5 h-5" /> {t('verify')}
              </button>
            </div>
          </motion.div>
        </div>
      ) : (
        <>
          <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-2xl flex items-center justify-between mb-4">
            <p className="text-[10px] font-black text-amber-500 uppercase tracking-widest">Admin Mode Active</p>
            <button 
              onClick={() => {
                // Manual refresh if data is missing
                setIsVerified(false);
                setTimeout(() => setIsVerified(true), 100);
              }}
              className="text-[9px] font-black text-white/40 uppercase hover:text-white"
            >
              Refresh Data
            </button>
          </div>

          <ParkingMap spots={spots} activeBookings={activeBookings} />

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white/5 border border-white/10 backdrop-blur-2xl p-6 rounded-[2.5rem] shadow-xl">
              <div className="flex items-center gap-2 mb-3 text-white/30">
                <Activity className="w-4 h-4" />
                <span className="text-[10px] font-black uppercase tracking-widest leading-none">{t('revenue')}</span>
              </div>
              <h4 className="text-2xl font-black text-white tracking-tighter">
                <CurrencyValue amount={activeBookings.reduce((acc, b) => acc + (b.totalFee || 0), 0)} />
              </h4>
            </div>
            <div className="bg-white/5 border border-white/10 backdrop-blur-2xl p-6 rounded-[2.5rem] shadow-xl">
              <div className="flex items-center gap-2 mb-3 text-white/30">
                <BarChart3 className="w-4 h-4" />
                <span className="text-[10px] font-black uppercase tracking-widest leading-none">{t('active')}</span>
              </div>
              <h4 className="text-2xl font-black text-emerald-400 tracking-tighter">{activeBookings.filter(b => b.status === 'active').length}</h4>
            </div>
          </div>

          <div className="bg-gradient-to-br from-indigo-600/40 to-purple-700/40 border border-white/20 backdrop-blur-3xl rounded-[3rem] p-8 text-white shadow-2xl relative overflow-hidden group">
            <div className="relative z-10">
              <h3 className="text-2xl font-black mb-6 flex items-center gap-3 tracking-tight">
                <Settings className="w-6 h-6 text-white/60" /> {t('systemControl')}
              </h3>
              <div className="flex flex-col gap-4">
                <button 
                  onClick={async () => {
                    showConfirm(language === 'ar' ? "هذا سيقوم بمسح المواقف القديمة وإضافة المجموعة الموحدة الجديدة. هل أنت متأكد؟" : "This will clear old spots and add the new unified set. Are you sure?", async () => {
                      // First clear existing spots to avoid duplicates
                      const existingDocs = await getDocs(collection(db, 'parkingSpots'));
                      for (const d of existingDocs.docs) {
                        await deleteDoc(doc(db, 'parkingSpots', d.id));
                      }

                      const initialSpots: any[] = [];
                      
                      // Block A: 01 to 10
                      for (let i = 1; i <= 10; i++) {
                        initialSpots.push({
                          location: `Block A - ${i < 10 ? '0' + i : i}`,
                          status: 'available',
                          pricePerHour: 5,
                          isShared: false,
                          type: 'regular'
                        });
                      }
                      
                      // Block B: 01 to 10
                      for (let i = 1; i <= 10; i++) {
                        initialSpots.push({
                          location: `Block B - ${i < 10 ? '0' + i : i}`,
                          status: 'available',
                          pricePerHour: 5,
                          isShared: false,
                          type: 'regular'
                        });
                      }

                      // Block VIP: 01 to 05
                      for (let i = 1; i <= 5; i++) {
                        initialSpots.push({
                          location: `Block VIP - ${i < 10 ? '0' + i : i}`,
                          status: 'available',
                          pricePerHour: 25,
                          isShared: false,
                          type: 'vip'
                        });
                      }

                      for (const spot of initialSpots) {
                        await addDoc(collection(db, 'parkingSpots'), spot);
                      }
                      showAlert(language === 'ar' ? "تم تحديث قائمة المواقف بنجاح!" : "Spots list updated successfully!");
                    });
                  }}
                  className="w-full bg-white/10 border border-white/20 hover:bg-white/20 backdrop-blur-md py-4 rounded-[1.5rem] flex items-center justify-center gap-3 transition-all font-black text-xs uppercase tracking-widest"
                >
                  <Database className="w-4 h-4" /> {t('resetData')}
                </button>
                <button 
                  onClick={async () => {
                    showPrompt(language === 'ar' ? "أدخل رقم/موقع الموقف الجديد (مثلاً: Zone D - 15):" : "Enter new spot location:", (location) => {
                      if (!location) return;
                      showPrompt(language === 'ar' ? "أدخل السعر للساعة (مثلاً: 5):" : "Enter price per hour:", async (price) => {
                        if (!price) return;
                        await addDoc(collection(db, 'parkingSpots'), {
                          location,
                          status: 'available',
                          pricePerHour: parseFloat(price),
                          isShared: false,
                          type: 'regular',
                          currentBookingId: null
                        });
                        showAlert(language === 'ar' ? "تمت إضافة الموقف بنجاح!" : "Spot added successfully!");
                      }, "5");
                    });
                  }}
                  className="w-full bg-emerald-500 text-white shadow-xl py-4 rounded-[1.5rem] flex items-center justify-center gap-3 transition-all font-black text-xs uppercase tracking-widest hover:bg-emerald-400 active:scale-[0.98]"
                >
                  <Plus className="w-4 h-4" /> {t('createSpot')}
                </button>
              </div>
            </div>
            <div className="absolute top-[-10%] right-[-10%] w-48 h-48 bg-purple-500/20 rounded-full blur-[60px] group-hover:scale-125 transition-transform duration-1000"></div>
          </div>

          <div className="bg-white/5 border border-white/10 backdrop-blur-2xl rounded-[3rem] p-8 shadow-xl">
            <h3 className="text-xl font-black text-white mb-6 flex items-center gap-3 tracking-tight">
              <AlertTriangle className="w-6 h-6 text-amber-500" /> {t('issueViolation')}
            </h3>
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-4">{t('bookingId')}</label>
                <div className="flex flex-col gap-2">
                  <select 
                    value={violationBookingId}
                    onChange={(e) => setViolationBookingId(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-sm focus:outline-none focus:border-amber-500/30 transition-all font-bold"
                  >
                    <option value="" className="bg-slate-900">{language === 'ar' ? 'اختر حجزاً نشطاً' : 'Select Active Booking'}</option>
                    {activeBookings.filter(b => b.status === 'active').map(b => (
                      <option key={b.id} value={b.id} className="bg-slate-900">{b.spotLocation} ({b.id.slice(0, 5)})</option>
                    ))}
                  </select>
                  <p className="text-[9px] text-center text-white/20 font-black uppercase tracking-widest leading-none my-1">{t('or')}</p>
                  <input 
                    type="text"
                    value={violationBookingId}
                    onChange={(e) => setViolationBookingId(e.target.value)}
                    placeholder={language === 'ar' ? 'أدخل رقم الحجز يدوياً' : 'Enter Booking ID manually'}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-sm focus:outline-none focus:border-amber-500/30 transition-all font-bold placeholder:text-white/10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-4">{t('reason')}</label>
                <input 
                  type="text"
                  value={violationReason}
                  onChange={(e) => setViolationReason(e.target.value)}
                  placeholder={language === 'ar' ? 'مثال: تجاوز الوقت المسموح' : 'e.g. Overtime'}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-sm focus:outline-none focus:border-amber-500/30 transition-all font-bold placeholder:text-white/10"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-4">{t('finePrice')}</label>
                <input 
                  type="number"
                  value={violationPrice}
                  onChange={(e) => setViolationPrice(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-sm focus:outline-none focus:border-amber-500/30 transition-all font-bold"
                />
              </div>
              <button 
                onClick={issueViolation}
                className="w-full bg-amber-500 text-white shadow-xl py-5 rounded-2xl flex items-center justify-center gap-3 transition-all font-black text-xs uppercase tracking-widest hover:bg-amber-400 active:scale-[0.98]"
              >
                <AlertTriangle className="w-5 h-5" /> {t('issueViolation')}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xl font-black text-white px-2 tracking-tight">{t('parkingManagement')}</h3>
            <div className="space-y-3">
              {spots.map(spot => (
                <div key={spot.id} className="bg-white/5 border border-white/10 backdrop-blur-xl p-5 rounded-[2rem] flex items-center justify-between shadow-xl group hover:bg-white/10 transition-colors">
                  <div className="flex items-center gap-4">
                    <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
                      <Activity className="w-5 h-5 text-white/30 group-hover:text-emerald-400 transition-colors" />
                    </div>
                    <div>
                      <h5 className="font-black text-white text-base tracking-tight">{translateLocation(spot.location)}</h5>
                      <p className="text-[10px] text-white/20 font-black uppercase tracking-widest">{spot.status}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={async () => {
                        const booking = activeBookings.find(b => b.spotId === spot.id && b.status === 'active');
                        if (booking) {
                          const fineAmount = 50;
                          
                          try {
                            await updateDoc(doc(db, 'bookings', booking.id), { status: 'violated' });
                            await updateDoc(doc(db, 'parkingSpots', spot.id), { status: 'available', currentBookingId: null, isShared: false });

                            await addDoc(collection(db, 'violations'), {
                              userId: booking.userId,
                              bookingId: booking.id,
                              description: 'Time limit exceeded (Admin Issued)',
                              fineAmount: fineAmount,
                              timestamp: serverTimestamp(),
                              status: 'pending'
                            });

                            await addDoc(collection(db, 'notifications'), {
                              userId: booking.userId,
                              title: t('violationReceived'),
                              message: `${t('timeLimitExceeded')} - ${formatCurrency(fineAmount, language)}`,
                              type: 'violation',
                              timestamp: serverTimestamp(),
                              isRead: false,
                              relatedId: booking.id
                            });

                            showAlert(t('violationIssued'));
                          } catch (error) {
                            console.error(error);
                            showAlert("Error");
                          }
                        } else {
                          showAlert(t('noActiveBooking'));
                        }
                      }}
                      className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-400 hover:bg-amber-500/20 transition-all"
                    >
                      <AlertTriangle className="w-5 h-5" />
                    </button>
                    <button 
                      onClick={() => deleteDoc(doc(db, 'parkingSpots', spot.id))}
                      className="p-3 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 hover:bg-red-500/20 transition-all"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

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
                dialog.type === 'alert' ? "bg-emerald-500/20 text-emerald-400" :
                dialog.type === 'confirm' ? "bg-amber-500/20 text-amber-400" :
                "bg-blue-500/20 text-blue-400"
              )}>
                {dialog.type === 'alert' ? <AlertCircle className="w-8 h-8" /> : 
                 dialog.type === 'confirm' ? <XCircle className="w-8 h-8" /> :
                 <CheckCircle2 className="w-8 h-8" />}
              </div>
              
              <h3 className="text-xl font-black text-white mb-2 tracking-tight uppercase">{dialog.title}</h3>
              <p className="text-white/60 text-sm font-bold mb-8 leading-relaxed px-4">{dialog.message}</p>
              
              {dialog.type === 'prompt' && (
                <input 
                  type="text"
                  value={dialog.promptValue}
                  onChange={(e) => setDialog({...dialog, promptValue: e.target.value})}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-6 text-white text-center font-black focus:outline-none focus:border-emerald-500/50 transition-all mb-8"
                  autoFocus
                />
              )}

              <div className="flex gap-3">
                {(dialog.type === 'confirm' || dialog.type === 'prompt') && (
                  <button 
                    onClick={() => setDialog(null)}
                    className="flex-1 py-4 bg-white/5 text-white/40 rounded-2xl font-black text-[10px] uppercase tracking-widest border border-white/5 hover:bg-white/10 transition-all"
                  >
                    {dialog.cancelText}
                  </button>
                )}
                <button 
                  onClick={() => {
                    if (dialog.onConfirm) {
                      if (dialog.type === 'prompt') {
                        dialog.onConfirm(dialog.promptValue);
                      } else {
                        dialog.onConfirm();
                      }
                    }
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
    </div>
  );
}
