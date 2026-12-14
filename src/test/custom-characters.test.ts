import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { buildCustomCharacterPrompt } from "@/lib/custom-characters";
import { handleEnhanceRequest } from "@/routes/api/enhance";

vi.mock("@/lib/config.server", () => ({
  loadConfig: async () => ({ ...DEFAULT_CONFIG, ai: { ...DEFAULT_CONFIG.ai, imageEnabled: true } }),
}));

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("GEMINI_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Custom multi-photo character generation", () => {
  it("builds a multi-reference prompt with character name, traits, and interaction", () => {
    const prompt = buildCustomCharacterPrompt(
      {
        name: { en: "Amit Shah", hi: "अमित शाह" },
        role: { en: "Home Minister", hi: "गृह मंत्री" },
        description: "white beard, spectacles, white kurta and saffron jacket",
        referenceImages: ["data:image/jpeg;base64,a", "data:image/jpeg;base64,b", "data:image/jpeg;base64,c"],
      },
      "handshake",
    );
    expect(prompt).toContain("Amit Shah");
    expect(prompt).toContain("3 provided reference photos");
    expect(prompt).toContain("white beard, spectacles, white kurta and saffron jacket");
    expect(prompt).toContain("shaking hands");
  });

  it("forwards all uploaded reference photos to the image provider for scene=custom", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "lovable-test-key");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: "b2s=" }] }));
    vi.stubGlobal("fetch", fetchMock);

    const body = new FormData();
    body.append("image", new Blob(["customer"], { type: "image/jpeg" }), "customer.jpg");
    body.append("scene", "custom");
    body.append("interaction", "selfie");
    body.append("customName", "Amit Shah");
    body.append("customPrompt", "Custom trained prompt");
    body.append("refImages[]", new Blob(["ref1"], { type: "image/jpeg" }), "ref-1.jpg");
    body.append("refImages[]", new Blob(["ref2"], { type: "image/jpeg" }), "ref-2.jpg");
    body.append("refImages[]", new Blob(["ref3"], { type: "image/jpeg" }), "ref-3.jpg");

    const response = await handleEnhanceRequest(
      new Request("http://localhost/api/enhance", { method: "POST", body }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ b64: "b2s=", provider: "lovable" });

    const sentForm = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    const images = sentForm.getAll("image[]");
    expect(images).toHaveLength(4); // 1 customer photo + 3 reference photos
    expect(String(sentForm.get("prompt"))).toContain("3 reference images");
  });
});
