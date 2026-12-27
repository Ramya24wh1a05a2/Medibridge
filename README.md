# MediBridge: AI-Powered Medical Report Explainer Using RAG

MediBridge is a web application that helps people understand laboratory reports through plain-language explanations, report comparisons, trend charts and a chatbot in English, Telugu and Hindi.

Users upload a report as a PDF or image, check the extracted values and receive explanations supported by a small knowledge base using Retrieval-Augmented Generation (RAG).

**Important:** MediBridge is for education and information only. It does not diagnose conditions or recommend treatment. Consult a qualified healthcare professional for medical advice.

---

## Features

### 1. Report upload and extraction
- Upload PDF, PNG or JPG files up to 10 MB, with an optional title.
- Read text from digital PDFs.
- Use OCR for images and scanned PDF pages (up to 10 scanned pages).
- Review and correct extracted values, and add missing results, before any explanation.
- Flag likely misreadings.

### 2. Result analysis and explanation
- Compare each value with the reference range printed on the report.
- Assign rule-based concern levels.
- Match different test names (Hb, Haemoglobin, HEMOGLOBIN).
- Generate plain-language summaries, and write them again when needed.
- Listen to a spoken explanation.
- Download a PDF with all results and a doctor visit sheet. The written summary is included only when it is in English.
- Reopen or delete saved reports.

### 3. Comparison and trends
- Compare two saved reports (Before and Now).
- Group results by how much attention they need.
- See what changed, with suggestions, precautions and ways to improve.
- Chart a test over time with its expected range.
- Get a warning when measurement units differ.

### 4. Chatbot
- Ask general questions or questions about a saved report.
- Ask about one uploaded photo or PDF, such as a report or prescription, after confirming its text.
- Each uploaded document has its own conversation.
- Use suggested questions, voice input and read-aloud replies.
- See an emergency notice for recognised English emergency wording.

### 5. Accessibility
- English, Telugu and Hindi.
- Voice questions and read-aloud replies.
- Large text option.

### 6. Accounts
- Registration and login, with an optional built-in login.
- Account deletion, including reports, uploaded files and conversations.

---

## Technology stack

| Component | Technologies |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express |
| Database | SQLite (built into Node.js) |
| PDF text and page rendering | unpdf, MuPDF |
| OCR | Tesseract.js |
| AI and embeddings | OpenRouter API |
| Retrieval | JSON vector store, cosine similarity |
| Speech to text | Whisper in the browser (Transformers.js); an optional server route also exists |
| Read aloud | Browser speech synthesis |
| PDF generation | PDFKit |
| Authentication | JSON Web Tokens, bcryptjs |
| Security and uploads | Helmet, express-rate-limit, Multer |

---

## How it works

1. **Upload:** the user adds a PDF or image.
2. **Extraction:** text is read by PDF parsing or OCR.
3. **Verification:** the user corrects test names, values, units and ranges.
4. **Rule-based grading:** values are compared with the printed ranges.
5. **Retrieval:** related notes are found in the knowledge base using embeddings.
6. **AI explanation:** the results and notes are sent to the model through OpenRouter.
7. **Output:** the user can read, listen or download a PDF.

Knowledge notes are Markdown files. `npm run ingest` turns them into embeddings stored in `vector_store.json`. Chat about an uploaded document uses the confirmed document text and relies more on the model.

---

## Concern levels

| Level | Meaning |
|---|---|
| Normal | Inside the printed range |
| Mild concern | Outside by up to 25% of the range's width |
| Moderate concern | Outside by up to one full width |
| Serious concern | Outside by more than one full width |

For a one-sided range, the limit itself is used as the width. These labels measure distance from the range. They are not medical severity or a diagnosis.

---

## Project structure

```text
medibridge/
├── frontend/
│   ├── index.html
│   ├── voice.js
│   └── i18n.js
├── backend/
│   ├── server.js
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── routes/       auth.js, reports.js, chat.js, translate.js
│   │   ├── services/     extract.js, grade.js, names.js, llm.js, rag.js, pdf.js, stt.js
│   │   ├── middleware/   auth.js, limits.js, upload.js
│   │   └── config/       db.js
│   ├── scripts/          ingest.js
│   ├── tests/            results.test.js
│   ├── knowledge/        *.md
│   ├── uploads/          created by you or included with the project
│   ├── vector_store.json created by ingest
│   └── medibridge.db     created automatically
└── README.md
```

---

## Installation (Windows PowerShell)

