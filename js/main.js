import { auth, signIn, signOutUser, watchAuth, watchAnswers, saveAnswer } from "./firebase-init.js";
import { loadQuestions, buildItems } from "./data.js";

const el = (id) => document.getElementById(id);

const appEl = el("app");
const signinScreen = el("signinScreen");
const authArea = el("authArea");
const regionFilter = el("regionFilter");
const kindFilter = el("kindFilter");
const topicFilter = el("topicFilter");
const searchBox = el("searchBox");
const practiceView = el("practiceView");
const reviewView = el("reviewView");
const browseView = el("browseView");
const practiceCard = el("practiceCard");
const progressText = el("progressText");
const posText = el("posText");
const prevBtn = el("prevBtn");
const nextBtn = el("nextBtn");
const reviewGrid = el("reviewGrid");
const reviewEmpty = el("reviewEmpty");
const browsePart1List = el("browsePart1List");
const browsePart23List = el("browsePart23List");

let currentUser = null;
let allData = null;
let allItems = [];
let answers = {}; // id -> {text, updatedAt, ...}
let filteredItems = [];
let currentIndex = 0;
let activeTab = "practice";
let unsubAnswers = null;
let pendingText = ""; // current textarea content, tracked for flush-on-navigate
let practiceCardRendered = false; // guards the first (data-carrying) render vs. later snapshot updates

const KIND_LABEL = { part1: "Part 1", part2: "Part 2", part3: "Part 3" };

function regionShort(region) {
  if (!region) return "";
  const intl = region.includes("非大陸") || region.includes("非大陆");
  const old = region.includes("老題") || region.includes("老题");
  return (intl ? "非大陸" : "大陸") + (old ? "老題" : "新題");
}

// ---------- Auth ----------

watchAuth(async (user) => {
  currentUser = user;
  if (user) {
    signinScreen.classList.add("hidden");
    appEl.classList.remove("hidden");
    renderAuthArea();
    if (!allData) {
      allData = await loadQuestions();
      allItems = buildItems(allData);
      populateRegionFilter();
      populateTopicFilter();
      recomputeFiltered();
    }
    if (unsubAnswers) unsubAnswers();
    practiceCardRendered = false;
    unsubAnswers = watchAnswers(user.uid, (map) => {
      answers = map;
      // First snapshot after login: build the card so saved answers prefill it.
      // Later snapshots: avoid rebuilding the practice textarea while the user
      // may be mid-typing — only refresh the lightweight progress counters.
      // Full re-render on navigation always pulls the latest saved text anyway.
      if (activeTab === "practice") {
        if (!practiceCardRendered) {
          renderPractice();
          practiceCardRendered = true;
        } else {
          refreshProgress();
        }
      } else if (activeTab === "browse") {
        renderBrowse();
      } else {
        renderReview();
      }
    });
  } else {
    signinScreen.classList.remove("hidden");
    appEl.classList.add("hidden");
    if (unsubAnswers) unsubAnswers();
    answers = {};
  }
});

function renderAuthArea() {
  authArea.innerHTML = "";
  const img = document.createElement("img");
  img.src = currentUser.photoURL || "";
  authArea.appendChild(img);
  const name = document.createElement("span");
  name.textContent = currentUser.displayName || currentUser.email || "";
  authArea.appendChild(name);
  const btn = document.createElement("button");
  btn.textContent = "登出";
  btn.onclick = () => signOutUser();
  authArea.appendChild(btn);
}

el("googleSignInBtn").addEventListener("click", () => {
  signIn().catch((err) => alert("登入失敗：" + err.message));
});

// ---------- Filters ----------

function populateRegionFilter() {
  regionFilter.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "all";
  optAll.textContent = "全部地區";
  regionFilter.appendChild(optAll);
  for (const r of allData.regions) {
    const opt = document.createElement("option");
    opt.value = r;
    opt.textContent = r;
    regionFilter.appendChild(opt);
  }
}

function populateTopicFilter() {
  const region = regionFilter.value;
  const prev = topicFilter.value;
  topicFilter.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "all";
  optAll.textContent = "全部主題";
  topicFilter.appendChild(optAll);

  const relevant = allData.topics.filter((t) => region === "all" || t.region === region);
  for (const [groupLabel, typeTag] of [["Part 1", "part1"], ["Part 2 & 3", "part23"]]) {
    const topics = relevant.filter((t) => t.type === typeTag);
    if (!topics.length) continue;
    const group = document.createElement("optgroup");
    group.label = groupLabel;
    for (const t of topics) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.title;
      group.appendChild(opt);
    }
    topicFilter.appendChild(group);
  }

  // keep the previous selection if it's still a valid option under the new region
  if ([...topicFilter.options].some((o) => o.value === prev)) {
    topicFilter.value = prev;
  } else {
    topicFilter.value = "all";
  }
}

