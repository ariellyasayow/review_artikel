import { useState, useEffect, useRef } from 'react';
import { 
  AlertTriangle, 
  FileText, 
  Search, 
  BarChart2, 
  CheckCircle2, 
  Copy, 
  Check,
  Link as LinkIcon,
  RefreshCw,
  WifiOff,
  Clock,
  Lightbulb,
  Info
} from 'lucide-react';



interface Issue {
  aspect: string;
  issue: string;
  suggestion: string;
  severity: 'major' | 'minor';
  evidence?: string; 
}

interface EvaluationResult {
  score: number;
  recommendation: 'PUBLISH' | 'REVISI_MINOR' | 'REVISI_MAJOR' | 'REJECT'; 
  verdict: string; 
  summary: string;
  issues: Issue[];
  revisedText: string;
  scores: Record<string, number>;
  extractedBody: string;
}

const ASPECT_META: Record<string, { label: string; weight: number; desc: string }> = {
  lead_paragraph:     { label: 'Lead & 5W1H', weight: 0.30, desc: 'Kesesuaian kalimat pertama dengan 5W+1H' },
  fact_density:       { label: 'Kepadatan Fakta', weight: 0.30, desc: 'Angka, statistik, dan kutipan di tiap segmen' },
  h3_structure:       { label: 'Struktur H3', weight: 0.20, desc: 'Subjudul pada artikel >400 kata' },
  title_consistency:  { label: 'Konsistensi Judul', weight: 0.08, desc: 'Kesesuaian judul dengan lead' },
  spelling_puebi:     { label: 'Ejaan & PUEBI', weight: 0.07, desc: 'Tata bahasa baku Indonesia' },
  journalistic_ethics:{ label: 'Etika Jurnalistik', weight: 0.05, desc: 'Deteksi SARA, fitnah, ujaran kebencian' },
};

function fmtScore(n: number): string {
  if (!isFinite(n)) return "0";
  return Number.isInteger(n) ? n.toString() : n.toFixed(2).replace(/\.?0+$/, "");
}

function computeDiff(original: string, revised: string) {
  const ow = original.split(/(\s+)/);
  const rw = revised.split(/(\s+)/);
  const m = ow.length, n = rw.length;
  const lcs = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      lcs[i][j] = ow[i - 1] === rw[j - 1] ? lcs[i - 1][j - 1] + 1 : Math.max(lcs[i - 1][j], lcs[i][j - 1]);
  const stack: { text: string; changed: boolean }[] = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && ow[i - 1] === rw[j - 1]) { stack.push({ text: ow[i - 1], changed: false }); i--; j--; }
    else if (j > 0 && (i === 0 || lcs[i][j - 1] >= lcs[i - 1][j])) { stack.push({ text: rw[j - 1], changed: true }); j--; }
    else { i--; }
  }
  return stack.reverse();
}

