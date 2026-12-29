const Q = [];
function parseQuestion(x){let p=x.prompt,audio='',transcript='';if(x.skill==='Listening'){const marker='\nTranscript:',i=p.indexOf(marker);if(i>=0){const tail=p.slice(i+marker.length),start=tail.indexOf('"'),end=tail.lastIndexOf('"\n');if(start>=0&&end>start){audio=tail.slice(start+1,end);transcript=audio;p=tail.slice(end+2)}}}if(x.skill==='Speaking'){const i=p.indexOf('\nExaminer:');if(i>=0){const tail=p.slice(i+'\nExaminer:'.length),start=tail.indexOf('"'),end=tail.lastIndexOf('"');if(start>=0&&end>start)p=p.slice(0,i)+'\nExaminer: “'+tail.slice(start+1,end)+'”'+tail.slice(end+1)}}return{id:x.skill+':'+x.tier+':'+x.number,s:x.skill,t:x.tier,p,o:x.options,a:x.answer,audio,transcript,explanation:x.explanation,writingTask:x.writingTask,writingModel:x.writingModel,previousQuestion:x.previousQuestion?parseQuestion(x.previousQuestion):null}}
const questionLoads = new Map();
function loadQuestionSet(skill, tier) {
  const key = `${skill}:${tier}`;
  if (!questionLoads.has(key)) {
    const url = `question-sets/${skill.toLowerCase()}-${tier}.json?v=1`;
    const pending = fetch(url, {cache: 'no-cache'}).then(async response => {
      if (!response.ok) throw new Error('Question set unavailable');
      const rows = await response.json();
      if (rows.length !== 100 || rows.some(q => q.skill !== skill || q.tier !== tier)) {
        throw new Error('Invalid question set');
      }
      const questions = rows.map(parseQuestion);
      Q.push(...questions);
      return questions;
    }).catch(error => {
      questionLoads.delete(key);
      throw error;
    });
    questionLoads.set(key, pending);
  }
  return questionLoads.get(key);
}
function questionSetForId(id) {
  const match = /^(Listening|Reading|Writing|Speaking):([1-3]):(?:[1-9]|[1-9][0-9]|100)$/.exec(id);
  return match ? [match[1], Number(match[2])] : null;
}
let resumeStarted = false;
let quotePool = [];
let quoteFetchStarted = false;

async function loadQuotesIfNeeded() {
  if (quoteFetchStarted) return;
  quoteFetchStarted = true;
  try {
    const response = await fetch('quotes.json');
    if (!response.ok) return;
    const quotes = await response.json();
    if (!Array.isArray(quotes) || !quotes.every(quote => typeof quote === 'string' && quote.trim())) return;
    quotePool = quotes;
  } catch {
    // Leave the current quote in place. The next render can retry.
    return;
  } finally {
    quoteFetchStarted = false;
  }
  if (quotePool.length) updateDailyQuote();
}

