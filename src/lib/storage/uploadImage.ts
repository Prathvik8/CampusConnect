import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Persists a base64 Data URL image into a public Supabase Storage bucket.
 * Falls back gracefully to returning the original string if Storage is unavailable.
 */
export async function persistUploadedImage(
  adminClient: ReturnType<typeof createAdminClient>,
  rawImage: string | null | undefined,
  bucketName: string,
  filePrefix: string
): Promise<string | null> {
  if (!rawImage || rawImage.trim() === '') return null;
  if (!rawImage.startsWith('data:image/')) return rawImage;

  const match = rawImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return rawImage;

  const mimeType = match[1];
  const base64Data = match[2];
  const ext =
    mimeType.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'jpg';
  const filePath = `${filePrefix}-${Date.now()}.${ext}`;

  try {
    const { data: bucket } = await adminClient.storage.getBucket(bucketName);
    if (!bucket) {
      await adminClient.storage.createBucket(bucketName, {
        public: true,
        fileSizeLimit: 5 * 1024 * 1024,
      });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    const { error: uploadErr } = await adminClient.storage
      .from(bucketName)
      .upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (!uploadErr) {
      const { data: publicData } = adminClient.storage.from(bucketName).getPublicUrl(filePath);
      if (publicData?.publicUrl) {
        return publicData.publicUrl;
      }
    }
  } catch (err) {
    console.warn(`Supabase Storage (${bucketName}) unavailable, preserving inline image:`, err);
  }

  return rawImage;
}
