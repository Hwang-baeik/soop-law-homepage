import Image from "next/image";
import {
  FileText,
  MapPin,
  Phone,
  CheckCircle2,
  ArrowUpRight,
  ClipboardCheck,
  Users,
} from "lucide-react";
import { Card, CardContent } from "../components/ui/card";
import { ManagedCompanyCount } from "../components/managed-company-count";
import Link from "next/link";

const title = "숲 법무사 사무소 | 서울 성동구 성수동 법인등기·부동산등기·민사집행";
const description = "성수역 인근 숲 법무사 사무소에서 법인설립, 임원변경등기, 본점이전등기, 부동산·상속등기, 지급명령과 채권압류·추심에 필요한 서류와 비용을 안내합니다.";

export const metadata = {
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", siteName: "숲 법무사 사무소", locale: "ko_KR", type: "website" },
};


const office = {
  name: "숲 법무사 사무소",
  partners: "법무사 황배익 · 법무사 김지안",
  address: "서울 성동구 연무장5가길 25, 315호",
  phone: "02-6956-8683",
  email: "soop@sooplaw.com",
  kakao: "https://pf.kakao.com/_cZxddX",
  businessNumber: "478-02-02146",
};

const services = [
  {
    title: "부동산·상속등기",
    href: "/consultation",
    desc: "소유권이전, 상속등기, 담보권 설정·말소",
    action: "상담 문의",
  },
  {
    title: "법인등기",
    href: "/board?category=법인등기%20절차",
    desc: "법인설립, 임원변경등기, 본점이전등기, 증자·감자, 정관변경",
    action: "절차 보기",
  },
  {
    title: "민사서류",
    href: "/board?category=민사서류%20절차",
    desc: "내용증명, 지급명령, 소장 및 신청서 작성",
    action: "절차 보기",
  },
  {
    title: "민사집행",
    href: "/board?category=민사집행%20절차",
    desc: "채권압류 및 추심명령, 강제집행",
    action: "절차 보기",
  },
];

const process = [
  { title: "상담 및 사실관계 확인", detail: "의뢰하시는 업무와 현재 상황을 확인합니다." },
  { title: "필요서류·비용·일정 안내", detail: "준비할 서류와 예상 비용, 일정을 안내합니다." },
  { title: "서류 작성 및 사전 검토", detail: "신청에 필요한 서류를 작성하고 확인합니다." },
  { title: "접수·보정 대응·완료 보고", detail: "접수 후 보정 요청에 대응하고 결과를 안내합니다." },
];

const sectionShell = "mx-auto max-w-[88rem] px-5 sm:px-8 lg:px-16";
const sectionHeading = "text-[1.8125rem] leading-tight font-extrabold tracking-[-0.05em] break-keep md:text-[clamp(2rem,3.5vw,3.125rem)]";

function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <Image
      width={compact ? 138 : 608}
      height={compact ? 133 : 137}
      src={compact ? "/soop-logo-mark.png" : "/soop-logo-horizontal.png"}
      alt="숲 법무사사무소 로고"
      className={compact ? "h-12 w-auto" : "h-10 w-auto sm:h-12 md:h-14"}
    />
  );
}

