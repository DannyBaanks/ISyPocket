import { useEffect, useRef } from "react";
import * as THREE from "three";

function createRoundedRectShape(width, height, radius) {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

function createGlowTexture(hexColor = "#4CC79A") {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.22, hexColor);
  grad.addColorStop(0.55, `${hexColor}44`);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawPhoneScreen(canvas, { scenario, provider, stageIndex, theme }) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const isLight = theme === "light";

  // Background
  ctx.fillStyle = isLight ? "#F7F3EA" : "#121413";
  ctx.fillRect(0, 0, w, h);

  // Subtle top bar & dynamic island
  ctx.fillStyle = isLight ? "#1D211F" : "#070908";
  ctx.beginPath();
  ctx.roundRect(w * 0.34, 24, w * 0.32, 24, 12);
  ctx.fill();

  // Header brand
  ctx.fillStyle = isLight ? "#1D211F" : "#EEF1EC";
  ctx.font = "700 28px 'Space Grotesk', sans-serif";
  ctx.fillText("ISyPocket", 36, 98);

  // Status pill
  const accent =
    scenario.outcome === "denied"
      ? isLight
        ? "#A8322B"
        : "#F2867E"
      : scenario.outcome === "completed"
        ? "#58B8E8"
        : isLight
          ? "#1F7A5A"
          : "#4CC79A";

  ctx.fillStyle = `${accent}26`;
  ctx.beginPath();
  ctx.roundRect(36, 114, w - 72, 42, 12);
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(58, 135, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = "600 17px 'JetBrains Mono', monospace";
  ctx.fillText(provider.name + " · " + provider.model.slice(0, 16), 76, 141);

  // Inbound iMessage bubble
  ctx.fillStyle = isLight ? "#FFFFFF" : "#1B1F1D";
  ctx.strokeStyle = isLight ? "#E4DED1" : "#2E3431";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(36, 180, w - 72, 134, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isLight ? "#545B56" : "#98A39B";
  ctx.font = "600 15px 'IBM Plex Sans', sans-serif";
  ctx.fillText("iMessage entrante · Linq HMAC", 56, 212);

  ctx.fillStyle = isLight ? "#1D211F" : "#EEF1EC";
  ctx.font = "500 21px 'IBM Plex Sans', sans-serif";
  const words = scenario.prompt.split(" ");
  let line = "";
  let y = 248;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > w - 116) {
      ctx.fillText(line, 56, y);
      line = word;
      y += 28;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 56, y);

  // Approval / Decision Card
  ctx.fillStyle = isLight ? "#FFFDF8" : "#1F2622";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(36, 340, w - 72, 232, 24);
  ctx.fill();
  ctx.stroke();

  const cardLabel =
    scenario.outcome === "denied"
      ? "BLOQUEADO · FUERA DE CATÁLOGO"
      : stageIndex >= 3
        ? "EJECUTADO · RECIBO VERIFICABLE"
        : scenario.readOnly
          ? "LECTURA SEGURA · POCKETMCP HUB"
          : "APROBACIÓN ÚNICA REQUERIDA";

  ctx.fillStyle = accent;
  ctx.font = "600 14px 'JetBrains Mono', monospace";
  ctx.fillText(cardLabel, 56, 378);

  ctx.fillStyle = isLight ? "#1D211F" : "#EEF1EC";
  ctx.font = "700 26px 'Space Grotesk', sans-serif";
  ctx.fillText(scenario.kind === "none" ? "Acción denegada" : scenario.kind, 56, 420);

  ctx.fillStyle = isLight ? "#545B56" : "#A9B1AB";
  ctx.font = "400 18px 'IBM Plex Sans', sans-serif";
  const activeStep = scenario.steps[Math.min(stageIndex, scenario.steps.length - 1)];
  const stepWords = activeStep.summary.split(" ");
  let sLine = "";
  let sy = 456;
  for (const word of stepWords) {
    const test = sLine ? `${sLine} ${word}` : word;
    if (ctx.measureText(test).width > w - 116) {
      ctx.fillText(sLine, 56, sy);
      sLine = word;
      sy += 24;
    } else {
      sLine = test;
    }
  }
  if (sLine) ctx.fillText(sLine, 56, sy);

  // Receipt / Action bar at bottom of card
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(56, 512, w - 112, 42, 12);
  ctx.fill();

  ctx.fillStyle = isLight ? "#FFFFFF" : "#0B1F17";
  ctx.font = "700 17px 'JetBrains Mono', monospace";
  const pillText =
    scenario.outcome === "denied"
      ? "DENIED · CERO ACCESO AL EQUIPO"
      : `RECIBO ${scenario.receiptCode} · OK 1×`;
  ctx.fillText(pillText, 76, 539);

  // 4-step pipeline progress bars at bottom
  const barY = 618;
  const gap = 12;
  const barW = (w - 72 - gap * 3) / 4;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i <= stageIndex ? accent : isLight ? "#E4DED1" : "#2E3431";
    ctx.beginPath();
    ctx.roundRect(36 + i * (barW + gap), barY, barW, 8, 4);
    ctx.fill();
  }

  ctx.fillStyle = isLight ? "#545B56" : "#8B968F";
  ctx.font = "500 15px 'JetBrains Mono', monospace";
  ctx.fillText(`ETAPA 0${Math.min(stageIndex + 1, 4)} / 04 · ZERO-PII LOG`, 36, 662);

  // Home indicator
  ctx.fillStyle = isLight ? "#1D211F44" : "#EEF1EC44";
  ctx.beginPath();
  ctx.roundRect(w * 0.34, h - 24, w * 0.32, 6, 3);
  ctx.fill();
}

