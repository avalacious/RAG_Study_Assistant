"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Upload,
  FileText,
  Send,
  Sparkles,
  Copy,
  Check,
  Loader2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  GraduationCap,
  Target,
  FileSpreadsheet,
  Network,
  X,
  Plus,
  RefreshCw,
  History,
} from "lucide-react";

type TabKey = "chat" | "teach" | "weakspots" | "exam" | "mindmap";
type AnswerMode = "normal" | "eli10" | "exam";

type Message = {
  role: "user" | "assistant";
  content: string;
  mode?: AnswerMode;
};

type IndexedDoc = {
  filename: string;
  pages: number;
  chunks: number;
};

type TeachBackResult = {
  score: number;
  verdict: string;
  got_right: string[];
  missed_or_wrong: string[];
  key_detail_to_memorize: string;
  pages_referenced: number[];
};

type QuizQuestion = {
  topic?: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  page: number;
};

type ExamQuestion = {
  question: string;
  key_point: string;
  page: number;
};

type CoverageItem = {
  topic: string;
  pages: string;
  priority: "High" | "Medium" | "Low";
  reason: string;
};

type ExamPredictorResult = {
  two_mark: ExamQuestion[];
  five_mark: ExamQuestion[];
  ten_mark: ExamQuestion[];
  coverage_checklist: CoverageItem[];
};

type MindMapResult = {
  title: string;
  mermaid_code: string;
  key_connections: string[];
};

type StudySession = {
  id: string;
  title: string;
  updatedAt: number;
  indexedDoc: IndexedDoc | null;
  messages: Message[];
  weakTopics: string[];
  examResult: ExamPredictorResult | null;
  mindMapResult: MindMapResult | null;
};

declare global {
  interface Window {
    mermaid?: {
      initialize: (config: Record<string, unknown>) => void;
      render: (id: string, code: string) => Promise<{ svg: string }>;
    };
  }
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : "");

const SESSIONS_STORAGE_KEY = "rag_study_sessions_v1";

