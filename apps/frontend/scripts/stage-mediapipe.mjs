import { existsSync } from 'node:fs';
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const wasmSource = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);
const assetDirectory = new URL('../public/mediapipe/', import.meta.url);
const wasmDirectory = new URL('wasm/', assetDirectory);
const modelPath = fileURLToPath(new URL('blaze_face_short_range.tflite', assetDirectory));
const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite';
const wasmFiles = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
];

async function stageMediaPipe() {
  await mkdir(wasmDirectory, { recursive: true });
  await Promise.all(
    wasmFiles.map((name) => copyFile(new URL(name, wasmSource), new URL(name, wasmDirectory))),
  );

  if (!existsSync(modelPath)) {
    const temporaryPath = `${modelPath}.tmp`;
    try {
      const response = await fetch(modelUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await writeFile(temporaryPath, new Uint8Array(await response.arrayBuffer()));
      await rename(temporaryPath, modelPath);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw new Error(
        'No se pudo descargar el modelo de MediaPipe. Falta public/mediapipe/blaze_face_short_range.tflite; ejecuta este script con conexión antes de preparar la aplicación sin conexión.',
        { cause: error },
      );
    }
  }

  console.log('Recursos de MediaPipe preparados en public/mediapipe/.');
}

stageMediaPipe().catch((error) => {
  console.error('No se pudieron preparar los recursos de MediaPipe:', error);
  process.exitCode = 1;
});
