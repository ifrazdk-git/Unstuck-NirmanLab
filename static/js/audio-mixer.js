(() => {
  const storageKey = "unstuck_audio_mixer_v1";
  const categories = [
    {
      name: "Lo-Fi",
      tracks: [
        { id: "lofi-mix", label: "Lo-Fi Mix", file: "lofi_mix.mp3" },
      ],
    },
    {
      name: "Nature",
      tracks: [
        { id: "nature-campfire", label: "Campfire", file: "Nature/public_sounds_nature_campfire.mp3" },
        { id: "nature-river", label: "River", file: "Nature/public_sounds_nature_river.mp3" },
        { id: "nature-waterfall", label: "Waterfall", file: "Nature/public_sounds_nature_waterfall.mp3" },
        { id: "nature-waves", label: "Waves", file: "Nature/public_sounds_nature_waves.mp3" },
      ],
    },
    {
      name: "Places",
      tracks: [
        { id: "places-airport", label: "Airport", file: "Places/public_sounds_places_airport.mp3" },
        { id: "places-cafe", label: "Cafe", file: "Places/public_sounds_places_cafe.mp3" },
        { id: "places-office", label: "Office", file: "Places/public_sounds_places_office.mp3" },
        { id: "places-restaurant", label: "Restaurant", file: "Places/public_sounds_places_restaurant.mp3" },
        { id: "places-heavy-rain", label: "Heavy Rain", file: "Places/public_sounds_rain_heavy-rain.mp3" },
        { id: "places-light-rain", label: "Light Rain", file: "Places/public_sounds_rain_light-rain.mp3" },
        { id: "places-rain-on-leaves", label: "Rain on Leaves", file: "Places/public_sounds_rain_rain-on-leaves.mp3" },
        { id: "places-thunder", label: "Thunder", file: "Places/public_sounds_rain_thunder.mp3" },
      ],
    },
    {
      name: "Noise",
      tracks: [
        { id: "noise-brown", label: "Brown Noise", file: "Noise/public_sounds_noise_brown-noise.wav" },
        { id: "noise-pink", label: "Pink Noise", file: "Noise/public_sounds_noise_pink-noise.wav" },
        { id: "noise-white", label: "White Noise", file: "Noise/public_sounds_noise_white-noise.wav" },
      ],
    },
  ];

  const tracks = categories.flatMap((category) => category.tracks);
  const validTrackIds = new Set(tracks.map((track) => track.id));
  const root = document.getElementById("global-audio");
  if (!root || root.dataset.audioInitialized === "true") {
    return;
  }
  root.dataset.audioInitialized = "true";

  const audioBase = root.dataset.audioBase;
  if (!audioBase) {
    console.error("The global audio mixer is missing its audio asset base URL.");
    return;
  }
  const audioBaseUrl = new URL(audioBase, window.location.href);

  let masterVolume = 50;
  const trackVolumes = Object.fromEntries(tracks.map((track) => [track.id, 30]));
  const selectedTrackIds = new Set();
  const resumeTrackIds = new Set();
  let preferencesWritable = true;
  let panelOpen = false;
  let status = null;
  const trackElements = new Map();

  function setStatus(message) {
    if (status) {
      status.textContent = message;
    }
  }

  function readPreferences() {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        return;
      }

      const saved = JSON.parse(raw);
      if (!saved || saved.version !== 1 || typeof saved !== "object") {
        throw new TypeError("Saved audio preferences have an invalid format.");
      }
      if (Number.isFinite(saved.masterVolume) && saved.masterVolume >= 0 && saved.masterVolume <= 100) {
        masterVolume = Math.round(saved.masterVolume);
      }
      if (saved.trackVolumes && typeof saved.trackVolumes === "object") {
        tracks.forEach((track) => {
          const value = saved.trackVolumes[track.id];
          if (Number.isFinite(value) && value >= 0 && value <= 100) {
            trackVolumes[track.id] = Math.round(value);
          }
        });
      }
      if (Array.isArray(saved.selectedTracks)) {
        saved.selectedTracks.forEach((id) => {
          if (validTrackIds.has(id)) {
            selectedTrackIds.add(id);
          }
        });
      }
      const savedResumeTracks = Array.isArray(saved.resumeTracks)
        ? saved.resumeTracks
        : Array.from(selectedTrackIds);
      savedResumeTracks.forEach((id) => {
        if (validTrackIds.has(id)) {
          resumeTrackIds.add(id);
        }
      });
    } catch (error) {
      preferencesWritable = false;
      setStatus("Audio preferences could not be read or saved in this browser.");
      console.warn("The audio mixer could not read saved preferences.", error);
    }
  }

  function savePreferences() {
    if (!preferencesWritable) {
      return;
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({
        version: 1,
        masterVolume,
        trackVolumes,
        selectedTracks: Array.from(selectedTrackIds),
        resumeTracks: Array.from(resumeTrackIds),
      }));
    } catch (error) {
      preferencesWritable = false;
      setStatus("Audio preferences could not be saved in this browser.");
      console.warn("The audio mixer could not save preferences.", error);
    }
  }

  function element(tagName, className, text) {
    const node = document.createElement(tagName);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function svgIcon(pathData, viewBox = "0 0 24 24") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathData);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.7");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function createRange(label, initialValue, className) {
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = "100";
    input.step = "1";
    input.value = String(initialValue);
    input.setAttribute("aria-label", label);
    input.className = className || "";
    updateRangeFill(input);
    return input;
  }

  function updateRangeFill(input) {
    input.style.setProperty("--range-progress", `${input.value}%`);
  }

  function makePlayPauseIcon(playing) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", playing ? "M6.5 4.5v11m7-11v11" : "m7 4.5 8 5.5-8 5.5z");
    path.setAttribute("fill", playing ? "none" : "currentColor");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.7");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  const toggleButton = element("button", "audio-mixer-toggle");
  toggleButton.type = "button";
  toggleButton.setAttribute("aria-label", "Open Sound Mixer");
  toggleButton.setAttribute("aria-expanded", "false");
  toggleButton.setAttribute("aria-controls", "audio-mixer-panel");
  const musicIcon = svgIcon("M9 18V5l11-2v13M9 9l11-2M6 21a3 2 0 1 1 0-4 3 2 0 0 1 0 4Zm11-2a3 2 0 1 1 0-4 3 2 0 0 1 0 4Z");
  musicIcon.classList.add("audio-music-icon");
  toggleButton.append(musicIcon);
  const equaliser = element("span", "audio-equaliser");
  equaliser.setAttribute("aria-hidden", "true");
  for (let index = 0; index < 4; index += 1) {
    equaliser.append(element("span"));
  }
  toggleButton.append(equaliser);

  const panel = element("section", "audio-mixer-panel");
  panel.id = "audio-mixer-panel";
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-labelledby", "audio-mixer-heading");
  panel.setAttribute("aria-hidden", "true");
  panel.inert = true;
  const header = element("header", "audio-mixer-header");
  header.append(element("h2", "", "Sound Mixer"));
  header.firstElementChild.id = "audio-mixer-heading";
  const closeButton = element("button", "audio-mixer-close");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Close Sound Mixer");
  closeButton.append(svgIcon("m6 6 12 12M18 6 6 18"));
  header.append(closeButton);

  const content = element("div", "audio-mixer-content");
  const masterControl = element("div", "audio-master-control");
  const masterLabel = element("label", "", "Master volume");
  const masterInput = createRange("Master volume", masterVolume);
  masterInput.id = "audio-master-volume";
  masterLabel.htmlFor = masterInput.id;
  const masterValue = element("output", "audio-master-value", `${masterVolume}%`);
  masterValue.htmlFor = masterInput.id;
  masterControl.append(masterLabel, masterValue, masterInput);
  content.append(masterControl);

  const actions = element("div", "audio-mixer-actions");
  const pauseResumeButton = element("button", "audio-mixer-action");
  pauseResumeButton.type = "button";
  const stopButton = element("button", "audio-mixer-action secondary", "Stop All");
  stopButton.type = "button";
  actions.append(pauseResumeButton, stopButton);
  status = element("p", "audio-mixer-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  readPreferences();
  masterInput.value = String(masterVolume);
  masterValue.value = `${masterVolume}%`;
  masterValue.textContent = `${masterVolume}%`;
  updateRangeFill(masterInput);

  function createAudio(track) {
    if (track.audio) {
      return track.audio;
    }
    const audio = new Audio();
    audio.preload = "none";
    audio.loop = true;
    audio.src = new URL(track.file.split("/").map(encodeURIComponent).join("/"), audioBaseUrl).href;
    audio.addEventListener("play", updatePlaybackControls);
    audio.addEventListener("pause", updatePlaybackControls);
    audio.addEventListener("error", () => {
      resumeTrackIds.delete(track.id);
      savePreferences();
      setStatus(`${track.label} could not be loaded. Check that the audio file is available.`);
      updateTrackControl(track);
    });
    track.audio = audio;
    applyTrackVolume(track);
    return audio;
  }

  function isPlaying(track) {
    return Boolean(track.audio && !track.audio.paused && !track.audio.ended);
  }

  function applyTrackVolume(track) {
    if (track.audio) {
      track.audio.volume = (masterVolume / 100) * (trackVolumes[track.id] / 100);
    }
  }

  function updateTrackControl(track) {
    const controls = trackElements.get(track.id);
    if (!controls) {
      return;
    }
    const playing = isPlaying(track);
    controls.row.classList.toggle("is-playing", playing);
    controls.row.classList.toggle("is-selected", selectedTrackIds.has(track.id));
    controls.playButton.replaceChildren(makePlayPauseIcon(playing));
    controls.playButton.setAttribute("aria-label", `${playing ? "Pause" : "Play"} ${track.label}`);
    controls.volume.value = String(trackVolumes[track.id]);
    controls.volumeValue.textContent = `${trackVolumes[track.id]}%`;
    updateRangeFill(controls.volume);
  }

  function updatePlaybackControls() {
    const playingTracks = tracks.some(isPlaying);
    toggleButton.classList.toggle("has-playing", playingTracks);
    toggleButton.setAttribute("aria-label", `${panelOpen ? "Close" : "Open"} Sound Mixer`);
    pauseResumeButton.textContent = playingTracks ? "Pause All" : "Resume All";
    pauseResumeButton.disabled = !playingTracks && resumeTrackIds.size === 0;
    tracks.forEach(updateTrackControl);
  }

  function playTrack(track) {
    selectedTrackIds.add(track.id);
    resumeTrackIds.add(track.id);
    savePreferences();
    const audio = createAudio(track);
    track.playRequestId = (track.playRequestId || 0) + 1;
    const requestId = track.playRequestId;
    applyTrackVolume(track);
    try {
      const playRequest = audio.play();
      if (playRequest && typeof playRequest.catch === "function") {
        playRequest.catch((error) => {
          if (track.playRequestId !== requestId) {
            return;
          }
          if (selectedTrackIds.has(track.id)) {
            resumeTrackIds.delete(track.id);
            savePreferences();
            setStatus(`${track.label} could not start: ${error.message || "playback was blocked"}.`);
          }
          updatePlaybackControls();
        });
      }
    } catch (error) {
      if (track.playRequestId !== requestId) {
        return;
      }
      resumeTrackIds.delete(track.id);
      savePreferences();
      setStatus(`${track.label} could not start: ${error.message || "playback failed"}.`);
      updatePlaybackControls();
    }
    updatePlaybackControls();
  }

  function pauseTrack(track) {
    if (track.audio && isPlaying(track)) {
      track.playRequestId = (track.playRequestId || 0) + 1;
      resumeTrackIds.delete(track.id);
      track.audio.pause();
      savePreferences();
    }
    updatePlaybackControls();
  }

  function createTrackRow(track) {
    const row = element("div", "audio-track");
    row.dataset.audioTrack = track.id;
    const playButton = element("button", "audio-track-toggle");
    playButton.type = "button";
    playButton.setAttribute("aria-label", `Play ${track.label}`);
    playButton.append(makePlayPauseIcon(false));

    const nameWrap = element("div", "audio-track-name-wrap");
    const indicator = element("span", "audio-track-indicator");
    indicator.setAttribute("aria-hidden", "true");
    nameWrap.append(element("span", "audio-track-name", track.label), indicator);

    const volumeWrap = element("div", "audio-track-volume");
    const volume = createRange(`${track.label} volume`, trackVolumes[track.id]);
    const volumeValue = element("output", "audio-track-volume-value", `${trackVolumes[track.id]}%`);
    volumeWrap.append(volume, volumeValue);
    row.append(playButton, nameWrap, volumeWrap);
    trackElements.set(track.id, { row, playButton, volume, volumeValue });

    playButton.addEventListener("click", () => {
      if (isPlaying(track)) {
        pauseTrack(track);
      } else {
        setStatus("");
        playTrack(track);
      }
    });
    volume.addEventListener("input", () => {
      trackVolumes[track.id] = Number(volume.value);
      volumeValue.textContent = `${volume.value}%`;
      updateRangeFill(volume);
      applyTrackVolume(track);
      savePreferences();
    });
    return row;
  }

  categories.forEach((category, index) => {
    const details = element("details", "audio-category");
    details.open = index === 0;
    const summary = element("summary", "audio-category-summary", category.name);
    const list = element("div", "audio-track-list");
    category.tracks.forEach((track) => list.append(createTrackRow(track)));
    details.append(summary, list);
    content.append(details);
  });

  function setPanelOpen(open, restoreFocus = false) {
    panelOpen = open;
    panel.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    panel.inert = !open;
    toggleButton.setAttribute("aria-expanded", String(open));
    toggleButton.setAttribute("aria-label", `${open ? "Close" : "Open"} Sound Mixer`);
    if (restoreFocus) {
      toggleButton.focus();
    } else if (open) {
      closeButton.focus();
    }
  }

  toggleButton.addEventListener("click", () => setPanelOpen(!panelOpen));
  closeButton.addEventListener("click", () => setPanelOpen(false, true));
  masterInput.addEventListener("input", () => {
    masterVolume = Number(masterInput.value);
    masterValue.value = `${masterVolume}%`;
    masterValue.textContent = `${masterVolume}%`;
    updateRangeFill(masterInput);
    tracks.forEach(applyTrackVolume);
    savePreferences();
  });

  pauseResumeButton.addEventListener("click", () => {
    if (tracks.some(isPlaying)) {
      resumeTrackIds.clear();
      const playingTracks = tracks.filter(isPlaying);
      playingTracks.forEach((track) => resumeTrackIds.add(track.id));
      playingTracks.forEach((track) => {
        track.playRequestId = (track.playRequestId || 0) + 1;
        track.audio.pause();
      });
      savePreferences();
      updatePlaybackControls();
      return;
    }
    setStatus("");
    tracks.filter((track) => resumeTrackIds.has(track.id)).forEach(playTrack);
  });

  stopButton.addEventListener("click", () => {
    tracks.forEach((track) => {
      if (track.audio) {
        track.playRequestId = (track.playRequestId || 0) + 1;
        track.audio.pause();
        try {
          track.audio.currentTime = 0;
        } catch (error) {
          console.warn(`Could not reset ${track.label} playback position.`, error);
        }
      }
    });
    selectedTrackIds.clear();
    resumeTrackIds.clear();
    savePreferences();
    setStatus("");
    updatePlaybackControls();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panelOpen) {
      setPanelOpen(false, true);
    }
  });

  panel.append(header, content, status, actions);
  root.append(panel, toggleButton);
  if (resumeTrackIds.size > 0) {
    setStatus("Your previous mix is ready. Select Resume All to listen.");
  }
  updatePlaybackControls();
})();
