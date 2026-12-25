"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { motion, AnimatePresence } from "framer-motion";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import {
  ArrowUp,
  ArrowDown,
  Upload,
  Copy,
  Check,
  Loader2,
  Trash2,
  Plus,
  X,
  RefreshCw,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  GraduationCap,
  Target,
  FileCheck,
  GitBranch,
  Search,
  Menu,
  Printer,
  Download,
  BookmarkPlus,
  Wand2,
  PanelLeft,
  Lamp,
  Play,
  Pause,
  RotateCcw,
  Layers,
  ChevronLeft,
  ChevronRight,
  Flame,
  LogIn,
  LogOut,
  User as UserIcon,
} from "lucide-react";

const PdfHighlightViewer = dynamic(() => import("./PdfHighlightViewer"), {
  ssr: false,
});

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
  lastPage?: number;
};

type StudyStats = {
  streakCount: number;
  focusMinutesToday: number;
  totalFocusMinutes: number;
  lastStudyDate: string | null; // YYYY-MM-DD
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
const STATS_STORAGE_KEY = "rag_study_stats_v1";

const DEFAULT_STATS: StudyStats = {
  streakCount: 0,
  focusMinutesToday: 0,
  totalFocusMinutes: 0,
  lastStudyDate: null,
};

const STARTER_PROMPTS = [
  { text: "Give me a clean summary of this chapter", dot: "bg-[#2F5D50]", tint: "hover:bg-[#F2F7F4] hover:border-[#B8D1C7]" },
  { text: "List the key definitions I should memorize", dot: "bg-[#C86446]", tint: "hover:bg-[#FCF3F0] hover:border-[#E8C5B9]" },
  { text: "Make 5 practice questions from these notes", dot: "bg-[#3B6285]", tint: "hover:bg-[#F1F5F9] hover:border-[#B9CDE0]" },
  { text: "Explain the toughest topic here simply", dot: "bg-[#C88A2E]", tint: "hover:bg-[#FCF7EC] hover:border-[#E8D5AE]" },
];

const TAB_THEME: Record<
  TabKey,
  {
    activeBg: string;
    badge: string;
    accentText: string;
    bannerBg: string;
    button: string;
    pill: string;
    pillActive: string;
  }
> = {
  chat: {
    activeBg: "bg-[#2F5D50]",
    badge: "bg-[#EBF2EF] text-[#2F5D50]",
    accentText: "text-[#2F5D50]",
    bannerBg: "from-[#EBF2EF] to-[#F7FAF8] border-[#CFE0D9]",
    button: "bg-[#2F5D50] hover:bg-[#264D42]",
    pill: "bg-[#EBF2EF] border-[#C9DDD5] text-[#2F5D50] hover:bg-[#2F5D50] hover:text-white",
    pillActive: "bg-[#2F5D50] border-[#2F5D50] text-white",
  },
  teach: {
    activeBg: "bg-[#C86446]",
    badge: "bg-[#F9EAE5] text-[#B55134]",
    accentText: "text-[#B55134]",
    bannerBg: "from-[#FBECE7] to-[#FDF6F4] border-[#ECCAC0]",
    button: "bg-[#C86446] hover:bg-[#B25336]",
    pill: "bg-[#FBECE7] border-[#ECCAC0] text-[#B55134] hover:bg-[#C86446] hover:text-white",
    pillActive: "bg-[#C86446] border-[#C86446] text-white",
  },
  weakspots: {
    activeBg: "bg-[#C88A2E]",
    badge: "bg-[#FBF1DC] text-[#9E6B1E]",
    accentText: "text-[#9E6B1E]",
    bannerBg: "from-[#FCF2DD] to-[#FEF9EF] border-[#EDD8AB]",
    button: "bg-[#C88A2E] hover:bg-[#B07723]",
    pill: "bg-[#FCF2DD] border-[#EDD8AB] text-[#9E6B1E] hover:bg-[#C88A2E] hover:text-white",
    pillActive: "bg-[#C88A2E] border-[#C88A2E] text-white",
  },
  exam: {
    activeBg: "bg-[#3B6285]",
    badge: "bg-[#E8F0F6] text-[#2E506E]",
    accentText: "text-[#2E506E]",
    bannerBg: "from-[#EAF1F7] to-[#F5F9FC] border-[#C5D6E6]",
    button: "bg-[#3B6285] hover:bg-[#2F506E]",
    pill: "bg-[#E8F0F6] border-[#C5D6E6] text-[#2E506E] hover:bg-[#3B6285] hover:text-white",
    pillActive: "bg-[#3B6285] border-[#3B6285] text-white",
  },
  mindmap: {
    activeBg: "bg-[#6D4C7D]",
    badge: "bg-[#F2EBF5] text-[#5B3D6A]",
    accentText: "text-[#5B3D6A]",
    bannerBg: "from-[#F3ECF6] to-[#FAF7FB] border-[#DBC9E3]",
    button: "bg-[#6D4C7D] hover:bg-[#5A3D68]",
    pill: "bg-[#F2EBF5] border-[#DBC9E3] text-[#5B3D6A] hover:bg-[#6D4C7D] hover:text-white",
    pillActive: "bg-[#6D4C7D] border-[#6D4C7D] text-white",
  },
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: "chat", label: "Ask", icon: <MessageCircle className="h-4 w-4" /> },
  { key: "teach", label: "Teach Back", icon: <GraduationCap className="h-4 w-4" /> },
  { key: "weakspots", label: "Weak Spots", icon: <Target className="h-4 w-4" /> },
  { key: "exam", label: "Exam Prep", icon: <FileCheck className="h-4 w-4" /> },
  { key: "mindmap", label: "Mind Map", icon: <GitBranch className="h-4 w-4" /> },
];

const NOTEBOOK_COLORS = [
  "bg-[#2F5D50]",
  "bg-[#C86446]",
  "bg-[#3B6285]",
  "bg-[#C88A2E]",
  "bg-[#6D4C7D]",
];

const CARD_SHADOW = "shadow-[0_2px_12px_-3px_rgba(31,36,33,0.06)]";

function getConsistentColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return NOTEBOOK_COLORS[hash % NOTEBOOK_COLORS.length];
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* Minimal hand-crafted SVG graphics */

function StudyDeskIllustration() {
  return (
    <svg viewBox="0 0 260 150" className="mx-auto w-56 h-auto select-none" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <ellipse cx="130" cy="84" rx="92" ry="52" fill="#EBF2EF" />
      <rect x="34" y="28" width="42" height="42" rx="8" transform="rotate(-10 34 28)" fill="#F9D98C" />
      <rect x="44" y="42" width="20" height="3.5" rx="1.75" transform="rotate(-10 44 42)" fill="#D9A84E" />
      <rect x="46" y="51" width="14" height="3.5" rx="1.75" transform="rotate(-10 46 51)" fill="#D9A84E" />
      <rect x="184" y="24" width="38" height="38" rx="8" transform="rotate(11 184 24)" fill="#F2B8A6" />
      <circle cx="201" cy="43" r="5" fill="#C86446" opacity="0.45" />
      <path d="M74 62C74 56 79 52 85 52H128V116H82C77.5 116 74 112.5 74 108V62Z" fill="#FFFFFF" stroke="#2F5D50" strokeWidth="2.5" />
      <path d="M186 62C186 56 181 52 175 52H132V116H178C182.5 116 186 112.5 186 108V62Z" fill="#FFFFFF" stroke="#2F5D50" strokeWidth="2.5" />
      <line x1="130" y1="52" x2="130" y2="118" stroke="#2F5D50" strokeWidth="2.5" />
      <rect x="86" y="68" width="30" height="4" rx="2" fill="#2F5D50" opacity="0.25" />
      <rect x="86" y="79" width="24" height="4" rx="2" fill="#2F5D50" opacity="0.18" />
      <rect x="86" y="90" width="28" height="4" rx="2" fill="#2F5D50" opacity="0.18" />
      <rect x="86" y="101" width="18" height="4" rx="2" fill="#C88A2E" opacity="0.55" />
      <rect x="144" y="68" width="30" height="22" rx="4" fill="#DCEAF4" />
      <rect x="149" y="74" width="20" height="3.5" rx="1.75" fill="#3B6285" opacity="0.55" />
      <rect x="149" y="81" width="14" height="3.5" rx="1.75" fill="#3B6285" opacity="0.35" />
      <rect x="144" y="98" width="26" height="4" rx="2" fill="#2F5D50" opacity="0.2" />
      <path d="M114 52V73L119 69L124 73V52H114Z" fill="#C86446" />
      <circle cx="96" cy="30" r="4" fill="#6D4C7D" opacity="0.5" />
      <circle cx="164" cy="36" r="3" fill="#3B6285" opacity="0.5" />
      <circle cx="212" cy="96" r="4.5" fill="#C88A2E" opacity="0.55" />
      <circle cx="48" cy="102" r="3.5" fill="#2F5D50" opacity="0.35" />
    </svg>
  );
}

function TeachBackGraphic() {
  return (
    <svg viewBox="0 0 96 68" className="hidden sm:block w-24 h-auto shrink-0 select-none" fill="none" aria-hidden="true">
      <rect x="6" y="14" width="52" height="32" rx="10" fill="#FFFFFF" stroke="#C86446" strokeWidth="2" />
      <path d="M22 46L18 55L30 46" fill="#FFFFFF" stroke="#C86446" strokeWidth="2" strokeLinejoin="round" />
      <rect x="16" y="25" width="32" height="3.5" rx="1.75" fill="#C86446" opacity="0.4" />
      <rect x="16" y="33" width="20" height="3.5" rx="1.75" fill="#C86446" opacity="0.25" />
      <circle cx="72" cy="24" r="14" fill="#F9D98C" stroke="#C86446" strokeWidth="1.8" />
      <path d="M72 17V25" stroke="#C86446" strokeWidth="2" strokeLinecap="round" />
      <circle cx="72" cy="29.5" r="1.5" fill="#C86446" />
      <circle cx="80" cy="48" r="4" fill="#C86446" opacity="0.35" />
    </svg>
  );
}

