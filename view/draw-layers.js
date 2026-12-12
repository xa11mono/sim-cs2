// [хозяева: drawLayers] часть draw (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 630–722 исходного draw
function drawLayers(K){
  if(K.chkP && K.chkP.checked){
    var s1 = 1/view.scale;
    bots.forEach(function(b){ if(!b.alive) return;
      var col = typeof hudTeamRgb === "function" ? hudTeamRgb(b.team) : (b.team === "CT" ? "90,155,217" : "217,162,74");
      var TR = b._trail || [];
      if(TR.length){ ctx.strokeStyle = "rgba("+col+",0.35)"; ctx.lineWidth = 1.2*s1; ctx.setLineDash([2*s1, 3*s1]); ctx.beginPath();
        TR.forEach(function(q, i){ if(i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.lineTo(b.baseX, b.baseY); ctx.stroke(); ctx.setLineDash([]); }
      var P = b.path || [], i0 = b.pathIdx || 0;
      if(i0 < P.length){
        ctx.strokeStyle = "rgba("+col+",0.85)"; ctx.lineWidth = 1.6*s1; ctx.beginPath(); ctx.moveTo(b.baseX, b.baseY);
        // (v541) идёт подъём — линия по самому подъёму (через промежуточный ящик), а не напрямую к следующей точке пути
        var CL = b._climb; if(CL){ if(CL.mid && climbPhase(CL).seg === 1) ctx.lineTo(CL.mid.x, CL.mid.y); ctx.lineTo(CL.to.x, CL.to.y); }
        for(var i = i0; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]);
        ctx.stroke();
        var pz = b.z;
        for(var k = i0; k < P.length; k++){ var w = P[k], up = w[2] != null && pz != null && w[2] && Math.abs(w[2]-pz) > JUMP_UP;
          ctx.fillStyle = "rgba("+col+",0.95)";
          if(up){ var dn = w[2] < pz, r3 = 4.5*s1; ctx.beginPath(); ctx.moveTo(w[0], w[1] + (dn ? r3 : -r3)); ctx.lineTo(w[0]-r3, w[1] + (dn ? -r3 : r3)); ctx.lineTo(w[0]+r3, w[1] + (dn ? -r3 : r3)); ctx.closePath(); ctx.fill(); }
          else { ctx.beginPath(); ctx.arc(w[0], w[1], 1.8*s1, 0, Math.PI*2); ctx.fill(); }
          if(w[2]) pz = w[2]; }
      }
      if(b.post){ ctx.strokeStyle = "rgba("+col+",0.95)"; ctx.lineWidth = 1.5*s1; ctx.beginPath(); ctx.arc(b.post.x, b.post.y, 5*s1, 0, Math.PI*2); ctx.stroke();
        ctx.fillStyle = "rgba("+col+",0.95)"; ctx.font = "600 "+(9.5*s1)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "left";
        ctx.fillText(pnum(b.id) + " · " + String(b.post.tag).replace(/[|].*$/, ""), b.post.x + 7*s1, b.post.y + 3*s1); }
    });
  }
  // (v407, владелец 22.10: «галочку, чтобы я видел, когда счётчик у этих трёх повышается») ошибки движения (PROB, problem-watch): кольцо и
  // подпись на PROB_SHOW_SEC с там, где случилось; счёт за матч — плашкой в левом верхнем углу радара
  var chkPr = document.getElementById("chkProb");
  if(chkPr && chkPr.checked && typeof PROB !== "undefined"){
    var s2 = 1/view.scale, PCOL = {stall: "255,150,40", nav: "235,70,60", tug: "190,120,255"}, PNAME = {stall: "застрял", nav: "перенос", tug: "перетягивание"};
    PROB.ev.forEach(function(e){ var age = (tick - e.tick)/TICK_HZ; if(e.round !== roundNum || age < 0 || age > PROB_SHOW_SEC) return;
      var a = 1 - age/PROB_SHOW_SEC, c = PCOL[e.kind];
      ctx.strokeStyle = "rgba("+c+","+(0.4+0.6*a)+")"; ctx.lineWidth = 2*s2; ctx.beginPath(); ctx.arc(e.x, e.y, (10 + 8*(1-a))*s2, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = "rgba("+c+","+(0.5+0.5*a)+")"; ctx.font = "600 "+(10*s2)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "left";
      ctx.fillText(pnum(e.id) + " · " + PNAME[e.kind] + (e.kind === "stall" ? "" : ": " + e.text), e.x + 13*s2, e.y - 6*s2);
      if(e.kind === "stall") ctx.fillText(e.text.replace(/^застрял /, ""), e.x + 13*s2, e.y + 6*s2); });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    var bx = 352, by = 12, line = function(k, i){ ctx.fillStyle = "rgb("+PCOL[k]+")"; ctx.fillText(PNAME[k] + ": " + PROB.n[k], bx + 10, by + 18 + i*16); };
    ctx.fillStyle = "rgba(12,15,11,0.88)"; ctx.fillRect(bx, by, 190, 62); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, 190, 62);
    ctx.font = "600 12px 'IBM Plex Mono',monospace"; ctx.textAlign = "left"; ["stall", "nav", "tug"].forEach(line);
    ctx.restore();
  }
  // оружие, пистолеты, гранаты, дефьюз-кит на земле — реальные SVG-силуэты из набора киллфида/гранат
  var deadPts = bots.filter(function(b){ return !b.alive; });
  var placed = [];
  var giPos = function(G){
    var dx = G.x, dy = G.y, idx = placed.length;
    var minDead = 15 / view.scale, minItem = 12 / view.scale, pushD = 16 / view.scale;
    for(var it = 0; it < 2; it++){
      var hit = false;
      for(var di = 0; di < deadPts.length; di++){
        var dp = deadPts[di], ddx = dx - dp.x, ddy = dy - dp.y, dd = Math.hypot(ddx, ddy);
        if(dd < minDead){
          var ang = dd > 0.5 ? Math.atan2(ddy, ddx) : (idx * 2.1 + 0.7);
          dx = dp.x + Math.cos(ang) * pushD;
          dy = dp.y + Math.sin(ang) * pushD;
          hit = true;
        }
      }
      for(var pi = 0; pi < placed.length; pi++){
        var pp = placed[pi], pdx = dx - pp.x, pdy = dy - pp.y, pd = Math.hypot(pdx, pdy);
        if(pd < minItem){
          var ang2 = pd > 0.5 ? Math.atan2(pdy, pdx) : (idx * 2.1 + 1.4);
          dx += Math.cos(ang2) * (minItem - pd + 2 / view.scale);
          dy += Math.sin(ang2) * (minItem - pd + 2 / view.scale);
          hit = true;
        }
      }
      if(!hit) break;
    }
    placed.push({x: dx, y: dy});
    return {x: dx, y: dy};
  };
  var giDraw = function(G, kind, col){
    var im = typeof radarIcon === "function" ? radarIcon(kind, G.key, col) : null;
    if(!im || !im.complete || !im.naturalWidth || !im._ar) return false;
    var baseH = kind === "nade" ? 13 : kind === "kit" ? 11 : kind === "pistol" ? 9 : 10.5;
    var H = baseH / view.scale, maxW = (kind === "w" ? 26 : kind === "nade" ? 14 : 16) / view.scale;
    var W = Math.min(H * im._ar, maxW); H = W / im._ar;
    var p = giPos(G);
    ctx.drawImage(im, p.x - W/2, p.y - H/2, W, H);
    return true;
  };
  groundWeapons.forEach(function(G){
    if(giDraw(G, "w", "#eef0e8")) return;
    ctx.save(); ctx.fillStyle = "rgba(210,210,200,0.85)"; ctx.strokeStyle = "rgba(20,20,20,0.8)"; ctx.lineWidth = 1/view.scale;
    var w2 = 9/view.scale, h2 = 3.5/view.scale; ctx.fillRect(G.x-w2, G.y-h2, w2*2, h2*2); ctx.strokeRect(G.x-w2, G.y-h2, w2*2, h2*2);
    ctx.restore();
  });
  groundItems.forEach(function(G){
    if(G.kind === "kit"){
      if(giDraw(G, "kit", "#63b3ff")) return;
      ctx.save(); var rk = 4/view.scale; ctx.fillStyle = "rgba(90,160,230,0.9)"; ctx.fillRect(G.x-rk, G.y-rk, rk*2, rk*2); ctx.restore();
      return;
    }
    var nk = G.kind === "nade" ? (typeof nadeImgKey === "function" ? nadeImgKey(G.key) : G.key) : "";
    var nCol = G.kind === "nade" ? ((typeof NADE_ICON_FILL !== "undefined" && NADE_ICON_FILL[nk]) || "#eef0e8") : "#eef0e8";
    if(giDraw(G, G.kind === "nade" ? "nade" : "pistol", nCol)) return;
    ctx.save(); ctx.fillStyle = "rgba(210,210,200,0.85)"; ctx.beginPath(); ctx.arc(G.x, G.y, 3/view.scale, 0, Math.PI*2); ctx.fill(); ctx.restore();
  });
  // где погиб игрок — крестик цвета его стороны (до конца раунда)
  bots.forEach(function(bot){
    if(bot.alive) return;
    var cx2 = bot.x, cy2 = bot.y, rr = 6/view.scale;
    ctx.save(); ctx.strokeStyle = typeof hudTeamRgb === "function" ? ("rgba("+hudTeamRgb(bot.team)+",0.95)") : (bot.team === "CT" ? "rgba(90,160,230,0.95)" : "rgba(230,160,60,0.95)"); ctx.lineWidth = 2.6/view.scale;
    ctx.beginPath(); ctx.moveTo(cx2-rr, cy2-rr); ctx.lineTo(cx2+rr, cy2+rr); ctx.moveTo(cx2+rr, cy2-rr); ctx.lineTo(cx2-rr, cy2+rr); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle; ctx.font = "600 "+(7.5/view.scale)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "center";
    ctx.fillText(String(pnum(bot.id)), cx2, cy2 - 8/view.scale);
    // (v288) чем убит: смок / слепой / HE / молотов / бомба — те же иконки, что в киллфиде, справа от крестика
    var KH = bot._killHow;
    if(KH && KH.round === roundNum){
      var ks = []; if(KH.w) ks.push(KH.w); if(KH.smoke) ks.push("smoke"); if(KH.blind) ks.push("blind");
      var ih = 9/view.scale, ix = cx2 + rr + 2/view.scale;
      ks.forEach(function(key){ var im = kfImg(key); if(!im) return; var ic = KF_ICON[key], iw = ih*ic.w/ic.h;
        ctx.globalAlpha = 0.95; ctx.fillStyle = "rgba(14,16,12,0.72)"; ctx.fillRect(ix-1/view.scale, cy2-ih/2-1/view.scale, iw+2/view.scale, ih+2/view.scale);
        if(im.complete) ctx.drawImage(im, ix, cy2-ih/2, iw, ih); ix += iw + 3/view.scale; });
    }
    ctx.restore();
  });
  // (v321, М14) закупка: дроп — пунктир от того, кто дропнул, к тому, кому, с названием оружия; выкинутое — подпись у ног
  if(roundState === "freeze" && FREEZE_FX.length){
    var byId = {}; bots.forEach(function(o){ byId[o.id] = o; });
    ctx.font = (11/view.scale)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "center";
    FREEZE_FX.forEach(function(F){ var a = byId[F.from]; if(!a) return; var nm = WEAPONS[F.key] ? WEAPONS[F.key].name : F.key;
      if(F.kind === "drop" && byId[F.to]){ var c = byId[F.to];
        var durD = F.dur || 54, pD = F.delivered ? 1 : Math.max(0, Math.min(1, (tick - F.t) / durD));
        var x0 = F.fx != null ? F.fx : a.x, y0 = F.fy != null ? F.fy : a.y, x1 = F.tx != null ? F.tx : c.x, y1 = F.ty != null ? F.ty : c.y;
        ctx.strokeStyle = pD < 1 ? "rgba(255,214,102,0.92)" : "rgba(255,230,150,0.55)"; ctx.lineWidth = 1.5/view.scale; ctx.setLineDash([4/view.scale, 3/view.scale]);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
        if(pD < 1){
          var lx = x0 + (x1 - x0)*pD, ly = y0 + (y1 - y0)*pD - Math.sin(pD * Math.PI) * (9 / view.scale);
          ctx.fillStyle = "#ffd666";
          ctx.fillRect(lx - 4/view.scale, ly - 2/view.scale, 8/view.scale, 4/view.scale);
          ctx.fillStyle = "rgba(255,238,175,0.98)"; ctx.fillText("дроп "+nm, lx, ly - 7/view.scale);
        } else {
          ctx.fillStyle = "rgba(255,230,150,0.8)"; ctx.fillText("дроп "+nm, (x0+x1)/2, (y0+y1)/2 - 6/view.scale);
        }
      } else if(F.kind === "throw"){ ctx.fillStyle = "rgba(220,220,220,0.85)"; ctx.fillText("выкинул "+nm, a.x, a.y + 18/view.scale); }
      else if(F.kind === "sell"){ ctx.fillStyle = "rgba(150,220,140,0.9)"; ctx.fillText("продал "+nm, a.x, a.y + 18/view.scale); }   // (v334, М59)
    });
  }
  if(typeof view === "object" && view && view.econSelNade && view.econSelNade.round === roundNum && view.econSelNade.from){
    var esn = view.econSelNade, sE = 1/view.scale, fxE = esn.from.x, fyE = esn.from.y;
    ctx.save();
    if(esn.to){
      var txE = esn.to.x, tyE = esn.to.y;
      ctx.strokeStyle = "rgba(255,214,102,0.88)"; ctx.lineWidth = 2*sE; ctx.setLineDash([6*sE, 4*sE]);
      ctx.beginPath(); ctx.moveTo(fxE, fyE); ctx.lineTo(txE, tyE); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(130,220,255,0.95)"; ctx.lineWidth = 2*sE;
      ctx.beginPath(); ctx.arc(txE, tyE, 9*sE, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = "rgba(130,220,255,0.22)"; ctx.fill();
    }
    ctx.strokeStyle = "#ffd666"; ctx.lineWidth = 2.4*sE;
    ctx.beginPath(); ctx.arc(fxE, fyE, 10*sE, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = "#ffd666"; ctx.beginPath(); ctx.arc(fxE, fyE, 3.2*sE, 0, Math.PI*2); ctx.fill();
    ctx.font = "600 "+(10*sE)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "center";
    var lblE = (esn.owner ? esn.owner + " · " : "") + (esn.type || "nade") + (esn.dest ? " → " + esn.dest : "");
    ctx.fillStyle = "rgba(12,15,11,0.85)";
    var twE = ctx.measureText(lblE).width + 10*sE;
    ctx.fillRect(fxE - twE/2, fyE - 26*sE, twE, 14*sE);
    ctx.fillStyle = "#ffd666"; ctx.fillText(lblE, fxE, fyE - 16*sE);
    ctx.restore();
  }
}