const STARTER_PROMPTS = [
  "Summarize the key concepts from these notes",
  "List the most important definitions with page numbers",
  "Generate 5 exam-style questions from this PDF",
  "Explain the main topics in simple terms",
];

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: "chat", label: "Chat", icon: <MessageSquare className="h-3.5 w-3.5" /> },
  { key: "teach", label: "Teach Back", icon: <GraduationCap className="h-3.5 w-3.5" /> },
  { key: "weakspots", label: "Weak Spots", icon: <Target className="h-3.5 w-3.5" /> },
  { key: "exam", label: "Exam Predictor", icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
  { key: "mindmap", label: "Mind Map", icon: <Network className="h-3.5 w-3.5" /> },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<TabKey>("chat");
  const [answerMode, setAnswerMode] = useState<AnswerMode>("normal");

  // Session & History State
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("default");

  // Upload & Document State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: "idle" | "loading" | "success" | "error";
    text: string;
  }>({ type: "idle", text: "" });
  const [indexedDoc, setIndexedDoc] = useState<IndexedDoc | null>(null);

  // Chat State
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Feature 1: Teach Me Back (Feynman Mode)
  const [teachTopic, setTeachTopic] = useState("");
  const [teachExplanation, setTeachExplanation] = useState("");
  const [teachLoading, setTeachLoading] = useState(false);
  const [teachResult, setTeachResult] = useState<TeachBackResult | null>(null);
  const [teachError, setTeachError] = useState("");

  // Feature 2: Weak-Spot Tracker & Smart Re-Test
  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [newWeakTopic, setNewWeakTopic] = useState("");
  const [retestLoading, setRetestLoading] = useState(false);
  const [retestQuiz, setRetestQuiz] = useState<QuizQuestion[]>([]);
  const [retestAnswers, setRetestAnswers] = useState<Record<number, number>>({});
  const [retestError, setRetestError] = useState("");

  // Feature 3: Exam Question Predictor
  const [syllabusInput, setSyllabusInput] = useState("");
  const [examLoading, setExamLoading] = useState(false);
  const [examResult, setExamResult] = useState<ExamPredictorResult | null>(null);
  const [examError, setExamError] = useState("");

  // Feature 4: Interactive Mind Map (Mermaid)
  const [mindMapFocus, setMindMapFocus] = useState("");
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [mindMapResult, setMindMapResult] = useState<MindMapResult | null>(null);
  const [mindMapSvg, setMindMapSvg] = useState("");
  const [mindMapError, setMindMapError] = useState("");

  // Feature 6: Side-by-Side PDF Citation Viewer
  const [viewerPage, setViewerPage] = useState<number | null>(null);
  const [viewerSnippet, setViewerSnippet] = useState<string>("");
  const [viewerNotice, setViewerNotice] = useState<string>("");
  const [viewerSnippetLoading, setViewerSnippetLoading] = useState(false);
  const activePageRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const getSessionId = useCallback(() => currentSessionId || "default", [currentSessionId]);

  // Fix #6: Quota-safe localStorage helper
  const safeSaveSessions = useCallback((list: StudySession[]) => {
    if (typeof window === "undefined") return;
    let trimmed = list.slice(0, 20);
    while (trimmed.length > 0) {
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
        return;
      } catch {
        // Quota exceeded: drop the oldest session and retry
        trimmed = trimmed.slice(0, -1);
      }
    }
  }, []);

  const persistSessions = useCallback(
    (updated: StudySession[]) => {
      setSessions(updated);
      safeSaveSessions(updated);
    },
    [safeSaveSessions]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (raw) {
        const parsed: StudySession[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          const latest = parsed[0];
          setCurrentSessionId(latest.id);
          setIndexedDoc(latest.indexedDoc);
          setMessages(latest.messages || []);
          setWeakTopics(latest.weakTopics || []);
          setExamResult(latest.examResult || null);
          setMindMapResult(latest.mindMapResult || null);
          return;
        }
      }
    } catch {
      // ignore corrupted storage
    }

    const legacyId = localStorage.getItem("rag_session_id") || crypto.randomUUID();
    localStorage.setItem("rag_session_id", legacyId);
    setCurrentSessionId(legacyId);
  }, []);

  useEffect(() => {
    if (!currentSessionId || currentSessionId === "default") return;
    if (!indexedDoc && messages.length === 0 && !examResult && !mindMapResult) return;

    setSessions((prev) => {
      const title =
        indexedDoc?.filename ||
        (messages[0]?.content ? messages[0].content.slice(0, 38) : "Untitled Study Session");

      const entry: StudySession = {
        id: currentSessionId,
        title,
        updatedAt: Date.now(),
        indexedDoc,
        messages,
        weakTopics,
        examResult,
        mindMapResult,
      };

      const others = prev.filter((s) => s.id !== currentSessionId);
      const next = [entry, ...others].slice(0, 20);
      safeSaveSessions(next);
      return next;
    });
  }, [currentSessionId, indexedDoc, messages, weakTopics, examResult, mindMapResult, safeSaveSessions]);

  const handleNewSession = () => {
    const newId = crypto.randomUUID();
    if (typeof window !== "undefined") {
      localStorage.setItem("rag_session_id", newId);
    }
    setCurrentSessionId(newId);
    setSelectedFile(null);
    setIndexedDoc(null);
    setUploadStatus({ type: "idle", text: "" });
    setMessages([]);
    setQuestion("");
    setTeachTopic("");
    setTeachExplanation("");
    setTeachResult(null);
    setTeachError("");
    setWeakTopics([]);
    setRetestQuiz([]);
    setRetestAnswers({});
    setRetestError("");
    setSyllabusInput("");
    setExamResult(null);
    setExamError("");
    setMindMapFocus("");
    setMindMapResult(null);
    setMindMapSvg("");
    setMindMapError("");
    setViewerPage(null);
    setViewerNotice("");
    setActiveTab("chat");
  };

  const handleSelectSession = (session: StudySession) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("rag_session_id", session.id);
    }
    setCurrentSessionId(session.id);
    setSelectedFile(null);
    setIndexedDoc(session.indexedDoc);
    setUploadStatus(
      session.indexedDoc
        ? { type: "success", text: "Restored previous PDF session." }
        : { type: "idle", text: "" }
    );
    setMessages(session.messages || []);
    setWeakTopics(session.weakTopics || []);
    setExamResult(session.examResult || null);
    setMindMapResult(session.mindMapResult || null);
    setMindMapSvg("");
    setTeachResult(null);
    setRetestQuiz([]);
    setRetestAnswers({});
    setViewerPage(null);
    setViewerNotice("");
    setActiveTab("chat");
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    const remaining = sessions.filter((s) => s.id !== sessionId);
    persistSessions(remaining);

    if (sessionId === currentSessionId) {
      if (remaining.length > 0) {
        handleSelectSession(remaining[0]);
      } else {
        handleNewSession();
      }
    }
  };

  const addWeakTopic = (topic: string) => {
    const clean = topic.trim();
    if (!clean) return;
    if (!weakTopics.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setWeakTopics([...weakTopics, clean]);
    }
  };

  const removeWeakTopic = (topic: string) => {
    const clean = topic.trim().toLowerCase();
    setWeakTopics(weakTopics.filter((t) => t.toLowerCase() !== clean));
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  // Fix #2: Cold-start / 404 detection + race-condition guard
  const openCitation = async (pageNum: number) => {
    activePageRef.current = pageNum;
    setViewerPage(pageNum);
    setViewerSnippet("");
    setViewerNotice("");
    setViewerSnippetLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/page/${getSessionId()}/${pageNum}`);
      if (activePageRef.current !== pageNum) return;
      if (res.status === 404) {
        setViewerNotice(
          "This session's PDF is no longer on the server (e.g. after a restart). Re-upload the PDF to view slides or ask new questions."
        );
      } else if (res.ok) {
        const data = await res.json();
        setViewerSnippet(data.text || "");
      }
    } catch {
      if (activePageRef.current === pageNum) {
        setViewerSnippet("");
        setViewerNotice("Could not reach the backend to load this page snippet.");
      }
    } finally {
      if (activePageRef.current === pageNum) setViewerSnippetLoading(false);
    }
  };

  const renderWithCitations = (text: string) => {
    const parts = text.split(/(\[Page\s+\d+(?:\s*[-,]\s*\d+)*\])/gi);
    return parts.map((part, idx) => {
      const match = part.match(/^\[Page\s+(\d+)/i);
      if (match) {
        const pageNum = parseInt(match[1], 10);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => openCitation(pageNum)}
            className="mx-0.5 inline-flex items-center rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/30 hover:text-white transition"
            title={`Jump to Page ${pageNum}`}
          >
            {part}
          </button>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadStatus({ type: "error", text: "Please select a valid .pdf file." });
      return;
    }
    setSelectedFile(file);
    setUploadStatus({ type: "idle", text: "" });
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setUploadStatus({ type: "error", text: "Please select a PDF file first." });
      return;
    }

    let targetSessionId = currentSessionId;
    if (indexedDoc && indexedDoc.filename !== selectedFile.name) {
      targetSessionId = crypto.randomUUID();
      setCurrentSessionId(targetSessionId);
      setMessages([]);
      setExamResult(null);
      setMindMapResult(null);
      setMindMapSvg("");
      setWeakTopics([]);
      setTeachResult(null);
      if (typeof window !== "undefined") {
        localStorage.setItem("rag_session_id", targetSessionId);
      }
    }

    setUploading(true);
    setUploadStatus({
      type: "loading",
      text: "Extracting text, chunking, and building embeddings...",
    });

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("session_id", targetSessionId);

      const res = await fetch(`${API_BASE_URL}/api/upload`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setUploadStatus({ type: "error", text: data.detail || "Upload failed." });
      } else {
        setIndexedDoc({
          filename: data.filename,
          pages: data.pages_extracted,
          chunks: data.chunks_created,
        });
        setSelectedFile(null); // Fix #4: reset file input cleanly after indexing
        setUploadStatus({
          type: "success",
          text: "Ready! All 6 study modes are unlocked.",
        });
      }
    } catch {
      setUploadStatus({
        type: "error",
        text: "Could not reach the API. Make sure FastAPI is running on port 8000.",
      });
    } finally {
      setUploading(false);
    }
  };

  // Chat (with Answer Mode Switcher + Conversation History)
  const sendQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || asking) return;

    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, { role: "user", content: trimmed, mode: answerMode }]);
    setQuestion("");
    setAsking(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/ask-mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          mode: answerMode,
          top_k: 8,
          session_id: getSessionId(),
          history: historyPayload,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data.detail || "Failed to get an answer."}` },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.answer, mode: answerMode },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Could not reach the backend API. Make sure uvicorn is running on `http://127.0.0.1:8000`.",
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(question);
  };

  const handleCopy = async (text: string, idx: number) => {
    await navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  const handleTeachBack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teachTopic.trim() || !teachExplanation.trim() || !indexedDoc) return;
    setTeachLoading(true);
    setTeachError("");
    setTeachResult(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/teach-back`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: teachTopic.trim(),
          explanation: teachExplanation.trim(),
          session_id: getSessionId(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTeachError(data.detail || "Failed to grade explanation.");
      } else {
        setTeachResult(data);
        if (typeof data.score === "number" && data.score >= 0 && data.score < 7) {
          addWeakTopic(teachTopic.trim());
        } else if (typeof data.score === "number" && data.score >= 7) {
          removeWeakTopic(teachTopic.trim());
        }
      }
    } catch {
      setTeachError("Could not reach the backend API.");
    } finally {
      setTeachLoading(false);
    }
  };

  const handleGenerateRetest = async () => {
    if (weakTopics.length === 0 || !indexedDoc) return;
    setRetestLoading(true);
    setRetestError("");
    setRetestQuiz([]);
    setRetestAnswers({});

    try {
      const res = await fetch(`${API_BASE_URL}/api/weak-spot-quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weak_topics: weakTopics,
          session_id: getSessionId(),
          count: Math.min(Math.max(weakTopics.length, 3), 8),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRetestError(data.detail || "Failed to generate re-test quiz.");
      } else {
        setRetestQuiz(data.quiz || []);
      }
    } catch {
      setRetestError("Could not reach the backend API.");
    } finally {
      setRetestLoading(false);
    }
  };

  const handleExamPredict = async () => {
    if (!indexedDoc) return;
    setExamLoading(true);
    setExamError("");
    setExamResult(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/exam-predictor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: getSessionId(),
          syllabus_or_pyqs: syllabusInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExamError(data.detail || "Failed to predict exam questions.");
      } else {
        setExamResult(data);
      }
    } catch {
      setExamError("Could not reach the backend API.");
    } finally {
      setExamLoading(false);
    }
  };

  const renderMermaidCode = useCallback(async (code: string) => {
    const loadScript = () =>
      new Promise<void>((resolve, reject) => {
        if (window.mermaid) return resolve();
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js";
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Could not load Mermaid renderer"));
        document.head.appendChild(script);
      });

    await loadScript();
    if (!window.mermaid) throw new Error("Mermaid unavailable");
    window.mermaid.initialize({ startOnLoad: false, theme: "dark", securityLevel: "loose" });
    const id = `mindmap-${Date.now()}`;
    const { svg } = await window.mermaid.render(id, code);
    setMindMapSvg(svg);
  }, []);

  // Fix #5: Auto-render restored Mind Map SVG when switching to the Mind Map tab
  useEffect(() => {
    if (activeTab === "mindmap" && mindMapResult?.mermaid_code && !mindMapSvg && !mindMapLoading) {
      renderMermaidCode(mindMapResult.mermaid_code).catch(() => {
        // Keep raw mermaid_code fallback visible if rendering fails
      });
    }
  }, [activeTab, mindMapResult, mindMapSvg, mindMapLoading, renderMermaidCode]);

  const handleGenerateMindMap = async () => {
    if (!indexedDoc) return;
    setMindMapLoading(true);
    setMindMapError("");
    setMindMapResult(null);
    setMindMapSvg("");

    try {
      const res = await fetch(`${API_BASE_URL}/api/mind-map`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: getSessionId(),
          focus_topic: mindMapFocus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMindMapError(data.detail || "Failed to generate mind map.");
      } else {
        setMindMapResult(data);
        try {
          await renderMermaidCode(data.mermaid_code);
        } catch {
          setMindMapError("Diagram syntax generated, but visual render failed. Showing raw code below.");
        }
      }
    } catch {
      setMindMapError("Could not reach the backend API.");
    } finally {
      setMindMapLoading(false);
    }
  };

  const renderCitedChildren = (children?: React.ReactNode) =>
    Array.isArray(children)
      ? children.map((child, i) =>
          typeof child === "string" ? <span key={i}>{renderWithCitations(child)}</span> : child
        )
      : typeof children === "string"
      ? renderWithCitations(children)
      : children;

  const markdownComponents = {
    p: ({ children }: { children?: React.ReactNode }) => (
      <p className="leading-relaxed">{renderCitedChildren(children)}</p>
    ),
    li: ({ children }: { children?: React.ReactNode }) => (
      <li className="leading-relaxed">{renderCitedChildren(children)}</li>
    ),
    td: ({ children }: { children?: React.ReactNode }) => (
      <td className="border border-white/10 px-2.5 py-1.5">{renderCitedChildren(children)}</td>
    ),
    h3: ({ children }: { children?: React.ReactNode }) => (
      <h3 className="text-sm font-semibold text-white pt-1">{renderCitedChildren(children)}</h3>
    ),
    strong: ({ children }: { children?: React.ReactNode }) => (
      <strong className="font-semibold text-white">{renderCitedChildren(children)}</strong>
    ),
  };

  const NoPdfBanner = () => (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>Upload and index a PDF in the left sidebar first to unlock this mode.</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col md:flex-row selection:bg-indigo-500/30">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-indigo-600/10 blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 h-80 w-80 rounded-full bg-violet-600/10 blur-[120px]" />
      </div>

      {/* Left Sidebar */}
      <aside className="relative z-10 w-full md:w-[300px] border-b md:border-b-0 md:border-r border-white/10 bg-zinc-950/70 backdrop-blur-xl p-5 flex flex-col gap-4 shrink-0 md:h-screen md:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 shrink-0">
              <BookOpen className="h-4.5 w-4.5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-white truncate">
                RAG Study Assistant
              </h1>
              <p className="text-[11px] text-zinc-400">6-Mode AI Study Suite</p>
            </div>
          </div>
          <button
            onClick={handleNewSession}
            title="Start New PDF / Chat"
            className="rounded-lg border border-white/10 bg-white/[0.04] hover:bg-indigo-600 hover:border-indigo-500 p-1.5 text-zinc-300 hover:text-white transition shrink-0"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Upload Zone */}
        <div className="flex flex-col gap-2.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Source Document
          </span>
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilePick(e.dataTransfer.files?.[0] || null);
            }}
            className={`group cursor-pointer rounded-2xl border border-dashed p-4 text-center transition-all ${
              isDragging
                ? "border-indigo-400 bg-indigo-500/10"
                : "border-white/15 bg-white/[0.02] hover:border-indigo-500/50 hover:bg-white/[0.04]"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
            />
            <div className="mx-auto mb-2 h-9 w-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center group-hover:scale-105 transition">
              <Upload className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="text-xs font-medium text-zinc-200 truncate">
              {selectedFile ? selectedFile.name : "Drop your PDF here"}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {selectedFile
                ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB • Click to change`
                : "or click to browse files"}
            </p>
          </div>

          <button
            onClick={handleUpload}
            disabled={uploading || !selectedFile}
            className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 disabled:shadow-none transition flex items-center justify-center gap-2"
          >
            {uploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Indexing PDF...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Process & Index PDF
              </>
            )}
          </button>

          <AnimatePresence mode="wait">
            {uploadStatus.type !== "idle" && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 leading-relaxed ${
                  uploadStatus.type === "error"
                    ? "border-red-500/30 bg-red-500/10 text-red-300"
                    : uploadStatus.type === "success"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-indigo-500/30 bg-indigo-500/10 text-indigo-300"
                }`}
              >
                {uploadStatus.type === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                ) : uploadStatus.type === "success" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                ) : (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 mt-0.5 animate-spin" />
                )}
                <span>{uploadStatus.text}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* History / Earlier Chats Area */}
        <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Earlier Chats & PDFs
            </span>
            <span className="text-[10px] text-zinc-500">{sessions.length}</span>
          </div>

          {sessions.length === 0 ? (
            <p className="text-[11px] text-zinc-500 py-2">
              Previous PDFs and chats will appear here automatically.
            </p>
          ) : (
            <div className="space-y-1.5 overflow-y-auto pr-0.5 max-h-56 md:max-h-none md:flex-1">
              {sessions.map((s) => {
                const isActive = s.id === currentSessionId;
                return (
                  <div
                    key={s.id}
                    onClick={() => handleSelectSession(s)}
                    className={`group cursor-pointer rounded-xl border px-2.5 py-2 flex items-center gap-2 transition ${
                      isActive
                        ? "border-indigo-500/40 bg-indigo-500/15 text-white"
                        : "border-white/5 bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300"
                    }`}
                  >
                    <FileText
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? "text-indigo-300" : "text-zinc-500"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{s.title}</p>
                      <p className="text-[10px] text-zinc-500 truncate">
                        {s.indexedDoc ? `${s.indexedDoc.pages}p • ` : ""}
                        {s.messages.length} msg{s.messages.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, s.id)}
                      title="Delete session"
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-zinc-500 hover:text-red-400 transition"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-white/10">
          <button
            onClick={() => setMessages([])}
            disabled={messages.length === 0}
            className="w-full rounded-xl border border-white/10 hover:bg-white/5 disabled:opacity-40 px-3 py-2 text-xs text-zinc-300 flex items-center justify-center gap-2 transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Current Chat
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="relative z-10 flex-1 flex flex-col h-[calc(100vh-140px)] md:h-screen min-w-0">
        {/* Top Bar with 5 Feature Tabs */}
        <header className="border-b border-white/10 bg-zinc-950/60 backdrop-blur-md px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
          <nav className="flex items-center gap-1.5">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                  activeTab === tab.key
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.key === "weakspots" && weakTopics.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-500/20 px-1.5 py-0 text-[10px] text-amber-300">
                    {weakTopics.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-indigo-300 shrink-0">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                indexedDoc ? "bg-emerald-400" : "bg-zinc-500"
              }`}
            />
            {indexedDoc ? indexedDoc.filename : "No PDF"}
          </span>
        </header>

        {/* TAB 1: CHAT + ANSWER MODE SWITCHER */}
        {activeTab === "chat" && (
          <>
            <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
              <div className="mx-auto max-w-3xl space-y-6">
                {messages.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col items-center justify-center text-center py-10 md:py-16"
                  >
                    <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 border border-indigo-500/30 flex items-center justify-center mb-5">
                      <Sparkles className="h-7 w-7 text-indigo-400" />
                    </div>
                    <h2 className="text-2xl font-semibold tracking-tight text-white">
                      What would you like to study?
                    </h2>
                    <p className="text-sm text-zinc-400 mt-2 max-w-md">
                      Switch between Normal, ELI10, and Exam modes below—or click any{" "}
                      <span className="text-indigo-300">[Page X]</span> badge to jump straight to that slide.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-8 w-full max-w-xl">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => sendQuestion(prompt)}
                          className="text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-indigo-500/40 px-4 py-3 text-xs text-zinc-300 transition"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ) : (
                  messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] md:max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          msg.role === "user"
                            ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                            : "bg-white/[0.04] text-zinc-100 border border-white/10"
                        }`}
                      >
                        {msg.role === "assistant" && msg.mode && msg.mode !== "normal" && (
                          <span className="mb-2 inline-block rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-indigo-300">
                            {msg.mode === "eli10" ? "ELI10 Mode" : "Exam Answer Mode"}
                          </span>
                        )}
                        {msg.role === "assistant" ? (
                          <div className="space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-white [&_code]:rounded [&_code]:bg-zinc-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-xs [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-white/15 [&_th]:bg-white/5 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={markdownComponents}
                            >
                              {msg.content}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        )}
                        {msg.role === "assistant" && (
                          <button
                            onClick={() => handleCopy(msg.content, idx)}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition"
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" /> Copy
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
                {asking && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl px-4 py-3 text-sm bg-white/[0.04] text-zinc-400 border border-white/10 flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                      Generating {answerMode === "eli10" ? "simple analogy" : answerMode === "exam" ? "exam answer" : "cited answer"}...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            </div>

            <div className="border-t border-white/10 bg-zinc-950/70 backdrop-blur-xl px-4 md:px-8 py-3 shrink-0">
              <div className="mx-auto max-w-3xl space-y-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: "normal", label: "Normal" },
                      { key: "eli10", label: "ELI10" },
                      { key: "exam", label: "Exam Answer" },
                    ] as { key: AnswerMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setAnswerMode(m.key)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border transition ${
                        answerMode === m.key
                          ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-200"
                          : "border-white/10 bg-white/[0.02] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={handleAsk}
                  className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 focus-within:border-indigo-500/60 transition"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={`Ask in ${answerMode.toUpperCase()} mode...`}
                    className="flex-1 bg-transparent px-3 py-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-800 disabled:text-zinc-500 p-2.5 text-white transition"
                    aria-label="Send question"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: TEACH ME BACK (FEYNMAN MODE) */}
        {activeTab === "teach" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white">Teach Me Back (Feynman Mode)</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Explain a topic from your PDF in your own words. AI grades it against the exact slides—and adds low-scoring topics (&lt;7/10) to your Weak Spots tracker (auto-clearing them once you score 7/10+).
                </p>
              </div>

              {!indexedDoc && <NoPdfBanner />}

              <form onSubmit={handleTeachBack} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Topic Name</label>
                  <input
                    type="text"
                    value={teachTopic}
                    onChange={(e) => setTeachTopic(e.target.value)}
                    placeholder="e.g. Client-Server Architecture"
                    className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Your Explanation</label>
                  <textarea
                    rows={5}
                    value={teachExplanation}
                    onChange={(e) => setTeachExplanation(e.target.value)}
                    placeholder="Explain how it works in your own words..."
                    className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!indexedDoc || teachLoading || !teachTopic.trim() || !teachExplanation.trim()}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 px-5 py-2.5 text-sm font-medium text-white flex items-center gap-2 transition"
                >
                  {teachLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
                  Grade My Explanation
                </button>
              </form>

              {teachError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  {teachError}
                </div>
              )}

              {teachResult && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-zinc-400">Feynman Score</p>
                      <p className="text-sm text-zinc-200 mt-1">{teachResult.verdict}</p>
                    </div>
                    <div
                      className={`h-14 w-14 rounded-2xl border flex items-center justify-center text-xl font-bold shrink-0 ${
                        teachResult.score >= 7
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {teachResult.score}/10
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                      <p className="text-xs font-semibold text-emerald-300 mb-2">What you got right</p>
                      <ul className="space-y-1.5 text-xs text-zinc-200 list-disc pl-4">
                        {teachResult.got_right.map((item, i) => (
                          <li key={i}>{renderWithCitations(item)}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5">
                      <p className="text-xs font-semibold text-amber-300 mb-2">Missed or wrong</p>
                      <ul className="space-y-1.5 text-xs text-zinc-200 list-disc pl-4">
                        {teachResult.missed_or_wrong.map((item, i) => (
                          <li key={i}>{renderWithCitations(item)}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {teachResult.key_detail_to_memorize && (
                    <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5">
                      <p className="text-[11px] uppercase tracking-wider text-indigo-300 font-semibold">
                        One Detail to Memorize
                      </p>
                      <p className="text-sm text-white mt-1">
                        {renderWithCitations(teachResult.key_detail_to_memorize)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: WEAK-SPOT TRACKER & SMART RE-TEST */}
        {activeTab === "weakspots" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white">Weak-Spot Tracker & Smart Re-Test</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Topics you scored low on in Teach Back appear here automatically. You can also add tricky topics manually and launch a targeted mini-quiz.
                </p>
              </div>

              {!indexedDoc && <NoPdfBanner />}

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addWeakTopic(newWeakTopic);
                    setNewWeakTopic("");
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newWeakTopic}
                    onChange={(e) => setNewWeakTopic(e.target.value)}
                    placeholder="Add a weak topic (e.g. HTML Formatting Tags)..."
                    className="flex-1 rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs text-white flex items-center gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </form>

                {weakTopics.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-3">
                    No weak spots saved yet. Add one above or try Teach Back mode!
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {weakTopics.map((topic) => (
                      <span
                        key={topic}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-200"
                      >
                        {topic}
                        <button
                          onClick={() => removeWeakTopic(topic)}
                          className="text-amber-300/70 hover:text-white"
                          aria-label={`Remove ${topic}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <button
                  onClick={handleGenerateRetest}
                  disabled={!indexedDoc || retestLoading || weakTopics.length === 0}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 px-5 py-2.5 text-sm font-medium text-white flex items-center gap-2 transition"
                >
                  {retestLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />}
                  Start Smart Re-Test Quiz
                </button>
              </div>

              {retestError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  {retestError}
                </div>
              )}

              {retestQuiz.length > 0 && (
                <div className="space-y-4">
                  {retestQuiz.map((q, qIdx) => {
                    const chosen = retestAnswers[qIdx];
                    const answered = chosen !== undefined;
                    const gotItRight = answered && chosen === q.correct_index;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-white">
                            {qIdx + 1}. {q.question}
                          </p>
                          <button
                            onClick={() => openCitation(q.page)}
                            className="shrink-0 rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300"
                          >
                            Page {q.page}
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, oIdx) => {
                            const isCorrect = oIdx === q.correct_index;
                            const isSelected = chosen === oIdx;
                            let cls = "border-white/10 bg-white/[0.02] hover:bg-white/[0.06] text-zinc-200";
                            if (answered) {
                              if (isCorrect) cls = "border-emerald-500/50 bg-emerald-500/15 text-emerald-200";
                              else if (isSelected) cls = "border-red-500/50 bg-red-500/15 text-red-200";
                            }
                            return (
                              <button
                                key={oIdx}
                                disabled={answered}
                                onClick={() => setRetestAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                                className={`text-left rounded-xl border px-3 py-2 text-xs transition ${cls}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {answered && (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                            <p className="text-xs text-zinc-300">
                              {renderWithCitations(q.explanation)}
                            </p>
                            {gotItRight && q.topic && weakTopics.some((t) => t.toLowerCase() === q.topic?.toLowerCase()) && (
                              <button
                                type="button"
                                onClick={() => removeWeakTopic(q.topic!)}
                                className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition"
                              >
                                Mark &quot;{q.topic}&quot; Mastered
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: EXAM QUESTION PREDICTOR */}
        {activeTab === "exam" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white">Exam Question Predictor</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Optionally paste your syllabus or past-year questions (PYQs). AI predicts 2/5/10-mark questions and ranks which PDF pages matter most.
                </p>
              </div>

              {!indexedDoc && <NoPdfBanner />}

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <textarea
                  rows={4}
                  value={syllabusInput}
                  onChange={(e) => setSyllabusInput(e.target.value)}
                  placeholder="Optional: paste syllabus topics or past-year questions here..."
                  className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleExamPredict}
                  disabled={!indexedDoc || examLoading}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 px-5 py-2.5 text-sm font-medium text-white flex items-center gap-2 transition"
                >
                  {examLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                  Predict Exam Questions
                </button>
              </div>

              {examError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  {examError}
                </div>
              )}

              {examResult && (
                <div className="space-y-6">
                  {[
                    { title: "2-Mark Questions (Short Recall)", items: examResult.two_mark },
                    { title: "5-Mark Questions (Explain / Compare)", items: examResult.five_mark },
                    { title: "10-Mark Questions (Long Answer)", items: examResult.ten_mark },
                  ].map((group) => (
                    <div key={group.title} className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-indigo-300">{group.title}</h3>
                      {group.items.map((q, i) => (
                        <div key={i} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-white">{q.question}</p>
                            <button
                              onClick={() => openCitation(q.page)}
                              className="shrink-0 rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300"
                            >
                              Page {q.page}
                            </button>
                          </div>
                          <p className="text-xs text-zinc-400 mt-1.5">{q.key_point}</p>
                        </div>
                      ))}
                    </div>
                  ))}

                  {examResult.coverage_checklist.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-white">Priority Coverage Checklist</h3>
                      <div className="grid grid-cols-1 gap-2">
                        {examResult.coverage_checklist.map((item, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 flex items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-medium text-white">
                                {item.topic}{" "}
                                <span className="text-xs font-normal text-zinc-400">({item.pages})</span>
                              </p>
                              <p className="text-xs text-zinc-400 mt-0.5">{item.reason}</p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                item.priority === "High"
                                  ? "bg-red-500/15 text-red-300 border border-red-500/30"
                                  : item.priority === "Medium"
                                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                  : "bg-zinc-500/15 text-zinc-300 border border-zinc-500/30"
                              }`}
                            >
                              {item.priority}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: INTERACTIVE MIND MAP */}
        {activeTab === "mindmap" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-4xl space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white">Interactive Concept / Mind Map</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Generate a visual flowchart of the entire PDF—or focus on a specific chapter or topic.
                </p>
              </div>

              {!indexedDoc && <NoPdfBanner />}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={mindMapFocus}
                  onChange={(e) => setMindMapFocus(e.target.value)}
                  placeholder="Optional focus topic (leave blank for full PDF)..."
                  className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleGenerateMindMap}
                  disabled={!indexedDoc || mindMapLoading}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 px-5 py-2.5 text-sm font-medium text-white flex items-center justify-center gap-2 transition shrink-0"
                >
                  {mindMapLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Generate Mind Map
                </button>
              </div>

              {mindMapError && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  {mindMapError}
                </div>
              )}

              {mindMapResult && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-white/10 bg-zinc-950/80 p-5 overflow-x-auto">
                    <h3 className="text-sm font-semibold text-white mb-4">{mindMapResult.title}</h3>
                    {mindMapSvg ? (
                      <div
                        className="flex justify-center [&_svg]:max-w-full"
                        dangerouslySetInnerHTML={{ __html: mindMapSvg }}
                      />
                    ) : (
                      <pre className="text-xs text-zinc-300 whitespace-pre-wrap">{mindMapResult.mermaid_code}</pre>
                    )}
                  </div>

                  {mindMapResult.key_connections.length > 0 && (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <p className="text-xs font-semibold text-indigo-300 mb-2">Key Connections</p>
                      <ul className="space-y-1.5 text-xs text-zinc-200 list-disc pl-4">
                        {mindMapResult.key_connections.map((conn, i) => (
                          <li key={i}>{renderWithCitations(conn)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Feature 6: Side-by-Side Citation PDF Viewer Drawer */}
      <AnimatePresence>
        {viewerPage !== null && (
          <motion.aside
            initial={{ x: "100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0 }}
            className="fixed right-0 top-0 bottom-0 z-30 w-full md:w-[460px] border-l border-white/10 bg-zinc-950/95 backdrop-blur-xl flex flex-col shadow-2xl"
          >
            <div className="h-14 border-b border-white/10 px-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-400" />
                <span className="text-sm font-medium text-white">
                  Source Viewer • Page {viewerPage}
                </span>
              </div>
              <button
                onClick={() => setViewerPage(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close viewer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 flex flex-col overflow-hidden">
              <iframe
                key={viewerPage}
                src={`${API_BASE_URL}/api/pdf/${getSessionId()}#page=${viewerPage}`}
                className="w-full h-1/2 border-b border-white/10 bg-zinc-900"
                title={`PDF Page ${viewerPage}`}
              />
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                  Indexed Text — Page {viewerPage}
                </p>
                {viewerNotice && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    {viewerNotice}
                  </div>
                )}
                {viewerSnippetLoading ? (
                  <div className="flex items-center gap-2 text-xs text-zinc-400 py-4">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading page text...
                  </div>
                ) : viewerSnippet ? (
                  <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">
                    {viewerSnippet}
                  </p>
                ) : !viewerNotice ? (
                  <p className="text-xs text-zinc-500">
                    No indexed snippet found for Page {viewerPage}.
                  </p>
                ) : null}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}