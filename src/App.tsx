import React, { useState } from 'react';
import { AuthProvider, useAuth } from './lib/AuthContext';
import LoginPage from './components/LoginPage';
import Dashboard from './components/Dashboard';
import AdminDashboard from './components/AdminDashboard';
import { Layout } from './components/Layout';

import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from './lib/firebase';
import { auth as fbAuth } from './lib/firebase';

function AppContent() {
  const { user, profile, loading, isAdmin } = useAuth();
  const [currentPage, setCurrentPage] = useState<'home' | 'bookings' | 'profile' | 'admin' | 'notifications'>('home');
  const [hasUnread, setHasUnread] = useState(false);

  React.useEffect(() => {
    if (user) {
      const q = query(collection(db, 'notifications'), where('userId', '==', user.uid), where('isRead', '==', false));
      const unsub = onSnapshot(q, (snap) => {
        setHasUnread(!snap.empty);
      });
      return () => unsub();
    }
  }, [user]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 text-emerald-700 font-medium font-sans">Smart Park (SPMS) Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Layout activeTab={currentPage} onTabChange={setCurrentPage} hasUnread={hasUnread}>
      {currentPage === 'admin' ? (
        <AdminDashboard />
      ) : (
        <Dashboard activeTab={currentPage} onTabChange={setCurrentPage} />
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
