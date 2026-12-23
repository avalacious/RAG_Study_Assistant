import os
import time
import chromadb
from google import genai
from google.genai import types
from google.genai.errors import APIError, ClientError
from dotenv import load_dotenv

load_dotenv()

# Initialize Gemini client (automatically reads GEMINI_API_KEY from .env / Vercel env vars)
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

# Use /tmp on Vercel (serverless filesystem is read-only elsewhere), local folder on your PC
CHROMA_PATH = "/tmp/chroma_db" if os.getenv("VERCEL") else "chroma_db"
chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)


def _embed_with_retry(contents, max_attempts: int = 3):
    """Call Gemini Embedding 2 with automatic retry on 429/503 errors."""
    for attempt in range(max_attempts):
        try:
            return client.models.embed_content(
                model="gemini-embedding-2",
                contents=contents,
                config=types.EmbedContentConfig(output_dimensionality=768),
            )
        except (ClientError, APIError) as e:
            err_str = str(e)
            is_retryable = "429" in err_str or "503" in err_str
            if is_retryable and attempt < max_attempts - 1:
                wait_seconds = 62 if "429" in err_str else 3 * (attempt + 1)
                print(f"Embedding retry ({attempt + 1}/{max_attempts}) after {wait_seconds}s...")
                time.sleep(wait_seconds)
            else:
                raise


def get_embedding(text: str) -> list[float]:
    """Generate a 768-dimensional embedding using Gemini Embedding 2 with retry."""
    response = _embed_with_retry(text)
    return response.embeddings[0].values


def get_embeddings_batch(texts: list[str], batch_size: int = 20) -> list[list[float]]:
    """
    Embed each text as its own Content object so Gemini returns 1 embedding per chunk.
    Automatically pauses and retries if the 100/min Free Tier quota is hit.
    """
    all_embeddings = []
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        contents = [
            types.Content(parts=[types.Part.from_text(text=t)]) for t in batch
        ]
        response = _embed_with_retry(contents)
        all_embeddings.extend([emb.values for emb in response.embeddings])

        # Small pause between batches to stay gentle on the free tier
        if i + batch_size < len(texts):
            time.sleep(1.5)

    return all_embeddings


def get_collection(session_id: str = "default"):
    """Return an isolated ChromaDB collection for a specific user session."""
    safe_id = "".join(c for c in session_id if c.isalnum() or c in ("-", "_")) or "default"
    return chroma_client.get_or_create_collection(name=f"study_{safe_id}")


def build_vector_store(chunks: list[dict], session_id: str = "default"):
    """
    Embed and store PDF chunks inside the user's isolated ChromaDB collection.
    Atomic: computes all new embeddings BEFORE deleting the old collection data.
    """
    ids = [f"chunk_{i}" for i in range(len(chunks))]
    documents = [chunk["text"] for chunk in chunks]
    metadatas = [{"page": chunk["page"]} for chunk in chunks]

    # Step 1: Embed first so a 429/503 failure never wipes an existing PDF
    embeddings = get_embeddings_batch(documents, batch_size=20)

    # Step 2: Only replace old chunks once new embeddings are ready
    collection = get_collection(session_id)
    existing = collection.get()
    if existing["ids"]:
        collection.delete(ids=existing["ids"])

    collection.add(
        ids=ids,
        documents=documents,
        metadatas=metadatas,
        embeddings=embeddings,
    )
    return collection


def search_vector_store(query: str, top_k: int = 5, session_id: str = "default") -> list[dict]:
    """Find the most relevant chunks for a user's question."""
    collection = get_collection(session_id)
    query_embedding = get_embedding(query)

    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=top_k,
    )

    matches = []
    if results["documents"] and results["documents"][0]:
        for doc, meta in zip(results["documents"][0], results["metadatas"][0]):
            matches.append({"text": doc, "page": meta["page"]})
    return matches