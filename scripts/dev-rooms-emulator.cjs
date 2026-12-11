const { spawn } = require('node:child_process');
const path = require('node:path');

const projectId = 'demo-slide-raid-room-preview';
if (process.env.NODE_ENV === 'production' || process.env.GCLOUD_PROJECT !== projectId ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
    process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
  console.error('npm run dev:rooms:emulator から起動してください。実プロジェクトでは起動しません。');
  process.exit(1);
}

// .env.localを書き換えず、この子プロセスだけをローカル専用設定にする。
const env = {
  ...process.env,
  NEXT_PUBLIC_FIREBASE_API_KEY: 'fake-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
  NEXT_PUBLIC_FIREBASE_APP_ID: 'demo-room-preview-app',
  NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'true',
  FIREBASE_ADMIN_PROJECT_ID: projectId,
  FIREBASE_ADMIN_CLIENT_EMAIL: '',
  FIREBASE_ADMIN_PRIVATE_KEY: '',
  GEMINI_API_KEY: '',
};
console.log('ローカル確認専用: http://localhost:3001/lobby');
console.log('通常・プライベートの2ウィンドウで、それぞれ「ゲストで今すぐ始める」を使ってください。');
const child = spawn(process.execPath, [path.join('node_modules', 'next', 'dist', 'bin', 'next'),
  'dev', '--hostname', 'localhost', '--port', '3001'], { env, stdio: 'inherit' });
child.on('error', () => { console.error('開発サーバーを起動できませんでした。'); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
process.once('SIGINT', () => child.kill('SIGINT'));
process.once('SIGTERM', () => child.kill('SIGTERM'));