**You need:** Node.js 22.13 or newer, an OpenRouter API key (https://openrouter.ai/keys) and an internet connection.

```powershell
node -v
cd medibridge\backend
copy .env.example .env
notepad .env
npm install
npm run ingest
npm start
```

Open http://localhost:3000 and create an account. Restart the server (Ctrl+C, then `npm start`) after changing backend files or `.env`.

### Environment variables

```env
JWT_SECRET=your_long_random_secret
OPENROUTER_API_KEY=your_openrouter_api_key
CHAT_MODEL=openai/gpt-4o-mini
EMBED_MODEL=openai/text-embedding-3-small
PORT=3000
```

| Variable | Purpose | Required |
|---|---|---|
| `JWT_SECRET` | Signs login tokens | Yes |
| `OPENROUTER_API_KEY` | AI and embedding requests | Yes |
| `CHAT_MODEL` | Model that writes answers | Yes |
| `EMBED_MODEL` | Embedding model. Run ingest again if changed | Yes |
| `PORT` | Server port, default 3000 | No |
| `DEFAULT_EMAIL`, `DEFAULT_PASSWORD` | Built-in login. The sample password `Medi@12345` is refused | No |
| `TESSDATA_PATH` | Folder with `eng.traineddata` for offline OCR | No |
| `WHISPER_MODEL` | Model for the server voice route | No |

Generate a JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## API endpoints

All endpoints require a login token except register and login.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/login` | Log in |
| GET | `/api/auth/me` | Account details |
| DELETE | `/api/auth/me` | Delete account |
| GET | `/api/reports` | List reports |
| POST | `/api/reports/upload` | Upload and extract |
| GET | `/api/reports/:id` | Open a report |
| DELETE | `/api/reports/:id` | Delete a report |
| PUT | `/api/reports/:id/results` | Save reviewed results |
| POST | `/api/reports/:id/explain` | Written explanation |
| POST | `/api/reports/:id/talk` | Spoken explanation |
| GET | `/api/reports/:id/pdf` | Download PDF |
| GET | `/api/reports/compare` | Compare two reports |
| POST | `/api/reports/compare-advice` | Comparison suggestions |
| GET | `/api/reports/tests` | Test names |
| GET | `/api/reports/trend` | Test history |
| POST | `/api/chat` | Ask a question |
| POST | `/api/chat/upload` | Upload a chat document |
| PUT | `/api/chat/documents/:id` | Confirm document text |
| DELETE | `/api/chat/documents/:id` | Remove an unused document |
| POST | `/api/chat/voice` | Server speech to text |
| POST | `/api/translate` | Translate page text |

---

## Database

| Table | Stores |
|---|---|
| `users` | Accounts |
| `reports` | Uploaded reports and summaries |
| `test_results` | Reviewed test results |
| `conversations` | Chat conversations |
| `chat_documents` | Documents attached to chat |
| `messages` | Chat messages |

---

## Testing

```powershell
node --test
```

The tests cover reading result lines, flags, concern levels and test-name matching. They do not cover the API routes.

---

## Security and privacy

- Passwords are hashed with bcryptjs and need 8 to 72 characters with a letter and a number.
- Logins use JSON Web Tokens that last 8 hours.
- Reports and documents are checked against the logged-in user.
- Uploads are limited by file type and size.

| Operation | Limit |
|---|---|
| Failed logins | 10 per 15 minutes |
| Account creation | 20 per hour |
| Upload and AI requests | 40 per 10 minutes per user |
| Translation requests | 300 per 10 minutes per user |

- Report text, document text, questions and text to translate are sent to OpenRouter.
- The browser downloads the speech model when the Ask page is first opened.
- OCR language data is downloaded on first use unless stored locally.
- The database and uploaded files are stored unencrypted.
- Do not commit `.env`, `medibridge.db` or uploads to Git, and do not use real patient data on an unsecured deployment.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| "Knowledge base is empty" | Run `npm run ingest` |
| "AI service error" | Check the key, model names, OpenRouter credit and connection |
| Microphone does not work | Open http://localhost:3000 and allow the microphone |
| No Telugu or Hindi read-aloud | Install that voice on your device |
| No text read from a file | Use a clearer, well-lit photo |

---

## Known limitations

- Emergency detection recognises English wording only.
- A result with no range is treated as "within range" in chat.
- Saved summaries are not cleared when results are edited.
- OCR may misread unclear text or handwriting.
- AI explanations and translations may contain errors.
- The system has not been clinically validated.

## Future improvements

- Multilingual emergency detection.
- Better handling of missing ranges and different report layouts.
- Tests for API routes and answer quality.
- Encryption of stored files and data.
- Medical review of the knowledge base.

## Before real-world use

1. Add HTTPS, and set `app.set("trust proxy", 1)` behind a trusted reverse proxy.
2. Fix the known limitations and perform security testing.
3. Encrypt sensitive stored data.
4. Review applicable privacy and healthcare regulations.

---

## Disclaimer

MediBridge is an educational project. It is not a substitute for professional medical advice, diagnosis or treatment.