export default function SoopLawOfficeHomepage() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "LegalService",
          name: office.name,
          url: "https://sooplaw.com/",
          telephone: office.phone,
          email: office.email,
          address: {
            "@type": "PostalAddress",
            addressCountry: "KR",
            addressRegion: "서울특별시",
            addressLocality: "성동구",
            streetAddress: "연무장5가길 25, 315호",
          },
          knowsAbout: services.map(service => service.title),
          employee: ["황배익", "김지안"].map(name => ({
            "@type": "Person", name, jobTitle: "대표 법무사", url: "https://sooplaw.com/about",
          })),
        }).replace(/</g, "\\u003c") }}
      />
      <main id="main-content">
        <section aria-labelledby="home-title" className="border-b border-soop-rule bg-soop-paper">
          <div className="mx-auto grid max-w-[88rem] items-center gap-6 px-5 pt-9 pb-6 sm:px-8 lg:min-h-[calc(100svh-5.125rem)] lg:grid-cols-[1.16fr_1fr] lg:gap-[clamp(2.5rem,5.6vw,5.5rem)] lg:px-16 lg:py-[clamp(2.5rem,5vw,4.75rem)]">
            <div>
              <p className="mb-3.5 text-xs font-semibold text-soop-forest lg:mb-5 lg:text-sm">서울 성수동 법무사 사무소</p>
              <h1 id="home-title" className="text-[clamp(1.45rem,8.4vw,3rem)] leading-[1.23] font-medium tracking-[-0.062em] break-keep text-soop-forest lg:text-[clamp(2.25rem,4.28vw,4.25rem)]">
                법인설립부터
                <br />
                <strong className="font-extrabold">임원 임기 관리까지</strong>
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-[1.8] break-keep text-soop-muted lg:mt-6 lg:text-lg">
                등기가 끝난 뒤에도 숲이 임원별 임기를 관리합니다.
                <br className="hidden lg:block" />{" "}‘내 회사’에서 임기와 서류 보관 현황을 확인하세요.
              </p>
              <div id="consultation" className="mt-5 flex max-w-sm scroll-mt-24 gap-2 sm:max-w-none lg:mt-8 lg:gap-2.5">
                <Link
                  href="/incorporation"
                  className="inline-flex min-h-12 flex-[1.25] items-center justify-center gap-2 rounded bg-soop-forest px-3 text-sm font-bold whitespace-nowrap text-white transition-colors hover:bg-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-soop-forest sm:flex-none sm:px-5 lg:min-h-[3.25rem] lg:gap-4"
                >
                  법인설립 의뢰 <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/consultation"
                  className="inline-flex min-h-12 flex-1 items-center justify-center rounded border border-soop-muted/45 px-3 text-sm font-bold whitespace-nowrap text-soop-forest transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-soop-forest sm:flex-none sm:px-5 lg:min-h-[3.25rem]"
                >
                  상담 문의
                </Link>
              </div>
              <div className="flex flex-wrap items-end gap-x-6">
                <ManagedCompanyCount />
                <a href="#aftercare" className="py-1 text-sm font-semibold text-soop-forest underline underline-offset-4">
                  법인 사후관리 알아보기
                </a>
              </div>
            </div>

            <div className="relative h-[clamp(13.75rem,72vw,24rem)] overflow-hidden bg-soop-rule lg:h-[clamp(23rem,41vw,41rem)]">
              <Image
                src="/soop-home-architecture.webp"
                alt=""
                fill
                preload
                sizes="(min-width: 1440px) 550px, (min-width: 1024px) 42vw, calc(100vw - 40px)"
                className="object-cover object-[center_67%] lg:object-[center_59%]"
              />
            </div>
          </div>
        </section>

        <section id="aftercare" aria-labelledby="aftercare-title" className="scroll-mt-20 bg-soop-forest py-12 text-white lg:py-20">
          <div className={`${sectionShell} grid gap-8 lg:grid-cols-2 lg:gap-16`}>
            <div>
              <p className="mb-4 text-sm font-semibold text-emerald-100">법인 사후관리</p>
              <h2 id="aftercare-title" className={sectionHeading}>
                우리 회사 임원 임기,<br />언제 끝날까요?
              </h2>
              <p className="mt-5 max-w-md break-keep leading-7 text-white/85">
                회원가입 후 사무소에서 회사 연결을 승인하면 ‘내 회사’에서 관리 중인 법인별로 정보를 확인할 수 있습니다.
              </p>
              <Link href="/consultation" className="mt-6 inline-flex min-h-12 items-center gap-4 rounded bg-white px-5 text-sm font-bold text-soop-forest hover:bg-emerald-50">
                법인 사후관리 문의 <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <dl className="divide-y divide-white/25 self-center border-y border-white/25">
              {[
                ["임원 임기 확인", "이사와 감사의 임기 만료 예정일을 확인하고 중임이나 변경등기를 미리 준비하세요."],
                ["서류 보관 현황", "정관과 주주명부를 사무소에서 보관하고 있는지 확인할 수 있습니다."],
                ["보관 자료 요청", "자료 요청 권한이 있는 대표자나 관리자는 필요한 서류를 온라인으로 요청할 수 있습니다."],
              ].map(([label, detail]) => (
                <div key={label} className="grid gap-2 py-5 sm:grid-cols-[8rem_1fr]">
                  <dt className="font-bold">{label}</dt>
                  <dd className="break-keep text-sm leading-6 text-white/85">{detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-b border-stone-200 bg-white py-16 md:py-20">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 md:grid-cols-[0.95fr_1.05fr] md:items-center">
            <div>
              <p className="font-semibold text-emerald-900">For Professionals</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
                전문가의 실무 파트너로도 함께합니다.
              </h2>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-6 md:p-8">
              <p className="text-base leading-8 text-stone-700">
                숲 법무사 사무소는 세무사, 노무사, 변호사 등 여러 전문가들과 함께 실무를
                진행해 왔습니다. 고객 업무 중 법무 처리나 등기 절차가 필요한 사안이 있다면,
                기존 자문 흐름을 해치지 않도록 필요한 범위를 정리해 차분하게 지원합니다.
              </p>
              <div className="mt-6 grid gap-3 text-sm font-medium text-stone-700 sm:grid-cols-3">
                {["법인·부동산 등기", "민사 신청서류", "절차·서류 검토"].map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-2 border-l border-emerald-800/30 pl-3"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-900" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="services" aria-labelledby="services-title" className="scroll-mt-16 border-y border-soop-rule bg-soop-paper pt-8 pb-6 text-soop-forest lg:scroll-mt-20 lg:py-16">
          <div className={`${sectionShell} grid gap-5 lg:grid-cols-[minmax(12.5rem,0.85fr)_minmax(0,2.15fr)] lg:gap-[clamp(1.75rem,5vw,4.5rem)]`}>
            <div>
              <h2 id="services-title" className={sectionHeading}>주요 업무분야</h2>
              <p className="mt-2.5 text-sm leading-relaxed break-keep text-soop-muted lg:mt-4 lg:text-base">
                필요한 업무를 선택해 <br className="hidden lg:block" />
                절차를 확인하거나 상담을 신청하세요.
              </p>
            </div>
            <div>
              <ul role="list" className="border-t border-soop-rule">
                {services.map(({ title, desc, href, action }) => (
                  <li key={title} className="border-b border-soop-rule">
                    <Link href={href}
                      className="group grid min-h-[4.5rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-0.5 py-3 hover:bg-soop-sage focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-soop-forest md:grid-cols-[minmax(8rem,0.85fr)_minmax(0,1.75fr)_auto] md:gap-4">
                      <h3 className="col-start-1 row-start-1 self-end font-bold tracking-tight break-keep md:self-center md:text-lg">{title}</h3>
                      <p className="col-start-1 row-start-2 self-start text-[0.8125rem] leading-relaxed break-keep text-soop-muted md:col-start-2 md:row-start-1 md:self-center md:text-sm">{desc}</p>
                      <span className="col-start-2 row-span-2 row-start-1 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap group-hover:underline group-hover:underline-offset-4 md:col-start-3 md:row-span-1 md:gap-2 md:text-sm">
                        {action}<ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-1 flex justify-end lg:mt-2.5">
                <Link href="/board" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soop-forest md:gap-2 md:text-sm">
                  실무자료실 전체 보기 <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="strength" className="bg-white py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-6 md:grid-cols-2">
            <div>
              <p className="font-semibold text-emerald-900">Why SOOP</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">문서 하나보다 절차 전체를 봅니다.</h2>
              <p className="mt-5 leading-8 text-stone-600">
                등기 업무는 신청서 작성만으로 끝나지 않습니다. 의사결정 구조, 공고 여부,
                이해관계자 동의, 첨부서면, 세금, 향후 분쟁 가능성까지 함께 보아야 합니다.
              </p>
            </div>
            <div className="grid gap-4">
              <div className="rounded-3xl border border-stone-200 bg-stone-50 p-6">
                <ClipboardCheck className="mb-4 h-7 w-7 text-emerald-900" />
                <h3 className="text-lg font-bold">체크리스트형 진행</h3>
                <p className="mt-2 text-sm leading-7 text-stone-600">사건별 누락 가능 서류와 보정 가능 지점을 선제적으로 확인합니다.</p>
              </div>
              <div className="rounded-3xl border border-stone-200 bg-stone-50 p-6">
                <Users className="mb-4 h-7 w-7 text-emerald-900" />
                <h3 className="text-lg font-bold">공동 검토 체계</h3>
                <p className="mt-2 text-sm leading-7 text-stone-600">복잡한 사안은 내부 검토를 거쳐 실무상 가능한 방향을 정리합니다.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="process" aria-labelledby="process-title" className="scroll-mt-16 border-t border-soop-rule bg-soop-sage py-8 text-soop-forest lg:scroll-mt-20 lg:py-[clamp(2.75rem,4.8vw,4.25rem)]">
          <div className={sectionShell}>
            <h2 id="process-title" className={sectionHeading}>진행 절차</h2>
            <ol role="list" className="mt-5 md:mt-8 md:grid md:grid-cols-4">
              {process.map(({ title, detail }, index) => (
                <li key={title} className="relative grid min-h-16 grid-cols-[1.875rem_1fr] content-start gap-x-3 pb-3.5 before:absolute before:top-3.5 before:-bottom-3.5 before:left-3.5 before:w-px before:bg-soop-forest/30 last:min-h-0 last:pb-0 last:before:hidden md:min-h-0 md:grid-cols-1 md:gap-y-3 md:pr-5 md:pb-0 md:before:top-4 md:before:right-0 md:before:bottom-auto md:before:left-4 md:before:h-px md:before:w-auto">
                  <span aria-hidden="true" className="relative z-10 grid size-[1.8125rem] place-items-center rounded-full border border-soop-forest/50 bg-soop-sage text-xs font-bold md:size-8 md:text-sm">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-[0.9375rem] leading-snug font-bold tracking-tight break-keep lg:text-lg">{title}</h3>
                    <p className="mt-1 text-[0.8125rem] leading-relaxed break-keep text-soop-muted md:text-sm">{detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="location" className="border-y border-stone-200 bg-white py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-10 max-w-2xl">
              <p className="font-semibold text-emerald-900">Location</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">오시는 길</h2>
              <p className="mt-4 leading-7 text-stone-600">
                서울 성동구 연무장5가길 25, 315호 숲 법무사 사무소
              </p>
            </div>

            <div className="grid items-center gap-8 rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_2fr]">
              <div className="overflow-hidden rounded-3xl border border-stone-200 bg-stone-50 shadow-sm">
                <Image
                  width={654}
                  height={682}
                  sizes="(min-width: 768px) 33vw, 100vw"
                  src="/soop-office-map.PNG"
                  alt="숲 법무사 사무소 위치 지도"
                  className="h-auto w-full object-contain"
                />
              </div>

              <div className="flex flex-col justify-center gap-4 md:pl-4">
                <div>
                  <h3 className="text-xl font-bold text-stone-900">숲 법무사 사무소 위치</h3>
                  <p className="mt-2 text-sm leading-7 text-stone-600">
                    성수역 인근, 서울 성동구 연무장5가길 25, 315호에 위치하고 있습니다.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <a
                    href="https://map.naver.com/p/search/서울%20성동구%20연무장5가길%2025"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-950"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-black text-emerald-900">N</span>
                    네이버지도에서 보기
                  </a>

                  <a
                    href="https://map.kakao.com/link/search/서울 성동구 연무장5가길 25"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-yellow-300 px-5 py-3 text-sm font-semibold text-stone-900 transition hover:bg-yellow-400"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-xs font-black text-yellow-300">K</span>
                    카카오맵에서 보기
                  </a>

                  <a
                    href="https://www.google.com/maps/search/?api=1&query=서울%20성동구%20연무장5가길%2025"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-stone-300 bg-white text-xs font-black text-stone-700">G</span>
                    구글맵에서 보기
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="contact" className="bg-emerald-950 py-20 text-white">
          <div className="mx-auto grid max-w-7xl gap-10 px-6 md:grid-cols-[1fr_0.9fr]">
            <div>
              <p className="font-semibold text-emerald-200">Contact</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">상담이 필요하시면 연락 주십시오.</h2>
              <p className="mt-5 max-w-2xl leading-8 text-emerald-50/80">
                상담 전 사건의 종류, 당사자 정보, 현재 진행 단계, 보유 서류를 알려주시면 보다 정확한 안내가 가능합니다.
              </p>
            </div>
            <Card className="rounded-3xl border-white/10 bg-white text-stone-900 shadow-xl">
              <CardContent className="p-7">
                <h3 className="text-2xl font-bold">{office.name}</h3>
                <p className="mt-2 text-stone-600">{office.partners}</p>
                <div className="mt-6 space-y-4 text-sm">
                  <div className="flex gap-3">
                    <Phone className="h-5 w-5 text-emerald-900" />
                    <a href={`tel:${office.phone}`} className="font-semibold underline underline-offset-4">{office.phone}</a>
                  </div>
                  <div className="flex gap-3">
                    <MapPin className="h-5 w-5 text-emerald-900" />
                    <span>{office.address}</span>
                  </div>
                  <div className="flex gap-3">
                    <FileText className="h-5 w-5 text-emerald-900" />
                    <a href={`mailto:${office.email}`} className="break-all underline underline-offset-4">{office.email}</a>
                  </div>
                </div>
                <div className="mt-7 grid gap-3 sm:grid-cols-2">
                  <a
                    href="tel:02-6956-8683"
                    className="flex h-12 items-center justify-center rounded-full bg-emerald-900 text-base font-semibold text-white transition hover:bg-emerald-950"
                  >
                    전화 상담
                  </a>
                  <a href={office.kakao} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center rounded-full border border-stone-300 text-base font-semibold text-stone-800 transition hover:bg-stone-50">
                    카카오톡 상담
                  </a>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 bg-stone-950 px-6 py-10 text-stone-300">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="inline-flex rounded-2xl bg-white px-5 py-4">
                <LogoMark />
              </div>
              <p className="mt-4 text-sm text-stone-400">정확한 절차 검토와 신뢰 있는 등기·서류 업무</p>
            </div>
            <div className="grid gap-2 text-sm leading-6 md:text-right">
              <div>대표 법무사: 황배익 · 김지안</div>
              <div>사업자등록번호: {office.businessNumber}</div>
              <div>주소: {office.address}</div>
              <div>전화: <a href={`tel:${office.phone}`} className="underline underline-offset-4">{office.phone}</a></div>
              <div>이메일: <a href={`mailto:${office.email}`} className="underline underline-offset-4">{office.email}</a></div>
              <div>
                카카오톡 매장톡: <a href={office.kakao} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-white">바로가기</a>
              </div>
            </div>
          </div>
          <div className="mt-8 border-t border-white/10 pt-6 text-xs text-stone-500">
            © {new Date().getFullYear()} {office.name}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
