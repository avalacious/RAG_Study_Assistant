# Define a function that splits our list of pages into smaller overlapping chunks
def chunk_pages(pages: list[dict], chunk_size: int = 500, overlap: int = 100) -> list[dict]:
    """
    Takes a list of page dictionaries (from ingest.py) and splits each page's text
    into smaller overlapping chunks while keeping the page number attached.
    """
    chunks = []  # Empty list to collect all chunks across all pages
    chunk_id = 0  # Give each chunk a unique ID number starting at 0

    # Loop through every page dictionary one by one
    for page_data in pages:
        page_num = page_data["page"]  # Grab the page number (for citations later)
        text = page_data["text"]  # Grab the full text of that page

        start = 0  # Starting character position for the current slice

        # Keep slicing until 'start' reaches the end of the page's text
        while start < len(text):
            # Calculate where this chunk ends (e.g., 0 + 500 = 500)
            end = start + chunk_size

            # Slice out that piece of text and clean extra spaces at the edges
            chunk_text = text[start:end].strip()

            # Only save the chunk if it isn't empty
            if chunk_text:
                chunks.append({
                    "chunk_id": chunk_id,
                    "page": page_num,
                    "text": chunk_text
                })
                chunk_id += 1  # Move to the next ID number

            # Slide the starting position forward by (chunk_size - overlap)
            # Example: 500 - 100 = 400, so the next chunk overlaps by 100 chars
            start += chunk_size - overlap

    return chunks  # Return the full list of chunk dictionaries


# This block only runs when you execute this file directly (python src\chunker.py)
if __name__ == "__main__":
    from ingest import load_pdf_pages  # Reuse the function we built on Day 1

    pdf_file = "data/DATA ENGINEERING ppt.pdf"
    pages = load_pdf_pages(pdf_file)  # Step 1: Load all 106 non-blank pages
    chunks = chunk_pages(pages, chunk_size=500, overlap=100)  # Step 2: Split into chunks

    print(f"Total pages loaded: {len(pages)}")
    print(f"Total chunks created: {len(chunks)}")

    # Print the first 2 chunks so you can literally see the overlap working
    print(f"\n--- Chunk 0 (Page {chunks[0]['page']}) ---")
    print(chunks[0]["text"])

    print(f"\n--- Chunk 1 (Page {chunks[1]['page']}) ---")
    print(chunks[1]["text"])

    print(f"\n--- Chunk 2 (Page {chunks[2]['page']}) ---")
    print(chunks[2]["text"])