import json
import os
import re
import time
from dotenv import load_dotenv  # Reads GEMINI_API_KEY from your .env file
from google import genai  # Official Google GenAI SDK
from google.genai.errors import APIError
from embedder import get_collection, search_vector_store  # Reuses your Gemini-embedding ChromaDB setup

# 1. Load environment variables from the .env file in the project root
load_dotenv()

# 2. Initialize the Gemini client (automatically picks up GEMINI_API_KEY)
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

# Fallback models in case the primary model returns 503 (high demand) or 429 (rate limit)
FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-flash-latest",
]


def _parse_json(text: str):
    """Safely strips optional markdown code fences before calling json.loads."""
    cleaned = (text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


def _generate_with_fallback(prompt: str, json_mode: bool = True):
    """
    Calls Gemini with automatic retry and model fallback when a 503
    (temporary high demand) or 429 error occurs.
    """
    config = {"response_mime_type": "application/json"} if json_mode else None
    last_error = None

    for model_name in FALLBACK_MODELS:
        for attempt in range(2):
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=config,
                )
            except APIError as e:
                last_error = e
                code = getattr(e, "code", None)
                if code in (503, 429):
                    time.sleep(2 * (attempt + 1))
                    continue
                raise

    raise last_error


def ask_study_assistant(question: str, top_k: int = 5, session_id: str = "default") -> str:
    """
    Retrieves the top_k most relevant PDF chunks from ChromaDB and asks
    Gemini to generate a clear, hybrid answer combining the student's notes
    (with [Page X] citations) and its own general knowledge.
    """
    matches = search_vector_store(question, top_k=top_k, session_id=session_id)

    if matches:
        context = "\n\n".join(f"[Page {m['page']}]: {m['text']}" for m in matches)
    else:
        context = "(No matching PDF notes found for this question.)"

    prompt = f"""You are StudyDesk, a knowledgeable AI study tutor.
Answer the student's question by combining their uploaded PDF notes with your own general knowledge:
- Use the PDF notes below as your primary anchor and cite page number(s) in separate brackets like [Page 3] (never bolded) whenever you reference a fact from them.
- Do NOT restrict yourself only to the PDF. Freely add accurate general knowledge, clearer examples, practical tips, common mistakes, and deeper explanations so the student truly understands the topic.
- If the answer is not in the notes, answer it fully using your own knowledge anyway—do NOT refuse or say "I could not find the answer in the provided PDF."
- Do NOT start answers with "Based on the provided notes".

--- NOTES ---
{context}

--- QUESTION ---
{question}

--- ANSWER ---"""

    response = _generate_with_fallback(prompt, json_mode=False)
    return response.text


def _get_session_context(
    session_id: str,
    query: str = "overview main concepts definitions",
    max_chunks: int = 24,
) -> str:
    """
    Pulls chunks spread evenly across ALL pages of the user's indexed PDF
    so summaries, flashcards, and quizzes cover the entire document (including the last page).
    """
    try:
        collection = get_collection(session_id)
        results = collection.get(include=["documents", "metadatas"])
        docs = results.get("documents") or []
        metas = results.get("metadatas") or []

        if not docs:
            return ""

        chunks = []
        for doc, meta in zip(docs, metas):
            page = meta.get("page", 0) if isinstance(meta, dict) else 0
            chunks.append((page, doc))
        chunks.sort(key=lambda x: x[0])

        # Sample evenly across the whole PDF and always include the final chunk
        if len(chunks) > max_chunks:
            step = (len(chunks) - 1) / max(max_chunks - 1, 1)
            selected = [chunks[round(i * step)] for i in range(max_chunks)]
        else:
            selected = chunks

        return "\n\n".join(f"[Page {page}]: {text}" for page, text in selected)
    except Exception:
        matches = search_vector_store(query, top_k=15, session_id=session_id)
        if not matches:
            return ""
        return "\n\n".join(f"[Page {m['page']}]: {m['text']}" for m in matches)


