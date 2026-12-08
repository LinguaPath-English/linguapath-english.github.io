(()=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return;
  canvas.className='ambient-canvas';canvas.setAttribute('aria-hidden','true');document.body.prepend(canvas);
  const motion = matchMedia('(any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const pointer = { x: 0, y: 0, activeUntil: 0 };
  let frame = null, lastFrame = 0;
  let dots=[],width=0,height=0,dpr=1;
  function resize(){
    width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=width*dpr;canvas.height=height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    const count=Math.min(150,Math.max(55,Math.round(width*height/10000))),cols=Math.ceil(Math.sqrt(count*width/height)),rows=Math.ceil(count/cols),cellW=width/cols,cellH=height/rows;
    dots=Array.from({length:count},(_,i)=>{const x=i%cols,y=Math.floor(i/cols);return{homeX:(x+.12+Math.random()*.76)*cellW,homeY:(y+.12+Math.random()*.76)*cellH,x:0,y:0,vx:0,vy:0,r:.8+Math.random()*1.6,a:.2+Math.random()*.32}});
    draw();
  }
  function draw(){
    ctx.clearRect(0,0,width,height);const color=document.body.classList.contains('dark')?'183,244,208':'31,119,82';
    dots.forEach(dot=>{
      ctx.beginPath();ctx.fillStyle='rgba('+color+','+dot.a+')';ctx.arc(dot.homeX+dot.x,dot.homeY+dot.y,dot.r,0,Math.PI*2);ctx.fill();
    });
  }
  function animate(time) {
    if (time - lastFrame < 30) {
      frame = requestAnimationFrame(animate);
      return;
    }
    lastFrame = time;
    const repelling = time < pointer.activeUntil;
    let moving = false;
    for (const dot of dots) {
      if (repelling) {
        const dx = dot.homeX + dot.x - pointer.x;
        const dy = dot.homeY + dot.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0 && distance < 130) {
          const push = (1 - distance / 130) * .35;
          dot.vx += dx / distance * push;
          dot.vy += dy / distance * push;
        }
      }
      dot.vx = (dot.vx - dot.x * .0018) * .92;
      dot.vy = (dot.vy - dot.y * .0018) * .92;
      dot.x += dot.vx;
      dot.y += dot.vy;
      const unsettled = Math.hypot(dot.x, dot.y) > .12 || Math.hypot(dot.vx, dot.vy) > .04;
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
  window.addEventListener('resize', resize, { passive: true });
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
  new MutationObserver(draw).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
