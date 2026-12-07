'use client';

import { useRef, useState } from 'react';
import { updateClubProfileAction } from '@/lib/actions/clubs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ImageCropModal, ROUND_ASPECT_RATIOS } from '@/components/ui/ImageCropModal';
import Link from 'next/link';
import {
  Building2,
  Mail,
  Camera,
  FileText,
  Sparkles,
  Save,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Image as ImageIcon,
  Check,
  Upload,
  Crop,
} from 'lucide-react';

interface ClubProfileFormProps {
  club: {
    id: string;
    name: string;
    slug: string;
    description?: string | null;
    short_description?: string | null;
    about_us?: string | null;
    profile_photo_url?: string | null;
    official_email?: string | null;
    institution_name?: string | null;
    organization_type?: string | null;
    status: string;
  };
}

// Curated high-res verified presets for campus clubs
const PRESET_AVATARS = [
  {
    name: 'Computing & Code',
    url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=400&q=80',
  },
  {
    name: 'AI & Data Lab',
    url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=400&q=80',
  },
  {
    name: 'Developer Community',
    url: 'https://images.unsplash.com/photo-1573164713988-8665fc963095?auto=format&fit=crop&w=400&q=80',
  },
  {
    name: 'Robotics & Hardware',
    url: 'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=400&q=80',
  },
  {
    name: 'Design & Creative',
    url: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=400&q=80',
  },
  {
    name: 'Venture & E-Cell',
    url: 'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=400&q=80',
  },
];