function recomputeFiltered() {
  const region = regionFilter.value;
  const kind = kindFilter.value;
  const topicId = topicFilter.value;
  filteredItems = allItems.filter((it) => {
    if (region !== "all" && it.region !== region) return false;
    if (kind !== "all" && it.kind !== kind) return false;
    if (topicId !== "all" && it.topicId !== topicId) return false;
    return true;
  });
  if (currentIndex >= filteredItems.length) currentIndex = 0;
}

regionFilter.addEventListener("change", () => {
  flushCurrentAnswer();
  currentIndex = 0;
  populateTopicFilter();
  recomputeFiltered();
  renderActiveView();
});
kindFilter.addEventListener("change", () => {
  flushCurrentAnswer();
  currentIndex = 0;
  recomputeFiltered();
  renderActiveView();
});
topicFilter.addEventListener("change", () => {
  flushCurrentAnswer();
  currentIndex = 0;
  recomputeFiltered();
  renderActiveView();
});
searchBox.addEventListener("input", () => renderReview());

// ---------- Tabs ----------

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    flushCurrentAnswer();
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeTab = btn.dataset.tab;
    practiceView.classList.toggle("hidden", activeTab !== "practice");
    reviewView.classList.toggle("hidden", activeTab !== "review");
    browseView.classList.toggle("hidden", activeTab !== "browse");
    // The browse tab is itself a topic picker, so only the region filter
    // is relevant there; kind/topic/search only apply to practice & review.
    kindFilter.classList.toggle("hidden", activeTab === "browse");
    topicFilter.classList.toggle("hidden", activeTab === "browse");
    searchBox.classList.toggle("hidden", activeTab !== "review");
    renderActiveView();
  });
});

function renderActiveView() {
  if (activeTab === "practice") renderPractice();
  else if (activeTab === "browse") renderBrowse();
  else renderReview();
}

// ---------- Practice ----------

function flushCurrentAnswer() {
  if (!currentUser) return;
  const item = filteredItems[currentIndex];
  if (!item) return;
  const saved = (answers[item.id]?.text || "").trim();
  const current = pendingText.trim();
  if (current && current !== saved) {
    saveAnswer(currentUser.uid, item.id, pendingText, {
      region: item.region,
      kind: item.kind,
      topicTitle: item.topicTitle,
      prompt: item.prompt,
    });
  }
}

function refreshProgress() {
  const total = filteredItems.length;
  const answeredCount = filteredItems.filter((it) => (answers[it.id]?.text || "").trim()).length;
  progressText.textContent = total ? `此篩選範圍：已作答 ${answeredCount} / ${total} 題` : "沒有符合篩選條件的題目";
}

function renderPractice() {
  refreshProgress();
  const total = filteredItems.length;

  if (!total) {
    practiceCard.innerHTML = "";
    posText.textContent = "";
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    return;
  }

  const item = filteredItems[currentIndex];
  posText.textContent = `第 ${currentIndex + 1} 題，共 ${total} 題`;
  prevBtn.disabled = currentIndex === 0;
  nextBtn.disabled = currentIndex === total - 1;

  const savedText = answers[item.id]?.text || "";
  pendingText = savedText;

  practiceCard.innerHTML = "";

  const badges = document.createElement("div");
  badges.className = "badges";
  badges.innerHTML = `
    <span class="badge region">${regionShort(item.region)}</span>
    <span class="badge ${item.kind}">${KIND_LABEL[item.kind]}</span>
    <span class="badge region">${item.topicTitle}</span>
  `;
  practiceCard.appendChild(badges);

  if (item.context) {
    const ctx = document.createElement("div");
    ctx.className = "context";
    ctx.textContent = `相關主題：${item.context}`;
    practiceCard.appendChild(ctx);
  }

  const prompt = document.createElement("div");
  prompt.className = "prompt";
  prompt.textContent = item.prompt;
  practiceCard.appendChild(prompt);

  if (item.points) {
    const ul = document.createElement("ul");
    ul.className = "points";
    for (const p of item.points) {
      const li = document.createElement("li");
      li.textContent = p;
      ul.appendChild(li);
    }
    practiceCard.appendChild(ul);
  }

  const textarea = document.createElement("textarea");
  textarea.placeholder = "在這裡寫下你的回答…";
  textarea.value = savedText;
  textarea.addEventListener("input", () => {
    pendingText = textarea.value;
    saveStatus.textContent = "尚未儲存";
  });
  practiceCard.appendChild(textarea);

  const actions = document.createElement("div");
  actions.className = "card-actions";
  const saveBtn = document.createElement("button");
  saveBtn.className = "save-btn";
  saveBtn.textContent = "儲存答案";
  const saveStatus = document.createElement("span");
  saveStatus.className = "save-status";
  saveStatus.textContent = savedText ? "已儲存" : "尚未作答";
  saveBtn.addEventListener("click", () => {
    pendingText = textarea.value;
    saveAnswer(currentUser.uid, item.id, pendingText, {
      region: item.region,
      kind: item.kind,
      topicTitle: item.topicTitle,
      prompt: item.prompt,
    })
      .then(() => {
        saveStatus.textContent = "已儲存 " + new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" });
      })
      .catch((err) => {
        saveStatus.textContent = "儲存失敗：" + err.message;
      });
  });
  actions.appendChild(saveBtn);
  actions.appendChild(saveStatus);
  practiceCard.appendChild(actions);
}

