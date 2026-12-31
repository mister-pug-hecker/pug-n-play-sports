(() => {
  const DUALSENSE_FILTER = { vendorId: 0x054c, productId: 0x0ce6 };

  const ds = {
    device: null,
    connected: false,
    stickX: 0,
    stickY: 0,
    rightStickX: 0,
    rightStickY: 0,
    dpadX: 0,
    dpadY: 0,
    dpadLeft: false,
    dpadRight: false,
    r2: 0,
    cross: false,
    circle: false,
    square: false,
    triangle: false,
    gyroZ: 0,
    accelY: 0,
    peakSwing: 0,
    wasGripping: false
  };

  const dsFeedback = {
    r: 0,
    g: 160,
    b: 255,
    left: 0,
    right: 0,
    rolling: false,
    rollLeft: 18,
    rollRight: 32,
    lastSent: 0,
    rumbleTimeout: null,
    isBluetooth: false,
    initialized: false,
    outputBlocked: false
  };

  const crc32Table = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function calcDualSenseCRC32(reportId, payloadBytes) {
    let crc = 0xffffffff;
    crc = crc32Table[(crc ^ reportId) & 0xff] ^ (crc >>> 8);
    for (let i = 0; i < payloadBytes.length; i++) {
      crc = crc32Table[(crc ^ payloadBytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function updateUI(connected) {
    const badge = document.getElementById('connBadge');
    const btn = document.getElementById('connectBtn');
    if (badge) {
      badge.textContent = connected ? 'CONNECTED' : 'DISCONNECTED';
      badge.classList.toggle('on', connected);
    }
    if (btn) {
      btn.textContent = connected ? 'PS5 Connected ✓' : 'Connect PS5 Controller';
      btn.style.background = connected ? '#15803d' : '#16a34a';
    }
  }

  function applyBaseRumbleFromState() {
    if (dsFeedback.rolling) {
      dsFeedback.left = dsFeedback.rollLeft;
      dsFeedback.right = dsFeedback.rollRight;
    } else {
      dsFeedback.left = 0;
      dsFeedback.right = 0;
    }
  }

  async function sendDualSenseOutput(force = false) {
    if (dsFeedback.outputBlocked || !ds.device || !ds.device.opened) return;
    const now = performance.now();
    if (!force && now - dsFeedback.lastSent < 25) return;
    dsFeedback.lastSent = now;

    try {
      if (!dsFeedback.isBluetooth) {
        const data = new Uint8Array(47);
        data[0] = 0x03;
        data[1] = 0x04;
        data[2] = dsFeedback.right;
        data[3] = dsFeedback.left;
        data[44] = dsFeedback.r;
        data[45] = dsFeedback.g;
        data[46] = dsFeedback.b;
        await ds.device.sendReport(0x02, data);
      } else {
        const payload = new Uint8Array(78);
        payload[0] = 0x02;
        payload[1] = 0x03;
        payload[2] = 0x04;
        payload[3] = dsFeedback.right;
        payload[4] = dsFeedback.left;
        payload[45] = dsFeedback.r;
        payload[46] = dsFeedback.g;
        payload[47] = dsFeedback.b;

        const crc = calcDualSenseCRC32(0x31, payload.subarray(0, 74));
        payload[74] = crc & 0xff;
        payload[75] = (crc >>> 8) & 0xff;
        payload[76] = (crc >>> 16) & 0xff;
        payload[77] = (crc >>> 24) & 0xff;
        await ds.device.sendReport(0x31, payload);
      }
    } catch (err) {
      if (err && err.name === 'NotAllowedError') {
        dsFeedback.outputBlocked = true;
      }
    }
  }

  function setDualSenseColor(r, g, b, force = false) {
    if (!force && dsFeedback.initialized && dsFeedback.r === r && dsFeedback.g === g && dsFeedback.b === b) {
      return;
    }
    dsFeedback.initialized = true;
    dsFeedback.r = r;
    dsFeedback.g = g;
    dsFeedback.b = b;
    sendDualSenseOutput(force);
  }

  function setDualSenseRolling(active, left = 18, right = 32) {
    const nextActive = Boolean(active);
    const nextLeft = Math.max(0, Math.min(255, left));
    const nextRight = Math.max(0, Math.min(255, right));

    const changed =
      dsFeedback.rolling !== nextActive ||
      dsFeedback.rollLeft !== nextLeft ||
      dsFeedback.rollRight !== nextRight;

    dsFeedback.rolling = nextActive;
    dsFeedback.rollLeft = nextLeft;
    dsFeedback.rollRight = nextRight;

    if (!changed) return;

    clearTimeout(dsFeedback.rumbleTimeout);
    applyBaseRumbleFromState();
    sendDualSenseOutput(true);
  }

  function pulseDualSenseRumble(left, right, durationMs = 180) {
    dsFeedback.left = Math.max(0, Math.min(255, left));
    dsFeedback.right = Math.max(0, Math.min(255, right));
    sendDualSenseOutput(true);

    clearTimeout(dsFeedback.rumbleTimeout);
    dsFeedback.rumbleTimeout = setTimeout(() => {
      applyBaseRumbleFromState();
      sendDualSenseOutput(true);
    }, durationMs);
  }

  function readInt16LE(view, offset) {
    return view.getInt16(offset, true);
  }

  function handleDualSenseReport(e) {
    const { data, reportId } = e;
    dsFeedback.isBluetooth = (reportId === 0x31);
    const base = reportId === 0x31 ? 1 : 0;
    if (data.byteLength < base + 10) return;

    const lx = (data.getUint8(base + 0) - 128) / 128;
    const ly = (data.getUint8(base + 1) - 128) / 128;
    const rx = (data.getUint8(base + 2) - 128) / 128;
    const ry = (data.getUint8(base + 3) - 128) / 128;

    ds.stickX = Math.abs(lx) > 0.16 ? lx : 0;
    ds.stickY = Math.abs(ly) > 0.16 ? ly : 0;
    ds.rightStickX = Math.abs(rx) > 0.16 ? rx : 0;
    ds.rightStickY = Math.abs(ry) > 0.16 ? ry : 0;

    if (data.byteLength > base + 5) {
      ds.r2 = data.getUint8(base + 5) / 255;
    }

    const btns = data.getUint8(base + 7);
    const hat = btns & 0x0f;
    ds.dpadY = (hat === 0 || hat === 1 || hat === 7) ? -1 : (hat === 3 || hat === 4 || hat === 5) ? 1 : 0;
    ds.dpadX = (hat === 1 || hat === 2 || hat === 3) ? 1 : (hat === 5 || hat === 6 || hat === 7) ? -1 : 0;
    ds.dpadLeft = ds.dpadX < 0;
    ds.dpadRight = ds.dpadX > 0;

    const prevCross = ds.cross;
    const prevCircle = ds.circle;
    const prevSquare = ds.square;
    const prevTriangle = ds.triangle;

    ds.cross = Boolean(btns & 0x20);
    ds.circle = Boolean(btns & 0x40);
    ds.square = Boolean(btns & 0x10);
    ds.triangle = Boolean(btns & 0x80);

    if (ds.cross && !prevCross) {
      window.dispatchEvent(new CustomEvent('dualsense:button', { detail: { button: 'cross' } }));
    }
    if (ds.circle && !prevCircle) {
      window.dispatchEvent(new CustomEvent('dualsense:button', { detail: { button: 'circle' } }));
    }
    if (ds.square && !prevSquare) {
      window.dispatchEvent(new CustomEvent('dualsense:button', { detail: { button: 'square' } }));
    }
    if (ds.triangle && !prevTriangle) {
      window.dispatchEvent(new CustomEvent('dualsense:button', { detail: { button: 'triangle' } }));
    }

    if (data.byteLength >= base + 27) {
      const imuOffset = base + 15;
      const rawGyroZ = readInt16LE(data, imuOffset + 4);
      const rawAccelY = readInt16LE(data, imuOffset + 8);
      const rawAccelZ = readInt16LE(data, imuOffset + 10);

      ds.gyroZ = Math.max(-1, Math.min(1, rawGyroZ / 16000));
      const accelMag = Math.hypot(rawAccelY, rawAccelZ);
      const swingForce = Math.min(1, Math.max(0, (Math.abs(accelMag - 8192) - 2500) / 14000));
      ds.accelY = swingForce;

      if (ds.r2 > 0.45) {
        ds.wasGripping = true;
        ds.peakSwing = Math.max(ds.peakSwing, swingForce);
      } else if (ds.wasGripping && ds.r2 < 0.2) {
        const hadSwing = ds.peakSwing > 0.12;
        const power = Math.max(0.45, ds.peakSwing);
        const spin = -ds.gyroZ * 0.85;
        ds.wasGripping = false;
        ds.peakSwing = 0;
        if (hadSwing) {
          window.dispatchEvent(new CustomEvent('dualsense:swing', { detail: { power, spin } }));
        }
      } else if (ds.r2 < 0.2) {
        ds.wasGripping = false;
        ds.peakSwing = 0;
      }
    }
  }

  async function attachDualSense(device) {
    if (!device) return;
    try {
      dsFeedback.outputBlocked = false;
      if (!device.opened) {
        await device.open();
      }
      ds.device = device;
      ds.connected = true;
      updateUI(true);
      device.removeEventListener('inputreport', handleDualSenseReport);
      device.addEventListener('inputreport', handleDualSenseReport);
      setDualSenseColor(0, 160, 255, true);
      window.dispatchEvent(new CustomEvent('dualsense:connected', { detail: { device } }));
    } catch (err) {
      console.warn('Could not open DualSense device:', err);
    }
  }

  async function requestDualSense() {
    if (!navigator.hid) {
      alert('WebHID not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    try {
      const devices = await navigator.hid.requestDevice({ filters: [DUALSENSE_FILTER] });
      if (devices.length) {
        await attachDualSense(devices[0]);
      }
    } catch (err) {
      console.warn('DualSense connection cancelled/failed:', err);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('connectBtn');
    if (btn) {
      btn.addEventListener('click', requestDualSense);
    }
  });

  if (navigator.hid) {
    navigator.hid.addEventListener('connect', async (event) => {
      const d = event.device;
      if (d.vendorId === DUALSENSE_FILTER.vendorId && d.productId === DUALSENSE_FILTER.productId) {
        await attachDualSense(d);
      }
    });

    navigator.hid.addEventListener('disconnect', (event) => {
      if (ds.device === event.device) {
        ds.device = null;
        ds.connected = false;
        ds.r2 = 0;
        ds.cross = false;
        ds.circle = false;
        ds.square = false;
        ds.triangle = false;
        ds.gyroZ = 0;
        ds.accelY = 0;
        ds.peakSwing = 0;
        ds.wasGripping = false;
        dsFeedback.rolling = false;
        clearTimeout(dsFeedback.rumbleTimeout);
        updateUI(false);
        window.dispatchEvent(new CustomEvent('dualsense:disconnected'));
      }
    });

    navigator.hid.getDevices().then((devices) => {
      const match = devices.find(
        (d) => d.vendorId === DUALSENSE_FILTER.vendorId && d.productId === DUALSENSE_FILTER.productId
      );
      if (match) attachDualSense(match);
    }).catch(() => {});
  }

  window.ds = ds;
  window.setDualSenseColor = setDualSenseColor;
  window.setDualSenseRolling = setDualSenseRolling;
  window.pulseDualSenseRumble = pulseDualSenseRumble;
})();