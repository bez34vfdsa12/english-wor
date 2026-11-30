let currentQuestions = [];
let currentQuestionIndex = 0;
let lives = 3;
let score = 0;
let timerInterval;
let timeLeft = 600;
let activeCategoryKey = "";
let activeSubtopicKey = "";
let recordKey = "";
let currentAnswered = false;

const screens = {
    menu: document.getElementById('menu-screen'),
    submenu: document.getElementById('submenu-screen'),
    quiz: document.getElementById('quiz-screen'),
    result: document.getElementById('result-screen'),
    modal: document.getElementById('explanation-modal')
};

// ==============================
// ПЕРЕМИКАЧ ТЕМИ (DARK / LIGHT)
// ==============================
function applyTheme(theme) {
    const isLight = theme === 'light';
    document.body.classList.toggle('light-theme', isLight);
    const icon = isLight ? '🌙' : '☀️';
    document.getElementById('btn-theme-toggle').innerText = icon;
    document.getElementById('btn-theme-toggle-sub').innerText = icon;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isLight ? '#ffffff' : '#0b0b0b');
    localStorage.setItem('eng_trainer_theme', theme);
}

function toggleTheme() {
    const current = document.body.classList.contains('light-theme') ? 'light' : 'dark';
    applyTheme(current === 'light' ? 'dark' : 'light');
}

document.getElementById('btn-theme-toggle').onclick = toggleTheme;
document.getElementById('btn-theme-toggle-sub').onclick = toggleTheme;
applyTheme(localStorage.getItem('eng_trainer_theme') || 'dark');

// ==============================
// ОЗВУЧКА СЛІВ (WEB SPEECH API)
// ==============================
function getCleanEnglishText(qData, includeAnswer) {
    let text = qData.question;
    // Прибираємо українські підказки в дужках
    text = text.replace(/\([^)]*[а-яА-ЯіІїЇєЄґҐ][^)]*\)/g, '');
    // Якщо є пропуск _____
    if (text.includes('_____')) {
        if (includeAnswer) {
            text = text.replace(/_____/g, qData.correct);
        } else {
            text = text.replace(/_____/g, '');
        }
    }
    // Замінюємо слеш на паузу для природної вимови
    text = text.replace(/\s*\/\s*/g, ', ');
    // Прибираємо зайві дужки типу (+ adj)
    text = text.replace(/\(\+[^)]*\)/g, '');
    return text.replace(/\s+/g, ' ').trim();
}

function speakCurrentWord() {
    if (!('speechSynthesis' in window)) return;
    const qData = currentQuestions[currentQuestionIndex];
    if (!qData) return;

    const textToSpeak = getCleanEnglishText(qData, currentAnswered);
    if (!textToSpeak) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = 'en-US';
    utterance.rate = 0.92;

    // Підбираємо англійський голос, якщо доступний
    const voices = window.speechSynthesis.getVoices();
    const enVoice = voices.find(v => v.lang === 'en-US') || voices.find(v => v.lang.startsWith('en'));
    if (enVoice) utterance.voice = enVoice;

    window.speechSynthesis.speak(utterance);
}

document.getElementById('btn-speak').onclick = speakCurrentWord;
document.getElementById('question-box').onclick = speakCurrentWord;

// ==============================
// НАВІГАЦІЯ ТА РЕНДЕР МЕНЮ
// ==============================
function switchScreen(hideScreen, showScreen) {
    hideScreen.classList.remove('active');
    hideScreen.classList.add('hidden');
    showScreen.classList.remove('hidden');
    showScreen.classList.add('active');
}

function formatSubtopicTitle(title, count) {
    if (title.includes('(1 частина)')) {
        return title.replace('(1 частина)', `(${count}) (1 частина)`);
    }
    if (title.includes('(2 частина)')) {
        return title.replace('(2 частина)', `(${count}) (2 частина)`);
    }
    return `${title} (${count})`;
}

function renderMainMenu() {
    const grid = document.getElementById('main-grid');
    grid.innerHTML = '';
    for (let key in questionsDB) {
        let total = 0;
        for (let s in questionsDB[key].subtopics) {
            total += questionsDB[key].subtopics[s].questions.length;
        }
        grid.innerHTML += `
            <div class="category-card" onclick="openSubmenu('${key}')">
                <div class="card-top"><span class="icon">${questionsDB[key].icon}</span></div>
                <div class="card-bottom">${questionsDB[key].title}<br><span style="opacity:0.7;font-size:11px;">${total} слів</span></div>
            </div>
        `;
    }
}

window.openSubmenu = function(categoryKey) {
    activeCategoryKey = categoryKey;
    document.getElementById('submenu-title').innerText = questionsDB[categoryKey].title;

    const grid = document.getElementById('submenu-grid');
    grid.innerHTML = '';

    const subtopics = questionsDB[categoryKey].subtopics;
    for (let subKey in subtopics) {
        const count = subtopics[subKey].questions.length;
        const label = formatSubtopicTitle(subtopics[subKey].title, count);
        grid.innerHTML += `
            <div class="category-card" onclick="startQuiz('${subKey}', false)">
                <div class="card-top" style="padding: 16px 10px; font-size: 24px;">📘</div>
                <div class="card-bottom" style="font-size: 12px;">${label}</div>
            </div>
        `;
    }

    grid.innerHTML += `
        <div class="category-card" onclick="startQuiz('mix', true)" style="border-color: #ef6c00;">
            <div class="card-top" style="padding: 16px 10px; font-size: 24px;">🎲</div>
            <div class="card-bottom" style="font-size: 12px; background: #e65100; color: #fff;">Мікс усіх підтем</div>
        </div>
    `;

    switchScreen(screens.menu, screens.submenu);
};

