import os
from dotenv import load_dotenv  # Reads GEMINI_API_KEY from your .env file
from google import genai  # Official Google GenAI SDK
from embedder import search_similar_chunks  # Reuses your ChromaDB search function

# 1. Load environment variables from the .env file in the project root
load_dotenv()

# 2. Initialize the Gemini client (automatically picks up GEMINI_API_KEY)
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))


def ask_study_assistant(question: str, top_k: int = 3) -> str:
    """
    Retrieves the top_k most relevant PDF chunks from ChromaDB and asks
    Gemini to generate a clear, cited answer based only on those chunks.
    """
    # Step A: Search ChromaDB for the most relevant slides
    results = search_similar_chunks(question, top_k=top_k)

    # Extract the chunk texts and their page numbers
    documents = results["documents"][0]
    metadatas = results["metadatas"][0]

    # Step B: Format the retrieved chunks into a clean context block with page numbers
    context_parts = []
    for doc, meta in zip(documents, metadatas):
        page_num = meta["page"]
        context_parts.append(f"[Page {page_num}]: {doc}")

    context = "\n\n".join(context_parts)

    # Step C: Build a strict prompt so the AI only answers from your PDF and cites pages
    prompt = f"""You are a helpful study assistant. Answer the student's question using ONLY the provided notes below.
Always cite the page number(s) in brackets like [Page 3] whenever you state a fact from the notes.
If the answer is not in the notes, say "I could not find the answer in the provided PDF."

--- NOTES ---
{context}

--- QUESTION ---
{question}

--- ANSWER ---"""

    # Step D: Call the Gemini API to generate the final cited answer
    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt
    )

    return response.text


# This block only runs when you execute this file directly (python src\rag.py)
if __name__ == "__main__":
    test_question = "What are the characteristics of data and the different types of data?"
    print(f"Question: {test_question}\n")
    print("Thinking...\n")

    answer = ask_study_assistant(test_question, top_k=3)
    print(answer)