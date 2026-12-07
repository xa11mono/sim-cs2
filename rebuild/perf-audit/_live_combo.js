(function(){
  // Комбо-стресс: активный бой + гранаты + перестройка путей + 3D-оверлеи
  ["chkTracers","chkCalls","chkSound","chkPaths","chkLos"].forEach(function(id){
    var e = document.getElementById(id); if (e && !e.checked) e.click();
  });
  bots.forEach(function(b){ b.nades = { smoke: 6, flash: 4, he: 4, molly: 4, inc: 0 }; });
  window.__cmb = setInterval(function(){
    var al = bots.filter(function(b){ return b.alive; });
    al.forEach(function(b, i){
      if (i % 4 === 0) throwNade(b, 'smoke', 740 + (i % 5) * 18, 1080 + (i % 3) * 18, false, 'combo');
      else if (i % 4 === 1) throwNade(b, 'molly', 720 + (i % 5) * 20, 1110 + (i % 3) * 20, false, 'combo');
      else if (i % 4 === 2) throwNade(b, 'flash', 760 + (i % 4) * 22, 1095 + (i % 3) * 15, false, 'combo');
      b.pathRecalcAt = 0;
    });
  }, 5000);
  return 'combo';
})()
