import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // two：バトル画面を左右2カラムにする幅（PC、またはスマホの横画面）
      // pl：スマホの横画面（高さが低いので文字やボタンを小さくする）
      screens: {
        two: { raw: '(min-width: 1024px), (orientation: landscape) and (max-height: 540px) and (min-width: 560px)' },
        pl: { raw: '(orientation: landscape) and (max-height: 540px) and (min-width: 560px)' },
        // pp：スマホの縦画面（バトル画面は横向きにしてもらう）
        pp: { raw: '(orientation: portrait) and (max-width: 767px)' },
      },
      colors: {
        ink: '#0f172a',
        dungeon: '#131624',
        stonePlate: '#22263b',
      },
      boxShadow: {
        arcade: '0 4px 0 #0f172a',
        arcadeLg: '0 6px 0 #0f172a',
        arcadeSm: '0 2px 0 #0f172a',
      },
    },
  },
  plugins: [],
};

export default config;
