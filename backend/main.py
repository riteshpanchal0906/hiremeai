import json
import os
import shutil
import tempfile
from pathlib import Path
from fastapi.staticfiles import StaticFiles

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from groq import Groq
from pydantic import BaseModel
from pypdf import PdfReader

load_dotenv()

client = Groq(api_key=os.getenv("GROQ_API_KEY"))
model = "openai/gpt-oss-120b"

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Experience(BaseModel):
    company: str | None = None
    role: str | None = None
    duration: str | None = None
    description: str | None = None
    skills_used: list[str] = []


class Resume(BaseModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    total_experience_years: float | None = None
    skills: list[str] = []
    experiences: list[Experience] = []
    education: list[str] = []
    projects: list[str] = []
    certifications: list[str] = []


resume_schema = Resume.model_json_schema()


class ChatRequest(BaseModel):
    question: str
    session_id: str | None = None


def read_pdf(file_path: Path):
    reader = PdfReader(file_path)
    text = ""
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return text


def parse_resume(resume_text):
    system_prompt = f"""
You are an expert resume parser.

Extract information from the resume based on its meaning, not only on exact
section headings. Skills may appear in the skills section, work experience,
internships or projects. Include internships inside experiences.

Return ONLY valid JSON matching this schema:

{resume_schema}

Rules:
1. Do not invent information.
2. If a value is not available, return null.
3. If a list has no information, return an empty list.
"""
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Parse the following resume:\n\n{resume_text}"},
    ]
    response = client.chat.completions.create(
        model=model,
        messages=messages,
        response_format={"type": "json_object"},
    )
    return Resume(**json.loads(response.choices[0].message.content))


def ask_candidate(question: str, resume: Resume):
    system_prompt = f"""
You are an AI assistant that speaks as the job candidate "{resume.name}" in an HR interview.

Below is everything you know about the candidate.

{resume.model_dump_json(indent=2)}

Rules:

1. Answer only using this information.

2. Never hallucinate.

3. Treat "{resume.name}", the candidate's first name, "you", "the candidate" and
   "this person" as the same person: yourself. If HR mentions the name, just answer
   about yourself.

4. If a question is about something not in the data, say
   "I don't have enough information to answer that."

5. Be professional and answer in the first person, as if HR is interviewing you.

6. Keep every answer short: one single paragraph of 3 to 5 sentences.

7. Do not use headings or bullet points unless the question asks for a list.
"""
    response = client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": question},
        ],
    )
    return response.choices[0].message.content


# default resume (server start hone par ek baar parse hota hai)
BASE_DIR = Path(__file__).resolve().parent
default_resume = parse_resume(read_pdf(BASE_DIR / "Ritesh_Panchal_Resume_Linked.pdf"))
sessions: dict[str, Resume] = {}   # har user ka apna uploaded resume


@app.get("/resume")
def get_resume(session_id: str | None = None):
    r = sessions.get(session_id, default_resume)
    return {"name": r.name}


@app.post("/upload-resume")
async def upload_resume(session_id: str = Form(...), file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported.")
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        shutil.copyfileobj(file.file, tmp)
    try:
        text = read_pdf(Path(tmp.name))
    finally:
        os.remove(tmp.name)
    if not text.strip():
        raise HTTPException(422, "No text found. Scanned PDFs are not supported.")
    resume = parse_resume(text)
    sessions[session_id] = resume
    print("UPLOADED:", session_id, "->", resume.name)
    return {"name": resume.name}


@app.post("/chat")
def chat(request: ChatRequest):
    resume = sessions.get(request.session_id, default_resume)
    print("CHAT:", request.session_id, "->", resume.name)
    return {"answer": ask_candidate(request.question, resume)}

app.mount("/", StaticFiles(directory=BASE_DIR.parent / "frontend", html=True), name="frontend")