(()=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return;
  canvas.className='ambient-canvas';canvas.setAttribute('aria-hidden','true');document.body.prepend(canvas);
  const motion = matchMedia('(any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const pointer = { x: 0, y: 0, activeUntil: 0 };
  let frame = null, resizeFrame = null, lastFrame = 0;
  let dots=[],width=0,height=0,dpr=1;
  let isDark = document.body.classList.contains('dark');
  function resize(){
    resizeFrame = null;
    width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=width*dpr;canvas.height=height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    const count=Math.min(216,Math.max(78,Math.round(width*height/7100))),cols=Math.ceil(Math.sqrt(count*width/height)),rows=Math.ceil(count/cols),cellW=width/cols,cellH=height/rows;
    dots=Array.from({length:count},(_,i)=>{
      const x=i%cols,y=Math.floor(i/cols),a=.2+Math.random()*.32;
      return{homeX:(x+.12+Math.random()*.76)*cellW,homeY:(y+.12+Math.random()*.76)*cellH,x:0,y:0,vx:0,vy:0,r:.8+Math.random()*1.6,light:'rgba(31,119,82,'+a+')',dark:'rgba(183,244,208,'+a+')'};
    });
    draw();
  }
  function draw(){
    ctx.clearRect(0,0,width,height);
    const dark = document.body.classList.contains('dark');
    isDark = dark;
    for(let i=0;i<dots.length;i++){
      const dot=dots[i];
      ctx.beginPath();ctx.fillStyle=dark?dot.dark:dot.light;ctx.arc(dot.homeX+dot.x,dot.homeY+dot.y,dot.r,0,Math.PI*2);ctx.fill();
    }
  }
  function animate(time) {
    if (time - lastFrame < 30) {
      frame = requestAnimationFrame(animate);
      return;
    }
    lastFrame = time;
    const repelling = time < pointer.activeUntil;
    let moving = false;
    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i];
      if (repelling) {
        const dx = dot.homeX + dot.x - pointer.x;
        const dy = dot.homeY + dot.y - pointer.y;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0 && distSq < 16900) {
          const distance = Math.sqrt(distSq);
          const push = (1 - distance / 130) * .35;
          dot.vx += dx / distance * push;
          dot.vy += dy / distance * push;
        }
      }
      dot.vx = (dot.vx - dot.x * .0018) * .92;
      dot.vy = (dot.vy - dot.y * .0018) * .92;
      dot.x += dot.vx;
      dot.y += dot.vy;
      const unsettled = dot.x * dot.x + dot.y * dot.y > .0144 || dot.vx * dot.vx + dot.vy * dot.vy > .0016;
      if (unsettled) moving = true;
      else if (!repelling) dot.x = dot.y = dot.vx = dot.vy = 0;
    }
    draw();
    frame = moving || repelling ? requestAnimationFrame(animate) : null;
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    pointer.activeUntil = 0;
    for (const dot of dots) dot.x = dot.y = dot.vx = dot.vy = 0;
    draw();
  }

  resize();
  window.addEventListener('resize', () => {
    if (resizeFrame === null) resizeFrame = requestAnimationFrame(resize);
  }, { passive: true });
  window.addEventListener('pointermove', event => {
    if (!motion.matches || event.pointerType !== 'mouse' || document.hidden) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.activeUntil = performance.now() + 120;
    if (frame === null) frame = requestAnimationFrame(animate);
  }, { passive: true });
  window.addEventListener('pointerout', event => {
    if (!event.relatedTarget) pointer.activeUntil = 0;
  }, { passive: true });
  document.addEventListener('visibilitychange', stop);
  motion.addEventListener('change', stop);
  new MutationObserver(() => {
    const dark = document.body.classList.contains('dark');
    if (dark !== isDark) draw();
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
