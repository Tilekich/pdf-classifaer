import os
import uuid
from fastapi import FastAPI, UploadFile, File, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from typing import Optional

from app.database import engine, Base, get_db
from app.models import Document
from app.ai_services import classify_document

Base.metadata.create_all(bind=engine)

app = FastAPI(title="MBank Document Classifier API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = "uploaded_pdfs"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# --- Фронтенд ---

@app.get("/")
def read_index():
    path = os.path.join(os.getcwd(), "frontend", "index.html")
    if os.path.exists(path):
        return FileResponse(path)
    raise HTTPException(status_code=404, detail="index.html не найден")

@app.get("/collection")
def read_collection():
    path = os.path.join(os.getcwd(), "frontend", "collection.html")
    if os.path.exists(path):
        return FileResponse(path)
    raise HTTPException(status_code=404, detail="collection.html не найден")

app.mount("/static", StaticFiles(directory="frontend/static"), name="static")

# --- API ---

@app.post("/api/upload")
async def upload_pdf(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Допускаются только PDF файлы.")

    # уникальное имя чтобы не перезаписывать файлы с одинаковым названием
    unique_name = f"{uuid.uuid4().hex}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Файл пустой.")

    with open(file_path, "wb") as f:
        f.write(content)

    ai_result = classify_document(file_path)

    if ai_result.get("status") == "error":
        os.remove(file_path)
        raise HTTPException(status_code=422, detail=ai_result.get("message"))

    db_doc = Document(
        filename=file.filename,
        filepath=file_path,
        doc_type=ai_result["doc_type"],
        confidence=ai_result["confidence"],
        preview_text=ai_result["preview_text"],
        page_count=ai_result.get("page_count"),  # ← вот это добавь
    )
    db.add(db_doc)
    db.commit()
    db.refresh(db_doc)

    return db_doc


@app.get("/api/documents")
def get_documents(
    db: Session = Depends(get_db),
    doc_type: Optional[str] = Query(None),
    min_confidence: Optional[float] = Query(None, ge=0, le=100),
    search: Optional[str] = Query(None),
):
    query = db.query(Document)

    if doc_type:
        query = query.filter(Document.doc_type == doc_type)
    if min_confidence is not None:
        query = query.filter(Document.confidence >= min_confidence)
    if search:
        query = query.filter(Document.filename.ilike(f"%{search}%"))

    return query.order_by(Document.uploaded_at.desc()).all()


@app.get("/api/documents/{doc_id}")
def get_document(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Документ не найден")
    return doc


@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Документ не найден")
    if os.path.exists(doc.filepath):
        os.remove(doc.filepath)
    db.delete(doc)
    db.commit()
    return {"message": "Удалён"}


@app.get("/api/download/{doc_id}")
def download_pdf(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Документ не найден")
    if not os.path.exists(doc.filepath):
        raise HTTPException(status_code=404, detail="Файл не найден на диске")
    return FileResponse(doc.filepath, media_type="application/pdf", filename=doc.filename)