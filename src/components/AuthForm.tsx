'use client';

import { useId, useState, type FormEvent } from 'react';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';
import { getAuthErrorMessage } from '@/lib/firebase/auth';

/** ログイン画面とゲスト登録で入力・エラー処理を共有する。 */
export function AuthForm({
  upgrade = false,
  onSuccess,
}: {
  upgrade?: boolean;
  onSuccess?: () => void;
}) {
  const {
    firebaseEnabled,
    authBusy,
    authError,
    soundEnabled,
    profile,
    loginWithCredentials,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    loginWithGoogleAccount,
    upgradeGuestToAccount,
    resetPassword,
  } = useAppStore();
  const id = useId();
  // 保存画面で「既存アカウントでログイン」を選んだとき（ゲストのデータは引き継がない）
  const [existing, setExisting] = useState(false);
  const linking = upgrade && !existing;
  const [register, setRegister] = useState(upgrade);
  const [nickname, setNickname] = useState(upgrade ? profile.nickname : '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputClass =
    'w-full rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3.5 py-2.5 text-sm font-bold text-[#2d1807] outline-none focus:border-[#b45309]';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = linking
        ? await upgradeGuestToAccount(nickname, password, email)
        : !firebaseEnabled
          ? loginWithCredentials(nickname, password)
          : register
            ? await registerWithEmail(email, password, nickname)
            : await loginWithEmail(email, password);
      if (!result.ok) {
        setError(result.error || '認証に失敗しました。');
        playSfx('wrong', soundEnabled);
        return;
      }
      setPassword('');
      playSfx('correct', soundEnabled);
      onSuccess?.();
    } catch (failure) {
      setError(getAuthErrorMessage(failure));
    }
  };

  const google = async () => {
    setError(null);
    setNotice(null);
    // クリックから直接呼び、ポップアップのブロックを避ける。
    const result = upgrade && existing
      ? await loginWithGoogleAccount()
      : await loginWithGoogle();
    if (!result.ok) setError(result.error || 'Googleログインに失敗しました。');
    else onSuccess?.();
  };

  const reset = async () => {
    setError(null);
    setNotice(null);
    const result = await resetPassword(email);
    if (!result.ok)
      setError(result.error || '再設定メールを送信できませんでした。');
    else
      setNotice(
        '該当するアカウントがある場合、再設定メールが届きます。受信箱をご確認ください。'
      );
  };

  return (
    <div className="space-y-3">
      {!firebaseEnabled && (
        <p className="rounded-lg border border-amber-700 bg-amber-50 p-2 text-xs font-bold text-amber-900">
          デモモード：ニックネームとアプリ専用の合言葉で、このブラウザ内だけに保存します。Google・メール認証にはFirebase設定が必要です。
        </p>
      )}
      {firebaseEnabled && !upgrade && (
        <div className="flex gap-2" aria-label="認証方法の切替">
          {[
            { value: false, label: 'ログイン' },
            { value: true, label: '新規登録' },
          ].map(({ value, label }) => (
            <button
              key={label}
              type="button"
              disabled={authBusy}
              aria-pressed={register === value}
              onClick={() => {
                setRegister(value);
                setError(null);
                setNotice(null);
                setPassword('');
              }}
              className={`flex-1 rounded-lg border-2 border-[#7c4d21] py-2 text-xs font-black ${register === value ? 'bg-amber-200' : 'bg-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {upgrade && (
        <div className="flex gap-2" aria-label="保存方法の切替">
          {[
            { value: false, label: '新しく登録して引き継ぐ' },
            { value: true, label: '既存アカウントでログイン' },
          ].map(({ value, label }) => (
            <button
              key={label}
              type="button"
              disabled={authBusy}
              aria-pressed={existing === value}
              onClick={() => {
                setExisting(value);
                setRegister(!value);
                setError(null);
                setNotice(null);
                setPassword('');
              }}
              className={`flex-1 rounded-lg border-2 border-[#7c4d21] px-1 py-2 text-xs font-black ${existing === value ? 'bg-amber-200' : 'bg-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {upgrade && existing && (
        <p className="rounded-lg border border-rose-700 bg-rose-50 p-2 text-xs font-bold text-rose-800">
          既存アカウントのデータに切り替わります。今のゲストの牧場・ポイントは引き継がれず、消えます。
        </p>
      )}
      <form onSubmit={submit} className="space-y-3">
        <fieldset disabled={authBusy} className="space-y-3 disabled:opacity-60">
          {(!firebaseEnabled || register) && (
            <div>
              <label
                htmlFor={`${id}-nickname`}
                className="mb-1 block text-xs font-black"
              >
                ニックネーム（1〜16文字）
              </label>
              <input
                id={`${id}-nickname`}
                type="text"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                required
                maxLength={16}
                autoComplete="nickname"
                className={inputClass}
                placeholder="例：ドラゴン防衛隊"
              />
            </div>
          )}
          {firebaseEnabled && (
            <div>
              <label
                htmlFor={`${id}-email`}
                className="mb-1 block text-xs font-black"
              >
                メールアドレス
              </label>
              <input
                id={`${id}-email`}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
                className={inputClass}
              />
            </div>
          )}
          <div>
            <label
              htmlFor={`${id}-password`}
              className="mb-1 block text-xs font-black"
            >
              {firebaseEnabled
                ? `パスワード${register ? '（6文字以上）' : ''}`
                : '合言葉（4文字以上・他サービスとの使い回し禁止）'}
            </label>
            <input
              id={`${id}-password`}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={firebaseEnabled ? (register ? 6 : 1) : 4}
              maxLength={firebaseEnabled ? 4096 : 24}
              autoComplete={register ? 'new-password' : 'current-password'}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            className="rpg-btn-crimson w-full py-3 text-sm font-black"
          >
            {authBusy
              ? '処理中…'
              : linking
                ? firebaseEnabled
                  ? 'メールで登録して引き継ぐ'
                  : 'デモのデータを保存する'
                : !firebaseEnabled
                  ? upgrade
                    ? 'デモでログイン'
                    : 'デモでログイン / 新規登録'
                  : register
                    ? 'メールで新規登録'
                    : 'メールでログイン'}
          </button>
        </fieldset>
      </form>
      {firebaseEnabled && !register && (
        <button
          type="button"
          disabled={authBusy}
          onClick={reset}
          className="text-xs font-bold underline disabled:opacity-50"
        >
          パスワードを忘れた場合（上のメールアドレスへ送信）
        </button>
      )}
      <button
        type="button"
        disabled={authBusy || !firebaseEnabled}
        onClick={google}
        className="w-full rounded-xl border-2 border-[#5c3a21] bg-white py-3 text-sm font-black text-[#2d1807] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {linking
          ? 'Googleと連携して引き継ぐ'
          : upgrade
            ? 'Googleでログイン'
            : 'Googleでログイン / 新規登録'}
      </button>
      {(error || authError) && (
        <p
          role="alert"
          className="rounded-lg border border-rose-700 bg-rose-100 p-2 text-xs font-bold text-rose-800"
        >
          {error || authError}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-emerald-100 p-2 text-xs font-bold text-emerald-900"
        >
          {notice}
        </p>
      )}
      {firebaseEnabled && (
        <p className="text-xs font-bold text-[#694322]">
          オンライン討伐の仲間・獲得Ptはアカウントに保存され、牧場へ自動で合流します。ソロ用の牧場・Ptはこのブラウザ内に保存します。
        </p>
      )}
    </div>
  );
}
