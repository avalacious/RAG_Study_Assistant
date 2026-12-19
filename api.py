import os
import shutil
import sys
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Add the 'src' folder to Python's path so we can import your existing modules directly
sys.path.append(os.path.join(os.path.dirname(__file__), "src"))

from ingest import load_pdf_pages
from chunker import chunk_pages
from embedder import build_vector_store
from rag import ask_study_assistant

# 1. Initialize the FastAPI app
app = FastAPI(title="Hybrid RAG Study Assistant API")

# 2. Enable CORS (needed for local dev; on Vercel both share the same domain)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Use /tmp on Vercel (the only writable directory in serverless functions), local 'data' on PC
UPLOAD_DIR = "/tmp/data" if os.getenv("VERCEL") else "data"
os.makedirs(UPLOAD_DIR, exist_ok=True)


# Define the expected JSON shape for the /api/ask endpoint
class QuestionRequest(BaseModel):
    question: str
    top_k: int = 5
    session_id: str = "default"


@app.get("/")
@app.get("/api")
def health_check():
    """Simple check to confirm the API server is running."""
    return {"status": "online", "message": "RAG Study Assistant API is ready!"}


@app.post("/upload")
@app.post("/api/upload")
async def upload_pdf(
    file: UploadFile = File(...),
    session_id: str = Form("default"),
):
    """
    Receives a PDF upload, extracts text, chunks it, and updates ChromaDB for that user session.
    """
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    # Save the uploaded PDF into the writable upload folder
    file_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    # Run your existing ingestion -> chunking -> embedding pipeline
    pages = load_pdf_pages(file_path)
    chunks = chunk_pages(pages, chunk_size=500, overlap=100)
    build_vector_store(chunks, session_id=session_id)

    return {
        "filename": file.filename,
        "pages_extracted": len(pages),
        "chunks_created": len(chunks),
        "message": "PDF processed and indexed successfully!"
    }


@app.post("/ask")
@app.post("/api/ask")
def ask_question(request: QuestionRequest):
    """
    Receives a student's question, searches ChromaDB for their session, and returns a cited Gemini answer.
    """
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    answer = ask_study_assistant(
        request.question,
        top_k=request.top_k,
        session_id=request.session_id,
    )
    return {
        "question": request.question,
        "answer": answer
    }