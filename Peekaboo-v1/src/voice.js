// Socket.IO grants individual links. Each grant owns exactly one audio-only connection.
export function voiceChat(socket) {
  const el=id=>document.getElementById(id);
  const peers=new Map(), preferences=new Map(), lastRetry=new Map();
  let stream=null, context=null, ice=[], self=null, roster=null, channel="off";
  let wanted=false, pending=false, generation=0, keyHeld=false, pointer=null, lease=0, problem="";
  let muted=false, deaf=false;
  const available=()=>Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection);
  function release(){keyHeld=false;pointer=null;display();}
  function display(){
    const open=el("voiceMode").value==="open";
    const eligible=channel==="hider" || channel==="seeker";
    const ready=Boolean(stream && eligible && !muted && !document.hidden);
    const connected=[...peers.values()].some(p=>p.pc.connectionState==="connected" || ["connected","completed"].includes(p.pc.iceConnectionState));
    const waiting=peers.size>0 && !connected;
    const stalled=waiting && [...peers.values()].some(p=>p.stalled);
    const transmitting=ready && connected && (open || keyHeld || pointer!==null);
    if(stream)for(const track of stream.getAudioTracks())if(track.enabled!==transmitting)track.enabled=transmitting;
    el("talk").hidden=!ready || open;
    el("talk").setAttribute("aria-pressed",String(transmitting));
    el("micState").textContent=problem || (!wanted?"Mic off":pending?"Requesting microphone…":
      !stream?"Mic unavailable":channel==="blocked"?"Voice disabled by host":
      !eligible?"Mic off · outside team channel":muted?"Mic muted":
      stalled?"Voice link unavailable · retry in Room":waiting?"Connecting team voice…":
      (transmitting?"Mic live":peers.size?"Mic ready":"Mic ready · no teammates in range")+
      (channel==="seeker"?" · team":" · 12 m"));
    el("retryVoice").hidden=!stalled;
    el("voiceJoin").textContent=wanted?"Stop voice":"Enable voice";
    el("voiceMute").checked=muted;el("voiceDeafen").checked=deaf;
    el("resumeAudio").hidden=!context || context.state==="running" || !wanted;
  }
  function applyGain(peer){
    const pref=preferences.get(peer.id);
    peer.gain?.gain.setTargetAtTime(deaf||pref?.muted?0:peer.level*(pref?.volume??1)*Number(el("voiceVolume").value)/100,context.currentTime,.015);
  }
  function renderPeers(){
    const container=el("voicePeers");container.replaceChildren();
    for(const peer of peers.values()){
      const pref=preferences.get(peer.id)??{volume:1,muted:false};
      preferences.set(peer.id,pref);
      const row=document.createElement("div"),label=document.createElement("label"),toggle=document.createElement("input");
      toggle.type="checkbox";toggle.checked=pref.muted;label.append(toggle," Mute "+peer.name);
      const slider=document.createElement("input");slider.type="range";slider.min=0;slider.max=100;slider.value=pref.volume*100;
      slider.setAttribute("aria-label",peer.name+" volume");
      toggle.onchange=()=>{pref.muted=toggle.checked;applyGain(peer);};
      slider.oninput=()=>{pref.volume=Number(slider.value)/100;applyGain(peer);};
      row.append(label,slider);container.append(row);
    }
  }
  function remove(peer){
    peers.delete(peer.id);clearTimeout(peer.retry);clearTimeout(peer.watchdog);
    peer.pc.onconnectionstatechange=peer.pc.oniceconnectionstatechange=peer.pc.onicecandidate=peer.pc.ontrack=null;
    peer.pc.close();peer.source?.disconnect();peer.gain?.disconnect();
    if(peer.audio){peer.audio.pause();peer.audio.srcObject=null;peer.audio.remove();}
  }
  function clearPeers(){
    for(const p of peers.values())remove(p);
    channel="off";release();renderPeers();
  }
  function stop(keepIntent=false){
    generation++;pending=false;
    if(!keepIntent)wanted=false;
    if(socket.connected && self)socket.emit("voice:leave");
    clearPeers();
    for(const t of stream?.getTracks()??[]){t.onended=null;t.stop();}
    stream=null;
    if(context){context.onstatechange=null;context.close().catch(()=>{});context=null;}
    problem="";display();
  }
  async function start(){
    if(!self || pending || stream)return;
    if(!available()){problem=window.isSecureContext?"Voice unavailable in this browser":"Voice needs HTTPS or localhost";display();return;}
    const ticket=++generation;
    wanted=pending=true;problem="";display();
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      context=new Audio();context.onstatechange=display;
      context.resume().catch(()=>{});
      const media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if(ticket!==generation){media.getTracks().forEach(t=>t.stop());return;}
      stream=media;
      const track=stream.getAudioTracks()[0];track.enabled=false;
      track.onended=()=>{stop();problem="Microphone disconnected · enable voice to retry";display();};
      pending=false;socket.emit("voice:join");display();
    }catch(e){
      if(ticket!==generation)return;
      stop();problem=e.name==="NotAllowedError"?"Microphone permission denied · allow it in browser settings and retry":"Microphone unavailable · check the input and retry";display();
    }
  }
  function send(peer,type,value){
    if(socket.connected && peers.get(peer.id)===peer)socket.emit("voice:signal",{to:peer.id,token:peer.token,type,value});
  }
  function retry(peer){
    if(peer.retry || peers.get(peer.id)!==peer)return;
    peer.stalled=true;display();
    if(performance.now()-(lastRetry.get(peer.id)??-Infinity)<30000)return;
    lastRetry.set(peer.id,performance.now());
    peer.retry=setTimeout(()=>{peer.retry=null;send(peer,"retry");},3600);
  }
  function connect(entry){
    const pc=new RTCPeerConnection({iceServers:ice});
    const peer={...entry,level:entry.gain,pc,gain:null,chain:Promise.resolve(),queued:[]};
    peers.set(entry.id,peer);
    peer.watchdog=setTimeout(()=>{peer.stalled=true;display();},9000);
    pc.addTrack(stream.getAudioTracks()[0],stream);
    pc.onicecandidate=e=>{if(e.candidate)send(peer,"candidate",e.candidate.toJSON());};
    pc.ontrack=e=>{
      const remote=new MediaStream([e.track]);
      peer.audio=document.createElement("audio");peer.audio.muted=true;peer.audio.autoplay=true;
      peer.audio.setAttribute("playsinline","");peer.audio.srcObject=remote;
      el("voiceAudio").append(peer.audio);peer.audio.play().catch(()=>{});
      peer.source=context.createMediaStreamSource(remote);
      peer.gain=context.createGain();peer.gain.gain.value=0;
      peer.source.connect(peer.gain).connect(context.destination);applyGain(peer);
    };
    pc.onconnectionstatechange=pc.oniceconnectionstatechange=()=>{
      display();
      if(pc.connectionState==="failed" || ["failed","disconnected"].includes(pc.iceConnectionState))retry(peer);
      else if(["connected","completed"].includes(pc.iceConnectionState)){clearTimeout(peer.retry);peer.retry=null;}
    };
    if(entry.offer)peer.chain=(async()=>{
      await pc.setLocalDescription(await pc.createOffer());send(peer,"offer",pc.localDescription.sdp);
    })().catch(()=>retry(peer));
    return peer;
  }
  socket.on("voice:ice",value=>{ice=value;});
  socket.on("voice:peers",state=>{
    if(!stream || !wanted)return;
    lease=performance.now();channel=state.channel;
    let changed=false;
    for(const p of peers.values())if(!state.peers.some(q=>q.token===p.token)){remove(p);changed=true;}
    for(const entry of state.peers){
      let p=peers.get(entry.id);
      if(!p){p=connect(entry);changed=true;}
      if(p.level!==entry.gain){p.level=entry.gain;applyGain(p);}
    }
    if(changed)renderPeers();
    display();
  });
  socket.on("voice:signal",msg=>{
    const p=peers.get(msg.from);if(!p || p.token!==msg.token)return;
    p.chain=p.chain.then(async()=>{
      if(peers.get(p.id)!==p)return;
      if(msg.type==="candidate"){
        if(p.pc.remoteDescription)await p.pc.addIceCandidate(msg.value);else p.queued.push(msg.value);
      }else{
        await p.pc.setRemoteDescription({type:msg.type,sdp:msg.value});
        for(const c of p.queued.splice(0))await p.pc.addIceCandidate(c);
        if(msg.type==="offer"){await p.pc.setLocalDescription(await p.pc.createAnswer());send(p,"answer",p.pc.localDescription.sdp);}
      }
    }).catch(()=>retry(p));
  });
  function moderation(){
    const field=el("voiceModerate");field.replaceChildren();
    if(!roster || roster.host!==self)return;
    for(const p of roster.players.filter(p=>p.id!==self)){
      const label=document.createElement("label"),toggle=document.createElement("input");
      toggle.type="checkbox";toggle.checked=!!p.voiceBlocked;
      toggle.onchange=()=>socket.emit("voice:moderate",{id:p.id,blocked:toggle.checked});
      label.append(toggle," Block voice for "+p.name);field.append(label);
    }
  }
  socket.on("roster",r=>{
    if(roster && (r.round!==roster.round || r.phase!==roster.phase && ["results","lobby","hiding"].includes(r.phase)))clearPeers();
    const members=new Set(r.players.map(p=>p.id));
    for(const cache of [preferences,lastRetry])for(const id of cache.keys())if(!members.has(id))cache.delete(id);
    roster=r;moderation();
  });
  socket.on("voice:moderation",data=>{
    const p=roster?.players.find(p=>p.id===data.id);
    if(p){p.voiceBlocked=data.blocked;moderation();}
  });
  socket.on("disconnect",()=>{stop(true);self=null;roster=null;});
  el("voiceJoin").onclick=()=>wanted?stop():start();
  el("retryVoice").onclick=()=>{for(const p of peers.values())if(p.stalled)send(p,"retry");};
  el("resumeAudio").onclick=()=>context?.resume().then(display).catch(display);
  el("voiceMode").onchange=release;
  el("voiceMute").onchange=e=>{muted=e.target.checked;release();};
  el("voiceDeafen").onchange=e=>{deaf=e.target.checked;for(const p of peers.values())applyGain(p);};
  el("voiceVolume").oninput=()=>{for(const p of peers.values())applyGain(p);};
  const talk=el("talk");
  talk.onpointerdown=e=>{if(pointer!==null)return;e.preventDefault();talk.setPointerCapture(e.pointerId);pointer=e.pointerId;display();};
  talk.onpointerup=talk.onpointercancel=talk.onlostpointercapture=e=>{if(e.pointerId===pointer){pointer=null;display();}};
  addEventListener("keydown",e=>{
    if(e.code==="KeyT" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.("input,select,textarea,[contenteditable=true]")){
      keyHeld=true;display();
    }
  });
  addEventListener("keyup",e=>{if(e.code==="KeyT"){keyHeld=false;display();}});
  addEventListener("blur",release);
  document.addEventListener("visibilitychange",release);
  addEventListener("pagehide",()=>stop());
  setInterval(()=>{if(peers.size && performance.now()-lease>6000){clearPeers();if(socket.connected){socket.emit("voice:leave");socket.emit("voice:join");}}},1000);
  display();
  return {entered(id){self=id;moderation();if(wanted)start();},stop};
}
