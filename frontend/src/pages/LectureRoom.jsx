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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Header and slide navigation state
  const [currentSlide, setCurrentSlide] = useState(3);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  // Only students who joined the lecture can ask questions (firestore.rules)
  const isLecturer = role === 'lecturer' || role === 'admin';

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

  // --------------------------------------------------------------------------
  // Question Submission UI and Firestore Write (T-15)
  // --------------------------------------------------------------------------
  const handleQuestionSubmit = async (e) => {
    if (e) e.preventDefault();

    const trimmedText = questionText.trim();
    if (!trimmedText) {
      setSubmitError('Please enter your question before submitting.');
      return;
    }

    if (!lecture || isSubmitting) return;

    if (lecture.status === 'ended') {
      setSubmitError('This lecture has ended, so new questions are closed.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      // Writes questions/{id} and the private questionAuthors/{id} in one batch,
      // with exactly the fields firestore.rules requires.
      await submitQuestion({
        lectureId: lecture.id,
        authorId: currentUser.uid,
        text: trimmedText,
        isAnonymous: false, // the anonymous option arrives with T-18
      });

      // Reset input & provide feedback
      setQuestionText('');
      setSubmitSuccess(true);
      setTimeout(() => setSubmitSuccess(false), 2500);
    } catch (err) {
      console.error('Error submitting question:', err);
      setSubmitError(friendlyQuestionError(err, 'submit'));
    } finally {
      setSubmitting(false);
    }
  };

  // Keyboard shortcut: Enter to submit, Shift+Enter for new line
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleQuestionSubmit(e);
    }
  };

  // Loading State
  if (loadingLecture) {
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
          <Link to={exitPath} style={{ display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#17324D',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#17324D', letterSpacing: '-0.02em' }}>Lectra</span>
          </Link>

          <span style={{ color: '#CBD5E1', fontSize: '1.2rem' }}>|</span>

          {/* Current Lecture Title & Live Badge */}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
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

      {/* Main Workspace */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {/* Presentation Slide View (Left) */}
        <div style={{ flex: 1, display: 'flex', padding: '20px', gap: '16px', minWidth: 0, overflowY: 'auto' }}>
          {/* Thumbnails rail */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '52px', flexShrink: 0 }}>
            {[1, 2, 3, 4, 5].map((n) => (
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

          {/* Presentation Slide */}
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
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#0D9488', letterSpacing: '0.05em', marginBottom: '8px' }}>
              MODULE 4 • ALGORITHMS & DATA STRUCTURES
            </span>
            <h2 style={{ fontSize: '1.9rem', fontWeight: 800, color: '#17324D', margin: '0 0 24px' }}>
              Sorting Algorithms
            </h2>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.96rem' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#19A7A1' }} />
                What is sorting?
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#19A7A1' }} />
                Types of sorting algorithms (Comparison vs Non-comparison)
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#19A7A1' }} />
                Time & Space complexity analysis (Best, Average, Worst)
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#19A7A1' }} />
                Real-world applications & cache-friendly implementations
              </li>
            </ul>
          </div>
        </div>

        {/* ------------------------------------------------------------------ */}
        {/* Right Sidebar: Question Feed & Submission UI Composer        */}
        {/* ------------------------------------------------------------------ */}
        <aside
          style={{
            flex: '0 0 35%',
            minWidth: '380px',
            backgroundColor: '#FFFFFF',
            borderLeft: '1px solid #DCE4EC',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid #DCE4EC',
              backgroundColor: '#F8FAFC',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              flexShrink: 0,
            }}
          >
            <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: '#17324D' }}>
              Live Questions
            </h3>
            <span
              style={{
                backgroundColor: '#E2E8F0',
                color: '#475569',
                fontSize: '0.74rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '10px',
              }}
            >
              {questions.length} total
            </span>
          </div>

          {/* Real-time Questions Feed */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >

            {questionsError && (
              <div
                style={{
                  backgroundColor: '#FEE2E2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: '0.76rem',
                  padding: '6px 10px',
                  borderRadius: '6px',
                }}
              >
                {questionsError}
              </div>
            )}

            {questions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 16px', color: '#94A3B8' }}>
                <div style={{ fontSize: '2rem', marginBottom: '8px' }}>💬</div>
                <h4 style={{ margin: '0 0 6px', color: '#17324D', fontSize: '0.95rem', fontWeight: 800 }}>No questions asked yet</h4>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
                  Be the first to ask! Toggle <b>Anonymous Mode</b> below if you prefer to hide your name.
                </p>
              </div>
            ) : (
              questions.map((q) => (
                <div
                  key={q.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    padding: '14px',
                    boxShadow: '0 2px 4px rgba(23, 50, 77, 0.02)',
                  }}
                >
                  <p style={{ margin: '0 0 8px', fontSize: '0.86rem', fontWeight: 600, color: '#17324D', lineHeight: 1.42, wordBreak: 'break-word' }}>
                    {q.text}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.74rem', color: '#94A3B8' }}>
                    <span style={{ fontWeight: 600, color: '#0369A1' }}>{q.authorName || 'Student'}</span>
                    <span>{q.status === 'answered' ? '✓ Answered' : 'Pending'}</span>
                  </div>
                );
              })
            )}
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Question Submission Composer Component                       */}
          {/* ---------------------------------------------------------------- */}
          {!isLecturer && (
          <div
            style={{
              padding: '16px',
              borderTop: '1px solid #DCE4EC',
              backgroundColor: '#FFFFFF',
              boxShadow: '0 -3px 12px rgba(23, 50, 77, 0.03)',
            }}
          >
            {/* Feedback Banners */}
            {submitError && (
              <div
                style={{
                  backgroundColor: '#FEE2E2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: '0.76rem',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  marginBottom: '8px',
                }}
              >
                {submitError}
              </div>
            )}
            {error && (
              <div style={{ marginBottom: '8px', padding: '6px 12px', backgroundColor: '#FEE2E2', color: '#B91C1C', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600 }}>
                {error}
              </div>
            )}

            {/* Submission Form */}
            <form onSubmit={handleQuestionSubmit}>
              <div style={{ position: 'relative' }}>
                <textarea
                  rows={2}
                  value={questionText}
                  onChange={(e) => {
                    setQuestionText(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask a question in this lecture..."
                  style={{
                    width: '100%',
                    padding: '10px 48px 10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #DCE4EC',
                    backgroundColor: '#FFFFFF',
                    fontSize: '0.86rem',
                    color: '#17324D',
                    outline: 'none',
                    boxSizing: 'border-box',
                    resize: 'none',
                    fontFamily: 'inherit',
                    lineHeight: 1.4,
                  }}
                />

                {/* Submit Action Button */}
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

              {/* Form Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: '8px',
                  fontSize: '0.72rem',
                  color: '#94A3B8',
                }}
              >
                <span>Press <strong>Enter ↵</strong> to submit</span>
                <span><strong>Shift + Enter</strong> for new line</span>
              </div>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
