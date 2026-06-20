const API_URL = "http://127.0.0.1:8000/api";

const DOCUMENT_TYPE_LABELS = {
    "паспорт": "Паспорт",
    "справка_о_доходах": "Справка о доходах",
    "судебный_документ": "Судебный документ",
    "договор": "Договор",
    "квитанция": "Квитанция",
    "гос_документ": "Гос. документ",
    "тех_документация": "Тех. документация",
    "медицинский_документ": "Медицинский документ",
    "банковская_выписка": "Банковская выписка",
    "прочее": "Прочее"
};

function formatDate(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function getConfidenceColor(val) {
    if (val >= 80) return "#10b981";
    if (val >= 55) return "#f59e0b";
    return "#ef4444";
}

// ── INDEX PAGE ──────────────────────────────────────────────────────────────

function initIndexPage() {
    const fileInput = document.getElementById("fileInput");
    const fileNameDisplay = document.getElementById("fileNameDisplay");
    const dropZone = document.getElementById("dropZone");
    const uploadForm = document.getElementById("uploadForm");

    if (!uploadForm) return; // не на этой странице

    loadDocumentsHistory();

    ["dragenter", "dragover"].forEach(ev => {
        dropZone.addEventListener(ev, e => {
            e.preventDefault();
            dropZone.classList.add("border-[#10b981]", "bg-[#10b981]/5");
        });
    });

    ["dragleave", "drop"].forEach(ev => {
        dropZone.addEventListener(ev, e => {
            e.preventDefault();
            dropZone.classList.remove("border-[#10b981]", "bg-[#10b981]/5");
        });
    });

    dropZone.addEventListener("drop", e => {
        const file = e.dataTransfer.files[0];
        if (file) { fileInput.files = e.dataTransfer.files; updateFileName(file.name); }
    });

    dropZone.addEventListener("click", () => fileInput.click());

    fileInput.addEventListener("change", e => {
        if (e.target.files.length) updateFileName(e.target.files[0].name);
    });

    function updateFileName(name) {
        fileNameDisplay.textContent = name;
        fileNameDisplay.classList.replace("text-gray-400", "text-[#10b981]");
    }

    uploadForm.addEventListener("submit", async e => {
        e.preventDefault();
        if (!fileInput.files.length) { alert("Выберите PDF-файл."); return; }

        const file = fileInput.files[0];
        if (file.size > 15 * 1024 * 1024) { alert("Файл превышает 15 МБ."); return; }

        const formData = new FormData();
        formData.append("file", file);

        document.getElementById("resultPlaceholder")?.classList.add("hidden");
        document.getElementById("resultCard")?.classList.add("hidden");
        document.getElementById("loading")?.classList.remove("hidden");

        try {
            const response = await fetch(`${API_URL}/upload`, { method: "POST", body: formData });
            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.detail || "Ошибка сервера");
            }
            const data = await response.json();

            document.getElementById("resFilename").textContent = data.filename;
            document.getElementById("resType").textContent = DOCUMENT_TYPE_LABELS[data.doc_type] || data.doc_type;
            document.getElementById("resConfidence").textContent = `${data.confidence.toFixed(1)}%`;
            document.getElementById("resConfidence").style.color = getConfidenceColor(data.confidence);
            document.getElementById("resPreview").textContent = data.preview_text;
            if (document.getElementById("resPages") && data.page_count) {
                document.getElementById("resPages").textContent = data.page_count;
            }

            document.getElementById("loading")?.classList.add("hidden");
            document.getElementById("resultCard")?.classList.remove("hidden");

            loadDocumentsHistory();
        } catch (err) {
            alert(`Ошибка: ${err.message}`);
            document.getElementById("loading")?.classList.add("hidden");
            document.getElementById("resultPlaceholder")?.classList.remove("hidden");
        }
    });
}

async function loadDocumentsHistory() {
    const tableBody = document.getElementById("documentsTableBody");
    if (!tableBody) return;

    try {
        const res = await fetch(`${API_URL}/documents`);
        if (!res.ok) throw new Error();
        const docs = await res.json();

        if (!docs.length) {
            tableBody.innerHTML = `<tr><td colspan="4" class="p-8 text-center text-gray-500 text-xs tracking-wide">База данных пуста</td></tr>`;
            return;
        }

        tableBody.innerHTML = docs.map(doc => `
            <tr class="hover:bg-[#1f2937]/20 transition-colors">
                <td class="p-3 text-center text-gray-500 font-mono text-xs">${doc.id}</td>
                <td class="p-3 font-medium text-gray-300 max-w-[200px] truncate" title="${doc.filename}">${doc.filename}</td>
                <td class="p-3">
                    <span class="px-2 py-0.5 rounded text-xs bg-[#10b981]/10 text-[#10b981] border border-[#10b981]/20 font-medium">
                        ${DOCUMENT_TYPE_LABELS[doc.doc_type] || doc.doc_type}
                    </span>
                </td>
                <td class="p-3 text-center font-mono text-xs" style="color: ${getConfidenceColor(doc.confidence)}">${doc.confidence.toFixed(1)}%</td>
            </tr>
        `).join("");
    } catch {
        tableBody.innerHTML = `<tr><td colspan="4" class="p-8 text-center text-red-400 text-xs">Ошибка загрузки истории</td></tr>`;
    }
}

