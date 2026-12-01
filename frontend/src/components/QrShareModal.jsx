import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function QrShareModal({ isOpen, onClose, lectureId, sessionCode, lectureTitle }) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const joinUrl = `${window.location.origin}/lecture/${lectureId}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '18px',
          border: '1px solid #DCE4EC',
          boxShadow: '0 20px 48px rgba(23, 50, 77, 0.22)',
          width: '100%',
          maxWidth: '400px',
          padding: '28px',
          textAlign: 'center',
          fontFamily: "'Inter', sans-serif",
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0D9488', backgroundColor: '#E6FFFA', padding: '4px 10px', borderRadius: '12px' }}>
            LIVE SESSION QR
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '1.25rem',
              color: '#64748B',
              cursor: 'pointer',
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        <h3 style={{ margin: '0 0 6px', fontSize: '1.2rem', fontWeight: 800, color: '#17324D' }}>
          {lectureTitle || 'Join Lecture'}
        </h3>
        <p style={{ margin: '0 0 20px', fontSize: '0.84rem', color: '#64748B' }}>
          Students can scan this QR code with their camera to join immediately.
        </p>

        {/* QR Code Frame */}
        <div
          style={{
            display: 'inline-flex',
            padding: '18px',
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            border: '2px solid #E2E8F0',
            marginBottom: '18px',
          }}
        >
          <QRCodeSVG
            value={joinUrl}
            size={200}
            bgColor="#FFFFFF"
            fgColor="#17324D"
            level="M"
          />
        </div>

        {/* Session PIN Display */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '10px 14px',
            marginBottom: '16px',
          }}
        >
          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94A3B8', display: 'block' }}>
            OR ENTER 6-CHARACTER PIN
          </span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '1.35rem', fontWeight: 800, letterSpacing: '0.16em', color: '#17324D' }}>
            {sessionCode || '------'}
          </span>
        </div>

        {/* Copy Link Action */}
        <button
          type="button"
          onClick={handleCopyLink}
          style={{
            width: '100%',
            padding: '11px 16px',
            backgroundColor: copied ? '#0D9488' : '#17324D',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: '10px',
            fontWeight: 700,
            fontSize: '0.88rem',
            cursor: 'pointer',
          }}
        >
          {copied ? 'Join Link Copied! ✓' : 'Copy Direct Join Link'}
        </button>
      </div>
    </div>
  );
}
