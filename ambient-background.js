(()=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return;
  canvas.className='ambient-canvas';canvas.setAttribute('aria-hidden','true');document.body.prepend(canvas);
  let dots=[],width=0,height=0,dpr=1;
  function resize(){
    width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=width*dpr;canvas.height=height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    const count=Math.min(150,Math.max(55,Math.round(width*height/10000))),cols=Math.ceil(Math.sqrt(count*width/height)),rows=Math.ceil(count/cols),cellW=width/cols,cellH=height/rows;
    dots=Array.from({length:count},(_,i)=>{const x=i%cols,y=Math.floor(i/cols);return{x:(x+.12+Math.random()*.76)*cellW,y:(y+.12+Math.random()*.76)*cellH,r:.8+Math.random()*1.6,a:.2+Math.random()*.32}});
    draw();
  }
  function draw(){
    ctx.clearRect(0,0,width,height);const color=document.body.classList.contains('dark')?'183,244,208':'31,119,82';
    dots.forEach(dot=>{
      ctx.beginPath();ctx.fillStyle='rgba('+color+','+dot.a+')';ctx.arc(dot.x,dot.y,dot.r,0,Math.PI*2);ctx.fill();
    });
  }
  resize();window.addEventListener('resize',resize,{passive:true});
  new MutationObserver(draw).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