def generate_flashcards(session_id: str = "default", num_cards: int = 8) -> list[dict]:
    """Generates front/back flashcards with page citations from across the indexed PDF."""
    context = _get_session_context(session_id, "key concepts definitions terms facts", max_chunks=20)
    if not context:
        return []

    prompt = f"""You are a study assistant. Based ONLY on the notes below, create {num_cards} concise study flashcards covering the most important concepts, definitions, and facts across the entire document.
Return ONLY a valid JSON array of objects, with no extra text or markdown fences.
Each object must have exactly these keys:
- "front": a clear question or term
- "back": a concise, accurate answer
- "page": the source page number (integer)

--- NOTES ---
{context}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    return _parse_json(response.text)


def generate_summary(session_id: str = "default") -> str:
    """Generates a structured Markdown study summary / cheat sheet covering the entire PDF."""
    context = _get_session_context(session_id, "summary introduction conclusion main topics", max_chunks=28)
    if not context:
        return "No indexed PDF content found. Please upload a PDF first."

    prompt = f"""You are a study assistant. Using ONLY the notes below, write a clean, well-structured Markdown cheat sheet / summary covering ALL major sections and topics represented across the document.
Organize it with:
- **Overview** (2-3 sentences)
- **Key Concepts & Definitions** (bullet points)
- **Important Takeaways** (bullet points)
Always cite page numbers in separate brackets like [Page 3] (never bolded) inline where relevant.

--- NOTES ---
{context}"""

    response = _generate_with_fallback(prompt, json_mode=False)
    return response.text


def generate_quiz(session_id: str = "default", num_questions: int = 5) -> list[dict]:
    """Generates multiple-choice quiz questions with explanations and page citations."""
    context = _get_session_context(session_id, "concepts facts definitions principles examples", max_chunks=20)
    if not context:
        return []

    prompt = f"""You are a study assistant. Based ONLY on the notes below, create {num_questions} multiple-choice quiz questions spanning the document.
Return ONLY a valid JSON array of objects, with no extra text or markdown fences.
Each object must have exactly these keys:
- "question": the question text
- "options": an array of 4 concise answer choices
- "correct_index": the 0-based index (0, 1, 2, or 3) of the correct option
- "explanation": a brief explanation citing the page like [Page 3]
- "page": the source page number (integer)

--- NOTES ---
{context}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    return _parse_json(response.text)


