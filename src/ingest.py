import pymupdf
def load_pdf_pages(pdf_path: str) -> list[dict]:
    """
    Opens a PDF and returns a list of dictionaries.
    Each dictionary holds the page number and its extracted text.
    """
    doc = pymupdf.open(pdf_path)  # Open the PDF file
    pages = []  # Create an empty list to store each page

    # Loop through every page index from 0 up to the last page
    for page_index in range(len(doc)):
        # Extract text and remove extra whitespace at the start/end
        text = doc[page_index].get_text("text").strip()

        # Only keep pages that actually have text (skip completely blank slides)
        if text:
            pages.append({
                "page": page_index + 1,  # Add 1 so page numbers start at 1, not 0
                "text": text
            })

    doc.close()  # Close the PDF file cleanly
    return pages  # Send the list of pages back to whoever called this function


# This block only runs when you execute this file directly (python src\ingest.py)
if __name__ == "__main__":
    pdf_file = "data/DATA ENGINEERING ppt.pdf"
    extracted_pages = load_pdf_pages(pdf_file)

    print(f"Successfully loaded {len(extracted_pages)} non-blank pages!")
    print(f"\n--- Sample: Page {extracted_pages[1]['page']} ---")
    print(extracted_pages[1]["text"][:300])  # Preview first 300 chars of the 2nd page