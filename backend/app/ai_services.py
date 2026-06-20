import httpx
import json
import pdfplumber

OLLAMA_URL = "http://localhost:11434/api/generate"
MODEL_NAME = "gemma4:e2b"

DOCUMENT_TYPES = [
    "паспорт", "справка_о_доходах", "судебный_документ", "договор",
    "квитанция", "гос_документ", "тех_документация", "медицинский_документ",
    "банковская_выписка", "прочее"
]

def extract_text_from_pdf(file_path: str) -> tuple[str, int]:
    try:
        with pdfplumber.open(file_path) as pdf:
            page_count = len(pdf.pages)
            text = "\n".join(page.extract_text() or "" for page in pdf.pages[:3])
            return text.strip()[:3000], page_count
    except Exception:
        return "", 0

def classify_document(file_path: str) -> dict:
    filename = file_path.split("/")[-1].split("\\")[-1]
    pdf_text, page_count = extract_text_from_pdf(file_path)

    if pdf_text:
        content_block = f"Содержимое документа (первые страницы):\n{pdf_text}"
    else:
        content_block = f"Содержимое недоступно. Ориентируйся только на имя файла: {filename}"

    prompt = f"""Ты — система классификации банковских документов МБанка.

{content_block}

Имя файла: {filename}

Допустимые типы документов: {", ".join(DOCUMENT_TYPES)}

Определи тип документа и уверенность. Ответь СТРОГО в JSON без markdown, без пояснений:
{{"doc_type": "тип_из_списка", "confidence": 87, "preview_text": "1-2 предложения о содержимом"}}"""

    try:
        response = httpx.post(
            OLLAMA_URL,
            json={
                "model": MODEL_NAME,
                "prompt": prompt,
                "stream": False,
                "format": "json"
            },
            timeout=60.0
        )

        if response.status_code == 200:
            result_json = response.json()
            ai_data = json.loads(result_json["response"])

            doc_type = ai_data.get("doc_type", "прочее")
            if doc_type not in DOCUMENT_TYPES:
                doc_type = "прочее"

            confidence = ai_data.get("confidence", 50)
            if not isinstance(confidence, (int, float)):
                confidence = 50
            confidence = max(0, min(100, float(confidence)))

            return {
                "doc_type": doc_type,
                "confidence": confidence,
                "preview_text": ai_data.get("preview_text", "Описание недоступно"),
                "page_count": page_count
            }
        else:
            return {"status": "error", "message": f"Ollama вернула статус {response.status_code}"}

    except json.JSONDecodeError:
        return {"status": "error", "message": "Модель вернула невалидный JSON"}
    except httpx.TimeoutException:
        return {"status": "error", "message": "Ollama не ответила за 60 секунд"}
    except Exception as e:
        return {"status": "error", "message": f"Ошибка: {str(e)}"}