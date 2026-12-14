import { createFileRoute } from "@tanstack/react-router";

function blobToBase64(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < arr.length; i += 0x8000) {
    bin += String.fromCharCode(...arr.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function handleAnalyzeCharacterRequest(request: Request): Promise<Response> {
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const files = form.getAll("refImages[]").filter(
    (item): item is Blob =>
      typeof item === "object" &&
      item !== null &&
      "arrayBuffer" in item &&
      typeof (item as { arrayBuffer: unknown }).arrayBuffer === "function",
  );

  if (!files.length) {
    return Response.json({ ok: false, message: "No reference photos provided." }, { status: 400 });
  }

  const geminiKey = process.env["GEMINI_API_KEY"];
  const analysisPrompt = `You are preparing a multi-photo likeness reference profile for AI portrait generation of ${name || "this person"}.
Inspect all ${files.length} reference photos together and write ONE concise, objective visual description (2-3 sentences max) covering:
1. Face shape, jawline, skin tone, approximate age, eye/eyebrow traits.
2. Hair style/color, facial hair (clean-shaven, beard, mustache), glasses if any.
3. Typical build/posture and signature clothing/accessories shown.
Return only the plain visual description text, no markdown or bullet points.`;

  if (geminiKey) {
    try {
      const parts: Record<string, unknown>[] = [{ text: analysisPrompt }];
      for (const blob of files.slice(0, 6)) {
        parts.push({
          inline_data: {
            mime_type: blob.type || "image/jpeg",
            data: blobToBase64(await blob.arrayBuffer()),
          },
        });
      }
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text)
          .filter(Boolean)
          .join(" ")
          .trim();
        if (text) {
          return Response.json({ ok: true, profile: text, source: "gemini", photoCount: files.length });
        }
      }
    } catch {
      // Fall back to local preparation
    }
  }

  return Response.json({
    ok: true,
    profile: null,
    source: "local",
    photoCount: files.length,
  });
}

export const Route = createFileRoute("/api/analyze-character")({
  server: {
    handlers: {
      POST: ({ request }) => handleAnalyzeCharacterRequest(request),
    },
  },
});
