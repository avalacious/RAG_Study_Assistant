"use client";

import { useState } from "react";

// Define the shape of each chat message
type Message = {
  role: "user" | "assistant";
  content: string;
};

// Uses local FastAPI in dev mode, and same-origin /api/* on Vercel
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : "");

export default function Home() {
  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>("");

  // Chat state
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "Upload a PDF on the left (or ask about your already-indexed notes) and I will answer with exact page citations!",
    },
  ]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);

  // Generates and stores a unique session ID per browser so users don't overwrite each other's PDFs
  const getSessionId = () => {
    if (typeof window === "undefined") return "default";
    let id = localStorage.getItem("rag_session_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("rag_session_id", id);
    }
    return id;
  };

  // Handles uploading a PDF file to FastAPI's /api/upload endpoint
  const handleUpload = async () => {
    if (!selectedFile) {
      setUploadStatus("Please select a PDF file first.");
      return;
    }

    setUploading(true);
    setUploadStatus("Processing PDF, chunking, and creating embeddings...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("session_id", getSessionId());

      const res = await fetch(`${API_BASE_URL}/api/upload`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        setUploadStatus(`Error: ${data.detail || "Upload failed."}`);
      } else {
        setUploadStatus(
          `Indexed "${data.filename}" (${data.pages_extracted} pages, ${data.chunks_created} chunks).`
        );
      }
    } catch {
      setUploadStatus("Could not reach the API. Make sure FastAPI is running on port 8000.");
    } finally {
      setUploading(false);
    }
  };

  // Handles sending a question to FastAPI's /api/ask endpoint
  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || asking) return;

    // Immediately show the user's message in the chat
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setQuestion("");
    setAsking(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          top_k: 5,
          session_id: getSessionId(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data.detail || "Failed to get an answer."}` },
        ]);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: data.answer }]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Could not reach the backend API. Make sure uvicorn is running on http://127.0.0.1:8000.",
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Left Sidebar: PDF Upload */}
      <aside className="w-full md:w-80 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-900/60 p-6 flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-semibold text-white">RAG Study Assistant</h1>
          <p className="text-xs text-slate-400 mt-1">
            Upload your lecture slides or notes and ask questions with page citations.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <label className="text-sm font-medium text-slate-300">Upload PDF</label>
          <input
            type="file"
            accept=".pdf"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
          />
          <button
            onClick={handleUpload}
            disabled={uploading || !selectedFile}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-400 px-4 py-2 text-sm font-medium text-white transition"
          >
            {uploading ? "Indexing PDF..." : "Process & Index PDF"}
          </button>
          {uploadStatus && (
            <p className="text-xs text-slate-300 bg-slate-800/80 border border-slate-700 rounded-md p-2.5 leading-relaxed">
              {uploadStatus}
            </p>
          )}
        </div>
      </aside>

      {/* Main Area: Chat Interface */}
      <section className="flex-1 flex flex-col h-[calc(100vh-140px)] md:h-screen">
        {/* Messages List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-100 border border-slate-700"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}
          {asking && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 text-sm bg-slate-800 text-slate-400 border border-slate-700">
                Searching slides and generating cited answer...
              </div>
            </div>
          )}
        </div>

        {/* Question Input Bar */}
        <form
          onSubmit={handleAsk}
          className="border-t border-slate-800 p-4 bg-slate-900/60 flex gap-3"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about your PDF..."
            className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-400 px-5 py-2.5 text-sm font-medium text-white transition"
          >
            Ask
          </button>
        </form>
      </section>
    </main>
  );
}