function WeakSpotsGraphic() {
  return (
    <svg viewBox="0 0 96 68" className="hidden sm:block w-24 h-auto shrink-0 select-none" fill="none" aria-hidden="true">
      <circle cx="44" cy="34" r="24" fill="#FFFFFF" stroke="#C88A2E" strokeWidth="2" />
      <circle cx="44" cy="34" r="15" fill="#FCF2DD" stroke="#C88A2E" strokeWidth="1.8" />
      <circle cx="44" cy="34" r="6" fill="#C88A2E" />
      <path d="M44 34L68 14" stroke="#2F5D50" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M62 12L69 13L67 20" stroke="#2F5D50" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="66" y="42" width="20" height="16" rx="4" transform="rotate(8 66 42)" fill="#F2B8A6" opacity="0.85" />
      <circle cx="14" cy="18" r="3" fill="#C88A2E" opacity="0.45" />
    </svg>
  );
}

function ExamPrepGraphic() {
  return (
    <svg viewBox="0 0 96 68" className="hidden sm:block w-24 h-auto shrink-0 select-none" fill="none" aria-hidden="true">
      <rect x="18" y="8" width="46" height="54" rx="6" fill="#FFFFFF" stroke="#3B6285" strokeWidth="2" />
      <rect x="27" y="20" width="28" height="3.5" rx="1.75" fill="#3B6285" opacity="0.45" />
      <rect x="27" y="29" width="22" height="3.5" rx="1.75" fill="#3B6285" opacity="0.28" />
      <rect x="27" y="38" width="26" height="3.5" rx="1.75" fill="#3B6285" opacity="0.28" />
      <rect x="27" y="47" width="16" height="3.5" rx="1.75" fill="#3B6285" opacity="0.22" />
      <circle cx="68" cy="46" r="14" fill="#EBF2EF" stroke="#2F5D50" strokeWidth="2" />
      <path d="M62 46L66 50L74 42" stroke="#2F5D50" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="76" cy="16" r="4" fill="#F9D98C" />
    </svg>
  );
}

function MindMapGraphic() {
  return (
    <svg viewBox="0 0 96 68" className="hidden sm:block w-24 h-auto shrink-0 select-none" fill="none" aria-hidden="true">
      <line x1="48" y1="34" x2="20" y2="18" stroke="#6D4C7D" strokeWidth="1.8" strokeDasharray="3 2" />
      <line x1="48" y1="34" x2="76" y2="18" stroke="#6D4C7D" strokeWidth="1.8" />
      <line x1="48" y1="34" x2="22" y2="52" stroke="#6D4C7D" strokeWidth="1.8" />
      <line x1="48" y1="34" x2="76" y2="50" stroke="#6D4C7D" strokeWidth="1.8" strokeDasharray="3 2" />
      <circle cx="48" cy="34" r="11" fill="#6D4C7D" />
      <circle cx="48" cy="34" r="4" fill="#FFFFFF" />
      <circle cx="20" cy="18" r="7" fill="#FFFFFF" stroke="#6D4C7D" strokeWidth="2" />
      <circle cx="76" cy="18" r="7" fill="#F9D98C" stroke="#C88A2E" strokeWidth="1.8" />
      <circle cx="22" cy="52" r="7" fill="#EBF2EF" stroke="#2F5D50" strokeWidth="1.8" />
      <circle cx="76" cy="50" r="7" fill="#FBECE7" stroke="#C86446" strokeWidth="1.8" />
    </svg>
  );
}

function EmptyNotebooksGraphic() {
  return (
    <svg viewBox="0 0 80 56" className="mx-auto w-16 h-auto opacity-85 select-none" fill="none" aria-hidden="true">
      <rect x="12" y="34" width="56" height="12" rx="4" fill="#DCEAF4" stroke="#3B6285" strokeWidth="1.5" />
      <rect x="18" y="21" width="44" height="12" rx="4" fill="#EBF2EF" stroke="#2F5D50" strokeWidth="1.5" />
      <rect x="24" y="9" width="32" height="11" rx="3.5" fill="#F9D98C" stroke="#C88A2E" strokeWidth="1.5" />
    </svg>
  );
}