prevBtn.addEventListener("click", () => {
  flushCurrentAnswer();
  if (currentIndex > 0) currentIndex--;
  renderPractice();
});
nextBtn.addEventListener("click", () => {
  flushCurrentAnswer();
  if (currentIndex < filteredItems.length - 1) currentIndex++;
  renderPractice();
});

// ---------- Review ----------

function renderReview() {
  const region = regionFilter.value;
  const kind = kindFilter.value;
  const topicId = topicFilter.value;
  const q = searchBox.value.trim().toLowerCase();

  const items = allItems.filter((it) => {
    if (region !== "all" && it.region !== region) return false;
    if (kind !== "all" && it.kind !== kind) return false;
    if (topicId !== "all" && it.topicId !== topicId) return false;
    const answerText = (answers[it.id]?.text || "").trim();
    if (!answerText) return false;
    if (q) {
      const hay = (it.prompt + " " + it.topicTitle + " " + answerText).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  reviewGrid.innerHTML = "";
  reviewEmpty.classList.toggle("hidden", items.length > 0);

  for (const it of items) {
    const card = document.createElement("div");
    card.className = "review-card";
    const answerText = answers[it.id]?.text || "";
    card.innerHTML = `
      <div class="badges">
        <span class="badge region">${regionShort(it.region)}</span>
        <span class="badge ${it.kind}">${KIND_LABEL[it.kind]}</span>
        <span class="badge region">${it.topicTitle}</span>
      </div>
      <div class="prompt"></div>
      <div class="answer"></div>
    `;
    card.querySelector(".prompt").textContent = it.prompt;
    card.querySelector(".answer").textContent = answerText;
    card.addEventListener("click", () => jumpToItem(it.id));
    reviewGrid.appendChild(card);
  }
}

function jumpToItem(id) {
  regionFilter.value = "all";
  kindFilter.value = "all";
  populateTopicFilter();
  topicFilter.value = "all";
  recomputeFiltered();
  const idx = filteredItems.findIndex((it) => it.id === id);
  if (idx >= 0) currentIndex = idx;
  switchToPracticeTab();
  renderPractice();
}

// ---------- Browse ----------

function topicProgress(topic) {
  const total = topic.type === "part1" ? topic.questions.length : 1 + topic.p3_questions.length;
  const idsForTopic = allItems.filter((it) => it.topicId === topic.id).map((it) => it.id);
  const answered = idsForTopic.filter((id) => (answers[id]?.text || "").trim()).length;
  return { answered, total };
}

function renderBrowseList(container, topics) {
  container.innerHTML = "";
  for (const t of topics) {
    const { answered, total } = topicProgress(t);
    const row = document.createElement("div");
    row.className = "browse-item";
    row.innerHTML = `
      <div class="browse-item-main">
        <span class="badge region">${regionShort(t.region)}</span>
        <span class="browse-item-title"></span>
      </div>
      <span class="browse-item-progress">${answered} / ${total} 已答</span>
    `;
    row.querySelector(".browse-item-title").textContent = t.title;
    row.addEventListener("click", () => jumpToTopic(t));
    container.appendChild(row);
  }
}

function renderBrowse() {
  const region = regionFilter.value;
  const relevant = allData.topics.filter((t) => region === "all" || t.region === region);
  renderBrowseList(browsePart1List, relevant.filter((t) => t.type === "part1"));
  renderBrowseList(browsePart23List, relevant.filter((t) => t.type === "part23"));
}

function jumpToTopic(topic) {
  regionFilter.value = topic.region;
  kindFilter.value = "all";
  populateTopicFilter();
  topicFilter.value = topic.id;
  recomputeFiltered();
  currentIndex = 0;
  switchToPracticeTab();
  renderPractice();
}

function switchToPracticeTab() {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === "practice"));
  activeTab = "practice";
  practiceView.classList.remove("hidden");
  reviewView.classList.add("hidden");
  browseView.classList.add("hidden");
  kindFilter.classList.remove("hidden");
  topicFilter.classList.remove("hidden");
  searchBox.classList.add("hidden");
}
