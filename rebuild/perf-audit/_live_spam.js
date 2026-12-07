(function(){
  var t = bots.filter(function(b){ return b.alive; });
  t.forEach(function(b){ b.nades = { smoke: 6, flash: 3, he: 3, molly: 3, inc: 0 }; });
  window.__sp = setInterval(function(){
    var tt = bots.filter(function(b){ return b.alive; });
    tt.forEach(function(b, i){
      var x = 700 + ((i * 37) - Math.floor(i * 37 / 60) * 60), y = 1100 + ((i * 53) - Math.floor(i * 53 / 40) * 40);
      if (i % 3 === 0) throwNade(b, 'molly', x, y, false, 'stress');
      else if (i % 3 === 1) throwNade(b, 'he', x, y, false, 'stress');
      else throwNade(b, 'smoke', x, y, false, 'stress');
    });
  }, 6000);
  return 'spam';
})()
