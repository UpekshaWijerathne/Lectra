import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  collection,
  doc,
  onSnapshot,
  addDoc,
  serverTimestamp,
  updateDoc,
  increment,
  query,
  orderBy,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';

export default function LectureRoom() {
  const { lectureId } = useParams();
  const { currentUser, role, logout } = useAuth();
  const navigate = useNavigate();

  // Lecture & Realtime State
  const [lecture, setLecture] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Question Submission State (T-15 & T-18)
  const [questionText, setQuestionText] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false); // T-18
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Tabs & Sorting (T-19: Popular vs Newest)
  const [activeTab, setActiveTab] = useState('qa'); // 'qa' | 'polls' | 'quiz'
  const [sortBy, setSortBy] = useState('popular'); // T-19: 'popular' | 'newest'
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  // Slide viewer state
  const [currentSlide, setCurrentSlide] = useState(3);

  // Auto-eject if unauthenticated
  useEffect(() => {
    if (!currentUser) {
      navigate('/login', { replace: true });
    }
  }, [currentUser, navigate]);

  // 1. Listen to Lecture Metadata
  useEffect(() => {
    if (!lectureId) return;

    const lectureRef = doc(db, 'lectures', lectureId);
    const unsubscribe = onSnapshot(
      lectureRef,
      (docSnap) => {
        if (docSnap.exists()) {
          setLecture({ id: docSnap.id, ...docSnap.data() });
        } else {
          setError('Lecture session not found or has been removed.');
        }
        setLoading(false);
      },
      (err) => {
        console.error('Error fetching lecture details:', err);
        setError('Failed to connect to lecture room.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [lectureId]);

  // 2. Real-time Listener for Questions Subcollection
  useEffect(() => {
    if (!lectureId) return;

    const questionsRef = collection(db, 'lectures', lectureId, 'questions');
    const q = query(questionsRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetched = [];
        snapshot.forEach((docSnap) => {
          fetched.push({ id: docSnap.id, ...docSnap.data() });
        });
        setQuestions(fetched);
      },
      (err) => {
        console.error('Error listening to questions:', err);
      }
    );

    return () => unsubscribe();
  }, [lectureId]);

  // 3. T-19: Optimized Sorting via useMemo with Stable Timestamp Tie-Breaker
  const sortedQuestions = useMemo(() => {
    const list = [...questions];

    const getTimestamp = (q) => {
      if (!q?.createdAt) return 0;
      if (typeof q.createdAt.toMillis === 'function') return q.createdAt.toMillis();
      if (q.createdAt.seconds) return q.createdAt.seconds * 1000;
      if (q.createdAt instanceof Date) return q.createdAt.getTime();
      return 0;
    };

    if (sortBy === 'popular') {
      return list.sort((a, b) => {
        const voteDiff = (b.upvotes || 0) - (a.upvotes || 0);
        if (voteDiff !== 0) return voteDiff;
        // Tie-breaker: newest question first among identical upvote counts
        return getTimestamp(b) - getTimestamp(a);
      });
    }

    // 'newest' sort
    return list.sort((a, b) => getTimestamp(b) - getTimestamp(a));
  }, [questions, sortBy]);

  // 4. Submit Question (T-15 & T-18)
  const handleSubmitQuestion = async (e) => {
    e.preventDefault();
    if (!questionText.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const questionsRef = collection(db, 'lectures', lectureId, 'questions');

      const authorDisplayName = isAnonymous
        ? 'Anonymous Student'
        : currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Student';

      await addDoc(questionsRef, {
        text: questionText.trim(),
        isAnonymous: Boolean(isAnonymous),
        authorName: authorDisplayName,
        authorUid: currentUser.uid,
        authorRole: role || 'student',
        upvotes: 0,
        answered: false,
        createdAt: serverTimestamp(),
      });

      // Increment aggregate question count on parent lecture
      const lectureRef = doc(db, 'lectures', lectureId);
      await updateDoc(lectureRef, {
        questionCount: increment(1),
      }).catch(() => {});

      setQuestionText('');
      setSubmitSuccess(true);
      setTimeout(() => setSubmitSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to post question:', err);
      setError('Could not submit question. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Upvote Handler
  const handleUpvote = async (qId, currentVotes, e) => {
    e.stopPropagation();
    try {
      const qRef = doc(db, 'lectures', lectureId, 'questions', qId);
      await updateDoc(qRef, {
        upvotes: (currentVotes || 0) + 1,
      });
    } catch (err) {
      console.error('Error upvoting:', err);
    }
  };

  // Safe Logout
  const handleLogout = async () => {
    try {
      setShowProfileMenu(false);
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      navigate('/login', { replace: true });
    }
  };

  const lectureTitle = lecture?.topic || lecture?.title || 'CS101 - Introduction to Computer Science';
  const lectureCourseCode = lecture?.subject || lecture?.courseCode || 'CS101';
  const sessionPin = lecture?.sessionCode || '482910';

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F7FA', fontFamily: "'Inter', sans-serif" }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: '38px', height: '38px', border: '3px solid #DCE4EC', borderTopColor: '#19A7A1', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 14px' }} />
          <p style={{ color: '#17324D', fontWeight: 700, fontSize: '0.95rem' }}>Joining interactive lecture room...</p>
        </div>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', backgroundColor: '#F4F7FA', fontFamily: "'Inter', sans-serif", color: '#243447', overflow: 'hidden' }}>
      
      {/* 1. Global Navigation Bar */}
      <header
        style={{
          height: '64px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #DCE4EC',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 24px',
          flexShrink: 0,
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <Link to={role === 'lecturer' ? '/lecturer' : '/student'} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#17324D', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#17324D', letterSpacing: '-0.02em' }}>Lectra</span>
          </Link>

          <span style={{ color: '#CBD5E1', fontSize: '1.2rem' }}>|</span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '0.92rem', fontWeight: 700, color: '#17324D' }}>
              {lectureCourseCode} — {lectureTitle}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#FEE2E2', color: '#DC2626', fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '12px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#EF4444' }} />
              LIVE
            </span>
          </div>
        </div>

        {/* Status Indicators & Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', color: '#64748B', fontWeight: 600 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>{lecture?.studentCount || 120} students</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#F1F5F9', padding: '4px 10px', borderRadius: '6px' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>PIN</span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 800, color: '#17324D', fontSize: '0.88rem' }}>{sessionPin}</span>
          </div>

          <Link
            to={role === 'lecturer' ? '/lecturer' : '/student'}
            style={{
              padding: '7px 14px',
              backgroundColor: '#FEE2E2',
              border: '1px solid #FECACA',
              color: '#DC2626',
              borderRadius: '8px',
              fontSize: '0.82rem',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Leave Room
          </Link>

          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowProfileMenu((prev) => !prev)}
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                backgroundColor: '#17324D',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.82rem',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {(currentUser?.displayName || currentUser?.email || 'U').charAt(0).toUpperCase()}
            </button>

            {showProfileMenu && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '44px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #DCE4EC',
                  borderRadius: '10px',
                  boxShadow: '0 8px 24px rgba(23, 50, 77, 0.12)',
                  width: '180px',
                  padding: '6px 0',
                  zIndex: 40,
                }}
              >
                <div style={{ padding: '8px 14px', borderBottom: '1px solid #F1F5F9' }}>
                  <span style={{ fontSize: '0.72rem', color: '#94A3B8', display: 'block' }}>Signed in as</span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#17324D', wordBreak: 'break-all' }}>{currentUser?.email}</span>
                </div>
                <button
                  type="button"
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

      {/* 2. Main Classroom Layout */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        
        {/* Left Side: Presentation View */}
        <section
          style={{
            flex: '1 1 65%',
            display: 'flex',
            backgroundColor: '#F8FAFC',
            padding: '24px',
            gap: '16px',
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '56px', flexShrink: 0 }}>
            {[1, 2, 3, 4, 5].map((num) => (
              <button
                key={num}
                onClick={() => setCurrentSlide(num)}
                style={{
                  height: '46px',
                  borderRadius: '8px',
                  border: currentSlide === num ? '2px solid #19A7A1' : '1px solid #DCE4EC',
                  backgroundColor: currentSlide === num ? '#FFFFFF' : '#F1F5F9',
                  color: currentSlide === num ? '#17324D' : '#64748B',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  boxShadow: currentSlide === num ? '0 2px 8px rgba(25, 167, 161, 0.2)' : 'none',
                }}
              >
                {num}
              </button>
            ))}
          </div>

          <div
            style={{
              flex: 1,
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #DCE4EC',
              boxShadow: '0 8px 24px rgba(23, 50, 77, 0.05)',
              padding: '40px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#19A7A1', letterSpacing: '0.06em' }}>
                MODULE 4 • ALGORITHMS & DATA STRUCTURES
              </span>
              <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#17324D', margin: '10px 0 20px', letterSpacing: '-0.02em' }}>
                Sorting Algorithms
              </h2>

              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 28px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {[
                  'What is sorting and why is stability critical in database queries?',
                  'Comparison vs Non-comparison algorithms (Quicksort vs Radix Sort)',
                  'Time & Space complexity analysis (Best, Average, Worst case)',
                  'Cache-friendly memory patterns and in-place partitioning mechanics',
                ].map((item, idx) => (
                  <li key={idx} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.94rem', color: '#334155' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#19A7A1', flexShrink: 0 }} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '20px',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '16px', height: '90px' }}>
                {[
                  { label: 'O(1)', height: '22px', color: '#10B981' },
                  { label: 'O(log n)', height: '36px', color: '#0EA5E9' },
                  { label: 'O(n)', height: '54px', color: '#24688E' },
                  { label: 'O(n log n)', height: '70px', color: '#17324D' },
                  { label: 'O(n²)', height: '86px', color: '#EF4444' },
                ].map((bar, bIdx) => (
                  <div key={bIdx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: '28px', height: bar.height, backgroundColor: bar.color, borderRadius: '4px' }} />
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>{bar.label}</span>
                  </div>
                ))}
              </div>

              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94A3B8', display: 'block' }}>COMPLEXITY BENCHMARK</span>
                <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#17324D' }}>Comparative Graph</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Side: Interactive Q&A Feed (T-15, T-18, T-19) */}
        <aside
          style={{
            flex: '0 0 35%',
            minWidth: '380px',
            backgroundColor: '#FFFFFF',
            borderLeft: '1px solid #DCE4EC',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
          }}
        >
          {/* Header Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid #DCE4EC', padding: '0 16px', flexShrink: 0 }}>
            <button
              onClick={() => setActiveTab('qa')}
              style={{
                padding: '14px 16px',
                border: 'none',
                background: 'none',
                fontSize: '0.88rem',
                fontWeight: 800,
                color: activeTab === 'qa' ? '#17324D' : '#64748B',
                borderBottom: activeTab === 'qa' ? '2.5px solid #19A7A1' : '2.5px solid transparent',
                cursor: 'pointer',
              }}
            >
              Live Q&A ({questions.length})
            </button>

            <button
              onClick={() => setActiveTab('polls')}
              style={{
                padding: '14px 16px',
                border: 'none',
                background: 'none',
                fontSize: '0.88rem',
                fontWeight: 700,
                color: activeTab === 'polls' ? '#17324D' : '#64748B',
                borderBottom: activeTab === 'polls' ? '2.5px solid #19A7A1' : '2.5px solid transparent',
                cursor: 'pointer',
              }}
            >
              Polls (1)
            </button>

            <button
              onClick={() => setActiveTab('quiz')}
              style={{
                padding: '14px 16px',
                border: 'none',
                background: 'none',
                fontSize: '0.88rem',
                fontWeight: 700,
                color: activeTab === 'quiz' ? '#17324D' : '#64748B',
                borderBottom: activeTab === 'quiz' ? '2.5px solid #19A7A1' : '2.5px solid transparent',
                cursor: 'pointer',
              }}
            >
              Quiz (0)
            </button>
          </div>

          {/* 🌟 T-19: Subheader with Tactile Sort Toggle Pills */}
          <div
            style={{
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748B', letterSpacing: '0.04em' }}>
                STREAM
              </span>
              <span style={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 600 }}>
                ({sortedQuestions.length})
              </span>
            </div>

            {/* T-19: Tactile Segmented Sort Control */}
            <div
              style={{
                display: 'inline-flex',
                backgroundColor: '#EDF2F7',
                padding: '3px',
                borderRadius: '8px',
                border: '1px solid #DCE4EC',
                gap: '2px',
              }}
            >
              {/* Popular Sort Button */}
              <button
                type="button"
                onClick={() => setSortBy('popular')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: sortBy === 'popular' ? '#17324D' : 'transparent',
                  color: sortBy === 'popular' ? '#FFFFFF' : '#64748B',
                  boxShadow: sortBy === 'popular' ? '0 2px 6px rgba(23, 50, 77, 0.15)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <span>🔥</span>
                <span>Popular</span>
              </button>

              {/* Newest Sort Button */}
              <button
                type="button"
                onClick={() => setSortBy('newest')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: sortBy === 'newest' ? '#17324D' : 'transparent',
                  color: sortBy === 'newest' ? '#FFFFFF' : '#64748B',
                  boxShadow: sortBy === 'newest' ? '0 2px 6px rgba(23, 50, 77, 0.15)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <span>⏱️</span>
                <span>Newest</span>
              </button>
            </div>
          </div>

          {/* Questions Scrollable Stream */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {sortedQuestions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 16px', color: '#94A3B8' }}>
                <div style={{ fontSize: '2rem', marginBottom: '8px' }}>💬</div>
                <h4 style={{ margin: '0 0 6px', color: '#17324D', fontSize: '0.95rem', fontWeight: 800 }}>No questions asked yet</h4>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
                  Be the first to ask! Toggle <b>Anonymous Mode</b> below if you prefer to hide your name.
                </p>
              </div>
            ) : (
              sortedQuestions.map((qItem) => {
                const isAnon = qItem.isAnonymous;
                return (
                  <div
                    key={qItem.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '12px',
                      padding: '14px',
                      display: 'flex',
                      gap: '12px',
                      boxShadow: '0 2px 8px rgba(23, 50, 77, 0.03)',
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    {/* Upvote Pill Button */}
                    <button
                      type="button"
                      onClick={(e) => handleUpvote(qItem.id, qItem.upvotes, e)}
                      style={{
                        width: '42px',
                        height: '56px',
                        backgroundColor: '#F1F5F9',
                        border: '1px solid #E2E8F0',
                        borderRadius: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                        gap: '2px',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#E0F2FE')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#F1F5F9')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0369A1" strokeWidth="2.5">
                        <path d="m18 15-6-6-6 6" />
                      </svg>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#17324D' }}>
                        {qItem.upvotes || 0}
                      </span>
                    </button>

                    {/* Question Content */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 600, color: '#17324D', lineHeight: 1.45 }}>
                        {qItem.text}
                      </p>

                      {/* Meta Information with T-18 Anonymous Indicator */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {isAnon ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#F1F5F9',
                                color: '#475569',
                                padding: '2px 8px',
                                borderRadius: '12px',
                                fontWeight: 700,
                                fontSize: '0.72rem',
                              }}
                            >
                              <span>🎭</span>
                              <span>Anonymous</span>
                            </span>
                          ) : (
                            <span style={{ fontWeight: 700, color: '#24688E' }}>
                              {qItem.authorName || 'Student'}
                            </span>
                          )}

                          <span style={{ color: '#CBD5E1' }}>•</span>
                          <span style={{ color: '#94A3B8' }}>Just now</span>
                        </div>

                        {qItem.answered && (
                          <span style={{ color: '#0D9488', backgroundColor: '#E6FFFA', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, fontSize: '0.7rem' }}>
                            Answered ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Interactive Ask Box (T-15, T-18) */}
          <div
            style={{
              padding: '16px',
              borderTop: '1px solid #DCE4EC',
              backgroundColor: '#FFFFFF',
              boxShadow: '0 -4px 16px rgba(23, 50, 77, 0.04)',
              flexShrink: 0,
            }}
          >
            {submitSuccess && (
              <div style={{ marginBottom: '8px', padding: '6px 12px', backgroundColor: '#ECFDF5', color: '#065F46', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700 }}>
                Question submitted to the lecture stream! ✓
              </div>
            )}
            {error && (
              <div style={{ marginBottom: '8px', padding: '6px 12px', backgroundColor: '#FEE2E2', color: '#B91C1C', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600 }}>
                {error}
              </div>
            )}

            <form onSubmit={handleSubmitQuestion}>
              <textarea
                rows="2"
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={
                  isAnonymous
                    ? 'Ask anonymously (your identity will be concealed)...'
                    : 'Ask a question during this lecture...'
                }
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1.5px solid #DCE4EC',
                  fontSize: '0.86rem',
                  color: '#17324D',
                  outline: 'none',
                  resize: 'none',
                  fontFamily: 'inherit',
                  backgroundColor: isAnonymous ? '#F8FAFC' : '#FFFFFF',
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                {/* T-18 Anonymous Mode Toggle */}
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    backgroundColor: isAnonymous ? '#F1F5F9' : 'transparent',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    style={{
                      cursor: 'pointer',
                      accentColor: '#17324D',
                      width: '15px',
                      height: '15px',
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ fontSize: '0.84rem' }}>{isAnonymous ? '🎭' : '👤'}</span>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: isAnonymous ? '#17324D' : '#64748B',
                      }}
                    >
                      Ask Anonymously
                    </span>
                  </div>
                </label>

                {/* Submit Action */}
                <button
                  type="submit"
                  disabled={submitting || !questionText.trim()}
                  style={{
                    padding: '8px 18px',
                    backgroundColor: !questionText.trim() || submitting ? '#CBD5E1' : '#19A7A1',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: !questionText.trim() || submitting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: !questionText.trim() || submitting ? 'none' : '0 2px 8px rgba(25, 167, 161, 0.25)',
                  }}
                >
                  <span>{submitting ? 'Posting...' : 'Ask Question'}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </div>

              {isAnonymous && (
                <div style={{ marginTop: '6px', fontSize: '0.7rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>🔒</span>
                  <span>Your name and student email will not be shown to lecturers or peers.</span>
                </div>
              )}
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
