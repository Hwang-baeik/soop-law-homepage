import Link from "next/link";
import type { Metadata } from "next";

const title = "황배익·김지안 법무사 소개 | 숲 법무사 사무소";
const description = "황배익 법무사의 법인업무와 김지안 법무사의 민사소송 서류 작성·강제집행 업무를 소개합니다. 김지안 법무사는 법무사 시험 민사집행법, 공탁법, 민사사건관련 서류의 작성을 강의합니다.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  openGraph: { title, description, url: "/about", type: "website" },
};

const profiles = [
  { name: "황배익", specialty: "법인업무 및 관련 부수 업무", lectures: false },
  { name: "김지안", specialty: "민사소송 등 서류 작성, 강제집행 및 관련 부수 업무와 강의", lectures: true },
];

export default function AboutPage() {
  return (
    <main id="main-content" className="min-h-screen bg-soop-paper text-soop-forest">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:py-20">
        <h1 className="text-4xl font-bold tracking-tight lg:text-5xl">사무소 소개</h1>
        <p className="mt-5 max-w-2xl break-keep leading-8 text-soop-muted">
          서울 성동구 성수동에 위치한 숲 법무사 사무소는 법인등기, 부동산·상속등기, 민사서류 작성과 민사집행 업무를 맡고 있습니다.
        </p>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {profiles.map(({ name, specialty, lectures }) => (
            <section key={name} aria-label={name + " 법무사 소개"} className="border-t-2 border-soop-forest bg-white p-6 sm:p-9">
              <p className="text-sm font-semibold text-soop-muted">대표 법무사</p>
              <h2 className="mt-2 text-3xl font-bold">{name}</h2>
              <dl className="mt-7 space-y-5 border-t border-soop-rule pt-6">
                <div>
                  <dt className="font-bold">전문분야</dt>
                  <dd className="mt-2 break-keep leading-7">{specialty}</dd>
                </div>
                {lectures && <div>
                  <dt className="font-bold">법무사 시험 강의</dt>
                  <dd className="mt-2 break-keep leading-7">민사집행법, 공탁법, 민사사건관련 서류의 작성</dd>
                </div>}
              </dl>
            </section>
          ))}
        </div>
        <Link href="/consultation" className="mt-8 inline-flex rounded bg-soop-forest px-6 py-3 font-semibold text-white">상담 문의</Link>
      </div>
    </main>
  );
}
