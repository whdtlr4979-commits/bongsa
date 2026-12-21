/** 위쪽 막대·코드 화면·불러오는 화면에 쓰는 표지(초록 사각형 + 두 줄 이름). */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg class="logo-mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="vh-logo-bg" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stop-color="#2FBF68" />
          <stop offset="1" stop-color="#00703A" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="96" height="96" rx="22" fill="url(#vh-logo-bg)" />
      <rect x="2" y="2" width="96" height="48" rx="22" fill="#fff" opacity=".08" />
      {/* 시간을 모으는 막대 셋 + 확인 표시 */}
      <rect x="24" y="56" width="12" height="20" rx="3" fill="#E4EE4E" />
      <rect x="44" y="44" width="12" height="32" rx="3" fill="#fff" opacity=".9" />
      <rect x="64" y="32" width="12" height="44" rx="3" fill="#fff" />
      <path d="M22 40 L32 49 L48 26" fill="none" stroke="#E4EE4E" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

export function Brand({ small }: { small?: string }) {
  return (
    <div class="brand">
      <LogoMark />
      <span class="brand-txt">
        {small && <small>{small}</small>}
        <b>봉사활동 모아보기</b>
      </span>
    </div>
  );
}

export function Splash({ text = '불러오는 중…' }: { text?: string }) {
  return (
    <div class="splash" role="status">
      <LogoMark size={56} />
      <span>{text}</span>
    </div>
  );
}