document.getElementById('btn-back-main').onclick = () => switchScreen(screens.submenu, screens.menu);
document.getElementById('btn-back-submenu').onclick = () => {
    clearInterval(timerInterval);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    switchScreen(screens.quiz, screens.submenu);
};

// ==============================
// ЛОГІКА ВІКТОРИНИ
// ==============================
window.startQuiz = function(subKey, isMix) {
    activeSubtopicKey = subKey;
    recordKey = `eng_words_v2_record_${activeCategoryKey}_${subKey}`;
    currentQuestions = [];

    if (isMix) {
        const subtopics = questionsDB[activeCategoryKey].subtopics;
        for (let key in subtopics) {
            currentQuestions = currentQuestions.concat(subtopics[key].questions);
        }
    } else {
        currentQuestions = [...questionsDB[activeCategoryKey].subtopics[subKey].questions];
    }

    if (!currentQuestions.length) return;

    currentQuestions = shuffleArray(currentQuestions).slice(0, 20);

    lives = 3;
    score = 0;
    currentQuestionIndex = 0;
    timeLeft = 600;
    updateLivesUI();
    document.getElementById('record-score').innerText = localStorage.getItem(recordKey) || 0;

    switchScreen(screens.submenu, screens.quiz);
    startTimer();
    loadQuestion();
};

function loadQuestion() {
    currentAnswered = false;
    document.getElementById('action-panel').classList.add('hidden');
    document.getElementById('question-counter').innerText = `Питання ${currentQuestionIndex + 1} (${currentQuestions.length})`;

    const progressPercent = (currentQuestionIndex / currentQuestions.length) * 100;
    document.getElementById('progress-fill').style.width = `${progressPercent}%`;

    const qData = currentQuestions[currentQuestionIndex];
    document.getElementById('question-text').innerText = qData.question;

    let options = shuffleArray([qData.correct, ...qData.wrong]);
    const optionsContainer = document.getElementById('options-container');
    optionsContainer.innerHTML = '';
    const letters = ['А', 'Б', 'В', 'Г'];

    options.forEach((optText, index) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.dataset.text = optText;
        btn.innerHTML = `<span class="letter">${letters[index]}</span> ${optText}`;
        btn.onclick = () => handleAnswer(btn, optText === qData.correct, qData);
        optionsContainer.appendChild(btn);
    });
}

function handleAnswer(selectedBtn, isCorrect, qData) {
    currentAnswered = true;
    document.querySelectorAll('.option-btn').forEach(b => {
        b.disabled = true;
        if (!isCorrect && b.dataset.text === qData.correct) {
            b.classList.add('correct');
        }
    });
    document.getElementById('action-panel').classList.remove('hidden');

    if (isCorrect) {
        selectedBtn.classList.add('correct');
        document.getElementById('result-message').innerText = "Правильно!";
        document.getElementById('result-message').style.color = "#4caf50";
        document.getElementById('correct-answer-text').classList.add('hidden');
        score++;
    } else {
        selectedBtn.classList.add('wrong');
        document.getElementById('result-message').innerText = "На жаль, Ви помилились!";
        document.getElementById('result-message').style.color = "#e53935";
        document.getElementById('correct-answer-text').innerText = `Правильна відповідь:\n${qData.correct}`;
        document.getElementById('correct-answer-text').classList.remove('hidden');

        lives--;
        updateLivesUI();
        if (lives === 0) {
            setTimeout(endQuiz, 1500);
            return;
        }
    }

    document.getElementById('btn-explain').onclick = () => {
        document.getElementById('explanation-text').innerText = qData.explanation;
        screens.modal.classList.remove('hidden');
    };
}

document.getElementById('btn-next').onclick = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    currentQuestionIndex++;
    if (currentQuestionIndex < currentQuestions.length) loadQuestion();
    else endQuiz();
};

function startTimer() {
    clearInterval(timerInterval);
    document.getElementById('timer-display').innerText = "10:00";
    timerInterval = setInterval(() => {
        timeLeft--;
        let m = Math.floor(timeLeft / 60);
        let s = timeLeft % 60;
        document.getElementById('timer-display').innerText = `${m}:${s < 10 ? '0' : ''}${s}`;
        if (timeLeft <= 0) endQuiz();
    }, 1000);
}

function updateLivesUI() {
    document.querySelectorAll('#lives-container .star').forEach((star, i) => {
        star.className = i < lives ? 'star active' : 'star';
    });
}

function endQuiz() {
    clearInterval(timerInterval);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    document.getElementById('progress-fill').style.width = '100%';
    switchScreen(screens.quiz, screens.result);

    let timeSpent = 600 - Math.max(0, timeLeft);
    document.getElementById('current-score').innerText = score;
    document.getElementById('time-spent').innerText = `${Math.floor(timeSpent / 60)} хв. ${timeSpent % 60} с.`;

    let finalStars = "";
    for (let i = 0; i < 3; i++) finalStars += (i < lives) ? "★" : "☆";
    document.getElementById('result-stars').innerText = finalStars;

    let best = Number(localStorage.getItem(recordKey) || 0);
    if (score > best) {
        localStorage.setItem(recordKey, score);
        best = score;
    }
    document.getElementById('best-score').innerText = best;
}

screens.modal.addEventListener('click', (e) => {
    if (e.target === screens.modal) screens.modal.classList.add('hidden');
});

document.getElementById('btn-close-result').onclick = () => switchScreen(screens.result, screens.submenu);

function shuffleArray(array) {
    let arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

// Ініціалізація при старті
renderMainMenu();
