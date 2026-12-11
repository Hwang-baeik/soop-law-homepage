"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

export function LecturePoster() {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("kim-jian-launch-dismissed")) return;
    } catch { /* Storage may be disabled. */ }
    dialog.current?.showModal();
  }, []);

  return (
    <>
      <button className="mt-4 underline underline-offset-4" onClick={() => dialog.current?.showModal()}>강의 포스터 보기</button>
      <dialog ref={dialog} aria-label="김지안 법무사 강의 안내" className="fixed inset-0 m-auto max-w-[92vw] bg-white shadow-xl backdrop:bg-black/55" onClose={() => {
        try { sessionStorage.setItem("kim-jian-launch-dismissed", "1"); } catch { /* Closing works without storage. */ }
      }}>
        <Image src="/kim-jian-lecture.png" alt="법무사단기 김지안 법무사 1차 민사집행법·공탁법 신규 강의 및 출시 이벤트 안내" width={1080} height={1080} sizes="(max-width: 600px) 92vw, 500px" className="block h-auto w-[min(92vw,500px,calc(100dvh-5rem))]" />
        <form method="dialog"><button className="min-h-11 w-full font-semibold text-soop-forest">닫기</button></form>
      </dialog>
    </>
  );
}
