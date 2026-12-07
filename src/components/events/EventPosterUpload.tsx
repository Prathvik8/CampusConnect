'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload, AlertCircle, CheckCircle2, RefreshCw, Crop } from 'lucide-react';
import { ImageCropModal, DEFAULT_ASPECT_RATIOS } from '@/components/ui/ImageCropModal';

interface EventPosterUploadProps {
  initialValue?: string | null;
}

const MAX_RAW_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function EventPosterUpload({ initialValue = '' }: EventPosterUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [posterUrl, setPosterUrl] = useState<string>(initialValue || '');
  const [rawSourceUrl, setRawSourceUrl] = useState<string>(initialValue || '');
  const [fileName, setFileName] = useState<string | null>(null);
  const [cropMetaLabel, setCropMetaLabel] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cropperOpen, setCropperOpen] = useState(false);

  useEffect(() => {
    if (initialValue && !rawSourceUrl) {
      setRawSourceUrl(initialValue);
    }
  }, [initialValue, rawSourceUrl]);

  const handleFile = async (file: File) => {
    setUploadError(null);

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WebP, or GIF).');
      return;
    }

    if (file.size > MAX_RAW_FILE_BYTES) {
      setUploadError('Poster image must be under 5 MB.');
      return;
    }

    setProcessing(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (file.type === 'image/gif' && file.size <= 900 * 1024) {
        setPosterUrl(dataUrl);
        setRawSourceUrl(dataUrl);
        setFileName(file.name);
        setCropMetaLabel('Animated GIF');
      } else {
        setRawSourceUrl(dataUrl);
        setFileName(file.name);
        setCropperOpen(true);
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to read selected image.');
    } finally {
      setProcessing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleRemove = () => {
    setPosterUrl('');
    setRawSourceUrl('');
    setFileName(null);
    setCropMetaLabel(null);
    setUploadError(null);
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
        Event Poster Image (Optional)
      </label>

      <input type="hidden" name="poster_path" value={posterUrl} />
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleInputChange}
        className="hidden"
      />

      {posterUrl ? (
        <div className="border border-[#E5E4DF] rounded-[8px] overflow-hidden bg-[#F7F6F2]">
          <div className="relative w-full bg-[#191B20]/5 overflow-hidden flex items-center justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={posterUrl}
              alt="Event poster preview"
              className="max-h-72 w-auto max-w-full object-contain rounded-[4px]"
            />
          </div>

          <div className="p-3 bg-white border-t border-[#E5E4DF] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-[#287A54] font-medium truncate max-w-[280px]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {fileName || 'Poster image attached'}
                {cropMetaLabel ? ` (${cropMetaLabel})` : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCropperOpen(true)}
                disabled={processing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[#3457D5]/30 bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#3457D5] font-semibold transition-colors cursor-pointer"
              >
                <Crop className="w-3 h-3" /> Crop & Ratio
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={processing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Change Image
              </button>
              <button
                type="button"
                onClick={handleRemove}
                disabled={processing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[#F8C8C8] bg-[#FDF0F0] hover:bg-[#FBE2E2] text-[#B43C3C] font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-[8px] p-6 text-center cursor-pointer transition-all ${
            isDragging
              ? 'border-[#3457D5] bg-[#E9EDFF]/40'
              : 'border-[#E5E4DF] bg-[#F7F6F2]/50 hover:border-[#3457D5]/60 hover:bg-[#F7F6F2]'
          }`}
        >
          <div className="flex flex-col items-center gap-2">
            <div className="w-10 h-10 rounded-full bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center">
              {processing ? <Upload className="w-5 h-5 animate-bounce" /> : <ImagePlus className="w-5 h-5" />}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#191B20]">
                {processing ? 'Reading image...' : 'Click to upload event poster or drag & drop'}
              </p>
              <p className="text-[11px] text-[#686C75]">
                PNG, JPG, WebP or GIF up to 5 MB • Choose crop area & ratio (16:9, 4:3, 1:1, 3:4, or Free)
              </p>
            </div>
          </div>
        </div>
      )}

      {uploadError && (
        <p className="text-xs text-[#B43C3C] flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </p>
      )}

      <ImageCropModal
        isOpen={cropperOpen}
        imageSrc={rawSourceUrl || posterUrl}
        title="Crop Event Poster & Select Ratio"
        aspectPresets={DEFAULT_ASPECT_RATIOS}
        defaultAspectId="16:9"
        maxOutputDimension={1400}
        onCancel={() => setCropperOpen(false)}
        onApply={(croppedDataUrl, meta) => {
          setPosterUrl(croppedDataUrl);
          setCropMetaLabel(`${meta.aspectId} • ${meta.width}×${meta.height}`);
          setCropperOpen(false);
        }}
      />
    </div>
  );
}
