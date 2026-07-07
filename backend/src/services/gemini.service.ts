import { GoogleGenAI } from "@google/genai";

const MODEL_NAME = "gemini-2.5-flash"; 

export interface LlmSemanticResult {
  scores: {
    lead_5w1h: number;
    h3_relevance: number;
    title_lead_match: number;
    spelling_puebi: number;
    journalistic_ethics: number;
  };
  issues: Array<{
    source: "llm_semantic";
    aspect: string;
    location: { paragraph_index?: number; excerpt?: string };
    message: string;
    recommendation: string;
    severity: "low" | "medium" | "high" | "critical";
  }>;
  revised_text: string; // <--- Tambahan baru
}

const SEMANTIC_SCHEMA = {
  type: "object",
  properties: {
    scores: {
      type: "object",
      properties: {
        lead_5w1h: { type: "number" },
        h3_relevance: { type: "number" },
        title_lead_match: { type: "number" },
        spelling_puebi: { type: "number" },
        journalistic_ethics: { type: "number" },
      },
      required: ["lead_5w1h", "h3_relevance", "title_lead_match", "spelling_puebi", "journalistic_ethics"],
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          aspect: { type: "string" },
          location: {
            type: "object",
            properties: { paragraph_index: { type: "number" }, excerpt: { type: "string" } },
          },
          message: { type: "string" },
          recommendation: { type: "string" },
          severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
        },
        required: ["aspect", "message", "recommendation", "severity"],
      },
    },
    revised_text: { type: "string" } // <--- Skema JSON untuk menangkap teks revisi
  },
  required: ["scores", "issues", "revised_text"],
};

const SYSTEM_INSTRUCTION = `
Kamu editor senior media berita Indonesia. Tahun saat ini adalah ${new Date().getFullYear()}. 
Tugasmu menilai 5 hal semantik berikut:
1. lead_5w1h (0-100): apakah kalimat PERTAMA menjawab 5W1H?
2. h3_relevance (0-100): apakah paragraf di bawah H3 menjawab subjudul?
3. title_lead_match (0-100): apakah esensi judul sinkron dengan lead?
4. spelling_puebi (0-100): deteksi typo dan bentuk baku PUEBI. Jangan memprotes tanggal/tahun jika masih masuk akal dengan tahun saat ini.
5. journalistic_ethics (0-100): deteksi SARA/fitnah.

Untuk setiap pelanggaran, isi "issues" dengan rekomendasi perbaikan.

PENTING: Di bagian "revised_text", tulis ulang artikel secara utuh untuk memperbaiki tata bahasa. 
SYARAT MUTLAK: Kamu WAJIB mempertahankan pemisahan antar paragraf. Gunakan karakter '\\n\\n' untuk memisahkan paragraf. JANGAN pernah menggabungkan seluruh teks menjadi satu paragraf panjang. JANGAN mengubah fakta, angka, dan tahun dari artikel aslinya.
`.trim();
function geminiErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("API_KEY") || msg.includes("API key") || msg.includes("not valid") || msg.includes("403"))
    return `GEMINI_API_KEY_ERROR: API Key Google Gemini tidak valid atau sudah expired. Periksa GEMINI_API_KEY di file .env backend.`;
  if (msg.includes("429") || msg.includes("RATE_LIMIT") || msg.includes("quota") || msg.includes("Resource has been exhausted"))
    return `GEMINI_RATE_LIMIT: Kuota Gemini API habis atau kena rate limit. Tunggu beberapa saat lalu coba lagi.`;
  if (msg.includes("500") || msg.includes("INTERNAL"))
    return `GEMINI_SERVER_ERROR: Server Gemini mengalami gangguan. Coba lagi nanti.`;
  return `GEMINI_ERROR: ${msg}`;
}

export async function evaluateSemanticAspects(title: string, body: string): Promise<LlmSemanticResult> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  let response;
  try {
    response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `JUDUL:\n${title}\n\nISI ARTIKEL:\n${body}`,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: SEMANTIC_SCHEMA,
      },
    });
  } catch (err) {
    throw new Error(geminiErrorMessage(err));
  }

  if (!response.text) throw new Error("Gemini tidak mengembalikan output.");

  let parsed: { scores: any; issues: any[]; revised_text: string };
  try {
    parsed = JSON.parse(response.text);
  } catch {
    throw new Error("Gemini mengembalikan format JSON yang tidak valid. Coba lagi.");
  }

  return {
    scores: parsed.scores,
    issues: parsed.issues.map((i: any) => ({ ...i, source: "llm_semantic" as const })),
    revised_text: parsed.revised_text,
  };
}