export function ClubProfileForm({ club }: ClubProfileFormProps) {
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(club.profile_photo_url || '');
  const [shortDescription, setShortDescription] = useState(
    club.short_description || club.description || ''
  );
  const [aboutUs, setAboutUs] = useState(
    club.about_us || club.description || ''
  );
  const [officialEmail, setOfficialEmail] = useState(club.official_email || '');
  const [institutionName, setInstitutionName] = useState(
    club.institution_name || 'Global Academy of Technology, Bengaluru'
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imgError, setImgError] = useState(false);
  const [rawPhotoSource, setRawPhotoSource] = useState(club.profile_photo_url || '');
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    success: boolean;
    message: string;
    slug?: string;
  } | null>(null);

  const handleUrlChange = (val: string) => {
    setProfilePhotoUrl(val);
    setRawPhotoSource(val);
    setImgError(false);
    setPhotoUploadError(null);
  };

  const handleSelectPreset = (url: string) => {
    setProfilePhotoUrl(url);
    setRawPhotoSource(url);
    setImgError(false);
    setPhotoUploadError(null);
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoUploadError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoUploadError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoUploadError('Profile photo must be under 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setRawPhotoSource(dataUrl);
      setCropModalOpen(true);
    };
    reader.onerror = () => {
      setPhotoUploadError('Unable to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    const formData = new FormData();
    formData.append('clubId', club.id);
    formData.append('profilePhotoUrl', profilePhotoUrl.trim());
    formData.append('shortDescription', shortDescription.trim());
    formData.append('aboutUs', aboutUs.trim());
    formData.append('officialEmail', officialEmail.trim());
    formData.append('institutionName', institutionName.trim());

    try {
      const res = await updateClubProfileAction(formData);

      setFeedback(res);
      if (res.success) {
        setTimeout(() => setFeedback(null), 6000);
      }
    } catch (err: unknown) {
      setFeedback({
        success: false,
        message: err instanceof Error ? err.message : 'Failed to save club profile.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-[6px] border text-xs flex items-start justify-between gap-3 animate-in fade-in duration-200 ${
            feedback.success
              ? 'bg-[#E8F5EE] border-[#B7E2CD] text-[#287A54]'
              : 'bg-[#FDF0F0] border-[#F8C8C8] text-[#B43C3C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.success ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <HelpCircle className="w-4 h-4 shrink-0" />
            )}
            <div>
              <p className="font-semibold">{feedback.message}</p>
              {feedback.success && (
                <Link
                  href={`/clubs/${club.slug}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 font-bold underline mt-1 hover:opacity-80"
                >
                  View Public Profile Page <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold opacity-60 hover:opacity-100"
          >
            &times;
          </button>
        </div>
      )}

      {/* 1. Profile Picture & Visual Branding */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-7 space-y-6 shadow-xs">
        <div>
          <h2 className="text-base font-serif font-bold text-[#191B20] flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#3457D5]" /> Club Profile Picture & Branding
          </h2>
          <p className="text-xs text-[#686C75] mt-1">
            This photo is featured on your club profile banner, event tickets, and in the student Explore Clubs directory.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-start gap-6 pt-2">
          {/* Avatar Preview Box */}
          <div className="flex flex-col items-center gap-2">
            <div className="w-24 h-24 rounded-full border-2 border-[#E5E4DF] bg-[#F7F6F2] overflow-hidden flex items-center justify-center relative shadow-xs group">
              {profilePhotoUrl && !imgError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profilePhotoUrl}
                  alt={club.name}
                  className="w-full h-full object-cover"
                  onError={() => setImgError(true)}
                />
              ) : (
                <div className="w-full h-full bg-[#3457D5] text-white flex flex-col items-center justify-center font-serif text-2xl font-bold">
                  <span>{club.name.substring(0, 2).toUpperCase()}</span>
                  <span className="text-[9px] font-sans font-normal opacity-80 mt-0.5">No Photo</span>
                </div>
              )}
            </div>
            <span className="text-[10px] text-[#686C75] font-medium">Live Preview</span>
          </div>

          {/* Photo Upload, Crop & URL Input */}
          <div className="flex-1 space-y-4 w-full">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handlePhotoFileChange}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] bg-[#3457D5] hover:bg-[#2643AA] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Upload Photo & Crop
              </button>

              {profilePhotoUrl && !imgError && (
                <button
                  type="button"
                  onClick={() => {
                    setRawPhotoSource((prev) => prev || profilePhotoUrl);
                    setCropModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] border border-[#3457D5]/30 bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#3457D5] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Crop className="w-3.5 h-3.5" /> Crop / Adjust Ratio
                </button>
              )}
            </div>

            {photoUploadError && (
              <p className="text-xs text-[#B43C3C]">{photoUploadError}</p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="photoUrl"
                className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]"
              >
                Or Paste Profile Photo URL
              </label>
              {profilePhotoUrl.startsWith('data:image/') && (
                <div className="px-2.5 py-1.5 rounded bg-[#E8F5EE] border border-[#B7E2CD] text-[11px] text-[#287A54] font-medium flex items-center justify-between gap-2">
                  <span>Cropped image ready to save.</span>
                  <button
                    type="button"
                    onClick={() => handleUrlChange('')}
                    className="text-[#B43C3C] font-semibold hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
              <div className="relative">
                <ImageIcon className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
                <Input
                  id="photoUrl"
                  type="text"
                  placeholder="https://example.com/club-logo.png (or upload above)"
                  value={profilePhotoUrl.startsWith('data:image/') ? '' : profilePhotoUrl}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  className="pl-9 text-xs"
                />
              </div>
              <p className="text-[11px] text-[#686C75]">
                Upload directly to select your exact crop area & aspect ratio (1:1, 4:3, 16:9, 3:4, or Free), or paste a direct image URL.
              </p>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#686C75] uppercase tracking-wider block">
                Quick Select Campus Presets:
              </span>
              <div className="flex flex-wrap gap-2">
                {PRESET_AVATARS.map((preset) => {
                  const isSelected = profilePhotoUrl === preset.url;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handleSelectPreset(preset.url)}
                      className={`text-xs px-2.5 py-1 rounded-[4px] border transition-all flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-[#E9EDFF] border-[#3457D5] text-[#3457D5] font-semibold shadow-xs'
                          : 'bg-[#F7F6F2] border-[#E5E4DF] text-[#191B20] hover:border-[#3457D5]/40'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 text-[#3457D5]" />}
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Short Tagline / Taglines */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-7 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-serif font-bold text-[#191B20] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#3457D5]" /> Short Tagline / Hook
          </h2>
          <p className="text-xs text-[#686C75] mt-1">
            A concise 1-2 sentence tagline shown on directory cards, search lists, and event banners.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="shortDesc"
              className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]"
            >
              Short Tagline
            </label>
            <span
              className={`text-[11px] font-mono ${
                shortDescription.length > 200 ? 'text-[#B43C3C] font-bold' : 'text-[#686C75]'
              }`}
            >
              {shortDescription.length}/220
            </span>
          </div>
          <Input
            id="shortDesc"
            type="text"
            placeholder="e.g. Pioneering algorithmic excellence, open research, and collaborative software engineering."
            maxLength={220}
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            className="text-xs"
          />
        </div>
      </div>

      {/* 3. Detailed "About Us" Section */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-7 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-serif font-bold text-[#191B20] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#3457D5]" /> Detailed &quot;About Us&quot; Bio
          </h2>
          <p className="text-xs text-[#686C75] mt-1">
            Share your society&apos;s full story, mission, domains, recurring workshops, project showcases, and recruitment cycles with campus students.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="aboutUs"
            className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]"
          >
            About Us Narrative
          </label>
          <textarea
            id="aboutUs"
            rows={7}
            placeholder="Write a thorough overview of your club...\n\n- Who we are\n- Regular activities, weekly leagues, or bootcamps\n- How students can get involved\n- Faculty mentors and student leadership"
            value={aboutUs}
            onChange={(e) => setAboutUs(e.target.value)}
            className="w-full p-3 rounded-[6px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none shadow-xs leading-relaxed"
          />
          <p className="text-[11px] text-[#686C75]">
            Supports multiple paragraphs and bullet points. Formatted neatly on your dedicated club profile page.
          </p>
        </div>
      </div>

      {/* 4. Society Metadata & Contact Information */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-7 space-y-6 shadow-xs">
        <div>
          <h2 className="text-base font-serif font-bold text-[#191B20] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#3457D5]" /> Organization Contact & Affiliation
          </h2>
          <p className="text-xs text-[#686C75] mt-1">
            Official communication channels and campus administrative classification.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="officialEmail"
              className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]"
            >
              Official Contact Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
              <Input
                id="officialEmail"
                type="email"
                placeholder="club@gat.ac.in"
                value={officialEmail}
                onChange={(e) => setOfficialEmail(e.target.value)}
                className="pl-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="institutionName"
              className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]"
            >
              Institution / Department
            </label>
            <Input
              id="institutionName"
              type="text"
              placeholder="Global Academy of Technology, Bengaluru"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="text-xs"
            />
          </div>
        </div>

        {/* Read-Only Administrative Info */}
        <div className="pt-4 border-t border-[#E5E4DF] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-[10px] uppercase font-semibold text-[#686C75] block">
              Club Identity
            </span>
            <p className="font-semibold text-[#191B20]">{club.name}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase font-semibold text-[#686C75] block">
              Category
            </span>
            <p className="font-semibold text-[#191B20]">
              {club.organization_type || 'Student Club'}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase font-semibold text-[#686C75] block">
              Status
            </span>
            <Badge variant={club.status === 'active' ? 'success' : 'warning'}>
              {club.status}
            </Badge>
          </div>
        </div>
      </div>

      {/* Save Action Buttons */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <Link
          href={`/clubs/${club.slug}`}
          className="text-xs font-semibold text-[#686C75] hover:text-[#191B20] flex items-center gap-1.5 transition-colors"
        >
          &larr; View Live Club Profile
        </Link>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Link
            href="/club/dashboard"
            className="w-full sm:w-auto text-center px-4 py-2.5 rounded-[4px] border border-[#E5E4DF] text-xs font-semibold text-[#191B20] hover:bg-[#F7F6F2] transition-colors"
          >
            Cancel
          </Link>
          <Button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto gap-2 bg-[#3457D5] hover:bg-[#2643AA] text-white text-xs font-semibold uppercase tracking-wider px-6 py-2.5 h-auto rounded-[4px]"
          >
            {isSaving ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Saving Changes...
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                Save Profile Changes
              </>
            )}
          </Button>
        </div>
      </div>

      <ImageCropModal
        isOpen={cropModalOpen}
        imageSrc={rawPhotoSource || profilePhotoUrl}
        title="Crop Round Club Profile Photo"
        cropShape="round"
        aspectPresets={ROUND_ASPECT_RATIOS}
        defaultAspectId="1:1"
        maxOutputDimension={800}
        onCancel={() => setCropModalOpen(false)}
        onApply={(croppedDataUrl) => {
          setProfilePhotoUrl(croppedDataUrl);
          setImgError(false);
          setCropModalOpen(false);
        }}
      />
    </form>
  );
}
