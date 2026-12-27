// Voice questions on the Ask page (Telugu, Hindi or English).
// Records the microphone, then Whisper turns the recording into text inside this browser.
// The speech model is downloaded once (internet needed), then kept by the browser.
(() => {
  const input = document.querySelector('#ci');
  if (!input) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ghost';
  btn.style.flex = '0 0 auto';
  btn.textContent = '🎤';
  btn.title = 'Speak your question';
  btn.setAttribute('aria-label', 'Speak your question');
  input.after(btn);

  const css = document.createElement('style');
  css.textContent = `
  #vbox{width:min(92vw,520px);border:0;border-radius:24px;padding:28px 24px;text-align:center;background:#fff;color:#12203a;box-shadow:0 20px 60px #0d1b3d55}
  #vbox::backdrop{background:#0d1b3dcc}
  #vtext::placeholder{white-space:pre-line}
  #vstat{overflow-wrap:anywhere;font-size:22px;font-weight:600;margin:0}
  #vtext{width:100%;height:110px;border:0;resize:none;background:none;color:inherit;font:inherit;font-size:20px;text-align:center;margin:10px 0}
  #vmic{width:88px;height:88px;border-radius:50%;border:0;background:#ea4335;color:#fff;font-size:36px;margin:8px auto 20px;display:block;cursor:pointer}
  #vbox.on #vmic{animation:vpulse 1.3s infinite}
  @keyframes vpulse{0%{box-shadow:0 0 0 0 #ea433588}100%{box-shadow:0 0 0 28px #ea433500}}
  @media (prefers-reduced-motion:reduce){#vbox.on #vmic{animation:none;box-shadow:0 0 0 12px #ea433533}}`;
  document.head.append(css);

  const box = document.createElement('dialog');
  box.id = 'vbox';
  box.setAttribute('aria-labelledby', 'vstat');
  // The words are shown in a textarea so the page translator leaves them exactly as spoken
  box.innerHTML = `<p id="vstat" aria-live="polite"></p>
    <textarea id="vtext" readonly aria-label="What you said"></textarea>
    <button type="button" id="vmic" autofocus>🎤</button>
    <button type="button" id="vcancel" class="btn ghost"></button>`;
  document.body.append(box);
  const $v = id => box.querySelector(id);

  const WORDS = {
    en: { wait: 'Starting the microphone…', listen: 'Listening…', hint: 'Speak, then tap the red button', work: 'Writing your words…', cancel: 'Cancel', stop: 'Stop recording', again: 'Try again',
      denied: 'Allow the microphone in your browser and in Windows settings, then try again.', nomic: 'The microphone could not be opened. Close other apps that use it, then try again.',
      silent: 'No sound is coming from this microphone. Check that it is not muted, or choose another one.', nowords: 'I could not make out any words. Please try again.' },
    te: { wait: 'మైక్ ప్రారంభమవుతోంది…', listen: 'వింటున్నాను…', hint: 'మాట్లాడి, ఎరుపు బటన్ నొక్కండి', work: 'మీ మాటలు రాస్తున్నాను…', cancel: 'రద్దు చేయండి', stop: 'రికార్డింగ్ ఆపు', again: 'మళ్లీ ప్రయత్నించండి' },
    hi: { wait: 'माइक शुरू हो रहा है…', listen: 'सुन रहा हूँ…', hint: 'बोलिए, फिर लाल बटन दबाएँ', work: 'आपके शब्द लिखे जा रहे हैं…', cancel: 'रद्द करें', stop: 'रिकॉर्डिंग रोकें', again: 'फिर कोशिश करें' }
  };
  const say = key => (WORDS[localStorage.mbl] || WORDS.en)[key] || WORDS.en[key];
  let job = null; // the recording in progress

  const status = (text, on) => {
    $v('#vstat').textContent = text;
    box.classList.toggle('on', on);
    $v('#vmic').setAttribute('aria-label', say(on ? 'stop' : 'again'));
  };
  const show = text => { $v('#vtext').value = text; };

  function release(j) {
    clearInterval(j.timer);
    j.stream?.getTracks().forEach(t => t.stop());
    j.ctx?.close().catch(() => {});
    $v('#vmic').style.transform = '';
  }
  function close() {
    const j = job;
    job = null;
    if (j) release(j);
    if (box.open) box.close();
  }

  // Whisper wants the sound as 16 kHz mono numbers
  async function toSamples(blob, ctx) {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
    const src = off.createBufferSource();
    src.buffer = audio;
    src.connect(off.destination);
    src.start();
    const samples = (await off.startRendering()).getChannelData(0);
    // Make a quiet recording louder so the words are easier to recognise
    const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    const gain = peak ? Math.min(10, 0.9 / peak) : 1;
    return samples.map(x => x * gain);
  }

  // Runs in the background so the page does not freeze
  const WORKER = `
    import { pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
    const models = {};
    const load = name => models[name] || (models[name] = pipeline('automatic-speech-recognition', name, { dtype: 'q8', device: 'wasm' })
      .then(async m => { await m(new Float32Array(16000), { language: 'english', task: 'transcribe' }); return m; }) // warm up
      .catch(err => { delete models[name]; throw err; }));
    let queue = Promise.resolve(); // one job at a time
    onmessage = ({ data }) => {
      queue = queue.then(async () => {
        try {
          const model = await load(data.model);
          if (!data.samples) return; // only getting the model ready
          const r = await model(data.samples, { language: data.language, task: 'transcribe' });
          postMessage({ id: data.id, text: r.text.trim() });
        } catch (err) { if (data.id) postMessage({ id: data.id, error: String(err.message || err) }); }
      });
    };`;
  let worker = null, lastId = 0;
  const start = () => worker || (worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })), { type: 'module' }));
  // whisper-tiny is faster but makes more mistakes; whisper-small is more accurate but much slower
  const modelName = () => 'Xenova/whisper-base';
  function transcribe(samples, j) {
    start();
    const language = { te: 'telugu', hi: 'hindi' }[localStorage.mbl] || 'english';
    const id = ++lastId;
    return new Promise((done, fail) => {
      const broken = why => { worker.terminate(); worker = null; fail(new Error('Voice to text failed: ' + why.slice(0, 160))); };
      worker.onerror = () => broken('could not load the speech engine. Check your internet connection.');
      worker.onmessage = ({ data }) => {
        if (data.id !== id) return; // answer for a cancelled recording
        if (data.error) return broken(data.error);
        done(data.text);
      };
      worker.postMessage({ id, samples, language, model: modelName() });
    });
  }

  async function finish(j, chunks) {
    if (job !== j) return;
    clearInterval(j.timer);
    j.stream.getTracks().forEach(t => t.stop());
    $v('#vmic').style.transform = '';
    try {
      if (j.peak < 0.01) throw new Error(say('silent'));
      status(say('work'), false);
      const samples = await toSamples(new Blob(chunks), j.ctx);
      if (job !== j) return;
      const text = await transcribe(samples, j);
      if (job !== j) return;
      if (!text) throw new Error(say('nowords'));
      input.value = text.slice(0, 1000);
      close();
      input.focus();
    } catch (e) {
      if (job !== j) return;
      job = null;
      release(j);
      status(e.message, false);
    }
  }

  async function listen() {
    const j = job = { peak: 0 };
    show('');
    $v('#vtext').placeholder = '';
    $v('#vcancel').textContent = say('cancel');
    status(say('wait'), false);
    start().postMessage({ model: modelName() }); // load while you speak
    try {
      j.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (job !== j) return release(j);
      j.ctx = new AudioContext();
      await j.ctx.resume();
      const meter = j.ctx.createAnalyser();
      j.ctx.createMediaStreamSource(j.stream).connect(meter);
      const data = new Float32Array(meter.fftSize), chunks = [];
      j.rec = new MediaRecorder(j.stream);
      j.rec.ondataavailable = e => chunks.push(e.data);
      j.rec.onstop = () => finish(j, chunks);
      j.rec.start();
      status(say('listen'), true);
      $v('#vtext').placeholder = say('hint');
      const began = Date.now();
      let spoke = false, loudAt = began;
      j.timer = setInterval(() => {
        meter.getFloatTimeDomainData(data);
        const level = Math.max(...data.map(Math.abs));
        j.peak = Math.max(j.peak, level);
        // The button grows with your voice, so you can see the microphone is hearing you
        $v('#vmic').style.transform = `scale(${1 + Math.min(level, 0.5) * 0.6})`;
        if (level > 0.05) { spoke = true; loudAt = Date.now(); }
        // Stop after 1.5 seconds of quiet once you have spoken, or after 20 seconds
        const done = (spoke && Date.now() - loudAt > 1500) || Date.now() - began > 20000;
        if (done && j.rec.state === 'recording') j.rec.stop();
      }, 100);
    } catch (e) {
      if (job !== j) return;
      job = null;
      release(j);
      status(say(e.name === 'NotAllowedError' ? 'denied' : 'nomic'), false);
    }
  }

  function cancel() { close(); input.focus(); }

  // Get the speech model ready as soon as the Ask page is opened
  const prepare = () => { if (location.hash === '#ask') start().postMessage({ model: modelName() }); };
  addEventListener('hashchange', prepare);
  document.addEventListener('change', e => { if (e.target.matches('select.lang')) setTimeout(prepare); });
  prepare();

  btn.onclick = () => {
    if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Open the app at http://localhost:3000 to use the microphone.', 1);
    box.showModal();
    listen();
  };
  $v('#vmic').onclick = () => {
    if (!job) return listen();
    if (job.rec?.state === 'recording') job.rec.stop();
  };
  $v('#vcancel').onclick = cancel;
  box.addEventListener('cancel', e => { e.preventDefault(); cancel(); }); // Esc key
  addEventListener('hashchange', close);
})();