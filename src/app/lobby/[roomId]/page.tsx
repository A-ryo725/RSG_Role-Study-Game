'use client';
import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
export default function LobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('invite');
    router.replace('/raid#room=' + encodeURIComponent(roomId) + (token ? '&invite=' + encodeURIComponent(token) : ''));
  }, [roomId, router]);
  return <p role="status" className="m-6 rounded-xl bg-[#2c1a0d] p-6 text-amber-50">レイド準備を開いています…</p>;
}
