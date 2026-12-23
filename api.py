import os
import shutil
import sys
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from fastapi.responses import FileResponse

# Add the 'src' folder to Python's path FIRST
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(BASE_DIR, "src"))

# Now import from src/
from ingest import load_pdf_pages
from chunker import chunk_pages
from embedder import build_vector_store
from rag import (
    ask_study_assistant,
    ask_study_assistant_with_mode,
    generate_flashcards,
    generate_summary,
    generate_quiz,
    evaluate_teach_back,
    generate_weak_spot_quiz,
    predict_exam_questions,
    generate_mind_map,
)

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

# Use /tmp/data on Vercel (only writable dir in serverless), absolute 'data/' folder locally
UPLOAD_DIR = "/tmp/data" if os.getenv("VERCEL") else os.path.join(BASE_DIR, "data")
os.makedirs(UPLOAD_DIR, exist_ok=True)


def _safe_session_id(session_id: str) -> str:
    return "".join(c for c in session_id if c.isalnum() or c in ("-", "_")) or "default"


def _find_session_pdf(safe_id: str) -> str | None:
    """Finds the saved PDF for a session on disk."""
    direct_path = os.path.join(UPLOAD_DIR, f"{safe_id}.pdf")
    if os.path.exists(direct_path):
        return direct_path

    # Fallback: check if any PDF in UPLOAD_DIR contains the session ID
    if os.path.isdir(UPLOAD_DIR):
        for fname in os.listdir(UPLOAD_DIR):
            if fname.lower().endswith(".pdf") and safe_id in fname:
                return os.path.join(UPLOAD_DIR, fname)

    return None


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
    Receives a PDF upload, saves it permanently to data/{session_id}.pdf,
    extracts text, chunks it, and updates ChromaDB for that user session.
    """
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    safe_id = _safe_session_id(session_id)

    # Save the uploaded PDF permanently into the upload folder
    file_path = os.path.join(UPLOAD_DIR, f"{safe_id}.pdf")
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
        "message": "PDF processed and indexed successfully!",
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
        "answer": answer,
    }


class StudyToolRequest(BaseModel):
    session_id: str = "default"
    count: int = 8


@app.post("/flashcards")
@app.post("/api/flashcards")
def flashcards_endpoint(request: StudyToolRequest):
    """Generates interactive flashcards from the indexed PDF."""
    try:
        cards = generate_flashcards(session_id=request.session_id, num_cards=request.count)
        if not cards:
            raise HTTPException(status_code=404, detail="No indexed PDF found for this session.")
        return {"flashcards": cards}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate flashcards: {str(e)}")


@app.post("/summary")
@app.post("/api/summary")
def summary_endpoint(request: StudyToolRequest):
    """Generates a structured Markdown cheat sheet from the indexed PDF."""
    try:
        summary = generate_summary(session_id=request.session_id)
        return {"summary": summary}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate summary: {str(e)}")


@app.post("/quiz")
@app.post("/api/quiz")
def quiz_endpoint(request: StudyToolRequest):
    """Generates a multiple-choice practice quiz from the indexed PDF."""
    try:
        questions = generate_quiz(session_id=request.session_id, num_questions=min(request.count, 10))
        if not questions:
            raise HTTPException(status_code=404, detail="No indexed PDF found for this session.")
        return {"quiz": questions}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate quiz: {str(e)}")


class TeachBackRequest(BaseModel):
    topic: str
    explanation: str
    session_id: str = "default"


@app.post("/teach-back")
@app.post("/api/teach-back")
def teach_back_endpoint(request: TeachBackRequest):
    """Grades a student's own explanation of a topic against the indexed PDF."""
    if not request.topic.strip() or not request.explanation.strip():
        raise HTTPException(status_code=400, detail="Both topic and explanation are required.")
    try:
        result = evaluate_teach_back(
            topic=request.topic.strip(),
            user_explanation=request.explanation.strip(),
            session_id=request.session_id,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to evaluate explanation: {str(e)}")


class WeakSpotQuizRequest(BaseModel):
    weak_topics: list[str]
    session_id: str = "default"
    count: int = 5


@app.post("/weak-spot-quiz")
@app.post("/api/weak-spot-quiz")
def weak_spot_quiz_endpoint(request: WeakSpotQuizRequest):
    """Generates a targeted mini-quiz only from the student's weak topics."""
    cleaned = [t.strip() for t in request.weak_topics if t.strip()]
    if not cleaned:
        raise HTTPException(status_code=400, detail="Provide at least one weak topic.")
    try:
        questions = generate_weak_spot_quiz(
            weak_topics=cleaned,
            session_id=request.session_id,
            num_questions=min(max(request.count, 1), 10),
        )
        if not questions:
            raise HTTPException(status_code=404, detail="No matching PDF content found for those topics.")
        return {"quiz": questions}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate re-test quiz: {str(e)}")


class ExamPredictorRequest(BaseModel):
    session_id: str = "default"
    syllabus_or_pyqs: str = ""


@app.post("/exam-predictor")
@app.post("/api/exam-predictor")
def exam_predictor_endpoint(request: ExamPredictorRequest):
    """Predicts 2/5/10-mark exam questions and builds a priority coverage checklist."""
    try:
        result = predict_exam_questions(
            session_id=request.session_id,
            syllabus_or_pyqs=request.syllabus_or_pyqs,
        )
        if not result.get("two_mark") and not result.get("coverage_checklist"):
            raise HTTPException(status_code=404, detail="No indexed PDF found for this session.")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to predict exam questions: {str(e)}")


class MindMapRequest(BaseModel):
    session_id: str = "default"
    focus_topic: str = ""


@app.post("/mind-map")
@app.post("/api/mind-map")
def mind_map_endpoint(request: MindMapRequest):
    """Generates a Mermaid.js concept/mind map from the indexed PDF."""
    try:
        result = generate_mind_map(
            session_id=request.session_id,
            focus_topic=request.focus_topic,
        )
        if not result.get("mermaid_code"):
            raise HTTPException(status_code=404, detail="No indexed PDF found for this session.")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate mind map: {str(e)}")


class AskModeRequest(BaseModel):
    question: str
    mode: str = "normal"  # "normal", "eli10", or "exam"
    top_k: int = 8
    session_id: str = "default"
    history: list[dict] = []


@app.post("/ask-mode")
@app.post("/api/ask-mode")
def ask_mode_endpoint(request: AskModeRequest):
    """Answers a question in 'normal', 'eli10', or 'exam' mode with page citations and chat memory."""
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")
    try:
        answer = ask_study_assistant_with_mode(
            question=request.question.strip(),
            mode=request.mode,
            top_k=min(max(request.top_k, 1), 20),
            session_id=request.session_id,
            history=request.history,
        )
        return {"answer": answer, "mode": request.mode}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate answer: {str(e)}")


@app.get("/pdf/{session_id}")
@app.get("/api/pdf/{session_id}")
def get_session_pdf(session_id: str):
    """
    Serves the uploaded PDF file for a given session so the frontend
    can open it in Split Desk and jump straight to any page.
    """
    safe_id = _safe_session_id(session_id)
    pdf_path = _find_session_pdf(safe_id)

    if pdf_path:
        return FileResponse(
            pdf_path,
            media_type="application/pdf",
            headers={"Content-Disposition": "inline"},
        )

    raise HTTPException(status_code=404, detail="No PDF file found for this session.")


@app.get("/page/{session_id}/{page_number}")
@app.get("/api/page/{session_id}/{page_number}")
def get_page_chunks(session_id: str, page_number: int):
    """
    Returns the indexed text chunks for a specific page number from ChromaDB
    (useful as a quick preview popover or fallback on serverless).
    """
    try:
        from embedder import get_collection
        collection = get_collection(session_id)
        results = collection.get(
            where={"page": page_number},
            include=["documents", "metadatas"],
        )
        docs = results.get("documents") or []
        return {
            "page": page_number,
            "chunks": docs,
            "text": "\n\n".join(docs),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch page content: {str(e)}")