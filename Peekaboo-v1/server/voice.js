import {createHmac, randomUUID} from "node:crypto";

const radius = 12;
function channel(room, player) {
  if (!player?.socket || !player.voiceOn || player.voiceBlocked ||
      !["hiding","seeking"].includes(room.phase) ||
      !["active","jailed"].includes(player.status)) return null;
  return ["hider","seeker"].includes(player.role) ? player.role : null;
}

export function volumeBetween(room, a, b) {
  const role = channel(room,a);
  if (!role || a === b || role !== channel(room,b)) return 0;
  if (role === "seeker") return 1;
  const distance = Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  return distance < radius ? Math.max(.02, Math.round(20*(1-distance/radius))/20) : 0;
}

function iceServers(id) {
  const urls = (key) => (process.env[key] || "").split(",").map(s=>s.trim()).filter(Boolean);
  const stun = urls("VOICE_STUN_URLS");
  const turn = urls("VOICE_TURN_URLS");
  const result = stun.length ? [{urls:stun}] : [];
  if (turn.length && process.env.VOICE_TURN_SECRET) {
    const username = Math.floor(Date.now()/1000+3600)+":"+id;
    result.push({urls:turn, username, credential:createHmac("sha1",process.env.VOICE_TURN_SECRET).update(username).digest("base64")});
  }
  return result;
}

const keyOf = (a,b) => [a.id,b.id].sort().join("/");
export function syncVoice(room, now=Date.now()) {
  if(!room.voiceLinks)return;
  const users = [...room.players.values()].filter(p=>p.voiceOn && p.socket);
  if (!users.length) {room.voiceLinks=null;return;}
  const links = room.voiceLinks;
  const active = new Set(), lists = new Map(users.map(p=>[p,[]]));
  for (const [i,a] of users.entries()) for (const b of users.slice(i+1)) {
    const gain = volumeBetween(room,a,b);
    if (!gain) continue;
    const key = keyOf(a,b);
    active.add(key);
    let link = links.get(key);
    if (!link || link.round!==room.round || link.role!==a.role) {
      link={token:randomUUID(),round:room.round,role:a.role,created:now};
      links.set(key,link);
    }
    for (const [p,q] of [[a,b],[b,a]])
      lists.get(p).push({id:q.id,name:q.name,token:link.token,offer:p.id<q.id,gain});
  }
  for (const key of links.keys()) if (!active.has(key)) links.delete(key);
  for (const p of users) {
    const peers=lists.get(p);
    if(peers.length && now-(p.iceIssued??0)>2700000){p.socket.emit("voice:ice",iceServers(p.id));p.iceIssued=now;}
    const voiceChannel = channel(room,p) || (p.voiceBlocked?"blocked":"off");
    const signature=voiceChannel+"|"+peers.map(q=>q.token+":"+q.gain).join(",");
    if (p.voiceSignature===signature && now-p.voiceSent<2000) continue;
    p.voiceSignature=signature;p.voiceSent=now;
    p.socket.emit("voice:peers",{channel:voiceChannel,peers});
  }
}
export function endVoice(room,p) {
  p.voiceOn=false;p.voiceSignature=null;
  syncVoice(room);
}

export function bindVoice(socket, session) {
  const current=()=>{const {room,p}=session();return p?.socket===socket?{room,p}:{};};
  socket.on("voice:join",()=>{
    const {room,p}=current();if(!p || p.voiceOn)return;
    room.voiceLinks??=new Map();
    p.voiceOn=true;p.voiceSignature=null;
    p.iceIssued=0;
    syncVoice(room);
  });
  socket.on("voice:leave",()=>{const {room,p}=current();if(p)endVoice(room,p);});
  socket.on("voice:moderate",data=>{
    const {room,p}=current();if(!p || room.host!==p.id || typeof data?.blocked!=="boolean")return;
    const target=room.players.get(data.id);if(!target || target===p)return;
    if(!!target.voiceBlocked===data.blocked)return;
    target.voiceBlocked=data.blocked;syncVoice(room);
    for(const member of room.players.values()) member.socket?.emit("voice:moderation",{id:target.id,blocked:data.blocked});
  });
  socket.on("voice:signal",data=>{
    const {room,p}=current();if(!p || !data || typeof data.to!=="string")return;
    const q=room.players.get(data.to);
    if(!q || !volumeBetween(room,p,q))return;
    const key=keyOf(p,q),link=room.voiceLinks?.get(key);
    if(!link || link.token!==data.token || link.role!==p.role || link.round!==room.round)return;
    const {type,value}=data;
    if(type==="retry"){
      if(Date.now()-link.created<3000)return;
      room.voiceLinks.delete(key);syncVoice(room);return;
    }
    let payload;
    if(type==="candidate"){
      if(typeof value?.candidate!=="string" || value.candidate.length>1500 ||
         (value.sdpMid!=null && (typeof value.sdpMid!=="string" || value.sdpMid.length>32)) ||
         (value.sdpMLineIndex!=null && value.sdpMLineIndex!==0))return;
      payload={candidate:value.candidate,sdpMid:value.sdpMid,sdpMLineIndex:value.sdpMLineIndex};
    }else{
      if(type!==(p.id<q.id?"offer":"answer") || typeof value!=="string" || value.length>3600 ||
         !/^v=0\r?\n/.test(value) || !/^m=audio /m.test(value) || /^m=(?!audio )/m.test(value))return;
      if(value.match(/^m=/gm)?.length!==1 || link[type] || (type==="answer" && !link.offer))return;
      link[type]=true;
      payload=value;
    }
    q.socket.emit("voice:signal",{from:p.id,token:link.token,type,value:payload});
  });
}
