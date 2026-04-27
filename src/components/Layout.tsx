import React from 'react';
import { motion } from 'motion/react';
import { Home, Bookmark, User, ShieldCheck, LogOut, Bell } from 'lucide-react';
import { auth } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { useAuth } from '../lib/AuthContext';
import { useLanguage } from '../lib/LanguageContext';
import { cn } from '../lib/utils';

interface LayoutProps {
  children: React.ReactNode;
  activeTab: 'home' | 'bookings' | 'profile' | 'admin' | 'notifications';
  onTabChange: (tab: any) => void;
  hasUnread?: boolean;
}

export function Layout({ children, activeTab, onTabChange, hasUnread }: LayoutProps) {
  const { isAdmin } = useAuth();
  const { t, isRtl } = useLanguage();

  return (
    <div className={cn(
      "flex flex-col min-h-screen bg-[#0f172a] text-white font-sans relative overflow-hidden",
      isRtl ? "text-right" : "text-left"
    )}>
      {/* Mesh Gradients Background */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className={cn("absolute top-[-10%] w-[500px] h-[500px] bg-blue-600 rounded-full blur-[120px] opacity-20", isRtl ? "right-[-10%]" : "left-[-10%]")}></div>
        <div className={cn("absolute bottom-[-10%] w-[400px] h-[400px] bg-purple-600 rounded-full blur-[120px] opacity-20", isRtl ? "left-[-10%]" : "right-[-10%]")}></div>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 bg-transparent backdrop-blur-2xl px-6 py-5 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="bg-white/10 p-2.5 rounded-2xl border border-white/20 backdrop-blur-md">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h1 className="font-extrabold text-xl leading-tight tracking-tight text-white">{t('appName')}</h1>
            <p className="text-[10px] text-white/50 font-bold uppercase tracking-widest">{t('appDescription')}</p>
          </div>
        </div>
        <button 
          onClick={() => signOut(auth)}
          className="p-2.5 bg-white/5 hover:bg-red-500/10 rounded-2xl text-white/40 hover:text-red-400 transition-all border border-white/5"
        >
          <LogOut className="w-5 h-5 transition-transform hover:scale-110" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-28 relative z-10">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, x: isRtl ? 20 : -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
          className="p-6"
        >
          {children}
        </motion.div>
      </main>

      {/* Navigation */}
      <div className="fixed bottom-0 left-0 right-0 h-24 z-40 px-6 pb-6 pointer-events-none">
        <nav className="h-full bg-white/10 border border-white/20 rounded-[2.5rem] backdrop-blur-3xl px-8 flex justify-between items-center shadow-2xl pointer-events-auto">
          <NavButton 
            icon={<Home className="w-6 h-6" />} 
            label={t('home')} 
            active={activeTab === 'home'} 
            onClick={() => onTabChange('home')} 
          />
          <NavButton 
            icon={<Bookmark className="w-6 h-6" />} 
            label={t('activeBookings')} 
            active={activeTab === 'bookings'} 
            onClick={() => onTabChange('bookings')} 
          />
          <NavButton 
            icon={<Bell className="w-6 h-6" />} 
            label={t('notifications')} 
            active={activeTab === 'notifications'} 
            onClick={() => onTabChange('notifications')} 
            showDot={hasUnread}
          />
          <NavButton 
            icon={<ShieldCheck className="w-6 h-6" />} 
            label={t('admin')} 
            active={activeTab === 'admin'} 
            onClick={() => onTabChange('admin')} 
          />
          <NavButton 
            icon={<User className="w-6 h-6" />} 
            label={t('profile')} 
            active={activeTab === 'profile'} 
            onClick={() => onTabChange('profile')} 
          />
        </nav>
      </div>
    </div>
  );
}

function NavButton({ icon, label, active, onClick, showDot }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void, showDot?: boolean }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1 transition-all duration-300 relative",
        active ? "text-emerald-400 scale-110" : "text-white/40"
      )}
    >
      {icon}
      {showDot && (
        <span className="absolute top-0 right-0 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-[#1e293b] shadow-[0_0_10px_rgba(239,68,68,0.5)]"></span>
      )}
      {active && (
        <motion.div 
          layoutId="nav-indicator"
          className="absolute -bottom-2 w-1.5 h-1.5 bg-emerald-400 rounded-full shadow-[0_0_10px_#10b981]"
        />
      )}
    </button>
  );
}
