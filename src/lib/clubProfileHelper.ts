export interface ParsedClubProfile {
  profile_photo_url: string | null;
  short_description: string | null;
  about_us: string | null;
  clean_description: string;
}

/**
 * Extracts club profile fields (photo, tagline, about_us).
 * Reads native database columns first; if not present, extracts embedded profile metadata
 * from the description column so custom images and bios persist even before migration 003 runs.
 */
export function parseClubProfile(org: any): ParsedClubProfile {
  if (!org) {
    return {
      profile_photo_url: null,
      short_description: null,
      about_us: null,
      clean_description: '',
    };
  }

  let photo = org.profile_photo_url || null;
  let shortDesc = org.short_description || null;
  let aboutUs = org.about_us || null;

  const rawDesc = org.description || '';
  let cleanDesc = rawDesc.replace(/<!--cc_finance:[\s\S]*?-->\s*/g, '').trim();

  if (rawDesc.includes('<!--cc_profile:')) {
    try {
      const match = rawDesc.match(/<!--cc_profile:([\s\S]*?)-->/);
      if (match && match[1]) {
        const meta = JSON.parse(match[1]);
        if (!photo && meta.photo) photo = meta.photo;
        if (!shortDesc && meta.tagline) shortDesc = meta.tagline;
        if (!aboutUs && meta.about_us) aboutUs = meta.about_us;
      }
      cleanDesc = cleanDesc.replace(/<!--cc_profile:[\s\S]*?-->\s*/g, '').trim();
    } catch {
      cleanDesc = cleanDesc.trim();
    }
  }

  return {
    profile_photo_url: photo,
    short_description: shortDesc || cleanDesc || null,
    about_us: aboutUs || cleanDesc || null,
    clean_description: cleanDesc,
  };
}

/**
 * Serializes fallback profile metadata into description column
 * to guarantee image URLs and taglines persist even if table columns don't exist yet.
 */
export function serializeClubProfileFallback(
  visibleText: string,
  meta: {
    photo?: string | null;
    tagline?: string | null;
    about_us?: string | null;
  }
): string {
  const metaString = JSON.stringify({
    photo: meta.photo || null,
    tagline: meta.tagline || null,
    about_us: meta.about_us || null,
  });

  const baseText = visibleText.replace(/<!--cc_profile:[\s\S]*?-->\s*/, '').trim();
  return `<!--cc_profile:${metaString}-->\n${baseText}`;
}