function updateDailyQuote() {
  const element = document.querySelector('#daily-quote');
  if (!element) return;
  const today = todayKey();
  if (st.quoteDate === today && st.dailyQuote) {
    element.textContent = st.dailyQuote;
    return;
  }
  if (!quotePool.length) {
    void loadQuotesIfNeeded();
    return;
  }

  let used = Array.isArray(st.quoteUsed) ? st.quoteUsed.filter(index => index < quotePool.length) : [];
  if (used.length >= quotePool.length) used = [];
  const available = quotePool.map((_, index) => index).filter(index => !used.includes(index));
  const pick = available[Math.floor(Math.random() * available.length)];
  st.quoteUsed = [...used, pick];
  st.quoteDate = today;
  st.dailyQuote = quotePool[pick];
  save();
  element.textContent = st.dailyQuote;
}
const skills=[['Listening','◉','Sharpen your ear','listening'],['Reading','▤','Find the evidence','reading'],['Writing','✎','Make ideas clear','writing'],['Speaking','◌','Find your voice','speaking']];
const emptySkillTierProgress=()=>Object.fromEntries(skills.map(([name])=>[name,[0,0,0]]));function normalizeSkillTierProgress(state){const saved=state.correctBySkillTier||{};state.correctBySkillTier=emptySkillTierProgress();for(const [skill,counts] of Object.entries(saved))if(Array.isArray(counts)&&state.correctBySkillTier[skill])state.correctBySkillTier[skill]=[0,1,2].map(i=>Math.max(0,Number(counts[i])||0))}
const journey=[['Everyday foundations','Listening · Reading','◉'],['Clear messages','Writing · Speaking','✎'],['Review checkpoint','Mixed practice','↻'],['Practice milestone','Complete another lesson','✓'],['Real-world English','Travel · study · work','▤'],['Cambridge checkpoint','Timed mixed review','★']];
const achievements=[['🌱','First Spark','Complete 1 exercise'],['🧠','Brain Boot','Complete 10 exercises'],['📖','Page Turner','Complete 25 exercises'],['🎧','Ear Opener','Complete 50 exercises'],['✍️','Word Scribbler','Complete 100 exercises'],['🚀','English Wizard','Complete 250 exercises'],['🏆','Lesson Legend','Complete 350 exercises'],['🎯','Bullseye','Complete 1200 exercises']];
const D={dayKey:'',streak:0,streakDay:'',lastStreakAt:0,lessons:0,today:0,exercisesCompleted:0,correct:0,correctByTier:[0,0,0],correctBySkillTier:emptySkillTierProgress(),mistakes:[],practiceSession:null,profile:{name:'Alex Morgan',goal:'Reach B2',emoji:'🌱',dark:false}};const USERS_KEY='linguapath-users';const SESSION_KEY='linguapath-session';const users=()=>JSON.parse(localStorage.getItem(USERS_KEY)||'{}');let session=localStorage.getItem(SESSION_KEY);let st={...D,...(session?users()[session]?.state:{})};st.profile={...D.profile,...st.profile};st.correctByTier=Array.isArray(st.correctByTier)?[...st.correctByTier]:[Math.min(100,st.correct||0),0,0];normalizeSkillTierProgress(st);st.correct=st.correctByTier.reduce((a,b)=>a+b,0);const todayKey=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};if(st.dayKey!==todayKey()){st.today=0;st.dayKey=todayKey()}if(st.streak&&!st.lastStreakAt)st.lastStreakAt=Date.now();const save=()=>{const savedAt=Date.now();st._savedAt=savedAt;if(session){const all=users();all[session]={...all[session],state:st,savedAt};localStorage.setItem(USERS_KEY,JSON.stringify(all))}if(window.lpSaveProgress)window.lpCloudPending=window.lpSaveProgress(st)};const toast=document.querySelector('.toast');let timer;const note=x=>{toast.textContent=x;toast.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>toast.classList.remove('show'),2000)};const activeStreak=()=>st.lastStreakAt&&Date.now()-st.lastStreakAt>=86400000?0:st.streak;function refreshDailyState(){let changed=false;const day=todayKey();if(st.dayKey!==day){st.dayKey=day;st.today=0;changed=true}if(st.streak&&st.lastStreakAt&&Date.now()-st.lastStreakAt>=86400000){st.streak=0;changed=true}if(changed){save();render()}}setInterval(refreshDailyState,15000);document.addEventListener('visibilitychange',refreshDailyState);
function render(){const streak=activeStreak();document.querySelector('.streak').textContent='🔥 '+streak+' day streak';document.querySelector('.profile-card h2').textContent=st.profile.name;document.querySelector('.profile-avatar').textContent=st.profile.emoji;document.querySelector('#profile-streak').textContent=streak+' '+(streak===1?'day':'days');document.querySelector('#profile-learning-goal').textContent=st.profile.goal}
function go(id){document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.nav===id));render();document.querySelector('.shell-scroll').scrollTop=0}document.querySelectorAll('[data-nav]').forEach(x=>x.addEventListener('click',()=>go(x.dataset.nav)));
document.querySelector('.skill-grid-large').innerHTML=skills.map(x=>`<button class="skill-card ${x[3]}" data-skill="${x[0]}"><span class="skill-icon">${x[1]}</span><strong>${x[0]}</strong><small>${x[2]}</small><span class="card-arrow">↗</span></button>`).join('');
document.querySelectorAll('[data-action="practice"]').forEach(button=>button.addEventListener('click',()=>openPractice(st.practiceSession?.skill||'Listening')));const momentumCard=document.querySelector('[data-action="momentum"]');momentumCard.addEventListener('click',()=>go('momentum'));
document.querySelector('.journey-list').innerHTML=journey.map(x=>`<div class="journey-node"><span class="node-icon">${x[2]}</span><div><strong>${x[0]}</strong><small>${x[1]}</small></div></div>`).join('');
document.querySelector('.achievement-grid').innerHTML=achievements.map(x=>`<div class="achievement"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></div>`).join('');
let P={},speakingRecorder=null,speakingStream=null,speakingChunks=[],speakingUrl='',speakingCaptureKey='';const modal=document.querySelector('#practice-modal');function tierUnlocked(tier){return tier===1||st.correctByTier[tier-2]>=100}function currentTier(){return st.correctByTier[0]>=100&&st.correctByTier[1]>=100?3:st.correctByTier[0]>=100?2:1}
function savePracticeSession(active=true){if(!P.skill)return;st.practiceSession={skill:P.skill,tier:P.tier,i:P.i,selected:P.selected,checked:P.checked,active};save()}
function clearSpeakingCapture(){if(speakingRecorder&&speakingRecorder.state!=='inactive'){speakingRecorder.onstop=null;speakingRecorder.stop()}speakingStream?.getTracks().forEach(track=>track.stop());speakingRecorder=null;speakingStream=null;speakingChunks=[];if(speakingUrl)URL.revokeObjectURL(speakingUrl);speakingUrl='';const audio=document.querySelector('#speaking-recording');audio.pause();audio.removeAttribute('src');audio.hidden=true;document.querySelector('#start-speaking').style.display='';document.querySelector('#stop-speaking').style.display='none';document.querySelector('#continue-speaking').disabled=false;document.querySelector('#speaking-status').textContent='Your recording stays in this browser and is not uploaded.'}
function showSpeakingOptions(message){P.spoken=true;document.querySelector('#speaking-status').textContent=message;draw()}
async function startSpeakingRecording(){if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){showSpeakingOptions('Recording is not available in this browser. Answer aloud, then review the sample responses.');return}try{speakingStream=await navigator.mediaDevices.getUserMedia({audio:true});speakingChunks=[];speakingRecorder=new MediaRecorder(speakingStream);speakingRecorder.ondataavailable=e=>{if(e.data.size)speakingChunks.push(e.data)};speakingRecorder.onstop=()=>{speakingStream?.getTracks().forEach(track=>track.stop());speakingStream=null;if(speakingChunks.length){speakingUrl=URL.createObjectURL(new Blob(speakingChunks,{type:speakingRecorder?.mimeType||'audio/webm'}));const audio=document.querySelector('#speaking-recording');audio.src=speakingUrl;audio.hidden=false}speakingRecorder=null;showSpeakingOptions('Recording saved in this browser. Listen back, then choose the strongest sample response.')};speakingRecorder.start();document.querySelector('#start-speaking').style.display='none';document.querySelector('#stop-speaking').style.display='';document.querySelector('#continue-speaking').disabled=true;document.querySelector('#speaking-status').textContent='Recording… Speak naturally, then stop when you are finished.'}catch{speakingStream?.getTracks().forEach(track=>track.stop());speakingStream=null;document.querySelector('#speaking-status').textContent='Microphone unavailable. You can answer aloud without recording, then continue.'}}
function stopSpeakingRecording(){if(speakingRecorder?.state==='recording'){speakingRecorder.stop();document.querySelector('#stop-speaking').style.display='none';document.querySelector('#continue-speaking').disabled=false}}
function openPractice(skill,resume=null){clearSpeakingCapture();speakingCaptureKey='';const saved=resume||st.practiceSession,keep=saved?.skill===skill&&(saved.active||saved.tier===currentTier()),tier=keep&&tierUnlocked(saved.tier)?saved.tier:currentTier(),queue=Q.filter(x=>x.s===skill&&x.t===tier);if(!queue.length)queue.push(...Q.filter(x=>x.s===skill));P={skill,tier,i:keep?Math.min(Math.max(0,saved.i||0),queue.length-1):0,selected:keep?saved.selected||'':'',checked:keep&&!!saved.checked,score:0,queue};modal.style.cssText='position:fixed;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:20px;background:#122322b8;overflow:auto';modal.classList.add('open');document.querySelector('#practice-lesson').textContent='Lessons 1 · Tier '+tier}
window.lpResumePractice=()=>{const saved=st.practiceSession;if(!window.__lpCloudUser||resumeStarted||!saved?.active||!skills.some(([skill])=>skill===saved.skill))return;resumeStarted=true;openPractice(saved.skill,saved)};
function speakQuestion(){if(!window.speechSynthesis){note('Audio playback is not supported in this browser.');return}window.speechSynthesis.cancel();const q=P.queue[P.i%P.queue.length],utterance=new SpeechSynthesisUtterance(q.audio||q.p);utterance.rate=.9;utterance.pitch=1;window.speechSynthesis.speak(utterance)}function draw(){let q=P.queue[P.i%P.queue.length];const key=P.skill+':'+P.tier+':'+P.i;if(key!==speakingCaptureKey){clearSpeakingCapture();speakingCaptureKey=key;P.spoken=false}const card=document.querySelector('.question-card'),answers=document.querySelector('#answer-options'),speaking=P.skill==='Speaking';document.querySelector('#practice-skill').textContent=P.skill+' · Tier '+P.tier;document.querySelector('#practice-count').textContent='Exercise '+(P.i+1)+' of 100';document.querySelector('#practice-score').textContent=(Number(st.correctBySkillTier[P.skill]?.[P.tier-1])||0)+' / 100 correct';document.querySelector('#lesson-progress-bar').style.width=Math.min(P.i+(P.checked?1:0),P.queue.length)/P.queue.length*100+'%';card.classList.toggle('listening',P.skill==='Listening');card.classList.toggle('speaking',speaking);card.classList.remove('show-transcript');document.querySelector('#question-text').textContent=q.p;document.querySelector('#question-transcript').textContent=q.transcript||'';document.querySelector('#question-transcript').style.display=q.transcript?'':'none';document.querySelector('#speaking-practice').style.display=speaking?'block':'none';answers.style.display=speaking&&!P.spoken&&!P.checked?'none':'';answers.innerHTML=q.o.map(o=>`<button class="answer-option ${P.selected===o?'selected':''}" data-option-index="${q.o.indexOf(o)}">${o}</button>`).join('');let r=document.querySelector('#answer-result');r.textContent=P.checked?(P.selected===q.a?'Correct — great work! Continue to the next exercise.':'Not quite. Correct answer: '+q.a):'';r.className='answer-result '+(P.checked?(P.selected===q.a?'good':'bad'):'');document.querySelector('#check-answer').textContent=!P.checked?'Check answer':P.i===P.queue.length-1?'Finish tier':'Next exercise';document.querySelector('#check-answer').disabled=!P.selected}
document.querySelector('[data-action="warmup"]').addEventListener('click',()=>openPractice(skills[Math.floor(Math.random()*skills.length)][0]));
document.addEventListener('click',e=>{let c=e.target.closest('[data-skill]');if(c)openPractice(c.dataset.skill);let o=e.target.closest('[data-option-index]');if(o&&!P.checked){P.selected=P.queue[P.i%P.queue.length].o[Number(o.dataset.optionIndex)];draw();savePracticeSession(true)}});document.querySelector('#check-answer').addEventListener('click',()=>{let q=P.queue[P.i%P.queue.length];if(!P.checked){P.checked=true;st.today++;st.exercisesCompleted=(Number(st.exercisesCompleted)||0)+1;if(P.selected===q.a){P.score++;st.correctByTier[P.tier-1]=Math.min(100,st.correctByTier[P.tier-1]+1);st.correctBySkillTier[P.skill][P.tier-1]=(Number(st.correctBySkillTier[P.skill][P.tier-1])||0)+1;st.correct=st.correctByTier.reduce((a,b)=>a+b,0)}else st.mistakes.unshift({skill:P.skill,tier:P.tier,prompt:q.p,answer:P.selected,correct:q.a});if(st.today>=10&&st.streakDay!==todayKey()){const now=Date.now();st.streak=st.lastStreakAt&&now-st.lastStreakAt<86400000?st.streak+1:1;st.lastStreakAt=now;st.streakDay=todayKey()}savePracticeSession(true);draw();render();return}if(P.i===P.queue.length-1){st.lessons++;st.practiceSession=null;save();close();note(P.tier<3&&tierUnlocked(P.tier+1)?'Tier '+(P.tier+1)+' unlocked!':'Tier progress saved!');render()}else{P.i++;P.selected='';P.checked=false;draw();savePracticeSession(true)}});function close(){if(st.practiceSession)savePracticeSession(false);modal.classList.remove('open');modal.removeAttribute('style')}document.querySelector('#close-practice').addEventListener('click',close);document.querySelector('#play-audio').addEventListener('click',speakQuestion);document.querySelector('#toggle-transcript').addEventListener('click',()=>document.querySelector('.question-card').classList.add('show-transcript'));
document.querySelector('#start-speaking').addEventListener('click',startSpeakingRecording);document.querySelector('#stop-speaking').addEventListener('click',stopSpeakingRecording);document.querySelector('#continue-speaking').addEventListener('click',()=>showSpeakingOptions('Great — now compare your answer with the sample responses below.'));document.querySelector('#close-practice').addEventListener('click',clearSpeakingCapture);
document.querySelector('#theme-toggle').addEventListener('click',()=>{st.profile.dark=!st.profile.dark;document.body.classList.toggle('dark',st.profile.dark);save()});document.querySelector('#theme-switch').addEventListener('click',()=>{st.profile.dark=!st.profile.dark;document.body.classList.toggle('dark',st.profile.dark);save()});document.body.classList.toggle('dark',st.profile.dark);
const profileMenu=document.querySelector('#profile-popout');document.querySelector('#profile-menu-toggle').addEventListener('click',e=>{e.stopPropagation();const open=profileMenu.classList.toggle('open');e.currentTarget.setAttribute('aria-expanded',open)});document.addEventListener('click',()=>{profileMenu.classList.remove('open');document.querySelector('#profile-menu-toggle').setAttribute('aria-expanded','false')});
const edit = document.querySelector('#edit-modal');
const profileName = document.querySelector('#profile-name');
const profileGoal = document.querySelector('#profile-goal');
const profileEmoji = document.querySelector('#profile-emoji');
function closeProfileEditor() {
  edit.classList.remove('open');
  edit.removeAttribute('style');
}
document.querySelector('[data-action="edit"]').addEventListener('click', () => {
  profileName.value = st.profile.name;
  profileGoal.value = st.profile.goal;
  profileEmoji.value = st.profile.emoji;
  edit.classList.add('open');
});
document.querySelector('#close-edit').addEventListener('click', closeProfileEditor);
document.querySelector('#cancel-edit').addEventListener('click', closeProfileEditor);
document.querySelector('#profile-form').addEventListener('submit', event => {
  event.preventDefault();
  st.profile.name = profileName.value.trim() || 'Learner';
  st.profile.goal = profileGoal.value.trim() || 'Reach B2';
  st.profile.emoji = profileEmoji.value.trim() || '🌱';
  save();
  closeProfileEditor();
  render();
  note('Profile saved');
});
let loginMode=true;
const authScreen=document.querySelector('#auth-screen'),authForm=document.querySelector('#auth-form'),authToggle=document.querySelector('#auth-toggle');
function setAuthMode(login){
  loginMode=login;
  document.querySelector('#auth-title').textContent=login?'Welcome back':'Create your account';
  document.querySelector('#auth-subtitle').textContent=login?'Log in to continue your saved practice.':'Save your practice and pick up where you left off.';
  document.querySelector('#auth-submit').textContent=login?'Log in':'Create account';
  authToggle.textContent=login?'Need an account? Create one':'Already have an account? Log in';
  document.querySelector('#auth-password').autocomplete=login?'current-password':'new-password';
  document.querySelector('#auth-confirm-label').hidden=login;
  document.querySelector('#auth-confirm-password').required=!login;
  document.querySelector('#forgot-password').hidden=!login;
  document.querySelector('#auth-error').textContent='';
}
authToggle.addEventListener('click',()=>setAuthMode(!loginMode));
setAuthMode(true);
const baseRender=render;render=()=>{baseRender();const tier=currentTier(),names=['Foundation','Intermediate','Cambridge ready'],score=st.correctByTier[tier-1];document.querySelector('.tier-card h2').textContent=score+' correct answers';document.querySelector('.tier-card .eyebrow').textContent='Tier '+tier+' · '+names[tier-1];document.querySelector('.tier-card .muted').textContent=tier<3?(100-score)+' correct answers to the next tier':'All tiers unlocked';document.querySelector('.tier-badge').textContent=tier===1?'B1':tier===2?'B2':'C1';document.querySelector('.achievement-head .pill').textContent=st.correctByTier.filter(x=>x>=100).length+' of '+achievements.length+' unlocked';document.querySelector('.journey-list').innerHTML=journey.map((x,i)=>{const ok=i===0||st.lessons>=i||st.correct>=([0,1,2,3,5,10][i]||0);return '<div class="journey-node '+(ok?'':'locked')+'"><span class="node-icon">'+(ok?x[2]:'🔒')+'</span><div><strong>'+x[0]+'</strong><small>'+x[1]+'</small></div></div>'}).join('');const box=document.querySelector('.mistakes');box.innerHTML=st.mistakes.length?'<h2>Practice history</h2>'+st.mistakes.slice(0,8).map(x=>'<div class="mistake-row"><strong>'+x.skill+' · Tier '+(x.tier||1)+'</strong><p>'+x.prompt+'</p><small>Your answer: '+x.answer+' · Correct: '+x.correct+'</small></div>').join(''):'<h2>Practice history</h2><p class="muted">Missed questions will appear here after practice.</p>'};
const dashboardRender=render;render=()=>{dashboardRender();updateDailyQuote();const tier=currentTier(),dayPct=Math.min(100,Math.round(st.today/10*100)),streak=activeStreak();document.querySelector('.progress-track span').style.width=dayPct+'%';document.querySelector('#momentum-streak').textContent=streak+' day'+(streak===1?'':'s');document.querySelector('#momentum-today').textContent=st.today+' / 10';document.querySelector('#momentum-correct').textContent=st.correct;document.querySelector('#momentum-next').textContent=(100-st.correctByTier[tier-1])+' left';document.querySelector('#momentum-message').textContent=st.today>=10?'Daily goal complete — great work!':(10-st.today)+' more exercise'+(10-st.today===1?'':'s')+' to complete today\'s goal.';document.querySelector('#momentum-summary').textContent=st.lessons+' lesson'+(st.lessons===1?'':'s')+' completed · '+st.mistakes.length+' item'+(st.mistakes.length===1?'':'s')+' in review';document.querySelector('#daily-dots').innerHTML=Array.from({length:10},(_,i)=>'<span class="'+(i<st.today?'done':'')+'"></span>').join('')};render();