def evaluate_teach_back(
    topic: str,
    user_explanation: str,
    session_id: str = "default",
) -> dict:
    """
    Grades a student's own explanation of a topic against the indexed PDF notes
    (Feynman Technique). Strictly checks topical relevance first.
    """
    matches = search_vector_store(topic, top_k=8, session_id=session_id)
    if not matches:
        return {
            "score": 0,
            "verdict": "No indexed PDF content found. Please upload a PDF first.",
            "got_right": [],
            "missed_or_wrong": [],
            "key_detail_to_memorize": "",
            "pages_referenced": [],
        }

    context = "\n\n".join(f"[Page {m['page']}]: {m['text']}" for m in matches)

    prompt = f"""You are a STRICT professor grading a student using the Feynman Technique ("Teach Me Back").
The assigned topic is: "{topic}".
Compare the student's explanation ONLY against the provided PDF notes below.

STRICT GRADING RULES:
1. FIRST check if the student is actually explaining "{topic}".
2. If the explanation is about a DIFFERENT topic, unrelated, or completely misses "{topic}", give a score of 0 out of 10—even if the unrelated facts they wrote are true!
3. Do NOT give credit for accurate statements about unrelated topics under "got_right"; leave "got_right" empty or state that it was off-topic.
4. Only award 7-10/10 when the student accurately covers the core concepts of "{topic}" from the notes.

Return ONLY a valid JSON object with no extra text or markdown fences, using these exact keys:
- "score": integer from 0 to 10 (strictly following the rules above; 0 for completely off-topic)
- "verdict": a short 1-sentence summary of how well they explained "{topic}"
- "got_right": array of concise strings describing what they got right about "{topic}" (include [Page X]); empty array if off-topic
- "missed_or_wrong": array of 1-4 concise strings describing important points of "{topic}" they missed or got wrong (include [Page X])
- "key_detail_to_memorize": one crisp, high-yield sentence or fact about "{topic}" from the notes they should memorize
- "pages_referenced": array of unique integer page numbers used

--- PDF NOTES ---
{context}

--- STUDENT'S EXPLANATION ---
{user_explanation}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    data = _parse_json(response.text)

    try:
        raw_score = int(round(float(data.get("score", 0))))
        data["score"] = max(0, min(10, raw_score))
    except (TypeError, ValueError):
        data["score"] = 0

    return data


def generate_weak_spot_quiz(
    weak_topics: list[str],
    session_id: str = "default",
    num_questions: int = 5,
) -> list[dict]:
    """
    Generates a targeted multiple-choice mini-quiz focused ONLY on the
    topics the student previously struggled with (from Quiz or Teach Me Back).
    """
    if not weak_topics:
        return []

    seen_texts = set()
    context_parts = []
    for topic in weak_topics[:6]:
        matches = search_vector_store(topic, top_k=3, session_id=session_id)
        for m in matches:
            key = (m["page"], m["text"][:80])
            if key not in seen_texts:
                seen_texts.add(key)
                context_parts.append(f"[Page {m['page']}]: {m['text']}")

    if not context_parts:
        return []

    context = "\n\n".join(context_parts)
    topics_list = ", ".join(weak_topics)

    prompt = f"""You are a study assistant creating a targeted RE-TEST mini-quiz.
The student previously struggled with these specific topics: {topics_list}.

Using ONLY the PDF notes below, generate {num_questions} multiple-choice questions designed specifically to test and reinforce those weak spots.
Return ONLY a valid JSON array of objects, with no extra text or markdown fences.
Each object must have exactly these keys:
- "topic": the specific weak topic being tested
- "question": the question text
- "options": an array of 4 concise answer choices
- "correct_index": the 0-based index (0, 1, 2, or 3) of the correct option
- "explanation": a brief explanation citing the page like [Page 3]
- "page": the source page number (integer)

--- NOTES ---
{context}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    return _parse_json(response.text)


