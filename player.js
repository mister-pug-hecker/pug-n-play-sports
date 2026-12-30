import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class PugPlayer {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.root = new THREE.Group(); // Parent wrapper for easy movement & facing
    this.model = null;
    this.mixer = null;

    this.speed = options.speed ?? 5;
    this.turnSpeed = options.turnSpeed ?? 10;
    this.keys = new Set();

    this.scene.add(this.root);
    this._bindInputs();
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  load(url = './assets/models/pug.glb') {
    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();

      loader.load(
        url,
        (gltf) => {
          this.model = gltf.scene;

          // Enable shadows and ensure materials render properly
          this.model.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          // Optional: ground the pug so its lowest point sits at y = 0
          const box = new THREE.Box3().setFromObject(this.model);
          if (!box.isEmpty()) {
            this.model.position.y -= box.min.y;
          }

          this.root.add(this.model);

          // Set up animations if pug.glb includes any clips
          if (gltf.animations && gltf.animations.length > 0) {
            this.mixer = new THREE.AnimationMixer(this.model);
            const action = this.mixer.clipAction(gltf.animations[0]);
            action.play();
          }

          resolve(this);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  update(delta, camera = null) {
    if (this.mixer) {
      this.mixer.update(delta);
    }

    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const inputVec = new THREE.Vector3(moveX, 0, moveZ);
    if (inputVec.lengthSq() > 0) {
      inputVec.normalize();

      // Move player
      this.root.position.addScaledVector(inputVec, this.speed * delta);

      // Smoothly rotate the pug toward movement direction
      const targetYaw = Math.atan2(inputVec.x, inputVec.z);
      const currentQuat = this.root.quaternion;
      const targetQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        targetYaw
      );
      currentQuat.slerp(targetQuat, Math.min(1, this.turnSpeed * delta));
    }

    // Simple follow camera
    if (camera) {
      const desiredCamPos = new THREE.Vector3(
        this.root.position.x,
        this.root.position.y + 3.5,
        this.root.position.z + 6
      );
      camera.position.lerp(desiredCamPos, Math.min(1, 8 * delta));
      camera.lookAt(
        this.root.position.x,
        this.root.position.y + 0.8,
        this.root.position.z
      );
    }
  }
}