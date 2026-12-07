(function(){
  window.__cr = setInterval(function(){
    bots.forEach(function(b){ if (b.alive) { b.x = b.baseX = b.px = 900; b.y = b.baseY = b.py = 1100; } });
  }, 1000);
  return 'crowd';
})()
