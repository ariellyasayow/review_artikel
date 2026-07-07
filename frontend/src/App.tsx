import { useState } from 'react';
import { 
  AlertTriangle, 
  FileText, 
  Search, 
  BarChart2, 
  CheckCircle2, 
  Copy, 
  Check,
  Link as LinkIcon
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

  const handleLoadSample = () => {
    setUrl(''); // Kosongkan URL saat memuat contoh manual
    setTitle('Aturan Baru Jam Operasional Malam di Tikala Resahkan Pedagang');
    setContent(
      'MANADO — Kebijakan baru pemkot manado terkait jam operasional malam di wilayah tikala menuai protes. Tadi malam para pedagang mengeluh karena omset mereka turun drastis hingga 50 juta rupiah.\n\nMenurut salah satu pedagang, aturan ini sangat merugikan rakyat kecil dan polisi terlalu kasar saat menertibkan pasar tadi malam.'
    );
  };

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
    setResult(null);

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
        revisedText: backendData.revised_text || "Tidak ada hasil auto-revisi dari AI."
      };

      setResult(adaptedData);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('Analisis memakan waktu terlalu lama. Pastikan Backend menyala dan ada koneksi internet.');
      } else {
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
      <header className="h-14 border-b border-slate-200 px-6 flex items-center justify-between bg-white sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <span className="font-bold text-lg text-blue-900 tracking-tight">
            Manado Post AI Editorial Assistant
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
            <FileText className="text-blue-700" size={20} />
            <h2 className="font-bold text-base text-slate-800">Workspace Wartawan</h2>
          </div>

          {/* INPUT URL */}
          <div className="mb-5 p-4 bg-blue-50/50 border border-blue-100 rounded-lg">
            <label className="flex items-center gap-1.5 text-xs font-bold text-blue-800 mb-2 uppercase tracking-wide">
              <LinkIcon size={14} /> Scan Tautan Berita (URL)
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Paste link berita (contoh: https://manadopost.jawapos.com/...)"
              className="w-full px-3.5 py-2.5 border border-blue-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition"
            />
            <p className="text-[10px] text-blue-600 mt-1">Jika kolom ini diisi, AI akan membaca artikel dari link tersebut dan mengabaikan teks di bawah.</p>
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
                className="w-full px-3.5 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
              />
            </div>

            <div className="flex-1 flex flex-col">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Draf Isi Artikel (Lead + Body)</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Ketik atau tempel draf artikel di sini..."
                className="w-full min-h-[150px] flex-1 p-3.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition resize-none font-sans leading-relaxed"
              ></textarea>
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="flex items-center gap-3 pt-5 mt-2">
            <button
              onClick={handleAnalyze}
              disabled={loading}
              className="flex-1 bg-blue-900 hover:bg-blue-800 disabled:bg-blue-900/60 text-white font-medium text-sm py-3 px-4 rounded-md flex items-center justify-center gap-2 shadow-md transition cursor-pointer"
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
              <div className="w-14 h-14 bg-white border border-red-200 shadow-sm rounded-xl flex items-center justify-center text-red-500 mb-4">
                <AlertTriangle size={28} />
              </div>
              <h3 className="font-bold text-base text-slate-800 mb-1">Analisis Gagal</h3>
              <p className="text-xs text-slate-500 max-w-xs leading-relaxed">{error}</p>
              <button onClick={handleAnalyze} className="mt-4 text-xs font-semibold text-blue-700 hover:text-blue-900 transition cursor-pointer">
                Coba lagi
              </button>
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
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <div className="w-10 h-10 border-4 border-blue-900 border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-sm font-medium text-slate-600">Sedang mengevaluasi artikel...</p>
              <p className="text-xs text-slate-400 mt-1">Mengirim data ke Fastify & Gemini AI</p>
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
                  <div className="text-3xl font-black text-blue-900">{result.score}</div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Skor / 100</div>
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
                        <div className="bg-blue-50/60 p-2 rounded text-blue-900 font-medium">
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
                  <button onClick={handleCopy} className="text-xs flex items-center gap-1 text-blue-700 hover:text-blue-900 font-semibold transition cursor-pointer">
                    {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
                    {copied ? 'Tersalin!' : 'Salin Teks'}
                  </button>
                </div>
                <div className="bg-white p-4 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed font-serif shadow-sm whitespace-pre-line">
                  {result.revisedText}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}