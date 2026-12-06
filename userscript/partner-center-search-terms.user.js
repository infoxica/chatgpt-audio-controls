// ==UserScript==
// @name         Partner Center Search Terms Helper — ChatGPT Audio Controls
// @namespace    https://infoxica.com/chatgpt-audio-controls/
// @version      1.6.8
// @description  Slowly updates localized Edge Add-ons search terms and resumes the batch after Partner Center reloads.
// @match        https://partner.microsoft.com/*/dashboard/microsoftedge/71ac656c-8949-434b-be83-9d205e33c8d7/listings*
// @run-at       document-idle
// @grant        none
// @sandbox      raw
// ==/UserScript==

(function () {
  'use strict';
  const PARTNER_CENTER_PRODUCT_ID = '71ac656c-8949-434b-be83-9d205e33c8d7';
  if (!location.pathname.toLowerCase().includes(`/microsoftedge/${PARTNER_CENTER_PRODUCT_ID}/listings`)) return;

  const VERSION = '1.6.8';
  const INPUT_TIMING = { character: 110, focus: 200, settle: 500, enabledStable: 300, betweenTerms: 300 };

  const BASE_TERMS = [
    'ChatGPT Read Aloud',
    'audio controls',
    'playback speed',
    'audio player',
    'seek audio',
    'download audio',
    'pause audio',
  ];

  // Phrases describe the extension's actual product and user intents. They are
  // localized where a reviewed translation is available; English remains the
  // safe fallback for a Partner Center locale not recognized by this helper.
  const TERMS = {
    en: BASE_TERMS,
    am: ['ChatGPT ድምፅ አንብብ', 'የድምፅ መቆጣጠሪያ', 'የድምፅ ፍጥነት', 'የድምፅ ማጫወቻ', 'ድምፅ ፈልግ', 'ድምፅ አውርድ', 'ድምፅ አቁም'],
    ar: ['ChatGPT قراءة صوتية', 'عناصر التحكم بالصوت', 'سرعة التشغيل', 'مشغل صوت', 'تقديم الصوت', 'تنزيل الصوت', 'إيقاف الصوت'],
    bg: ['ChatGPT четене на глас', 'аудио контроли', 'скорост на звука', 'аудио плейър', 'търсене в аудио', 'изтегляне на аудио', 'пауза на аудио'],
    bn: ['ChatGPT পড়ে শোনানো', 'অডিও নিয়ন্ত্রণ', 'প্লেব্যাকের গতি', 'অডিও প্লেয়ার', 'অডিও খোঁজা', 'অডিও ডাউনলোড', 'অডিও বিরতি'],
    ca: ['ChatGPT lectura en veu alta', 'controls d’àudio', 'velocitat de reproducció', 'reproductor d’àudio', 'cercar àudio', 'baixar àudio', 'pausar àudio'],
    cs: ['ChatGPT předčítání', 'ovládání audia', 'rychlost přehrávání', 'audio přehrávač', 'posun v audiu', 'stažení audia', 'pozastavení audia'],
    da: ['ChatGPT oplæsning', 'lydkontrol', 'afspilningshastighed', 'lydafspiller', 'søg i lyd', 'download lyd', 'pause lyd'],
    de: ['ChatGPT Vorlesen', 'Audiosteuerung', 'Wiedergabegeschwindigkeit', 'Audioplayer', 'Audio durchsuchen', 'Audio herunterladen', 'Audio pausieren'],
    el: ['ChatGPT εκφώνηση', 'χειρισμός ήχου', 'ταχύτητα αναπαραγωγής', 'αναπαραγωγή ήχου', 'αναζήτηση ήχου', 'λήψη ήχου', 'παύση ήχου'],
    es: ['ChatGPT leer en voz alta', 'controles de audio', 'velocidad de reproducción', 'reproductor de audio', 'buscar en audio', 'descargar audio', 'pausar audio'],
    'es-419': ['ChatGPT leer en voz alta', 'controles de audio', 'velocidad de reproducción', 'reproductor de audio', 'buscar en audio', 'descargar audio', 'pausar audio'],
    et: ['ChatGPT ettelugemine', 'heli juhtnupud', 'taasesituse kiirus', 'helipleier', 'helis otsimine', 'heli allalaadimine', 'heli peatamine'],
    fa: ['ChatGPT خواندن با صدا', 'کنترل‌های صوتی', 'سرعت پخش', 'پخش‌کننده صوتی', 'جستجو در صدا', 'دانلود صدا', 'توقف صدا'],
    fi: ['ChatGPT ääneenluku', 'äänen ohjaimet', 'toistonopeus', 'äänisoitin', 'hae äänestä', 'lataa ääni', 'keskeytä ääni'],
    fil: ['ChatGPT basahin nang malakas', 'kontrol ng audio', 'bilis ng playback', 'audio player', 'hanapin sa audio', 'i-download ang audio', 'i-pause ang audio'],
    fr: ['ChatGPT lecture à voix haute', 'commandes audio', 'vitesse de lecture', 'lecteur audio', 'chercher dans audio', 'télécharger audio', 'mettre audio en pause'],
    gu: ['ChatGPT મોટેથી વાંચો', 'ઑડિયો નિયંત્રણ', 'પ્લેબેક ઝડપ', 'ઑડિયો પ્લેયર', 'ઑડિયોમાં શોધો', 'ઑડિયો ડાઉનલોડ', 'ઑડિયો થોભાવો'],
    he: ['ChatGPT הקראה קולית', 'בקרת שמע', 'מהירות השמעה', 'נגן שמע', 'חיפוש באודיו', 'הורדת אודיו', 'השהיית שמע'],
    hi: ['ChatGPT पढ़कर सुनाएँ', 'ऑडियो कंट्रोल', 'प्लेबैक गति', 'ऑडियो प्लेयर', 'ऑडियो खोजें', 'ऑडियो डाउनलोड', 'ऑडियो रोकें'],
    hr: ['ChatGPT čitanje naglas', 'kontrole zvuka', 'brzina reprodukcije', 'audioplayer', 'traži u zvuku', 'preuzmi zvuk', 'pauziraj zvuk'],
    hu: ['ChatGPT felolvasás', 'hangvezérlők', 'lejátszási sebesség', 'audiolejátszó', 'keresés a hangban', 'hang letöltése', 'hang szüneteltetése'],
    id: ['ChatGPT bacakan', 'kontrol audio', 'kecepatan pemutaran', 'pemutar audio', 'cari audio', 'unduh audio', 'jeda audio'],
    it: ['ChatGPT lettura ad alta voce', 'controlli audio', 'velocità di riproduzione', 'lettore audio', 'cerca nell’audio', 'scarica audio', 'metti in pausa'],
    ja: ['ChatGPT 読み上げ', '音声コントロール', '再生速度', '音声プレーヤー', '音声シーク', '音声ダウンロード', '音声一時停止'],
    kn: ['ChatGPT ಗಟ್ಟಿಯಾಗಿ ಓದು', 'ಆಡಿಯೊ ನಿಯಂತ್ರಣ', 'ಪ್ಲೇಬ್ಯಾಕ್ ವೇಗ', 'ಆಡಿಯೊ ಪ್ಲೇಯರ್', 'ಆಡಿಯೊ ಹುಡುಕು', 'ಆಡಿಯೊ ಡೌನ್‌ಲೋಡ್', 'ಆಡಿಯೊ ವಿರಾಮ'],
    ko: ['ChatGPT 읽어주기', '오디오 컨트롤', '재생 속도', '오디오 플레이어', '오디오 탐색', '오디오 다운로드', '오디오 일시 정지'],
    lt: ['ChatGPT skaitymas balsu', 'garso valdikliai', 'atkūrimo greitis', 'garso grotuvas', 'garso paieška', 'atsisiųsti garsą', 'pristabdyti garsą'],
    lv: ['ChatGPT teksta lasīšana', 'audio vadīklas', 'atskaņošanas ātrums', 'audio atskaņotājs', 'meklēt audio', 'lejupielādēt audio', 'pauzēt audio'],
    ml: ['ChatGPT ഉറക്കെ വായിക്കുക', 'ഓഡിയോ നിയന്ത്രണം', 'പ്ലേബാക്ക് വേഗം', 'ഓഡിയോ പ്ലെയർ', 'ഓഡിയോ തിരയുക', 'ഓഡിയോ ഡൗൺലോഡ്', 'ഓഡിയോ താൽക്കാലികമായി നിർത്തുക'],
    mr: ['ChatGPT मोठ्याने वाचा', 'ऑडिओ नियंत्रणे', 'प्लेबॅक वेग', 'ऑडिओ प्लेयर', 'ऑडिओ शोधा', 'ऑडिओ डाउनलोड', 'ऑडिओ थांबवा'],
    ms: ['ChatGPT bacaan kuat', 'kawalan audio', 'kelajuan main balik', 'pemain audio', 'cari audio', 'muat turun audio', 'jeda audio'],
    nb: ['ChatGPT høytlesing', 'lydkontroller', 'avspillingshastighet', 'lydspiller', 'søk i lyd', 'last ned lyd', 'sett lyd på pause'],
    nl: ['ChatGPT voorlezen', 'audiobediening', 'afspeelsnelheid', 'audiospeler', 'audio zoeken', 'audio downloaden', 'audio pauzeren'],
    pl: ['ChatGPT czytanie na głos', 'sterowanie dźwiękiem', 'szybkość odtwarzania', 'odtwarzacz audio', 'szukaj w audio', 'pobierz audio', 'wstrzymaj audio'],
    'pt-BR': ['ChatGPT leitura em voz alta', 'controles de áudio', 'velocidade de reprodução', 'reprodutor de áudio', 'buscar no áudio', 'baixar áudio', 'pausar áudio'],
    'pt-PT': ['ChatGPT leitura em voz alta', 'controlos de áudio', 'velocidade de reprodução', 'leitor de áudio', 'procurar no áudio', 'transferir áudio', 'pausar áudio'],
    ro: ['ChatGPT citire cu voce', 'controale audio', 'viteză de redare', 'player audio', 'caută în audio', 'descarcă audio', 'oprește audio'],
    ru: ['ChatGPT чтение вслух', 'управление аудио', 'скорость воспроизведения', 'аудиоплеер', 'поиск по аудио', 'скачать аудио', 'пауза аудио'],
    sk: ['ChatGPT čítanie nahlas', 'ovládanie audia', 'rýchlosť prehrávania', 'audio prehrávač', 'posun v audiu', 'stiahnuť audio', 'pozastaviť audio'],
    sl: ['ChatGPT branje na glas', 'upravljanje zvoka', 'hitrost predvajanja', 'zvočni predvajalnik', 'iskanje zvoka', 'prenos zvoka', 'premor zvoka'],
    sr: ['ChatGPT čitanje naglas', 'kontrole zvuka', 'brzina reprodukcije', 'audio plejer', 'pretraga zvuka', 'preuzmi audio', 'pauziraj audio'],
    sv: ['ChatGPT uppläsning', 'ljudkontroller', 'uppspelningshastighet', 'ljudspelare', 'sök i ljud', 'ladda ned ljud', 'pausa ljud'],
    sw: ['ChatGPT soma kwa sauti', 'vidhibiti sauti', 'kasi ya uchezaji', 'kicheza sauti', 'tafuta sauti', 'pakua sauti', 'sitisha sauti'],
    ta: ['ChatGPT உரக்கப் படிக்க', 'ஒலி கட்டுப்பாடு', 'இயக்க வேகம்', 'ஒலி இயக்கி', 'ஒலியில் தேடு', 'ஒலியைப் பதிவிறக்கு', 'ஒலியை நிறுத்து'],
    te: ['ChatGPT బిగ్గరగా చదవండి', 'ఆడియో నియంత్రణ', 'ప్లేబ్యాక్ వేగం', 'ఆడియో ప్లేయర్', 'ఆడియోలో వెతుకు', 'ఆడియో డౌన్‌లోడ్', 'ఆడియో ఆపు'],
    th: ['ChatGPT อ่านออกเสียง', 'ควบคุมเสียง', 'ความเร็วเสียง', 'เครื่องเล่นเสียง', 'ค้นหาเสียง', 'ดาวน์โหลดเสียง', 'หยุดเสียง'],
    tr: ['ChatGPT sesli okuma', 'ses kontrolleri', 'oynatma hızı', 'ses oynatıcı', 'seste ara', 'ses indir', 'sesi duraklat'],
    uk: ['ChatGPT читання вголос', 'керування аудіо', 'швидкість відтворення', 'аудіопрогравач', 'пошук в аудіо', 'завантажити аудіо', 'пауза аудіо'],
    vi: ['ChatGPT đọc thành tiếng', 'điều khiển âm thanh', 'tốc độ phát', 'trình phát âm thanh', 'tua âm thanh', 'tải âm thanh', 'tạm dừng âm thanh'],
    'zh-CN': ['ChatGPT 朗读', '音频控制', '播放速度', '音频播放器', '音频搜索', '下载音频', '暂停音频'],
    'zh-TW': ['ChatGPT 朗讀', '音訊控制', '播放速度', '音訊播放器', '音訊搜尋', '下載音訊', '暫停音訊'],
  };

  const LANGUAGE_NAMES = {
    am: ['amharic'], ar: ['arabic'], bg: ['bulgarian'], bn: ['bengali', 'bangla'], ca: ['catalan'],
    cs: ['czech'], da: ['danish'], de: ['german'], el: ['greek'], en: ['english'],
    es: ['spanish'], 'es-419': ['spanish (latin america)', 'spanish (latin-america)'],
    et: ['estonian'], fa: ['persian', 'farsi'], fi: ['finnish'], fil: ['filipino'],
    fr: ['french'], gu: ['gujarati'], he: ['hebrew'], hi: ['hindi'], hr: ['croatian'],
    hu: ['hungarian'], id: ['indonesian'], it: ['italian'], ja: ['japanese'], kn: ['kannada'],
    ko: ['korean'], lt: ['lithuanian'], lv: ['latvian'], ml: ['malayalam'], mr: ['marathi'],
    ms: ['malay'], nb: ['norwegian', 'norwegian bokmål', 'norwegian bokmal'], nl: ['dutch'],
    pl: ['polish'], 'pt-BR': ['portuguese (brazil)', 'portuguese (brazilian)'],
    'pt-PT': ['portuguese (portugal)'], ro: ['romanian'], ru: ['russian'], sk: ['slovak'],
    sl: ['slovenian'], sr: ['serbian'], sv: ['swedish'], sw: ['swahili'], ta: ['tamil'],
    te: ['telugu'], th: ['thai'], tr: ['turkish'], uk: ['ukrainian'], vi: ['vietnamese'],
    'zh-CN': ['chinese (simplified)', 'chinese (china)'],
    'zh-TW': ['chinese (traditional)', 'chinese (taiwan)'],
  };

  const normalize = value => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const visible = element => !!element && element.getClientRects().length > 0;
  const RUN_KEY = 'chatgpt-edge-search-terms-batch-v1';
  let batchRunning = false;

  function languageCode(label) {
    const normalized = normalize(label);
    return Object.entries(LANGUAGE_NAMES).find(([, names]) => names.some(name => normalized === name || normalized.startsWith(`${name} `)))?.[0] || null;
  }

  function detailsHeading() {
    return [...document.querySelectorAll('h1,h2,h3,[role="heading"]')]
      .map(element => element.textContent.trim())
      .find(text => /^details for\s+/i.test(text)) || '';
  }

  function getTableRows() {
    const table = document.querySelector('#extensionListTable');
    if (!table) return [];
    return [...table.querySelectorAll('tr')].map(row => ({
      row,
      label: row.querySelector('td')?.textContent.trim() || '',
      edit: row.querySelector('button#edit-button'),
    })).filter(item => item.label && item.edit && languageCode(item.label));
  }

  function termInput() {
    // Committed terms retain hidden Angular inputs. Only this input is the editor.
    const form = document.querySelector('form.listings-search-terms');
    const input = form?.querySelector('input.search-term-input#last-search-item');
    return input && visible(input) ? input : null;
  }

  function termDeleteButtons() {
    return [...document.querySelectorAll('form.listings-search-terms .search-terms [aria-label^="Delete Search term"]')];
  }

  function committedTerms() {
    return [...document.querySelectorAll('form.listings-search-terms .search-terms .keyword-value')]
      .map(element => element.textContent.trim());
  }

  function addTermButton() {
    const container = termInput()?.parentElement?.parentElement;
    return container ? [...container.querySelectorAll('button')].find(button => normalize(button.textContent) === 'add term') : null;
  }

  function setFieldValue(field, value) {
    if (!field.isConnected) throw new Error('The search input was replaced while loading. Resume this language.');
    field.focus({ preventScroll: true });
    field.click();
    // Same native setter + bubbling input event verified in Partner Center's console.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Could not update a search term field.');
    setter.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function enterTerm(value, language) {
    // Angular can replace/reset an input during navigation or a focus update.
    // Retry the verified console operation on the current node after it settles.
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const field = termInput();
      if (!field) throw new Error(`Search input disappeared for ${language}.`);
      field.focus({ preventScroll: true });
      await sleep(INPUT_TIMING.focus);
      // Keep the proven native setter/input event, but enter visible characters
      // at a readable pace. Graphemes keep combining marks together.
      setFieldValue(termInput(), '');
      let typed = '';
      const characters = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value)].map(part => part.segment);
      for (const character of characters) {
        typed += character;
        const current = termInput();
        if (!current) throw new Error(`Search input disappeared while typing for ${language}.`);
        setFieldValue(current, typed);
        await sleep(INPUT_TIMING.character);
      }
      await sleep(INPUT_TIMING.settle);
      const deadline = Date.now() + 5000;
      let enabledSince = 0;
      while (Date.now() < deadline) {
        const current = termInput();
        const button = addTermButton();
        if (current?.value === value && button && !button.disabled) {
          if (!enabledSince) enabledSince = Date.now();
          if (Date.now() - enabledSince >= INPUT_TIMING.enabledStable) return;
        } else {
          enabledSince = 0;
        }
        if (current?.value !== value) break;
        await sleep(100);
      }
      await sleep(200);
    }
    throw new Error(`v${VERSION}: Angular did not retain or accept the term for ${language} after 3 attempts. Input=${JSON.stringify(termInput()?.value)}; Add Term disabled=${addTermButton()?.disabled}.`);
  }

  async function waitFor(predicate, description, timeout = 12000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (predicate()) return;
      await sleep(100);
    }
    throw new Error(`Timed out waiting for ${description}.`);
  }

  function validateTerms(language) {
    const terms = TERMS[language];
    if (!terms) throw new Error(`No localized keyword set is configured for ${language}. Stopped to avoid using the wrong language.`);
    const words = terms.join(' ').trim().split(/\s+/u).filter(Boolean).length;
    if (terms.length !== 7 || words > 21 || terms.some(term => term.length > 30)) {
      throw new Error(`Keyword data for ${language} does not fit Partner Center's limits.`);
    }
    return terms;
  }

  async function replaceTerms(language) {
    const terms = validateTerms(language);
    await scrollPage('bottom');
    await waitFor(() => termInput() && visible(termInput()), `the Search terms field for ${language}`, 30000);
    const existing = committedTerms();
    if (existing.length === terms.length && existing.every((term, i) => term === terms[i]) && !termInput().value.trim()) return false;
    await focusControl(termInput());

    // Delete existing chips one at a time so the live form model stays in sync.
    while (termDeleteButtons().length) {
      const before = committedTerms().length;
      const remove = termDeleteButtons()[0];
      await focusControl(remove);
      remove.click();
      await waitFor(() => committedTerms().length === before - 1, `removing old terms for ${language}`);
      await sleep(50);
    }
    if (committedTerms().length) throw new Error('Existing term chips could not be removed. Draft was not saved.');

    for (const term of terms) {
      const input = termInput();
      const button = addTermButton();
      if (!input || !button) throw new Error(`Search term controls are missing for ${language}.`);
      const before = committedTerms().length;
      await focusControl(input);
      const progress = document.querySelector('#chatgpt-search-terms-helper .chatgpt-status');
      if (progress) progress.textContent = `Typing term ${before + 1}/7 for ${language}: ${term}`;
      await enterTerm(term, language);
      addTermButton().click(); // Commit every term, including term seven.
      await waitFor(() => {
        const chips = committedTerms();
        const nextInput = termInput();
        return chips.length === before + 1 && chips[before] === term &&
          (nextInput ? nextInput.value === '' : chips.length === 7);
      }, `committing term ${before + 1} of 7 for ${language}`);
      await sleep(INPUT_TIMING.betweenTerms);
    }

    const committed = committedTerms();
    if (committed.length !== terms.length || committed.some((term, index) => term !== terms[index]) || termInput()?.value.trim()) {
      throw new Error(`Partner Center did not show exactly seven committed terms for ${language}.`);
    }
    return true;
  }

  function saveButton() {
    return [...document.querySelectorAll('button,[role="button"],v6_he-button')].find(button =>
      [button.textContent, button.getAttribute('aria-label'), button.title].some(name => normalize(name || '') === 'save draft') && visible(button));
  }

  async function scrollPage(direction) {
    // Partner Center can scroll an inner content pane instead of the window.
    const bottom = direction === 'bottom';
    for (const element of document.querySelectorAll('body *')) {
      if (element.closest('#chatgpt-search-terms-helper')) continue;
      if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
        element.scrollTo({ top: bottom ? element.scrollHeight : 0, behavior: 'instant' });
      }
    }
    window.scrollTo({ top: bottom ? document.documentElement.scrollHeight : 0, behavior: 'instant' });
    await sleep(50);
  }

  async function focusControl(element) {
    if (!element) throw new Error('The next form control has not loaded.');
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    await sleep(50);
    element.focus({ preventScroll: true });
    // Activates field focus/click handlers before changing its value.
    if (element.matches('input,textarea')) element.click();
    await sleep(50);
  }

  function storedRun() {
    try { return JSON.parse(sessionStorage.getItem(RUN_KEY) || 'null'); }
    catch { return null; }
  }

  function storeRun(run) {
    sessionStorage.setItem(RUN_KEY, JSON.stringify(run));
  }

  function saveConfirmationText() {
    const regions = [...document.querySelectorAll('[role="alert"],[role="status"],[aria-live],.ms-MessageBar,.ms-Toast')]
      .filter(element => !element.closest('#chatgpt-search-terms-helper'));
    return regions.map(element => normalize(element.innerText || element.textContent || '')).join(' ');
  }

  function saveFailureText() {
    const regions = [...document.querySelectorAll('[role="alert"],[aria-live],.ms-MessageBar')];
    return regions.map(element => normalize(element.innerText || element.textContent || '')).join(' ');
  }

  async function saveCurrentDraft(language, run, index) {
    await scrollPage('top');
    await waitFor(() => saveButton() && !saveButton().disabled, `Save draft to become ready for ${language}`, 30000);
    const button = saveButton();
    if (!button || button.disabled) throw new Error(`Save draft is unavailable for ${language}; stopped before continuing.`);
    run.phase = 'saving';
    run.currentIndex = index;
    storeRun(run);

    let navigatingAway = false;
    const handleUnload = () => {
      navigatingAway = true;
      const pending = storedRun();
      if (pending?.phase === 'saving' && pending.currentIndex === index) {
        pending.index = index + 1;
        pending.lastCompleted = language;
        pending.phase = 'running';
        storeRun(pending);
      }
    };
    window.addEventListener('beforeunload', handleUnload, { once: true });
    await focusControl(button);
    button.click();
    const started = Date.now();
    while (Date.now() - started < 45000) {
      if (navigatingAway) return 'navigating';
      if (!detailsHeading()) return 'saved';
      const failure = saveFailureText();
      if (/could not be saved|failed to save|error saving|save failed|fields require your attention/.test(failure)) {
        throw new Error(`Partner Center reported a save error for ${language}: ${failure.slice(0, 180)}`);
      }
      const confirmation = saveConfirmationText();
      if (/draft saved|changes saved|saved successfully|successfully saved/.test(confirmation)) {
        window.removeEventListener('beforeunload', handleUnload);
        return 'saved';
      }
      await sleep(300);
    }
    window.removeEventListener('beforeunload', handleUnload);
    throw new Error(`No save confirmation arrived for ${language} within 45 seconds. Stopped here; check this draft before resuming.`);
  }

  async function closeDetails() {
    if (!detailsHeading()) return;
    await scrollPage('top');
    const close = [...document.querySelectorAll('button,[role="button"],v6_he-button')].find(button => {
      const accessibleName = `${button.textContent || ''} ${button.getAttribute('aria-label') || ''} ${button.title || ''} ${button.id || ''}`;
      return /\bclose\b/i.test(accessibleName) && visible(button);
    });
    if (!close) throw new Error('Saved listing details stayed open and the Close button was not found.');
    await focusControl(close);
    close.click();
    await waitFor(() => !detailsHeading() && getTableRows().length > 0, 'returning to the populated language list', 45000);
  }

  async function updateAllListings(status, run) {
    if (batchRunning) return;
    batchRunning = true;
    try {
      if (detailsHeading()) await closeDetails();
      await waitFor(() => !!document.querySelector('#extensionListTable') && getTableRows().length > 0, 'the Store Listings language table');

      while (run.index < run.labels.length) {
        const index = run.index;
        const languageLabel = run.labels[index];
        const language = languageCode(languageLabel);
        run.currentIndex = index;
        run.phase = 'editing';
        storeRun(run);
        status.textContent = `Opening ${languageLabel} (${index + 1}/${run.labels.length})…`;
        status.dataset.kind = '';

        await waitFor(() => getTableRows().some(item => item.label === languageLabel && item.edit.isConnected),
          `the ${languageLabel} row to load`, 45000);
        const currentRow = getTableRows().find(item => item.label === languageLabel);
        await focusControl(currentRow.edit);
        // Angular can replace rows during the scroll/focus delay.
        const readyRow = getTableRows().find(item => item.label === languageLabel);
        if (!readyRow?.edit.isConnected) throw new Error(`The ${languageLabel} row changed while loading. Resume to retry.`);
        readyRow.edit.click();
        await waitFor(() => normalize(detailsHeading()) === normalize(`Details for ${languageLabel}`) && termInput()?.isConnected,
          `opening ${languageLabel}; expected its heading and Search terms input`, 45000);

        const changed = await replaceTerms(language);
        if (changed) {
          status.textContent = `Saving ${languageLabel} (${index + 1}/${run.labels.length})…`;
          const outcome = await saveCurrentDraft(languageLabel, run, index);
          if (outcome === 'navigating') return; // The next page load resumes from the stored checkpoint.
        }
        run.index = index + 1;
        run.lastCompleted = languageLabel;
        run.phase = 'running';
        storeRun(run);
        await closeDetails();
        status.textContent = `${changed ? 'Saved' : 'Already matches:'} ${languageLabel} (${index + 1}/${run.labels.length}).`;
        status.dataset.kind = 'success';
      }

      status.textContent = `Complete: updated and saved all ${run.labels.length} language drafts.`;
      status.dataset.kind = 'success';
      sessionStorage.removeItem(RUN_KEY);
    } finally {
      batchRunning = false;
    }
  }

  function addHelper() {
    const run = storedRun();
    const canResumeFromDetails = run?.status === 'running' && !!detailsHeading();
    if (document.getElementById('chatgpt-search-terms-helper') || (!getTableRows().length && !canResumeFromDetails)) return;
    const resume = run?.status === 'running' || run?.status === 'paused';
    const panel = document.createElement('section');
    panel.id = 'chatgpt-search-terms-helper';
    panel.innerHTML = `
      <div class="chatgpt-title">ChatGPT Audio Controls · Store listings</div>
      <small style="font-size:11px;color:#777">v${VERSION}</small>
      <div class="chatgpt-copy">Updates each language in sequence and saves its draft. The batch resumes after Partner Center reloads.</div>
      <button type="button" class="chatgpt-fill">${resume ? 'Resume update' : 'Update all listings'}</button>
      <div class="chatgpt-status" role="status">${resume ? `Resuming at ${run.labels[run.index] || 'the next language'} (${Math.min(run.index + 1, run.labels.length)}/${run.labels.length})…` : 'Ready. Existing search terms will be replaced.'}</div>
    `;
    const style = document.createElement('style');
    style.textContent = `
      #chatgpt-search-terms-helper{position:fixed;z-index:2147483647;right:20px;bottom:20px;width:340px;padding:14px 16px;background:#fff;color:#202124;border:1px solid #888;border-radius:10px;box-shadow:0 4px 24px #0003;font:13px/1.4 Segoe UI,Arial,sans-serif}
      #chatgpt-search-terms-helper .chatgpt-title{font-size:15px;font-weight:700;margin-bottom:5px}
      #chatgpt-search-terms-helper .chatgpt-copy,#chatgpt-search-terms-helper .chatgpt-status{color:#555;margin:6px 0}
      #chatgpt-search-terms-helper .chatgpt-fill{width:100%;padding:9px;border:0;border-radius:6px;background:#075ea8;color:#fff;font-weight:600;cursor:pointer}
      #chatgpt-search-terms-helper .chatgpt-fill:disabled{opacity:.6;cursor:wait}
      #chatgpt-search-terms-helper .chatgpt-status[data-kind="success"]{color:#176b32}
      #chatgpt-search-terms-helper .chatgpt-status[data-kind="error"]{color:#b3261e}
    `;
    const button = panel.querySelector('.chatgpt-fill');
    const status = panel.querySelector('.chatgpt-status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        let activeRun = storedRun();
        if (activeRun?.status === 'paused') {
          activeRun.status = 'running';
          activeRun.phase = 'running';
          storeRun(activeRun);
        } else if (activeRun?.status !== 'running') {
          const rows = getTableRows();
          if (!rows.length) throw new Error('Open the Store Listings language table before running this update.');
          if (!window.confirm(`Replace search terms and save drafts for all ${rows.length} listed languages? Partner Center may reload after each save; the script will resume automatically.`)) return;
          activeRun = { status: 'running', phase: 'running', labels: rows.map(item => item.label), index: 0, currentIndex: null, lastCompleted: null };
          storeRun(activeRun);
        }
        status.textContent = `Starting at ${activeRun.labels[activeRun.index] || 'the next language'} (${activeRun.index + 1}/${activeRun.labels.length})…`;
        await updateAllListings(status, activeRun);
      } catch (error) {
        const activeRun = storedRun();
        if (activeRun) {
          if (Number.isInteger(activeRun.currentIndex) && activeRun.index > activeRun.currentIndex) {
            activeRun.index = activeRun.currentIndex;
          }
          activeRun.status = 'paused';
          activeRun.phase = 'paused';
          storeRun(activeRun);
          button.textContent = 'Resume update';
        }
        status.textContent = error instanceof Error ? error.message : String(error);
        status.dataset.kind = 'error';
      } finally {
        button.disabled = false;
      }
    });
    document.head.append(style);
    document.body.append(panel);
  }

  const observer = new MutationObserver(addHelper);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  addHelper();
  {
    const resumeWhenReady = () => {
      const pending = storedRun();
      if (pending?.status !== 'running' || batchRunning) return false;
      const panel = document.getElementById('chatgpt-search-terms-helper');
      if (!panel) return false;
      const button = panel.querySelector('.chatgpt-fill');
      const status = panel.querySelector('.chatgpt-status');
      if (!button || !status || batchRunning) return false;
      button.disabled = true;
      updateAllListings(status, pending).catch(error => {
        const activeRun = storedRun();
        if (activeRun) {
          if (Number.isInteger(activeRun.currentIndex) && activeRun.index > activeRun.currentIndex) {
            activeRun.index = activeRun.currentIndex;
          }
          activeRun.status = 'paused';
          activeRun.phase = 'paused';
          storeRun(activeRun);
          button.textContent = 'Resume update';
        }
        status.textContent = error instanceof Error ? error.message : String(error);
        status.dataset.kind = 'error';
      }).finally(() => { button.disabled = false; });
      return true;
    };
    // Angular may refresh this view without loading a new document. Keep the
    // continuation active for both SPA transitions and full document reloads.
    // batchRunning prevents concurrent workers; paused runs require Resume.
    setInterval(resumeWhenReady, 250);
    setTimeout(resumeWhenReady, 250);
  }
})();
