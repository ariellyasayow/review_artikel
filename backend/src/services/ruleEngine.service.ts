import { RulesConfig, ReviewIssue, FactCheckFlag } from "../types/review.types";

export interface RuleEngineOutput {
  stats: {
    lead_word_count: number;
    title_word_count: number;
    total_word_count: number;
    h3_count: number;
  };
  scores: {
    lead_paragraph: number;
    fact_density: number;
    h3_structure: number;
    title_consistency: number;
  };
  issues: ReviewIssue[];
  facts_to_verify: FactCheckFlag[];
}

const QUOTE_REGEX = /"([^"]{5,300})"|“([^”]{5,300})”/g;
const NUMBER_REGEX = /\b\d[\d.,]*\s?(persen|%|orang|kasus|rupiah|juta|miliar|triliun)?\b/gi;

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function truncate(text: string, max = 120): string {
  return text.length > max ? text.slice(0, max) + "..." : text;
}

export function runRuleEngine(config: RulesConfig, title: string, body: string): RuleEngineOutput {
  const { limits, human_in_the_loop } = config;
  const paragraphs = body.split("\n").map((p) => p.trim()).filter(Boolean);
  const leadParagraph = paragraphs[0] ?? "";
  const issues: ReviewIssue[] = [];
  const factsToVerify: FactCheckFlag[] = [];

  // --- Lead paragraph word count ---
  const leadWordCount = countWords(leadParagraph);
  const leadOk = leadWordCount >= limits.lead_paragraph.min_words && leadWordCount <= limits.lead_paragraph.max_words;
  if (!leadOk) {
    issues.push({
      source: "rule_engine",
      aspect: "lead_paragraph",
      location: { paragraph_index: 0, excerpt: truncate(leadParagraph) },
      message: `Lead paragraph berisi ${leadWordCount} kata, di luar rentang ${limits.lead_paragraph.min_words}-${limits.lead_paragraph.max_words} kata.`,
      recommendation:
        leadWordCount < limits.lead_paragraph.min_words
          ? "Tambahkan detail 5W1H yang masih kurang di kalimat pertama."
          : "Padatkan kalimat pertama, pindahkan detail sekunder ke paragraf berikutnya.",
      severity: "medium",
    });
  }

  // --- Title word count ---
  const titleWordCount = countWords(title);
  const titleOk = titleWordCount <= limits.title.max_words;
  if (!titleOk) {
    issues.push({
      source: "rule_engine",
      aspect: "title_consistency",
      location: { excerpt: title },
      message: `Judul berisi ${titleWordCount} kata, melebihi batas maksimal ${limits.title.max_words} kata.`,
      recommendation: "Ringkas judul, buang kata sambung/keterangan yang tidak esensial.",
      severity: "low",
    });
  }

  // --- H3 structure ---
  const totalWordCount = countWords(body);
  const h3Count = (body.match(/^###\s.+/gm) ?? []).length;
  const h3Applies = totalWordCount > limits.h3_structure.applies_when_word_count_gt;
  const h3Ok = !h3Applies || h3Count >= limits.h3_structure.min_h3_count;
  if (!h3Ok) {
    issues.push({
      source: "rule_engine",
      aspect: "h3_structure",
      location: {},
      message: `Artikel ${totalWordCount} kata tapi hanya punya ${h3Count} subjudul (H3). Minimal ${limits.h3_structure.min_h3_count} dibutuhkan.`,
      recommendation: "Tambahkan subjudul untuk memecah artikel jadi bagian yang mudah dipindai pembaca.",
      severity: "medium",
    });
  }

  // --- Fact density (rule-based) ---
  const chunkSize = limits.fact_density.chunk_size_words;
  const chunks = chunkByWordCount(paragraphs, chunkSize);
  let factDensityViolations = 0;

  chunks.forEach((chunk) => {
    const hasSignal = NUMBER_REGEX.test(chunk.text) || QUOTE_REGEX.test(chunk.text);
    NUMBER_REGEX.lastIndex = 0;
    QUOTE_REGEX.lastIndex = 0;

    if (!hasSignal) {
      factDensityViolations++;
      issues.push({
        source: "rule_engine",
        aspect: "fact_density",
        location: { paragraph_index: chunk.startParagraphIndex, excerpt: truncate(chunk.text) },
        message: `Tidak ditemukan angka, data, atau kutipan dalam ~${chunkSize} kata pada bagian ini.`,
        recommendation: "Tambahkan data pendukung atau kutipan narasumber untuk memperkuat kredibilitas bagian ini.",
        severity: "medium",
      });
    }
  });

  // --- Deteksi kutipan untuk human-in-the-loop ---
  const attributionRegex = new RegExp(`\\b(${human_in_the_loop.attribution_keywords.join("|")})\\b`, "i");
  paragraphs.forEach((paragraph, idx) => {
    const quoteMatches = [...paragraph.matchAll(QUOTE_REGEX)];
    if (quoteMatches.length > 0 && attributionRegex.test(paragraph)) {
      quoteMatches.forEach((match) => {
        factsToVerify.push({
          paragraph_index: idx,
          excerpt: truncate(match[1] ?? match[2] ?? ""),
          type: "quote",
          message: human_in_the_loop.verification_message,
        });
      });
    }
  });

  return {
    stats: { lead_word_count: leadWordCount, title_word_count: titleWordCount, total_word_count: totalWordCount, h3_count: h3Count },
    scores: {
      lead_paragraph: leadOk ? 100 : 60,
      fact_density: chunks.length === 0 ? 100 : Math.max(0, 100 - factDensityViolations * 20),
      h3_structure: h3Ok ? 100 : 50,
      title_consistency: titleOk ? 100 : 50,
    },
    issues,
    facts_to_verify: factsToVerify,
  };
}

function chunkByWordCount(paragraphs: string[], size: number) {
  const chunks: { text: string; startParagraphIndex: number }[] = [];
  let buffer: string[] = [];
  let wordCount = 0;
  let startIdx = 0;

  paragraphs.forEach((p, idx) => {
    if (buffer.length === 0) startIdx = idx;
    buffer.push(p);
    wordCount += countWords(p);
    if (wordCount >= size) {
      chunks.push({ text: buffer.join(" "), startParagraphIndex: startIdx });
      buffer = [];
      wordCount = 0;
    }
  });
  if (buffer.length > 0) chunks.push({ text: buffer.join(" "), startParagraphIndex: startIdx });
  return chunks;
}