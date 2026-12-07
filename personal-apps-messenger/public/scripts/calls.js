// Аудиозвонки между друзьями: сигналы через Socket.IO, звук напрямую через WebRTC
const Calls = (() => {
  let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  const END_TEXTS = {
    rejected: 'Собеседник отклонил звонок',
    timeout: 'Нет ответа',
    disconnected: 'Связь с собеседником потеряна',
    ended: ''
  };

  let socket = null;
  let pc = null;
  let localStream = null;
  let callId = null;
  let role = null;
  let peerName = '';
  let pendingCandidates = [];
  let ringTimer = null;
  let ringContext = null;
  let timerId = null;
  let startedAt = 0;
  let micOn = true;
  let speakerOn = true;
  const ui = {};

  const pad = (n) => String(n).padStart(2, '0');

  function initials(name) {
    return name.split(' ').filter(Boolean).map((word) => word[0]).join('').slice(0, 2).toUpperCase();
  }

  function setStatus(text) {
    ui.status.textContent = text;
    if (ui.banner) ui.banner.textContent = (peerName ? peerName + ' · ' : '') + text;
  }

  function openScreen(name, status, incoming) {
    ui.name.textContent = name;
    ui.avatar.textContent = initials(name);
    setStatus(status);
    ui.screen.classList.remove('hidden');
    ui.screen.style.display = 'flex';
    ui.incoming.classList.toggle('hidden', !incoming);
    ui.active.classList.toggle('hidden', incoming);
    ui.banner.classList.remove('hidden');
    ui.banner.classList.toggle('incoming', incoming);
  }

  // Мелодия входящего звонка: два коротких тона, повтор каждые 2 секунды
  function startRinging() {
    stopRinging();
    const ring = () => {
      try {
        if (!ringContext) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          ringContext = new AudioCtx();
        }
        if (ringContext.state === 'suspended') ringContext.resume();
        [440, 520].forEach((frequency, index) => {
          const oscillator = ringContext.createOscillator();
          const gain = ringContext.createGain();
          oscillator.frequency.value = frequency;
          gain.gain.value = 0.15;
          oscillator.connect(gain);
          gain.connect(ringContext.destination);
          const start = ringContext.currentTime + index * 0.35;
          oscillator.start(start);
          oscillator.stop(start + 0.3);
        });
      } catch (error) {
        // Звук может быть заблокирован браузером до первого нажатия на странице
      }
      if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
    };
    ring();
    ringTimer = setInterval(ring, 2000);
  }

  function stopRinging() {
    if (ringTimer) {
      clearInterval(ringTimer);
      ringTimer = null;
    }
    if (ringContext) {
      ringContext.close().catch(() => {});
      ringContext = null;
    }
    if (navigator.vibrate) navigator.vibrate(0);
  }

  function startTimer() {
    stopTimer();
    startedAt = Date.now();
    timerId = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setStatus(`${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`);
    }, 1000);
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateButtons() {
    ui.mute.innerHTML = micOn ? ICONS.mic : ICONS.micOff;
    ui.speaker.innerHTML = speakerOn ? ICONS.speaker : ICONS.speakerOff;
  }

  function resetCall() {
    stopRinging();
    stopTimer();
    if (pc) {
      pc.close();
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      localStream = null;
    }
    ui.remote.srcObject = null;
    ui.remote.muted = false;
    ui.screen.classList.add('hidden');
    ui.screen.style.display = '';
    ui.banner.classList.add('hidden');
    callId = null;
    role = null;
    peerName = '';
    pendingCandidates = [];
    micOn = true;
    speakerOn = true;
    updateButtons();
  }

  async function getMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Звонки работают только по HTTPS или на localhost');
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }

  function createPeer() {
    pc = new RTCPeerConnection({ iceServers });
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
      if (pc.connectionState === 'connected') {
        stopRinging();
        startTimer();
      }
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
    peerName = name;
    openScreen(name, 'Вызов…', false);
    if (!socket || !socket.connected) {
      setStatus('Нет связи с сервером');
      console.warn('Звонок: сокет не подключён');
      return;
    }
    // Ждём ответ сервера не дольше 8 секунд, иначе показываем причину
    socket.timeout(8000).emit('call:invite', { to: userId }, (err, response) => {
      if (err) {
        setStatus('Сервер не ответил на вызов');
        console.warn('Звонок: сервер не ответил', err);
        return;
      }
      if (!response || response.error) {
        console.warn('Звонок: ошибка сервера', response);
        alert(response ? response.error : 'Ошибка звонка');
        resetCall();
        return;
      }
      callId = response.callId;
      console.log('Звонок: вызов отправлен', callId);
    });
  }

  async function acceptCall() {
    const id = callId;
    if (!id) return;
    stopRinging();
    try {
      localStream = await getMicrophone();
    } catch (error) {
      socket.emit('call:reject', { callId: id });
      resetCall();
      alert(error.message);
      return;
    }
    role = 'callee';
    openScreen(peerName, 'Соединение…', false);
    socket.emit('call:accept', { callId: id });
  }

  function rejectCall() {
    stopRinging();
    if (callId) socket.emit('call:reject', { callId });
    resetCall();
  }

  function endCall() {
    if (callId) socket.emit('call:end', { callId });
    resetCall();
  }

  function toggleMic() {
    if (!localStream) return;
    micOn = !micOn;
    localStream.getAudioTracks().forEach((track) => { track.enabled = micOn; });
    updateButtons();
  }

  function toggleSpeaker() {
    speakerOn = !speakerOn;
    ui.remote.muted = !speakerOn;
    updateButtons();
  }

  function bindSocket(s) {
    socket = s;

    socket.on('connect', () => console.log('Звонок: сокет подключён'));
    socket.on('connect_error', (error) => {
      console.warn('Звонок: ошибка подключения к серверу', error.message);
      if (ui.banner) setStatus('Нет связи с сервером');
    });

    socket.on('call:incoming', ({ callId: id, from }) => {
      if (callId) {
        socket.emit('call:reject', { callId: id });
        return;
      }
      callId = id;
      role = 'callee';
      peerName = from;
      openScreen(from, 'Входящий звонок', true);
      startRinging();
    });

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
      const text = END_TEXTS[reason];
      resetCall();
      if (text) alert(text);
    });
  }

  function init(s) {
    ui.banner = document.getElementById('callBanner');
    ui.banner.addEventListener('click', () => {
      ui.screen.classList.remove('hidden');
      ui.screen.style.display = 'flex';
    });
    ui.screen = document.getElementById('callScreen');
    ui.incoming = document.getElementById('incomingActions');
    ui.active = document.getElementById('activeActions');
    ui.avatar = document.getElementById('callAvatar');
    ui.name = document.getElementById('callName');
    ui.status = document.getElementById('callStatus');
    ui.remote = document.getElementById('remoteAudio');
    ui.accept = document.getElementById('acceptCallBtn');
    ui.reject = document.getElementById('rejectCallBtn');
    ui.mute = document.getElementById('muteCallBtn');
    ui.speaker = document.getElementById('speakerBtn');
    ui.end = document.getElementById('endCallBtn');

    ui.accept.innerHTML = ICONS.phone;
    ui.reject.innerHTML = ICONS.phone;
    ui.end.innerHTML = ICONS.phone;
    updateButtons();

    ui.accept.addEventListener('click', acceptCall);
    ui.reject.addEventListener('click', rejectCall);
    ui.end.addEventListener('click', endCall);
    ui.mute.addEventListener('click', toggleMic);
    ui.speaker.addEventListener('click', toggleSpeaker);

    api('/api/calls/ice').then((data) => { iceServers = data.iceServers; }).catch(() => {});
    bindSocket(s);
  }

  return { init, startCall };
})();
