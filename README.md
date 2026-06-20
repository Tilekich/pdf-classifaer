# MBank Document Classifier

Локальный сервис для автоматической классификации банковских PDF-документов с помощью LLM (Ollama + Gemma). Загружаешь PDF — система определяет тип документа, уверенность распознавания и краткое описание содержимого.

## Возможности

- Загрузка PDF через веб-интерфейс
- Автоматическая классификация документа на 10 типов (паспорт, справка о доходах, договор, банковская выписка и т.д.)
- Извлечение текста из PDF (первые 3 страницы) через `pdfplumber`
- Классификация через локальную LLM (Ollama, модель `gemma4:e2b`) — без отправки данных во внешние сервисы
- Хранение метаданных в SQLite
- Просмотр коллекции загруженных документов с фильтрацией по типу, уверенности и поиском по имени файла
- Скачивание и удаление загруженных документов

## Стек

**Бэкенд:** Python, FastAPI, SQLAlchemy, SQLite, httpx, pdfplumber
**Фронтенд:** vanilla HTML/CSS/JS
**AI:** Ollama (локальный inference), модель `gemma4:e2b`

## Структура проекта

```
mbank-document-classifier/
├── README.md
└── backend/
    ├── app/
    │   ├── main.py          # FastAPI-приложение, роуты
    │   ├── models.py        # SQLAlchemy-модель Document
    │   ├── database.py      # подключение к SQLite
    │   └── ai_services.py   # извлечение текста + запрос к Ollama
    ├── frontend/
    │   ├── index.html       # страница загрузки
    │   ├── collection.html  # страница коллекции документов
    │   └── static/
    │       ├── app.js
    │       └── style.css
    ├── uploaded_pdfs/       # сохранённые PDF (создаётся автоматически)
    └── requirements.txt
```

## Установка и запуск

### 1. Зависимости

```bash
cd backend
python -m venv venv
venv\Scripts\Activate.ps1      # Windows PowerShell
# source venv/bin/activate     # Linux/macOS

pip install -r requirements.txt
```

### 2. Ollama (локальная LLM)

Скачать: https://ollama.com/download

```bash
ollama pull gemma4:e2b
ollama serve
```

Ollama должна быть запущена на `http://localhost:11434` (по умолчанию запускается сама после установки).

### 3. Запуск сервера

```bash
uvicorn app.main:app --reload --port 8000
```

Открыть в браузере: **http://localhost:8000**

- `/` — загрузка документов
- `/collection` — коллекция и фильтрация

## API

| Метод | Путь | Описание |
|---|---|---|
| `POST` | `/api/upload` | Загрузить PDF, получить классификацию |
| `GET` | `/api/documents` | Список документов (фильтры: `doc_type`, `min_confidence`, `search`) |
| `GET` | `/api/documents/{id}` | Получить документ по ID |
| `DELETE` | `/api/documents/{id}` | Удалить документ |
| `GET` | `/api/download/{id}` | Скачать PDF |

### Пример: загрузка документа

```bash
curl -X POST http://localhost:8000/api/upload -F "file=@document.pdf"
```

Ответ:
```json
{
  "id": 1,
  "filename": "document.pdf",
  "doc_type": "паспорт",
  "confidence": 92,
  "preview_text": "Паспорт гражданина, содержит ФИО и дату рождения.",
  "page_count": 2,
  "uploaded_at": "2026-06-20T12:00:00Z"
}
```

## Типы документов

`паспорт`, `справка_о_доходах`, `судебный_документ`, `договор`, `квитанция`, `гос_документ`, `тех_документация`, `медицинский_документ`, `банковская_выписка`, `прочее`

## Как это работает

1. Пользователь загружает PDF через `/api/upload`
2. Файл сохраняется в `uploaded_pdfs/` с уникальным именем (UUID-префикс)
3. `pdfplumber` извлекает текст с первых 3 страниц (до 3000 символов)
4. Текст вместе с именем файла отправляется в промпте на локальную Ollama (модель `gemma4:e2b`), запрашивается строгий JSON-ответ
5. Результат (`doc_type`, `confidence`, `preview_text`) сохраняется в SQLite вместе с метаданными
6. Документ доступен для просмотра, фильтрации, скачивания и удаления через `/collection`

## Известные ограничения

- Классификация работает только при запущенной Ollama — без неё `/api/upload` вернёт ошибку 422
- Анализируются только первые 3 страницы PDF
- Без OCR — сканы без текстового слоя не распознаются (`pdfplumber` не извлечёт текст)
- SQLite — для прод-нагрузки потребуется миграция на PostgreSQL

## TODO

- [ ] OCR для сканированных документов
- [ ] Авторизация
- [ ] Docker-compose для бэкенда + Ollama
- [ ] Пагинация в `/api/documents`