export default function App() {
  // State untuk Input
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  
  // State untuk UI
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<'network' | 'timeout' | 'server' | 'unknown' | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  const [loadingTip, setLoadingTip] = useState<string | null>(null);
  const loadingStartRef = useRef<number>(0);

  const handleLoadSample = () => {
    setUrl(''); // Kosongkan URL saat memuat contoh manual
    setTitle('Aturan Baru Jam Operasional Malam di Tikala Resahkan Pedagang');
    setContent(
      'MANADO — Kebijakan baru pemkot manado terkait jam operasional malam di wilayah tikala menuai protes. Tadi malam para pedagang mengeluh karena omset mereka turun drastis hingga 50 juta rupiah.\n\nMenurut salah satu pedagang, aturan ini sangat merugikan rakyat kecil dan polisi terlalu kasar saat menertibkan pasar tadi malam.'
    );
  };

  const loadingSteps = [
    { text: 'Mengekstrak artikel...', desc: 'Membaca konten dari URL' },
    { text: 'Menganalisis aturan jurnalistik...', desc: 'Memeriksa struktur, subjudul, dan fakta' },
    { text: 'Evaluasi semantic oleh AI...', desc: 'Mengecek 5W1H, PUEBI, dan etika via Gemini' },
    { text: 'Menyusun hasil review...', desc: 'Menggabungkan skor dan rekomendasi' },
  ];

  useEffect(() => {
    if (!loading) {
      setLoadingStep(0);
      setLoadingTip(null);
      return;
    }
    const stepTimers = [5000, 15000, 25000].map((t, i) =>
      setTimeout(() => setLoadingStep(i + 1), t)
    );
    const tipTimers = [
      setTimeout(() => setLoadingTip('Proses lebih lama dari perkiraan. Pastikan koneksi internet stabil.'), 18000),
      setTimeout(() => setLoadingTip('Masih memproses... Coba gunakan input manual (copy-paste teks) jika URL bermasalah.'), 30000),
    ];
    return () => { stepTimers.forEach(clearTimeout); tipTimers.forEach(clearTimeout); };
  }, [loading]);

  const handleAnalyze = async () => {
    // Logika Pemilihan Input (Prioritaskan URL jika diisi)
    let finalPayload = '';
    
    if (url.trim() !== '') {
      finalPayload = url.trim();
    } else {
      if (!title.trim() || !content.trim()) {
        return alert('Silakan masukkan Link URL Berita, ATAU isi Judul dan Draf secara lengkap!');
      }
      finalPayload = `${title.trim()}\n\n${content.trim()}`;
    }

    setLoading(true);
    setError(null);
    setErrorType(null);
    setResult(null);
    setLoadingStep(0);
    setLoadingTip(null);
    loadingStartRef.current = Date.now();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000); // Naikkan timeout sedikit

    try {
      const response = await fetch('http://localhost:3000/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: finalPayload }),
        signal: controller.signal,
      });

      // Tangkap Error 422 secara spesifik agar informatif di layar
      if (response.status === 422) {
        throw new Error("Gagal mengekstrak teks. Pastikan link URL yang dimasukkan benar, atau isi draf manual tidak kosong.");
      }
      
      if (!response.ok) {
        throw new Error(`Server merespons dengan status ${response.status}`);
      }

      const backendData = await response.json();

      let rec: 'PUBLISH' | 'REVISI_MINOR' | 'REVISI_MAJOR' | 'REJECT' = 'REJECT';
      if (backendData.verdict === 'layak_terbit') rec = 'PUBLISH';
      else if (backendData.verdict === 'revisi_minor') rec = 'REVISI_MINOR';
      else if (backendData.verdict === 'revisi_mayor') rec = 'REVISI_MAJOR';

      const mappedIssues: Issue[] = backendData.issues.map((i: any) => ({
        aspect: i.aspect.replace(/_/g, ' ').toUpperCase(),
        issue: i.message,
        suggestion: i.recommendation,
        severity: (i.severity === 'critical' || i.severity === 'high') ? 'major' : 'minor',
        evidence: i.location?.excerpt || ''
      }));

      if (backendData.facts_to_verify) {
        backendData.facts_to_verify.forEach((f: any) => {
          mappedIssues.push({
            aspect: `VERIFIKASI FAKTA`,
            issue: f.message,
            suggestion: 'Editor wajib verifikasi silang data/kutipan ini ke sumber asli sebelum tayang.',
            severity: 'major',
            evidence: f.excerpt
          });
        });
      }

      const adaptedData: EvaluationResult = {
        score: backendData.overall_score || 0,
        recommendation: rec,
        verdict: backendData.verdict.replace(/_/g, ' ').toUpperCase(),
        summary: `Evaluasi AI selesai. Ditemukan ${mappedIssues.length} poin yang perlu diperhatikan.`,
        issues: mappedIssues,
        revisedText: backendData.revised_text || "Tidak ada hasil auto-revisi dari AI.",
        scores: backendData.scores || {},
        extractedBody: backendData.extracted_body || content
      };

      setResult(adaptedData);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorType('timeout');
        setError('Analisis memakan waktu terlalu lama. Backend atau AI tidak merespon dalam batas waktu.');
      } else if (err instanceof TypeError && err.message === 'Failed to fetch') {
        setErrorType('network');
        setError('Tidak dapat terhubung ke backend. Pastikan server backend sudah berjalan di http://localhost:3000.');
      } else if (err instanceof Error && err.message.includes('status 500')) {
        setErrorType('server');
        setError('Terjadi kesalahan di server backend. Coba lagi atau periksa console backend.');
      } else {
        setErrorType('unknown');
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi server.');
      }
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (result) {
      navigator.clipboard.writeText(result.revisedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-800 font-sans">
      
      {/* HEADER */}
      <header className="h-14 border-b-[3px] border-primary px-6 flex items-center justify-between bg-white sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded bg-primary flex items-center justify-center text-white text-[10px] font-extrabold tracking-tight leading-none">
            MP
          </div>
          <span className="font-bold text-lg text-primary tracking-tight">
            AI Editorial Assistant
          </span>
        </div>
      </header>

      {/* REGULATION ALERT BANNER */}
      <div className="bg-amber-50 border-b border-amber-200/80 px-6 py-2.5 flex items-center gap-2.5 text-amber-900 text-xs md:text-sm">
        <AlertTriangle size={16} className="text-amber-600 shrink-0" />
        <p>
          <span className="font-semibold">Catatan Regulasi Dewan Pers:</span> AI bertindak sebagai Assistant Editor pemberi rekomendasi. Keputusan akhir publikasi tetap di tangan redaktur manusia.
        </p>
      </div>

      {/* WORKSPACE */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        
        {/* KOLOM KIRI: INPUT */}
        <div className="p-6 flex flex-col h-[calc(100vh-100px)] overflow-y-auto">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="text-primary" size={20} />
            <h2 className="font-bold text-base text-slate-800">Workspace Wartawan</h2>
          </div>

          {/* INPUT URL */}
          <div className="mb-5 p-4 bg-primary/5 border border-primary/15 rounded-lg">
            <label className="flex items-center gap-1.5 text-xs font-bold text-primary/80 mb-2 uppercase tracking-wide">
              <LinkIcon size={14} /> Scan Tautan Berita (URL)
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Paste link berita (contoh: https://manadopost.jawapos.com/...)"
              className="w-full px-3.5 py-2.5 border border-primary/20 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
            />
            <p className="text-[10px] text-primary mt-1">Jika kolom ini diisi, AI akan membaca artikel dari link tersebut dan mengabaikan teks di bawah.</p>
          </div>

          <div className="flex items-center gap-3 mb-5 opacity-60">
            <div className="h-px bg-slate-300 flex-1"></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Atau Tulis Manual</span>
            <div className="h-px bg-slate-300 flex-1"></div>
          </div>

          {/* INPUT TEKS MANUAL */}
          <div className={`space-y-4 flex-1 flex flex-col ${url ? 'opacity-40 pointer-events-none transition-opacity' : 'transition-opacity'}`}>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Judul Artikel</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Masukkan judul..."
                className="w-full px-3.5 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary transition"
              />
            </div>

            <div className="flex-1 flex flex-col">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Draf Isi Artikel (Lead + Body)</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Ketik atau tempel draf artikel di sini..."
                className="w-full min-h-[150px] flex-1 p-3.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary transition resize-none font-sans leading-relaxed"
              ></textarea>
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="flex items-center gap-3 pt-5 mt-2">
            <button
              onClick={handleAnalyze}
              disabled={loading}
              className="flex-1 bg-primary hover:bg-primary-dark disabled:bg-primary/60 text-white font-medium text-sm py-3 px-4 rounded-md flex items-center justify-center gap-2 shadow-md transition cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Menganalisis di Backend...</span>
                </>
              ) : (
                <>
                  <Search size={18} />
                  <span>Analisis & Review Artikel</span>
                </>
              )}
            </button>
            <button
              onClick={handleLoadSample}
              className="px-4 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium text-sm rounded-md transition cursor-pointer"
            >
              Muat Contoh Teks
            </button>
          </div>
        </div>

        {/* KOLOM KANAN: OUTPUT */}
        <div className="bg-slate-50 p-6 flex flex-col h-[calc(100vh-100px)] overflow-y-auto">
          
          {error && !loading && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <div className={`w-14 h-14 bg-white border shadow-sm rounded-xl flex items-center justify-center mb-4 ${
                errorType === 'network' ? 'border-orange-200 text-orange-500' :
                errorType === 'timeout' ? 'border-amber-200 text-amber-500' :
                'border-red-200 text-red-500'
              }`}>
                {errorType === 'network' ? <WifiOff size={28} /> :
                 errorType === 'timeout' ? <Clock size={28} /> :
                 <AlertTriangle size={28} />}
              </div>
              <h3 className="font-bold text-base text-slate-800 mb-1">
                {errorType === 'network' ? 'Koneksi Gagal' :
                 errorType === 'timeout' ? 'Waktu Habis' :
                 errorType === 'server' ? 'Kesalahan Server' :
                 'Analisis Gagal'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs leading-relaxed mb-1">{error}</p>
              <div className="flex items-center gap-2 mt-4">
                <button onClick={handleAnalyze} className="flex items-center gap-1.5 text-xs font-semibold bg-primary text-white px-4 py-2 rounded-md hover:bg-primary-dark transition cursor-pointer">
                  <RefreshCw size={14} />
                  Coba Lagi
                </button>
              </div>
              {errorType === 'network' && (
                <p className="text-[10px] text-slate-400 mt-3 max-w-xs">
                  Pastikan backend sudah dijalankan dengan <code className="bg-slate-100 px-1 rounded text-primary">npm run dev</code> di folder <strong>backend</strong>.
                </p>
              )}
            </div>
          )}

          {!result && !loading && !error && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <div className="w-14 h-14 bg-white border border-slate-200 shadow-sm rounded-xl flex items-center justify-center text-slate-500 mb-4">
                <BarChart2 size={28} />
              </div>
              <h3 className="font-bold text-base text-slate-800 mb-1">Belum Ada Analisis</h3>
              <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                Masukkan Link URL atau draf artikel di workspace kiri dan klik "Analisis & Review Artikel".
              </p>
            </div>
          )}

          {loading && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mb-6"></div>

              <div className="w-full max-w-xs space-y-3 mb-6">
                {loadingSteps.map((step, i) => (
                  <div key={i} className={`flex items-center gap-3 text-left transition-opacity duration-500 ${
                    i === loadingStep ? 'opacity-100' : i < loadingStep ? 'opacity-60' : 'opacity-30'
                  }`}>
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      i < loadingStep ? 'border-green-500 bg-green-50' :
                      i === loadingStep ? 'border-primary animate-pulse' : 'border-slate-300'
                    }`}>
                      {i < loadingStep ? (
                        <Check size={12} className="text-green-600" />
                      ) : i === loadingStep ? (
                        <div className="w-2 h-2 rounded-full bg-primary"></div>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-xs font-medium ${i === loadingStep ? 'text-primary' : 'text-slate-500'}`}>
                        {step.text}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="w-full max-w-xs bg-slate-200 rounded-full h-1 mb-4 overflow-hidden">
                <div
                  className="bg-primary h-full rounded-full transition-all duration-700 ease-out"
                  style={{ width: `${Math.min((loadingStep + 1) * 25, 100)}%` }}
                ></div>
              </div>

              <p className="text-xs text-slate-500 mb-1">
                {loadingStep < 2 ? 'Biasanya selesai dalam 15-30 detik' : 'Hampir selesai...'}
              </p>

              {loadingTip && (
                <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-left max-w-xs mt-2">
                  <Lightbulb size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-amber-800 leading-relaxed">{loadingTip}</p>
                </div>
              )}
            </div>
          )}

          {result && !loading && (
            <div className="space-y-6 animate-fadeIn">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">Keputusan Redaksional</span>
                  <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                    result.recommendation === 'PUBLISH' ? 'bg-green-100 text-green-800' : 
                    result.recommendation === 'REJECT' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    <CheckCircle2 size={14} />
                    {result.verdict}
                  </div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed max-w-md">{result.summary}</p>
                </div>
                <div className="text-right pl-4 border-l border-slate-100">
                  <div className="text-3xl font-black text-primary">{result.score}</div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Skor / 100</div>
                </div>
              </div>

              {/* SKOR BREAKDOWN */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                  Rincian Skor Per Aspek
                </h4>
                <div className="space-y-2.5">
                  {Object.entries(ASPECT_META).map(([key, meta]) => {
                    const score = result.scores[key];
                    if (score === undefined) return null;
                    return (
                      <div key={key}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-700">{meta.label}</span>
                          <span className="font-bold text-slate-800">{fmtScore(score)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${fmtScore(score)}%`,
                                backgroundColor: score >= 80 ? '#16a34a' : score >= 60 ? '#d97706' : '#dc2626'
                              }}
                            ></div>
                          </div>
                          <span className="text-[10px] text-slate-400 w-8 text-right">{fmtScore(meta.weight * 100)}%</span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">{meta.desc}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <Info size={11} />
                  <span>Skor akhir = rata-rata tertimbang dari seluruh aspek</span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                  Temuan Masalah & Verifikasi ({result.issues.length})
                </h4>
                <div className="space-y-2.5">
                  {result.issues.length === 0 ? (
                    <div className="text-xs text-slate-500 bg-white p-4 rounded-lg border border-slate-200 text-center">
                      Tidak ada masalah ditemukan. Artikel sudah optimal.
                    </div>
                  ) : (
                    result.issues.map((item, index) => (
                      <div key={index} className="bg-white p-4 rounded-lg border border-slate-200 text-xs shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-slate-700">{item.aspect}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            item.severity === 'major' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                          }`}>
                            {item.severity === 'major' ? 'PENTING' : 'MINOR'}
                          </span>
                        </div>
                        <p className="text-slate-600 mb-2"><span className="font-medium text-slate-800">Masalah:</span> {item.issue}</p>
                        {item.evidence && (
                          <p className="text-slate-500 italic mb-2 border-l-2 border-slate-200 pl-2">"{item.evidence}"</p>
                        )}
                          <div className="bg-primary/5 p-2 rounded text-primary font-medium">
                          💡 Saran: {item.suggestion}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Hasil Auto-Revisi AI
                  </h4>
                  <button onClick={handleCopy} className="text-xs flex items-center gap-1 text-primary hover:text-primary-dark font-semibold transition cursor-pointer">
                    {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
                    {copied ? 'Tersalin!' : 'Salin Teks'}
                  </button>
                </div>
                <div className="bg-white p-4 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed font-serif shadow-sm whitespace-pre-wrap">
                  {result.extractedBody && result.revisedText !== result.extractedBody ? (
                    (() => {
                      const segments = computeDiff(result.extractedBody, result.revisedText);
                      return segments.map((seg, i) =>
                        seg.changed
                          ? <span key={i} className="bg-green-100 text-green-800 rounded px-0.5">{seg.text}</span>
                          : <span key={i}>{seg.text}</span>
                      );
                    })()
                  ) : (
                    result.revisedText
                  )}
                </div>
                {result.extractedBody && result.revisedText !== result.extractedBody && (
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                    <Info size={10} /> Teks hijau = hasil revisi yang diubah AI
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}