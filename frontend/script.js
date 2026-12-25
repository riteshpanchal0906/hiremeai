// Agar frontend FastAPI se hi serve ho raha hai to isse "" kar do.
const API_URL = "http://127.0.0.1:8000";

const $ = (id) => document.getElementById(id);
const thread = $("thread"), scroller = $("scroll"), input = $("input"), send = $("send");

// har browser ka apna session, taaki alag HR alag resume upload kar sakein
let sid = localStorage.getItem("sid");
if (!sid) {
  sid = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
  localStorage.setItem("sid", sid);
}

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
// chhota markdown: **bold**, "- " bullets, paragraphs
function md(text) {
  const lines = esc(text).split("\n");
  let html = "", list = false;
  for (const raw of lines) {
    const line = raw.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    const m = line.match(/^\s*[-*•]\s+(.*)/);
    if (m) { if (!list) { html += "<ul>"; list = true; } html += "<li>" + m[1] + "</li>"; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (line.trim()) html += "<p>" + line + "</p>";
  }
  return html + (list ? "</ul>" : "");
}

function scrollDown() { scroller.scrollTop = scroller.scrollHeight; }

function addUser(text) {
  const el = document.createElement("div");
  el.className = "msg user";
  el.textContent = text;
  thread.appendChild(el);
  scrollDown();
}
function addBot(html, cls = "") {
  const el = document.createElement("div");
  el.className = "msg bot " + cls;
  el.innerHTML = '<div class="avatar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/></svg></div><div class="body"></div>';
  el.querySelector(".body").innerHTML = html;
  thread.appendChild(el);
  scrollDown();
  return el;
}
function addSys(text) {
  const el = document.createElement("div");
  el.className = "sys";
  el.textContent = text;
  thread.appendChild(el);
  scrollDown();
  return el;
}
function hideEmpty() { const e = $("empty"); if (e) e.remove(); }

async function ask(question) {
  hideEmpty();
  addUser(question);
  const wait = addBot('<div class="dots"><span></span><span></span><span></span></div>');
  send.disabled = true;
  try {
    const res = await fetch(API_URL + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, session_id: sid })
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    wait.querySelector(".body").innerHTML = md(data.answer);
  } catch {
    wait.classList.add("err");
    wait.querySelector(".body").textContent = "Could not reach the server. Make sure the backend is running, then try again.";
  }
  send.disabled = false;
  scrollDown();
  input.focus();
}

async function uploadResume(file) {
  if (!file || !/\.pdf$/i.test(file.name)) { hideEmpty(); addSys("Please choose a PDF file."); return; }
  hideEmpty();
  const note = addSys("Reading " + file.name + "…");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("session_id", sid);
  try {
    const res = await fetch(API_URL + "/upload-resume", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Upload failed");
    showResume(data.name || file.name);
    thread.innerHTML = EMPTY_HTML;
    const note2 = addSys("Loaded " + (data.name || file.name) + ". Ask away.");
    note.textContent = "Loaded " + (data.name || file.name) + ". Ask away.";
  } catch (e) {
    note.textContent = "Upload failed: " + e.message;
  }
}

function showResume(name) {
  $("resName").textContent = name || "Default resume";
  $("resMeta").textContent = "✓ Resume uploaded";
  $("topTitle").textContent = name || "Resume Chat";
}

async function loadResume() {
  try {
    const res = await fetch(API_URL + "/resume?session_id=" + encodeURIComponent(sid));
    const d = await res.json();
    showResume(d.name);
  } catch { $("resMeta").textContent = "Backend not connected"; }
}

// events
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = input.value.trim();
  if (!q || send.disabled) return;
  input.value = ""; input.style.height = "auto";
  ask(q);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("form").requestSubmit(); }
});
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
});

const pick = () => $("file").click();
$("uploadBtn").onclick = pick;
$("attach").onclick = pick;
$("file").onchange = (e) => { uploadResume(e.target.files[0]); e.target.value = ""; };
const EMPTY_HTML = `
  <div class="empty" id="empty">
    <h2>Ask anything about this resume</h2>
    <p>Or drop a new PDF anywhere on this page to switch candidates.</p>
    <div class="sugg">
      <button type="button">Tell me about yourself</button>
      <button type="button">What are your top skills?</button>
      <button type="button">Summarize your work experience</button>
      <button type="button">Why should we hire you?</button>
    </div>
  </div>`;

$("newChat").onclick = () => {
  thread.innerHTML = EMPTY_HTML;
  $("side").classList.remove("open");
};

// buttons dobara ban jaayein tab bhi click chalega
thread.addEventListener("click", (e) => {
  if (e.target.tagName === "BUTTON" && e.target.closest(".sugg")) ask(e.target.textContent);
});
$("menu").onclick = () => $("side").classList.toggle("open");

// drag & drop
let depth = 0;
addEventListener("dragenter", (e) => { e.preventDefault(); depth++; $("drop").classList.add("on"); });
addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; $("drop").classList.remove("on"); } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault(); depth = 0; $("drop").classList.remove("on");
  uploadResume(e.dataTransfer.files[0]);
});

loadResume();