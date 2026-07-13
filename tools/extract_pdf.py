import fitz  # PyMuPDF
import json
import sys

PDF_PATH = "AllQuestion.pdf"

def main():
    doc = fitz.open(PDF_PATH)
    pages = []
    for page_index in range(len(doc)):
        page = doc[page_index]
        d = page.get_text("dict")
        spans = []
        for block in d["blocks"]:
            if block.get("type") != 0:
                continue
            for line in block["lines"]:
                for span in line["spans"]:
                    text = span["text"]
                    if not text.strip():
                        continue
                    spans.append({
                        "text": text,
                        "size": round(span["size"], 2),
                        "font": span["font"],
                        "x": round(span["bbox"][0], 1),
                        "y": round(span["bbox"][1], 1),
                    })
        pages.append({"page": page_index + 1, "spans": spans})
    with open("tools/raw_extract.json", "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False, indent=2)
    print(f"Extracted {len(pages)} pages -> tools/raw_extract.json")

if __name__ == "__main__":
    main()
