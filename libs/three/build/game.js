const statusEl = document.getElementById('status');
const fileInput = document.getElementById('fileInput');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 2.2, 5.5);
camera.lookAt(0, 0.8, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);

const laneGeo = new THREE.BoxGeometry(2.2, 0.1, 18);
const laneMat = new THREE.MeshStandardMaterial({ color: 0xd9a066 });
const lane = new THREE.Mesh(laneGeo, laneMat);
lane.position.set(0, -0.05, -6);
scene.add(lane);

let pug = null;
const loader = new THREE.GLTFLoader();

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  statusEl.textContent = `Reading ${file.name}...`;
  const reader = new FileReader();

  reader.onload = (ev) => {
    const buffer = ev.target.result;
    loader.parse(
      buffer,
      '',
      (gltf) => {
        if (pug) scene.remove(pug);
        pug = gltf.scene;
        scene.add(pug);

        const box = new THREE.Box3().setFromObject(pug);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = 1.6 / maxDim;
        pug.scale.setScalar(scale);

        const newBox = new THREE.Box3().setFromObject(pug);
        pug.position.y -= newBox.min.y;
        pug.position.z = 1.5;

        statusEl.textContent = `Pug loaded! Animations: ${gltf.animations.length}`;
      },
      (err) => {
        console.error(err);
        statusEl.textContent = 'Error parsing GLB (check Console)';
      }
    );
  };

  reader.readAsArrayBuffer(file);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
  requestAnimationFrame(animate);
  if (pug) pug.rotation.y += 0.005;
  renderer.render(scene, camera);
}
animate();