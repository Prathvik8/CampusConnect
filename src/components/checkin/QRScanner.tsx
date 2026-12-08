'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { Button } from '@/components/ui/button';
import { Camera, CameraOff, CheckCircle2, XCircle, AlertCircle, RefreshCw } from 'lucide-react';
import { processTicketCheckinAction, CheckinResult } from '@/lib/actions/checkin';

interface QRScannerProps {
  eventId: string;
}

export function QRScanner({ eventId }: QRScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [lastResult, setLastResult] = useState<CheckinResult | null>(null);
  const [manualToken, setManualToken] = useState('');

  const [stream, setStream] = useState<MediaStream | null>(null);
  const isScanningRef = useRef(false);
  const processingRef = useRef(false);

  useEffect(() => {
    isScanningRef.current = isScanning;
  }, [isScanning]);

  useEffect(() => {
    processingRef.current = processing;
  }, [processing]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    let isCancelled = false;

    video.play().catch((err: any) => {
      // AbortError is normal when stream is reassigned or unmounted rapidly in React dev mode
      if (err.name !== 'AbortError' && !isCancelled) {
        console.warn('Video play error:', err);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [stream]);

  const stopScanner = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStream(null);
    setIsScanning(false);
  }, []);

  const handleTicketScanned = useCallback(async (payload: string) => {
    if (processingRef.current) return;
    processingRef.current = true;
    setProcessing(true);
    try {
      // Call standard REST API route to avoid devtunnel / proxy Server Action CSRF header mismatch
      const res = await fetch('/api/check-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          eventId,
          rawTicketPayload: payload,
          gateName: 'Main Gate',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setLastResult(data);
      } else {
        // Fallback to Server Action if needed
        try {
          const actionRes = await processTicketCheckinAction(eventId, payload);
          setLastResult(actionRes);
        } catch {
          const errData = await res.json().catch(() => null);
          setLastResult({
            success: false,
            code: errData?.code || 'error',
            message: errData?.message || `Check-in failed with status ${res.status}`,
          });
        }
      }
    } catch (err: any) {
      // If fetch fails (e.g. offline), try Server Action directly
      try {
        const fallbackRes = await processTicketCheckinAction(eventId, payload);
        setLastResult(fallbackRes);
      } catch (actionErr: any) {
        setLastResult({
          success: false,
          code: 'error',
          message: actionErr?.message || err?.message || 'Check-in request failed.',
        });
      }
    } finally {
      setTimeout(() => {
        processingRef.current = false;
        setProcessing(false);
      }, 2000);
    }
  }, [eventId]);

  useEffect(() => {
    if (!isScanning) return;

    let cancelled = false;
    const scanFrame = () => {
      if (cancelled || !isScanningRef.current) return;

      if (videoRef.current && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
        const video = videoRef.current;
        const canvas = canvasRef.current || document.createElement('canvas');

        // Use efficient resolution for fast QR processing
        const scanWidth = Math.min(video.videoWidth, 640);
        const scanHeight = Math.floor((video.videoHeight / video.videoWidth) * scanWidth);

        canvas.width = scanWidth;
        canvas.height = scanHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, scanWidth, scanHeight);
          const imageData = ctx.getImageData(0, 0, scanWidth, scanHeight);

          // Attempt detection with inversion fallback
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'attemptBoth',
          });

          if (code && code.data && !processingRef.current) {
            handleTicketScanned(code.data);
          }
        }
      }

      if (isScanningRef.current && !cancelled) {
        animationFrameRef.current = requestAnimationFrame(scanFrame);
      }
    };

    animationFrameRef.current = requestAnimationFrame(scanFrame);
    return () => {
      cancelled = true;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isScanning, handleTicketScanned]);

  const startScanner = async () => {
    setPermissionError(null);
    setLastResult(null);

    // Check secure context
    if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost') {
      setPermissionError(
        'Browsers disable camera access on insecure origins. You must access the app on http://localhost:3000 or via HTTPS.'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setHasPermission(false);
      setPermissionError(
        'Your browser does not support mediaDevices.getUserMedia or blocked camera permissions in this context. Please ensure you are on http://localhost:3000.'
      );
      return;
    }

    let mediaStream: MediaStream | null = null;
    try {
      // 1. Try back camera with flexible constraints
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (firstErr: any) {
      console.warn('First getUserMedia attempt failed, falling back to basic video constraint:', firstErr);
      try {
        // 2. Simple fallback: standard webcam without extra constraints
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } catch (err: any) {
        console.error('All camera attempts failed:', err);
        setHasPermission(false);
        setIsScanning(false);

        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setPermissionError(
            'Camera access was denied by your browser. Please click the lock or camera icon on the left of your URL bar, switch Camera to "Allow", and click Start Camera Scanner again.'
          );
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setPermissionError('No camera found on this device. You can still use the "Upload QR Image" button or manual code entry below.');
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          setPermissionError('Camera is already in use by another application or tab (e.g. Zoom, Meet, Teams). Please close other apps and try again.');
        } else {
          setPermissionError(`Camera error: ${err?.name || 'Error'} - ${err?.message || 'Unable to open camera'}. You can upload a QR image or enter the code manually below.`);
        }
        return;
      }
    }

    if (mediaStream) {
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setHasPermission(true);
      setIsScanning(true);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'attemptBoth',
          });
          if (code && code.data) {
            handleTicketScanned(code.data);
          } else {
            setLastResult({
              success: false,
              code: 'invalid_qr',
              message: 'Could not find a valid QR code in the uploaded image. Please try another image or enter the code manually.',
            });
          }
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Clean up media tracks on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    handleTicketScanned(manualToken.trim());
    setManualToken('');
  };

  return (
    <div className="space-y-6">
      {/* Scanner Viewport */}
      <div className="relative bg-[#191B20] rounded-[8px] overflow-hidden aspect-video max-h-[380px] flex items-center justify-center border border-[#E5E4DF]">
        <video
          ref={videoRef}
          className={`w-full h-full object-cover ${isScanning ? 'block' : 'hidden'}`}
          autoPlay
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="hidden" />

        {isScanning ? (
          <>
            <div className="absolute inset-0 pointer-events-none border-2 border-[#3457D5]/60 m-10 rounded-[4px] flex items-center justify-center">
              <span className="text-[11px] text-white/90 bg-black/60 px-2.5 py-1 rounded">
                Align ticket QR inside frame
              </span>
            </div>
            {processing && (
              <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-white text-xs font-medium gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#3457D5]" />
                Verifying ticket signature...
              </div>
            )}
          </>
        ) : (
          <div className="text-center p-6 space-y-3">
            <Camera className="w-10 h-10 text-white/40 mx-auto" />
            <p className="text-xs text-white/70 max-w-xs mx-auto">
              Camera is currently off. Click below to request camera stream and scan attendee admission tickets.
            </p>
          </div>
        )}
      </div>

      {/* Control Buttons */}
      <div className="flex flex-wrap items-center gap-3">
        {!isScanning ? (
          <Button onClick={startScanner} variant="primary" className="gap-2">
            <Camera className="w-4 h-4" /> Start Camera Scanner
          </Button>
        ) : (
          <Button onClick={stopScanner} variant="outline" className="gap-2">
            <CameraOff className="w-4 h-4" /> Stop Scanner
          </Button>
        )}

        <label className="cursor-pointer inline-flex items-center justify-center gap-2 border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] text-xs font-semibold uppercase tracking-wider px-4 py-2.5 rounded-[4px] transition-colors">
          <span>Upload QR Image</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileUpload}
          />
        </label>
      </div>

      {permissionError && (
        <div className="p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{permissionError}</span>
        </div>
      )}

      {/* Live Check-in Result Notification */}
      {lastResult && (
        <div
          className={`p-4 rounded-[6px] border flex items-start gap-3 transition-all ${
            lastResult.success
              ? 'bg-[#E8F5EE] border-[#B7E2CD] text-[#287A54]'
              : lastResult.code === 'already_checked_in'
              ? 'bg-[#FEF7EB] border-[#FCE1B6] text-[#A96818]'
              : 'bg-[#FDF0F0] border-[#F8C8C8] text-[#B43C3C]'
          }`}
        >
          {lastResult.success ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm">
              {lastResult.success ? 'Attendance Verified' : 'Check-In Rejected'}
            </p>
            <p>{lastResult.message}</p>
            {lastResult.participantName && (
              <p className="font-medium pt-1">
                Participant: <span className="font-bold">{lastResult.participantName}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Manual Token Entry Fallback */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-5 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#191B20]">
          Manual Ticket Code Verification
        </h3>
        <p className="text-xs text-[#686C75]">
          If camera scanning is unavailable, enter the raw token or registration ID printed on the student pass.
        </p>
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder="e.g. cc_tk_8f91a27e... or registration UUID"
            className="flex-1 h-9 px-3 rounded-[4px] border border-[#E5E4DF] text-xs focus:outline-none focus:ring-1 focus:ring-[#3457D5]"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={processing || !manualToken.trim()}>
            Verify Code
          </Button>
        </form>
      </div>
    </div>
  );
}
