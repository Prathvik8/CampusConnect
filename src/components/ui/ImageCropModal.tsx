'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Crop, Maximize2, RotateCw, X, Check } from 'lucide-react';

export interface AspectRatioPreset {
  id: string;
  label: string;
  /** Width / Height ratio, or null for free-form cropping */
  ratio: number | null;
}

export const DEFAULT_ASPECT_RATIOS: AspectRatioPreset[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '16:9', label: '16:9 Banner', ratio: 16 / 9 },
  { id: '4:3', label: '4:3 Classic', ratio: 4 / 3 },
  { id: '3:4', label: '3:4 Portrait', ratio: 3 / 4 },
];

export const ROUND_ASPECT_RATIOS: AspectRatioPreset[] = [
  { id: '1:1', label: '1:1 Round', ratio: 1 },
];

interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface ImageCropModalProps {
  isOpen: boolean;
  imageSrc: string;
  title?: string;
  cropShape?: 'rect' | 'round';
  aspectPresets?: AspectRatioPreset[];
  defaultAspectId?: string;
  maxOutputDimension?: number;
  onCancel: () => void;
  onApply: (croppedDataUrl: string, meta: { width: number; height: number; aspectId: string }) => void;
}

const MIN_CROP_PX = 40;

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function computeCenteredBox(dispW: number, dispH: number, ratio: number | null): CropBox {
  if (dispW <= 0 || dispH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  if (ratio === null) {
    return { x: 0, y: 0, w: dispW, h: dispH };
  }

  let w = dispW;
  let h = w / ratio;
  if (h > dispH) {
    h = dispH;
    w = h * ratio;
  }

  return {
    x: (dispW - w) / 2,
    y: (dispH - h) / 2,
    w,
    h,
  };
}

export function ImageCropModal({
  isOpen,
  imageSrc,
  title = 'Crop & Adjust Image',
  cropShape = 'rect',
  aspectPresets = DEFAULT_ASPECT_RATIOS,
  defaultAspectId = 'free',
  maxOutputDimension = 1400,
  onCancel,
  onApply,
}: ImageCropModalProps) {
  const [selectedAspectId, setSelectedAspectId] = useState<string>(defaultAspectId);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [rotatedPreviewSrc, setRotatedPreviewSrc] = useState<string>(imageSrc);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [dispSize, setDispSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, w: 0, h: 0 });
  const [applying, setApplying] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    startBox: CropBox;
  } | null>(null);

  const activePreset =
    aspectPresets.find((p) => p.id === selectedAspectId) || aspectPresets[0] || DEFAULT_ASPECT_RATIOS[0];

  const displaySrc = (rotation === 0 ? imageSrc : rotatedPreviewSrc || imageSrc)?.trim() || null;

  // Reset modal state whenever opened with a new image
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    setSelectedAspectId(defaultAspectId);
    setRotation(0);
    setRotatedPreviewSrc(imageSrc);
    setApplying(false);
  }, [isOpen, imageSrc, defaultAspectId]);

  // Generate rotated preview source when rotation changes
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    if (rotation === 0) {
      setRotatedPreviewSrc(imageSrc);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const canvas = document.createElement('canvas');
      const swap = rotation === 90 || rotation === 270;
      canvas.width = swap ? img.naturalHeight : img.naturalWidth;
      canvas.height = swap ? img.naturalWidth : img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      setRotatedPreviewSrc(canvas.toDataURL('image/png'));
    };
    img.src = imageSrc;
    return () => {
      cancelled = true;
    };
  }, [isOpen, imageSrc, rotation]);

  const syncDisplayedMetrics = useCallback(
    (ratioOverride?: number | null) => {
      const el = imgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nextDisp = { w: rect.width, h: rect.height };
      setDispSize(nextDisp);
      setNaturalSize({ w: el.naturalWidth || rect.width, h: el.naturalHeight || rect.height });
      const targetRatio = ratioOverride !== undefined ? ratioOverride : activePreset.ratio;
      setBox(computeCenteredBox(nextDisp.w, nextDisp.h, targetRatio));
    },
    [activePreset.ratio]
  );

  // Re-measure on window resize
  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => syncDisplayedMetrics();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, syncDisplayedMetrics]);

  // Pointer drag & resize handling
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      e.preventDefault();

      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const { startBox, mode } = drag;
      const maxWTotal = dispSize.w;
      const maxHTotal = dispSize.h;
      if (maxWTotal <= 0 || maxHTotal <= 0) return;

      if (mode === 'move') {
        setBox({
          x: clamp(startBox.x + dx, 0, Math.max(0, maxWTotal - startBox.w)),
          y: clamp(startBox.y + dy, 0, Math.max(0, maxHTotal - startBox.h)),
          w: startBox.w,
          h: startBox.h,
        });
        return;
      }

      // Corner resize anchored to opposite corner
      const ratio = activePreset.ratio;
      const anchorX =
        mode === 'se' || mode === 'ne' ? startBox.x : startBox.x + startBox.w;
      const anchorY =
        mode === 'se' || mode === 'sw' ? startBox.y : startBox.y + startBox.h;

      const availW = mode === 'se' || mode === 'ne' ? maxWTotal - anchorX : anchorX;
      const availH = mode === 'se' || mode === 'sw' ? maxHTotal - anchorY : anchorY;

      const rawW =
        mode === 'se' || mode === 'ne' ? startBox.w + dx : startBox.w - dx;
      const rawH =
        mode === 'se' || mode === 'sw' ? startBox.h + dy : startBox.h - dy;

      let nextW = clamp(rawW, Math.min(MIN_CROP_PX, availW), availW);
      let nextH = clamp(rawH, Math.min(MIN_CROP_PX, availH), availH);

      if (ratio !== null && ratio > 0) {
        const minW = Math.min(availW, Math.max(MIN_CROP_PX, MIN_CROP_PX * ratio));
        if (Math.abs(dx) >= Math.abs(dy) * ratio) {
          nextW = clamp(rawW, minW, availW);
          nextH = nextW / ratio;
          if (nextH > availH) {
            nextH = availH;
            nextW = nextH * ratio;
          }
        } else {
          const minH = Math.min(availH, Math.max(MIN_CROP_PX, MIN_CROP_PX / ratio));
          nextH = clamp(rawH, minH, availH);
          nextW = nextH * ratio;
          if (nextW > availW) {
            nextW = availW;
            nextH = nextW / ratio;
          }
        }
      }

      const nextX = mode === 'se' || mode === 'ne' ? anchorX : anchorX - nextW;
      const nextY = mode === 'se' || mode === 'sw' ? anchorY : anchorY - nextH;

      setBox({
        x: clamp(nextX, 0, Math.max(0, maxWTotal - nextW)),
        y: clamp(nextY, 0, Math.max(0, maxHTotal - nextH)),
        w: nextW,
        h: nextH,
      });
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isOpen, dispSize, activePreset.ratio]);

  if (!isOpen) return null;

  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: { ...box },
    };
  };

  const handleSelectAspect = (preset: AspectRatioPreset) => {
    setSelectedAspectId(preset.id);
    setBox(computeCenteredBox(dispSize.w, dispSize.h, preset.ratio));
  };

  const handleApplyCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || dispSize.w <= 0 || dispSize.h <= 0 || box.w <= 0 || box.h <= 0) return;

    setApplying(true);
    try {
      const scaleX = imgEl.naturalWidth / dispSize.w;
      const scaleY = imgEl.naturalHeight / dispSize.h;

      const sx = Math.max(0, Math.round(box.x * scaleX));
      const sy = Math.max(0, Math.round(box.y * scaleY));
      const sw = Math.max(1, Math.min(imgEl.naturalWidth - sx, Math.round(box.w * scaleX)));
      const sh = Math.max(1, Math.min(imgEl.naturalHeight - sy, Math.round(box.h * scaleY)));

      let outW = sw;
      let outH = sh;
      if (outW > maxOutputDimension || outH > maxOutputDimension) {
        const down = Math.min(maxOutputDimension / outW, maxOutputDimension / outH);
        outW = Math.max(1, Math.round(outW * down));
        outH = Math.max(1, Math.round(outH * down));
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');

      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL('image/webp', 0.88);
      onApply(dataUrl, { width: outW, height: outH, aspectId: selectedAspectId });
    } catch {
      // Fallback: if external CORS image blocks canvas read, pass original source
      if (displaySrc) {
        onApply(displaySrc, {
          width: Math.round(naturalSize.w),
          height: Math.round(naturalSize.h),
          aspectId: selectedAspectId,
        });
      }
    } finally {
      setApplying(false);
    }
  };

  const estOutW =
    dispSize.w > 0 && naturalSize.w > 0
      ? Math.min(maxOutputDimension, Math.round((box.w / dispSize.w) * naturalSize.w))
      : 0;
  const estOutH =
    dispSize.h > 0 && naturalSize.h > 0
      ? Math.min(maxOutputDimension, Math.round((box.h / dispSize.h) * naturalSize.h))
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0F172A]/75 backdrop-blur-xs">
      <div className="bg-white border border-[#E5E4DF] rounded-[10px] w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#E5E4DF] flex items-center justify-between gap-3 bg-[#F7F6F2]/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#191B20]">{title}</h3>
              <p className="text-[11px] text-[#686C75]">
                Choose an aspect ratio, drag to move, or pull any corner to select the exact area.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close cropper"
            className="p-1.5 rounded hover:bg-[#E5E4DF]/60 text-[#686C75] hover:text-[#191B20] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Ratio Selector Toolbar */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#E5E4DF] flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] mr-1">
              Ratio:
            </span>
            {aspectPresets.map((preset) => {
              const active = preset.id === selectedAspectId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectAspect(preset)}
                  className={`px-2.5 py-1 rounded-[4px] text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3457D5] border-[#3457D5] text-white'
                      : 'bg-[#F7F6F2] border-[#E5E4DF] text-[#191B20] hover:border-[#3457D5]/50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] text-xs font-medium border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] cursor-pointer"
              title="Rotate 90° clockwise"
            >
              <RotateCw className="w-3.5 h-3.5" /> Rotate
            </button>
            <button
              type="button"
              onClick={() => setBox(computeCenteredBox(dispSize.w, dispSize.h, activePreset.ratio))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] text-xs font-medium border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] cursor-pointer"
              title="Fit maximum area"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Fit Area
            </button>
          </div>
        </div>

        {/* Interactive Stage */}
        <div className="flex-1 overflow-auto bg-[#111318] p-4 sm:p-6 flex items-center justify-center min-h-[260px]">
          <div className="relative inline-block select-none touch-none">
            {displaySrc && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  src={displaySrc}
                  alt="Crop preview"
                  crossOrigin={displaySrc.startsWith('data:') ? undefined : 'anonymous'}
                  onLoad={() => syncDisplayedMetrics()}
                  draggable={false}
                  className="block max-w-full max-h-[50vh] w-auto h-auto object-contain select-none"
                />
              </>
            )}

            {/* Dimmed backdrop + highlighted draggable crop area */}
            {dispSize.w > 0 && box.w > 0 && (
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div
                  onPointerDown={startDrag('move')}
                  style={{
                    left: `${box.x}px`,
                    top: `${box.y}px`,
                    width: `${box.w}px`,
                    height: `${box.h}px`,
                  }}
                  className="absolute pointer-events-auto cursor-move"
                >
                  {/* Dark mask & crisp aperture border (round or rectangular) */}
                  <div
                    style={{
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.65)',
                    }}
                    className={`absolute inset-0 border-2 border-white pointer-events-none ${
                      cropShape === 'round' ? 'rounded-full' : ''
                    }`}
                  />

                  {/* Subtle boundary guide when round so corner handles connect visually */}
                  {cropShape === 'round' ? (
                    <div className="absolute inset-0 border border-dashed border-white/40 pointer-events-none" />
                  ) : (
                    /* Rule-of-thirds overlay */
                    <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-white/25" />
                      <div className="border-r border-white/25" />
                      <div />
                    </div>
                  )}

                  {/* 4 Corner Resize Handles */}
                  <button
                    type="button"
                    aria-label="Resize top-left"
                    onPointerDown={startDrag('nw')}
                    className="absolute -left-2 -top-2 w-4 h-4 rounded-full bg-white border-2 border-[#3457D5] shadow cursor-nwse-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize top-right"
                    onPointerDown={startDrag('ne')}
                    className="absolute -right-2 -top-2 w-4 h-4 rounded-full bg-white border-2 border-[#3457D5] shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize bottom-left"
                    onPointerDown={startDrag('sw')}
                    className="absolute -left-2 -bottom-2 w-4 h-4 rounded-full bg-white border-2 border-[#3457D5] shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize bottom-right"
                    onPointerDown={startDrag('se')}
                    className="absolute -right-2 -bottom-2 w-4 h-4 rounded-full bg-white border-2 border-[#3457D5] shadow cursor-nwse-resize"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-[#E5E4DF] bg-[#F7F6F2]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#686C75] font-mono">
            {estOutW > 0 && estOutH > 0 ? (
              <span>
                Selection: <strong className="text-[#191B20]">{estOutW} × {estOutH} px</strong> ({activePreset.label})
              </span>
            ) : (
              <span>Loading image...</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={applying}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={applying}
              onClick={handleApplyCrop}
              className="gap-1.5"
            >
              <Check className="w-3.5 h-3.5" /> Apply Crop
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
