import type { InteractionId } from "./config";

export interface CustomCharacter {
  id: string;
  name: { en: string; hi: string };
  role: { en: string; hi: string };
  /** Detailed visual appearance notes (auto-extracted during training or written by admin). */
  description: string;
  /** Multiple compressed reference photos (data URLs or http URLs) used for multi-angle conditioning. */
  referenceImages: string[];
  /** ISO timestamp when the multi-photo model was last trained/prepared. */
  trainedAt: string | null;
  enabled: boolean;
  generationEnabled: boolean;
  createdAt: string;
}

const STORAGE_KEY = "zuitar_custom_characters";

export function loadCustomCharacters(): CustomCharacter[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is CustomCharacter =>
        Boolean(c && typeof c.id === "string" && c.name && Array.isArray(c.referenceImages)),
    );
  } catch {
    return [];
  }
}

export function saveCustomCharacters(chars: CustomCharacter[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(chars));
}

/**
 * Resize and compress an uploaded image file in the browser so multiple reference photos
 * fit comfortably in localStorage and upload quickly to /api/enhance.
 */
export function compressImageFile(
  file: File,
  maxDim = 896,
  quality = 0.84,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function buildCustomCharacterPrompt(
  char: Pick<CustomCharacter, "name" | "role" | "description" | "referenceImages">,
  interaction: InteractionId | string,
): string {
  const displayName = char.name.en || char.name.hi || "the featured person";
  const roleText = char.role?.en || char.role?.hi ? ` (${char.role.en || char.role.hi})` : "";
  const profile = char.description.trim()
    ? ` Key visual traits to preserve: ${char.description.trim()}.`
    : "";
  const refNote =
    char.referenceImages.length > 1
      ? ` Use all ${char.referenceImages.length} provided reference photos of ${displayName} to match their exact face, bone structure, hair, skin tone, build, and signature attire accurately.`
      : ` Match ${displayName}'s exact face, hair, skin tone, build, and attire from the reference photo.`;

  const actionByIx: Record<string, string> = {
    selfie: `standing side by side with the customer, smiling warmly and posing together for a photo`,
    handshake: `shaking hands warmly and respectfully with the customer, both smiling naturally`,
    hug: `sharing a warm, respectful friendly hug (gale milna / embrace) with the customer`,
    meeting: `seated together with the customer in a dignified, friendly formal meeting and conversation`,
    scarf: `ceremonially presenting and draping a traditional saffron scarf (angavastram) onto the customer in honor`,
    gift: `accepting a ceremonial gift or flower bouquet from the customer with a warm welcoming smile`,
    event: `standing together with the customer on a decorated stage at a public event with festive lighting`,
  };

  const action = actionByIx[interaction] ?? actionByIx.selfie;

  return `Realistic, photorealistic, high quality photograph of ${displayName}${roleText} ${action}. Keep the customer's exact face, identity, hair, expression, skin tone, and clothing completely preserved.${profile}${refNote} Professional DSLR 50mm portrait lighting, natural proportions, sharp focus on both faces, clean dignified background.`;
}