def predict_exam_questions(
    session_id: str = "default",
    syllabus_or_pyqs: str = "",
) -> dict:
    """
    Analyzes the entire indexed PDF (plus optional syllabus or past-year questions)
    to predict likely 2-mark, 5-mark, and 10-mark exam questions and produce a
    priority coverage checklist by page.
    """
    context = _get_session_context(
        session_id,
        "important definitions concepts architecture diagrams comparisons exam",
        max_chunks=28,
    )
    if not context:
        return {
            "two_mark": [],
            "five_mark": [],
            "ten_mark": [],
            "coverage_checklist": [],
        }

    pyq_block = (
        f"\n--- OPTIONAL SYLLABUS / PAST-YEAR QUESTIONS ---\n{syllabus_or_pyqs.strip()}\n"
        if syllabus_or_pyqs.strip()
        else "\n(No syllabus or past-year questions provided; infer exam weight from concept density in the PDF notes.)\n"
    )

    prompt = f"""You are a university exam paper setter analyzing a student's lecture notes.
Using ONLY the PDF notes below (and prioritizing any topics matched in the optional syllabus/past-year questions), predict the most likely exam questions and rank which pages matter most.

Return ONLY a valid JSON object with no extra text or markdown fences, using these exact keys:
- "two_mark": array of 4 objects, each with:
  - "question": short definition/recall question
  - "key_point": 1-sentence model answer hint
  - "page": integer page number
- "five_mark": array of 3 objects, each with:
  - "question": explain/compare/how-it-works question
  - "key_point": concise bullet-worthy hint of points to cover
  - "page": integer page number
- "ten_mark": array of 2 objects, each with:
  - "question": comprehensive long-answer/architecture question
  - "key_point": brief outline of sections required for full marks
  - "page": integer page number
- "coverage_checklist": array of 5-8 objects representing major topics across the PDF, each with:
  - "topic": concise topic name
  - "pages": string like "Pages 1-3" or "Page 13"
  - "priority": exactly one of "High", "Medium", or "Low"
  - "reason": 1 short sentence explaining why (e.g., core concept, repeated in syllabus, or minor background)

--- PDF NOTES ---
{context}
{pyq_block}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    return _parse_json(response.text)


def generate_mind_map(session_id: str = "default", focus_topic: str = "") -> dict:
    """
    Generates a clean Mermaid.js flowchart/mind map showing how the main topics
    and concepts in the indexed PDF connect to each other.
    """
    if focus_topic.strip():
        matches = search_vector_store(focus_topic.strip(), top_k=10, session_id=session_id)
        context = "\n\n".join(f"[Page {m['page']}]: {m['text']}" for m in matches) if matches else ""
    else:
        context = _get_session_context(
            session_id,
            "overview main topics architecture concepts relationships",
            max_chunks=24,
        )

    if not context:
        return {
            "title": "",
            "mermaid_code": "",
            "key_connections": [],
        }

    focus_instruction = (
        f'Focus the mind map around the topic: "{focus_topic.strip()}".'
        if focus_topic.strip()
        else "Map out the major chapters, concepts, and how they connect across the entire document."
    )

    prompt = f"""You are a study assistant creating a visual concept map for a student.
{focus_instruction}
Using ONLY the PDF notes below, return a valid Mermaid.js top-down flowchart (`flowchart TD`) that clearly visualizes how the key concepts connect.

