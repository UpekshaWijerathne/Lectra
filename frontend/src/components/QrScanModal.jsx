import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function QrScanModal({ isOpen, onClose }) {
  const videoRef = useRef(null);
  const navigate = useNavigate();
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    let stream = null;
    let animationFrameId = null;
    let active = true;

    const startScanner = async () => {
      setError(null);

      if (!('BarcodeDetector' in window)) {
        setError('Camera QR scanning is not supported in this browser. Please enter the 6-character PIN manually.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });

        if (videoRef.current && active) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });

        const scanFrame = async () => {
          if (!active || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const rawValue = barcodes[0].rawValue;
              // Extract /lecture/:id from scanned URL or raw ID
              const match = rawValue.match(/\/lecture\/([a-zA-Z0-9_-]+)/);
              const targetPath = match ? `/lecture/${match[1]}` : null;

              if (targetPath) {
                onClose();
                navigate(targetPath);
                return;
              }
            }
          } catch {
            // Ignore single-frame detection errors
          }
          animationFrameId = requestAnimationFrame(scanFrame);
        };

        animationFrameId = requestAnimationFrame(scanFrame);
      } catch (err) {
        console.error('Camera access error:', err);
        setError('Unable to access camera. Please allow camera permissions or enter the PIN manually.');
      }
    };

    startScanner();

    return () => {
      active = false;
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isOpen, navigate, onClose]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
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
          boxShadow: '0 20px 48px rgba(23, 50, 77, 0.25)',
          width: '100%',
          maxWidth: '420px',
          padding: '24px',
          textAlign: 'center',
          fontFamily: "'Inter', sans-serif",
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#17324D' }}>
            Scan Lecture QR Code
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: '1.2rem', color: '#64748B', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>

        {error ? (
          <div style={{ backgroundColor: '#FEE2E2', color: '#B91C1C', padding: '14px', borderRadius: '10px', fontSize: '0.84rem', fontWeight: 600 }}>
            {error}
          </div>
        ) : (
          <div style={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', backgroundColor: '#0F172A', aspectRatio: '4 / 3' }}>
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div
              style={{
                position: 'absolute',
                inset: '18%',
                border: '2.5px solid #19A7A1',
                borderRadius: '12px',
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.35)',
                pointerEvents: 'none',
              }}
            />
          </div>
        )}

        <p style={{ margin: '14px 0 0', fontSize: '0.8rem', color: '#64748B' }}>
          Point your camera at the lecturer&apos;s screen to join automatically.
        </p>
      </div>
    </div>
  );
}
