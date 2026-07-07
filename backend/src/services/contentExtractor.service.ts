import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

export interface ExtractedArticle {
  title: string;
  body: string;
  sourceUrl?: string;
}

const DOMAIN_SELECTORS: Record<string, { title: string; body: string }> = {
  "manadopost.jawapos.com": { title: "h1.entry-title", body: "div.entry-content" },
  "antaranews.com": { title: "h1.post-title", body: "div.post-content" },
};

function isUrl(input: string): boolean {
  try {
    new URL(input.trim());
    return true;
  } catch {
    return false;
  }
}

export async function extractArticle(input: string): Promise<ExtractedArticle> {
  const cleanInput = input.trim();

  if (!isUrl(cleanInput)) {
    const lines = cleanInput.split("\n");
    const title = lines[0]?.trim() ?? "Judul Tidak Terdeteksi";
    const body = lines.slice(1).join("\n").trim();
    // Beri nilai default jika body tidak sengaja kosong agar tidak kena error 422
    return { title, body: body || "Isi artikel terlalu pendek atau kosong." };
  }

  const urlController = new AbortController();
  const urlTimeout = setTimeout(() => urlController.abort(), 15000);
  const res = await fetch(cleanInput, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
    signal: urlController.signal,
  });
  clearTimeout(urlTimeout);
  
  if (!res.ok) {
    throw new Error(`Gagal mengambil data dari URL (${res.status}): ${cleanInput}`);
  }
  
  const html = await res.text();
  const domain = new URL(cleanInput).hostname.replace(/^www\./, "");
  const selector = DOMAIN_SELECTORS[domain];
  const dom = new JSDOM(html, { url: cleanInput });
  const doc = dom.window.document;

  if (selector) {
    const titleNode = doc.querySelector(selector.title);
    const bodyNode = doc.querySelector(selector.body);
    
    if (titleNode && bodyNode && bodyNode.textContent?.trim()) {
      return {
        title: titleNode.textContent?.trim() ?? "Judul",
        body: bodyNode.textContent?.trim() ?? "",
        sourceUrl: cleanInput,
      };
    }
  }

  const reader = new Readability(doc);
  const article = reader.parse();
  
  // PERBAIKAN TOTAL: Pastikan body TIDAK PERNAH kosong
    if (!article || !article.textContent || article.textContent.trim() === "") {
    const fallbackTitle = doc.querySelector("h1")?.textContent || doc.title || "Judul Tidak Terdeteksi";
    const fallbackBody = doc.body?.textContent || "";
    
    const finalBody = fallbackBody.replace(/\s+/g, " ").trim();
    
    if (finalBody !== "") {
      return {
        title: fallbackTitle.trim(),
        body: finalBody,
        sourceUrl: cleanInput,
      };
    }

    // ponytail: Jina AI Reader fallback, tambah opsi ScrapingBee dll jika rate-limit
    try {
      const jinaController = new AbortController();
      const jinaTimeout = setTimeout(() => jinaController.abort(), 10000);
      const jinaUrl = `https://r.jina.ai/${encodeURIComponent(cleanInput)}`;
      const jinaRes = await fetch(jinaUrl, {
        headers: { Accept: "application/json" },
        signal: jinaController.signal,
      }).finally(() => clearTimeout(jinaTimeout));
      if (jinaRes.ok) {
        const jinaData = await jinaRes.json() as { data?: { title?: string; content?: string } };
        const content = jinaData?.data?.content?.trim();
        if (content) {
          return {
            title: jinaData.data?.title?.trim() || fallbackTitle.trim(),
            body: content,
            sourceUrl: cleanInput,
          };
        }
      }
    } catch {
      // Jina down / timeout — lanjut ke pesan error asli
    }

    return {
      title: fallbackTitle.trim(),
      body: "Sistem tidak dapat membaca teks dari website ini secara otomatis (diproteksi/membutuhkan JavaScript). Silakan tulis manual di kotak teks.",
      sourceUrl: cleanInput,
    };
  }

  return {
    title: article.title?.trim() || doc.title || "Judul Tidak Terdeteksi",
    body: article.textContent.trim(),
    sourceUrl: cleanInput,
  };
}