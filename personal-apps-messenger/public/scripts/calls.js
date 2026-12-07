// Аудиозвонки между друзьями: сигналы через Socket.IO, звук напрямую через WebRTC
const Calls = (() => {
  // Публичный STUN-сервер помогает устройствам найти друг друга в обычных сетях
  let ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
  const END_TEXTS = {
    rejected: 'Собеседник отклонил звонок',
    timeout: 'Нет ответа',
    disconnected: 'Связь с собеседником потеряна',
    ended: 'Звонок завершён'
  };

  let socket = null;
  let pc = null;
  let localStream = null;
  let callId = null;
  let role = null;
  let peerName = '';
  let pendingCandidates = [];
  const ui = {};

  function setStatus(text) {
    ui.status.textContent = text;
  }

  function showCallBar(name, status) {
    ui.name.textContent = name;
    setStatus(status);
    ui.bar.classList.remove('hidden');
  }

  function resetCall() {
    if (pc) {
      pc.close();
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      localStream = null;
    }
    ui.remote.srcObject = null;
    ui.bar.classList.add('hidden');
    ui.incoming.classList.add('hidden');
    ui.mute.textContent = 'Выключить микрофон';
    callId = null;
    role = null;
    peerName = '';
    pendingCandidates = [];
  }

  async function getMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Звонки работают только по HTTPS или на localhost');
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }

  function createPeer() {
    pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('call:signal', { callId, data: { candidate: event.candidate } });
      }
    };
    pc.ontrack = (event) => {
      ui.remote.srcObject = event.streams[0];
    };
    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === 'connected') setStatus('В разговоре');
      if (pc.connectionState === 'failed') endCall();
    };
  }

  async function flushCandidates() {
    for (const candidate of pendingCandidates) {
      await pc.addIceCandidate(candidate);
    }
    pendingCandidates = [];
  }

  async function startCall(userId, name) {
    if (callId) {
      alert('Вы уже в звонке');
      return;
    }
    try {
      localStream = await getMicrophone();
    } catch (error) {
      alert(error.message);
      return;
    }

    role = 'caller';
    showCallBar(name, 'Вызов…');
    socket.emit('call:invite', { to: userId }, (response) => {
      if (response.error) {
        alert(response.error);
        resetCall();
        return;
      }
      callId = response.callId;
    });
  }

  async function acceptCall() {
    const id = callId;
    if (!id) return;
    ui.incoming.classList.add('hidden');
    try {
      localStream = await getMicrophone();
    } catch (error) {
      socket.emit('call:reject', { callId: id });
      resetCall();
      alert(error.message);
      return;
    }
    role = 'callee';
    showCallBar(peerName, 'Соединение…');
    socket.emit('call:accept', { callId: id });
  }

  function rejectCall() {
    if (callId) socket.emit('call:reject', { callId });
    resetCall();
  }

  function endCall() {
    if (callId) socket.emit('call:end', { callId });
    resetCall();
  }

  function toggleMute() {
    if (!localStream) return;
    const track = localStream.getAudioTracks()[0];
    track.enabled = !track.enabled;
    ui.mute.textContent = track.enabled ? 'Выключить микрофон' : 'Включить микрофон';
  }

  function bindSocket(s) {
    socket = s;

    socket.on('call:incoming', ({ callId: id, from }) => {
      if (callId) {
        socket.emit('call:reject', { callId: id });
        return;
      }
      callId = id;
      role = 'callee';
      peerName = from;
      ui.incomingName.textContent = from;
      ui.incoming.classList.remove('hidden');
    });

    // Звонящий получил согласие и отправляет предложение
    socket.on('call:accepted', async ({ callId: id }) => {
      if (id !== callId || role !== 'caller') return;
      createPeer();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('call:signal', { callId, data: { type: 'offer', sdp: pc.localDescription.sdp } });
      setStatus('Соединение…');
    });

    socket.on('call:signal', async ({ callId: id, data }) => {
      if (id !== callId) return;

      if (data.type === 'offer') {
        if (!pc) createPeer();
        await pc.setRemoteDescription(data);
        await flushCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('call:signal', { callId, data: { type: 'answer', sdp: pc.localDescription.sdp } });
        return;
      }

      if (data.type === 'answer') {
        await pc.setRemoteDescription(data);
        await flushCandidates();
        return;
      }

      if (data.candidate) {
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(data.candidate);
        } else {
          pendingCandidates.push(data.candidate);
        }
      }
    });

    socket.on('call:ended', ({ callId: id, reason }) => {
      if (id !== callId) return;
      resetCall();
      alert(END_TEXTS[reason] || 'Звонок завершён');
    });
  }

  function init(s) {
    // Серверы для звонков берём с сервера, там может быть настроен TURN
    api('/api/calls/ice').then((data) => { ICE_SERVERS = data.iceServers; }).catch(() => {});

    ui.incoming = document.getElementById('incomingCall');
    ui.incomingName = document.getElementById('incomingName');
    ui.bar = document.getElementById('callBar');
    ui.name = document.getElementById('callName');
    ui.status = document.getElementById('callStatus');
    ui.mute = document.getElementById('muteCallBtn');
    ui.remote = document.getElementById('remoteAudio');

    document.getElementById('acceptCallBtn').addEventListener('click', acceptCall);
    document.getElementById('rejectCallBtn').addEventListener('click', rejectCall);
    document.getElementById('endCallBtn').addEventListener('click', endCall);
    ui.mute.addEventListener('click', toggleMute);

    bindSocket(s);
  }

  return { init, startCall };
})();
