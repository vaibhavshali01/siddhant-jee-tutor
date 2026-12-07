/* Study dashboard for an approved Siddhant account.
   Planner, syllabus import, lectures, ledger wording, and weekly review follow
   Spine · JEE Edition: https://github.com/Sarthak2028/Your-Jee-Dashboard
   The study-zone ritual and in-zone tutor follow the later Spine add-on
   (study zone quotes, leave countdown, and Study AI). That add-on called
   Gemini through a Netlify function. Here the same help uses this app's Grok tutor.
   Neither source repository has a license file. Data is saved with /api/dashboard.
*/
(function () {
  const SUBJECTS = ["Physics", "Chemistry", "Maths"];
  const SUBJECT_ALIAS = {
    physics: "Physics", phy: "Physics", chemistry: "Chemistry", chem: "Chemistry",
    mathematics: "Maths", maths: "Maths", math: "Maths",
  };
  const TABS = [
    ["today", "Today"],
    ["prep", "Prep"],
    ["syllabus", "Syllabus"],
    ["log", "Log"],
    ["ledger", "Ledger"],
    ["topics", "Topics"],
    ["notes", "Notes"],
    ["profile", "Profile"],
  ];
  const ACCENTS = [
    ["indigo", "#4f46e5"],
    ["emerald", "#059669"],
    ["rose", "#e11d48"],
    ["amber", "#d97706"],
  ];
  const ALLEN_LINKS = [
    ["ALLEN Physics study material", "https://allen.in/jee/physics"],
    ["ALLEN JEE Main subject-wise question bank", "https://allen.in/jee-main/subject-wise-study-material"],
    ["ALLEN study material portal", "https://dlp.allen.ac.in/common/about-study-material.asp"],
    ["ALLEN eStore: JEE Advanced books", "https://estore.allen.ac.in/collections/jee-advanced"],
  ];
  const BLOCKS = [
    ["Morning revision", "7:00–10:00 AM", 7, 10],
    ["Classes", "12:00–4:30 PM", 12, 16.5],
    ["Self-study and PYQs", "5:30–8:30 PM", 17.5, 20.5],
    ["Night deep work", "10:00 PM–1:00 AM", 22, 25],
  ];
  const board = document.getElementById("board");
  const tabs = document.getElementById("tabs");
  const panel = document.getElementById("panel");
  const focus = document.getElementById("focus");
  const toastEl = document.getElementById("toast");
  let state = null;
  let tab = "today";
  let prepSubject = "Physics";
  let mistakeFilter = "All";
  let logView = "timeline";
  let ledgerFilter = "All";
  let topicView = "current";
  let syllabusSubject = "Physics";
  let syllabusScope = "Advanced";
  let openChapter = null;
  let lectureQuery = "";
  let materialFilter = "All";
  let saveTimer = 0;
  let clock = 0;
  const zone = {
    on: false, leaving: false, done: 0, away: 0, view: "focus",
    chat: [], busy: false, search: true, subject: "Physics",
    quotes: [], quoteIndex: -1, leaveEnd: 0, wakeLock: null,
  };
  const QUOTES = [
    ["Napoleon Bonaparte", "Victory belongs to the most persevering."],
    ["Napoleon Bonaparte", "Impossible is a word to be found only in the dictionary of fools."],
    ["Napoleon Bonaparte", "Take time to deliberate, but when the time for action has arrived, stop thinking and go in."],
    ["David Goggins", "The only way you gain mental toughness is to do things you’re not happy doing."],
    ["David Goggins", "You are in danger of living a life so comfortable and soft that you will die without ever realizing your true potential."],
    ["David Goggins", "Be uncommon amongst uncommon people."],
    ["David Goggins", "When your mind tells you you’re done, you’re only about 40 percent done."],
    ["Dr. A. P. J. Abdul Kalam", "If you want to shine like a sun, first burn like a sun."],
    ["Dr. A. P. J. Abdul Kalam", "Dream, dream, dream. Dreams transform into thoughts, and thoughts result in action."],
    ["Dr. A. P. J. Abdul Kalam", "Excellence is a continuous process and not an accident."],
    ["Dr. A. P. J. Abdul Kalam", "Don’t take rest after your first victory, because if you fail in the second, more lips are waiting to say that your first victory was just luck."],
  ];

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const parseISO = (value) => {
    const [y, m, d] = String(value || "").split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };
  const daysBetween = (iso) => Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000);
  const fmt = (iso) => parseISO(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const nextId = () => {
    state.next_id = (state.next_id || 1) + 1;
    return state.next_id;
  };
  const progress = (chapter) => {
    const subs = chapter.subtopics || [];
    if (!subs.length) return 0;
    return Math.round(100 * subs.filter((sub) => sub.done).length / subs.length);
  };
  const subjectPercent = (subject) => {
    const rows = state.chapters.filter((chapter) => chapter.subject === subject);
    if (!rows.length) return 0;
    return Math.round(rows.reduce((sum, chapter) => sum + progress(chapter), 0) / rows.length);
  };
  const deskSubject = (subject) => (subject === "Maths" ? "Mathematics" : subject);
  const minutesOn = (iso) => state.log.filter((entry) => entry.day === iso && entry.kind === "study").reduce((sum, entry) => sum + (entry.minutes || 0), 0);
  const isoFromDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const shiftISO = (days) => {
    const date = parseISO(todayISO());
    date.setDate(date.getDate() + days);
    return isoFromDate(date);
  };
  const findChapter = (subject, name) => state.chapters.find((chapter) => chapter.subject === subject && chapter.name.toLowerCase() === String(name || "").toLowerCase());
  const safeUrl = (value) => {
    let url = String(value || "").trim();
    if (!url) return "";
    if (!/^https?:\/\//i.test(url) && /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(url)) url = `https://${url}`;
    return /^https?:\/\//i.test(url) ? url : "";
  };
  function syncTopicFromChapter(chapter) {
    const topic = state.topics.find((item) => item.subject === chapter.subject && item.name.toLowerCase() === chapter.name.toLowerCase());
    if (!topic) return;
    const done = progress(chapter);
    if (done === 100) topic.status = "Done";
    else if (topic.status === "Done") topic.status = "Practice";
    else if (done >= 40 && topic.status === "Learning") topic.status = "Practice";
  }
  function markChapterDone(topic) {
    const chapter = findChapter(topic.subject, topic.name);
    if (!chapter) return;
    chapter.subtopics.forEach((sub) => { sub.done = true; });
  }
  function addSubtopic(chapter, name) {
    const clean = String(name || "").trim();
    if (!clean || chapter.subtopics.some((sub) => sub.name.toLowerCase() === clean.toLowerCase())) return false;
    chapter.subtopics.push({ id: nextId(), name: clean, done: false });
    return true;
  }
  function mergeScope(current, incoming) {
    const cur = current === "AM" ? "MA" : (current || "");
    if (!incoming) return cur || "MA";
    if (incoming === "MA" || cur === "MA") return "MA";
    if (!cur) return incoming;
    if (cur.includes(incoming)) return cur;
    return "MA";
  }
  function lectureCount(name) {
    const rows = state.lectures.filter((lecture) => lecture.chapter.toLowerCase() === String(name || "").toLowerCase());
    if (!rows.length) return "";
    return `${rows.filter((lecture) => lecture.watched >= 100).length}/${rows.length}`;
  }
  function upcomingLecture() {
    const current = state.topics.filter((topic) => topic.status !== "Done").map((topic) => topic.name.toLowerCase());
    const pending = state.lectures.filter((lecture) => lecture.watched < 100);
    return pending.find((lecture) => current.includes(lecture.chapter.toLowerCase()) && lecture.watched > 0)
      || pending.find((lecture) => current.includes(lecture.chapter.toLowerCase()))
      || pending[0];
  }
  function adopt(next) {
    state = next;
    state.focusLen = state.focusLen || 25;
    state.focusLeft = state.focusLeft ?? state.focusLen * 60;
    state.focusSubject = state.focusSubject || "Physics";
    state.focusRun = !!state.focusRun;
    if (state.focusRun && state.focusEnd) {
      state.focusLeft = Math.max(0, Math.ceil((state.focusEnd - Date.now()) / 1000));
    }
  }

  function toast(message) {
    if (zone.on) return;
    toastEl.hidden = false;
    toastEl.textContent = message;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastEl.hidden = true; }, 1800);
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const res = await fetch("/api/dashboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF": CSRF },
        body: JSON.stringify({ state }),
      });
      if (!res.ok) toast("Could not save the dashboard.");
    }, 350);
  }
  function paintAccent() {
    board.dataset.accent = state.accent || "amber";
  }

  function currentBlock() {
    const now = new Date();
    let hour = now.getHours() + now.getMinutes() / 60;
    if (hour < 1) hour += 24;
    return BLOCKS.findIndex((block) => hour >= block[2] && hour < block[3]);
  }

  function renderTabs() {
    tabs.innerHTML = TABS.map(([id, label]) => `<button type="button" class="${tab === id ? "on" : ""}" data-tab="${id}">${label}</button>`).join("");
  }

  function chapterLink(chapter) {
    const params = new URLSearchParams({
      subject: deskSubject(chapter.subject),
      mode: "solve",
      text: `${chapter.name}: revise the core idea and one standard problem.`,
    });
    return `/desk?${params.toString()}`;
  }

  function renderToday() {
    const examDays = daysBetween(state.exam);
    const open = state.tasks.filter((task) => !task.done);
    const shown = state.calm ? open.slice(0, 3) : state.tasks;
    const studied = minutesOn(todayISO());
    const week = state.ledger.filter((item) => daysBetween(item.due) <= 7 && daysBetween(item.due) >= 0).length;
    const started = state.chapters.filter((chapter) => progress(chapter) > 0 || chapter.practice > 0);
    const weakest = started.sort((a, b) => progress(a) - progress(b) || b.practice - a.practice)[0];
    const inClass = state.topics.filter((topic) => topic.status !== "Done").slice(0, 2).map((topic) => topic.name).join(", ") || "nothing added yet";
    const block = currentBlock();
    const watched = state.log.filter((entry) => entry.day === todayISO() && String(entry.text || "").startsWith("Lecture:")).reduce((sum, entry) => sum + (entry.minutes || 0), 0);
    const upcoming = upcomingLecture();
    panel.innerHTML = `
      <div class="board-grid">
        <section class="count-card">
          <p class="kicker" style="color:white">Countdown</p>
          <div class="days">${examDays}</div>
          <div>days to the target exam</div>
          <p>${fmt(state.exam)}</p>
          <form class="inline-form" data-form="exam"><input type="date" name="exam" value="${esc(state.exam)}"><button class="btn small ghost" type="submit">Save date</button></form>
        </section>
        <section class="card">
          <p class="kicker">Today’s brief</p>
          <div class="stats">
            <div class="stat"><b>${Math.floor(studied / 60)} hr</b><span class="muted">${studied % 60} min today</span></div>
            <div class="stat"><b>${open.length}</b><span class="muted">open tasks</span></div>
            <div class="stat"><b>${week}</b><span class="muted">due this week</span></div>
            <div class="stat"><b>${state.backlogs.length}</b><span class="muted">backlogs</span></div>
          </div>
          <p>In class right now: <b>${esc(inClass)}</b>. ${weakest ? `Weakest chapter: <b>${esc(weakest.name)}</b> (${progress(weakest)}%, ${weakest.practice || 0} tutor drills).` : "No chapter has been started, so there is no weakest one yet."} Signed in as ${esc(PROFILE.name)}${PROFILE.class_year ? ` · ${esc(PROFILE.class_year)}` : ""}${PROFILE.target && PROFILE.target !== "owner" ? ` · ${esc(PROFILE.target)}` : ""}.</p>
          ${weakest ? `<a class="btn small" href="${chapterLink(weakest)}">Drill ${esc(weakest.name)} on the desk</a>` : ""}
        </section>
        <section class="card">
          <p class="kicker">Focus timer</p>
          <div id="timer-mount"></div>
          <div class="chips" id="lengths"></div>
          <div class="row-form">
            <label>Subject <select id="focus-subject">${SUBJECTS.map((subject) => `<option ${state.focusSubject === subject ? "selected" : ""}>${subject}</option>`).join("")}</select></label>
            <button class="btn" type="button" id="focus-toggle">Start</button>
            <button class="btn ghost" type="button" id="focus-reset">Reset</button>
            ${state.focusRun || (state.focusLeft ?? (state.focusLen || 25) * 60) < (state.focusLen || 25) * 60 ? `<button class="btn ghost" type="button" id="focus-finish">Finish and log</button>` : ""}
            <button class="btn ghost" type="button" id="focus-enter">Study zone</button>
          </div>
        </section>
        <section>
          <p class="kicker">Daily rhythm</p>
          ${BLOCKS.map((item, index) => `<div class="rhythm ${index === block ? "now" : ""}"><b>${item[0]}</b> <span class="muted">${item[1]}</span>${index === block ? ' <span class="pill">now</span>' : ""}</div>`).join("")}
          <p class="kicker">Recorded lectures</p>
          <div class="card">
            <b>${watched} of ${state.goal} min watched today</b>
            <div class="bar" style="margin:8px 0"><i style="width:${Math.min(100, watched / state.goal * 100)}%"></i></div>
            <div class="chips">${[60, 90, 120, 180].map((goal) => `<button type="button" class="chip ${state.goal === goal ? "on" : ""}" data-goal="${goal}">${goal}m</button>`).join("")}</div>
            ${upcoming ? `<p><span class="pill">${esc(upcoming.subject)}</span> <b>${esc(upcoming.title)}</b><br><span class="muted">${esc(upcoming.chapter)} · ${upcoming.minutes} min · ${upcoming.watched}%</span></p><div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn small" href="${esc(upcoming.url || "https://allen.in")}" target="_blank" rel="noopener">Resume in Allen</a><button class="btn small" type="button" data-watch="${upcoming.id}">+25%</button><button class="btn small ghost" type="button" data-finish="${upcoming.id}">Finished</button></div>` : `<p class="muted">Add lectures under Topics.</p>`}
          </div>
        </section>
        <section class="card board-span">
          <div class="row" style="justify-content:space-between"><p class="kicker">Tasks</p><button class="btn small ghost" type="button" id="calm">${state.calm ? "Calm mode on" : "Calm mode"}</button></div>
          <form class="inline-form" data-form="task"><input name="text" type="text" placeholder="Add a task" required maxlength="240"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><button class="btn" type="submit">Add</button></form>
          ${(shown.map((task) => `<div class="row" style="margin-bottom:8px"><button type="button" class="check ${task.done ? "on" : ""}" data-task="${task.id}">${task.done ? "✓" : ""}</button><div class="${task.done ? "muted" : ""}" style="${task.done ? "text-decoration:line-through" : ""}">${esc(task.text)}</div><span class="pill">${esc(task.subject)}</span><button type="button" class="textbtn" data-del-task="${task.id}">Remove</button></div>`).join("")) || `<p class="muted">Nothing here. Add a task above.</p>`}
        </section>
        <section class="card board-span">
          <p class="kicker">Colour</p>
          <div class="row">${ACCENTS.map(([name, color]) => `<button type="button" class="swatch ${state.accent === name ? "on" : ""}" data-accent="${name}" style="background:${color}" title="${name}"></button>`).join("")}</div>
          <p class="muted">Indigo, emerald, rose, and amber sit on top of the same light and dark desk. The light/dark switch in the header still applies everywhere. Study zone is full screen: alerts wait, and leaving takes 30 seconds.</p>
        </section>
      </div>`;
    mountTimer();
  }

  function timerSvg(clockText, ratio, variant) {
    if (variant === "zone") {
      const r = 86;
      const c = 2 * Math.PI * r;
      const shown = clockText.replace(":", " : ");
      return `<svg class="timer-ring timer-ring-lg" viewBox="0 0 220 220" role="img" aria-label="Focus timer"><circle cx="110" cy="110" r="${r}" fill="none" stroke="rgba(228,181,125,0.22)" stroke-width="11"/><circle cx="110" cy="110" r="${r}" fill="none" stroke="#e4b57d" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(c * ratio).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 110 110)"/><text x="110" y="110" text-anchor="middle" dominant-baseline="middle" font-size="34">${shown}</text></svg>`;
    }
    return `<svg class="timer-ring" viewBox="0 0 120 120" role="img" aria-label="Focus timer"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="60" cy="60" r="52" fill="none" stroke="var(--accent)" stroke-width="8" stroke-dasharray="${(2 * Math.PI * 52).toFixed(1)}" stroke-dashoffset="${(2 * Math.PI * 52 * (1 - ratio)).toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="66" text-anchor="middle">${clockText}</text></svg>`;
  }
  function mountTimer() {
    const total = (state.focusLen || 25) * 60;
    const left = Math.max(0, state.focusLeft ?? total);
    const ratio = total ? left / total : 1;
    const clockText = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    const card = document.getElementById("timer-mount");
    if (card) card.innerHTML = timerSvg(clockText, ratio, "card");
    const zoneMount = document.getElementById("zone-timer");
    if (zoneMount) zoneMount.innerHTML = timerSvg(clockText, ratio, "zone");
    const clock = document.getElementById("zone-clock");
    if (clock) clock.textContent = clockText;
    const toggle = document.getElementById("focus-toggle");
    if (toggle) toggle.textContent = state.focusRun ? "Pause" : (left < total ? "Resume" : "Start");
    document.querySelectorAll("#lengths, .chips").forEach(() => {});
    const lengths = document.getElementById("lengths");
    if (lengths) {
      lengths.className = "chips";
      lengths.innerHTML = [15, 25, 45, 60, 90].map((minutes) => `<button type="button" class="${state.focusLen === minutes ? "on" : ""}" data-len="${minutes}">${minutes} min</button>`).join("") + `<input id="custom-len" type="number" min="1" max="300" value="${state.focusLen || 25}" aria-label="Custom minutes" style="width:88px">`;
    }
  }

  function renderPrep() {
    const chapters = state.chapters.filter((chapter) => chapter.subject === prepSubject);
    const mistakes = state.mistakes.filter((mistake) => mistakeFilter === "All" || mistake.cause === mistakeFilter);
    panel.innerHTML = `
      <div class="board-tabs">${SUBJECTS.map((subject) => `<button type="button" class="${prepSubject === subject ? "on" : ""}" data-prep="${subject}">${subject} ${subjectPercent(subject)}%</button>`).join("")}</div>
      ${chapters.map((chapter) => `<article class="card"><div class="row" style="justify-content:space-between;gap:8px"><div><b>${esc(chapter.name)}</b><div class="muted">${chapter.practice || 0} tutor drills · ${chapter.scope === "A" ? "Advanced only" : chapter.scope === "M" ? "Main only" : "Main + Advanced"}</div></div><div class="row"><button type="button" class="btn small ghost" data-bump="${chapter.id}" data-by="-10">−</button><b>${progress(chapter)}%</b><button type="button" class="btn small ghost" data-bump="${chapter.id}" data-by="10">+</button></div></div><div class="bar" style="margin-top:8px"><i style="width:${progress(chapter)}%"></i></div><p><a href="${chapterLink(chapter)}">Ask the desk</a></p></article>`).join("")}
      <p class="kicker">Mistake notebook</p>
      <div class="chips">${["All", "Concept", "Calculation", "Silly", "Time"].map((cause) => `<button type="button" class="${mistakeFilter === cause ? "on" : ""}" data-cause="${cause}">${cause}</button>`).join("")}</div>
      <form class="inline-form" data-form="mistake"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><select name="cause">${["Concept", "Calculation", "Silly", "Time"].map((cause) => `<option>${cause}</option>`).join("")}</select><input name="question" type="text" placeholder="What went wrong?" required><input name="fix" type="text" placeholder="The rule to remember" required><button class="btn" type="submit">Save</button></form>
      ${mistakes.map((mistake) => `<article class="card"><span class="pill">${esc(mistake.subject)}</span> <span class="pill">${esc(mistake.cause)}</span><p><b>${esc(mistake.question)}</b></p><p class="muted">${esc(mistake.fix)}</p><button type="button" class="btn small ghost" data-revised="${mistake.id}">${mistake.revised ? "Revised" : "Mark revised"}</button></article>`).join("") || `<p class="muted">No mistakes in this filter.</p>`}`;
  }

  function scopeOk(chapter) {
    if (syllabusScope === "All") return true;
    return (chapter.scope || "MA").includes(syllabusScope === "Main" ? "M" : "A");
  }
  function scopeLabel(chapter) {
    if (chapter.scope === "A") return "Advanced only";
    if (chapter.scope === "M") return "Main only";
    return "Main + Advanced";
  }
  function renderSyllabus() {
    const visible = state.chapters.filter(scopeOk);
    const rows = visible.filter((chapter) => chapter.subject === syllabusSubject);
    const total = visible.reduce((sum, chapter) => sum + chapter.subtopics.length, 0);
    const done = visible.reduce((sum, chapter) => sum + chapter.subtopics.filter((sub) => sub.done).length, 0);
    panel.innerHTML = `
      <article class="card"><b>${done} of ${total} subtopics done</b><div class="bar" style="margin-top:8px"><i style="width:${total ? done / total * 100 : 0}%"></i></div><p class="muted">Ticking a subtopic updates Prep and the matching topic. Marking that topic Done ticks every subtopic here. A tutor solution that names the chapter adds a drill, it does not tick the syllabus for you.</p></article>
      <form class="stack" data-form="syllabus"><textarea name="text" rows="5" placeholder="Physics&#10;Rotational Motion&#10;  Torque&#10;  Moment of inertia&#10;Chemistry&#10;Chemical Bonding: VSEPR, Hybridisation, MOT" required></textarea><button class="btn" type="submit">Import into ${esc(syllabusScope)}</button></form>
      <div class="chips">${["Advanced", "Main", "All"].map((scope) => `<button type="button" class="${syllabusScope === scope ? "on" : ""}" data-scope="${scope}">${scope}</button>`).join("")}</div>
      <div class="board-tabs">${SUBJECTS.map((subject) => `<button type="button" class="${syllabusSubject === subject ? "on" : ""}" data-syl="${subject}">${subject}</button>`).join("")}</div>
      ${rows.map((chapter) => {
        const opened = openChapter === chapter.id;
        const finished = chapter.subtopics.filter((sub) => sub.done).length;
        const listed = state.topics.some((topic) => topic.subject === chapter.subject && topic.name.toLowerCase() === chapter.name.toLowerCase());
        return `<article class="card"><div class="row" style="justify-content:space-between;gap:8px"><button type="button" class="btn small ghost" data-open="${chapter.id}">${opened ? "Hide" : "Open"}</button><div style="flex:1"><b>${esc(chapter.name)}</b><div class="muted">${finished}/${chapter.subtopics.length} · ${progress(chapter)}% · ${scopeLabel(chapter)}</div></div>${listed ? `<span class="pill">In topics</span>` : `<button type="button" class="btn small ghost" data-add-topic="${chapter.id}">Add to topics</button>`}<button type="button" class="textbtn" data-del-chapter="${chapter.id}">Remove</button></div><div class="bar"><i style="width:${progress(chapter)}%"></i></div>${opened ? chapter.subtopics.map((sub) => `<div class="row" style="margin-top:8px"><button type="button" class="check ${sub.done ? "on" : ""}" data-sub="${sub.id}" data-chapter="${chapter.id}">${sub.done ? "✓" : ""}</button><span class="${sub.done ? "muted" : ""}" style="flex:1">${esc(sub.name)}</span><button type="button" class="textbtn" data-del-sub="${sub.id}" data-chapter="${chapter.id}">Remove</button></div>`).join("") + `<form class="inline-form" data-form="subtopic"><input type="hidden" name="chapter" value="${chapter.id}"><input name="name" type="text" placeholder="Add a subtopic" required><button class="btn" type="submit">Add</button></form>` : ""}</article>`;
      }).join("") || `<p class="muted">No chapters for this subject in this filter. Import a list above.</p>`}`;
  }

  function renderLog() {
    const days = [...new Set(state.log.map((entry) => entry.day))].sort().reverse();
    const heat = Array.from({ length: 84 }, (_, index) => {
      const iso = shiftISO(-(83 - index));
      const hours = minutesOn(iso) / 60;
      return `<i title="${iso}" style="background:color-mix(in srgb, var(--accent) ${hours ? Math.min(100, 25 + hours * 18) : 8}%, var(--line))"></i>`;
    }).join("");
    let streak = 0;
    for (let i = 0; i < 84; i += 1) {
      if (minutesOn(shiftISO(-i)) > 0) streak += 1;
      else if (i > 0) break;
    }
    const weekStart = shiftISO(-6);
    const week = state.log.filter((entry) => entry.kind === "study" && entry.day >= weekStart);
    const total = week.reduce((sum, entry) => sum + entry.minutes, 0);
    const studyDays = new Set(week.map((entry) => entry.day)).size;
    const bySubject = SUBJECTS.map((subject) => [subject, week.filter((entry) => entry.subject === subject).reduce((sum, entry) => sum + entry.minutes, 0)]);
    const least = bySubject.slice().sort((a, b) => a[1] - b[1])[0];
    const maxMinutes = Math.max(...bySubject.map((row) => row[1]), 1);
    const causes = ["Concept", "Calculation", "Silly", "Time"].map((cause) => [cause, state.mistakes.filter((mistake) => mistake.cause === cause).length]);
    const topCause = causes.slice().sort((a, b) => b[1] - a[1])[0];
    const unrevised = state.mistakes.filter((mistake) => !mistake.revised).length;
    const mocks = state.log.filter((entry) => entry.kind === "mock");
    panel.innerHTML = `
      <div class="board-tabs"><button type="button" class="${logView === "timeline" ? "on" : ""}" data-logview="timeline">Timeline</button><button type="button" class="${logView === "review" ? "on" : ""}" data-logview="review">Weekly review</button></div>
      ${logView === "review" ? `<article class="card"><div class="muted">This week</div><div class="count-card" style="min-height:0;padding:16px"><div class="days" style="font-size:3rem">${Math.floor(total / 60)}h ${total % 60}m</div></div>
        <p class="muted">across ${studyDays} study day${studyDays === 1 ? "" : "s"} · avg ${(total / 60 / 7).toFixed(1)}h/day</p></article>
        <p class="kicker">Time by subject</p>
        <article class="card">${bySubject.map(([subject, minutes]) => `<p>${subject} · ${Math.round(minutes / 6) / 10}h</p><div class="bar"><i style="width:${(minutes / maxMinutes) * 100}%"></i></div>`).join("")}</article>
        <p class="kicker">Mistake patterns</p>
        <article class="card">${causes.map(([cause, count]) => `<div class="row" style="margin-bottom:6px"><div style="flex:1">${cause}</div><b>${count}</b></div>`).join("")}</article>
        <p class="kicker">Mocks</p>
        <article class="card">${mocks.map((entry) => `<div class="row"><div style="flex:1">${esc(entry.text)}</div><span class="muted">${fmt(entry.day)}</span></div>`).join("") || `<p class="muted">No mocks logged yet.</p>`}</article>
        <p class="kicker">Summary</p>
        <article class="card">You spent the least time on <b>${least[0]}</b> this week (${Math.round(least[1] / 6) / 10}h). Your most common mistake type is <b>${topCause[0]}</b>, and <b>${unrevised}</b> mistake${unrevised === 1 ? "" : "s"} still need a revision pass.</article>
        <p class="muted">${streak} day study streak, counting today backward.</p>` : `
      <article class="card"><b>${streak}</b> day study streak<div class="heat" style="margin-top:12px">${heat}</div><p class="muted">Last 12 weeks. Darker means more hours.</p></article>
      <form class="inline-form" data-form="log"><select name="kind"><option value="study">Study</option><option value="note">Note</option><option value="checkin">Check-in</option><option value="mock">Mock score</option></select><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><input name="minutes" type="number" min="0" value="60" style="width:90px" aria-label="Minutes"><input name="text" type="text" placeholder="What did you do?" required><button class="btn" type="submit">Add</button></form>
      ${days.map((day) => `<p class="kicker">${day === todayISO() ? "Today" : day === shiftISO(-1) ? "Yesterday" : fmt(day)}</p>` + state.log.filter((entry) => entry.day === day).map((entry) => `<article class="card row"><span class="muted">${esc(entry.time)}</span><div style="flex:1">${esc(entry.text)}</div>${entry.kind === "study" ? `<span class="pill">${esc(entry.subject)} · ${entry.minutes}m</span>` : `<span class="pill">${esc(entry.kind)}</span>`}<button type="button" class="textbtn" data-del-log="${entry.id}">Remove</button></article>`).join("")).join("")}`} `;
  }

  function renderLedger() {
    const rows = state.ledger.filter((item) => ledgerFilter === "All" || item.type === ledgerFilter).slice().sort((a, b) => a.due.localeCompare(b.due));
    panel.innerHTML = `
      <form class="inline-form" data-form="ledger"><input name="text" type="text" placeholder="Try: mock test in 14 days" required><button class="btn" type="submit">Add</button></form>
      <p class="muted">You can write “today”, “tomorrow”, “in 10 days”, “12 March”, or “every 2 weeks”. Repeating items roll forward when you mark them done.</p>
      <div class="chips">${["All", "Exam", "Mock", "Revision", "Admin"].map((kind) => `<button type="button" class="${ledgerFilter === kind ? "on" : ""}" data-ledger="${kind}">${kind}</button>`).join("")}</div>
      ${rows.map((item) => {
        const due = daysBetween(item.due);
        return `<article class="card row"><div style="flex:1"><b>${esc(item.title)}</b><div class="muted">${due < 0 ? `${-due}d overdue` : due === 0 ? "Due today" : `${fmt(item.due)} · in ${due}d`}${item.repeat ? ` · every ${item.repeat.n} ${item.repeat.unit}${item.repeat.n > 1 ? "s" : ""}` : ""}</div></div><span class="pill ${due <= 2 ? "warn" : ""}">${esc(item.type)}</span><button type="button" class="btn small ghost" data-ledger-done="${item.id}">Done</button></article>`;
      }).join("") || `<p class="muted">Nothing in this list.</p>`}`;
  }

  function topicTools(topic) {
    const chapter = findChapter(topic.subject, topic.name);
    const syllabus = chapter && chapter.subtopics.length
      ? `<button type="button" class="btn small ghost" data-to-syl="${chapter.id}">Syllabus ${chapter.subtopics.filter((sub) => sub.done).length}/${chapter.subtopics.length}</button>`
      : "";
    const count = lectureCount(topic.name);
    return `${syllabus}<button type="button" class="btn small ghost" data-to-lec="${esc(topic.name)}">Lectures${count ? ` ${count}` : ""}</button><button type="button" class="btn small ghost" data-to-mat="${esc(topic.subject)}">Material</button>`;
  }
  function renderTopics() {
    const views = [["current", "Topics"], ["back", "Backlogs"], ["lectures", "Lectures"], ["material", "Material"]];
    const rank = { High: 0, Medium: 1, Low: 2 };
    const backlogs = state.backlogs.slice().sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1) || String(a.due).localeCompare(String(b.due)));
    const header = `<article class="card"><div class="row" style="justify-content:space-between;gap:8px"><div><b>Allen sync</b><div class="muted">${state.allen_synced_at ? `Last imported ${esc(state.allen_synced_at)}` : "Not imported yet"}</div></div><a class="btn small" href="https://allen.in" target="_blank" rel="noopener">Open allen.in</a></div>
      <p class="muted">Paste is one way, from Allen into this account. A line like “Physics: Rotational Motion [Practice]” sets the status. Add “(missed)” for a backlog. This page never signs in to Allen.</p>
      <form class="stack" data-form="allen"><textarea name="text" rows="4" placeholder="Physics: Rotational Motion [Practice]&#10;Chemistry: Chemical Equilibrium&#10;Maths: Definite Integration (missed)" required></textarea><label class="muted"><input type="checkbox" name="mirror"> Drop Allen topics missing from this paste</label><button class="btn" type="submit">Import</button></form></article>`;
    let body = "";
    if (topicView === "current") {
      body = `<form class="inline-form" data-form="topic"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><input name="name" type="text" placeholder="Topic being taught" required><button class="btn" type="submit">Add</button></form>
        <p class="muted">Tap the status to move a topic from Learning to Practice to Done. Done ticks the matching syllabus chapter.</p>
        ${state.topics.map((topic) => `<article class="card"><span class="pill">${esc(topic.subject)}</span> <b>${esc(topic.name)}</b> ${topic.source === "Allen" ? '<span class="pill">Allen</span>' : ""}${topic.source === "Syllabus" ? '<span class="pill">Syllabus</span>' : ""}<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button type="button" class="btn small" data-status="${topic.id}">${esc(topic.status)}</button>${topicTools(topic)}<button type="button" class="btn small ghost" data-to-back="${topic.id}">Move to backlog</button><button type="button" class="textbtn" data-del-topic="${topic.id}">Remove</button></div></article>`).join("") || `<p class="muted">No current topics yet.</p>`}`;
    } else if (topicView === "back") {
      body = `<article class="card"><b>Clearing plan</b><p class="muted">Clear one backlog per night block and you are done in ${backlogs.length} day${backlogs.length === 1 ? "" : "s"}. High priority goes first.</p></article>
        <form class="inline-form" data-form="backlog"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><input name="name" type="text" placeholder="Backlog topic" required><select name="priority"><option>High</option><option>Medium</option><option>Low</option></select><select name="why"><option>Missed class</option><option>Not understood</option><option>No practice</option></select><input name="due" type="number" min="1" max="365" value="7" style="width:80px" aria-label="Days to clear"><button class="btn" type="submit">Add</button></form>
        ${backlogs.map((item) => `<article class="card"><span class="pill">${esc(item.subject)}</span> <b>${esc(item.name)}</b><div class="muted">${esc(item.why)} · clear by ${fmt(item.due)}</div><div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button type="button" class="btn small ${item.priority === "High" ? "ghost" : "ghost"}" data-pri="${item.id}">${esc(item.priority)}</button><button type="button" class="btn small ghost" data-to-lec="${esc(item.name)}">Lectures${lectureCount(item.name) ? ` ${lectureCount(item.name)}` : ""}</button><button type="button" class="btn small ghost" data-to-mat="${esc(item.subject)}">Material</button><button type="button" class="btn small ghost" data-clear-back="${item.id}">Cleared</button></div></article>`).join("") || `<p class="muted">No backlogs.</p>`}`;
    } else if (topicView === "lectures") {
      const rows = state.lectures.filter((lecture) => !lectureQuery || lecture.chapter.toLowerCase() === lectureQuery.toLowerCase());
      const finished = state.lectures.filter((lecture) => lecture.watched >= 100).length;
      body = `<article class="card"><b>Recorded batch</b><p class="muted">${finished} of ${state.lectures.length} lectures finished. Watch in Allen, then log progress here. It feeds the timeline, the daily goal, and the weekly review.</p><a class="btn small" href="https://allen.in" target="_blank" rel="noopener">Open Allen to watch</a></article>
        <form class="stack" data-form="lecture-import"><textarea name="text" rows="3" placeholder="Physics: Rotational Motion - Lecture 6 (52 min)&#10;Chemistry: Chemical Equilibrium - Lecture 3 (48 min)" required></textarea><button class="btn" type="submit">Import lecture list</button></form>
        <form class="inline-form" data-form="lecture"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><input name="chapter" type="text" placeholder="Chapter" required><input name="title" type="text" placeholder="Lecture title" required><input name="minutes" type="number" min="5" value="50" style="width:90px" aria-label="Minutes"><input name="url" type="text" placeholder="Link (optional)"><button class="btn" type="submit">Add</button></form>
        ${lectureQuery ? `<div class="chips"><button type="button" class="on" data-clear-lec>${esc(lectureQuery)} ×</button></div>` : ""}
        ${rows.map((lecture) => `<article class="card"><span class="pill">${esc(lecture.subject)}</span> <b>${esc(lecture.title)}</b><div class="muted">${esc(lecture.chapter)} · ${lecture.minutes} min · ${lecture.watched}%</div><div class="bar"><i style="width:${lecture.watched}%"></i></div><div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn small" href="${esc(lecture.url || "https://allen.in")}" target="_blank" rel="noopener">Watch</a><button type="button" class="btn small" data-watch="${lecture.id}">+25%</button><button type="button" class="btn small ghost" data-finish="${lecture.id}">Finished</button><button type="button" class="textbtn" data-del-lecture="${lecture.id}">Remove</button></div></article>`).join("") || `<p class="muted">No lectures here yet. Import a list or add one above.</p>`}`;
    } else {
      const items = state.materials.filter((item) => materialFilter === "All" || item.subject === materialFilter);
      body = `<article class="card"><b>ALLEN resources</b><p class="muted">These open on allen.in. Allen’s own modules stay behind your Allen login, so save the title and link you actually use.</p>${ALLEN_LINKS.map(([label, href]) => `<a class="btn small" style="display:block;margin-bottom:6px" href="${href}" target="_blank" rel="noopener">${esc(label)}</a>`).join("")}</article>
        <p class="kicker">My library</p>
        <div class="chips">${["All", ...SUBJECTS].map((subject) => `<button type="button" class="${materialFilter === subject ? "on" : ""}" data-mat="${subject}">${subject}</button>`).join("")}</div>
        <form class="inline-form" data-form="material"><select name="subject">${SUBJECTS.map((subject) => `<option>${subject}</option>`).join("")}</select><input name="title" type="text" placeholder="Title" required><input name="note" type="text" placeholder="Module or pages"><input name="url" type="text" placeholder="https://"><button class="btn" type="submit">Save</button></form>
        ${items.map((item) => `<article class="card"><span class="pill">${esc(item.subject)}</span> <b>${esc(item.title)}</b><div class="muted">${esc(item.note)}</div>${item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener">Open</a>` : ""} <button type="button" class="textbtn" data-del-material="${item.id}">Remove</button></article>`).join("") || `<p class="muted">Nothing saved for this subject yet.</p>`}`;
    }
    panel.innerHTML = `${header}<div class="board-tabs">${views.map(([id, label]) => `<button type="button" class="${topicView === id ? "on" : ""}" data-topics="${id}">${label}${id === "current" ? ` ${state.topics.length}` : ""}${id === "back" ? ` ${state.backlogs.length}` : ""}</button>`).join("")}</div>${body}`;
  }

  function renderNotes() {
    panel.innerHTML = `
      <article class="card"><p>These notes stay on your Siddhant account. There is no second PIN. The login is already approved by the owner, and a PIN stored next to the note would not be a real lock.</p></article>
      <form class="inline-form" data-form="note"><input name="title" type="text" placeholder="Title" required><input name="body" type="text" placeholder="Details" required><button class="btn" type="submit">Save</button></form>
      ${state.notes.map((note) => `<article class="card"><b>${esc(note.title)}</b><p>${esc(note.body)}</p><button type="button" class="textbtn" data-del-note="${note.id}">Remove</button></article>`).join("") || `<p class="muted">No private notes yet.</p>`}
      ${backupTools()}`;
  }

  function backupTools() {
    return `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ghost" type="button" id="export">Download backup</button><label class="btn ghost">Restore backup<input id="restore" type="file" accept="application/json,.json" hidden></label><button class="btn ghost" type="button" id="reset-dash">Reset dashboard</button></div>`;
  }

  function renderProfile() {
    const year = state.attempt_year || "";
    const classes = ["Class 11", "Class 12", "Dropper"];
    const targets = ["JEE Main", "JEE Advanced", "Main and Advanced"];
    panel.innerHTML = `
      <article class="card"><b>${esc(PROFILE.name)}</b><div class="muted">${esc(PROFILE.email)}</div>
        <p class="muted">Class and target are stored on this account. Phone, attempt year, coaching, and city stay with the study dashboard. Password changes stay with the owner on Approvals. Accent, calm mode, the lecture goal, and the exam date are on Today. Light and dark are in the header.</p></article>
      <form class="stack" data-form="profile">
        <label>Class <select name="class_year">${classes.map((value) => `<option ${PROFILE.class_year === value ? "selected" : ""}>${value}</option>`).join("")}</select></label>
        <label>Target <select name="target">${targets.map((value) => `<option ${PROFILE.target === value ? "selected" : ""}>${value}</option>`).join("")}</select></label>
        <label>Attempt year <select name="attempt_year"><option value="">Not set</option>${["2027", "2028", "2029"].map((value) => `<option value="${value}" ${year === value ? "selected" : ""}>${value}</option>`).join("")}</select></label>
        <label>Phone <input name="phone" type="tel" maxlength="40" value="${esc(state.phone || "")}" placeholder="+91"></label>
        <label>Coaching / school <input name="coaching" type="text" maxlength="120" value="${esc(state.coaching || "")}"></label>
        <label>City <input name="city" type="text" maxlength="80" value="${esc(state.city || "")}"></label>
        <button class="btn" type="submit">Save profile</button>
      </form>
      <article class="card"><p class="kicker">Your data</p><p class="muted">Study data is saved on this account. A Spine backup from the other dashboard can be restored here. Export a copy before a reset.</p>${backupTools()}</article>`;
  }

  function render() {
    paintAccent();
    renderTabs();
    if (tab === "today") renderToday();
    else if (tab === "prep") renderPrep();
    else if (tab === "syllabus") renderSyllabus();
    else if (tab === "log") renderLog();
    else if (tab === "ledger") renderLedger();
    else if (tab === "topics") renderTopics();
    else if (tab === "profile") renderProfile();
    else renderNotes();
  }

  function setFocus(minutes) {
    if (state.focusRun) { toast("Pause the timer before changing its length."); return; }
    state.focusLen = minutes;
    state.focusLeft = minutes * 60;
    state.focusEnd = null;
    save();
    render();
  }
  function logFocus(minutes, label) {
    if (minutes < 1) return;
    state.log.push({
      id: nextId(), day: todayISO(), time: new Date().toTimeString().slice(0, 5),
      kind: "study", subject: state.focusSubject || "Physics", minutes, text: label,
    });
  }
  function chime() {
    try {
      const audio = new (window.AudioContext || window.webkitAudioContext)();
      const start = audio.currentTime;
      [660, 880, 1100].forEach((freq, index) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const at = start + index * 0.2;
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(audio.destination);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.2, at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.55);
        osc.start(at);
        osc.stop(at + 0.6);
      });
      navigator.vibrate?.([200, 100, 200]);
    } catch (err) { /* a missing audio device should not stop the log */ }
  }
  function finishFocus(early) {
    if (state.focusRun && state.focusEnd) {
      state.focusLeft = Math.max(0, Math.ceil((state.focusEnd - Date.now()) / 1000));
    }
    const full = (state.focusLen || 25) * 60;
    const spent = Math.round((full - (state.focusLeft ?? full)) / 60);
    const active = state.focusRun || (state.focusLeft ?? full) < full;
    const minutes = !active ? 0 : (early ? spent : (state.focusLeft <= 0 ? (state.focusLen || 25) : spent));
    state.focusRun = false;
    state.focusEnd = null;
    state.focusLeft = full;
    if (minutes >= 1) logFocus(minutes, early ? "Focus session ended early" : "Focus session");
    save();
    paintTitle();
    if (zone.on && !early) {
      zone.leaving = false;
      zone.done = minutes;
      chime();
      renderZone();
      render();
      return;
    }
    if (zone.on) exitZone();
    toast(minutes >= 1 ? `Logged ${minutes} min` : "Under a minute, so nothing was logged");
    render();
  }
  function paintTitle() {
    if (!state || !state.focusRun) {
      document.title = "Today · JEE desk";
      return;
    }
    const left = Math.max(0, state.focusLeft || 0);
    document.title = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")} · Today · JEE desk`;
  }
  function tick() {
    if (state && state.focusRun && state.focusEnd) {
      state.focusLeft = Math.max(0, Math.ceil((state.focusEnd - Date.now()) / 1000));
      if (state.focusLeft <= 0) finishFocus(false);
      else if (tab === "today" || zone.on) mountTimer();
    }
    if (zone.leaving) paintLeave();
    paintTitle();
  }

  function parseLedger(text) {
    let title = text.trim();
    const lower = title.toLowerCase();
    let due = shiftISO(7);
    let repeat = null;
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const every = lower.match(/every\s*(\d+)?\s*(day|week|month|year)s?/);
    if (every) {
      repeat = { n: Number(every[1] || 1), unit: every[2] };
      title = title.replace(new RegExp(every[0], "i"), "");
    }
    const ahead = lower.match(/in\s+(\d+)\s*(day|week)s?/);
    const dated = lower.match(/(?:on|from)?\s*(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/);
    if (ahead) {
      due = shiftISO(Number(ahead[1]) * (ahead[2] === "week" ? 7 : 1));
      title = title.replace(new RegExp(ahead[0], "i"), "");
    } else if (/tomorrow/.test(lower)) {
      due = shiftISO(1);
      title = title.replace(/tomorrow/ig, "");
    } else if (/today/.test(lower)) {
      due = todayISO();
      title = title.replace(/today/ig, "");
    } else if (dated) {
      const when = parseISO(todayISO());
      when.setMonth(months.indexOf(dated[2]), Number(dated[1]));
      if (when < parseISO(todayISO())) when.setFullYear(when.getFullYear() + 1);
      due = isoFromDate(when);
      title = title.replace(new RegExp(dated[0], "i"), "");
    }
    title = title.replace(/\s+/g, " ").replace(/\s(from|on)$/i, "").trim();
    if (title) title = title.charAt(0).toUpperCase() + title.slice(1);
    const type = /mock|test|aits/.test(lower) ? "Mock" : /revis|formula|notes/.test(lower) ? "Revision" : /exam|form|fee|admit|register|registration/.test(lower) ? "Exam" : "Admin";
    return { title: title || "Untitled", type, due, repeat };
  }

  function importAllen(text, mirror) {
    let added = 0;
    let updated = 0;
    const seen = [];
    text.split("\n").forEach((raw) => {
      const line = raw.replace(/^[\s\-*•\d.)]+/, "").trim();
      if (!line) return;
      let match = line.match(/^(physics|phy|chemistry|chem|mathematics|maths|math)\s*[:\-–|]\s*(.+)$/i);
      let subject;
      let name;
      if (match) {
        subject = SUBJECT_ALIAS[match[1].toLowerCase()];
        name = match[2];
      } else {
        match = line.match(/^(.+?)\s*[\-–|,]\s*(physics|phy|chemistry|chem|mathematics|maths|math)\s*$/i);
        if (!match) return;
        subject = SUBJECT_ALIAS[match[2].toLowerCase()];
        name = match[1];
      }
      name = name.trim();
      if (!name) return;
      let status = null;
      const statusMatch = name.match(/\s*\[(learning|practice|done)\]\s*$/i);
      if (statusMatch) {
        status = statusMatch[1][0].toUpperCase() + statusMatch[1].slice(1).toLowerCase();
        name = name.replace(statusMatch[0], "").trim();
      }
      if (/backlog|missed/i.test(name)) {
        name = name.replace(/\(?\s*(backlog|missed)\s*\)?/ig, "").trim();
        if (name && !state.backlogs.some((item) => item.name === name && item.subject === subject)) {
          state.backlogs.push({ id: nextId(), subject, name, priority: "High", why: "Missed class", due: shiftISO(5) });
          added += 1;
        }
        return;
      }
      seen.push(`${subject}|${name.toLowerCase()}`);
      const existing = state.topics.find((topic) => topic.subject === subject && topic.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        if (status && existing.status !== status) {
          existing.status = status;
          updated += 1;
        }
        existing.source = "Allen";
      } else {
        state.topics.unshift({ id: nextId(), subject, name, status: status || "Learning", source: "Allen" });
        added += 1;
      }
    });
    let removed = 0;
    if (mirror && seen.length) {
      const before = state.topics.length;
      state.topics = state.topics.filter((topic) => topic.source !== "Allen" || seen.includes(`${topic.subject}|${topic.name.toLowerCase()}`));
      removed = before - state.topics.length;
    }
    if (added || updated || removed) {
      state.allen_synced_at = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    }
    return { added, updated, removed };
  }

  function importSyllabus(text) {
    const scopeFlag = syllabusScope === "Advanced" ? "A" : syllabusScope === "Main" ? "M" : "MA";
    let subject = syllabusSubject;
    let chapter = null;
    let added = 0;
    const take = (sj, name) => {
      const clean = String(name || "").trim().replace(/:$/, "");
      if (!clean) return null;
      let row = findChapter(sj, clean);
      if (!row) {
        row = { id: nextId(), subject: sj, name: clean, scope: scopeFlag, practice: 0, subtopics: [] };
        state.chapters.push(row);
      } else {
        row.scope = mergeScope(row.scope, scopeFlag);
      }
      chapter = row;
      return row;
    };
    text.split("\n").forEach((raw) => {
      if (!raw.trim()) return;
      const indented = /^(\s{2,}|\t|[-*•]\s)/.test(raw);
      const line = raw.replace(/^[\s\-*•]+/, "").trim();
      const key = line.replace(/:$/, "").toLowerCase();
      if (!indented && SUBJECT_ALIAS[key] && !line.includes(":")) {
        subject = SUBJECT_ALIAS[key];
        chapter = null;
        return;
      }
      const scoped = !indented && line.match(/^(physics|phy|chemistry|chem|mathematics|maths|math)\s*:\s*(.+)$/i);
      if (scoped) {
        subject = SUBJECT_ALIAS[scoped[1].toLowerCase()];
        take(subject, scoped[2]);
        return;
      }
      const packed = !indented && line.match(/^(.+?):\s*(.+[,;].*)$/);
      if (packed) {
        const row = take(subject, packed[1]);
        if (row) packed[2].split(/[,;]/).forEach((part) => { if (addSubtopic(row, part)) added += 1; });
        return;
      }
      if (!indented) {
        take(subject, line);
        return;
      }
      if (chapter && addSubtopic(chapter, line)) added += 1;
    });
    return added;
  }

  function importLectures(text) {
    let added = 0;
    text.split("\n").forEach((raw) => {
      const line = raw.replace(/^[\s\-*•\d.)]+/, "").trim();
      const match = line.match(/^(physics|phy|chemistry|chem|mathematics|maths|math)\s*[:\-–|]\s*(.+)$/i);
      if (!match) return;
      const subject = SUBJECT_ALIAS[match[1].toLowerCase()];
      let rest = match[2];
      const minutesMatch = rest.match(/\(?\s*(\d+)\s*min\)?/i);
      let minutes = minutesMatch ? Number(minutesMatch[1]) : 50;
      minutes = Math.max(5, Math.min(300, minutes || 50));
      if (minutesMatch) rest = rest.replace(minutesMatch[0], "").trim();
      const parts = rest.split(/\s+[\-–]\s+/);
      const chapter = (parts.length > 1 ? parts[0] : rest).trim();
      const title = (parts.length > 1 ? parts.slice(1).join(" - ") : rest).trim();
      if (!chapter || !title || state.lectures.some((lecture) => lecture.subject === subject && lecture.chapter === chapter && lecture.title === title)) return;
      state.lectures.push({ id: nextId(), subject, chapter, title, minutes, watched: 0, url: "" });
      added += 1;
    });
    return added;
  }

  function bumpChapter(id, by) {
    const chapter = state.chapters.find((item) => item.id === Number(id));
    if (!chapter || !chapter.subtopics.length) return;
    const target = Math.max(0, Math.min(100, progress(chapter) + Number(by)));
    const need = Math.round(chapter.subtopics.length * target / 100);
    chapter.subtopics.forEach((sub, index) => { sub.done = index < need; });
    syncTopicFromChapter(chapter);
  }

  function watchLecture(id, finish) {
    const lecture = state.lectures.find((item) => item.id === Number(id));
    if (!lecture) return;
    const before = lecture.watched;
    lecture.watched = finish ? 100 : Math.min(100, lecture.watched + 25);
    const gained = Math.round((lecture.watched - before) * lecture.minutes / 100);
    if (gained > 0) {
      state.log.push({ id: nextId(), day: todayISO(), time: new Date().toTimeString().slice(0, 5), kind: "study", subject: lecture.subject, minutes: gained, text: `Lecture: ${lecture.title}` });
    }
  }

  function pickQuotes() {
    const by = {};
    QUOTES.forEach((quote) => { (by[quote[0]] = by[quote[0]] || []).push(quote); });
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const out = Object.values(by).map(pick);
    const extra = QUOTES.filter((quote) => !out.includes(quote));
    if (extra.length) out.push(pick(extra));
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function answerHTML(text) {
    const blocks = [];
    let src = String(text || "");
    const stash = (tex, display) => {
      blocks.push({ tex, display });
      return `\u0000${blocks.length - 1}\u0000`;
    };
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stash(tex, true));
    src = src.replace(/\$([^$\n]+?)\$/g, (_, tex) => stash(tex, false));
    let html = esc(src).replace(/\n/g, "<br>");
    html = html.replace(/\u0000(\d+)\u0000/g, (_, id) => {
      const block = blocks[Number(id)];
      if (!window.katex) return esc(block.tex);
      try {
        return katex.renderToString(block.tex, { displayMode: block.display, throwOnError: false, strict: "ignore", trust: false });
      } catch (err) {
        return esc(block.tex);
      }
    });
    return html;
  }
  function studyAIView() {
    const messages = zone.chat.length
      ? zone.chat.map((message) => `<div class="zone-msg ${message.role === "user" ? "user" : "ai"}">${answerHTML(message.text)}${message.sources && message.sources.length ? `<div class="zone-sources"><b>Sources</b>${message.sources.map((source) => `<a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.title || source.url)}</a>`).join("")}</div>` : ""}</div>`).join("")
      : `<div class="zone-msg ai">Ask for a concept, a derivation check, or a numerical worked step by step. This is the same Grok tutor as the desk. Web search uses that account when you leave it on.</div>`;
    return `<div class="zone-ai">
      <p class="zone-sub">Study help</p>
      <p class="zone-status">Concept clarity, worked numericals, and sources when search is on.</p>
      <div class="zone-chat" id="zone-chat" aria-live="polite">${messages}${zone.busy ? `<div class="zone-msg ai">Thinking through your question…</div>` : ""}</div>
      <form class="zone-compose" data-form="studyai"><textarea name="q" maxlength="4000" placeholder="Ask a concept doubt or paste a numerical question…" required ${zone.busy ? "disabled" : ""}></textarea><button class="btn" type="submit" ${zone.busy ? "disabled" : ""}>${zone.busy ? "Working…" : "Ask"}</button></form>
      <div class="zone-tools"><label><input type="checkbox" id="zone-search" ${zone.search ? "checked" : ""}> Search the web for sources</label><label>Subject <select id="zone-subject">${SUBJECTS.map((subject) => `<option ${zone.subject === subject ? "selected" : ""}>${subject}</option>`).join("")}</select></label><button class="btn ghost" type="button" id="zone-clear">Clear chat</button></div>
      <p class="zone-hint">The tutor can be wrong. Check an important result in your book before you trust it.</p>
    </div>`;
  }
  function zoneClockIcon() {
    return `<svg class="zone-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.25" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 8.4V12.1l2.4 1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function zoneHeader(meta) {
    return `<header class="zone-top"><div class="zone-brand"><span class="zone-dot" aria-hidden="true"></span><span>Study Zone</span></div><p class="zone-meta">${meta}</p></header>`;
  }
  function zoneTabs() {
    const focusOn = zone.view === "focus";
    return `<div class="zone-tabs" role="tablist"><button type="button" class="zone-tab${focusOn ? " on" : ""}" role="tab" aria-selected="${focusOn ? "true" : "false"}" data-zone-view="focus">${zoneClockIcon()}Focus timer</button><button type="button" class="zone-tab${focusOn ? "" : " on"}" role="tab" aria-selected="${focusOn ? "false" : "true"}" data-zone-view="ai"><span class="zone-spark" aria-hidden="true">✦</span>Study AI</button></div>`;
  }
  function zoneActions(buttons) {
    return `<div class="zone-actions">${buttons}</div>`;
  }
  function zoneShell(meta, body, foot, tabs) {
    return `<div class="zone-shell">${zoneHeader(meta)}${tabs ? zoneTabs() : ""}${body}<p class="zone-foot">${foot}</p></div>`;
  }
  function leaveRing() {
    const r = 50;
    const c = (2 * Math.PI * r).toFixed(2);
    return `<div class="leave-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(228,181,125,0.22)" stroke-width="7"/><circle id="zone-leave-ring" cx="60" cy="60" r="${r}" fill="none" stroke="#e4b57d" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c} ${c}" transform="rotate(-90 60 60)"/></svg><span class="zone-count" id="zone-leave-count">30</span></div>`;
  }
  function renderZone() {
    if (!zone.on) {
      focus.hidden = true;
      focus.innerHTML = "";
      document.body.classList.remove("zone-open");
      return;
    }
    focus.hidden = false;
    document.body.classList.add("zone-open");
    const subject = state.focusSubject || "Physics";
    if (zone.leaving) {
      focus.innerHTML = zoneShell(
        `Session time left <b id="zone-clock"></b>`,
        `<div class="zone-mid zone-leave"><h2 class="zone-heading">Think before you leave</h2>${leaveRing()}<div class="zone-quote" id="zone-quote" aria-live="polite"></div>${zoneActions(`<button class="btn" type="button" id="zone-stay">Stay focused</button><button class="btn ghost" type="button" id="zone-go" disabled>Leave in 30s</button>`)}</div>`,
        "The session keeps running while you decide. These lines are widely attributed to the speakers; the exact wording can vary.",
        false,
      );
      mountTimer();
      paintLeave();
      return;
    }
    if (zone.done) {
      focus.innerHTML = zoneShell(
        "Session complete",
        `<div class="zone-mid"><p class="zone-done-count">${zone.done}</p><h2 class="zone-heading">${zone.done} min of ${esc(subject)} logged</h2><p class="zone-status">Take a short break, then go again when you are ready.</p>${zoneActions(`<button class="btn" type="button" id="zone-again">Start another session</button><button class="btn ghost" type="button" id="zone-exit">Exit study zone</button>`)}</div>`,
        "A finished session does not make you wait to leave.",
        false,
      );
      return;
    }
    const away = zone.away ? `You left this tab ${zone.away} time${zone.away === 1 ? "" : "s"}. ` : "";
    if (zone.view === "ai") {
      focus.innerHTML = zoneShell(
        `In-app alerts paused · <b id="zone-clock"></b>`,
        studyAIView(),
        "The focus timer keeps going while you ask.",
        true,
      );
      mountTimer();
      const chat = document.getElementById("zone-chat");
      if (chat) chat.scrollTop = chat.scrollHeight;
      return;
    }
    focus.innerHTML = zoneShell(
      `In-app alerts paused · <b id="zone-clock"></b>`,
      `<div class="zone-mid"><h2 class="zone-subject">${esc(subject)}</h2><div id="zone-timer" class="zone-timer"></div><p class="zone-status">${state.focusRun ? "One problem at a time." : "Paused. Resume when you are ready."}</p>${zoneActions(`<button class="btn" type="button" id="zone-pause">${state.focusRun ? "Pause" : "Resume"}</button><button class="btn ghost" type="button" id="zone-leave">Leave zone</button>`)}</div>`,
      `${away}For full silence, also turn on Do Not Disturb. The desk is still there if you get stuck after you leave.`,
      true,
    );
    mountTimer();
  }
  function paintLeave() {
    const left = Math.max(0, Math.ceil((zone.leaveEnd - Date.now()) / 1000));
    const count = document.getElementById("zone-leave-count");
    const button = document.getElementById("zone-go");
    const ring = document.getElementById("zone-leave-ring");
    if (count) count.textContent = String(left);
    if (button) {
      button.disabled = left > 0;
      button.textContent = left > 0 ? `Leave in ${left}s` : "Leave zone";
    }
    if (ring) {
      const c = 2 * Math.PI * 50;
      const ratio = Math.max(0, Math.min(1, left / 30));
      ring.setAttribute("stroke-dasharray", `${(c * ratio).toFixed(2)} ${c.toFixed(2)}`);
    }
    const index = Math.min(Math.max(zone.quotes.length - 1, 0), Math.floor((30 - Math.min(left, 30)) / 7.5));
    if (zone.quotes.length && index !== zone.quoteIndex) {
      zone.quoteIndex = index;
      const quote = document.getElementById("zone-quote");
      const [author, line] = zone.quotes[index];
      if (quote) quote.innerHTML = `<p>“${esc(line)}”</p><span>— ${esc(author)}</span>`;
    }
  }
  function enterZone() {
    if (!state.focusRun) {
      state.focusRun = true;
      state.focusEnd = Date.now() + (state.focusLeft || (state.focusLen || 25) * 60) * 1000;
    }
    zone.on = true;
    zone.leaving = false;
    zone.done = 0;
    zone.away = 0;
    zone.view = "focus";
    zone.subject = state.focusSubject || zone.subject || "Physics";
    try { document.documentElement.requestFullscreen?.().catch(() => {}); } catch (err) { /* fullscreen is optional */ }
    try { navigator.wakeLock?.request("screen").then((lock) => { zone.wakeLock = lock; }).catch(() => {}); } catch (err) { /* wake lock is optional */ }
    save();
    renderZone();
  }
  function exitZone() {
    zone.on = false;
    zone.leaving = false;
    zone.done = 0;
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (err) { /* already left fullscreen */ }
    try { zone.wakeLock?.release(); zone.wakeLock = null; } catch (err) { /* already released */ }
    renderZone();
  }
  function startLeave() {
    zone.leaving = true;
    zone.leaveEnd = Date.now() + 30000;
    zone.quotes = pickQuotes();
    zone.quoteIndex = -1;
    renderZone();
  }
  function toggleTimer() {
    if (state.focusRun) {
      state.focusLeft = Math.max(0, Math.ceil(((state.focusEnd || Date.now()) - Date.now()) / 1000));
      state.focusRun = false;
      state.focusEnd = null;
    } else {
      if ((state.focusLeft || 0) <= 0) state.focusLeft = (state.focusLen || 25) * 60;
      state.focusEnd = Date.now() + state.focusLeft * 1000;
      state.focusRun = true;
    }
    save();
  }
  async function askStudyAI(question) {
    zone.chat.push({ role: "user", text: question.slice(0, 4000) });
    zone.busy = true;
    renderZone();
    try {
      const res = await fetch("/api/study-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF": CSRF },
        body: JSON.stringify({
          question,
          subject: zone.subject,
          search: zone.search,
          history: zone.chat.slice(-12, -1).map((message) => ({ role: message.role, content: message.text })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `The tutor could not answer (${res.status}).`);
      zone.chat.push({
        role: "assistant",
        text: data.answer || "I could not generate an answer. Please try again.",
        sources: Array.isArray(data.sources) ? data.sources.filter((source) => source && /^https?:\/\//i.test(source.url || "")) : [],
      });
    } catch (err) {
      zone.chat.push({ role: "assistant", text: err.message || "I could not reach the tutor." });
    } finally {
      zone.busy = false;
      renderZone();
    }
  }

  focus.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !state) return;
    if (button.id === "zone-pause") { toggleTimer(); renderZone(); return; }
    if (button.id === "zone-leave") {
      if (zone.done) exitZone();
      else startLeave();
      return;
    }
    if (button.id === "zone-stay") { zone.leaving = false; renderZone(); return; }
    if (button.id === "zone-go") {
      if (Date.now() < zone.leaveEnd) return;
      finishFocus(true);
      return;
    }
    if (button.id === "zone-again") {
      zone.done = 0;
      toggleTimer();
      renderZone();
      return;
    }
    if (button.id === "zone-exit") { exitZone(); render(); return; }
    if (button.dataset.zoneView) { zone.view = button.dataset.zoneView; renderZone(); return; }
    if (button.id === "zone-clear") { zone.chat = []; renderZone(); }
  });
  focus.addEventListener("change", (event) => {
    if (event.target.id === "zone-search") zone.search = event.target.checked;
    if (event.target.id === "zone-subject") zone.subject = event.target.value;
  });
  focus.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.dataset.form !== "studyai") return;
    event.preventDefault();
    const question = String(new FormData(form).get("q") || "").trim();
    if (question && !zone.busy) askStudyAI(question);
  });

  board.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !state) return;
    if (button.dataset.tab) { tab = button.dataset.tab; render(); return; }
    if (button.dataset.accent) { state.accent = button.dataset.accent; save(); render(); return; }
    if (button.dataset.goal) { state.goal = Number(button.dataset.goal); save(); render(); return; }
    if (button.id === "calm") { state.calm = !state.calm; save(); render(); return; }
    if (button.dataset.len) { setFocus(Number(button.dataset.len)); return; }
    if (button.dataset.task) {
      const task = state.tasks.find((item) => item.id === Number(button.dataset.task));
      if (task) task.done = !task.done;
      save(); render(); return;
    }
    if (button.dataset.delTask) { state.tasks = state.tasks.filter((item) => item.id !== Number(button.dataset.delTask)); save(); render(); return; }
    if (button.dataset.prep) { prepSubject = button.dataset.prep; render(); return; }
    if (button.dataset.cause) { mistakeFilter = button.dataset.cause; render(); return; }
    if (button.dataset.bump) { bumpChapter(button.dataset.bump, button.dataset.by); save(); render(); return; }
    if (button.dataset.revised) {
      const mistake = state.mistakes.find((item) => item.id === Number(button.dataset.revised));
      if (mistake) mistake.revised = !mistake.revised;
      save(); render(); return;
    }
    if (button.dataset.scope) { syllabusScope = button.dataset.scope; render(); return; }
    if (button.dataset.syl) { syllabusSubject = button.dataset.syl; render(); return; }
    if (button.dataset.open) { openChapter = openChapter === Number(button.dataset.open) ? null : Number(button.dataset.open); render(); return; }
    if (button.dataset.sub) {
      const chapter = state.chapters.find((item) => item.id === Number(button.dataset.chapter));
      const sub = chapter && chapter.subtopics.find((item) => item.id === Number(button.dataset.sub));
      if (sub) sub.done = !sub.done;
      if (chapter) syncTopicFromChapter(chapter);
      save(); render(); return;
    }
    if (button.dataset.delSub) {
      const chapter = state.chapters.find((item) => item.id === Number(button.dataset.chapter));
      if (chapter) {
        chapter.subtopics = chapter.subtopics.filter((item) => item.id !== Number(button.dataset.delSub));
        syncTopicFromChapter(chapter);
      }
      save(); render(); return;
    }
    if (button.dataset.delChapter) {
      const chapter = state.chapters.find((item) => item.id === Number(button.dataset.delChapter));
      if (chapter && window.confirm(`Delete ${chapter.name} and its subtopics? The matching topic will also be removed.`)) {
        state.chapters = state.chapters.filter((item) => item.id !== chapter.id);
        state.topics = state.topics.filter((item) => !(item.subject === chapter.subject && item.name.toLowerCase() === chapter.name.toLowerCase()));
        if (openChapter === chapter.id) openChapter = null;
        save(); render();
      }
      return;
    }
    if (button.dataset.addTopic) {
      const chapter = state.chapters.find((item) => item.id === Number(button.dataset.addTopic));
      if (chapter && !state.topics.some((item) => item.subject === chapter.subject && item.name.toLowerCase() === chapter.name.toLowerCase())) {
        state.topics.unshift({ id: nextId(), subject: chapter.subject, name: chapter.name, status: "Learning", source: "Syllabus" });
        syncTopicFromChapter(chapter);
        toast("Added to current topics");
      }
      save(); render(); return;
    }
    if (button.dataset.logview) { logView = button.dataset.logview; render(); return; }
    if (button.dataset.delLog) { state.log = state.log.filter((item) => item.id !== Number(button.dataset.delLog)); save(); render(); return; }
    if (button.dataset.ledger) { ledgerFilter = button.dataset.ledger; render(); return; }
    if (button.dataset.ledgerDone) {
      const item = state.ledger.find((entry) => entry.id === Number(button.dataset.ledgerDone));
      if (item && item.repeat) {
        const date = parseISO(item.due);
        const step = item.repeat.unit === "week" ? 7 * item.repeat.n : item.repeat.n;
        if (item.repeat.unit === "month") date.setMonth(date.getMonth() + item.repeat.n);
        else if (item.repeat.unit === "year") date.setFullYear(date.getFullYear() + item.repeat.n);
        else date.setDate(date.getDate() + step);
        item.due = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      } else state.ledger = state.ledger.filter((entry) => entry.id !== Number(button.dataset.ledgerDone));
      save(); render(); return;
    }
    if (button.dataset.topics) { topicView = button.dataset.topics; render(); return; }
    if (button.dataset.status) {
      const topic = state.topics.find((item) => item.id === Number(button.dataset.status));
      if (topic) {
        topic.status = { Learning: "Practice", Practice: "Done", Done: "Learning" }[topic.status] || "Learning";
        if (topic.status === "Done") {
          markChapterDone(topic);
          toast("Topic marked done");
        }
      }
      save(); render(); return;
    }
    if (button.dataset.toSyl) {
      const chapter = state.chapters.find((item) => item.id === Number(button.dataset.toSyl));
      if (chapter) {
        tab = "syllabus";
        syllabusSubject = chapter.subject;
        openChapter = chapter.id;
        window.scrollTo(0, 0);
      }
      render(); return;
    }
    if ("toLec" in button.dataset) {
      tab = "topics";
      topicView = "lectures";
      lectureQuery = button.dataset.toLec || "";
      render(); return;
    }
    if (button.dataset.toMat) {
      tab = "topics";
      topicView = "material";
      materialFilter = button.dataset.toMat;
      render(); return;
    }
    if (button.dataset.pri) {
      const item = state.backlogs.find((entry) => entry.id === Number(button.dataset.pri));
      if (item) item.priority = { High: "Medium", Medium: "Low", Low: "High" }[item.priority] || "Medium";
      save(); render(); return;
    }
    if ("clearLec" in button.dataset) { lectureQuery = ""; render(); return; }
    if (button.dataset.mat) { materialFilter = button.dataset.mat; render(); return; }
    if (button.dataset.delLecture) { state.lectures = state.lectures.filter((item) => item.id !== Number(button.dataset.delLecture)); save(); render(); return; }
    if (button.dataset.delMaterial) { state.materials = state.materials.filter((item) => item.id !== Number(button.dataset.delMaterial)); save(); render(); return; }
    if (button.dataset.toBack) {
      const topic = state.topics.find((item) => item.id === Number(button.dataset.toBack));
      if (topic) {
        state.topics = state.topics.filter((item) => item.id !== topic.id);
        state.backlogs.unshift({ id: nextId(), subject: topic.subject, name: topic.name, priority: "High", why: "Not understood", due: shiftISO(3) });
      }
      save(); render(); return;
    }
    if (button.dataset.delTopic) { state.topics = state.topics.filter((item) => item.id !== Number(button.dataset.delTopic)); save(); render(); return; }
    if (button.dataset.clearBack) { state.backlogs = state.backlogs.filter((item) => item.id !== Number(button.dataset.clearBack)); save(); render(); return; }
    if (button.dataset.watch) { watchLecture(button.dataset.watch, false); save(); render(); return; }
    if (button.dataset.finish) { watchLecture(button.dataset.finish, true); save(); render(); return; }
    if (button.dataset.delNote) { state.notes = state.notes.filter((item) => item.id !== Number(button.dataset.delNote)); save(); render(); return; }
    if (button.id === "focus-toggle") {
      if (state.focusRun) { state.focusRun = false; state.focusEnd = null; }
      else { state.focusRun = true; state.focusEnd = Date.now() + (state.focusLeft || (state.focusLen || 25) * 60) * 1000; }
      save(); render(); return;
    }
    if (button.id === "focus-reset") { state.focusRun = false; state.focusEnd = null; state.focusLeft = (state.focusLen || 25) * 60; save(); render(); return; }
    if (button.id === "focus-finish") { finishFocus(true); return; }
    if (button.id === "focus-enter") { enterZone(); return; }
    if (button.id === "export") {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "siddhant-dashboard.json";
      link.click();
      return;
    }
    if (button.id === "reset-dash") {
      if (!window.confirm("Erase tasks, logs, syllabus progress, and notes on this account? The official syllabus comes back. This cannot be undone.")) return;
      button.disabled = true;
      fetch("/api/dashboard/reset", { method: "POST", headers: { "X-CSRF": CSRF } })
        .then(async (res) => {
          if (!res.ok) throw new Error("reset");
          const body = await res.json();
          adopt(body.state);
          openChapter = null;
          render();
          toast("Dashboard reset");
        })
        .catch(() => toast("Could not reset the dashboard."));
    }
  });

  board.addEventListener("change", (event) => {
    if (event.target.id === "focus-subject") { state.focusSubject = event.target.value; save(); }
    if (event.target.id === "custom-len") setFocus(Math.max(1, Math.min(300, Number(event.target.value) || 25)));
    if (event.target.id === "restore" && event.target.files[0]) {
      const input = event.target;
      const file = input.files[0];
      file.text().then(async (raw) => {
        const data = JSON.parse(raw);
        const res = await fetch("/api/dashboard/import", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF": CSRF },
          body: JSON.stringify({ state: data }),
        });
        if (!res.ok) throw new Error("not a backup");
        const body = await res.json();
        adopt(body.state);
        render();
        toast("Backup restored");
      }).catch(() => toast("That file is not a dashboard backup."))
        .finally(() => { input.value = ""; });
    }
  });

  board.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (form.dataset.form === "exam") state.exam = data.exam || state.exam;
    if (form.dataset.form === "task" && data.text) state.tasks.unshift({ id: nextId(), text: data.text, subject: data.subject, done: false });
    if (form.dataset.form === "mistake") state.mistakes.unshift({ id: nextId(), subject: data.subject, cause: data.cause, question: data.question, fix: data.fix, revised: false });
    if (form.dataset.form === "log") state.log.unshift({ id: nextId(), day: todayISO(), time: new Date().toTimeString().slice(0, 5), kind: data.kind, subject: data.subject, minutes: Number(data.minutes) || 0, text: data.text });
    if (form.dataset.form === "ledger") {
      const parsed = parseLedger(data.text);
      state.ledger.push({ id: nextId(), ...parsed });
      toast(`Added · ${fmt(parsed.due)}`);
    }
    if (form.dataset.form === "topic") state.topics.unshift({ id: nextId(), subject: data.subject, name: data.name, status: "Learning", source: "Manual" });
    if (form.dataset.form === "backlog") {
      const days = Math.max(1, Math.min(365, Number(data.due) || 7));
      state.backlogs.unshift({ id: nextId(), subject: data.subject, name: data.name, priority: data.priority, why: data.why, due: shiftISO(days) });
    }
    if (form.dataset.form === "lecture") {
      state.lectures.push({
        id: nextId(), subject: data.subject, chapter: data.chapter, title: data.title,
        minutes: Math.max(5, Math.min(300, Number(data.minutes) || 50)), watched: 0, url: safeUrl(data.url),
      });
    }
    if (form.dataset.form === "lecture-import") {
      const count = importLectures(data.text || "");
      toast(count ? `Imported ${count} lecture${count === 1 ? "" : "s"}` : "Nothing recognised. Use “Physics: Chapter - Lecture 4 (52 min)” per line.");
    }
    if (form.dataset.form === "material") state.materials.unshift({ id: nextId(), subject: data.subject, title: data.title, note: data.note || "", url: safeUrl(data.url) });
    if (form.dataset.form === "note") state.notes.unshift({ id: nextId(), title: data.title, body: data.body });
    if (form.dataset.form === "allen") {
      const result = importAllen(data.text, form.elements.mirror.checked);
      toast(result.added || result.updated || result.removed
        ? `Sync: ${result.added} added, ${result.updated} updated, ${result.removed} removed`
        : "Nothing changed. Use “Physics: Topic [Done]” per line.");
    }
    if (form.dataset.form === "syllabus") {
      const count = importSyllabus(data.text || "");
      toast(count ? `Imported ${count} subtopic${count === 1 ? "" : "s"}` : "Nothing new. Put each chapter on its own line, with subtopics indented or after a colon.");
    }
    if (form.dataset.form === "subtopic") {
      const chapter = state.chapters.find((item) => item.id === Number(data.chapter));
      if (chapter && addSubtopic(chapter, data.name)) syncTopicFromChapter(chapter);
    }
    if (form.dataset.form === "profile") {
      state.phone = data.phone || "";
      state.attempt_year = data.attempt_year || "";
      state.coaching = data.coaching || "";
      state.city = data.city || "";
      save();
      fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-CSRF": CSRF },
        body: JSON.stringify({ class_year: data.class_year, target: data.target }),
      }).then(async (res) => {
        if (!res.ok) throw new Error("profile");
        const body = await res.json();
        PROFILE.class_year = body.class_year;
        PROFILE.target = body.target;
        toast("Profile saved");
        render();
      }).catch(() => toast("Could not save class and target."));
      return;
    }
    save();
    render();
  });

  async function start() {
    const res = await fetch("/api/dashboard");
    if (!res.ok) { panel.textContent = "The dashboard is not available for this account."; return; }
    const body = await res.json();
    adopt(body.state);
    if (state.focusRun && state.focusEnd && state.focusEnd < Date.now() - 300000) {
      state.focusRun = false;
      state.focusEnd = null;
      state.focusLeft = (state.focusLen || 25) * 60;
      save();
      render();
    } else if (state.focusRun && state.focusLeft <= 0) finishFocus(false);
    else render();
    clock = setInterval(tick, 1000);
  }
  document.addEventListener("visibilitychange", () => {
    if (!zone.on) return;
    if (document.hidden) zone.away += 1;
    else {
      try { navigator.wakeLock?.request("screen").then((lock) => { zone.wakeLock = lock; }).catch(() => {}); } catch (err) { /* optional */ }
      if (!zone.leaving && !zone.done) renderZone();
    }
  });
  window.addEventListener("beforeunload", (event) => {
    if (zone.on && state && state.focusRun) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  start();
})();