Strict Mermaid syntax rules so it renders without errors:
- Start the code with `flowchart TD`
- Use simple alphanumeric node IDs like A, B, C1, C2
- Wrap ALL node labels in double quotes, e.g. `A["Client-Server Architecture"]`
- Do NOT use parentheses (), brackets [], curly braces {{}}, or quotes inside node labels
- Keep labels short (2-5 words max) and aim for 10-16 nodes total
- Do NOT include markdown backticks (```) inside the string

Return ONLY a valid JSON object with no extra text or markdown fences, using these exact keys:
- "title": short descriptive title for the map
- "mermaid_code": the raw Mermaid.js code string starting with `flowchart TD`
- "key_connections": array of 3-5 short strings summarizing the most important relationships shown (with [Page X] citations)

--- PDF NOTES ---
{context}"""

    response = _generate_with_fallback(prompt, json_mode=True)
    data = _parse_json(response.text)

    if isinstance(data.get("mermaid_code"), str):
        code = data["mermaid_code"].strip()
        code = re.sub(r"^```(?:mermaid)?\s*", "", code)
        code = re.sub(r"\s*```$", "", code)
        data["mermaid_code"] = code

    return data


def ask_study_assistant_with_mode(
    question: str,
    mode: str = "normal",
    top_k: int = 8,
    session_id: str = "default",
    history: list[dict] | None = None,
) -> str:
    """
    Answers a student's question using the indexed PDF + recent chat history
    + Gemini's own general knowledge so students get both cited note references
    and deeper, helpful explanations.
    """
    history = history or []

    last_user_msg = next(
        (m.get("content", "") for m in reversed(history) if m.get("role") == "user"),
        "",
    )
    q_lower = question.lower()
    is_followup = len(question.split()) <= 20 and any(
        kw in q_lower
        for kw in (
            "same",
            "that",
            "it",
            "this",
            "more",
            "again",
            "above",
            "those",
            "them",
            "mode",
            "previous",
            "expand",
            "point",
            "explain",
            "rewrite",
            "simpler",
            "shorter",
        )
    )
    search_query = f"{last_user_msg} {question}".strip() if is_followup and last_user_msg else question
    sq_lower = search_query.lower()

    is_broad = any(
        kw in sq_lower
        for kw in (
            "all definitions",
            "most important definitions",
            "definitions",
            "define all",
            "list the",
            "summarize",
            "summary",
            "overview",
            "main topics",
            "topics",
            "key concepts",
            "important points",
            "cheat sheet",
            "everything",
            "syllabus",
            "chapter",
            "exam-style questions",
        )
    )

    if is_broad:
        context = _get_session_context(session_id, search_query, max_chunks=28)
    else:
        matches = search_vector_store(search_query, top_k=top_k, session_id=session_id)
        context = "\n\n".join(f"[Page {m['page']}]: {m['text']}" for m in matches) if matches else ""

    if not context:
        context = "(No matching PDF notes found for this question. Answer using your own general knowledge.)"

    history_block = ""
    if history:
        recent = history[-6:]
        formatted = "\n".join(
            f"{'Student' if m.get('role') == 'user' else 'Assistant'}: {m.get('content', '')}"
            for m in recent
        )
        history_block = f"\n--- RECENT CONVERSATION ---\n{formatted}\n"

    mode_key = (mode or "normal").strip().lower()
    if mode_key == "eli10":
        style_instruction = """Explain this as if you are teaching a curious 10-year-old.
- Use super simple everyday language (no scary jargon without explaining it).
- Include ONE fun, relatable real-world analogy.
- Anchor it to the student's notes with [Page X] citations where relevant, and freely use your own general knowledge to make the explanation click.
- Keep it short, clear, and engaging."""
    elif mode_key == "exam":
        style_instruction = """Write a formal, high-scoring university exam answer (5 to 10 mark style).
Structure it cleanly in Markdown with:
- **Definition / Introduction** (1-2 crisp formal sentences)
- **Key Points / Core Concepts** (numbered or bulleted, bold key terms)
- **Working / Architecture / Example** (from the notes and your own knowledge)
- **Conclusion / Significance** (1-2 sentences)
Cite the source page number(s) in separate brackets like [Page 3] (never bolded) inline where facts come from the notes, and fill in any missing standard points examiners expect using your own knowledge."""
    else:
        style_instruction = """Answer as a knowledgeable tutor.
- Start with what the student's notes say and cite the exact page number(s) in separate brackets like [Page 3] (never bolded).
- Then expand using your own general knowledge—add helpful context, extra examples, common mistakes, or related concepts that aren't in the notes so the student actually understands it deeply.
- If the student asks for a list of definitions, key concepts, or a summary, be comprehensive and cover all major topics from across every page shown in the notes (at least 8–12 items if available)."""

    prompt = f"""You are StudyDesk, an intelligent AI study tutor.
Use the RECENT CONVERSATION to understand follow-up requests like "do the same", "explain that", or "in exam mode".
{style_instruction}

Rules:
- Use the retrieved PDF notes below as your primary anchor and cite them inline as [Page X] (never bolded).
- Do NOT restrict yourself to only the PDF. Freely add accurate general knowledge, better examples, practical tips, and deeper explanation where it helps the student learn.
- If a fact comes from your own knowledge rather than the notes, just explain it naturally (no need to cite a page for it).
- If the answer is not in the notes, answer it fully using your own knowledge—never refuse or say "I could not find the answer in the provided PDF."
- Do NOT start answers with "Based on the provided notes".

--- NOTES ---
{context}
{history_block}
--- CURRENT QUESTION ---
{question}

--- ANSWER ---"""

    response = _generate_with_fallback(prompt, json_mode=False)
    return response.text


if __name__ == "__main__":
    test_question = "What are the characteristics of data and the different types of data?"
    print(f"Question: {test_question}\n")
    print("Thinking...\n")

    answer = ask_study_assistant(test_question, top_k=5)
    print(answer)