// ── COLLECTION PAGE ──────────────────────────────────────────────────────────

function initCollectionPage() {
    const filterInput = document.getElementById("filterInput");
    const typeFilter = document.getElementById("typeFilter");
    const confidenceFilter = document.getElementById("confidenceFilter");

    if (!document.getElementById("collectionTableBody")) return; // не на этой странице

    loadCollection();

    filterInput?.addEventListener("input", loadCollection);
    typeFilter?.addEventListener("change", loadCollection);
    confidenceFilter?.addEventListener("change", loadCollection);
}

async function loadCollection() {
    const tableBody = document.getElementById("collectionTableBody");
    const emptyState = document.getElementById("emptyState");
    const totalCount = document.getElementById("totalCount");

    const search = document.getElementById("filterInput")?.value.trim() || "";
    const docType = document.getElementById("typeFilter")?.value || "";
    const minConf = document.getElementById("confidenceFilter")?.value || "";

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (docType) params.append("doc_type", docType);
    if (minConf) params.append("min_confidence", minConf);

    try {
        const res = await fetch(`${API_URL}/documents?${params}`);
        if (!res.ok) throw new Error();
        const docs = await res.json();

        if (totalCount) totalCount.textContent = docs.length;

        if (!docs.length) {
            tableBody.innerHTML = "";
            emptyState?.classList.remove("hidden");
            return;
        }

        emptyState?.classList.add("hidden");

        tableBody.innerHTML = docs.map(doc => `
            <tr class="hover:bg-white/[0.02] transition-colors group">
                <td class="px-6 py-4 mono text-[11px] text-gray-500">#${doc.id}</td>
                <td class="px-6 py-4 text-xs font-medium text-gray-200 max-w-[220px] truncate" title="${doc.filename}">${doc.filename}</td>
                <td class="px-6 py-4">
                    <span class="px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[#10b981]/10 text-[#10b981] border border-[#10b981]/20 mono">
                        ${DOCUMENT_TYPE_LABELS[doc.doc_type] || doc.doc_type}
                    </span>
                </td>
                <td class="px-6 py-4">
                    <div class="flex items-center gap-2">
                        <div class="w-20 h-1.5 bg-white/5 rounded-full overflow-hidden">
                            <div class="h-full rounded-full" style="width: ${doc.confidence}%; background: ${getConfidenceColor(doc.confidence)}"></div>
                        </div>
                        <span class="mono text-[11px]" style="color: ${getConfidenceColor(doc.confidence)}">${doc.confidence.toFixed(1)}%</span>
                    </div>
                </td>
                <td class="px-6 py-4 text-[11px] text-gray-500 mono">${formatDate(doc.uploaded_at)}</td>
                <td class="px-6 py-4 text-right">
                    <div class="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <a href="${API_URL}/download/${doc.id}" target="_blank"
                           class="px-3 py-1.5 rounded-lg text-[10px] font-medium bg-[#10b981]/10 text-[#10b981] border border-[#10b981]/20 hover:bg-[#10b981]/20 transition-colors mono">
                            Скачать
                        </a>
                        <button onclick="deleteDocument(${doc.id})"
                            class="px-3 py-1.5 rounded-lg text-[10px] font-medium bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors mono">
                            Удалить
                        </button>
                    </div>
                </td>
            </tr>
        `).join("");
    } catch {
        tableBody.innerHTML = `<tr><td colspan="6" class="px-6 py-10 text-center text-red-400 text-xs mono">Ошибка загрузки данных</td></tr>`;
    }
}

async function deleteDocument(id) {
    if (!confirm("Удалить документ из базы и с диска?")) return;
    try {
        const res = await fetch(`${API_URL}/documents/${id}`, { method: "DELETE" });
        if (!res.ok) throw new Error();
        loadCollection();
    } catch {
        alert("Не удалось удалить документ.");
    }
}

// ── INIT ─────────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
    initIndexPage();
    initCollectionPage();
});