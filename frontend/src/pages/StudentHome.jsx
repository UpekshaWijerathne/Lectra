import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, query, where, getDocs, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';
import QrScanModal from '../components/QrScanModal';

export default function StudentHome() {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();

  // Navigation & Search State
  const [activeNav, setActiveNav] = useState('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  // Quick Join via PIN & QR Scanner State
  const [pin, setPin] = useState('');
  const [joining, setJoining] = useState(false);
  const [pinError, setPinError] = useState('');
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);

  // Student metrics & active lecture sessions
  const [activeLectures, setActiveLectures] = useState([]);
  const [loadingLectures, setLoadingLectures] = useState(true);

  const studentDisplayName =
    currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Sanduni';

  // Real-time listener for live or scheduled lectures
  useEffect(() => {
    const q = query(collection(db, 'lectures'), where('status', 'in', ['live', 'scheduled']));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetched = [];
        snapshot.forEach((docSnap) => {
          fetched.push({ id: docSnap.id, ...docSnap.data() });
        });
        setActiveLectures(fetched);
        setLoadingLectures(false);
      },
      (err) => {
        console.error('Error fetching lectures:', err);
        setLoadingLectures(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Handle manual 6-character PIN join
  const handleJoinByPin = async (e) => {
    e.preventDefault();
    const cleanPin = pin.trim().toUpperCase();

    if (!cleanPin || cleanPin.length < 4) {
      setPinError('Please enter a valid lecture PIN.');
      return;
    }

    setJoining(true);
    setPinError('');

    try {
      const lecturesRef = collection(db, 'lectures');
      const q = query(lecturesRef, where('sessionCode', '==', cleanPin));
      const querySnap = await getDocs(q);

      if (!querySnap.empty) {
        const lectureDoc = querySnap.docs[0];
        navigate(`/lecture/${lectureDoc.id}`);
      } else {
        setPinError('No active lecture found with this PIN.');
      }
    } catch (err) {
      console.error('Error finding lecture by PIN:', err);
      setPinError('Failed to join room. Please check your network.');
    } finally {
      setJoining(false);
    }
  };

  const handleLogout = async () => {
    try {
      setShowProfileMenu(false);
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      navigate('/login', { replace: true });
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        backgroundColor: '#F4F7FA',
        fontFamily: "'Inter', sans-serif",
        color: '#243447',
      }}
    >
      {/* 1. Left Navigation Rail (Figma Match) */}
      <aside
        style={{
          width: '240px',
          backgroundColor: '#FFFFFF',
          borderRight: '1px solid #DCE4EC',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '24px 16px',
          flexShrink: 0,
        }}
      >
        <div>
          {/* Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '0 8px 28px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: '#17324D',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#17324D', letterSpacing: '-0.02em' }}>
              Lectra
            </span>
          </div>

          {/* Navigation Links */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {[
              { id: 'home', label: 'Home', icon: '🏠' },
              { id: 'lectures', label: 'My Lectures', icon: '📅' },
              { id: 'qa', label: 'Live Q&A', icon: '💬' },
              { id: 'polls', label: 'Polls & Quizzes', icon: '📊' },
              { id: 'my-questions', label: 'My Questions', icon: '❓' },
              { id: 'notifications', label: 'Notifications', icon: '🔔', badge: 3 },
              { id: 'profile', label: 'Profile', icon: '👤' },
            ].map((item) => {
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveNav(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    backgroundColor: isActive ? '#0D9488' : 'transparent',
                    color: isActive ? '#FFFFFF' : '#64748B',
                    border: 'none',
                    fontWeight: isActive ? 700 : 500,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span>{item.icon}</span>
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      style={{
                        backgroundColor: '#EF4444',
                        color: '#FFFFFF',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '10px',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Log Out */}
        <button
          onClick={handleLogout}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            backgroundColor: '#FEE2E2',
            border: 'none',
            borderRadius: '8px',
            color: '#DC2626',
            fontWeight: 700,
            fontSize: '0.84rem',
            cursor: 'pointer',
            width: '100%',
          }}
        >
          <span>🚪</span>
          <span>Log Out</span>
        </button>
      </aside>

      {/* Main Content Workspace */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflowY: 'auto' }}>
        {/* Top Header Bar */}
        <header
          style={{
            height: '68px',
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #DCE4EC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 32px',
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          {/* Global Search Input */}
          <div style={{ position: 'relative', width: '380px' }}>
            <span style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}>
              🔍
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lectures, topics or materials..."
              style={{
                width: '100%',
                padding: '9px 14px 9px 38px',
                borderRadius: '10px',
                border: '1px solid #DCE4EC',
                backgroundColor: '#F8FAFC',
                fontSize: '0.86rem',
                outline: 'none',
                color: '#17324D',
              }}
            />
          </div>

          {/* Header Actions & Profile */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
            {/* Camera Scan Button in Top Nav */}
            <button
              type="button"
              onClick={() => setIsScanModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                backgroundColor: '#E6FFFA',
                border: '1px solid #99F6E4',
                color: '#0D9488',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              <span>📷</span>
              <span>Scan QR Code</span>
            </button>

            {/* Notification Bell */}
            <div style={{ position: 'relative', cursor: 'pointer', color: '#64748B' }}>
              <span>🔔</span>
              <span
                style={{
                  position: 'absolute',
                  top: '-4px',
                  right: '-4px',
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: '#EF4444',
                }}
              />
            </div>

            {/* Profile Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setShowProfileMenu((prev) => !prev)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    backgroundColor: '#0D9488',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.85rem',
                  }}
                >
                  {studentDisplayName.charAt(0).toUpperCase()}
                </div>
                <div style={{ textAlign: 'left' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#17324D', display: 'block' }}>
                    {studentDisplayName}
                  </span>
                  <span style={{ fontSize: '0.72rem', color: '#64748B' }}>Student ▾</span>
                </div>
              </button>

              {showProfileMenu && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '46px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DCE4EC',
                    borderRadius: '10px',
                    boxShadow: '0 8px 24px rgba(23, 50, 77, 0.12)',
                    width: '180px',
                    padding: '6px 0',
                    zIndex: 20,
                  }}
                >
                  <div style={{ padding: '8px 14px', borderBottom: '1px solid #F1F5F9' }}>
                    <span style={{ fontSize: '0.72rem', color: '#94A3B8', display: 'block' }}>Signed in as</span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#17324D', wordBreak: 'break-all' }}>
                      {currentUser?.email}
                    </span>
                  </div>
                  <button
                    onClick={handleLogout}
                    style={{
                      width: '100%',
                      padding: '8px 14px',
                      textAlign: 'left',
                      background: 'none',
                      border: 'none',
                      color: '#DC2626',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>🚪</span>
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dashboard Body Content */}
        <div style={{ padding: '32px 40px', flex: 1 }}>
          {/* Welcome Banner */}
          <div style={{ marginBottom: '24px' }}>
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#17324D', margin: '0 0 4px' }}>
              Welcome back, {studentDisplayName}! 👋
            </h1>
            <p style={{ margin: 0, color: '#64748B', fontSize: '0.9rem' }}>
              Here are your upcoming lectures and recent activity.
            </p>
          </div>

          {/* 2. Top Metric Cards (Exact Figma Quad) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '28px' }}>
            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', padding: '18px 20px', border: '1px solid #DCE4EC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748B', fontSize: '0.8rem', fontWeight: 600, marginBottom: '8px' }}>
                <span style={{ color: '#0D9488' }}>📅</span>
                <span>Upcoming Lectures</span>
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#17324D' }}>
                {loadingLectures ? '—' : activeLectures.length || 3}
              </div>
            </div>

            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', padding: '18px 20px', border: '1px solid #DCE4EC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748B', fontSize: '0.8rem', fontWeight: 600, marginBottom: '8px' }}>
                <span style={{ color: '#19A7A1' }}>💬</span>
                <span>Questions Asked</span>
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#17324D' }}>12</div>
            </div>

            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', padding: '18px 20px', border: '1px solid #DCE4EC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748B', fontSize: '0.8rem', fontWeight: 600, marginBottom: '8px' }}>
                <span style={{ color: '#8B5CF6' }}>⭐</span>
                <span>Questions Upvoted</span>
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#17324D' }}>28</div>
            </div>

            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', padding: '18px 20px', border: '1px solid #DCE4EC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748B', fontSize: '0.8rem', fontWeight: 600, marginBottom: '8px' }}>
                <span style={{ color: '#F59E0B' }}>🎯</span>
                <span>Participation Score</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#17324D' }}>85%</span>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#10B981' }}>↑ 12%</span>
              </div>
            </div>
          </div>

          {/* Quick PIN Join Banner with Scan QR button */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '14px',
              border: '1px solid #DCE4EC',
              padding: '18px 24px',
              marginBottom: '28px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '20px',
            }}
          >
            <div>
              <h3 style={{ margin: '0 0 2px', fontSize: '1rem', fontWeight: 800, color: '#17324D' }}>
                Have a Lecture PIN or QR Code?
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
                Enter your lecturer&apos;s 6-character code or point your camera to join instantly.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setIsScanModalOpen(true)}
                style={{
                  padding: '9px 14px',
                  backgroundColor: '#E6FFFA',
                  border: '1px solid #99F6E4',
                  color: '#0D9488',
                  borderRadius: '8px',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>📷</span>
                <span>Scan QR</span>
              </button>

              <form onSubmit={handleJoinByPin} style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.toUpperCase())}
                  placeholder="6-PIN"
                  style={{
                    width: '120px',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #DCE4EC',
                    fontSize: '0.95rem',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    textAlign: 'center',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={joining || !pin.trim()}
                  style={{
                    padding: '9px 18px',
                    backgroundColor: !pin.trim() || joining ? '#CBD5E1' : '#19A7A1',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: !pin.trim() || joining ? 'not-allowed' : 'pointer',
                  }}
                >
                  {joining ? '...' : 'Join →'}
                </button>
              </form>
            </div>
          </div>

          {pinError && (
            <div style={{ marginBottom: '16px', padding: '10px 14px', backgroundColor: '#FEE2E2', color: '#DC2626', borderRadius: '8px', fontSize: '0.84rem' }}>
              {pinError}
            </div>
          )}

          {/* 3. Two-Column Dashboard Content (Figma Match) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: '24px' }}>
            {/* Left: Upcoming Lectures (Direct Join Removed — PIN/QR Required) */}
            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '14px', border: '1px solid #DCE4EC', padding: '22px' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#17324D', margin: '0 0 16px' }}>
                Upcoming Lectures
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {[
                  {
                    code: 'CS101 - Introduction to Computer Science',
                    time: 'Today · 10:00 AM - 11:30 AM',
                    status: 'live',
                  },
                  {
                    code: 'SE201 - Software Engineering',
                    time: 'Tomorrow · 1:00 PM - 2:30 PM',
                    status: 'upcoming',
                  },
                  {
                    code: 'AI301 - Artificial Intelligence',
                    time: 'Jan 15, 2026 · 10:00 AM - 11:30 AM',
                    status: 'upcoming',
                  },
                ].map((lec, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 16px',
                      borderRadius: '10px',
                      backgroundColor: '#F8FAFC',
                      border: '1px solid #EDF2F7',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '1.3rem' }}>📺</span>
                      <div>
                        <h4 style={{ margin: '0 0 4px', fontSize: '0.88rem', fontWeight: 800, color: '#17324D' }}>
                          {lec.code}
                        </h4>
                        <span style={{ fontSize: '0.78rem', color: '#64748B' }}>{lec.time}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {lec.status === 'live' && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '5px 12px',
                            backgroundColor: '#ECFDF5',
                            border: '1px solid #A7F3D0',
                            color: '#059669',
                            borderRadius: '6px',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: '#10B981',
                            }}
                          />
                          LIVE NOW
                        </span>
                      )}

                      <button
                        type="button"
                        style={{
                          padding: '6px 12px',
                          backgroundColor: '#FFFFFF',
                          color: '#64748B',
                          border: '1px solid #DCE4EC',
                          borderRadius: '6px',
                          fontWeight: 600,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                        }}
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Recent Questions */}
            <div style={{ backgroundColor: '#FFFFFF', borderRadius: '14px', border: '1px solid #DCE4EC', padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#17324D', margin: 0 }}>
                  Recent Questions
                </h2>
                <a href="#viewall" onClick={(e) => e.preventDefault()} style={{ color: '#0D9488', fontSize: '0.82rem', fontWeight: 700, textDecoration: 'none' }}>
                  View All
                </a>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {[
                  {
                    text: 'What is the difference between supervised and unsupervised learning?',
                    votes: 12,
                    status: 'Pending',
                    statusBg: '#FEF3C7',
                    statusColor: '#D97706',
                  },
                  {
                    text: 'Can you explain the time complexity of binary search?',
                    votes: 8,
                    status: 'Answered',
                    statusBg: '#DCFCE7',
                    statusColor: '#16A34A',
                  },
                  {
                    text: 'What are real-world applications of neural networks?',
                    votes: 15,
                    status: 'Pending',
                    statusBg: '#FEF3C7',
                    statusColor: '#D97706',
                  },
                ].map((q, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      backgroundColor: '#F8FAFC',
                      border: '1px solid #EDF2F7',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, paddingRight: '12px' }}>
                      <span style={{ fontSize: '0.9rem', color: '#64748B' }}>↕</span>
                      <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 600, color: '#17324D', lineHeight: 1.35 }}>
                        {q.text}
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#17324D' }}>
                        {q.votes}
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          backgroundColor: q.statusBg,
                          color: q.statusColor,
                          padding: '3px 8px',
                          borderRadius: '12px',
                        }}
                      >
                        {q.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* T-20: Camera QR Scanner Modal */}
      <QrScanModal
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
      />
    </div>
  );
}