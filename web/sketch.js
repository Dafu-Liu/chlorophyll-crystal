let port;
let reader;
let sensorValue = 800; 
let smoothedValue = 800; 
let connectBtn, loadingText;

// --- AUDIO ---
let tracks = [];
let eqs = []; 
let compressor; 
let fft;        
let isStarted = false;
let hasClicked = false;
let loadedCount = 0;
let totalTracks = 3;

let serialBuffer = "";
const filenames = ['assets/track1.mp3', 'assets/track2.mp3', 'assets/track3.mp3'];
const ozColors = ['#FF3D00', '#00E5FF', '#FFEB3B', '#76FF03', '#D500F9'];

// --- CLEAN VORTEX SYSTEM ---
let streamParticles = [];
let explosionParticles = [];
let explosionTimer = 0;

async function connectSerial() {
  try {
    port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    connectBtn.style('display', 'none');
    loadingText.style('display', 'block');
    
    // FORCE AUDIO WAKEUP
    getAudioContext().resume();
    userStartAudio();
    
    triggerExplosion();
    hasClicked = true;

    compressor = new p5.Compressor(); 
    fft = new p5.FFT();

    for (let i = 0; i < totalTracks; i++) {
      tracks[i] = loadSound(filenames[i], () => {
        let eq = new p5.EQ(); eqs[i] = eq;
        if (i === 0) { eq.bands[0].gain(10); eq.bands[2].gain(-15); } 
        else if (i === 1) { eq.bands[0].gain(-20); eq.bands[1].gain(8); } 
        else { eq.bands[0].gain(10); eq.bands[2].gain(-20); tracks[i].rate(0.9); }
        
        tracks[i].disconnect();
        tracks[i].connect(eq);
        eq.connect(compressor);
        tracks[i].loop();
        tracks[i].setVolume(0);
        
        loadedCount++;
        if (loadedCount === totalTracks) {
          isStarted = true;
          loadingText.style('display', 'none');
          console.log("All systems online. Audio Context:", getAudioContext().state);
        }
      });
    }
    
    const decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable);
    reader = decoder.readable.getReader();
    readLoop();
  } catch (error) { console.error('Serial error:', error); }
}

function triggerExplosion() {
  explosionTimer = 30;
  for(let i=0; i<150; i++) {
    explosionParticles.push({
      pos: createVector(0, 0, 0),
      vel: p5.Vector.random3D().mult(random(5, 20)),
      size: random(5, 20),
      color: random(ozColors),
      type: floor(random(5)),
      life: 255
    });
  }
}

async function readLoop() {
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      serialBuffer += value;
      let lines = serialBuffer.split("\n");
      if (lines.length > 1) {
        let latestData = lines[lines.length - 2].trim();
        let parsed = parseInt(latestData);
        if (!isNaN(parsed) && parsed > 0) sensorValue = parsed;
        serialBuffer = lines[lines.length - 1];
      }
    }
  }
}

function setup() {
  createCanvas(windowWidth, windowHeight, WEBGL);
  connectBtn = select('#connect-btn');
  loadingText = select('#loading-text');
  connectBtn.mousePressed(connectSerial);
  
  // Setup Stream (Flying AWAY from camera)
  for(let i=0; i<250; i++) {
    streamParticles.push({
      pos: createVector(random(-width, width), random(-height, height), random(-3000, 0)),
      speed: random(2, 10),
      color: random(ozColors),
      size: random(10, 30),
      type: floor(random(5)),
      rot: p5.Vector.random3D()
    });
  }
}

function drawShape(type, size) {
  if (type === 0) box(size);
  else if (type === 1) sphere(size / 1.5);
  else if (type === 2) cone(size / 1.2, size);
  else if (type === 3) torus(size / 1.2, size / 4);
  else if (type === 4) cylinder(size / 2, size);
}

function draw() {
  background(255);

  if (!hasClicked || !isStarted) {
    push();
    rotateX(frameCount * 0.01); rotateY(frameCount * 0.01);
    stroke(230); noFill(); box(200);
    pop();
    return;
  }

  // Ensure volume stays responsive even if sensor is sticky
  smoothedValue = lerp(smoothedValue, sensorValue, 0.05);
  fft.analyze();
  let bass = fft.getEnergy("bass");

  // Mix Adjust (More sensitive volume curves)
  let v1 = map(smoothedValue, 800, 400, 0, 0.5); tracks[0].setVolume(constrain(v1, 0, 0.5));
  let v2 = map(smoothedValue, 700, 350, 0, 0.5); tracks[1].setVolume(constrain(v2, 0, 0.5));
  let v3 = map(smoothedValue, 600, 300, 0, 0.5); tracks[2].setVolume(constrain(v3, 0, 0.5));

  // --- CAMERA Sway ---
  let darkMod = map(smoothedValue, 800, 300, 0, 1);
  camera(sin(frameCount*0.01)*50*darkMod, cos(frameCount*0.01)*50*darkMod, 800, 0, 0, 0, 0, 1, 0);

  // --- DRAW EXPLOSION ---
  explosionParticles.forEach((p) => {
    push();
    translate(p.pos.x, p.pos.y, p.pos.z);
    let c = color(p.color); c.setAlpha(p.life);
    fill(c); noStroke();
    drawShape(p.type, p.size * (p.life/255));
    pop();
    p.pos.add(p.vel); p.life -= 5;
  });
  explosionParticles = explosionParticles.filter(p => p.life > 0);

  // --- INVERSE VORTEX (Flying AWAY) ---
  let warpSpeed = map(smoothedValue, 800, 300, 1, 30);
  
  streamParticles.forEach(p => {
    // Move away into the distance
    p.pos.z -= warpSpeed + (bass * 0.05);
    
    // Reset if too far away
    if(p.pos.z < -3000) {
        p.pos.z = 500; // Start behind camera
        p.pos.x = random(-width, width);
        p.pos.y = random(-height, height);
    }

    push();
    translate(p.pos.x, p.pos.y, p.pos.z);
    rotateX(frameCount * 0.02 * p.rot.x);
    rotateY(frameCount * 0.02 * p.rot.y);
    
    // FADE OUT when near camera to prevent "cluttering"
    let alpha = map(p.pos.z, 500, 0, 0, 255);
    let c = color(p.color);
    c.setAlpha(constrain(alpha, 0, 255));
    
    noStroke(); fill(c);
    drawShape(p.type, p.size);
    pop();
  });

  // --- HUD ---
  push();
  translate(0, 0, 600); 
  fill(0, 229, 255, 150); noStroke(); textSize(10); textAlign(CENTER);
  text("OZ_BOTANICAL_VORTEX: ACTIVE", 0, height/4);
  pop();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
