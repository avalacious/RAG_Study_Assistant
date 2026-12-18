import chromadb  # Local vector database to store and search embeddings
from sentence_transformers import SentenceTransformer  # Model that turns text into vectors

# Load the free embedding model once (the first run will download ~90MB and cache it)
model = SentenceTransformer("all-MiniLM-L6-v2")


def build_vector_store(chunks: list[dict], db_path: str = "chroma_db", collection_name: str = "study_notes"):
    """
    Converts each text chunk into an embedding vector and saves it into ChromaDB
    along with its page number metadata.
    """
    # Create (or reconnect to) a local ChromaDB database folder on your laptop
    client = chromadb.PersistentClient(path=db_path)

    # Create a collection (like a table in SQL), or grab it if it already exists
    collection = client.get_or_create_collection(name=collection_name)

    # Extract just the text strings from our list of chunk dictionaries
    texts = [chunk["text"] for chunk in chunks]

    # Turn every chunk's text into a list of numbers (embedding vector)
    print(f"Creating embeddings for {len(texts)} chunks...")
    embeddings = model.encode(texts, show_progress_bar=True).tolist()

    # Prepare unique string IDs and metadata (page numbers) for ChromaDB
    ids = [str(chunk["chunk_id"]) for chunk in chunks]
    metadatas = [{"page": chunk["page"]} for chunk in chunks]

    # Store (or update) all chunks, embeddings, and page numbers inside ChromaDB
    collection.upsert(
        ids=ids,
        embeddings=embeddings,
        documents=texts,
        metadatas=metadatas
    )

    print(f"Successfully stored {collection.count()} chunks in '{db_path}'!")
    return collection


def search_similar_chunks(query: str, db_path: str = "chroma_db", collection_name: str = "study_notes", top_k: int = 3):
    """
    Converts the user's question into an embedding and finds the top_k most
    meaningfully similar chunks from ChromaDB.
    """
    # Reconnect to the saved ChromaDB database
    client = chromadb.PersistentClient(path=db_path)
    collection = client.get_collection(name=collection_name)

    # Turn the user's question into a vector using the SAME embedding model
    query_embedding = model.encode([query]).tolist()

    # Search ChromaDB for the closest matching chunks
    results = collection.query(
        query_embeddings=query_embedding,
        n_results=top_k
    )

    return results


# This block only runs when you execute this file directly (python src\embedder.py)
if __name__ == "__main__":
    from ingest import load_pdf_pages
    from chunker import chunk_pages

    pdf_file = "data/DATA ENGINEERING ppt.pdf"
    pages = load_pdf_pages(pdf_file)
    chunks = chunk_pages(pages, chunk_size=500, overlap=100)

    # Step 1: Build and save the vector database
    build_vector_store(chunks)

    # Step 2: Test semantic search with a sample question
    test_question = "What are the characteristics of data?"
    print(f"\n--- Testing Search: '{test_question}' ---")
    results = search_similar_chunks(test_question, top_k=2)

    # Print the top 2 matching chunks along with their page numbers
    for i in range(len(results["documents"][0])):
        page_num = results["metadatas"][0][i]["page"]
        chunk_text = results["documents"][0][i]
        print(f"\nMatch {i + 1} (Page {page_num}):")
        print(chunk_text)