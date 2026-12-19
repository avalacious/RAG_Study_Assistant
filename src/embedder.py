import os
import chromadb
from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

# Initialize Gemini client (automatically reads GEMINI_API_KEY from .env / Vercel env vars)
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

# Use /tmp on Vercel (serverless filesystem is read-only elsewhere), local folder on your PC
CHROMA_PATH = "/tmp/chroma_db" if os.getenv("VERCEL") else "chroma_db"
chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)


def get_embedding(text: str) -> list[float]:
    """Generate a 768-dimensional embedding using Gemini Embedding 2."""
    response = client.models.embed_content(
        model="gemini-embedding-2",
        contents=text,
        config=types.EmbedContentConfig(output_dimensionality=768),
    )
    return response.embeddings[0].values


def get_collection(session_id: str = "default"):
    """Return an isolated ChromaDB collection for a specific user session."""
    safe_id = "".join(c for c in session_id if c.isalnum() or c in ("-", "_")) or "default"
    return chroma_client.get_or_create_collection(name=f"study_{safe_id}")


def build_vector_store(chunks: list[dict], session_id: str = "default"):
    """Embed and store PDF chunks inside the user's isolated ChromaDB collection."""
    collection = get_collection(session_id)

    # Clear previous chunks for this user so only the newly uploaded PDF is searched
    existing = collection.get()
    if existing["ids"]:
        collection.delete(ids=existing["ids"])

    ids = [f"chunk_{i}" for i in range(len(chunks))]
    documents = [chunk["text"] for chunk in chunks]
    metadatas = [{"page": chunk["page"]} for chunk in chunks]
    embeddings = [get_embedding(text) for text in documents]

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