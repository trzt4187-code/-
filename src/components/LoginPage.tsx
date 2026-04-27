import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, LogIn, Mail, Lock, UserPlus, Eye, EyeOff, UserCircle } from 'lucide-react';
import { auth } from '../lib/firebase';
import { signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInAnonymously } from 'firebase/auth';
import { useLanguage } from '../lib/LanguageContext';

export default function LoginPage() {
  const { t, language } = useLanguage();
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleLogin = async () => {
    setError('');
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.error("Login failed", err);
      if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/admin-restricted-operation') {
        setError(language === 'ar' ? 'تسجيل الدخول بجوجل غير مفعّل في إعدادات فايربيز.' : 'Google Sign-in is not enabled in Firebase Console.');
      } else if (err.code === 'auth/popup-blocked') {
        setError(language === 'ar' ? 'تم حظر النافذة المنبثقة. يرجى السماح بالمنبثقات.' : 'Popup blocked. Please allow popups for this site.');
      } else {
        setError(err.message);
      }
    }
  };

  const handleGuestLogin = async () => {
    setError('');
    try {
      await signInAnonymously(auth);
    } catch (error: any) {
      console.error("Guest login failed", error);
      if (error.code === 'auth/operation-not-allowed' || error.code === 'auth/admin-restricted-operation') {
        setError(t('guestLoginError'));
      } else {
        setError(error.message);
      }
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError(language === 'ar' ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور' : 'Please enter email and password');
      return;
    }
    setError('');
    try {
      if (isRegistering) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) {
      console.error("Auth Error:", err);
      if (err.code === 'auth/operation-not-allowed') {
        setError(language === 'ar' ? 'تسجيل الدخول بالبريد غير مفعّل في فايربيز.' : 'Email/Password provider is not enabled in Firebase Console.');
      } else if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        setError(language === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة' : 'Invalid email or password');
      } else if (err.code === 'auth/email-already-in-use') {
        setError(language === 'ar' ? 'البريد الإلكتروني مستخدم بالفعل' : 'Email already in use');
      } else {
        setError(err.message);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#0f172a] flex flex-col items-center justify-center p-6 font-sans relative overflow-hidden">
      {/* Mesh Gradients Background */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-blue-600 rounded-full blur-[120px] opacity-20"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[400px] h-[400px] bg-purple-600 rounded-full blur-[120px] opacity-20"></div>
      </div>

      <motion.div 
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white/10 border border-white/20 backdrop-blur-2xl rounded-[3rem] shadow-2xl p-8 relative z-10"
      >
        <div className="flex flex-col items-center mb-8">
          <div className="bg-emerald-500/20 p-4 rounded-3xl border border-emerald-500/30 backdrop-blur-md mb-6 shadow-[0_0_40px_rgba(16,185,129,0.2)]">
            <ShieldCheck className="w-10 h-10 text-emerald-400" />
          </div>
          <h2 className="text-3xl font-black text-white tracking-tighter mb-1">{t('appName')}</h2>
          <p className="text-white/40 text-center text-[10px] font-black uppercase tracking-widest">
            {isRegistering ? t('createAccount') : t('signIn')}
          </p>
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-4 mb-4">
          <div className="relative group">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/30 group-focus-within:text-emerald-400 transition-colors" />
            <input 
              type="email" 
              placeholder={t('email')} 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-black/20 border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all font-medium placeholder:text-white/20 text-start"
              required
            />
          </div>
          <div className="relative group">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/30 group-focus-within:text-emerald-400 transition-colors" />
            <input 
              type={showPassword ? "text" : "password"} 
              placeholder={t('password')} 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-black/20 border border-white/10 rounded-2xl py-4 pl-12 pr-12 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all font-medium placeholder:text-white/20 text-start"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-white/30 hover:text-emerald-400 transition-colors"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          
          {error && <p className="text-red-400 text-[10px] font-bold text-center px-2">{error}</p>}

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            className="w-full bg-white text-[#0f172a] rounded-2xl py-4 font-black flex items-center justify-center gap-3 shadow-xl hover:bg-slate-50 transition-all uppercase tracking-widest text-xs"
          >
            {isRegistering ? <UserPlus className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
            {isRegistering ? t('signUp') : t('signIn')}
          </motion.button>
        </form>

        <div className="relative mb-6">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/10"></div></div>
          <div className="relative flex justify-center text-[10px] uppercase font-black tracking-widest"><span className="bg-[#1e293b] px-4 text-white/20">{t('or')}</span></div>
        </div>

        <div className="space-y-3">
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={handleGoogleLogin}
            type="button"
            className="w-full bg-emerald-500 text-white rounded-2xl py-4 font-black flex items-center justify-center gap-4 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 transition-all active:scale-[0.98] uppercase tracking-widest text-[10px] animate-pulse"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-4 h-4 brightness-0 invert" alt="Google" />
            {t('signInWithGoogle')}
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={handleGuestLogin}
            type="button"
            className="w-full bg-white/5 border border-white/10 text-white rounded-2xl py-4 font-black flex items-center justify-center gap-4 hover:bg-white/10 transition-all active:scale-[0.98] uppercase tracking-widest text-[10px]"
          >
            <UserCircle className="w-4 h-4" />
            {t('continueAsGuest')}
          </motion.button>
        </div>

        <div className="mt-8 text-center">
          <button 
            onClick={() => setIsRegistering(!isRegistering)}
            className="text-white/40 hover:text-emerald-400 transition-colors text-[11px] font-black uppercase tracking-widest"
          >
            {isRegistering ? t('alreadyHaveAccount') : t('needAccount')}
          </button>
        </div>
      </motion.div>
      
      <p className="mt-12 text-[10px] text-white/20 font-black uppercase tracking-[0.3em] relative z-10">
        {t('secureAccess')} • SPMS v2.2
      </p>
    </div>
  );
}