function SkeletonLines({ count = 4 }: { count?: number }) {
  const widths = ["w-full", "w-11/12", "w-4/5", "w-5/6", "w-2/3"];
  return (
    <div className="space-y-2.5 animate-pulse py-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`h-3 rounded-full bg-[#E8E4DA] ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<TabKey>("chat");
  const [answerMode, setAnswerMode] = useState<AnswerMode>("normal");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Optional Supabase Auth + Synced Study Stats
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [studyStats, setStudyStats] = useState<StudyStats>(DEFAULT_STATS);

  // Split Desk Mode + Warm Lamp Mode
  const [splitDesk, setSplitDesk] = useState(false);
  const [lampMode, setLampMode] = useState(false);

  // Pomodoro Focus Timer (customizable)
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);

  // Flashcard Flip Mode (Weak Spots)
  const [cardMode, setCardMode] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("default");
  const [notebookSearch, setNotebookSearch] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: "idle" | "loading" | "success" | "error";
    text: string;
  }>({ type: "idle", text: "" });
  const [indexedDoc, setIndexedDoc] = useState<IndexedDoc | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [savedWeakIdx, setSavedWeakIdx] = useState<number | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [teachTopic, setTeachTopic] = useState("");
  const [teachExplanation, setTeachExplanation] = useState("");
  const [teachLoading, setTeachLoading] = useState(false);
  const [teachResult, setTeachResult] = useState<TeachBackResult | null>(null);
  const [teachError, setTeachError] = useState("");

  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [newWeakTopic, setNewWeakTopic] = useState("");
  const [retestLoading, setRetestLoading] = useState(false);
  const [retestQuiz, setRetestQuiz] = useState<QuizQuestion[]>([]);
  const [retestAnswers, setRetestAnswers] = useState<Record<number, number>>({});
  const [retestError, setRetestError] = useState("");

  const [syllabusInput, setSyllabusInput] = useState("");
  const [examLoading, setExamLoading] = useState(false);
  const [examResult, setExamResult] = useState<ExamPredictorResult | null>(null);
  const [examError, setExamError] = useState("");

  const [mindMapFocus, setMindMapFocus] = useState("");
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [mindMapResult, setMindMapResult] = useState<MindMapResult | null>(null);
  const [mindMapSvg, setMindMapSvg] = useState("");
  const [mindMapError, setMindMapError] = useState("");

  const [viewerPage, setViewerPage] = useState<number | null>(null);
  const [lastPage, setLastPage] = useState<number>(1);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  const getSessionId = useCallback(() => currentSessionId || "default", [currentSessionId]);

  const saveStatsLocal = useCallback((next: StudyStats) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const syncProfileToCloud = useCallback(
    async (next: StudyStats, activeUser: User | null) => {
      if (!supabase || !activeUser) return;
      await supabase.from("profiles").upsert({
        id: activeUser.id,
        email: activeUser.email,
        streak_count: next.streakCount,
        focus_minutes_today: next.focusMinutesToday,
        total_focus_minutes: next.totalFocusMinutes,
        last_study_date: next.lastStudyDate,
        updated_at: new Date().toISOString(),
      });
    },
    []
  );

  const recordFocusSession = useCallback(
    (minutesCompleted: number) => {
      const today = getTodayIso();
      const yesterday = getYesterdayIso();
      setStudyStats((prev) => {
        const isToday = prev.lastStudyDate === today;
        const isYesterday = prev.lastStudyDate === yesterday;
        const nextStreak = isToday
          ? Math.max(prev.streakCount, 1)
          : isYesterday
          ? prev.streakCount + 1
          : 1;
        const next: StudyStats = {
          streakCount: nextStreak,
          focusMinutesToday: (isToday ? prev.focusMinutesToday : 0) + minutesCompleted,
          totalFocusMinutes: prev.totalFocusMinutes + minutesCompleted,
          lastStudyDate: today,
        };
        saveStatsLocal(next);
        syncProfileToCloud(next, user);
        return next;
      });
    },
    [saveStatsLocal, syncProfileToCloud, user]
  );

  // Load local stats on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(STATS_STORAGE_KEY);
      if (raw) {
        const parsed: StudyStats = JSON.parse(raw);
        const today = getTodayIso();
        setStudyStats({
          streakCount: parsed.streakCount || 0,
          focusMinutesToday: parsed.lastStudyDate === today ? parsed.focusMinutesToday || 0 : 0,
          totalFocusMinutes: parsed.totalFocusMinutes || 0,
          lastStudyDate: parsed.lastStudyDate || null,
        });
      }
    } catch {
      // ignore corrupted stats
    }
  }, []);

  // Load Supabase Auth session & cloud data when signed in
  const loadCloudData = useCallback(async (activeUser: User) => {
    if (!supabase) return;
    const today = getTodayIso();

    const { data: profile } = await supabase
      .from("profiles")
      .select("streak_count, focus_minutes_today, total_focus_minutes, last_study_date")
      .eq("id", activeUser.id)
      .maybeSingle();

    if (profile) {
      const loaded: StudyStats = {
        streakCount: profile.streak_count || 0,
        focusMinutesToday:
          profile.last_study_date === today ? profile.focus_minutes_today || 0 : 0,
        totalFocusMinutes: profile.total_focus_minutes || 0,
        lastStudyDate: profile.last_study_date || null,
      };
      setStudyStats(loaded);
      saveStatsLocal(loaded);
    }

    const { data: cloudNotebooks } = await supabase
      .from("notebooks")
      .select("id, title, indexed_doc, messages, weak_topics, exam_result, mind_map_result, last_page, updated_at")
      .eq("user_id", activeUser.id)
      .order("updated_at", { ascending: false })
      .limit(20);

    if (cloudNotebooks && cloudNotebooks.length > 0) {
      const mapped: StudySession[] = cloudNotebooks.map((row) => ({
        id: row.id,
        title: row.title,
        updatedAt: new Date(row.updated_at).getTime(),
        indexedDoc: row.indexed_doc || null,
        messages: row.messages || [],
        weakTopics: row.weak_topics || [],
        examResult: row.exam_result || null,
        mindMapResult: row.mind_map_result || null,
        lastPage: row.last_page || 1,
      }));
      setSessions(mapped);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(mapped));
      } catch {
        // ignore quota errors
      }
    }
  }, [saveStatsLocal]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const activeUser = data.session?.user ?? null;
      setUser(activeUser);
      if (activeUser) loadCloudData(activeUser);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const activeUser = session?.user ?? null;
      setUser(activeUser);
      if (activeUser) loadCloudData(activeUser);
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadCloudData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setAuthMessage({ type: "error", text: "Supabase is not configured in .env.local." });
      return;
    }
    setAuthLoading(true);
    setAuthMessage(null);
    try {
      if (authMode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) setAuthMessage({ type: "error", text: error.message });
        else {
          setAuthModalOpen(false);
          setAuthEmail("");
          setAuthPassword("");
        }
      } else {
        const { error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) setAuthMessage({ type: "error", text: error.message });
        else {
          setAuthMessage({
            type: "success",
            text: "Account created! Check your email to confirm, or sign in if confirmation is off.",
          });
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
  };

  // Apply Warm Lamp mode to <html>
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("lamp-mode", lampMode);
  }, [lampMode]);

  // Pomodoro tick (logs focus session when it hits 00:00)
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          recordFocusSession(timerMinutes);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerMinutes, recordFocusSession]);

  const applyTimerMinutes = (mins: number) => {
    const safeMins = Math.min(Math.max(Math.round(mins) || 1, 1), 180);
    setTimerRunning(false);
    setTimerMinutes(safeMins);
    setTimerSeconds(safeMins * 60);
  };

  const safeSaveSessions = useCallback((list: StudySession[]) => {
    if (typeof window === "undefined") return;
    let trimmed = list.slice(0, 20);
    while (trimmed.length > 0) {
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
        return;
      } catch {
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

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (authModalOpen) setAuthModalOpen(false);
        else if (showTimerMenu) setShowTimerMenu(false);
        else if (viewerPage !== null && !splitDesk) setViewerPage(null);
        else if (sidebarOpen) setSidebarOpen(false);
        return;
      }
      if (e.key === "/" && activeTab === "chat" && !authModalOpen) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          chatInputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewerPage, splitDesk, sidebarOpen, activeTab, showTimerMenu, authModalOpen]);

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
          setLastPage(latest.lastPage || 1);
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

  // Save current notebook locally & sync to Supabase if signed in
  useEffect(() => {
    if (!currentSessionId || currentSessionId === "default") return;
    if (!indexedDoc && messages.length === 0 && !examResult && !mindMapResult) return;

    const title =
      indexedDoc?.filename ||
      (messages[0]?.content ? messages[0].content.slice(0, 38) : "Untitled Notebook");

    const entry: StudySession = {
      id: currentSessionId,
      title,
      updatedAt: Date.now(),
      indexedDoc,
      messages,
      weakTopics,
      examResult,
      mindMapResult,
      lastPage,
    };

    setSessions((prev) => {
      const others = prev.filter((s) => s.id !== currentSessionId);
      const next = [entry, ...others].slice(0, 20);
      safeSaveSessions(next);
      return next;
    });

    if (supabase && user) {
      supabase
        .from("notebooks")
        .upsert({
          id: currentSessionId,
          user_id: user.id,
          title,
          indexed_doc: indexedDoc,
          messages,
          weak_topics: weakTopics,
          exam_result: examResult,
          mind_map_result: mindMapResult,
          last_page: lastPage,
          updated_at: new Date().toISOString(),
        })
        .then(() => {});
    }
  }, [currentSessionId, indexedDoc, messages, weakTopics, examResult, mindMapResult, lastPage, safeSaveSessions, user]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleNewSession = () => {
    const newId = crypto.randomUUID();
    if (typeof window !== "undefined") localStorage.setItem("rag_session_id", newId);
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
    setLastPage(1);
    setActiveTab("chat");
    setSidebarOpen(false);
  };

  const handleSelectSession = (session: StudySession) => {
    if (typeof window !== "undefined") localStorage.setItem("rag_session_id", session.id);
    const savedPage = session.lastPage || 1;
    setCurrentSessionId(session.id);
    setSelectedFile(null);
    setIndexedDoc(session.indexedDoc);
    setUploadStatus(
      session.indexedDoc
        ? { type: "success", text: "Notebook loaded." }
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
    setLastPage(savedPage);
    setViewerPage(splitDesk && session.indexedDoc ? savedPage : null);
    setActiveTab("chat");
    setSidebarOpen(false);
  };

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    const remaining = sessions.filter((s) => s.id !== sessionId);
    persistSessions(remaining);
    if (supabase && user) {
      await supabase.from("notebooks").delete().eq("user_id", user.id).eq("id", sessionId);
    }
    if (sessionId === currentSessionId) {
      if (remaining.length > 0) handleSelectSession(remaining[0]);
      else handleNewSession();
    }
  };

  const addWeakTopic = (topic: string) => {
    const clean = topic.trim();
    if (!clean) return;
    setWeakTopics((prev) =>
      prev.some((t) => t.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
  };

  const removeWeakTopic = (topic: string) => {
    const clean = topic.trim().toLowerCase();
    setWeakTopics((prev) => prev.filter((t) => t.toLowerCase() !== clean));
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  const openCitation = (pageNum: number) => {
    const safePage = indexedDoc ? Math.min(Math.max(1, pageNum), indexedDoc.pages) : Math.max(1, pageNum);
    setViewerPage(safePage);
    setLastPage(safePage);
  };

  const handleToggleSplitDesk = () => {
    setSplitDesk((prev) => {
      const next = !prev;
      if (next && indexedDoc && viewerPage === null) {
        openCitation(lastPage || 1);
      } else if (!next) {
        setViewerPage(null);
      }
      return next;
    });
  };

  const renderWithCitations = (text: string) => {
    const theme = TAB_THEME[activeTab];
    const parts = text.split(/(\[Page\s+\d+(?:\s*[-,]\s*\d+)*\])/gi);
    return parts.map((part, idx) => {
      const match = part.match(/^\[Page\s+(\d+)/i);
      if (match) {
        const pageNum = parseInt(match[1], 10);
        const isOpen = viewerPage === pageNum;
        return (
          <button
            key={idx}
            type="button"
            onClick={() => openCitation(pageNum)}
            className={`mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition ${
              isOpen ? theme.pillActive : theme.pill
            }`}
            title={`Open page ${pageNum}`}
          >
            Page {pageNum}
          </button>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadStatus({ type: "error", text: "Please choose a PDF file." });
      return;
    }
    setSelectedFile(file);
    setUploadStatus({ type: "idle", text: "" });
  };

  const handleUpload = async () => {
    if (!selectedFile) return;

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
      setLastPage(1);
      if (typeof window !== "undefined") localStorage.setItem("rag_session_id", targetSessionId);
    }

    setUploading(true);
    setUploadStatus({ type: "loading", text: "Reading your PDF..." });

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
        setSelectedFile(null);
        setLastPage(1);
        setUploadStatus({ type: "success", text: `Ready — ${data.pages_extracted} pages added.` });
        setSidebarOpen(false);
        if (splitDesk) openCitation(1);
      }
    } catch {
      setUploadStatus({ type: "error", text: "Make sure the backend is running on port 8000." });
    } finally {
      setUploading(false);
    }
  };

  const sendQuestion = async (text: string, overrideMode?: AnswerMode) => {
    const trimmed = text.trim();
    if (!trimmed || asking) return;
    const modeToUse = overrideMode || answerMode;

    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setActiveTab("chat");
    setMessages((prev) => [...prev, { role: "user", content: trimmed, mode: modeToUse }]);
    setQuestion("");
    setAsking(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/ask-mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          mode: modeToUse,
          top_k: 8,
          session_id: getSessionId(),
          history: historyPayload,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data.detail || "Something went wrong."}` },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.answer, mode: modeToUse },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Couldn't reach the backend at `http://127.0.0.1:8000`." },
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
    setTimeout(() => setCopiedIdx(null), 1600);
  };

  const handleSaveToWeakSpots = (msgIdx: number) => {
    const prevUser = messages
      .slice(0, msgIdx)
      .reverse()
      .find((m) => m.role === "user");
    const label = prevUser?.content
      ? prevUser.content.slice(0, 48).replace(/[?]+$/, "")
      : "Review topic";
    addWeakTopic(label);
    setSavedWeakIdx(msgIdx);
    setTimeout(() => setSavedWeakIdx(null), 1600);
  };

  const handleDownloadMindMapSvg = () => {
    if (!mindMapSvg) return;
    const blob = new Blob([mindMapSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(mindMapResult?.title || "mind-map").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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
      if (!res.ok) setTeachError(data.detail || "Could not grade explanation.");
      else {
        setTeachResult(data);
        if (typeof data.score === "number" && data.score >= 0 && data.score < 7) {
          addWeakTopic(teachTopic.trim());
        } else if (typeof data.score === "number" && data.score >= 7) {
          removeWeakTopic(teachTopic.trim());
        }
      }
    } catch {
      setTeachError("Couldn't reach the backend.");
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
    setCardIndex(0);
    setCardFlipped(false);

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
      if (!res.ok) setRetestError(data.detail || "Could not create quiz.");
      else setRetestQuiz(data.quiz || []);
    } catch {
      setRetestError("Couldn't reach the backend.");
    } finally {
      setRetestLoading(false);
    }
  };

  const startDailyWeakSpotReview = () => {
    setActiveTab("weakspots");
    setCardMode(true);
    setCardIndex(0);
    setCardFlipped(false);
    if (retestQuiz.length === 0 && indexedDoc && weakTopics.length > 0) {
      handleGenerateRetest();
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
      if (!res.ok) setExamError(data.detail || "Could not build exam sheet.");
      else setExamResult(data);
    } catch {
      setExamError("Couldn't reach the backend.");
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
        script.onerror = () => reject(new Error("Could not load Mermaid"));
        document.head.appendChild(script);
      });

    await loadScript();
    if (!window.mermaid) throw new Error("Mermaid unavailable");
    window.mermaid.initialize({
      startOnLoad: false,
      theme: "neutral",
      securityLevel: "loose",
      themeVariables: {
        primaryColor: "#F2EBF5",
        primaryTextColor: "#1F2421",
        primaryBorderColor: "#BFA2CC",
        lineColor: "#6D4C7D",
        secondaryColor: "#EBF2EF",
        tertiaryColor: "#FFFFFF",
      },
    });
    const id = `mindmap-${Date.now()}`;
    const { svg } = await window.mermaid.render(id, code);
    setMindMapSvg(svg);
  }, []);

  useEffect(() => {
    if (activeTab === "mindmap" && mindMapResult?.mermaid_code && !mindMapSvg && !mindMapLoading) {
      renderMermaidCode(mindMapResult.mermaid_code).catch(() => {});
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
      if (!res.ok) setMindMapError(data.detail || "Could not build mind map.");
      else {
        setMindMapResult(data);
        try {
          await renderMermaidCode(data.mermaid_code);
        } catch {
          setMindMapError("Couldn't draw the diagram visually—showing text below.");
        }
      }
    } catch {
      setMindMapError("Couldn't reach the backend.");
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
      <p className="leading-[1.75] text-[#2D3330]">{renderCitedChildren(children)}</p>
    ),
    li: ({ children }: { children?: React.ReactNode }) => (
      <li className="leading-[1.7] text-[#2D3330]">{renderCitedChildren(children)}</li>
    ),
    td: ({ children }: { children?: React.ReactNode }) => (
      <td className="border border-[#E6E2D8] px-3 py-2 text-xs text-[#2D3330]">
        {renderCitedChildren(children)}
      </td>
    ),
    h3: ({ children }: { children?: React.ReactNode }) => (
      <h3 className="text-[15px] font-semibold text-[#1F2421] pt-2">{renderCitedChildren(children)}</h3>
    ),
    strong: ({ children }: { children?: React.ReactNode }) => (
      <strong className="font-semibold text-[#1F2421]">{renderCitedChildren(children)}</strong>
    ),
  };

  const NoPdfBanner = () => (
    <div className="no-print rounded-2xl border border-[#E8D5AE] bg-[#FCF7EC] px-4 py-3 text-xs text-[#7D5A1C] flex items-center gap-2.5">
      <AlertCircle className="h-4 w-4 shrink-0 text-[#C88A2E]" />
      <span>Upload a PDF from the sidebar first so I have your notes to work from.</span>
    </div>
  );

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(notebookSearch.trim().toLowerCase())
  );

  const priorityBadge = (priority: "High" | "Medium" | "Low") => {
    if (priority === "High") return "bg-[#FBECE7] text-[#B55134] border-[#ECCAC0]";
    if (priority === "Medium") return "bg-[#FCF2DD] text-[#9E6B1E] border-[#EDD8AB]";
    return "bg-[#EBF2EF] text-[#2F5D50] border-[#CFE0D9]";
  };

  // Direct PDF Highlight-and-Ask viewer using react-pdf (PDF.js)
  const PdfPaneBody = (pageToShow: number) => (
    <PdfHighlightViewer
      url={`${API_BASE_URL}/api/pdf/${getSessionId()}`}
      pageNumber={pageToShow}
      onExplain={(snippet) =>
        sendQuestion(`Explain this excerpt from page ${pageToShow}: "${snippet}"`)
      }
      onAddWeakSpot={(snippet) => addWeakTopic(snippet.slice(0, 48))}
    />
  );

  const SidebarContent = (
    <div className="flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between px-1 pt-1">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#2F5D50] to-[#3E7A69] text-white flex items-center justify-center shadow-sm">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h1 className="font-serif-display text-[17px] font-semibold tracking-tight text-[#1F2421] leading-none">
              StudyDesk
            </h1>
            <p className="text-[11px] text-[#707570] mt-0.5">Your notes, in color</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleNewSession}
            title="New notebook"
            className="h-8 w-8 rounded-lg border border-[#DBD5C8] bg-white hover:border-[#2F5D50]/50 hover:text-[#2F5D50] text-[#565B57] flex items-center justify-center shadow-xs transition"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden h-8 w-8 rounded-lg border border-[#DBD5C8] bg-white text-[#565B57] flex items-center justify-center"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Study Streak & Focus Minutes Pill */}
      <div className="rounded-xl border border-[#E6DEC8] bg-[#FCF7EC] px-3 py-2 flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-semibold text-[#9E6B1E]">
          <Flame className="h-3.5 w-3.5 text-[#C86446]" />
          {studyStats.streakCount}d streak
        </span>
        <span className="text-[#7D5A1C] font-medium">
          {studyStats.focusMinutesToday}m today
        </span>
      </div>

      {/* Upload Area */}
      <div className="space-y-2">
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
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-3.5 transition ${
            isDragging
              ? "border-[#2F5D50] bg-[#EBF2EF]"
              : "border-[#D4CFC3] bg-white/90 hover:bg-white hover:border-[#93B0A5]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            className="hidden"
            onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
          />
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#EBF2EF] flex items-center justify-center shrink-0">
              <Upload className="h-4 w-4 text-[#2F5D50]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1F2421] truncate">
                {selectedFile ? selectedFile.name : "Add a PDF"}
              </p>
              <p className="text-[11px] text-[#7A7E79]">
                {selectedFile
                  ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB`
                  : "Drop file or browse"}
              </p>
            </div>
          </div>
        </div>

        {selectedFile && (
          <button
            onClick={handleUpload}
            disabled={uploading}
            className="w-full rounded-xl bg-[#2F5D50] hover:bg-[#264D42] disabled:bg-[#C9CFCB] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition flex items-center justify-center gap-1.5"
          >
            {uploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Adding to desk...
              </>
            ) : (
              "Upload & Read PDF"
            )}
          </button>
        )}

        {uploadStatus.type !== "idle" && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-1.5 ${
              uploadStatus.type === "error"
                ? "bg-red-50 text-red-700 border border-red-200"
                : uploadStatus.type === "success"
                ? "bg-[#EBF2EF] text-[#264D42] border border-[#CFE0D9]"
                : "bg-white text-[#565B57] border border-[#E5E1D8]"
            }`}
          >
            {uploadStatus.type === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            ) : uploadStatus.type === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            )}
            <span className="truncate">{uploadStatus.text}</span>
          </div>
        )}
      </div>

      {/* Saved Notebooks + Search */}
      <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2 border-t border-[#E1DCD1]">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold text-[#666B66]">Your Notebooks</span>
          {sessions.length > 0 && (
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#707570] border border-[#E4E0D6]">
              {sessions.length}
            </span>
          )}
        </div>

        {sessions.length > 2 && (
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#9A9E99] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={notebookSearch}
              onChange={(e) => setNotebookSearch(e.target.value)}
              placeholder="Filter notebooks..."
              className="w-full rounded-lg border border-[#E0DBD0] bg-white/80 pl-8 pr-2.5 py-1.5 text-[11px] text-[#1F2421] placeholder-[#9A9E99] focus:outline-none focus:border-[#2F5D50]"
            />
          </div>
        )}

        {sessions.length === 0 ? (
          <div className="text-center py-5 space-y-2">
            <EmptyNotebooksGraphic />
            <p className="text-[11px] text-[#8D918C] px-2">
              Your uploaded PDFs and chats will be saved here.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 overflow-y-auto flex-1">
            {filteredSessions.map((s) => {
              const isActive = s.id === currentSessionId;
              const dotColor = getConsistentColor(s.id);
              return (
                <div
                  key={s.id}
                  onClick={() => handleSelectSession(s)}
                  className={`group cursor-pointer rounded-xl px-2.5 py-2 flex items-center gap-2.5 transition ${
                    isActive
                      ? `bg-white text-[#1F2421] border border-[#E0DBD0] ${CARD_SHADOW}`
                      : "border border-transparent hover:bg-white/65 text-[#565B57]"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${dotColor}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">{s.title}</p>
                    <p className="text-[10px] text-[#8A8E89]">
                      {formatRelativeTime(s.updatedAt)} ·{" "}
                      {s.indexedDoc ? `${s.indexedDoc.pages}p` : `${s.messages.length} notes`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(e, s.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-[#9A9E99] hover:text-red-600 transition"
                    title="Delete notebook"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Actions: Clear + Optional Account Sync */}
      <div className="space-y-2 pt-2 border-t border-[#E1DCD1]">
        <button
          onClick={() => setMessages([])}
          disabled={messages.length === 0}
          className="w-full rounded-xl border border-[#DFDBD0] bg-white/70 hover:bg-white disabled:opacity-40 px-3 py-2 text-xs font-medium text-[#565B57] flex items-center justify-center gap-1.5 transition"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear conversation
        </button>

        {user ? (
          <div className="rounded-xl border border-[#CFE0D9] bg-[#F2F7F4] px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-6 w-6 rounded-full bg-[#2F5D50] text-white flex items-center justify-center shrink-0">
                <UserIcon className="h-3.5 w-3.5" />
              </div>
              <span className="text-[11px] font-medium text-[#1F2421] truncate">
                {user.email}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="p-1 text-[#707570] hover:text-red-600 transition shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuthMessage(null);
              setAuthModalOpen(true);
            }}
            className="w-full rounded-xl border border-[#CFE0D9] bg-[#EBF2EF] hover:bg-[#2F5D50] hover:text-white px-3 py-2 text-xs font-semibold text-[#2F5D50] flex items-center justify-center gap-1.5 transition"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign in to sync streak
          </button>
        )}
      </div>
    </div>
  );

  const currentCard = retestQuiz[cardIndex];
  const readingProgress = indexedDoc
    ? Math.min(100, Math.round(((viewerPage || lastPage || 1) / Math.max(indexedDoc.pages, 1)) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1F2421] flex flex-col md:flex-row font-sans antialiased selection:bg-[#D7E6DF] selection:text-[#1F2421]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-[264px] border-r border-[#E6E1D6] bg-[#F3F0E8] p-4 flex-col shrink-0 h-screen overflow-y-auto">
        {SidebarContent}
      </aside>

      {/* Mobile Collapsible Sidebar Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] md:hidden"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 32, stiffness: 320 }}
              className="fixed left-0 top-0 bottom-0 z-50 w-[280px] border-r border-[#E6E1D6] bg-[#F3F0E8] p-4 shadow-xl md:hidden overflow-y-auto"
            >
              {SidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Optional Sign-In / Sign-Up Modal */}
     <AnimatePresence>
        {authModalOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAuthModalOpen(false)}
              className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#E4E0D6] bg-white p-6 shadow-2xl space-y-4"
              >

            
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif-display text-xl font-medium text-[#1F2421]">
                    {authMode === "signin" ? "Welcome back" : "Create your account"}
                  </h2>
                  <p className="text-xs text-[#6B706C] mt-0.5">
                    Sync your streak, focus minutes, and notebooks across devices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="rounded-lg p-1 text-[#707570] hover:bg-[#EEECE5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4C524E] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#2F5D50] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4C524E] mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#2F5D50] focus:bg-white focus:outline-none"
                  />
                </div>

                {authMessage && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs ${
                      authMessage.type === "error"
                        ? "bg-red-50 text-red-700 border border-red-200"
                        : "bg-[#EBF2EF] text-[#264D42] border border-[#CFE0D9]"
                    }`}
                  >
                    {authMessage.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-xl bg-[#2F5D50] hover:bg-[#264D42] disabled:bg-[#C9CFCB] py-2.5 text-xs font-semibold text-white flex items-center justify-center gap-2 transition"
                >
                  {authLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {authMode === "signin" ? "Sign in" : "Create account"}
                </button>
              </form>

              <p className="text-center text-xs text-[#6B706C]">
                {authMode === "signin" ? "New to StudyDesk?" : "Already have an account?"}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode((m) => (m === "signin" ? "signup" : "signin"));
                    setAuthMessage(null);
                  }}
                  className="font-semibold text-[#2F5D50] hover:underline"
                >
                  {authMode === "signin" ? "Create account" : "Sign in"}
                </button>
              </p>
            </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col h-screen min-w-0">
        {/* Top Bar with Tabs + Focus Timer + Split Desk + Warm Lamp */}
        <header className="relative z-20 border-b border-[#E6E1D6] bg-[#FAF9F6]/90 backdrop-blur-md px-3 md:px-6 py-2.5 flex items-center justify-between gap-2 shrink-0 overflow-visible">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden h-8 w-8 rounded-lg border border-[#DDD8CC] bg-white text-[#1F2421] flex items-center justify-center shrink-0"
              aria-label="Open notebooks"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav className="flex items-center gap-1">
              {TABS.map((tab) => {
                const active = activeTab === tab.key;
                const theme = TAB_THEME[tab.key];
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      active ? "text-white" : "text-[#5C615D] hover:text-[#1F2421]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="activeTabPill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className={`absolute inset-0 rounded-full shadow-sm ${theme.activeBg}`}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      {tab.icon}
                      <span>{tab.label}</span>
                      {tab.key === "weakspots" && weakTopics.length > 0 && (
                        <span
                          className={`ml-0.5 rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                            active ? "bg-white/25 text-white" : theme.badge
                          }`}
                        >
                          {weakTopics.length}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Customizable Focus Timer */}
            <div className="relative hidden sm:block">
              <div className="flex items-center gap-1 rounded-full border border-[#E0DBD0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#2D3330]">
                <button
                  type="button"
                  onClick={() => {
                    setShowTimerMenu(false);
                    setTimerRunning((r) => !r);
                  }}
                  title={timerRunning ? "Pause timer" : `Start ${timerMinutes}m focus`}
                  className="text-[#2F5D50] hover:text-[#1F2421]"
                >
                  {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTimerMenu((o) => !o)}
                  title="Change timer duration"
                  className="tabular-nums w-11 text-center hover:text-[#2F5D50] transition"
                >
                  {formatTimer(timerSeconds)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSeconds(timerMinutes * 60);
                  }}
                  title="Reset timer"
                  className="text-[#9A9E99] hover:text-[#1F2421]"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>

              {showTimerMenu && (
                <div className="absolute right-0 top-9 z-50 w-44 rounded-2xl border border-[#E0DBD0] bg-white p-3 shadow-lg space-y-2.5">
                  <p className="text-[11px] font-semibold text-[#1F2421]">Set focus timer</p>
                  <div className="grid grid-cols-4 gap-1">
                    {[15, 25, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          applyTimerMinutes(m);
                          setShowTimerMenu(false);
                        }}
                        className={`rounded-lg py-1 text-[10px] font-semibold transition ${
                          timerMinutes === m
                            ? "bg-[#2F5D50] text-white"
                            : "bg-[#F3F1EB] text-[#565B57] hover:bg-[#EBF2EF] hover:text-[#2F5D50]"
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem("customMins") as HTMLInputElement;
                      applyTimerMinutes(Number(input.value));
                      setShowTimerMenu(false);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      name="customMins"
                      type="number"
                      min={1}
                      max={180}
                      defaultValue={timerMinutes}
                      placeholder="Mins"
                      className="w-full rounded-lg border border-[#DDD8CC] bg-[#FAF9F6] px-2 py-1 text-xs text-[#1F2421] focus:border-[#2F5D50] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#2F5D50] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#264D42]"
                    >
                      Set
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Split Desk Toggle (desktop) */}
            <button
              type="button"
              onClick={handleToggleSplitDesk}
              title="Split Desk: PDF + Notebook side-by-side"
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                splitDesk
                  ? "border-[#2F5D50] bg-[#2F5D50] text-white"
                  : "border-[#E0DBD0] bg-white text-[#565B57] hover:text-[#1F2421]"
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" /> Split Desk
            </button>

            {/* Warm Lamp Night Mode Toggle */}
            <button
              type="button"
              onClick={() => setLampMode((m) => !m)}
              title="Warm Lamp night mode"
              className={`h-7 w-7 rounded-full border flex items-center justify-center transition ${
                lampMode
                  ? "border-[#C88A2E] bg-[#FCF2DD] text-[#9E6B1E]"
                  : "border-[#E0DBD0] bg-white text-[#565B57] hover:text-[#1F2421]"
              }`}
            >
              <Lamp className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Split Desk Layout Container */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Pinned PDF Pane when Split Desk is active */}
          {splitDesk && (
            <div className="hidden lg:flex w-[44%] border-r border-[#E4E0D6] bg-white flex-col shrink-0">
              {/* Thin Reading Progress Bar */}
              {indexedDoc && (
                <div className="h-1 w-full bg-[#EFECE4] shrink-0">
                  <div
                    className="h-full bg-[#2F5D50] transition-all duration-300"
                    style={{ width: `${readingProgress}%` }}
                  />
                </div>
              )}
              <div className="h-11 border-b border-[#EFECE4] px-4 flex items-center justify-between bg-[#FAF9F6] shrink-0">
                <span className="text-xs font-semibold text-[#1F2421] truncate">
                  {indexedDoc ? `${indexedDoc.filename} · Page ${viewerPage || lastPage || 1} / ${indexedDoc.pages}` : "No PDF loaded"}
                </span>
                <div className="flex items-center gap-1">
                  {indexedDoc && (
                    <>
                      <button
                        type="button"
                        onClick={() => openCitation(Math.max(1, (viewerPage || lastPage || 1) - 1))}
                        className="rounded p-1 text-[#707570] hover:bg-[#EEECE5]"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openCitation(Math.min(indexedDoc.pages, (viewerPage || lastPage || 1) + 1))}
                        className="rounded p-1 text-[#707570] hover:bg-[#EEECE5]"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSplitDesk(false);
                      setViewerPage(null);
                    }}
                    className="rounded p-1 text-[#707570] hover:bg-[#EEECE5]"
                    title="Exit Split Desk"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {indexedDoc ? (
                PdfPaneBody(viewerPage || lastPage || 1)
              ) : (
                <div className="flex-1 flex items-center justify-center p-6 text-xs text-[#8D918C] text-center">
                  Upload a PDF from the sidebar to read it side-by-side here.
                </div>
              )}
            </div>
          )}

          {/* Right Main Reading & Study Area */}
          <main
            className="flex-1 flex flex-col min-w-0 bg-[#FAF9F6] relative overflow-hidden"
            style={{
              backgroundImage: "radial-gradient(#E3DFD5 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            {/* TAB 1: ASK */}
            {activeTab === "chat" && (
              <>
                <div
                  ref={chatScrollRef}
                  onScroll={handleChatScroll}
                  className="flex-1 overflow-y-auto px-4 md:px-10 py-8 relative"
                >
                  <div className="mx-auto max-w-2xl space-y-6">
                    {messages.length === 0 ? (
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="py-8 md:py-14 text-center"
                      >
                        <StudyDeskIllustration />
                        <h2 className="font-serif-display text-3xl md:text-4xl font-medium tracking-tight text-[#1F2421] mt-4">
                          What are we studying today?
                        </h2>
                        <p className="text-sm text-[#666B66] mt-2.5 max-w-md mx-auto leading-relaxed">
                          Upload a chapter and ask anything—every answer points straight back to the exact page in your notes.
                        </p>

                        {indexedDoc && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className={`mt-6 mx-auto max-w-xl rounded-2xl border border-[#CFE0D9] bg-[#F2F7F4] p-4 text-left ${CARD_SHADOW}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <CheckCircle2 className="h-4 w-4 text-[#2F5D50] shrink-0" />
                                <span className="text-xs font-semibold text-[#1F2421] truncate">
                                  Chapter Ready: {indexedDoc.filename}
                                </span>
                              </div>
                              <span className="text-[11px] font-medium text-[#2F5D50] shrink-0">
                                {indexedDoc.pages} pages
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2 mt-3">
                              {lastPage > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSplitDesk(true);
                                    openCitation(lastPage);
                                  }}
                                  className="rounded-full bg-[#2F5D50] hover:bg-[#264D42] px-3 py-1 text-[11px] font-semibold text-white transition"
                                >
                                  Continue on Page {lastPage}
                                </button>
                              )}
                              {[
                                `Summarize ${indexedDoc.filename}`,
                                "Key formulas & definitions",
                                "5 likely exam questions",
                              ].map((q) => (
                                <button
                                  key={q}
                                  onClick={() => sendQuestion(q)}
                                  className="rounded-full border border-[#B8D1C7] bg-white hover:bg-[#2F5D50] hover:text-white hover:border-[#2F5D50] px-3 py-1 text-[11px] font-medium text-[#2F5D50] transition"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}

                        {weakTopics.length > 0 && (
                          <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            className={`mt-4 mx-auto max-w-xl rounded-2xl border border-[#EDD8AB] bg-[#FEF9EF] px-4 py-3 flex items-center justify-between gap-3 text-left ${CARD_SHADOW}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="h-8 w-8 rounded-xl bg-[#FCF2DD] text-[#C88A2E] flex items-center justify-center shrink-0">
                                <Target className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#1F2421]">
                                  {weakTopics.length} weak {weakTopics.length === 1 ? "spot" : "spots"} waiting
                                </p>
                                <p className="text-[11px] text-[#7D5A1C] truncate">
                                  Quick 2-minute flashcard review?
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={startDailyWeakSpotReview}
                              className="shrink-0 rounded-full bg-[#C88A2E] hover:bg-[#B07723] px-3.5 py-1.5 text-[11px] font-semibold text-white transition"
                            >
                              Review now
                            </button>
                          </motion.div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-7 max-w-xl mx-auto">
                          {STARTER_PROMPTS.map((item) => (
                            <button
                              key={item.text}
                              onClick={() => sendQuestion(item.text)}
                              className={`text-left rounded-2xl border border-[#E6E2D8] bg-white px-4 py-3.5 text-xs font-medium text-[#313733] leading-relaxed transition flex items-start gap-2.5 ${CARD_SHADOW} ${item.tint}`}
                            >
                              <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${item.dot}`} />
                              <span>{item.text}</span>
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    ) : (
                      messages.map((msg, idx) => {
                        const prevUser = messages
                          .slice(0, idx)
                          .reverse()
                          .find((m) => m.role === "user");
                        return (
                          <div
                            key={idx}
                            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                          >
                            {msg.role === "user" ? (
                              <div className="max-w-[82%] rounded-2xl rounded-br-md bg-[#2F5D50] px-4 py-2.5 text-sm text-white leading-relaxed shadow-sm">
                                {msg.content}
                              </div>
                            ) : (
                              <div className={`w-full max-w-[95%] rounded-2xl border border-[#E4E0D6] bg-white p-5 space-y-2.5 ${CARD_SHADOW}`}>
                                {msg.mode && msg.mode !== "normal" && (
                                  <span
                                    className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                      msg.mode === "eli10"
                                        ? "bg-[#FCF2DD] text-[#9E6B1E]"
                                        : "bg-[#E8F0F6] text-[#2E506E]"
                                    }`}
                                  >
                                    {msg.mode === "eli10" ? "Simple explanation" : "Exam-ready answer"}
                                  </span>
                                )}
                                <div className="space-y-2.5 text-sm [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:rounded [&_code]:bg-[#F3F1EB] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-xs [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[#E6E2D8] [&_th]:bg-[#F7F5F0] [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs">
                                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                                    {msg.content}
                                  </ReactMarkdown>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 pt-1.5 border-t border-[#F3F0E8]">
                                  <button
                                    onClick={() => handleCopy(msg.content, idx)}
                                    className="inline-flex items-center gap-1 text-[11px] text-[#7A7F7B] hover:text-[#1F2421] transition"
                                  >
                                    {copiedIdx === idx ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-[#2F5D50]" /> Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" /> Copy
                                      </>
                                    )}
                                  </button>
                                  {prevUser && (
                                    <button
                                      onClick={() => sendQuestion(prevUser.content, "eli10")}
                                      disabled={asking}
                                      className="inline-flex items-center gap-1 text-[11px] text-[#7A7F7B] hover:text-[#9E6B1E] disabled:opacity-40 transition"
                                    >
                                      <Wand2 className="h-3.5 w-3.5" /> Explain simpler
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleSaveToWeakSpots(idx)}
                                    className="inline-flex items-center gap-1 text-[11px] text-[#7A7F7B] hover:text-[#B55134] transition"
                                  >
                                    {savedWeakIdx === idx ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-[#C88A2E]" /> Saved
                                      </>
                                    ) : (
                                      <>
                                        <BookmarkPlus className="h-3.5 w-3.5" /> Save to Weak Spots
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                    {asking && (
                      <div className={`w-full max-w-[75%] rounded-2xl border border-[#E8E4DA] bg-white p-5 ${CARD_SHADOW}`}>
                        <div className="flex items-center gap-2 text-xs text-[#6B706C] mb-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2F5D50]" />
                          Checking your notes...
                        </div>
                        <SkeletonLines count={3} />
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                </div>

                <AnimatePresence>
                  {showScrollBottom && (
                    <motion.button
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      onClick={scrollToBottom}
                      aria-label="Scroll to bottom"
                      className="no-print absolute bottom-28 right-6 md:right-10 h-9 w-9 rounded-full border border-[#DDD8CC] bg-white shadow-md hover:border-[#2F5D50] text-[#2F5D50] flex items-center justify-center transition z-10"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </motion.button>
                  )}
                </AnimatePresence>

                <div className="no-print border-t border-[#E6E1D6] bg-[#FAF9F6]/95 backdrop-blur-sm px-4 md:px-10 py-4 shrink-0">
                  <div className="mx-auto max-w-2xl space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { key: "normal", label: "Standard", active: "bg-[#EBF2EF] text-[#2F5D50]" },
                            { key: "eli10", label: "Explain simply", active: "bg-[#FCF2DD] text-[#9E6B1E]" },
                            { key: "exam", label: "Exam answer", active: "bg-[#E8F0F6] text-[#2E506E]" },
                          ] as { key: AnswerMode; label: string; active: string }[]
                        ).map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setAnswerMode(m.key)}
                            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                              answerMode === m.key
                                ? m.active
                                : "text-[#7A7F7B] hover:text-[#1F2421] hover:bg-[#EEECE5]"
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <span className="hidden sm:inline text-[10px] text-[#9CA09C]">
                        Press <kbd className="rounded border border-[#DDD8CC] bg-white px-1 py-0.5 text-[10px]">/</kbd> to ask
                      </span>
                    </div>
                    <form
                      onSubmit={handleAsk}
                      className={`flex items-center gap-2 rounded-2xl border border-[#D8D3C6] bg-white p-2 focus-within:border-[#2F5D50] transition ${CARD_SHADOW}`}
                    >
                      <input
                        ref={chatInputRef}
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Ask anything about your PDF..."
                        className="flex-1 bg-transparent px-3 py-1.5 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={asking || !question.trim()}
                        className="h-9 w-9 rounded-xl bg-[#2F5D50] hover:bg-[#264D42] disabled:bg-[#E2DFD7] disabled:text-[#9CA09C] text-white flex items-center justify-center transition shrink-0"
                        aria-label="Send"
                      >
                        <ArrowUp className="h-4 w-4 stroke-[2.2]" />
                      </button>
                    </form>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: TEACH BACK */}
            {activeTab === "teach" && (
              <div className="flex-1 overflow-y-auto px-4 md:px-10 py-8">
                <div className="mx-auto max-w-2xl space-y-6">
                  <div className={`rounded-2xl border bg-gradient-to-r p-5 flex items-center justify-between gap-4 ${CARD_SHADOW} ${TAB_THEME.teach.bannerBg}`}>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[#C86446] text-white flex items-center justify-center shadow-xs shrink-0">
                        <GraduationCap className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="font-serif-display text-2xl font-medium tracking-tight text-[#1F2421]">Teach Back</h2>
                        <p className="text-xs text-[#6B4E44] mt-0.5">
                          Explain a topic in your own words. Scores below 7/10 go into Weak Spots automatically.
                        </p>
                      </div>
                    </div>
                    <TeachBackGraphic />
                  </div>

                  {!indexedDoc && <NoPdfBanner />}

                  <form onSubmit={handleTeachBack} className={`space-y-4 rounded-2xl border border-[#E8E4DA] bg-white p-6 ${CARD_SHADOW}`}>
                    <div>
                      <label className="block text-xs font-semibold text-[#4C524E] mb-1.5">Topic</label>
                      <input
                        type="text"
                        value={teachTopic}
                        onChange={(e) => setTeachTopic(e.target.value)}
                        placeholder="e.g. Client-Server Architecture"
                        className="w-full rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:border-[#C86446] focus:bg-white focus:outline-none transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#4C524E] mb-1.5">Your explanation</label>
                      <textarea
                        rows={5}
                        value={teachExplanation}
                        onChange={(e) => setTeachExplanation(e.target.value)}
                        placeholder="Explain it like you're teaching a friend..."
                        className="w-full rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:border-[#C86446] focus:bg-white focus:outline-none transition"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!indexedDoc || teachLoading || !teachTopic.trim() || !teachExplanation.trim()}
                      className={`rounded-xl disabled:bg-[#D5D2C9] px-5 py-2.5 text-xs font-semibold text-white flex items-center gap-2 transition ${TAB_THEME.teach.button}`}
                    >
                      {teachLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Check my explanation
                    </button>
                  </form>

                  {teachError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{teachError}</div>}

                  {teachResult && (
                    <div className={`rounded-2xl border border-[#E8E4DA] bg-white p-6 space-y-5 ${CARD_SHADOW}`}>
                      <div className="flex items-start justify-between gap-4 border-b border-[#EFECE4] pb-4">
                        <div>
                          <p className="text-xs font-medium text-[#707570]">Your score</p>
                          <p className="text-sm text-[#2D3330] mt-1">{teachResult.verdict}</p>
                        </div>
                        <span className={`font-serif-display text-3xl font-semibold ${teachResult.score >= 7 ? "text-[#2F5D50]" : "text-[#C86446]"}`}>
                          {teachResult.score}<span className="font-sans text-sm font-normal text-[#9A9E99]">/10</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-xl bg-[#F2F7F4] p-4">
                          <p className="text-xs font-semibold text-[#2F5D50] mb-2">What you got right</p>
                          <ul className="space-y-1.5 text-xs text-[#2D3330] list-disc pl-4">
                            {teachResult.got_right.map((item, i) => <li key={i}>{renderWithCitations(item)}</li>)}
                          </ul>
                        </div>
                        <div className="rounded-xl bg-[#FBECE7] p-4">
                          <p className="text-xs font-semibold text-[#B55134] mb-2">Worth brushing up</p>
                          <ul className="space-y-1.5 text-xs text-[#2D3330] list-disc pl-4">
                            {teachResult.missed_or_wrong.map((item, i) => <li key={i}>{renderWithCitations(item)}</li>)}
                          </ul>
                        </div>
                      </div>

                      {teachResult.key_detail_to_memorize && (
                        <div className="rounded-xl border border-[#ECCAC0] bg-[#FDF6F4] p-4">
                          <p className="text-xs font-semibold text-[#B55134]">One thing to remember</p>
                          <p className="text-sm text-[#1F2421] mt-1">{renderWithCitations(teachResult.key_detail_to_memorize)}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: WEAK SPOTS + FLASHCARD FLIP MODE */}
            {activeTab === "weakspots" && (
              <div className="flex-1 overflow-y-auto px-4 md:px-10 py-8">
                <div className="mx-auto max-w-2xl space-y-6">
                  <div className={`rounded-2xl border bg-gradient-to-r p-5 flex items-center justify-between gap-4 ${CARD_SHADOW} ${TAB_THEME.weakspots.bannerBg}`}>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[#C88A2E] text-white flex items-center justify-center shadow-xs shrink-0">
                        <Target className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="font-serif-display text-2xl font-medium tracking-tight text-[#1F2421]">Weak Spots</h2>
                        <p className="text-xs text-[#6E5426] mt-0.5">
                          Track tricky topics, quiz yourself, or flip through flashcards.
                        </p>
                      </div>
                    </div>
                    <WeakSpotsGraphic />
                  </div>

                  {!indexedDoc && <NoPdfBanner />}

                  <div className={`rounded-2xl border border-[#E8E4DA] bg-white p-6 space-y-4 ${CARD_SHADOW}`}>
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
                        placeholder="Add a tricky topic..."
                        className="flex-1 rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:border-[#C88A2E] focus:bg-white focus:outline-none"
                      />
                      <button type="submit" className="rounded-xl border border-[#DDD8CC] bg-white hover:bg-[#FCF7EC] px-4 py-2 text-xs font-medium text-[#1F2421] transition">
                        Add
                      </button>
                    </form>

                    {weakTopics.length === 0 ? (
                      <p className="text-xs text-[#8D918C] py-1">No weak spots added yet—nice work!</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {weakTopics.map((topic) => (
                          <span key={topic} className="inline-flex items-center gap-1.5 rounded-full bg-[#FCF2DD] border border-[#EDD8AB] px-3 py-1 text-xs font-medium text-[#7D5A1C]">
                            {topic}
                            <button onClick={() => removeWeakTopic(topic)} className="text-[#9E6B1E] hover:text-[#1F2421]">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={handleGenerateRetest}
                        disabled={!indexedDoc || retestLoading || weakTopics.length === 0}
                        className={`rounded-xl disabled:bg-[#D5D2C9] px-5 py-2.5 text-xs font-semibold text-white flex items-center gap-2 transition ${TAB_THEME.weakspots.button}`}
                      >
                        {retestLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Quiz me on these
                      </button>

                      {retestQuiz.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCardMode((c) => !c);
                            setCardFlipped(false);
                          }}
                          className="rounded-xl border border-[#EDD8AB] bg-[#FCF7EC] hover:bg-[#FCF2DD] px-4 py-2.5 text-xs font-semibold text-[#9E6B1E] flex items-center gap-1.5 transition"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          {cardMode ? "Switch to Quiz View" : "Study as Cards"}
                        </button>
                      )}
                    </div>
                  </div>

                  {retestError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{retestError}</div>}

                  {/* 3D Flashcard Deck View */}
                  {retestQuiz.length > 0 && cardMode && currentCard && (
                    <div className="space-y-4">
                      <div className="perspective-1000">
                        <div
                          onClick={() => setCardFlipped((f) => !f)}
                          className={`relative h-64 w-full cursor-pointer transition-transform duration-500 preserve-3d ${
                            cardFlipped ? "rotate-y-180" : ""
                          }`}
                        >
                          {/* Front */}
                          <div className={`absolute inset-0 backface-hidden rounded-2xl border-2 border-[#EDD8AB] bg-white p-7 flex flex-col items-center justify-center text-center ${CARD_SHADOW}`}>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C88A2E] mb-3">
                              Card {cardIndex + 1} of {retestQuiz.length} · Tap to flip
                            </span>
                            <p className="font-serif-display text-lg font-medium text-[#1F2421] leading-snug">
                              {currentCard.question}
                            </p>
                          </div>

                          {/* Back */}
                          <div className={`absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border-2 border-[#B8D1C7] bg-[#F2F7F4] p-7 flex flex-col items-center justify-center text-center space-y-3 ${CARD_SHADOW}`}>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#2F5D50]">
                              Answer
                            </span>
                            <p className="text-sm font-semibold text-[#1F2421]">
                              {currentCard.options[currentCard.correct_index]}
                            </p>
                            <p className="text-xs text-[#4C524E] leading-relaxed">
                              {currentCard.explanation}
                            </p>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCitation(currentCard.page);
                              }}
                              className="rounded-md bg-white border border-[#B8D1C7] px-2.5 py-0.5 text-[11px] font-medium text-[#2F5D50]"
                            >
                              Open Page {currentCard.page}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCardFlipped(false);
                            setCardIndex((i) => (i - 1 + retestQuiz.length) % retestQuiz.length);
                          }}
                          className="rounded-full border border-[#DDD8CC] bg-white px-3.5 py-1.5 text-xs font-medium text-[#565B57] hover:bg-[#F3F1EB] flex items-center gap-1"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" /> Prev
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCardFlipped(false);
                            setCardIndex((i) => (i + 1) % retestQuiz.length);
                          }}
                          className="rounded-full border border-[#EDD8AB] bg-[#FCF7EC] px-4 py-1.5 text-xs font-semibold text-[#9E6B1E] hover:bg-[#FCF2DD] transition"
                        >
                          Still shaky
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const topicToClear = currentCard.topic;
                            if (topicToClear) removeWeakTopic(topicToClear);
                            const remaining = retestQuiz.filter((_, idx) => idx !== cardIndex);
                            setCardFlipped(false);
                            setRetestQuiz(remaining);
                            setCardIndex((i) => (remaining.length === 0 ? 0 : i % remaining.length));
                          }}
                          className="rounded-full bg-[#2F5D50] hover:bg-[#264D42] px-4 py-1.5 text-xs font-semibold text-white flex items-center gap-1 transition"
                        >
                          <Check className="h-3.5 w-3.5" /> Got it!
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Standard Quiz View */}
                  {retestQuiz.length > 0 && !cardMode && (
                    <div className="space-y-4">
                      {retestQuiz.map((q, qIdx) => {
                        const chosen = retestAnswers[qIdx];
                        const answered = chosen !== undefined;
                        const gotItRight = answered && chosen === q.correct_index;
                        return (
                          <div key={qIdx} className={`rounded-2xl border border-[#E8E4DA] bg-white p-5 space-y-3 ${CARD_SHADOW}`}>
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium text-[#1F2421]">{qIdx + 1}. {q.question}</p>
                              <button
                                onClick={() => openCitation(q.page)}
                                className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                                  viewerPage === q.page ? TAB_THEME.weakspots.pillActive : TAB_THEME.weakspots.pill
                                }`}
                              >
                                Page {q.page}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt, oIdx) => {
                                const isCorrect = oIdx === q.correct_index;
                                const isSelected = chosen === oIdx;
                                let cls = "border-[#E6E2D8] bg-[#FAF9F6] hover:bg-[#F1EFE9] text-[#2D3330]";
                                if (answered) {
                                  if (isCorrect) cls = "border-[#2F5D50] bg-[#EBF2EF] text-[#1F4037]";
                                  else if (isSelected) cls = "border-red-300 bg-red-50 text-red-700";
                                }
                                return (
                                  <button key={oIdx} disabled={answered} onClick={() => setRetestAnswers((p) => ({ ...p, [qIdx]: oIdx }))} className={`text-left rounded-xl border px-3.5 py-2.5 text-xs transition ${cls}`}>
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {answered && (
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                                <p className="text-xs text-[#565B57]">{renderWithCitations(q.explanation)}</p>
                                {gotItRight && q.topic && weakTopics.some((t) => t.toLowerCase() === q.topic?.toLowerCase()) && (
                                  <button type="button" onClick={() => removeWeakTopic(q.topic!)} className="shrink-0 rounded-full bg-[#EBF2EF] px-3 py-1 text-[11px] font-medium text-[#2F5D50] hover:bg-[#2F5D50] hover:text-white transition">
                                    Mark mastered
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

            {/* TAB 4: EXAM PREP */}
            {activeTab === "exam" && (
              <div className="flex-1 overflow-y-auto px-4 md:px-10 py-8">
                <div className="mx-auto max-w-2xl space-y-6">
                  <div className={`rounded-2xl border bg-gradient-to-r p-5 flex items-center justify-between gap-4 ${CARD_SHADOW} ${TAB_THEME.exam.bannerBg}`}>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[#3B6285] text-white flex items-center justify-center shadow-xs shrink-0">
                        <FileCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="font-serif-display text-2xl font-medium tracking-tight text-[#1F2421]">Exam Prep</h2>
                        <p className="text-xs text-[#3C5368] mt-0.5">
                          Paste your syllabus or past questions (optional) to build a predicted question sheet.
                        </p>
                      </div>
                    </div>
                    <ExamPrepGraphic />
                  </div>

                  {!indexedDoc && <NoPdfBanner />}

                  <div className={`no-print rounded-2xl border border-[#E8E4DA] bg-white p-6 space-y-3 ${CARD_SHADOW}`}>
                    <textarea
                      rows={4}
                      value={syllabusInput}
                      onChange={(e) => setSyllabusInput(e.target.value)}
                      placeholder="Optional: paste syllabus or past-year questions..."
                      className="w-full rounded-xl border border-[#DDD8CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:border-[#3B6285] focus:bg-white focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={handleExamPredict}
                        disabled={!indexedDoc || examLoading}
                        className={`rounded-xl disabled:bg-[#D5D2C9] px-5 py-2.5 text-xs font-semibold text-white flex items-center gap-2 transition ${TAB_THEME.exam.button}`}
                      >
                        {examLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Build practice sheet
                      </button>
                      {examResult && (
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="rounded-xl border border-[#C5D6E6] bg-[#F5F9FC] hover:bg-[#E8F0F6] px-4 py-2.5 text-xs font-semibold text-[#2E506E] flex items-center gap-1.5 transition"
                        >
                          <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                        </button>
                      )}
                    </div>
                  </div>

                  {examLoading && (
                    <div className={`rounded-2xl border border-[#E8E4DA] bg-white p-6 ${CARD_SHADOW}`}>
                      <p className="text-xs font-medium text-[#3B6285] mb-3">Drafting your practice sheet...</p>
                      <SkeletonLines count={5} />
                    </div>
                  )}

                  {examError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{examError}</div>}

                  {examResult && (
                    <div className="space-y-6">
                      {examResult.coverage_checklist && examResult.coverage_checklist.length > 0 && (
                        <div className="space-y-2.5">
                          <h3 className="text-sm font-semibold text-[#2E506E]">Priority Coverage Checklist</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {examResult.coverage_checklist.map((item, i) => (
                              <div key={i} className={`rounded-xl border border-[#E8E4DA] bg-white p-3.5 space-y-1.5 ${CARD_SHADOW}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-xs font-semibold text-[#1F2421]">{item.topic}</p>
                                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${priorityBadge(item.priority)}`}>
                                    {item.priority}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#6B706C] leading-relaxed">{item.reason}</p>
                                {item.pages && (
                                  <p className="text-[10px] font-medium text-[#3B6285]">Pages: {item.pages}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {[
                        { title: "2-Mark Questions", items: examResult.two_mark },
                        { title: "5-Mark Questions", items: examResult.five_mark },
                        { title: "10-Mark Questions", items: examResult.ten_mark },
                      ].map((group) => (
                        <div key={group.title} className="space-y-2.5">
                          <h3 className="text-sm font-semibold text-[#2E506E]">{group.title}</h3>
                          <div className={`divide-y divide-[#EFECE4] rounded-2xl border border-[#E8E4DA] bg-white ${CARD_SHADOW}`}>
                            {group.items.map((q, i) => (
                              <div key={i} className="p-4">
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-sm font-medium text-[#1F2421]">{q.question}</p>
                                  <button
                                    onClick={() => openCitation(q.page)}
                                    className={`no-print shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                                      viewerPage === q.page ? TAB_THEME.exam.pillActive : TAB_THEME.exam.pill
                                    }`}
                                  >
                                    Page {q.page}
                                  </button>
                                </div>
                                <p className="text-xs text-[#6B706C] mt-1">{q.key_point}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: MIND MAP */}
            {activeTab === "mindmap" && (
              <div className="flex-1 overflow-y-auto px-4 md:px-10 py-8">
                <div className="mx-auto max-w-4xl space-y-6">
                  <div className={`rounded-2xl border bg-gradient-to-r p-5 flex items-center justify-between gap-4 ${CARD_SHADOW} ${TAB_THEME.mindmap.bannerBg}`}>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[#6D4C7D] text-white flex items-center justify-center shadow-xs shrink-0">
                        <GitBranch className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="font-serif-display text-2xl font-medium tracking-tight text-[#1F2421]">Mind Map</h2>
                        <p className="text-xs text-[#5B4366] mt-0.5">
                          See how the ideas in your notes connect at a glance.
                        </p>
                      </div>
                    </div>
                    <MindMapGraphic />
                  </div>

                  {!indexedDoc && <NoPdfBanner />}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={mindMapFocus}
                      onChange={(e) => setMindMapFocus(e.target.value)}
                      placeholder="Focus topic (leave blank for the whole PDF)..."
                      className="flex-1 rounded-xl border border-[#DDD8CC] bg-white px-3.5 py-2.5 text-sm text-[#1F2421] placeholder-[#9CA09C] focus:border-[#6D4C7D] focus:outline-none"
                    />
                    <button
                      onClick={handleGenerateMindMap}
                      disabled={!indexedDoc || mindMapLoading}
                      className={`rounded-xl disabled:bg-[#D5D2C9] px-5 py-2.5 text-xs font-semibold text-white flex items-center justify-center gap-2 transition shrink-0 ${TAB_THEME.mindmap.button}`}
                    >
                      {mindMapLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Draw map
                    </button>
                  </div>

                  {mindMapError && <div className="rounded-xl border border-[#E6DEC8] bg-[#FBF7EC] p-3 text-xs text-[#6B5A2B]">{mindMapError}</div>}

                  {mindMapResult && (
                    <div className={`rounded-2xl border border-[#E8E4DA] bg-white p-6 overflow-x-auto space-y-4 ${CARD_SHADOW}`}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#5B3D6A]">{mindMapResult.title}</h3>
                        {mindMapSvg && (
                          <button
                            type="button"
                            onClick={handleDownloadMindMapSvg}
                            className="rounded-lg border border-[#DBC9E3] bg-[#FAF7FB] hover:bg-[#F2EBF5] px-3 py-1.5 text-[11px] font-semibold text-[#5B3D6A] flex items-center gap-1.5 transition"
                          >
                            <Download className="h-3.5 w-3.5" /> Download SVG
                          </button>
                        )}
                      </div>
                      {mindMapSvg ? (
                        <div className="flex justify-center [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: mindMapSvg }} />
                      ) : (
                        <pre className="text-xs text-[#565B57] whitespace-pre-wrap">{mindMapResult.mermaid_code}</pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Slide-over Source Viewer Drawer (when NOT in Split Desk) */}
      <AnimatePresence>
        {viewerPage !== null && !splitDesk && (
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
            className="no-print fixed right-0 top-0 bottom-0 z-30 w-full md:w-[460px] border-l border-[#E4E0D6] bg-white flex flex-col shadow-xl"
          >
            <div className="h-14 border-b border-[#EFECE4] px-5 flex items-center justify-between shrink-0 bg-[#FAF9F6]">
              <span className="text-sm font-semibold text-[#1F2421]">Page {viewerPage}</span>
              <button
                onClick={() => setViewerPage(null)}
                title="Close (Esc)"
                className="rounded-lg p-1.5 text-[#707570] hover:bg-[#EEECE5] hover:text-[#1F2421] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {PdfPaneBody(viewerPage)}
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}