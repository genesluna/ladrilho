import type { ReactNode } from 'react';

const icon = (body: ReactNode) =>
  function Icon({ size = 20 }: { size?: number }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {body}
      </svg>
    );
  };

export const Mic = icon(
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" />
  </>,
);
export const MicOff = icon(
  <>
    <path d="M9 9.500V11a3 3 0 0 0 4.600 2.550M15 10.500V6a3 3 0 0 0-5.700-1.300M5.500 11.500a6.500 6.500 0 0 0 10 5.500M18.500 11.500a6.400 6.400 0 0 1-.6 2.700M12 18v3M4 4l16 16" />
  </>,
);
export const Headset = icon(
  <>
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="3" y="13.500" width="4.500" height="6.500" rx="2" />
    <rect x="16.500" y="13.500" width="4.500" height="6.500" rx="2" />
  </>,
);
export const HangUp = icon(
  <path d="M3.200 14.600c-.5-1-.3-2.200.6-2.900A13.500 13.500 0 0 1 12 9c3.100 0 6 1 8.200 2.700.9.700 1.100 1.900.6 2.900l-.5 1a1.500 1.500 0 0 1-1.900.7l-2.200-.9a1.500 1.500 0 0 1-.9-1.400v-1.300a11.500 11.500 0 0 0-6.600 0V14c0 .6-.4 1.200-.9 1.400l-2.200.9a1.500 1.500 0 0 1-1.900-.7z" />,
);
export const Chat = icon(
  <path d="M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z" />,
);
export const List = icon(
  <path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01" />,
);
export const Send = icon(<path d="M4 12 20 4l-5 16-3.500-6.500z" />);
export const Reveal = icon(
  <>
    <path d="M9.500 18h5M10.500 21h3" />
    <path d="M12 3a6 6 0 0 0-3.700 10.700c.7.6 1.200 1.400 1.200 2.300h5c0-.9.5-1.700 1.200-2.300A6 6 0 0 0 12 3z" />
  </>,
);
export const Eye = icon(
  <>
    <path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const Hand = icon(
  <path d="M7.500 12V6.500a1.500 1.500 0 0 1 3 0V11V4.500a1.500 1.500 0 0 1 3 0V11V6a1.500 1.500 0 0 1 3 0v7.500M7.500 12v2l-1.800-2.200a1.500 1.500 0 0 0-2.400 1.800l3.200 4.900A6 6 0 0 0 11.500 21H12a6 6 0 0 0 6-6V9" />,
);
export const Copy = icon(
  <>
    <rect x="8.500" y="8.500" width="11.500" height="11.500" rx="2.500" />
    <path d="M15.500 8.500v-2A2.500 2.500 0 0 0 13 4H6.500A2.500 2.500 0 0 0 4 6.500V13a2.500 2.500 0 0 0 2.500 2.500h2" />
  </>,
);
export const Check = icon(<path d="m5 12.500 4.500 4.500L19 7" />);
export const Volume = icon(
  <>
    <path d="M4 9.500v5h3.500L12 19V5L7.500 9.500z" />
    <path d="M15.500 9a4.200 4.200 0 0 1 0 6M18.300 6.500a8 8 0 0 1 0 11" />
  </>,
);
export const Muted = icon(
  <path d="M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5" />,
);
export const Left = icon(<path d="m14.500 5-7 7 7 7" />);
export const Right = icon(<path d="m9.500 5 7 7-7 7" />);
export const Lock = icon(
  <>
    <rect x="5.500" y="11" width="13" height="9" rx="2.500" />
    <path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3" />
  </>,
);
export const Close = icon(<path d="m6 6 12 12M18 6 6 18" />);
export const Backspace = icon(
  <path d="M9 5h9.500A1.500 1.500 0 0 1 20 6.500v11a1.500 1.500 0 0 1-1.500 1.500H9l-6-7zM11.500 9.500l5 5M16.500 9.500l-5 5" />,
);
export const Expand = icon(<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6" />);
export const Exit = icon(
  <path d="M10 4H6.500A2.500 2.500 0 0 0 4 6.500v11A2.500 2.500 0 0 0 6.500 20H10M15 8l4 4-4 4M19 12H9" />,
);
export const Keys = icon(
  <>
    <rect x="3" y="6" width="18" height="12" rx="2.500" />
    <path d="M7 10h.01M11 10h.01M15 10h.01M17.500 10h.01M8 14h8" />
  </>,
);
export const KeysDown = icon(
  <>
    <rect x="3" y="3.500" width="18" height="11" rx="2.500" />
    <path d="M7 7.500h.01M11 7.500h.01M15 7.500h.01M8.500 11h7M9 18.500l3 2.500 3-2.500" />
  </>,
);
export const Trophy = icon(
  <>
    <path d="M8 4h8v6a4 4 0 0 1-8 0zM12 14v4M8.500 20.500h7M10 18h4" />
    <path d="M8 6H4.500v1.500A3.500 3.500 0 0 0 8 11M16 6h3.500v1.500A3.500 3.500 0 0 1 16 11" />
  </>,
);
export const Invite = icon(
  <>
    <circle cx="10" cy="8" r="3.500" />
    <path d="M3.500 19.500a6.500 6.500 0 0 1 13 0M19 7.500v6M16 10.500h6" />
  </>,
);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Tune = icon(
  <>
    <path d="M4 7h9M19 7h1M4 17h2M12 17h8" />
    <circle cx="16" cy="7" r="2.500" />
    <circle cx="9" cy="17" r="2.500" />
  </>,
);
export const Dice = icon(
  <>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01" />
  </>,
);
export const Crown = icon(<path d="m4 8 4 4 4-7 4 7 4-4-1.500 10h-13z" />);
export const ThumbUp = icon(
  <path d="M7.500 11v9H5a1.500 1.500 0 0 1-1.500-1.500v-6A1.500 1.500 0 0 1 5 11zM7.500 11l4-7.500a2.300 2.300 0 0 1 2.300 2.300V9.500H18a2 2 0 0 1 2 2.400l-1.200 6.500a2 2 0 0 1-2 1.600H7.500" />,
);
export const ThumbDown = icon(
  <path d="M16.500 13V4H19a1.500 1.500 0 0 1 1.500 1.500v6A1.500 1.500 0 0 1 19 13zM16.500 13l-4 7.500a2.300 2.300 0 0 1-2.300-2.300v-3.700H6a2 2 0 0 1-2-2.400l1.200-6.500a2 2 0 0 1 2-1.600h9.300" />,
);