export default function PocketScene3D({
  scenario,
  provider,
  stageIndex,
  pulseNonce,
  theme,
}) {
  const containerRef = useRef(null);
  const stateRef = useRef({ scenario, provider, stageIndex, theme });
  const pulseTriggerRef = useRef(null);
  const screenRedrawRef = useRef(null);

  useEffect(() => {
    stateRef.current = { scenario, provider, stageIndex, theme };
    if (screenRedrawRef.current) {
      screenRedrawRef.current();
    }
  }, [scenario, provider, stageIndex, theme]);

  useEffect(() => {
    if (pulseNonce > 0 && pulseTriggerRef.current) {
      pulseTriggerRef.current(scenario);
    }
  }, [pulseNonce, scenario]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 560;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0.1, 0.25, 9.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Lighting rig
    const ambient = new THREE.AmbientLight(0xdff7ec, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xf7f3ea, 1.9);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x4cc79a, 4.2, 18);
    rimLight.position.set(-4.2, 2.2, 2.8);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xf2c14e, 1.8, 14);
    warmFill.position.set(4.0, -2.8, 3.2);
    scene.add(warmFill);

    // Root sculpture group (for interactive orbit + breathing float)
    const root = new THREE.Group();
    scene.add(root);

    // 1. Sculpted 3D iPhone / Pocket Monolith
    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(0.15, -0.05, 0);
    root.add(phoneGroup);

    const bodyShape = createRoundedRectShape(1.88, 3.45, 0.28);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.04,
      bevelSegments: 5,
    });
    bodyGeo.center();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x161a18,
      metalness: 0.82,
      roughness: 0.24,
    });
    const phoneBody = new THREE.Mesh(bodyGeo, bodyMat);
    phoneGroup.add(phoneBody);

    // Brushed jade accent bezel rim
    const bezelEdges = new THREE.EdgesGeometry(bodyGeo, 24);
    const bezelMat = new THREE.LineBasicMaterial({
      color: 0x4cc79a,
      transparent: true,
      opacity: 0.38,
    });
    const phoneBezel = new THREE.LineSegments(bezelEdges, bezelMat);
    phoneBody.add(phoneBezel);

    // Dynamic canvas texture for the phone screen
    const screenCanvas = document.createElement("canvas");
    screenCanvas.width = 480;
    screenCanvas.height = 760;
    drawPhoneScreen(screenCanvas, stateRef.current);

    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenTexture.anisotropy = 4;

    const screenGeo = new THREE.PlaneGeometry(1.72, 3.22);
    const screenMat = new THREE.MeshBasicMaterial({
      map: screenTexture,
      transparent: false,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0, 0.13);
    phoneGroup.add(screenMesh);

    screenRedrawRef.current = () => {
      drawPhoneScreen(screenCanvas, stateRef.current);
      screenTexture.needsUpdate = true;
    };

    // 2. Dual-Gimbal Approval Gate Rings + 27 Catalogue Ticks
    const gateGroup = new THREE.Group();
    gateGroup.position.set(0.15, -0.05, 0);
    root.add(gateGroup);

    const outerRingGeo = new THREE.TorusGeometry(2.45, 0.022, 16, 128);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0x4cc79a,
      emissive: 0x1f7a5a,
      emissiveIntensity: 0.75,
      metalness: 0.65,
      roughness: 0.25,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI * 0.36;
    outerRing.rotation.y = -Math.PI * 0.12;
    gateGroup.add(outerRing);

    // 27 catalogue notches mounted on outer ring (1 per CATALOG action)
    const notchGeo = new THREE.BoxGeometry(0.032, 0.13, 0.032);
    const notchMat = new THREE.MeshStandardMaterial({
      color: 0xeef1ec,
      emissive: 0x4cc79a,
      emissiveIntensity: 0.5,
      metalness: 0.5,
      roughness: 0.3,
    });
    for (let i = 0; i < 27; i++) {
      const angle = (i / 27) * Math.PI * 2;
      const notch = new THREE.Mesh(notchGeo, notchMat);
      notch.position.set(Math.cos(angle) * 2.58, Math.sin(angle) * 2.58, 0);
      notch.rotation.z = angle + Math.PI / 2;
      outerRing.add(notch);
    }

    const innerRingGeo = new THREE.TorusGeometry(2.14, 0.015, 12, 96);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0xf2c14e,
      emissive: 0x8a5a00,
      emissiveIntensity: 0.55,
      metalness: 0.7,
      roughness: 0.3,
      transparent: true,
      opacity: 0.72,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI * 0.32;
    innerRing.rotation.y = Math.PI * 0.24;
    gateGroup.add(innerRing);

    // 3. Multi-LLM Faceted Prism Core (upper left orbital node)
    const prismGroup = new THREE.Group();
    prismGroup.position.set(-2.15, 1.05, 0.45);
    root.add(prismGroup);

    const prismGeo = new THREE.OctahedronGeometry(0.56, 0);
    const prismMat = new THREE.MeshPhysicalMaterial({
      color: 0x4cc79a,
      emissive: 0x1f7a5a,
      emissiveIntensity: 0.65,
      metalness: 0.15,
      roughness: 0.12,
      transmission: 0.45,
      thickness: 0.9,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.92,
    });
    const prismMesh = new THREE.Mesh(prismGeo, prismMat);
    prismGroup.add(prismMesh);

    const prismWireGeo = new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.68, 0));
    const prismWireMat = new THREE.LineBasicMaterial({
      color: 0xeef1ec,
      transparent: true,
      opacity: 0.45,
    });
    const prismWire = new THREE.LineSegments(prismWireGeo, prismWireMat);
    prismGroup.add(prismWire);

    const glowTex = createGlowTexture("#4CC79A");
    const prismGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x4cc79a,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const prismGlow = new THREE.Sprite(prismGlowMat);
    prismGlow.scale.set(2.4, 2.4, 1);
    prismGroup.add(prismGlow);

    // 4. Inbound Linq iMessage Emitter Node (lower left)
    const linqNodeGeo = new THREE.IcosahedronGeometry(0.28, 1);
    const linqNodeMat = new THREE.MeshStandardMaterial({
      color: 0xeef1ec,
      emissive: 0x4cc79a,
      emissiveIntensity: 0.75,
      metalness: 0.3,
      roughness: 0.2,
    });
    const linqNode = new THREE.Mesh(linqNodeGeo, linqNodeMat);
    linqNode.position.set(-2.25, -1.05, 0.65);
    root.add(linqNode);

    // 5. 9-Server PocketMCP Hub Constellation (right orbital arc)
    const mcpGroup = new THREE.Group();
    root.add(mcpGroup);
    const mcpNodes = [];
    const mcpNodeGeo = new THREE.OctahedronGeometry(0.13, 0);
    const mcpNodeMat = new THREE.MeshStandardMaterial({
      color: 0x4cc79a,
      emissive: 0x1f7a5a,
      emissiveIntensity: 0.8,
      metalness: 0.4,
      roughness: 0.25,
    });

    const linePositions = [];
    for (let i = 0; i < 9; i++) {
      const t = (i / 8) * Math.PI * 1.16 - Math.PI * 0.58;
      const radius = 2.52 + (i % 2 === 0 ? 0.18 : -0.14);
      const pos = new THREE.Vector3(
        0.48 + Math.cos(t) * radius * 0.84,
        Math.sin(t) * radius * 0.72,
        Math.sin(i * 1.2) * 0.65 - 0.22
      );
      const mesh = new THREE.Mesh(mcpNodeGeo, mcpNodeMat);
      mesh.position.copy(pos);
      mesh.userData = { basePos: pos.clone(), phase: i * 0.7 };
      mcpGroup.add(mesh);
      mcpNodes.push(mesh);

      // Spoke from monolith to each MCP node
      linePositions.push(0.45, 0, 0, pos.x, pos.y, pos.z);
    }

    const spokesGeo = new THREE.BufferGeometry();
    spokesGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
    const spokesMat = new THREE.LineBasicMaterial({
      color: 0x4cc79a,
      transparent: true,
      opacity: 0.22,
    });
    const spokes = new THREE.LineSegments(spokesGeo, spokesMat);
    mcpGroup.add(spokes);

    // 6. Signal Spline Path (Linq -> LLM Prism -> Approval Gate -> Phone -> MCP Constellation)
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.25, -1.05, 0.65),
      new THREE.Vector3(-2.15, 1.05, 0.45),
      new THREE.Vector3(-0.95, 0.95, 0.45),
      new THREE.Vector3(0.15, 0.05, 0.25),
      new THREE.Vector3(2.15, 0.45, 0.12),
    ]);
    const tubeGeo = new THREE.TubeGeometry(mainCurve, 72, 0.014, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0x4cc79a,
      transparent: true,
      opacity: 0.34,
    });
    const splineTube = new THREE.Mesh(tubeGeo, tubeMat);
    root.add(splineTube);

    // Active traveling packets along the pipeline
    const packets = [];
    const packetGeo = new THREE.SphereGeometry(0.085, 16, 16);

    // Shockwave ring for denied/approved feedback
    const shockGeo = new THREE.RingGeometry(0.85, 0.95, 64);
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0x4cc79a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const shockRing = new THREE.Mesh(shockGeo, shockMat);
    shockRing.position.set(0.15, 0, 0.28);
    root.add(shockRing);

    let shockProgress = 1;
    let gateFlashColor = new THREE.Color(0x4cc79a);
    let gateFlashAmount = 0;

    function spawnPacket(activeScenario, isAmbient = false) {
      const col = isAmbient ? stateRef.current.provider.threeColor : activeScenario.pulseColor;
      const mat = new THREE.MeshBasicMaterial({ color: col });
      const mesh = new THREE.Mesh(packetGeo, mat);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: col,
          transparent: true,
          opacity: isAmbient ? 0.55 : 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(isAmbient ? 0.55 : 0.95, isAmbient ? 0.55 : 0.95, 1);
      mesh.add(glow);
      root.add(mesh);

      const denied = !isAmbient && activeScenario.outcome === "denied";
      packets.push({
        mesh,
        mat,
        glowMat: glow.material,
        t: 0,
        speed: isAmbient ? 0.22 : 0.48,
        denied,
        bounced: false,
        velocity: new THREE.Vector3(),
      });
    }

    pulseTriggerRef.current = (activeScenario) => {
      spawnPacket(activeScenario, false);
      gateFlashColor.setHex(activeScenario.pulseColor);
      gateFlashAmount = 1.0;
      shockMat.color.setHex(activeScenario.pulseColor);
      shockProgress = 0;
    };

    // Subtle atmospheric particle dust
    const dustCount = 130;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 11;
      dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 7.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x4cc79a,
      size: 0.036,
      transparent: true,
      opacity: 0.42,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    scene.add(dust);

    // Interactive drag & pointer parallax
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetRotY = -0.18;
    let targetRotX = 0.08;
    let pointerX = 0;
    let pointerY = 0;

    const onPointerDown = (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        targetRotY = THREE.MathUtils.clamp(targetRotY + dx * 0.006, -0.9, 0.9);
        targetRotX = THREE.MathUtils.clamp(targetRotX + dy * 0.005, -0.45, 0.45);
        prevX = e.clientX;
        prevY = e.clientY;
      }
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    const clock = new THREE.Clock();
    const targetPrismColor = new THREE.Color(0x4cc79a);
    let ambientTimer = 0;
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const current = stateRef.current;

      // Smoothly transition Prism + Rim accent to active LLM provider
      targetPrismColor.setHex(current.provider.threeColor);
      prismMat.color.lerp(targetPrismColor, dt * 3.2);
      prismMat.emissive.lerp(targetPrismColor, dt * 2.5);
      prismGlowMat.color.lerp(targetPrismColor, dt * 3.2);
      rimLight.color.lerp(targetPrismColor, dt * 3.0);

      // Theme-aware ring & frame brightness
      const isLight = current.theme === "light";
      bodyMat.color.setHex(isLight ? 0x262c29 : 0x141816);
      spokesMat.opacity = isLight ? 0.34 : 0.22;
      dustMat.opacity = isLight ? 0.26 : 0.42;

      // Gate flash decay
      if (gateFlashAmount > 0.001) {
        gateFlashAmount = Math.max(0, gateFlashAmount - dt * 1.4);
        outerRingMat.color.lerp(gateFlashColor, 0.25);
        outerRingMat.emissiveIntensity = 0.75 + gateFlashAmount * 1.6;
      } else {
        outerRingMat.color.lerp(targetPrismColor, dt * 2.5);
        outerRingMat.emissiveIntensity = THREE.MathUtils.lerp(outerRingMat.emissiveIntensity, 0.65, dt * 3);
      }

      // Shockwave expansion
      if (shockProgress < 1) {
        shockProgress = Math.min(1, shockProgress + dt * 1.5);
        const s = 1 + shockProgress * 2.8;
        shockRing.scale.set(s, s, 1);
        shockMat.opacity = (1 - shockProgress) * 0.65;
      } else {
        shockMat.opacity = 0;
      }

      if (!reducedMotion) {
        // Gentle float & precision gimbal rotation
        phoneGroup.position.y = -0.05 + Math.sin(elapsed * 1.1) * 0.08;
        prismMesh.rotation.y = elapsed * 0.65;
        prismMesh.rotation.x = Math.sin(elapsed * 0.5) * 0.35;
        prismWire.rotation.y = -elapsed * 0.4;
        prismWire.rotation.z = elapsed * 0.25;

        outerRing.rotation.z = elapsed * 0.16;
        innerRing.rotation.z = -elapsed * 0.28;
        linqNode.rotation.y = elapsed * 0.5;
        dust.rotation.y = elapsed * 0.025;

        // Subtle orbital breathing on the 9 PocketMCP Hub satellites
        for (const node of mcpNodes) {
          const { basePos, phase } = node.userData;
          node.position.y = basePos.y + Math.sin(elapsed * 1.3 + phase) * 0.07;
          node.rotation.y = elapsed * 0.8 + phase;
        }

        // Periodic ambient signal packet
        ambientTimer += dt;
        if (ambientTimer > 2.4 && packets.length < 4) {
          ambientTimer = 0;
          spawnPacket(current.scenario, true);
        }
      }

      // Update traveling packets
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        if (!p.bounced) {
          p.t += dt * p.speed;
          if (p.denied && p.t >= 0.58) {
            p.bounced = true;
            p.velocity.set(-2.6, 1.4, 1.6);
            shockMat.color.setHex(0xf2867e);
            shockProgress = 0;
          } else if (p.t >= 1) {
            root.remove(p.mesh);
            p.mat.dispose();
            p.glowMat.dispose();
            packets.splice(i, 1);
            continue;
          } else {
            mainCurve.getPointAt(p.t, p.mesh.position);
          }
        } else {
          p.mesh.position.addScaledVector(p.velocity, dt);
          p.velocity.y -= dt * 3.5;
          p.glowMat.opacity -= dt * 1.8;
          if (p.glowMat.opacity <= 0.02) {
            root.remove(p.mesh);
            p.mat.dispose();
            p.glowMat.dispose();
            packets.splice(i, 1);
          }
        }
      }

      // Smooth interactive orbit + pointer parallax
      const desiredY = targetRotY + pointerX * 0.14;
      const desiredX = targetRotX + pointerY * 0.09;
      root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, desiredY, dt * 4.2);
      root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, desiredX, dt * 4.2);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);

      for (const p of packets) {
        p.mat.dispose();
        p.glowMat.dispose();
      }
      bodyGeo.dispose();
      bodyMat.dispose();
      bezelEdges.dispose();
      bezelMat.dispose();
      screenGeo.dispose();
      screenMat.dispose();
      screenTexture.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      notchGeo.dispose();
      notchMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      prismGeo.dispose();
      prismMat.dispose();
      prismWireGeo.dispose();
      prismWireMat.dispose();
      prismGlowMat.dispose();
      glowTex.dispose();
      linqNodeGeo.dispose();
      linqNodeMat.dispose();
      mcpNodeGeo.dispose();
      mcpNodeMat.dispose();
      spokesGeo.dispose();
      spokesMat.dispose();
      tubeGeo.dispose();
      tubeMat.dispose();
      packetGeo.dispose();
      shockGeo.dispose();
      shockMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="scene-canvas"
      aria-label="Visualización interactiva 3D del flujo ISyPocket: iMessage Linq, Prisma Multi-LLM, Compuerta de Aprobación de 27 acciones y PocketMCP Hub"
    />
  );
}
